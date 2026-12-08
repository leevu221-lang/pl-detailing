import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import type { DailyClosing, Order, OrderItem, Profile } from '@/types/database';
import type {
  DailyClosingPreview,
  PaymentBreakdownItem,
  ReportGranularity,
  RevenueChartPoint,
  RevenueReport,
  TopSellingItem,
} from '@/types/reports';
import { addDaysToIsoDate, getVnNowParts, vnDateStartIso } from '@/utils/date';
import { cachedFetch, invalidateOrderRelatedCaches } from '@/utils/dataCache';
import { formatVND } from '@/utils/format';
import { generateIdempotencyKey } from '@/utils/pricing';

const REPORT_CACHE_TTL_MS = 3 * 60 * 1000; // 3 phút — tự hủy ngay khi tạo/hủy đơn
const CLOSING_CACHE_TTL_MS = 5 * 60 * 1000;
let autoCloseCheckedForVnDate: string | null = null;
let autoCloseInFlight: Promise<string[]> | null = null;

type StoredOrder = Order & {
  items?: OrderItem[];
  paid_date_vn?: string;
};

async function fetchEligibleOrdersForRange(
  startUtcIso: string,
  endUtcIso: string,
  isAdmin: boolean,
  uid: string
): Promise<StoredOrder[]> {
  const db = getFirebaseDb();
  const constraints = [
    where('order_status', '==', 'completed'),
    where('paid_at', '>=', startUtcIso),
    where('paid_at', '<', endUtcIso),
  ];

  if (!isAdmin) {
    constraints.unshift(where('created_by', '==', uid));
  }

  const snap = await getDocs(
    query(collection(db, 'orders'), ...constraints, orderBy('paid_at', 'asc'))
  );

  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as StoredOrder)
    .filter((o) => o.payment_status === 'paid' && o.order_status === 'completed');
}

export async function fetchRevenueReport(
  startIso: string,
  endIso: string,
  granularity: ReportGranularity,
  isAdmin: boolean,
  forceRefresh = false
): Promise<RevenueReport> {
  const auth = getFirebaseAuth();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const cacheKey = `revenue:${isAdmin ? 'all' : uid}:${startIso}:${endIso}:${granularity}`;

  return cachedFetch(
    cacheKey,
    REPORT_CACHE_TTL_MS,
    async () => {
      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endIso).getTime();
      const durationMs = endMs - startMs;

      const startUtc = new Date(startMs).toISOString();
      const endUtc = new Date(endMs).toISOString();

      // Only query previous equivalent period for <= 31-day windows to halve Firestore reads on yearly reports
      const shouldFetchPrev = granularity !== 'month' && durationMs <= 32 * 24 * 60 * 60 * 1000;
      const prevStartUtc = new Date(startMs - durationMs).toISOString();
      const prevEndUtc = startUtc;

      const [orders, prevOrders] = await Promise.all([
        fetchEligibleOrdersForRange(startUtc, endUtc, isAdmin, uid),
        shouldFetchPrev
          ? fetchEligibleOrdersForRange(prevStartUtc, prevEndUtc, isAdmin, uid)
          : Promise.resolve([] as StoredOrder[]),
      ]);

  let totalRevenue = 0;
  let totalDiscount = 0;
  let cashRevenue = 0;
  let cashCount = 0;
  let transferRevenue = 0;
  let transferCount = 0;
  let serviceRevenue = 0;
  let comboRevenue = 0;

  const serviceAgg = new Map<
    string,
    { quantity_sold: number; orderIds: Set<string>; revenue: number }
  >();
  const comboAgg = new Map<
    string,
    { quantity_sold: number; orderIds: Set<string>; revenue: number }
  >();

  // Prepare time buckets in Asia/Ho_Chi_Minh
  const bucketMap = new Map<string, RevenueChartPoint>();
  if (granularity === 'hour') {
    for (let h = 0; h < 24; h += 1) {
      const key = String(h).padStart(2, '0');
      bucketMap.set(key, {
        key,
        label: `${h}h`,
        revenue: 0,
        orders: 0,
        cash: 0,
        transfer: 0,
      });
    }
  } else if (granularity === 'day') {
    let cursor = getVnNowParts(new Date(startMs)).isoDate;
    const lastDay = getVnNowParts(new Date(endMs - 1000)).isoDate;
    let safety = 0;
    while (cursor <= lastDay && safety < 400) {
      const [, mm, dd] = cursor.split('-');
      bucketMap.set(cursor, {
        key: cursor,
        label: `${dd}/${mm}`,
        revenue: 0,
        orders: 0,
        cash: 0,
        transfer: 0,
      });
      cursor = addDaysToIsoDate(cursor, 1);
      safety += 1;
    }
  } else {
    for (let m = 1; m <= 12; m += 1) {
      const key = String(m).padStart(2, '0');
      bucketMap.set(key, {
        key,
        label: `T${m}`,
        revenue: 0,
        orders: 0,
        cash: 0,
        transfer: 0,
      });
    }
  }

  for (const o of orders) {
    const finalAmt = Number(o.final_amount ?? 0);
    const totalAmt = Number(o.total_amount ?? 0);
    const discAmt = Number(o.discount_amount ?? 0);

    totalRevenue += finalAmt;
    totalDiscount += discAmt;

    if (o.payment_method === 'cash') {
      cashRevenue += finalAmt;
      cashCount += 1;
    } else {
      transferRevenue += finalAmt;
      transferCount += 1;
    }

    // Chart bucket
    const paidParts = getVnNowParts(new Date(o.paid_at || o.created_at));
    const bucketKey =
      granularity === 'hour'
        ? String(paidParts.hour).padStart(2, '0')
        : granularity === 'day'
          ? paidParts.isoDate
          : String(paidParts.month).padStart(2, '0');

    const bucket = bucketMap.get(bucketKey);
    if (bucket) {
      bucket.revenue += finalAmt;
      bucket.orders += 1;
      if (o.payment_method === 'cash') bucket.cash += finalAmt;
      else bucket.transfer += finalAmt;
    }

    // Proportional net revenue per item type + Top items
    const netRatio = totalAmt > 0 ? finalAmt / totalAmt : 1;
    for (const item of o.items ?? []) {
      const sub = Number(item.subtotal ?? 0);
      const qty = Number(item.quantity ?? 0);
      const netSub = Math.round(sub * netRatio);

      if (item.item_type === 'service') {
        serviceRevenue += netSub;
        const curr = serviceAgg.get(item.item_name_snapshot) ?? {
          quantity_sold: 0,
          orderIds: new Set<string>(),
          revenue: 0,
        };
        curr.quantity_sold += qty;
        curr.orderIds.add(o.id);
        curr.revenue += sub;
        serviceAgg.set(item.item_name_snapshot, curr);
      } else {
        comboRevenue += netSub;
        const curr = comboAgg.get(item.item_name_snapshot) ?? {
          quantity_sold: 0,
          orderIds: new Set<string>(),
          revenue: 0,
        };
        curr.quantity_sold += qty;
        curr.orderIds.add(o.id);
        curr.revenue += sub;
        comboAgg.set(item.item_name_snapshot, curr);
      }
    }
  }

  const prevTotalRevenue = prevOrders.reduce((s, o) => s + Number(o.final_amount ?? 0), 0);
  const totalOrders = orders.length;
  const avgOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

  const toTopList = (
    map: Map<string, { quantity_sold: number; orderIds: Set<string>; revenue: number }>
  ): TopSellingItem[] =>
    Array.from(map.entries())
      .map(([item_name, v]) => ({
        item_name,
        quantity_sold: v.quantity_sold,
        order_count: v.orderIds.size,
        revenue: v.revenue,
      }))
      .sort((a, b) => b.revenue - a.revenue || b.quantity_sold - a.quantity_sold)
      .slice(0, 20);

  const paymentBreakdown: PaymentBreakdownItem[] = [
    { payment_method: 'cash', order_count: cashCount, revenue: cashRevenue },
    { payment_method: 'transfer', order_count: transferCount, revenue: transferRevenue },
  ];

      return {
        summary: {
          total_revenue: totalRevenue,
          total_orders: totalOrders,
          avg_order_value: avgOrderValue,
          total_discount: totalDiscount,
          service_revenue: serviceRevenue,
          combo_revenue: comboRevenue,
          cash_revenue: cashRevenue,
          transfer_revenue: transferRevenue,
          prev_total_revenue: prevTotalRevenue,
          scope: isAdmin ? 'all' : 'own',
        },
        chart_data: Array.from(bucketMap.values()),
        top_services: toTopList(serviceAgg),
        top_combos: toTopList(comboAgg),
        payment_breakdown: paymentBreakdown,
      };
    },
    forceRefresh
  );
}

// ============================================================================
// DAILY CLOSING (Admin Only, Atomic, Logged Reopen)
// ============================================================================
async function computeDayTotals(closingDate: string) {
  const db = getFirebaseDb();
  const startUtc = new Date(vnDateStartIso(closingDate)).toISOString();
  const endUtc = new Date(vnDateStartIso(addDaysToIsoDate(closingDate, 1))).toISOString();

  const snap = await getDocs(
    query(
      collection(db, 'orders'),
      where('created_at', '>=', startUtc),
      where('created_at', '<', endUtc),
      orderBy('created_at', 'asc')
    )
  );

  let totalOrders = 0;
  let canceledOrders = 0;
  let cashAmount = 0;
  let transferAmount = 0;
  let totalRevenue = 0;

  snap.forEach((docSnap) => {
    const o = docSnap.data() as StoredOrder;
    if (o.order_status === 'canceled') {
      canceledOrders += 1;
      return;
    }
    if (o.order_status === 'completed' && o.payment_status === 'paid') {
      const amt = Number(o.final_amount ?? 0);
      totalOrders += 1;
      totalRevenue += amt;
      if (o.payment_method === 'cash') cashAmount += amt;
      else transferAmount += amt;
    }
  });

  return { totalOrders, canceledOrders, cashAmount, transferAmount, totalRevenue };
}

export async function previewDailyClosing(
  closingDate: string,
  forceRefresh = false
): Promise<DailyClosingPreview> {
  return cachedFetch(
    `closing:preview:${closingDate}`,
    CLOSING_CACHE_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const [totals, existingSnap] = await Promise.all([
        computeDayTotals(closingDate),
        getDoc(doc(db, 'daily_closings', closingDate)),
      ]);

      return {
        closing_date: closingDate,
        total_orders: totals.totalOrders,
        canceled_orders: totals.canceledOrders,
        cash_amount: totals.cashAmount,
        transfer_amount: totals.transferAmount,
        total_revenue: totals.totalRevenue,
        existing_closing: existingSnap.exists() ? (existingSnap.data() as DailyClosing) : null,
      };
    },
    forceRefresh
  );
}

export async function closeDailyRevenue(closingDate: string, note: string): Promise<DailyClosing> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const todayIso = getVnNowParts().isoDate;
  if (closingDate > todayIso) {
    throw new Error('Không thể chốt doanh thu cho ngày trong tương lai.');
  }

  const totals = await computeDayTotals(closingDate);

  const result = await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ Quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên (Admin) mới có quyền chốt doanh thu.');
    }

    const closingRef = doc(db, 'daily_closings', closingDate);
    const existingSnap = await tx.get(closingRef);
    const existing = existingSnap.exists() ? (existingSnap.data() as DailyClosing) : null;

    if (existing && !existing.is_reopened) {
      throw new Error(
        `Ngày ${closingDate} đã được chốt doanh thu rồi. Vui lòng thực hiện quy trình Mở lại ca có ghi nhận lý do.`
      );
    }

    const nowIso = new Date().toISOString();
    const record: DailyClosing = {
      id: closingDate,
      closing_date: closingDate,
      total_orders: totals.totalOrders,
      cash_amount: totals.cashAmount,
      transfer_amount: totals.transferAmount,
      total_revenue: totals.totalRevenue,
      closed_by: uid,
      closer_name: adminProfile.full_name,
      closed_at: nowIso,
      note: note.trim() || null,
      is_reopened: false,
      reopened_by: existing?.reopened_by ?? null,
      reopener_name: existing?.reopener_name ?? null,
      reopened_at: existing?.reopened_at ?? null,
      reopen_reason: existing?.reopen_reason ?? null,
      reopen_count: existing?.reopen_count ?? 0,
    };

    if (existing) {
      tx.update(closingRef, record as unknown as Record<string, unknown>);
    } else {
      tx.set(closingRef, record);
    }

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'close_daily_revenue',
      table_name: 'daily_closings',
      record_id: closingDate,
      description: `Chốt doanh thu ngày ${closingDate}: ${totals.totalOrders} đơn | Tiền mặt: ${formatVND(totals.cashAmount)} | Chuyển khoản: ${formatVND(totals.transferAmount)} | Tổng: ${formatVND(totals.totalRevenue)}`,
      created_at: nowIso,
    });

    return record;
  });

  invalidateOrderRelatedCaches();
  return result;
}

export async function reopenDailyClosing(closingDate: string, reason: string): Promise<DailyClosing> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new Error('Vui lòng nhập lý do mở lại ca (tối thiểu 3 ký tự).');
  }

  const result = await runTransaction(db, async (tx) => {
    const profileSnap = await tx.get(doc(db, 'profiles', uid));
    if (!profileSnap.exists()) throw new Error('Không tìm thấy hồ sơ Quản trị viên.');
    const adminProfile = profileSnap.data() as Profile;
    if (adminProfile.role !== 'admin' || !adminProfile.is_active) {
      throw new Error('Chỉ Quản trị viên (Admin) mới có quyền mở lại ca chốt doanh thu.');
    }

    const closingRef = doc(db, 'daily_closings', closingDate);
    const existingSnap = await tx.get(closingRef);
    if (!existingSnap.exists()) {
      throw new Error(`Không tìm thấy bản ghi chốt doanh thu ngày ${closingDate}.`);
    }

    const existing = existingSnap.data() as DailyClosing;
    if (existing.is_reopened) {
      throw new Error(`Ca ngày ${closingDate} hiện đang ở trạng thái mở lại.`);
    }

    const nowIso = new Date().toISOString();
    const updated: DailyClosing = {
      ...existing,
      is_reopened: true,
      reopened_by: uid,
      reopener_name: adminProfile.full_name,
      reopened_at: nowIso,
      reopen_reason: cleanReason,
      reopen_count: (existing.reopen_count ?? 0) + 1,
    };

    tx.update(closingRef, {
      is_reopened: true,
      reopened_by: uid,
      reopener_name: adminProfile.full_name,
      reopened_at: nowIso,
      reopen_reason: cleanReason,
      reopen_count: updated.reopen_count,
    });

    const logId = generateIdempotencyKey();
    tx.set(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: adminProfile.full_name,
      action: 'reopen_daily_closing',
      table_name: 'daily_closings',
      record_id: closingDate,
      description: `Mở lại ca ngày ${closingDate} (Số liệu trước mở: ${existing.total_orders} đơn, ${formatVND(existing.total_revenue)}). Lý do: ${cleanReason}`,
      created_at: nowIso,
    });

    return updated;
  });

  invalidateOrderRelatedCaches();
  return result;
}

export async function fetchDailyClosingsHistory(
  maxRows = 60,
  forceRefresh = false
): Promise<DailyClosing[]> {
  return cachedFetch(
    `closing:history:${maxRows}`,
    CLOSING_CACHE_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const snap = await getDocs(
        query(collection(db, 'daily_closings'), orderBy('closing_date', 'desc'), limit(maxRows))
      );
      return snap.docs.map((d) => {
        const row = d.data() as DailyClosing;
        return {
          ...row,
          id: d.id,
          cash_amount: Number(row.cash_amount ?? 0),
          transfer_amount: Number(row.transfer_amount ?? 0),
          total_revenue: Number(row.total_revenue ?? 0),
          closer_name: row.closer_name || 'Quản trị viên',
          reopener_name: row.reopener_name ?? null,
        };
      });
    },
    forceRefresh
  );
}

/**
 * Automatically closes any unclosed past Vietnam days (after 23:59:59 Asia/Ho_Chi_Minh).
 * Deduplicated strictly to ONCE per Vietnam day per session (0 redundant calls).
 */
export async function autoClosePastDaysIfNeeded(): Promise<string[]> {
  const todayIso = getVnNowParts().isoDate;
  if (autoCloseCheckedForVnDate === todayIso) {
    return [];
  }
  if (autoCloseInFlight) {
    return autoCloseInFlight;
  }

  autoCloseInFlight = (async () => {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    const uid = auth.currentUser?.uid;
    if (!uid) return [];

    const yesterdayIso = addDaysToIsoDate(todayIso, -1);

    // Fast path (1 read): check the most recent closing date
    const latestSnap = await getDocs(
      query(collection(db, 'daily_closings'), orderBy('closing_date', 'desc'), limit(1))
    );

    let scanStartIso = addDaysToIsoDate(todayIso, -14);
    if (!latestSnap.empty) {
      const latestDate = String(latestSnap.docs[0].data()?.closing_date || '');
      if (latestDate >= yesterdayIso) {
        autoCloseCheckedForVnDate = todayIso;
        return [];
      }
      const dayAfterLatest = addDaysToIsoDate(latestDate, 1);
      if (dayAfterLatest > scanStartIso) {
        scanStartIso = dayAfterLatest;
      }
    }

    if (scanStartIso > yesterdayIso) {
      autoCloseCheckedForVnDate = todayIso;
      return [];
    }

    const startUtc = new Date(vnDateStartIso(scanStartIso)).toISOString();
    const endUtc = new Date(vnDateStartIso(todayIso)).toISOString();

    const ordersSnap = await getDocs(
      query(
        collection(db, 'orders'),
        where('created_at', '>=', startUtc),
        where('created_at', '<', endUtc),
        orderBy('created_at', 'asc')
      )
    );

    const totalsByDay = new Map<
      string,
      { totalOrders: number; cashAmount: number; transferAmount: number; totalRevenue: number }
    >();

    ordersSnap.forEach((docSnap) => {
      const o = docSnap.data() as StoredOrder;
      if (o.order_status !== 'completed' || o.payment_status !== 'paid') return;

      const dayKey = o.paid_date_vn || getVnNowParts(new Date(o.paid_at || o.created_at)).isoDate;
      if (dayKey >= todayIso) return;

      const curr = totalsByDay.get(dayKey) ?? {
        totalOrders: 0,
        cashAmount: 0,
        transferAmount: 0,
        totalRevenue: 0,
      };
      const amt = Number(o.final_amount ?? 0);
      curr.totalOrders += 1;
      curr.totalRevenue += amt;
      if (o.payment_method === 'cash') curr.cashAmount += amt;
      else curr.transferAmount += amt;
      totalsByDay.set(dayKey, curr);
    });

    if (!latestSnap.empty && !totalsByDay.has(yesterdayIso)) {
      totalsByDay.set(yesterdayIso, {
        totalOrders: 0,
        cashAmount: 0,
        transferAmount: 0,
        totalRevenue: 0,
      });
    }

    const datesToClose = Array.from(totalsByDay.keys()).sort();
    const closedDates: string[] = [];

    for (const dateStr of datesToClose) {
      const dayTotals = totalsByDay.get(dateStr)!;
      const closingRef = doc(db, 'daily_closings', dateStr);

      try {
        const didClose = await runTransaction(db, async (tx) => {
          const existingSnap = await tx.get(closingRef);
          if (existingSnap.exists()) {
            return false;
          }

          const nowIso = new Date().toISOString();
          const record: DailyClosing = {
            id: dateStr,
            closing_date: dateStr,
            total_orders: dayTotals.totalOrders,
            cash_amount: dayTotals.cashAmount,
            transfer_amount: dayTotals.transferAmount,
            total_revenue: dayTotals.totalRevenue,
            closed_by: uid,
            closer_name: 'Hệ thống (Tự động 23:59)',
            closed_at: nowIso,
            note: 'Tự động chốt doanh thu cuối ngày (00:00 – 23:59)',
            is_reopened: false,
            reopened_by: null,
            reopener_name: null,
            reopened_at: null,
            reopen_reason: null,
            reopen_count: 0,
          };

          tx.set(closingRef, record);

          const logId = `autoclose_${dateStr}`;
          tx.set(doc(db, 'audit_logs', logId), {
            id: logId,
            user_id: uid,
            actor_name: 'Hệ thống (Tự động 23:59)',
            action: 'auto_close_daily_revenue',
            table_name: 'daily_closings',
            record_id: dateStr,
            description: `Tự động chốt doanh thu ngày ${dateStr} (00:00 – 23:59): ${dayTotals.totalOrders} đơn | Tiền mặt: ${formatVND(dayTotals.cashAmount)} | Chuyển khoản: ${formatVND(dayTotals.transferAmount)} | Tổng: ${formatVND(dayTotals.totalRevenue)}`,
            created_at: nowIso,
          });

          return true;
        });

        if (didClose) {
          closedDates.push(dateStr);
        }
      } catch {
        // Concurrent close by another device — skip safely
      }
    }

    autoCloseCheckedForVnDate = todayIso;
    if (closedDates.length > 0) {
      invalidateOrderRelatedCaches();
    }
    return closedDates;
  })().finally(() => {
    autoCloseInFlight = null;
  });

  return autoCloseInFlight;
}
