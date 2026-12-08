export type UserRole = 'admin' | 'staff';

export type PaymentMethod = 'cash' | 'transfer';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';
export type OrderStatus = 'completed' | 'canceled';
export type OrderItemType = 'service' | 'combo';
export type DiscountType = 'amount' | 'percent';

export interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  email: string | null;
  username: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  icon_key: string;
  is_combo_category: boolean;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number;
  min_price: number | null;
  max_price: number | null;
  is_variable_price: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  category?: Category;
}

export interface ComboItem {
  id: string;
  combo_id: string;
  service_id: string;
  quantity: number;
  service?: Pick<Service, 'id' | 'name' | 'price' | 'is_active'>;
}

export interface Combo {
  id: string;
  name: string;
  description: string | null;
  price: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  combo_items?: ComboItem[];
}

export interface Order {
  id: string;
  order_code: string;
  total_amount: number;
  discount_amount: number;
  final_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  note: string | null;
  created_by: string;
  created_at: string;
  paid_at: string | null;
  canceled_at: string | null;
  canceled_by: string | null;
  cancel_reason: string | null;
  idempotency_key: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  service_id: string | null;
  combo_id: string | null;
  item_name_snapshot: string;
  item_type: OrderItemType;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface OrderWithDetails extends Order {
  order_items: OrderItem[];
  creator_name?: string;
  canceler_name?: string | null;
}

export interface StoreSettings {
  id: string;
  store_name: string;
  address: string;
  phone: string;
  logo_url: string | null;
  invoice_footer: string;
  bank_code?: string;
  bank_account_number?: string;
  bank_account_name?: string;
  updated_at: string;
}

export interface DailyClosing {
  id: string;
  closing_date: string;
  total_orders: number;
  cash_amount: number;
  transfer_amount: number;
  total_revenue: number;
  closed_by: string;
  closed_at: string;
  note: string | null;
  is_reopened: boolean;
  reopened_by: string | null;
  reopened_at: string | null;
  reopen_reason: string | null;
  reopen_count: number;
  closer_name?: string;
  reopener_name?: string | null;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  description: string;
  created_at: string;
  actor_name?: string;
}
