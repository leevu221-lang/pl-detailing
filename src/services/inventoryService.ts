import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import type { PaymentMethod, Profile } from '@/types/database';
import type {
  PlCashTransaction,
  PlProduct,
  PlStockIssue,
  PlStockIssueItem,
  PlStockMovement,
  PlStockReceipt,
  PlStockReceiptItem,
  ReceiptPaymentStatus,
  StockIssuePurpose,
} from '@/types/finance';
import { cachedFetch, invalidateInventoryFinanceCaches } from '@/utils/dataCache';
import { roundQty } from '@/utils/finance';
import { formatVND } from '@/utils/format';
import { generateIdempotencyKey } from '@/utils/pricing';

const INVENTORY_TTL_MS = 5 * 60 * 1000;

async function requireActiveAdmin(): Promise<{ uid: string; name: string }> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');
  const snap = await getDoc(doc(db, 'profiles', uid));
  if (!snap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
  const profile = snap.data() as Profile;
  if (profile.role !== 'admin' || !profile.is_active) {
    throw new Error('Chỉ Quản trị viên mới có quyền thao tác Kho & Tài chính.');
  }
  return { uid, name: profile.full_name };
}

async function writeInventoryAuditLog(
  uid: string,
  actorName: string,
  action: string,
  tableName: string,
  recordId: string | null,
  description: string
) {
  try {
    const db = getFirebaseDb();
    const logId = generateIdempotencyKey();
    await setDoc(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: actorName,
      action,
      table_name: tableName,
      record_id: recordId,
      description,
      created_at: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

// ============================================================================
// 1. PRODUCTS CATALOG (`pl_products`)
// ============================================================================
export async function fetchProducts(forceRefresh = false): Promise<PlProduct[]> {
  return cachedFetch(
    'inventory:products',
    INVENTORY_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const snap = await getDocs(
        query(collection(db, 'pl_products'), orderBy('created_at', 'asc'))
      );
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as PlProduct),
          id: d.id,
          default_cost: Number(data.default_cost ?? 0),
          latest_cost: Number(data.latest_cost ?? data.default_cost ?? 0),
          opening_stock: Number(data.opening_stock ?? 0),
          total_in: Number(data.total_in ?? 0),
          total_out: Number(data.total_out ?? 0),
          current_stock: Number(data.current_stock ?? 0),
          min_stock: Number(data.min_stock ?? 0),
        };
      });
    },
    forceRefresh
  );
}

export async function createProduct(input: {
  name: string;
  unit: string;
  default_cost: number;
  min_stock: number;
  opening_stock?: number;
}): Promise<PlProduct> {
  const admin = await requireActiveAdmin();
  const db = getFirebaseDb();
  const cleanName = input.name.trim();
  const cleanUnit = input.unit.trim();
  if (!cleanName) throw new Error('Tên sản phẩm không được để trống.');
  if (!cleanUnit) throw new Error('Vui lòng chọn hoặc nhập đơn vị tính.');

  const ref = doc(collection(db, 'pl_products'));
  const now = new Date().toISOString();
  const openingStock = Math.max(0, roundQty(Number(input.opening_stock ?? 0)));
  const defaultCost = Math.max(0, Math.round(Number(input.default_cost ?? 0)));
  const minStock = Math.max(0, roundQty(Number(input.min_stock ?? 0)));

  const product: PlProduct = {
    id: ref.id,
    name: cleanName,
    unit: cleanUnit,
    default_cost: defaultCost,
    latest_cost: defaultCost,
    opening_stock: openingStock,
    total_in: 0,
    total_out: 0,
    current_stock: openingStock,
    min_stock: minStock,
    is_active: true,
    created_at: now,
    updated_at: now,
  };

  await setDoc(ref, product);
  invalidateInventoryFinanceCaches();
  await writeInventoryAuditLog(
    admin.uid,
    admin.name,
    'create_product',
    'pl_products',
    ref.id,
    `Thêm sản phẩm kho "${cleanName}" (${cleanUnit}) — Giá nhập mặc định: ${formatVND(defaultCost)}`
  );
  return product;
}

export async function updateProduct(
  id: string,
  input: {
    name: string;
    unit: string;
    default_cost: number;
    min_stock: number;
    is_active: boolean;
  }
): Promise<void> {
  const admin = await requireActiveAdmin();
  const db = getFirebaseDb();
  const cleanName = input.name.trim();
  const cleanUnit = input.unit.trim();
  if (!cleanName) throw new Error('Tên sản phẩm không được để trống.');
  if (!cleanUnit) throw new Error('Đơn vị tính không được để trống.');

  await updateDoc(doc(db, 'pl_products', id), {
    name: cleanName,
    unit: cleanUnit,
    default_cost: Math.max(0, Math.round(Number(input.default_cost ?? 0))),
    min_stock: Math.max(0, roundQty(Number(input.min_stock ?? 0))),
    is_active: input.is_active,
    updated_at: new Date().toISOString(),
  });

  invalidateInventoryFinanceCaches();
  await writeInventoryAuditLog(
    admin.uid,
    admin.name,
    'update_product',
    'pl_products',
    id,
    `Cập nhật sản phẩm kho "${cleanName}"`
  );
}

export async function deleteOrDeactivateProduct(product: PlProduct): Promise<'deleted' | 'deactivated'> {
  const admin = await requireActiveAdmin();
  const db = getFirebaseDb();

  if (product.total_in === 0 && product.total_out === 0) {
    await deleteDoc(doc(db, 'pl_products', product.id));
    invalidateInventoryFinanceCaches();
    await writeInventoryAuditLog(
      admin.uid,
      admin.name,
      'delete_product',
      'pl_products',
      product.id,
      `Xóa sản phẩm kho "${product.name}"`
    );
    return 'deleted';
  }

  await updateDoc(doc(db, 'pl_products', product.id), {
    is_active: false,
    updated_at: new Date().toISOString(),
  });
  invalidateInventoryFinanceCaches();
  await writeInventoryAuditLog(
    admin.uid,
    admin.name,
    'deactivate_product',
    'pl_products',
    product.id,
    `Ngừng kinh doanh sản phẩm "${product.name}" (đã phát sinh lịch sử kho)`
  );
  return 'deactivated';
}

export async function seedStarterDetailingProducts(): Promise<number> {
  const admin = await requireActiveAdmin();
  const db = getFirebaseDb();
  const existing = await fetchProducts(true);
  if (existing.length > 0) return 0;

  const starters = [
    { name: 'Dung dịch rửa xe', unit: 'Can', default_cost: 250000, min_stock: 2 },
    { name: 'Dung dịch dưỡng bóng', unit: 'Chai', default_cost: 120000, min_stock: 2 },
    { name: 'Dung dịch phủ nano', unit: 'Chai', default_cost: 180000, min_stock: 2 },
    { name: 'Dung dịch vệ sinh nội thất', unit: 'Chai', default_cost: 150000, min_stock: 2 },
    { name: 'Khăn microfiber', unit: 'Cái', default_cost: 25000, min_stock: 10 },
    { name: 'Bàn chải', unit: 'Cái', default_cost: 35000, min_stock: 3 },
    { name: 'Mút rửa xe', unit: 'Cái', default_cost: 20000, min_stock: 5 },
  ];

  const batch = writeBatch(db);
  starters.forEach((s, idx) => {
    const ref = doc(collection(db, 'pl_products'));
    const ts = new Date(Date.now() + idx * 10).toISOString();
    const product: PlProduct = {
      id: ref.id,
      name: s.name,
      unit: s.unit,
      default_cost: s.default_cost,
      latest_cost: s.default_cost,
      opening_stock: 0,
      total_in: 0,
      total_out: 0,
      current_stock: 0,
      min_stock: s.min_stock,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    };
    batch.set(ref, product);
  });

  await batch.commit();
  invalidateInventoryFinanceCaches();
  await writeInventoryAuditLog(
    admin.uid,
    admin.name,
    'seed_products',
    'pl_products',
    null,
    `Khởi tạo nhanh ${starters.length} vật tư chăm sóc xe mẫu`
  );
  return starters.length;
}

// ============================================================================
// 2. STOCK RECEIPTS (`pl_stock_receipts`) — ATOMIC TRANSACTION
// ============================================================================
export interface CreateStockReceiptInput {
  receipt_date: string; // YYYY-MM-DD
  supplier_name: string;
  payment_status: ReceiptPaymentStatus;
  payment_method: PaymentMethod;
  note: string;
  items: Array<{
    product_id: string;
    quantity: number;
    unit_cost: number;
  }>;
  idempotency_key: string;
}

export async function createStockReceipt(input: CreateStockReceiptInput): Promise<PlStockReceipt> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');
  if (!input.items || input.items.length === 0) {
    throw new Error('Vui lòng thêm ít nhất một sản phẩm vào phiếu nhập.');
  }

  const receiptId = input.idempotency_key;

  const result = await runTransaction(db, async (tx) => {
    // 1. Verify active admin
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên mới có quyền lập phiếu nhập hàng.');
    }

    // 2. Idempotency check
    const receiptRef = doc(db, 'pl_stock_receipts', receiptId);
    const existingSnap = await tx.get(receiptRef);
    if (existingSnap.exists()) {
      return existingSnap.data() as PlStockReceipt;
    }

    // 3. Read counters + all unique products BEFORE any writes
    const receiptCounterRef = doc(db, 'counters', 'stock_receipts');
    const receiptCounterSnap = await tx.get(receiptCounterRef);

    const cashCounterRef = doc(db, 'counters', 'cash_transactions');
    const cashCounterSnap =
      input.payment_status === 'paid' ? await tx.get(cashCounterRef) : null;

    const uniqueProductIds = Array.from(new Set(input.items.map((i) => i.product_id)));
    const productMap = new Map<string, PlProduct>();
    for (const pid of uniqueProductIds) {
      const pSnap = await tx.get(doc(db, 'pl_products', pid));
      if (!pSnap.exists()) {
        throw new Error('Một sản phẩm trong phiếu nhập không còn tồn tại.');
      }
      const pData = pSnap.data() as PlProduct;
      if (!pData.is_active) {
        throw new Error(`Sản phẩm "${pData.name}" đang ngừng kinh doanh, không thể nhập.`);
      }
      productMap.set(pid, {
        ...pData,
        id: pSnap.id,
        opening_stock: Number(pData.opening_stock ?? 0),
        total_in: Number(pData.total_in ?? 0),
        total_out: Number(pData.total_out ?? 0),
        current_stock: Number(pData.current_stock ?? 0),
      });
    }

    // 4. Validate lines & accumulate per-product deltas
    const nowIso = new Date().toISOString();
    const nextReceiptSeq = receiptCounterSnap.exists()
      ? Number(receiptCounterSnap.data()?.last_number ?? 0) + 1
      : 1;
    const receiptCode = `PN${String(nextReceiptSeq).padStart(6, '0')}`;

    let totalQuantity = 0;
    let totalAmount = 0;
    const receiptItems: PlStockReceiptItem[] = [];
    const deltaByProduct = new Map<string, { qty: number; lastCost: number }>();

    input.items.forEach((line, idx) => {
      const qty = roundQty(Number(line.quantity));
      const unitCost = Math.round(Number(line.unit_cost));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Số lượng nhập phải lớn hơn 0.');
      }
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new Error('Đơn giá nhập không được âm.');
      }
      const product = productMap.get(line.product_id)!;
      const subtotal = Math.round(qty * unitCost * 100) / 100;

      totalQuantity = roundQty(totalQuantity + qty);
      totalAmount += subtotal;

      receiptItems.push({
        id: `${receiptId}_${String(idx + 1).padStart(3, '0')}`,
        receipt_id: receiptId,
        product_id: product.id,
        product_name_snapshot: product.name,
        unit_snapshot: product.unit,
        quantity: qty,
        unit_cost: unitCost,
        subtotal,
      });

      const prevDelta = deltaByProduct.get(product.id) ?? { qty: 0, lastCost: unitCost };
      deltaByProduct.set(product.id, {
        qty: roundQty(prevDelta.qty + qty),
        lastCost: unitCost,
      });
    });

    const roundedTotalAmount = Math.round(totalAmount);

    const receiptDoc: PlStockReceipt = {
      id: receiptId,
      receipt_code: receiptCode,
      supplier_name: input.supplier_name.trim() || null,
      receipt_date: input.receipt_date,
      total_quantity: totalQuantity,
      total_amount: roundedTotalAmount,
      payment_status: input.payment_status,
      payment_method: input.payment_method,
      status: 'completed',
      paid_at: input.payment_status === 'paid' ? nowIso : null,
      note: input.note.trim() || null,
      items: receiptItems,
      created_by: uid,
      creator_name: adminProfile.full_name,
      created_at: nowIso,
      canceled_at: null,
      canceled_by: null,
      canceler_name: null,
    };

    // 5. Atomic writes: counters, receipt, items, movements, products, optional cash expense, audit log
    if (receiptCounterSnap.exists()) {
      tx.update(receiptCounterRef, { last_number: nextReceiptSeq, updated_at: nowIso });
    } else {
      tx.set(receiptCounterRef, { last_number: 1, updated_at: nowIso });
    }

    tx.set(receiptRef, receiptDoc);

    for (const item of receiptItems) {
      tx.set(doc(db, 'pl_stock_receipt_items', item.id), item);

      const movId = `mov_${item.id}`;
      const movDoc: PlStockMovement = {
        id: movId,
        product_id: item.product_id,
        movement_type: 'receipt',
        reference_id: receiptId,
        reference_code: receiptCode,
        quantity_in: item.quantity,
        quantity_out: 0,
        unit_cost: item.unit_cost,
        created_at: nowIso,
      };
      tx.set(doc(db, 'pl_stock_movements', movId), movDoc);
    }

    for (const [pid, delta] of deltaByProduct.entries()) {
      const p = productMap.get(pid)!;
      const newTotalIn = roundQty(p.total_in + delta.qty);
      const newCurrentStock = roundQty(p.opening_stock + newTotalIn - p.total_out);
      tx.update(doc(db, 'pl_products', pid), {
        total_in: newTotalIn,
        current_stock: newCurrentStock,
        latest_cost: delta.lastCost,
        updated_at: nowIso,
      });
    }

    // Only create expense transaction when paid AND total_amount > 0 (deterministic ID prevents duplicates!)
    if (input.payment_status === 'paid' && roundedTotalAmount > 0 && cashCounterSnap) {
      const nextCashSeq = cashCounterSnap.exists()
        ? Number(cashCounterSnap.data()?.last_number ?? 0) + 1
        : 1;
      if (cashCounterSnap.exists()) {
        tx.update(cashCounterRef, { last_number: nextCashSeq, updated_at: nowIso });
      } else {
        tx.set(cashCounterRef, { last_number: 1, updated_at: nowIso });
      }

      const cashTxId = `receipt_${receiptId}`;
      const cashDoc: PlCashTransaction = {
        id: cashTxId,
        transaction_code: `PC${String(nextCashSeq).padStart(6, '0')}`,
        transaction_date: input.receipt_date,
        transaction_type: 'expense',
        category: 'Nhập hàng',
        description: `Thanh toán phiếu nhập ${receiptCode}${
          receiptDoc.supplier_name ? ` — ${receiptDoc.supplier_name}` : ''
        }`,
        amount: roundedTotalAmount,
        payment_method: input.payment_method,
        source_type: 'stock_receipt',
        source_id: receiptId,
        status: 'active',
        note: receiptDoc.note,
        created_by: uid,
        creator_name: adminProfile.full_name,
        created_at: nowIso,
        updated_at: nowIso,
        canceled_at: null,
        canceled_by: null,
      };
      tx.set(doc(db, 'pl_cash_transactions', cashTxId), cashDoc);
    }

    const logId = `rcpt_${receiptId}`;
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'create_stock_receipt',
      table_name: 'pl_stock_receipts',
      record_id: receiptId,
      description: `Lập phiếu nhập ${receiptCode} (${totalQuantity} sp) — Tổng: ${formatVND(roundedTotalAmount)} (${
        input.payment_status === 'paid' ? 'Đã thanh toán' : 'Công nợ chưa thanh toán'
      })`,
      created_at: nowIso,
    });

    return receiptDoc;
  });

  invalidateInventoryFinanceCaches();
  return result;
}

/**
 * Settle an unpaid stock receipt payable: updates payment_status -> paid AND creates the single linked expense transaction.
 */
export async function payStockReceiptDebt(
  receiptId: string,
  paymentMethod: PaymentMethod,
  paymentDate: string
): Promise<void> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên mới có quyền thanh toán công nợ.');
    }

    const receiptRef = doc(db, 'pl_stock_receipts', receiptId);
    const receiptSnap = await tx.get(receiptRef);
    if (!receiptSnap.exists()) throw new Error('Không tìm thấy phiếu nhập hàng.');
    const receipt = receiptSnap.data() as PlStockReceipt;
    if (receipt.status !== 'completed') {
      throw new Error('Phiếu nhập đã hủy, không thể thanh toán.');
    }
    if (receipt.payment_status === 'paid') {
      throw new Error(`Phiếu nhập ${receipt.receipt_code} đã được thanh toán trước đó.`);
    }

    const cashTxId = `receipt_${receiptId}`;
    const existingCashSnap = await tx.get(doc(db, 'pl_cash_transactions', cashTxId));
    const cashCounterRef = doc(db, 'counters', 'cash_transactions');
    const cashCounterSnap = await tx.get(cashCounterRef);

    const nowIso = new Date().toISOString();

    tx.update(receiptRef, {
      payment_status: 'paid',
      payment_method: paymentMethod,
      paid_at: nowIso,
    });

    if (!existingCashSnap.exists() && receipt.total_amount > 0) {
      const nextCashSeq = cashCounterSnap.exists()
        ? Number(cashCounterSnap.data()?.last_number ?? 0) + 1
        : 1;
      if (cashCounterSnap.exists()) {
        tx.update(cashCounterRef, { last_number: nextCashSeq, updated_at: nowIso });
      } else {
        tx.set(cashCounterRef, { last_number: 1, updated_at: nowIso });
      }

      const cashDoc: PlCashTransaction = {
        id: cashTxId,
        transaction_code: `PC${String(nextCashSeq).padStart(6, '0')}`,
        transaction_date: paymentDate,
        transaction_type: 'expense',
        category: 'Nhập hàng',
        description: `Thanh toán công nợ phiếu nhập ${receipt.receipt_code}${
          receipt.supplier_name ? ` — ${receipt.supplier_name}` : ''
        }`,
        amount: receipt.total_amount,
        payment_method: paymentMethod,
        source_type: 'stock_receipt',
        source_id: receiptId,
        status: 'active',
        note: receipt.note,
        created_by: uid,
        creator_name: adminProfile.full_name,
        created_at: nowIso,
        updated_at: nowIso,
        canceled_at: null,
        canceled_by: null,
      };
      tx.set(doc(db, 'pl_cash_transactions', cashTxId), cashDoc);
    }

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'pay_stock_receipt',
      table_name: 'pl_stock_receipts',
      record_id: receiptId,
      description: `Thanh toán công nợ phiếu nhập ${receipt.receipt_code} — ${formatVND(receipt.total_amount)}`,
      created_at: nowIso,
    });
  });

  invalidateInventoryFinanceCaches();
}

/**
 * Cancel a completed stock receipt atomically:
 * - Verifies current stock >= receipt quantity for every item (no negative stock!)
 * - Writes reversal stock movements & updates product stock
 * - Cancels linked expense cash transaction if paid
 * - Preserves full history & writes audit log
 */
export async function cancelStockReceipt(receiptId: string): Promise<void> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên mới có quyền hủy phiếu nhập hàng.');
    }

    const receiptRef = doc(db, 'pl_stock_receipts', receiptId);
    const receiptSnap = await tx.get(receiptRef);
    if (!receiptSnap.exists()) throw new Error('Không tìm thấy phiếu nhập hàng.');
    const receipt = receiptSnap.data() as PlStockReceipt;
    if (receipt.status === 'canceled') {
      throw new Error(`Phiếu nhập ${receipt.receipt_code} đã bị hủy trước đó.`);
    }

    const qtyByProduct = new Map<string, number>();
    for (const item of receipt.items) {
      qtyByProduct.set(
        item.product_id,
        roundQty((qtyByProduct.get(item.product_id) ?? 0) + Number(item.quantity))
      );
    }

    const productMap = new Map<string, PlProduct>();
    for (const [pid, needQty] of qtyByProduct.entries()) {
      const pSnap = await tx.get(doc(db, 'pl_products', pid));
      if (!pSnap.exists()) {
        throw new Error('Không tìm thấy sản phẩm liên quan để hoàn tồn kho.');
      }
      const p = pSnap.data() as PlProduct;
      const currStock = Number(p.current_stock ?? 0);
      if (currStock < needQty) {
        throw new Error(
          `Không thể hủy phiếu nhập ${receipt.receipt_code}: sản phẩm "${p.name}" chỉ còn tồn ${currStock} ${p.unit} (nhỏ hơn số lượng nhập ${needQty} vì đã được xuất sử dụng).`
        );
      }
      productMap.set(pid, {
        ...p,
        id: pSnap.id,
        opening_stock: Number(p.opening_stock ?? 0),
        total_in: Number(p.total_in ?? 0),
        total_out: Number(p.total_out ?? 0),
        current_stock: currStock,
      });
    }

    const cashTxRef = doc(db, 'pl_cash_transactions', `receipt_${receiptId}`);
    const cashTxSnap = receipt.payment_status === 'paid' ? await tx.get(cashTxRef) : null;

    const nowIso = new Date().toISOString();

    tx.update(receiptRef, {
      status: 'canceled',
      canceled_at: nowIso,
      canceled_by: uid,
      canceler_name: adminProfile.full_name,
    });

    for (const [pid, qty] of qtyByProduct.entries()) {
      const p = productMap.get(pid)!;
      const newTotalIn = Math.max(0, roundQty(p.total_in - qty));
      const newCurrent = roundQty(p.opening_stock + newTotalIn - p.total_out);
      tx.update(doc(db, 'pl_products', pid), {
        total_in: newTotalIn,
        current_stock: newCurrent,
        updated_at: nowIso,
      });
    }

    receipt.items.forEach((item, idx) => {
      const revId = `rev_${receiptId}_${String(idx + 1).padStart(3, '0')}`;
      const movDoc: PlStockMovement = {
        id: revId,
        product_id: item.product_id,
        movement_type: 'receipt_cancel',
        reference_id: receiptId,
        reference_code: receipt.receipt_code,
        quantity_in: 0,
        quantity_out: Number(item.quantity),
        unit_cost: Number(item.unit_cost),
        created_at: nowIso,
      };
      tx.set(doc(db, 'pl_stock_movements', revId), movDoc);
    });

    if (cashTxSnap && cashTxSnap.exists() && cashTxSnap.data()?.status === 'active') {
      tx.update(cashTxRef, {
        status: 'canceled',
        updated_at: nowIso,
        canceled_at: nowIso,
        canceled_by: uid,
      });
    }

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'cancel_stock_receipt',
      table_name: 'pl_stock_receipts',
      record_id: receiptId,
      description: `Hủy phiếu nhập ${receipt.receipt_code} — Hoàn trừ tồn kho${
        receipt.payment_status === 'paid' ? ' và đảo khoản chi ' + formatVND(receipt.total_amount) : ''
      }`,
      created_at: nowIso,
    });
  });

  invalidateInventoryFinanceCaches();
}

export async function fetchStockReceipts(forceRefresh = false): Promise<PlStockReceipt[]> {
  return cachedFetch(
    'inventory:receipts',
    INVENTORY_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const snap = await getDocs(
        query(
          collection(db, 'pl_stock_receipts'),
          orderBy('receipt_date', 'desc'),
          orderBy('created_at', 'desc'),
          limit(300)
        )
      );
      return snap.docs.map((d) => ({
        ...(d.data() as PlStockReceipt),
        id: d.id,
        total_quantity: Number(d.data().total_quantity ?? 0),
        total_amount: Number(d.data().total_amount ?? 0),
      }));
    },
    forceRefresh
  );
}

// ============================================================================
// 3. STOCK ISSUES (`pl_stock_issues`) — ATOMIC TRANSACTION + STOCK LOCK
// ============================================================================
export interface CreateStockIssueInput {
  issue_date: string; // YYYY-MM-DD
  issue_type: StockIssuePurpose;
  note: string;
  items: Array<{
    product_id: string;
    quantity: number;
  }>;
  idempotency_key: string;
}

export async function createStockIssue(input: CreateStockIssueInput): Promise<PlStockIssue> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');
  if (!input.items || input.items.length === 0) {
    throw new Error('Vui lòng chọn ít nhất một sản phẩm để xuất kho.');
  }

  const issueId = input.idempotency_key;

  const result = await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên mới có quyền xuất kho.');
    }

    // Idempotency check
    const issueRef = doc(db, 'pl_stock_issues', issueId);
    const existingSnap = await tx.get(issueRef);
    if (existingSnap.exists()) {
      return existingSnap.data() as PlStockIssue;
    }

    const issueCounterRef = doc(db, 'counters', 'stock_issues');
    const issueCounterSnap = await tx.get(issueCounterRef);

    // Aggregate requested qty per product to strictly block split-line over-issue
    const qtyByProduct = new Map<string, number>();
    for (const line of input.items) {
      const q = roundQty(Number(line.quantity));
      if (!Number.isFinite(q) || q <= 0) {
        throw new Error('Số lượng xuất phải lớn hơn 0.');
      }
      qtyByProduct.set(line.product_id, roundQty((qtyByProduct.get(line.product_id) ?? 0) + q));
    }

    // Read & lock every product inside Firestore transaction
    const productMap = new Map<string, PlProduct>();
    for (const [pid, reqQty] of qtyByProduct.entries()) {
      const pSnap = await tx.get(doc(db, 'pl_products', pid));
      if (!pSnap.exists()) {
        throw new Error('Một sản phẩm cần xuất không tồn tại.');
      }
      const p = pSnap.data() as PlProduct;
      const currStock = Number(p.current_stock ?? 0);
      if (reqQty > currStock) {
        throw new Error(
          `Không đủ tồn kho cho "${p.name}": hiện còn ${currStock} ${p.unit}, không thể xuất ${reqQty} ${p.unit}.`
        );
      }
      productMap.set(pid, {
        ...p,
        id: pSnap.id,
        opening_stock: Number(p.opening_stock ?? 0),
        total_in: Number(p.total_in ?? 0),
        total_out: Number(p.total_out ?? 0),
        current_stock: currStock,
        latest_cost: Number(p.latest_cost ?? p.default_cost ?? 0),
      });
    }

    const nowIso = new Date().toISOString();
    const nextIssueSeq = issueCounterSnap.exists()
      ? Number(issueCounterSnap.data()?.last_number ?? 0) + 1
      : 1;
    const issueCode = `PX${String(nextIssueSeq).padStart(6, '0')}`;

    let totalQuantity = 0;
    let totalCostValue = 0;
    const issueItems: PlStockIssueItem[] = [];

    input.items.forEach((line, idx) => {
      const qty = roundQty(Number(line.quantity));
      const p = productMap.get(line.product_id)!;
      const unitCost = Number(p.latest_cost || p.default_cost || 0);

      totalQuantity = roundQty(totalQuantity + qty);
      totalCostValue += Math.round(qty * unitCost);

      issueItems.push({
        id: `${issueId}_${String(idx + 1).padStart(3, '0')}`,
        issue_id: issueId,
        product_id: p.id,
        product_name_snapshot: p.name,
        unit_snapshot: p.unit,
        quantity: qty,
        unit_cost_snapshot: unitCost,
      });
    });

    const issueDoc: PlStockIssue = {
      id: issueId,
      issue_code: issueCode,
      issue_date: input.issue_date,
      issue_type: input.issue_type,
      total_quantity: totalQuantity,
      total_cost_value: totalCostValue,
      status: 'completed',
      note: input.note.trim() || null,
      items: issueItems,
      created_by: uid,
      creator_name: adminProfile.full_name,
      created_at: nowIso,
      canceled_at: null,
      canceled_by: null,
      canceler_name: null,
    };

    if (issueCounterSnap.exists()) {
      tx.update(issueCounterRef, { last_number: nextIssueSeq, updated_at: nowIso });
    } else {
      tx.set(issueCounterRef, { last_number: 1, updated_at: nowIso });
    }

    tx.set(issueRef, issueDoc);

    for (const item of issueItems) {
      tx.set(doc(db, 'pl_stock_issue_items', item.id), item);

      const movId = `mov_${item.id}`;
      const movDoc: PlStockMovement = {
        id: movId,
        product_id: item.product_id,
        movement_type: 'issue',
        reference_id: issueId,
        reference_code: issueCode,
        quantity_in: 0,
        quantity_out: item.quantity,
        unit_cost: item.unit_cost_snapshot,
        created_at: nowIso,
      };
      tx.set(doc(db, 'pl_stock_movements', movId), movDoc);
    }

    for (const [pid, reqQty] of qtyByProduct.entries()) {
      const p = productMap.get(pid)!;
      const newTotalOut = roundQty(p.total_out + reqQty);
      const newCurrentStock = roundQty(p.opening_stock + p.total_in - newTotalOut);
      tx.update(doc(db, 'pl_products', pid), {
        total_out: newTotalOut,
        current_stock: newCurrentStock,
        updated_at: nowIso,
      });
    }

    // Notice: Stock issue NEVER creates a cash transaction (cost already recorded at stock receipt!)
    const logId = `iss_${issueId}`;
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'create_stock_issue',
      table_name: 'pl_stock_issues',
      record_id: issueId,
      description: `Lập phiếu xuất ${issueCode} (${totalQuantity} sp) — Mục đích: ${
        input.issue_type === 'service_use' ? 'Xuất sử dụng dịch vụ' : 'Xuất khác'
      }`,
      created_at: nowIso,
    });

    return issueDoc;
  });

  invalidateInventoryFinanceCaches();
  return result;
}

export async function cancelStockIssue(issueId: string): Promise<void> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên mới có quyền hủy phiếu xuất.');
    }

    const issueRef = doc(db, 'pl_stock_issues', issueId);
    const issueSnap = await tx.get(issueRef);
    if (!issueSnap.exists()) throw new Error('Không tìm thấy phiếu xuất kho.');
    const issue = issueSnap.data() as PlStockIssue;
    if (issue.status === 'canceled') {
      throw new Error(`Phiếu xuất ${issue.issue_code} đã bị hủy trước đó.`);
    }

    const qtyByProduct = new Map<string, number>();
    for (const item of issue.items) {
      qtyByProduct.set(
        item.product_id,
        roundQty((qtyByProduct.get(item.product_id) ?? 0) + Number(item.quantity))
      );
    }

    const productMap = new Map<string, PlProduct>();
    for (const pid of qtyByProduct.keys()) {
      const pSnap = await tx.get(doc(db, 'pl_products', pid));
      if (!pSnap.exists()) {
        throw new Error('Không tìm thấy sản phẩm liên quan để hoàn tồn kho.');
      }
      const p = pSnap.data() as PlProduct;
      productMap.set(pid, {
        ...p,
        id: pSnap.id,
        opening_stock: Number(p.opening_stock ?? 0),
        total_in: Number(p.total_in ?? 0),
        total_out: Number(p.total_out ?? 0),
        current_stock: Number(p.current_stock ?? 0),
      });
    }

    const nowIso = new Date().toISOString();

    tx.update(issueRef, {
      status: 'canceled',
      canceled_at: nowIso,
      canceled_by: uid,
      canceler_name: adminProfile.full_name,
    });

    for (const [pid, qty] of qtyByProduct.entries()) {
      const p = productMap.get(pid)!;
      const newTotalOut = Math.max(0, roundQty(p.total_out - qty));
      const newCurrent = roundQty(p.opening_stock + p.total_in - newTotalOut);
      tx.update(doc(db, 'pl_products', pid), {
        total_out: newTotalOut,
        current_stock: newCurrent,
        updated_at: nowIso,
      });
    }

    issue.items.forEach((item, idx) => {
      const revId = `rev_${issueId}_${String(idx + 1).padStart(3, '0')}`;
      const movDoc: PlStockMovement = {
        id: revId,
        product_id: item.product_id,
        movement_type: 'issue_cancel',
        reference_id: issueId,
        reference_code: issue.issue_code,
        quantity_in: Number(item.quantity),
        quantity_out: 0,
        unit_cost: Number(item.unit_cost_snapshot),
        created_at: nowIso,
      };
      tx.set(doc(db, 'pl_stock_movements', revId), movDoc);
    });

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'cancel_stock_issue',
      table_name: 'pl_stock_issues',
      record_id: issueId,
      description: `Hủy phiếu xuất ${issue.issue_code} — Hoàn cộng lại ${issue.total_quantity} sản phẩm vào kho`,
      created_at: nowIso,
    });
  });

  invalidateInventoryFinanceCaches();
}

export async function fetchStockIssues(forceRefresh = false): Promise<PlStockIssue[]> {
  return cachedFetch(
    'inventory:issues',
    INVENTORY_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const snap = await getDocs(
        query(
          collection(db, 'pl_stock_issues'),
          orderBy('issue_date', 'desc'),
          orderBy('created_at', 'desc'),
          limit(300)
        )
      );
      return snap.docs.map((d) => ({
        ...(d.data() as PlStockIssue),
        id: d.id,
        total_quantity: Number(d.data().total_quantity ?? 0),
        total_cost_value: Number(d.data().total_cost_value ?? 0),
      }));
    },
    forceRefresh
  );
}
