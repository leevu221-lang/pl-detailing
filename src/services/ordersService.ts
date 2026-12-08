import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import type {
  Order,
  OrderItem,
  OrderWithDetails,
  Profile,
} from '@/types/database';
import { cachedFetch, invalidateOrderRelatedCaches } from '@/utils/dataCache';
import { addDaysToIsoDate, vnDateStartIso } from '@/utils/date';
import { formatVND } from '@/utils/format';
import { generateIdempotencyKey } from '@/utils/pricing';

export interface OrdersQueryRange {
  dateMode: 'all' | 'date' | 'month' | 'year';
  dateValue: string;
  monthValue: string;
  yearValue: number;
  staffUserId: string;
  isAdmin: boolean;
}

type StoredOrder = Order & {
  items?: OrderItem[];
  creator_name?: string;
  canceler_name?: string | null;
  paid_date_vn?: string;
};

const ORDERS_CACHE_TTL_MS = 3 * 60 * 1000; // 3 phút — tự hủy cache ngay khi tạo/hủy đơn

/**
 * Fetch orders for a given date/staff range with in-memory caching.
 * Search, payment method, status filters and pagination happen instantaneously (0ms, 0 reads) in memory!
 */
export async function fetchOrdersByRange(
  range: OrdersQueryRange,
  forceRefresh = false
): Promise<OrderWithDetails[]> {
  const auth = getFirebaseAuth();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const datePart =
    range.dateMode === 'date'
      ? range.dateValue
      : range.dateMode === 'month'
        ? range.monthValue
        : range.dateMode === 'year'
          ? String(range.yearValue)
          : 'all';

  const cacheKey = `orders:${range.isAdmin ? 'admin' : uid}:${range.dateMode}:${datePart}:${range.staffUserId || 'all'}`;

  return cachedFetch(
    cacheKey,
    ORDERS_CACHE_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const baseConstraints = [];
      if (!range.isAdmin) {
        baseConstraints.push(where('created_by', '==', uid));
      } else if (range.staffUserId) {
        baseConstraints.push(where('created_by', '==', range.staffUserId));
      }

      let startUtc: string | null = null;
      let endUtc: string | null = null;

      if (range.dateMode === 'date' && range.dateValue) {
        startUtc = new Date(vnDateStartIso(range.dateValue)).toISOString();
        endUtc = new Date(vnDateStartIso(addDaysToIsoDate(range.dateValue, 1))).toISOString();
      } else if (range.dateMode === 'month' && range.monthValue) {
        const [yStr, mStr] = range.monthValue.split('-');
        const y = Number(yStr);
        const m = Number(mStr);
        if (y && m) {
          const start = `${y}-${String(m).padStart(2, '0')}-01`;
          const nextY = m === 12 ? y + 1 : y;
          const nextM = m === 12 ? 1 : m + 1;
          const end = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
          startUtc = new Date(vnDateStartIso(start)).toISOString();
          endUtc = new Date(vnDateStartIso(end)).toISOString();
        }
      } else if (range.dateMode === 'year' && range.yearValue) {
        startUtc = new Date(vnDateStartIso(`${range.yearValue}-01-01`)).toISOString();
        endUtc = new Date(vnDateStartIso(`${range.yearValue + 1}-01-01`)).toISOString();
      }

      if (startUtc && endUtc) {
        baseConstraints.push(where('created_at', '>=', startUtc));
        baseConstraints.push(where('created_at', '<', endUtc));
      }

      const maxLimit = range.dateMode === 'all' ? 300 : 500;
      const q = query(
        collection(db, 'orders'),
        ...baseConstraints,
        orderBy('created_at', 'desc'),
        limit(maxLimit)
      );
      const snap = await getDocs(q);

      const results: OrderWithDetails[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as StoredOrder;
        results.push({
          ...data,
          id: docSnap.id,
          total_amount: Number(data.total_amount),
          discount_amount: Number(data.discount_amount),
          final_amount: Number(data.final_amount),
          order_items: (data.items ?? []).map((oi) => ({
            ...oi,
            unit_price: Number(oi.unit_price),
            subtotal: Number(oi.subtotal),
            quantity: Number(oi.quantity),
          })),
          creator_name: data.creator_name || 'Nhân viên',
          canceler_name: data.canceler_name ?? null,
        });
      });

      return results;
    },
    forceRefresh
  );
}

export async function cancelOrderById(orderId: string, reason?: string): Promise<void> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const cleanReason = reason?.trim() || 'Hủy đơn theo xác nhận';

  await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên (Admin) mới có quyền hủy đơn hàng đã thanh toán.');
    }

    const orderRef = doc(db, 'orders', orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) {
      throw new Error('Không tìm thấy đơn hàng cần hủy.');
    }
    const orderData = orderSnap.data() as StoredOrder;
    if (orderData.order_status === 'canceled') {
      throw new Error(`Đơn hàng ${orderData.order_code} đã được hủy trước đó.`);
    }

    const paidDateVn = orderData.paid_date_vn;
    if (paidDateVn) {
      const closingSnap = await tx.get(doc(db, 'daily_closings', paidDateVn));
      if (closingSnap.exists() && closingSnap.data()?.is_reopened === false) {
        throw new Error(
          `Ngày ${paidDateVn} đã chốt doanh thu. Vui lòng mở lại ca chốt sổ ngày này trước khi hủy đơn.`
        );
      }
    }

    const nowIso = new Date().toISOString();
    tx.update(orderRef, {
      order_status: 'canceled',
      payment_status: 'refunded',
      canceled_at: nowIso,
      canceled_by: uid,
      canceler_name: adminProfile.full_name,
      cancel_reason: cleanReason,
    });

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'cancel_order',
      table_name: 'orders',
      record_id: orderId,
      description: `Hủy đơn ${orderData.order_code} (Giá trị: ${formatVND(orderData.final_amount)}). Lý do: ${cleanReason}`,
      created_at: nowIso,
    });
  });

  invalidateOrderRelatedCaches();
}
