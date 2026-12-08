import type { PaymentMethod } from './database';

export type CashTransactionType = 'income' | 'expense';
export type CashSourceType = 'manual' | 'stock_receipt' | 'order';
export type CashTransactionStatus = 'active' | 'canceled';

export type ReceiptPaymentStatus = 'paid' | 'unpaid';
export type StockDocumentStatus = 'completed' | 'canceled';
export type StockIssuePurpose = 'service_use' | 'other';
export type StockMovementType = 'receipt' | 'receipt_cancel' | 'issue' | 'issue_cancel';

export const MANUAL_INCOME_CATEGORIES = [
  'Thu khác',
  'Thu hồi công nợ',
  'Khác',
] as const;

export const MANUAL_EXPENSE_CATEGORIES = [
  'Mua hàng / Vật tư',
  'Tiền điện nước',
  'Mặt bằng',
  'Nhân công',
  'Sửa chữa',
  'Chi phí vận hành',
  'Chi khác',
] as const;

export const PRODUCT_UNIT_OPTIONS = [
  'Chai',
  'Can',
  'Lít',
  'Cái',
  'Hộp',
  'Bình',
  'Túi',
  'Bộ',
  'Cuộn',
  'Kg',
] as const;

export interface PlProduct {
  id: string;
  name: string;
  unit: string;
  default_cost: number;
  latest_cost: number;
  opening_stock: number;
  total_in: number;
  total_out: number;
  current_stock: number;
  min_stock: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PlStockReceiptItem {
  id: string;
  receipt_id: string;
  product_id: string;
  product_name_snapshot: string;
  unit_snapshot: string;
  quantity: number;
  unit_cost: number;
  subtotal: number;
}

export interface PlStockReceipt {
  id: string;
  receipt_code: string;
  supplier_name: string | null;
  receipt_date: string; // YYYY-MM-DD
  total_quantity: number;
  total_amount: number;
  payment_status: ReceiptPaymentStatus;
  payment_method: PaymentMethod;
  status: StockDocumentStatus;
  paid_at: string | null;
  note: string | null;
  items: PlStockReceiptItem[];
  created_by: string;
  creator_name: string;
  created_at: string;
  canceled_at: string | null;
  canceled_by: string | null;
  canceler_name: string | null;
}

export interface PlStockIssueItem {
  id: string;
  issue_id: string;
  product_id: string;
  product_name_snapshot: string;
  unit_snapshot: string;
  quantity: number;
  unit_cost_snapshot: number;
}

export interface PlStockIssue {
  id: string;
  issue_code: string;
  issue_date: string; // YYYY-MM-DD
  issue_type: StockIssuePurpose;
  total_quantity: number;
  total_cost_value: number;
  status: StockDocumentStatus;
  note: string | null;
  items: PlStockIssueItem[];
  created_by: string;
  creator_name: string;
  created_at: string;
  canceled_at: string | null;
  canceled_by: string | null;
  canceler_name: string | null;
}

export interface PlStockMovement {
  id: string;
  product_id: string;
  movement_type: StockMovementType;
  reference_id: string;
  reference_code: string;
  quantity_in: number;
  quantity_out: number;
  unit_cost: number;
  created_at: string;
}

export interface PlCashTransaction {
  id: string;
  transaction_code: string;
  transaction_date: string; // YYYY-MM-DD
  transaction_type: CashTransactionType;
  category: string;
  description: string;
  amount: number;
  payment_method: PaymentMethod;
  source_type: CashSourceType;
  source_id: string | null;
  status: CashTransactionStatus;
  note: string | null;
  created_by: string;
  creator_name: string;
  created_at: string;
  updated_at: string;
  canceled_at: string | null;
  canceled_by: string | null;
}

export interface PlFinanceOpeningBalance {
  cash_opening_balance: number;
  transfer_opening_balance: number;
  opening_date: string; // YYYY-MM-DD
  updated_at: string;
}

export type FinancePeriodPreset =
  | 'today'
  | 'yesterday'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface ComprehensiveFinanceSummary {
  service_revenue: number;
  other_income: number;
  total_income: number;
  operating_expense: number;
  paid_import_expense: number;
  unpaid_import_payable: number;
  total_expense: number;
  net_cashflow: number;
  cash_in: number;
  cash_out: number;
  transfer_in: number;
  transfer_out: number;
  cash_balance: number | null;
  transfer_balance: number | null;
  inventory_value: number;
  total_stock_in_qty: number;
  total_stock_out_qty: number;
}
