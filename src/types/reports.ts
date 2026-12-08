import type { DailyClosing, PaymentMethod } from './database';

export type RevenueFilterPreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'pick_date'
  | 'pick_month'
  | 'pick_year'
  | 'custom_range';

export type ReportGranularity = 'hour' | 'day' | 'month';

export interface RevenueSummary {
  total_revenue: number;
  total_orders: number;
  avg_order_value: number;
  total_discount: number;
  service_revenue: number;
  combo_revenue: number;
  cash_revenue: number;
  transfer_revenue: number;
  prev_total_revenue: number;
  scope: 'all' | 'own';
}

export interface RevenueChartPoint {
  key: string;
  label: string;
  revenue: number;
  orders: number;
  cash: number;
  transfer: number;
}

export interface TopSellingItem {
  item_name: string;
  quantity_sold: number;
  order_count: number;
  revenue: number;
}

export interface PaymentBreakdownItem {
  payment_method: PaymentMethod;
  order_count: number;
  revenue: number;
}

export interface RevenueReport {
  summary: RevenueSummary;
  chart_data: RevenueChartPoint[];
  top_services: TopSellingItem[];
  top_combos: TopSellingItem[];
  payment_breakdown: PaymentBreakdownItem[];
}

export interface DailyClosingPreview {
  closing_date: string;
  total_orders: number;
  canceled_orders: number;
  cash_amount: number;
  transfer_amount: number;
  total_revenue: number;
  existing_closing: DailyClosing | null;
}
