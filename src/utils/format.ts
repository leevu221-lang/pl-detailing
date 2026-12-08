/**
 * Format VND currency in PL DETAILING standard: 150.000đ
 */
export function formatVND(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '0đ';
  const rounded = Math.round(num);
  return `${rounded.toLocaleString('vi-VN')}đ`;
}

/**
 * Format compact chart axis value (e.g., 1.2M, 400K, 0)
 */
export function formatCompactVND(amount: number): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num) || num === 0) return '0';
  if (Math.abs(num) >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}T`;
  }
  if (Math.abs(num) >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}Tr`;
  }
  if (Math.abs(num) >= 1_000) {
    return `${Math.round(num / 1_000)}K`;
  }
  return `${Math.round(num)}`;
}

/**
 * Format price range for variable price services
 */
export function formatPriceRange(minPrice: number | null, maxPrice: number | null): string {
  if (minPrice == null || maxPrice == null) return '0đ';
  if (minPrice === maxPrice) return formatVND(minPrice);
  return `${formatVND(minPrice)} – ${formatVND(maxPrice)}`;
}

/**
 * Parse Vietnamese numeric input safely
 */
export function parseMoneyInput(raw: string): number {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatPaymentMethod(method: 'cash' | 'transfer'): string {
  return method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản';
}

export function formatOrderStatus(status: 'completed' | 'canceled'): string {
  return status === 'completed' ? 'Đã thanh toán' : 'Đã hủy';
}

export function formatRoleLabel(role: 'admin' | 'staff'): string {
  return role === 'admin' ? 'Quản trị viên' : 'Nhân viên';
}
