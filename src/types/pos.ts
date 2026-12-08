import type { DiscountType, Order, OrderItem, OrderItemType, PaymentMethod } from './database';

export interface CartItem {
  cart_key: string;
  item_id: string;
  item_type: OrderItemType;
  name: string;
  unit_price: number;
  default_price: number;
  min_price: number | null;
  max_price: number | null;
  is_variable_price: boolean;
  quantity: number;
}

export interface CheckoutPayload {
  items: Array<{
    item_id: string;
    item_type: OrderItemType;
    quantity: number;
    unit_price: number;
  }>;
  payment_method: PaymentMethod;
  discount_type: DiscountType;
  discount_value: number;
  note: string;
  idempotency_key: string;
}

export interface CheckoutResult {
  already_exists: boolean;
  order: Order;
  items: OrderItem[];
  creator_name: string;
}
