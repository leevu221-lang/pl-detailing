import type { DiscountType, UserRole } from '@/types/database';
import type { CartItem } from '@/types/pos';

export interface CartTotals {
  itemCount: number;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  discountError: string | null;
}

export function calculateCartTotals(
  items: CartItem[],
  discountType: DiscountType,
  discountValue: number
): CartTotals {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmount = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);

  let discountAmount = 0;
  let discountError: string | null = null;

  if (discountValue < 0 || !Number.isFinite(discountValue)) {
    discountError = 'Giá trị giảm giá không hợp lệ.';
  } else if (discountType === 'percent') {
    if (discountValue > 100) {
      discountError = 'Giảm giá theo % không được vượt quá 100%.';
      discountAmount = totalAmount;
    } else {
      discountAmount = Math.round((totalAmount * discountValue) / 100);
    }
  } else {
    if (discountValue > totalAmount) {
      discountError = 'Số tiền giảm giá không được vượt quá tổng tiền đơn.';
      discountAmount = totalAmount;
    } else {
      discountAmount = Math.round(discountValue);
    }
  }

  const finalAmount = Math.max(0, totalAmount - discountAmount);

  return {
    itemCount,
    totalAmount,
    discountAmount,
    finalAmount,
    discountError,
  };
}

export function validateItemUnitPrice(
  item: Pick<CartItem, 'name' | 'unit_price' | 'default_price' | 'min_price' | 'max_price' | 'is_variable_price'>,
  role: UserRole
): string | null {
  if (!Number.isFinite(item.unit_price) || item.unit_price < 0) {
    return `Đơn giá "${item.name}" không hợp lệ.`;
  }

  if (item.is_variable_price) {
    if (item.min_price != null && item.unit_price < item.min_price) {
      return `Giá "${item.name}" không được thấp hơn ${item.min_price.toLocaleString('vi-VN')}đ.`;
    }
    if (item.max_price != null && item.unit_price > item.max_price) {
      return `Giá "${item.name}" không được cao hơn ${item.max_price.toLocaleString('vi-VN')}đ.`;
    }
    return null;
  }

  if (role === 'staff' && item.unit_price !== item.default_price) {
    return `Nhân viên không được thay đổi giá cố định của "${item.name}".`;
  }

  return null;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4 generator
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
