import type {
  ComprehensiveFinanceSummary,
  FinancePeriodPreset,
  PlCashTransaction,
  PlFinanceOpeningBalance,
  PlProduct,
  PlStockIssue,
  PlStockReceipt,
} from '@/types/finance';
import { addDaysToIsoDate, formatVnDate, getVnNowParts } from '@/utils/date';

export type StockHealthStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export function getProductStockStatus(currentStock: number, minStock: number): StockHealthStatus {
  if (currentStock <= 0) return 'out_of_stock';
  if (currentStock <= minStock) return 'low_stock';
  return 'in_stock';
}

export function roundQty(val: number): number {
  return Math.round(val * 100) / 100;
}

export function formatQuantity(val: number): string {
  const rounded = roundQty(val);
  return Number.isInteger(rounded) ? rounded.toLocaleString('vi-VN') : rounded.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
}

export function resolveFinanceDateRange(
  preset: FinancePeriodPreset,
  customStart: string,
  customEnd: string
): { startDate: string; endDate: string; label: string } {
  const now = getVnNowParts();

  switch (preset) {
    case 'today':
      return {
        startDate: now.isoDate,
        endDate: now.isoDate,
        label: `Hôm nay (${formatVnDate(now.isoDate)})`,
      };
    case 'yesterday': {
      const y = addDaysToIsoDate(now.isoDate, -1);
      return {
        startDate: y,
        endDate: y,
        label: `Hôm qua (${formatVnDate(y)})`,
      };
    }
    case 'this_month': {
      const start = `${now.year}-${String(now.month).padStart(2, '0')}-01`;
      return {
        startDate: start,
        endDate: now.isoDate,
        label: `Tháng ${String(now.month).padStart(2, '0')}/${now.year}`,
      };
    }
    case 'last_month': {
      const prevYear = now.month === 1 ? now.year - 1 : now.year;
      const prevMonth = now.month === 1 ? 12 : now.month - 1;
      const start = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
      const thisMonthStart = `${now.year}-${String(now.month).padStart(2, '0')}-01`;
      const end = addDaysToIsoDate(thisMonthStart, -1);
      return {
        startDate: start,
        endDate: end,
        label: `Tháng trước (${String(prevMonth).padStart(2, '0')}/${prevYear})`,
      };
    }
    case 'this_year':
      return {
        startDate: `${now.year}-01-01`,
        endDate: `${now.year}-12-31`,
        label: `Năm ${now.year}`,
      };
    case 'custom': {
      const s = customStart || now.isoDate;
      const e = customEnd && customEnd >= s ? customEnd : s;
      return {
        startDate: s,
        endDate: e,
        label: s === e ? formatVnDate(s) : `${formatVnDate(s)} – ${formatVnDate(e)}`,
      };
    }
  }
}

export function computeComprehensiveFinanceSummary(params: {
  transactions: PlCashTransaction[];
  receipts: PlStockReceipt[];
  issues: PlStockIssue[];
  products: PlProduct[];
  openingBalance: PlFinanceOpeningBalance | null;
  cumulativeCashBalances: { cash_balance: number; transfer_balance: number } | null;
  startDate: string;
  endDate: string;
}): ComprehensiveFinanceSummary {
  const {
    transactions,
    receipts,
    issues,
    products,
    openingBalance,
    cumulativeCashBalances,
    startDate,
    endDate,
  } = params;

  let serviceRevenue = 0;
  let otherIncome = 0;
  let operatingExpense = 0;
  let paidImportExpense = 0;
  let cashIn = 0;
  let cashOut = 0;
  let transferIn = 0;
  let transferOut = 0;

  for (const tx of transactions) {
    if (tx.status !== 'active') continue;
    const amt = Number(tx.amount || 0);

    if (tx.transaction_type === 'income') {
      if (tx.source_type === 'order') {
        serviceRevenue += amt;
      } else {
        otherIncome += amt;
      }
      if (tx.payment_method === 'cash') cashIn += amt;
      else transferIn += amt;
    } else {
      if (tx.source_type === 'stock_receipt') {
        paidImportExpense += amt;
      } else {
        operatingExpense += amt;
      }
      if (tx.payment_method === 'cash') cashOut += amt;
      else transferOut += amt;
    }
  }

  let unpaidImportPayable = 0;
  let totalStockInQty = 0;
  for (const r of receipts) {
    if (r.status !== 'completed') continue;
    if (r.receipt_date >= startDate && r.receipt_date <= endDate) {
      totalStockInQty += Number(r.total_quantity || 0);
      if (r.payment_status === 'unpaid') {
        unpaidImportPayable += Number(r.total_amount || 0);
      }
    }
  }

  let totalStockOutQty = 0;
  for (const iss of issues) {
    if (iss.status !== 'completed') continue;
    if (iss.issue_date >= startDate && iss.issue_date <= endDate) {
      totalStockOutQty += Number(iss.total_quantity || 0);
    }
  }

  let inventoryValue = 0;
  for (const p of products) {
    const stock = Number(p.current_stock || 0);
    const unitCost = Number(p.latest_cost || p.default_cost || 0);
    if (stock > 0 && unitCost > 0) {
      inventoryValue += Math.round(stock * unitCost);
    }
  }

  const totalIncome = serviceRevenue + otherIncome;
  const totalExpense = operatingExpense + paidImportExpense;
  const netCashflow = totalIncome - totalExpense;

  return {
    service_revenue: serviceRevenue,
    other_income: otherIncome,
    total_income: totalIncome,
    operating_expense: operatingExpense,
    paid_import_expense: paidImportExpense,
    unpaid_import_payable: unpaidImportPayable,
    total_expense: totalExpense,
    net_cashflow: netCashflow,
    cash_in: cashIn,
    cash_out: cashOut,
    transfer_in: transferIn,
    transfer_out: transferOut,
    cash_balance: openingBalance ? (cumulativeCashBalances?.cash_balance ?? null) : null,
    transfer_balance: openingBalance ? (cumulativeCashBalances?.transfer_balance ?? null) : null,
    inventory_value: inventoryValue,
    total_stock_in_qty: roundQty(totalStockInQty),
    total_stock_out_qty: roundQty(totalStockOutQty),
  };
}
