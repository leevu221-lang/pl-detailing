import {
  AlertCircle,
  Banknote,
  Check,
  Landmark,
  Layers,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import type { DiscountType, PaymentMethod, UserRole } from '@/types/database';
import type { CartItem } from '@/types/pos';
import type { CartTotals } from '@/utils/pricing';
import { formatPriceRange, formatVND, parseMoneyInput } from '@/utils/format';
import { cn } from '@/utils/cn';

interface CartCheckoutPanelProps {
  items: CartItem[];
  totals: CartTotals;
  itemValidationError: string | null;
  discountType: DiscountType;
  discountValue: number;
  paymentMethod: PaymentMethod;
  note: string;
  submitting: boolean;
  role: UserRole;
  isOnline: boolean;
  onUpdateQuantity: (cartKey: string, delta: number) => void;
  onUpdatePrice: (cartKey: string, newPrice: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
  onDiscountTypeChange: (type: DiscountType) => void;
  onDiscountValueChange: (val: number) => void;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  onNoteChange: (note: string) => void;
  onCheckout: () => void;
}

export function CartCheckoutPanel({
  items,
  totals,
  itemValidationError,
  discountType,
  discountValue,
  paymentMethod,
  note,
  submitting,
  role,
  isOnline,
  onUpdateQuantity,
  onUpdatePrice,
  onRemoveItem,
  onClearCart,
  onDiscountTypeChange,
  onDiscountValueChange,
  onPaymentMethodChange,
  onNoteChange,
  onCheckout,
}: CartCheckoutPanelProps) {
  const isAdmin = role === 'admin';
  const blockingError = itemValidationError || totals.discountError;
  const canCheckout = items.length > 0 && !blockingError && !submitting && isOnline;

  return (
    <div className="flex h-full flex-col bg-white lg:rounded-3xl lg:border lg:border-slate-200/80 lg:shadow-sm lg:overflow-hidden">
      {/* Desktop Panel Header */}
      <div className="hidden lg:flex items-center justify-between bg-navy-gradient px-5 py-4 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-electric-gradient">
            <ShoppingCart className="h-4.5 w-4.5 text-white" />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">Chi tiết đơn hàng</h2>
            <p className="text-xs text-blue-200/80">
              {totals.itemCount > 0 ? `${totals.itemCount} dịch vụ trong giỏ` : 'Chưa chọn dịch vụ'}
            </p>
          </div>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            disabled={submitting}
            className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-blue-100 hover:bg-rose-500/25 hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Xóa giỏ
          </button>
        )}
      </div>

      {/* Items List */}
      <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[#F4F7FC] text-slate-300">
              <ShoppingCart className="h-8 w-8" />
            </div>
            <p className="mt-3 text-sm font-bold text-[#17243A]">Giỏ hàng đang trống</p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Chạm vào dịch vụ hoặc combo bên trái để thêm nhanh vào đơn thanh toán.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const canEditPrice = item.is_variable_price || isAdmin;
              const isOutOfRange =
                item.is_variable_price &&
                ((item.min_price != null && item.unit_price < item.min_price) ||
                  (item.max_price != null && item.unit_price > item.max_price));

              return (
                <div key={item.cart_key} className="py-3 first:pt-1">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F4F7FC] text-[#0878F9]">
                      {item.item_type === 'combo' ? (
                        <Layers className="h-5 w-5" />
                      ) : (
                        <ShieldCheck className="h-5 w-5" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#17243A]">{item.name}</p>
                          {item.is_variable_price && (
                            <p className="text-[11px] font-medium text-slate-500">
                              Khoảng giá: {formatPriceRange(item.min_price, item.max_price)}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.cart_key)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Xóa ${item.name}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        {/* Price display or authorized input */}
                        {canEditPrice ? (
                          <div className="relative w-32">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Đơn giá ${item.name}`}
                              value={
                                item.unit_price > 0
                                  ? Math.round(item.unit_price).toLocaleString('vi-VN')
                                  : ''
                              }
                              onChange={(e) =>
                                onUpdatePrice(item.cart_key, parseMoneyInput(e.target.value))
                              }
                              className={cn(
                                'w-full rounded-xl border bg-[#F4F7FC] py-1 pr-6 pl-2.5 font-semibold tabular-nums outline-none',
                                isOutOfRange
                                  ? 'border-rose-400 bg-rose-50 text-rose-700'
                                  : 'border-slate-200 text-[#17243A] focus:border-[#0878F9] focus:bg-white'
                              )}
                            />
                            <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                              đ
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-slate-500 tabular-nums">
                            {formatVND(item.unit_price)}
                          </span>
                        )}

                        {/* Stepper */}
                        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F4F7FC] p-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.cart_key, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#17243A] shadow-2xs hover:bg-slate-100"
                            aria-label="Giảm số lượng"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-7 text-center text-sm font-bold text-[#17243A] tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.cart_key, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#17243A] shadow-2xs hover:bg-slate-100"
                            aria-label="Tăng số lượng"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Line Subtotal */}
                        <span className="ml-auto text-sm font-extrabold text-[#17243A] tabular-nums">
                          {formatVND(item.unit_price * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Checkout Calculations & Controls */}
      <div className="border-t border-slate-200/80 bg-[#F8FAFE] px-4 py-4 sm:px-5 space-y-3.5">
        {/* Validation Error */}
        {blockingError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{blockingError}</span>
          </div>
        )}

        {/* Subtotal & Discount */}
        <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-3.5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-slate-600">
              Tạm tính ({totals.itemCount} dịch vụ)
            </span>
            <span className="font-bold text-[#17243A] tabular-nums">
              {formatVND(totals.totalAmount)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-600 shrink-0">Giảm giá</span>

            <div className="flex items-center gap-1.5">
              {/* Toggle đ / % matching mockup */}
              <div className="inline-flex rounded-xl border border-slate-200 bg-[#F4F7FC] p-0.5">
                <button
                  type="button"
                  onClick={() => onDiscountTypeChange('amount')}
                  className={cn(
                    'rounded-lg px-2.5 py-1 text-xs font-bold transition',
                    discountType === 'amount'
                      ? 'bg-electric-gradient text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#17243A]'
                  )}
                >
                  đ
                </button>
                <button
                  type="button"
                  onClick={() => onDiscountTypeChange('percent')}
                  className={cn(
                    'rounded-lg px-2.5 py-1 text-xs font-bold transition',
                    discountType === 'percent'
                      ? 'bg-electric-gradient text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#17243A]'
                  )}
                >
                  %
                </button>
              </div>

              <div className="relative w-28 sm:w-32">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Giá trị giảm giá"
                  value={
                    discountValue > 0
                      ? discountType === 'amount'
                        ? discountValue.toLocaleString('vi-VN')
                        : String(discountValue)
                      : ''
                  }
                  onChange={(e) => {
                    const parsed = parseMoneyInput(e.target.value);
                    onDiscountValueChange(parsed);
                  }}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] py-1.5 pr-7 pl-2.5 text-right font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white"
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs font-bold text-slate-400">
                  {discountType === 'amount' ? 'đ' : '%'}
                </span>
              </div>
            </div>
          </div>

          {totals.discountAmount > 0 && discountType === 'percent' && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Quy đổi tiền giảm</span>
              <span className="font-semibold text-rose-600 tabular-nums">
                -{formatVND(totals.discountAmount)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
            <span className="text-base font-extrabold text-[#17243A]">Tổng thanh toán</span>
            <span className="text-xl font-black text-[#0878F9] tabular-nums">
              {formatVND(totals.finalAmount)}
            </span>
          </div>
        </div>

        {/* Payment Method Selection (Mockup Screen 2 style) */}
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Phương thức thanh toán
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onPaymentMethodChange('cash')}
              className={cn(
                'flex items-center gap-2.5 rounded-2xl border-2 px-3.5 py-3 text-left transition',
                paymentMethod === 'cash'
                  ? 'border-[#0878F9] bg-blue-50/70 text-[#0878F9] shadow-xs'
                  : 'border-slate-200 bg-white text-[#17243A] hover:border-slate-300'
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                  paymentMethod === 'cash' ? 'border-[#0878F9]' : 'border-slate-300'
                )}
              >
                {paymentMethod === 'cash' && (
                  <span className="h-2 w-2 rounded-full bg-[#0878F9]" />
                )}
              </span>
              <Banknote className="h-4.5 w-4.5 shrink-0" />
              <span className="text-sm font-bold">Tiền mặt</span>
            </button>

            <button
              type="button"
              onClick={() => onPaymentMethodChange('transfer')}
              className={cn(
                'flex items-center gap-2.5 rounded-2xl border-2 px-3.5 py-3 text-left transition',
                paymentMethod === 'transfer'
                  ? 'border-[#0878F9] bg-blue-50/70 text-[#0878F9] shadow-xs'
                  : 'border-slate-200 bg-white text-[#17243A] hover:border-slate-300'
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                  paymentMethod === 'transfer' ? 'border-[#0878F9]' : 'border-slate-300'
                )}
              >
                {paymentMethod === 'transfer' && (
                  <span className="h-2 w-2 rounded-full bg-[#0878F9]" />
                )}
              </span>
              <Landmark className="h-4.5 w-4.5 shrink-0" />
              <span className="text-sm font-bold">Chuyển khoản</span>
            </button>
          </div>
        </div>

        {/* Optional Note */}
        <div>
          <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
            Ghi chú (tùy chọn)
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Nhập biển số xe, dòng xe hoặc ghi chú..."
            className="w-full resize-none rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:ring-2 focus:ring-[#0878F9]/15"
          />
        </div>

        {/* Main Checkout CTA */}
        <button
          type="button"
          disabled={!canCheckout}
          onClick={onCheckout}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-electric-gradient py-3.5 text-base font-extrabold text-white shadow-lg shadow-[#0878F9]/30 transition hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Đang thanh toán & lưu đơn...
            </>
          ) : (
            <>
              <Check className="h-5 w-5 stroke-[2.75]" />
              THANH TOÁN & LƯU ĐƠN
            </>
          )}
        </button>
      </div>
    </div>
  );
}
