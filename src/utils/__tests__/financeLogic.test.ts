import { describe, expect, it } from 'vitest';
import type {
  PlCashTransaction,
  PlFinanceOpeningBalance,
  PlProduct,
  PlStockIssue,
  PlStockReceipt,
} from '@/types/finance';
import {
  computeComprehensiveFinanceSummary,
  formatQuantity,
  getProductStockStatus,
  resolveFinanceDateRange,
  roundQty,
} from '@/utils/finance';

function makeProduct(partial: Partial<PlProduct>): PlProduct {
  return {
    id: 'p1',
    name: 'Dung dịch rửa xe',
    unit: 'Can',
    default_cost: 200000,
    latest_cost: 220000,
    opening_stock: 0,
    total_in: 10,
    total_out: 4,
    current_stock: 6,
    min_stock: 2,
    is_active: true,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    ...partial,
  };
}

function makeCashTx(partial: Partial<PlCashTransaction>): PlCashTransaction {
  return {
    id: 'tx1',
    transaction_code: 'PT000001',
    transaction_date: '2026-12-08',
    transaction_type: 'income',
    category: 'Thu khác',
    description: 'Thu test',
    amount: 100000,
    payment_method: 'cash',
    source_type: 'manual',
    source_id: null,
    status: 'active',
    note: null,
    created_by: 'admin1',
    creator_name: 'Admin',
    created_at: '2026-12-08T08:00:00.000Z',
    updated_at: '2026-12-08T08:00:00.000Z',
    canceled_at: null,
    canceled_by: null,
    ...partial,
  };
}

function makeReceipt(partial: Partial<PlStockReceipt>): PlStockReceipt {
  return {
    id: 'r1',
    receipt_code: 'PN000001',
    supplier_name: 'NPP A',
    receipt_date: '2026-12-08',
    total_quantity: 5,
    total_amount: 1000000,
    payment_status: 'paid',
    payment_method: 'transfer',
    status: 'completed',
    paid_at: '2026-12-08T09:00:00.000Z',
    note: null,
    items: [],
    created_by: 'admin1',
    creator_name: 'Admin',
    created_at: '2026-12-08T09:00:00.000Z',
    canceled_at: null,
    canceled_by: null,
    canceler_name: null,
    ...partial,
  };
}

function makeIssue(partial: Partial<PlStockIssue>): PlStockIssue {
  return {
    id: 'i1',
    issue_code: 'PX000001',
    issue_date: '2026-12-08',
    issue_type: 'service_use',
    total_quantity: 2,
    total_cost_value: 440000,
    status: 'completed',
    note: null,
    items: [],
    created_by: 'admin1',
    creator_name: 'Admin',
    created_at: '2026-12-08T10:00:00.000Z',
    canceled_at: null,
    canceled_by: null,
    canceler_name: null,
    ...partial,
  };
}

describe('PL DETAILING Inventory & Finance Business Logic', () => {
  it('classifies product stock health accurately (in_stock / low_stock / out_of_stock)', () => {
    expect(getProductStockStatus(0, 2)).toBe('out_of_stock');
    expect(getProductStockStatus(-1, 2)).toBe('out_of_stock');
    expect(getProductStockStatus(2, 2)).toBe('low_stock');
    expect(getProductStockStatus(1.5, 2)).toBe('low_stock');
    expect(getProductStockStatus(3, 2)).toBe('in_stock');
  });

  it('rounds and formats fractional quantities cleanly', () => {
    expect(roundQty(0.1 + 0.2)).toBe(0.3);
    expect(formatQuantity(5)).toBe('5');
    expect(formatQuantity(2.5)).toBe('2,5');
  });

  it('computes all 10 comprehensive finance & inventory KPIs without double counting or counting unpaid debt', () => {
    const transactions: PlCashTransaction[] = [
      // Auto-synced service revenue from POS order
      makeCashTx({
        id: 'order_1',
        transaction_code: 'DH000001',
        transaction_type: 'income',
        category: 'Doanh thu dịch vụ',
        source_type: 'order',
        source_id: '1',
        amount: 1500000,
        payment_method: 'transfer',
      }),
      // Manual other income
      makeCashTx({
        id: 'tx_in_1',
        transaction_code: 'PT000001',
        transaction_type: 'income',
        category: 'Thu khác',
        source_type: 'manual',
        amount: 200000,
        payment_method: 'cash',
      }),
      // Canceled manual income (MUST be excluded)
      makeCashTx({
        id: 'tx_in_canceled',
        transaction_code: 'PT000002',
        transaction_type: 'income',
        category: 'Thu khác',
        source_type: 'manual',
        amount: 999000,
        status: 'canceled',
      }),
      // Auto-synced PAID stock receipt expense
      makeCashTx({
        id: 'receipt_r1',
        transaction_code: 'PC000001',
        transaction_type: 'expense',
        category: 'Nhập hàng',
        source_type: 'stock_receipt',
        source_id: 'r1',
        amount: 600000,
        payment_method: 'transfer',
      }),
      // Manual operating expense
      makeCashTx({
        id: 'tx_out_1',
        transaction_code: 'PC000002',
        transaction_type: 'expense',
        category: 'Tiền điện nước',
        source_type: 'manual',
        amount: 350000,
        payment_method: 'cash',
      }),
      // Canceled expense (MUST be excluded)
      makeCashTx({
        id: 'tx_out_canceled',
        transaction_code: 'PC000003',
        transaction_type: 'expense',
        category: 'Sửa chữa',
        source_type: 'manual',
        amount: 500000,
        status: 'canceled',
      }),
    ];

    const receipts: PlStockReceipt[] = [
      // Paid receipt (in range)
      makeReceipt({
        id: 'r1',
        receipt_date: '2026-12-08',
        total_quantity: 5,
        total_amount: 600000,
        payment_status: 'paid',
      }),
      // Unpaid receipt (in range — MUST NOT count in total_expense, tracked separately in unpaid_import_payable)
      makeReceipt({
        id: 'r2',
        receipt_code: 'PN000002',
        receipt_date: '2026-12-08',
        total_quantity: 3,
        total_amount: 450000,
        payment_status: 'unpaid',
        paid_at: null,
      }),
      // Canceled receipt (MUST be excluded)
      makeReceipt({
        id: 'r3',
        receipt_code: 'PN000003',
        receipt_date: '2026-12-08',
        total_quantity: 10,
        total_amount: 2000000,
        status: 'canceled',
      }),
      // Out-of-range receipt (MUST be excluded)
      makeReceipt({
        id: 'r4',
        receipt_code: 'PN000004',
        receipt_date: '2026-11-01',
        total_quantity: 20,
        total_amount: 3000000,
        payment_status: 'unpaid',
      }),
    ];

    const issues: PlStockIssue[] = [
      makeIssue({ id: 'i1', issue_date: '2026-12-08', total_quantity: 2.5 }),
      makeIssue({ id: 'i2', issue_date: '2026-12-08', total_quantity: 4, status: 'canceled' }),
    ];

    const products: PlProduct[] = [
      makeProduct({ id: 'p1', current_stock: 6, latest_cost: 220000 }), // 1,320,000
      makeProduct({ id: 'p2', current_stock: 10, latest_cost: 0, default_cost: 25000 }), // 250,000
      makeProduct({ id: 'p3', current_stock: 0, latest_cost: 100000 }), // 0
    ];

    const openingBalance: PlFinanceOpeningBalance = {
      cash_opening_balance: 5000000,
      transfer_opening_balance: 10000000,
      opening_date: '2026-12-01',
      updated_at: '2026-12-01T00:00:00.000Z',
    };

    const summary = computeComprehensiveFinanceSummary({
      transactions,
      receipts,
      issues,
      products,
      openingBalance,
      cumulativeCashBalances: {
        cash_balance: 5000000 + 200000 - 350000,
        transfer_balance: 10000000 + 1500000 - 600000,
      },
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });

    expect(summary.service_revenue).toBe(1500000);
    expect(summary.other_income).toBe(200000);
    expect(summary.total_income).toBe(1700000);

    expect(summary.operating_expense).toBe(350000);
    expect(summary.paid_import_expense).toBe(600000);
    expect(summary.total_expense).toBe(950000); // Unpaid 450,000 strictly excluded!
    expect(summary.unpaid_import_payable).toBe(450000);

    expect(summary.net_cashflow).toBe(1700000 - 950000); // 750,000
    expect(summary.cash_balance).toBe(4850000);
    expect(summary.transfer_balance).toBe(10900000);

    expect(summary.inventory_value).toBe(1320000 + 250000); // 1,570,000
    expect(summary.total_stock_in_qty).toBe(8); // 5 + 3 (canceled & out-of-range excluded)
    expect(summary.total_stock_out_qty).toBe(2.5); // canceled excluded
  });

  it('returns null cash/transfer balances when opening balance is not configured', () => {
    const summary = computeComprehensiveFinanceSummary({
      transactions: [],
      receipts: [],
      issues: [],
      products: [],
      openingBalance: null,
      cumulativeCashBalances: null,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });

    expect(summary.cash_balance).toBeNull();
    expect(summary.transfer_balance).toBeNull();
  });

  it('resolves custom date range safely when endDate < startDate', () => {
    const r = resolveFinanceDateRange('custom', '2026-12-10', '2026-12-05');
    expect(r.startDate).toBe('2026-12-10');
    expect(r.endDate).toBe('2026-12-10');
  });
});
