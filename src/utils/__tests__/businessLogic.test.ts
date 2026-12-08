import { describe, expect, it } from 'vitest';
import { calculateCartTotals, generateIdempotencyKey, validateItemUnitPrice } from '../pricing';
import { formatCompactVND, formatPriceRange, formatVND, parseMoneyInput } from '../format';
import { addDaysToIsoDate, resolveRevenueDateRange, vnDateStartIso } from '../date';
import type { CartItem } from '@/types/pos';

describe('PL DETAILING — Currency Formatting', () => {
  it('formats Vietnamese currency as 150.000đ', () => {
    expect(formatVND(150000)).toBe('150.000đ');
    expect(formatVND(35000)).toBe('35.000đ');
    expect(formatVND(0)).toBe('0đ');
  });

  it('formats variable price range cleanly', () => {
    expect(formatPriceRange(35000, 60000)).toBe('35.000đ – 60.000đ');
    expect(formatPriceRange(25000, 80000)).toBe('25.000đ – 80.000đ');
  });

  it('parses formatted money inputs safely', () => {
    expect(parseMoneyInput('150.000đ')).toBe(150000);
    expect(parseMoneyInput('abc')).toBe(0);
  });

  it('formats compact chart axis labels', () => {
    expect(formatCompactVND(400000)).toBe('400K');
    expect(formatCompactVND(1250000)).toBe('1.3Tr');
  });
});

describe('PL DETAILING — Cart Totals & Discount Validation', () => {
  const sampleItems: CartItem[] = [
    {
      cart_key: 'service:1',
      item_id: '1',
      item_type: 'service',
      name: 'Rửa chi tiết',
      unit_price: 45000,
      default_price: 45000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
      quantity: 1,
    },
    {
      cart_key: 'service:2',
      item_id: '2',
      item_type: 'service',
      name: 'Dưỡng bóng',
      unit_price: 15000,
      default_price: 15000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
      quantity: 1,
    },
    {
      cart_key: 'service:3',
      item_id: '3',
      item_type: 'service',
      name: 'Vệ sinh nồi',
      unit_price: 100000,
      default_price: 100000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
      quantity: 1,
    },
  ];

  it('computes fixed amount discount accurately', () => {
    const res = calculateCartTotals(sampleItems, 'amount', 10000);
    expect(res.itemCount).toBe(3);
    expect(res.totalAmount).toBe(160000);
    expect(res.discountAmount).toBe(10000);
    expect(res.finalAmount).toBe(150000);
    expect(res.discountError).toBeNull();
  });

  it('computes percentage discount accurately', () => {
    const res = calculateCartTotals(sampleItems, 'percent', 10);
    expect(res.discountAmount).toBe(16000);
    expect(res.finalAmount).toBe(144000);
    expect(res.discountError).toBeNull();
  });

  it('blocks discount exceeding total order value or > 100%', () => {
    const overAmount = calculateCartTotals(sampleItems, 'amount', 200000);
    expect(overAmount.discountError).not.toBeNull();

    const overPercent = calculateCartTotals(sampleItems, 'percent', 120);
    expect(overPercent.discountError).not.toBeNull();
  });
});

describe('PL DETAILING — Role Pricing Rules & Idempotency', () => {
  it('enforces min/max bounds on variable price services', () => {
    const base = {
      name: 'Tẩy nhựa đường',
      default_price: 25000,
      min_price: 25000,
      max_price: 80000,
      is_variable_price: true,
    };

    expect(validateItemUnitPrice({ ...base, unit_price: 50000 }, 'staff')).toBeNull();
    expect(validateItemUnitPrice({ ...base, unit_price: 20000 }, 'staff')).not.toBeNull();
    expect(validateItemUnitPrice({ ...base, unit_price: 90000 }, 'staff')).not.toBeNull();
  });

  it('forbids staff from modifying fixed service price while allowing admin', () => {
    const fixed = {
      name: 'Rửa cơ bản',
      default_price: 35000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
      unit_price: 20000,
    };

    expect(validateItemUnitPrice(fixed, 'staff')).not.toBeNull();
    expect(validateItemUnitPrice(fixed, 'admin')).toBeNull();
  });

  it('generates unique UUID v4 idempotency keys', () => {
    const k1 = generateIdempotencyKey();
    const k2 = generateIdempotencyKey();
    expect(k1).not.toBe(k2);
    expect(k1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });
});

describe('PL DETAILING — Asia/Ho_Chi_Minh Date Ranges', () => {
  it('computes +07:00 boundaries accurately for day, month, and year', () => {
    expect(vnDateStartIso('2026-12-08')).toBe('2026-12-08T00:00:00+07:00');
    expect(addDaysToIsoDate('2026-12-31', 1)).toBe('2027-01-01');

    const monthRange = resolveRevenueDateRange('pick_month', {
      selectedDate: '2026-12-08',
      selectedMonth: '2026-12',
      selectedYear: 2026,
      customStart: '2026-12-01',
      customEnd: '2026-12-08',
    });
    expect(monthRange.startIso).toBe('2026-12-01T00:00:00+07:00');
    expect(monthRange.endIso).toBe('2027-01-01T00:00:00+07:00');
    expect(monthRange.granularity).toBe('day');

    const yearRange = resolveRevenueDateRange('pick_year', {
      selectedDate: '2026-12-08',
      selectedMonth: '2026-12',
      selectedYear: 2026,
      customStart: '2026-12-01',
      customEnd: '2026-12-08',
    });
    expect(yearRange.startIso).toBe('2026-01-01T00:00:00+07:00');
    expect(yearRange.endIso).toBe('2027-01-01T00:00:00+07:00');
    expect(yearRange.granularity).toBe('month');
  });
});
