import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Tag,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { VariablePriceModal } from '@/components/pos/VariablePriceModal';
import { CartCheckoutPanel } from '@/components/pos/CartCheckoutPanel';
import { InvoicePrintModal } from '@/components/invoice/InvoicePrintModal';
import { useAuth } from '@/hooks/useAuth';
import { useCatalog } from '@/hooks/useCatalog';
import { useKeyboardOpen } from '@/hooks/useKeyboardOpen';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { usePosCart } from '@/hooks/usePosCart';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import type { OrderWithDetails, Service } from '@/types/database';
import { formatPriceRange, formatVND } from '@/utils/format';
import { cn } from '@/utils/cn';

export function PosPage() {
  const { profile } = useAuth();
  const { categories, services, combos, storeSettings, loading, error, refreshCatalog } = useCatalog();
  const isOnline = useOnlineStatus();
  const keyboardOpen = useKeyboardOpen();
  const toast = useToast();

  const role = profile?.role ?? 'staff';
  const cart = usePosCart(role);

  const [activeCategoryId, setActiveCategoryId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [variableService, setVariableService] = useState<Service | null>(null);
  const [completedOrder, setCompletedOrder] = useState<OrderWithDetails | null>(null);

  // Default to first active category once loaded
  useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.id === activeCategoryId)) {
      setActiveCategoryId(categories[0].id);
    }
  }, [categories, activeCategoryId]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === activeCategoryId) ?? null,
    [categories, activeCategoryId]
  );

  const isComboTab = Boolean(activeCategory?.is_combo_category);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return services.filter((s) => s.name.toLowerCase().includes(q));
    }
    if (!activeCategoryId || isComboTab) return [];
    return services.filter((s) => s.category_id === activeCategoryId);
  }, [services, activeCategoryId, isComboTab, searchQuery]);

  const filteredCombos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return combos.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.description && c.description.toLowerCase().includes(q))
      );
    }
    if (!isComboTab) return [];
    return combos;
  }, [combos, isComboTab, searchQuery]);

  // Count how many of each service/combo is already in cart
  const cartQtyByItemId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart.items) {
      map[item.item_id] = (map[item.item_id] ?? 0) + item.quantity;
    }
    return map;
  }, [cart.items]);

  const handleSelectService = (service: Service) => {
    if (service.is_variable_price) {
      setVariableService(service);
      return;
    }
    cart.addService(service);
  };

  const handleConfirmCheckout = async () => {
    try {
      const result = await cart.checkout();
      const fullOrder: OrderWithDetails = {
        ...result.order,
        order_items: result.items,
        creator_name: result.creator_name || profile?.full_name || 'Nhân viên',
      };
      setCompletedOrder(fullOrder);
      setMobileCartOpen(false);

      if (result.already_exists) {
        toast.info('Đơn hàng đã được ghi nhận trước đó', `Mã đơn ${fullOrder.order_code}`);
      } else {
        toast.success(
          `Thanh toán thành công (${fullOrder.order_code})`,
          `Tổng thu: ${formatVND(fullOrder.final_amount)}`
        );
      }
    } catch (err) {
      toast.error('Không thể thanh toán đơn hàng', formatBackendError(err));
    }
  };

  // =========================================================================
  // MOBILE CHECKOUT FULL-SCREEN VIEW (Screen 2 in Reference Mockup)
  // =========================================================================
  if (mobileCartOpen) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-white lg:hidden">
        {/* Dark Navy Header with Back Arrow */}
        <div className="sticky top-0 z-30 flex items-center justify-between bg-navy-gradient px-4 pb-3.5 header-safe-top text-white shadow-md">
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1.5 text-sm font-bold text-white"
          >
            <ChevronLeft className="h-5 w-5" />
            Quay lại
          </button>
          <h1 className="text-base font-extrabold">Chi tiết đơn hàng</h1>
          {cart.items.length > 0 ? (
            <button
              type="button"
              onClick={cart.clearCart}
              className="text-xs font-semibold text-rose-300 hover:text-rose-200"
            >
              Xóa giỏ
            </button>
          ) : (
            <span className="w-12" />
          )}
        </div>

        <div className="flex-1">
          <CartCheckoutPanel
            items={cart.items}
            totals={cart.totals}
            itemValidationError={cart.itemValidationError}
            discountType={cart.discountType}
            discountValue={cart.discountValue}
            paymentMethod={cart.paymentMethod}
            note={cart.note}
            submitting={cart.submitting}
            role={role}
            isOnline={isOnline}
            storeSettings={storeSettings}
            onUpdateQuantity={cart.updateQuantity}
            onUpdatePrice={cart.updateItemPrice}
            onRemoveItem={cart.removeItem}
            onClearCart={cart.clearCart}
            onDiscountTypeChange={cart.setDiscountType}
            onDiscountValueChange={cart.setDiscountValue}
            onPaymentMethodChange={cart.setPaymentMethod}
            onNoteChange={cart.setNote}
            onCheckout={handleConfirmCheckout}
          />
        </div>

        <InvoicePrintModal
          open={Boolean(completedOrder)}
          onClose={() => setCompletedOrder(null)}
          order={completedOrder}
          storeSettings={storeSettings}
          justPaid
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full max-w-full">
      {/* =====================================================================
          MOBILE DARK NAVY HEADER (Screen 1 of Reference Mockup)
         ===================================================================== */}
      <div className="bg-navy-gradient px-4 pb-4 header-safe-top text-white lg:hidden">
        <div className="flex items-center justify-between">
          <BrandLogo
            size="sm"
            logoUrl={storeSettings?.logo_url}
            storeName={storeSettings?.store_name}
          />
          <button
            type="button"
            onClick={() => void refreshCatalog()}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-blue-100 active:scale-95"
            aria-label="Tải lại bảng giá"
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-[#159BFF]" />
            <h1 className="text-lg font-extrabold tracking-tight">Bán hàng</h1>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-blue-100">
            {profile?.full_name}
          </span>
        </div>
      </div>

      {/* =====================================================================
          MAIN SPLIT WORKSPACE (Left: Catalog | Right: Desktop Cart)
         ===================================================================== */}
      <div className="mx-auto grid w-full max-w-[1600px] grid-cols-1 gap-5 px-3.5 py-4 lg:grid-cols-12 lg:px-6 lg:py-5">
        {/* LEFT COLUMN: CATEGORIES & SERVICES */}
        <section className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* Search Bar + Desktop Refresh */}
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nhanh dịch vụ hoặc combo..."
                className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pr-4 pl-10 text-[#17243A] shadow-2xs outline-none focus:border-[#0878F9] focus:ring-2 focus:ring-[#0878F9]/15"
              />
            </div>
            <button
              type="button"
              onClick={() => void refreshCatalog()}
              className="hidden lg:inline-flex h-11 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-[#17243A] shadow-2xs hover:border-[#0878F9] hover:text-[#0878F9]"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              Làm mới
            </button>
          </div>

          {/* 4 Category Buttons (Mockup Screen 1 exact visual feel) */}
          {!searchQuery.trim() && (
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {categories.map((cat) => {
                const isActive = cat.id === activeCategoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategoryId(cat.id)}
                    className={cn(
                      'flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-3 text-center transition-all active:scale-[0.98]',
                      isActive
                        ? 'border-transparent bg-electric-gradient text-white shadow-lg shadow-[#0878F9]/30'
                        : 'border-slate-200/80 bg-white text-[#17243A] shadow-2xs hover:border-[#159BFF]/50'
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-xl',
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-[#F4F7FC] text-[#0878F9]'
                      )}
                    >
                      <CategoryIcon iconKey={cat.icon_key} className="h-5 w-5" />
                    </div>
                    <span className="line-clamp-1 text-[11px] font-bold sm:text-xs">
                      {cat.is_combo_category && cat.name === 'Combo dịch vụ' ? 'Combo' : cat.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              <p className="font-bold">Không thể tải bảng giá dịch vụ</p>
              <p className="mt-0.5 text-xs">{error}</p>
              <button
                type="button"
                onClick={() => void refreshCatalog()}
                className="mt-2 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                Thử tải lại
              </button>
            </div>
          )}

          {/* Active Category Section Title */}
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#17243A] sm:text-lg">
              {searchQuery.trim()
                ? `Kết quả tìm kiếm "${searchQuery.trim()}"`
                : activeCategory?.name || 'Danh sách dịch vụ'}
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              {searchQuery.trim()
                ? `${filteredServices.length + filteredCombos.length} mục`
                : isComboTab
                  ? `${filteredCombos.length} combo`
                  : `${filteredServices.length} dịch vụ`}
            </span>
          </div>

          {/* Service & Combo Cards Grid — 2 columns on mobile (Part 2 mandatory) */}
          {loading && categories.length === 0 ? (
            <CardGridSkeleton count={8} />
          ) : (
            <div className="space-y-4">
              {/* Services Grid */}
              {(!isComboTab || searchQuery.trim()) && filteredServices.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-3">
                  {filteredServices.map((service) => {
                    const qtyInCart = cartQtyByItemId[service.id] ?? 0;
                    const cat = categories.find((c) => c.id === service.category_id);

                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => handleSelectService(service)}
                        className={cn(
                          'group relative flex flex-col justify-between rounded-2xl border bg-white p-3.5 text-left transition-all active:scale-[0.98]',
                          qtyInCart > 0
                            ? 'border-[#0878F9] ring-2 ring-[#0878F9]/15 shadow-sm'
                            : 'border-slate-200/80 shadow-2xs hover:border-[#159BFF]/70 hover:shadow-md'
                        )}
                      >
                        {qtyInCart > 0 && (
                          <span className="absolute top-2.5 right-2.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-electric-gradient px-1.5 text-xs font-extrabold text-white shadow-sm">
                            {qtyInCart}
                          </span>
                        )}

                        <div>
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3FF] text-[#0878F9]">
                            <CategoryIcon iconKey={cat?.icon_key} className="h-5 w-5" />
                          </div>

                          <h3 className="mt-2.5 line-clamp-2 text-sm font-bold leading-snug text-[#17243A]">
                            {service.name}
                          </h3>

                          {service.is_variable_price && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                              <Tag className="h-2.5 w-2.5" />
                              Giá theo khoảng
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                          <span className="text-sm font-extrabold text-[#0878F9] tabular-nums">
                            {service.is_variable_price
                              ? formatPriceRange(service.min_price, service.max_price)
                              : formatVND(service.price)}
                          </span>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-electric-gradient text-white shadow-sm shadow-[#0878F9]/30 transition group-hover:scale-105">
                            <Plus className="h-4.5 w-4.5 stroke-[2.75]" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Combos Grid */}
              {(isComboTab || searchQuery.trim()) && filteredCombos.length > 0 && (
                <div className="space-y-2.5">
                  {searchQuery.trim() && filteredServices.length > 0 && (
                    <h3 className="text-sm font-bold text-slate-600">Combo dịch vụ</h3>
                  )}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredCombos.map((combo) => {
                      const qtyInCart = cartQtyByItemId[combo.id] ?? 0;
                      const componentSummary =
                        combo.combo_items && combo.combo_items.length > 0
                          ? combo.combo_items
                              .map((ci) =>
                                ci.service
                                  ? `${ci.quantity > 1 ? `${ci.quantity}x ` : ''}${ci.service.name}`
                                  : null
                              )
                              .filter(Boolean)
                              .join(' • ')
                          : combo.description || null;

                      return (
                        <button
                          key={combo.id}
                          type="button"
                          onClick={() => cart.addCombo(combo)}
                          className={cn(
                            'group relative flex flex-col justify-between rounded-2xl border bg-white p-3.5 text-left transition-all active:scale-[0.98]',
                            qtyInCart > 0
                              ? 'border-[#0878F9] ring-2 ring-[#0878F9]/15 shadow-sm'
                              : 'border-slate-200/80 shadow-2xs hover:border-[#159BFF]/70 hover:shadow-md'
                          )}
                        >
                          {qtyInCart > 0 && (
                            <span className="absolute top-2.5 right-2.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-electric-gradient px-1.5 text-xs font-extrabold text-white shadow-sm">
                              {qtyInCart}
                            </span>
                          )}

                          <div>
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-gradient text-[#159BFF]">
                              <Layers className="h-5 w-5" />
                            </div>
                            <h3 className="mt-2.5 text-sm font-extrabold text-[#17243A]">
                              {combo.name}
                            </h3>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                              {componentSummary || 'Thành phần do quản trị viên cấu hình'}
                            </p>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                            <span className="text-sm font-extrabold text-[#0878F9] tabular-nums">
                              {formatVND(combo.price)}
                            </span>
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-electric-gradient text-white shadow-sm shadow-[#0878F9]/30 transition group-hover:scale-105">
                              <Plus className="h-4.5 w-4.5 stroke-[2.75]" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Empty state */}
              {!loading &&
                filteredServices.length === 0 &&
                filteredCombos.length === 0 && (
                  <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                    <p className="text-sm font-bold text-[#17243A]">Không có dịch vụ phù hợp</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {searchQuery.trim()
                        ? 'Thử tìm kiếm với từ khóa khác.'
                        : 'Danh mục này chưa có dịch vụ đang hoạt động.'}
                    </p>
                  </div>
                )}
            </div>
          )}

          {/* Extra spacing on mobile so floating summary bar never covers last cards */}
          <div className="h-20 lg:hidden" />
        </section>

        {/* RIGHT COLUMN: PERSISTENT DESKTOP CART & CHECKOUT */}
        <aside className="hidden lg:block lg:col-span-5 xl:col-span-4">
          <div className="sticky top-20 max-h-[calc(100dvh-6.25rem)] flex flex-col">
            <CartCheckoutPanel
              items={cart.items}
              totals={cart.totals}
              itemValidationError={cart.itemValidationError}
              discountType={cart.discountType}
              discountValue={cart.discountValue}
              paymentMethod={cart.paymentMethod}
              note={cart.note}
              submitting={cart.submitting}
              role={role}
              isOnline={isOnline}
              storeSettings={storeSettings}
              onUpdateQuantity={cart.updateQuantity}
              onUpdatePrice={cart.updateItemPrice}
              onRemoveItem={cart.removeItem}
              onClearCart={cart.clearCart}
              onDiscountTypeChange={cart.setDiscountType}
              onDiscountValueChange={cart.setDiscountValue}
              onPaymentMethodChange={cart.setPaymentMethod}
              onNoteChange={cart.setNote}
              onCheckout={handleConfirmCheckout}
            />
          </div>
        </aside>
      </div>

      {/* =====================================================================
          MOBILE FLOATING DARK NAVY CHECKOUT BAR (Screen 1 of Reference Mockup)
         ===================================================================== */}
      {!keyboardOpen && (
        <div className="no-print fixed right-3.5 left-3.5 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-30 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-navy-gradient px-4 py-3 text-white shadow-xl shadow-[#0B1425]/40 ring-1 ring-white/10 active:scale-[0.99]"
          >
            <div className="flex items-center gap-3">
              <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                <ShoppingCart className="h-5 w-5 text-white" />
                {cart.totals.itemCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-extrabold text-white shadow">
                    {cart.totals.itemCount}
                  </span>
                )}
              </div>
              <div className="text-left">
                <p className="text-[11px] font-medium text-blue-200/85">Tổng thanh toán</p>
                <p className="text-lg font-black leading-tight text-white tabular-nums">
                  {formatVND(cart.totals.finalAmount)}
                </p>
              </div>
            </div>

            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-electric-gradient text-white shadow-md shadow-[#0878F9]/40">
              <ArrowRight className="h-5 w-5" />
            </span>
          </button>
        </div>
      )}

      {/* Variable Price Entry Modal */}
      <VariablePriceModal
        service={variableService}
        onClose={() => setVariableService(null)}
        onConfirm={(srv, chosenPrice) => cart.addService(srv, chosenPrice)}
      />

      {/* Post-Checkout Invoice Print Modal */}
      <InvoicePrintModal
        open={Boolean(completedOrder)}
        onClose={() => setCompletedOrder(null)}
        order={completedOrder}
        storeSettings={storeSettings}
        justPaid
      />
    </div>
  );
}
