import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import type { Order, PaymentMethod, Profile } from '@/types/database';
import type {
  CashTransactionType,
  PlCashTransaction,
  PlFinanceOpeningBalance,
} from '@/types/finance';
import { cachedFetch, invalidateInventoryFinanceCaches } from '@/utils/dataCache';
import { addDaysToIsoDate, getVnNowParts, vnDateStartIso } from '@/utils/date';
import { formatVND } from '@/utils/format';
import { generateIdempotencyKey } from '@/utils/pricing';

const FINANCE_TTL_MS = 3 * 60 * 1000;

type StoredOrder = Order & {
  creator_name?: string;
  paid_date_vn?: string;
};

// ============================================================================
// 1. OPENING BALANCES (`pl_finance_settings/opening_balances`)
// ============================================================================
export async function fetchOpeningBalance(
  forceRefresh = false
): Promise<PlFinanceOpeningBalance | null> {
  return cachedFetch(
    'finance:opening_balance',
    FINANCE_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const snap = await getDoc(doc(db, 'pl_finance_settings', 'opening_balances'));
      if (!snap.exists()) return null;
      const d = snap.data();
      return {
        cash_opening_balance: Number(d.cash_opening_balance ?? 0),
        transfer_opening_balance: Number(d.transfer_opening_balance ?? 0),
        opening_date: String(d.opening_date || getVnNowParts().isoDate),
        updated_at: String(d.updated_at || new Date().toISOString()),
      };
    },
    forceRefresh
  );
}

export async function saveOpeningBalance(input: {
  cash_opening_balance: number;
  transfer_opening_balance: number;
  opening_date: string;
}): Promise<PlFinanceOpeningBalance> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const payload: PlFinanceOpeningBalance = {
    cash_opening_balance: Math.max(0, Math.round(Number(input.cash_opening_balance ?? 0))),
    transfer_opening_balance: Math.max(0, Math.round(Number(input.transfer_opening_balance ?? 0))),
    opening_date: input.opening_date || getVnNowParts().isoDate,
    updated_at: new Date().toISOString(),
  };

  await setDoc(doc(db, 'pl_finance_settings', 'opening_balances'), payload);
  invalidateInventoryFinanceCaches();
  return payload;
}

// ============================================================================
// 2. UNIFIED CASHFLOW LEDGER (Manual + Paid Stock Receipts + Auto-Synced Paid Orders)
// ============================================================================
function orderToVirtualCashTransaction(order: StoredOrder): PlCashTransaction {
  const paidIso = order.paid_at || order.created_at;
  const dateVn = order.paid_date_vn || getVnNowParts(new Date(paidIso)).isoDate;
  return {
    id: `order_${order.id}`,
    transaction_code: order.order_code,
    transaction_date: dateVn,
    transaction_type: 'income',
    category: 'Doanh thu dịch vụ',
    description: `Doanh thu đơn hàng ${order.order_code}${order.note ? ` (${order.note})` : ''}`,
    amount: Number(order.final_amount ?? 0),
    payment_method: order.payment_method,
    source_type: 'order',
    source_id: order.id,
    status: 'active',
    note: order.note,
    created_by: order.created_by,
    creator_name: order.creator_name || 'PL DETAILING',
    created_at: paidIso,
    updated_at: paidIso,
    canceled_at: null,
    canceled_by: null,
  };
}

export async function fetchCashLedgerForRange(
  startDate: string,
  endDate: string,
  forceRefresh = false
): Promise<PlCashTransaction[]> {
  return cachedFetch(
    `finance:ledger:${startDate}:${endDate}`,
    FINANCE_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const startUtc = new Date(vnDateStartIso(startDate)).toISOString();
      const endUtc = new Date(vnDateStartIso(addDaysToIsoDate(endDate, 1))).toISOString();

      const [cashSnap, ordersSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'pl_cash_transactions'),
            where('transaction_date', '>=', startDate),
            where('transaction_date', '<=', endDate),
            orderBy('transaction_date', 'desc'),
            orderBy('created_at', 'desc'),
            limit(500)
          )
        ),
        getDocs(
          query(
            collection(db, 'orders'),
            where('order_status', '==', 'completed'),
            where('paid_at', '>=', startUtc),
            where('paid_at', '<', endUtc),
            orderBy('paid_at', 'asc')
          )
        ),
      ]);

      const list: PlCashTransaction[] = [];

      cashSnap.forEach((d) => {
        const data = d.data() as PlCashTransaction;
        list.push({
          ...data,
          id: d.id,
          amount: Number(data.amount ?? 0),
        });
      });

      ordersSnap.forEach((d) => {
        const order = { id: d.id, ...d.data() } as StoredOrder;
        if (order.payment_status === 'paid' && Number(order.final_amount ?? 0) > 0) {
          list.push(orderToVirtualCashTransaction(order));
        }
      });

      return list.sort((a, b) => {
        if (a.transaction_date !== b.transaction_date) {
          return b.transaction_date.localeCompare(a.transaction_date);
        }
        return b.created_at.localeCompare(a.created_at);
      });
    },
    forceRefresh
  );
}

/**
 * Compute real Cash & Bank Transfer balances from `opening_date` up to today
 * Formula: Balance = Opening Balance + Income(since opening_date) - Expense(since opening_date)
 */
export async function fetchCumulativeBalances(
  opening: PlFinanceOpeningBalance | null,
  forceRefresh = false
): Promise<{ cash_balance: number; transfer_balance: number } | null> {
  if (!opening) return null;
  const todayIso = getVnNowParts().isoDate;

  return cachedFetch(
    `finance:balances:${opening.opening_date}:${opening.updated_at}`,
    FINANCE_TTL_MS,
    async () => {
      const ledger = await fetchCashLedgerForRange(opening.opening_date, todayIso, forceRefresh);
      let cashBalance = opening.cash_opening_balance;
      let transferBalance = opening.transfer_opening_balance;

      for (const tx of ledger) {
        if (tx.status !== 'active') continue;
        const delta = tx.transaction_type === 'income' ? tx.amount : -tx.amount;
        if (tx.payment_method === 'cash') cashBalance += delta;
        else transferBalance += delta;
      }

      return { cash_balance: cashBalance, transfer_balance: transferBalance };
    },
    forceRefresh
  );
}

// ============================================================================
// 3. MANUAL CASH TRANSACTIONS (CREATE, EDIT, CANCEL)
// ============================================================================
export interface ManualCashTransactionInput {
  transaction_date: string; // YYYY-MM-DD
  transaction_type: CashTransactionType;
  category: string;
  description: string;
  amount: number;
  payment_method: PaymentMethod;
  note: string;
}

export async function createManualCashTransaction(
  input: ManualCashTransactionInput
): Promise<PlCashTransaction> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const cleanDesc = input.description.trim();
  const cleanCat = input.category.trim();
  const amount = Math.round(Number(input.amount ?? 0));

  if (!cleanDesc) throw new Error('Vui lòng nhập nội dung giao dịch.');
  if (!cleanCat) throw new Error('Vui lòng chọn danh mục.');
  if (amount <= 0) throw new Error('Số tiền phải lớn hơn 0.');
  if (input.transaction_type === 'income' && cleanCat === 'Doanh thu dịch vụ') {
    throw new Error(
      'Doanh thu dịch vụ được tự động đồng bộ từ đơn hàng PL DETAILING, không ghi nhận thủ công để tránh trùng lặp.'
    );
  }
  if (input.transaction_type === 'expense' && cleanCat === 'Nhập hàng') {
    throw new Error(
      'Khoản chi Nhập hàng được tự động đồng bộ từ Phiếu nhập hàng đã thanh toán. Vui lòng lập phiếu tại mục Nhập hàng.'
    );
  }

  const txId = generateIdempotencyKey();

  const result = await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên mới có quyền ghi nhận thu chi.');
    }

    const counterRef = doc(db, 'counters', 'cash_transactions');
    const counterSnap = await tx.get(counterRef);
    const nextSeq = counterSnap.exists()
      ? Number(counterSnap.data()?.last_number ?? 0) + 1
      : 1;
    const prefix = input.transaction_type === 'income' ? 'PT' : 'PC';
    const txCode = `${prefix}${String(nextSeq).padStart(6, '0')}`;
    const nowIso = new Date().toISOString();

    const docData: PlCashTransaction = {
      id: txId,
      transaction_code: txCode,
      transaction_date: input.transaction_date,
      transaction_type: input.transaction_type,
      category: cleanCat,
      description: cleanDesc,
      amount,
      payment_method: input.payment_method,
      source_type: 'manual',
      source_id: null,
      status: 'active',
      note: input.note.trim() || null,
      created_by: uid,
      creator_name: adminProfile.full_name,
      created_at: nowIso,
      updated_at: nowIso,
      canceled_at: null,
      canceled_by: null,
    };

    if (counterSnap.exists()) {
      tx.update(counterRef, { last_number: nextSeq, updated_at: nowIso });
    } else {
      tx.set(counterRef, { last_number: 1, updated_at: nowIso });
    }

    tx.set(doc(db, 'pl_cash_transactions', txId), docData);

    const logId = `cash_${txId}`;
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: input.transaction_type === 'income' ? 'create_cash_income' : 'create_cash_expense',
      table_name: 'pl_cash_transactions',
      record_id: txId,
      description: `${input.transaction_type === 'income' ? 'Thu' : 'Chi'} ${txCode} (${cleanCat}): ${cleanDesc} — ${formatVND(amount)}`,
      created_at: nowIso,
    });

    return docData;
  });

  invalidateInventoryFinanceCaches();
  return result;
}

export async function updateManualCashTransaction(
  txId: string,
  input: ManualCashTransactionInput
): Promise<void> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const cleanDesc = input.description.trim();
  const cleanCat = input.category.trim();
  const amount = Math.round(Number(input.amount ?? 0));

  if (!cleanDesc) throw new Error('Nội dung không được để trống.');
  if (amount <= 0) throw new Error('Số tiền phải lớn hơn 0.');
  if (input.transaction_type === 'income' && cleanCat === 'Doanh thu dịch vụ') {
    throw new Error('Không thể chọn danh mục Doanh thu dịch vụ cho giao dịch thủ công.');
  }
  if (input.transaction_type === 'expense' && cleanCat === 'Nhập hàng') {
    throw new Error('Không thể chọn danh mục Nhập hàng cho giao dịch thủ công.');
  }

  await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;

    const txRef = doc(db, 'pl_cash_transactions', txId);
    const snap = await tx.get(txRef);
    if (!snap.exists()) throw new Error('Không tìm thấy giao dịch thu chi.');
    const existing = snap.data() as PlCashTransaction;

    if (existing.source_type !== 'manual') {
      throw new Error(
        'Không được chỉnh sửa trực tiếp giao dịch tự động. Vui lòng điều chỉnh tại chứng từ gốc.'
      );
    }
    if (existing.status !== 'active') {
      throw new Error('Giao dịch đã hủy không thể chỉnh sửa.');
    }

    const nowIso = new Date().toISOString();
    tx.update(txRef, {
      transaction_date: input.transaction_date,
      transaction_type: input.transaction_type,
      category: cleanCat,
      description: cleanDesc,
      amount,
      payment_method: input.payment_method,
      note: input.note.trim() || null,
      updated_at: nowIso,
    });

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'update_cash_transaction',
      table_name: 'pl_cash_transactions',
      record_id: txId,
      description: `Cập nhật giao dịch ${existing.transaction_code}: ${cleanDesc} — ${formatVND(amount)}`,
      created_at: nowIso,
    });
  });

  invalidateInventoryFinanceCaches();
}

export async function cancelManualCashTransaction(txId: string): Promise<void> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;

    const txRef = doc(db, 'pl_cash_transactions', txId);
    const snap = await tx.get(txRef);
    if (!snap.exists()) throw new Error('Không tìm thấy giao dịch thu chi.');
    const existing = snap.data() as PlCashTransaction;

    if (existing.source_type !== 'manual') {
      throw new Error(
        'Không thể hủy trực tiếp giao dịch tự động từ đơn hàng hoặc phiếu nhập. Hãy hủy từ chứng từ gốc.'
      );
    }
    if (existing.status === 'canceled') {
      throw new Error('Giao dịch này đã được hủy trước đó.');
    }

    const nowIso = new Date().toISOString();
    tx.update(txRef, {
      status: 'canceled',
      updated_at: nowIso,
      canceled_at: nowIso,
      canceled_by: uid,
    });

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'cancel_cash_transaction',
      table_name: 'pl_cash_transactions',
      record_id: txId,
      description: `Hủy giao dịch thu chi thủ công ${existing.transaction_code} (${formatVND(existing.amount)})`,
      created_at: nowIso,
    });
  });

  invalidateInventoryFinanceCaches();
}
