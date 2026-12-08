import { doc, runTransaction } from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import type { Combo, Order, OrderItem, Profile, Service } from '@/types/database';
import type { CheckoutPayload, CheckoutResult } from '@/types/pos';
import { getVnNowParts } from '@/utils/date';
import { invalidateOrderRelatedCaches } from '@/utils/dataCache';
import { formatVND } from '@/utils/format';

/**
 * Atomic, Firestore-transactional POS checkout with:
 * 1. Session & active role verification against live `profiles/{uid}`
 * 2. Database-level idempotency via `orders/{idempotency_key}`
 * 3. Daily closing lock check (`daily_closings/{paid_date_vn}`)
 * 4. Authoritative catalog price verification (never trusting frontend price for staff)
 * 5. Atomic sequential order code (`DH000001`...) via `counters/orders`
 * 6. Snapshot writes to `orders`, `order_items`, and `audit_logs` in ONE transaction
 * 7. Double-enforced by Firestore Security Rules on the server!
 */
export async function submitPosOrder(payload: CheckoutPayload): Promise<CheckoutResult> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error('Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.');
  }

  if (!payload.items || payload.items.length === 0) {
    throw new Error('Giỏ hàng đang trống. Vui lòng chọn ít nhất một dịch vụ hoặc combo.');
  }

  if (!payload.idempotency_key) {
    throw new Error('Thiếu khóa chống trùng đơn (idempotency_key).');
  }

  const orderId = payload.idempotency_key;
  const paidDateVn = getVnNowParts().isoDate;

  const result = await runTransaction(db, async (tx) => {
    // 1. Verify profile & active permission
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) {
      throw new Error('Không tìm thấy hồ sơ nhân viên.');
    }
    const profile = profileSnap.data() as Profile;
    if (!profile.is_active) {
      throw new Error('Tài khoản của bạn đã bị khóa, không thể tạo đơn hàng.');
    }

    // 2. Idempotency check: if order with this idempotency key already exists, return it!
    const orderRef = doc(db, 'orders', orderId);
    const existingOrderSnap = await tx.get(orderRef);
    if (existingOrderSnap.exists()) {
      const existingData = existingOrderSnap.data() as Order & {
        items?: OrderItem[];
        creator_name?: string;
      };
      return {
        already_exists: true,
        order: existingData,
        items: existingData.items ?? [],
        creator_name: existingData.creator_name || profile.full_name,
      };
    }

    // 3. Check if today (Asia/Ho_Chi_Minh) is already closed and locked
    const closingRef = doc(db, 'daily_closings', paidDateVn);
    const closingSnap = await tx.get(closingRef);
    if (closingSnap.exists() && closingSnap.data()?.is_reopened === false) {
      throw new Error(
        `Doanh thu ngày ${paidDateVn} đã được chốt sổ. Quản trị viên cần mở lại ca trước khi tạo thêm đơn mới.`
      );
    }

    // 4. Read order sequence counter & all referenced services/combos inside transaction (reads before writes!)
    const counterRef = doc(db, 'counters', 'orders');
    const counterSnap = await tx.get(counterRef);

    const uniqueServiceIds = Array.from(
      new Set(payload.items.filter((i) => i.item_type === 'service').map((i) => i.item_id))
    );
    const uniqueComboIds = Array.from(
      new Set(payload.items.filter((i) => i.item_type === 'combo').map((i) => i.item_id))
    );

    const serviceDocs = new Map<string, Service>();
    for (const sId of uniqueServiceIds) {
      const sSnap = await tx.get(doc(db, 'services', sId));
      if (!sSnap.exists()) {
        throw new Error('Một dịch vụ trong giỏ hàng không còn tồn tại.');
      }
      serviceDocs.set(sId, { id: sSnap.id, ...sSnap.data() } as Service);
    }

    const comboDocs = new Map<string, Combo>();
    for (const cId of uniqueComboIds) {
      const cSnap = await tx.get(doc(db, 'combos', cId));
      if (!cSnap.exists()) {
        throw new Error('Một combo trong giỏ hàng không còn tồn tại.');
      }
      comboDocs.set(cId, { id: cSnap.id, ...cSnap.data() } as Combo);
    }

    // 5. Validate catalog active state, authoritative pricing rules & calculate totals
    let totalAmount = 0;
    const resolvedItems: Array<OrderItem & { created_by: string }> = [];

    payload.items.forEach((rawItem, idx) => {
      const qty = Math.round(rawItem.quantity);
      if (qty <= 0 || qty > 999) {
        throw new Error('Số lượng dịch vụ phải từ 1 đến 999.');
      }

      let resolvedPrice = 0;
      let itemName = '';

      if (rawItem.item_type === 'service') {
        const srv = serviceDocs.get(rawItem.item_id);
        if (!srv || !srv.is_active) {
          throw new Error(`Dịch vụ "${srv?.name || ''}" hiện đang tạm ngưng hoạt động.`);
        }
        if (srv.is_variable_price) {
          const minP = Number(srv.min_price ?? 0);
          const maxP = Number(srv.max_price ?? 0);
          if (rawItem.unit_price < minP || rawItem.unit_price > maxP) {
            throw new Error(
              `Giá dịch vụ "${srv.name}" phải nằm trong khoảng ${formatVND(minP)} – ${formatVND(maxP)}.`
            );
          }
          resolvedPrice = rawItem.unit_price;
        } else {
          const catalogPrice = Number(srv.price);
          if (profile.role === 'staff') {
            if (rawItem.unit_price !== catalogPrice) {
              throw new Error(`Nhân viên không có quyền thay đổi giá cố định của "${srv.name}".`);
            }
            resolvedPrice = catalogPrice;
          } else {
            if (rawItem.unit_price < 0) {
              throw new Error(`Đơn giá "${srv.name}" không được âm.`);
            }
            resolvedPrice = rawItem.unit_price;
          }
        }
        itemName = srv.name;
      } else {
        const cb = comboDocs.get(rawItem.item_id);
        if (!cb || !cb.is_active) {
          throw new Error(`Combo "${cb?.name || ''}" hiện đang tạm ngưng hoạt động.`);
        }
        const catalogPrice = Number(cb.price);
        if (profile.role === 'staff') {
          if (rawItem.unit_price !== catalogPrice) {
            throw new Error(`Nhân viên không có quyền thay đổi giá combo "${cb.name}".`);
          }
          resolvedPrice = catalogPrice;
        } else {
          if (rawItem.unit_price < 0) {
            throw new Error(`Đơn giá combo "${cb.name}" không được âm.`);
          }
          resolvedPrice = rawItem.unit_price;
        }
        itemName = cb.name;
      }

      const subtotal = Math.round(resolvedPrice * qty);
      totalAmount += subtotal;

      const orderItemId = `${orderId}_${String(idx + 1).padStart(3, '0')}`;
      resolvedItems.push({
        id: orderItemId,
        order_id: orderId,
        service_id: rawItem.item_type === 'service' ? rawItem.item_id : null,
        combo_id: rawItem.item_type === 'combo' ? rawItem.item_id : null,
        item_name_snapshot: itemName,
        item_type: rawItem.item_type,
        quantity: qty,
        unit_price: resolvedPrice,
        subtotal,
        created_by: uid,
      });
    });

    // 6. Validate & compute discount
    const discVal = Number(payload.discount_value || 0);
    if (!Number.isFinite(discVal) || discVal < 0) {
      throw new Error('Giá trị giảm giá không hợp lệ.');
    }

    let discountAmount = 0;
    if (payload.discount_type === 'percent') {
      if (discVal > 100) {
        throw new Error('Phần trăm giảm giá không được vượt quá 100%.');
      }
      discountAmount = Math.round((totalAmount * discVal) / 100);
    } else {
      if (discVal > totalAmount) {
        throw new Error('Số tiền giảm giá không được vượt quá tổng tiền đơn hàng.');
      }
      discountAmount = Math.round(discVal);
    }

    const finalAmount = totalAmount - discountAmount;
    const nowIso = new Date().toISOString();

    const nextSeq = counterSnap.exists()
      ? Number(counterSnap.data()?.last_number ?? 0) + 1
      : 1;
    const orderCode = `DH${String(nextSeq).padStart(6, '0')}`;

    const orderItemsPublic: OrderItem[] = resolvedItems.map(
      ({ created_by: _ignored, ...rest }) => rest
    );

    const orderDoc = {
      id: orderId,
      order_code: orderCode,
      total_amount: totalAmount,
      discount_amount: discountAmount,
      final_amount: finalAmount,
      payment_method: payload.payment_method,
      payment_status: 'paid' as const,
      order_status: 'completed' as const,
      note: payload.note.trim() || null,
      created_by: uid,
      creator_name: profile.full_name,
      created_at: nowIso,
      paid_at: nowIso,
      paid_date_vn: paidDateVn,
      canceled_at: null,
      canceled_by: null,
      canceler_name: null,
      cancel_reason: null,
      idempotency_key: orderId,
      items: orderItemsPublic,
    };

    // 7. Atomic writes
    if (counterSnap.exists()) {
      tx.update(counterRef, { last_number: nextSeq, updated_at: nowIso });
    } else {
      tx.set(counterRef, { last_number: 1, updated_at: nowIso });
    }

    tx.set(orderRef, orderDoc);

    for (const oi of resolvedItems) {
      tx.set(doc(db, 'order_items', oi.id), oi);
    }

    const logId = `order_${orderId}`;
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: profile.full_name,
      action: 'create_order',
      table_name: 'orders',
      record_id: orderId,
      description: `Tạo và thanh toán đơn ${orderCode} (${
        payload.payment_method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'
      }) — Tổng: ${formatVND(totalAmount)}, Giảm: ${formatVND(discountAmount)}, Thanh toán: ${formatVND(finalAmount)}`,
      created_at: nowIso,
    });

    return {
      already_exists: false,
      order: orderDoc,
      items: orderItemsPublic,
      creator_name: profile.full_name,
    };
  });

  // Invalidate Orders / Revenue / Closing caches so tabs reflect new order immediately
  invalidateOrderRelatedCaches();
  return result;
}
