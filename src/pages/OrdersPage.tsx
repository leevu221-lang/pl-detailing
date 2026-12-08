import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Banknote,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  Filter,
  Landmark,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { OrderDetailModal } from '@/components/orders/OrderDetailModal';
import { InvoicePrintModal } from '@/components/invoice/InvoicePrintModal';
import { useAuth } from '@/hooks/useAuth';
import { useCatalog } from '@/hooks/useCatalog';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import {
  cancelOrderById,
  fetchOrdersByRange,
  type OrdersQueryRange,
} from '@/services/ordersService';
import { fetchStaffList } from '@/services/settingsService';
import type { OrderStatus, OrderWithDetails, PaymentMethod, Profile } from '@/types/database';
import { formatVnDateTime, getVnNowParts } from '@/utils/date';
import { formatOrderStatus, formatPaymentMethod, formatVND } from '@/utils/format';
import { cn } from '@/utils/cn';

const PAGE_SIZE = 15;

export function OrdersPage() {
  const { isAdmin } = useAuth();
  const { storeSettings } = useCatalog();
  const toast = useToast();
  const vnNow = useMemo(() => getVnNowParts(), []);

  const [searchInput, setSearchInput] = useState('');
  const [dateMode, setDateMode] = useState<OrdersQueryRange['dateMode']>('date');
  const [dateValue, setDateValue] = useState(vnNow.isoDate);
  const [monthValue, setMonthValue] = useState(vnNow.isoMonth);
  const [yearValue, setYearValue] = useState(vnNow.year);
  const [staffUserId, setStaffUserId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'' | PaymentMethod>('');
  const [orderStatus, setOrderStatus] = useState<'' | OrderStatus>('');
  const [page, setPage] = useState(1);
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  const [staffList, setStaffList] = useState<Profile[]>([]);
  const [rawOrders, setRawOrders] = useState<OrderWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<OrderWithDetails | null>(null);
  const [printingOrder, setPrintingOrder] = useState<OrderWithDetails | null>(null);
  const [quickCancelOrder, setQuickCancelOrder] = useState<OrderWithDetails | null>(null);
  const [quickCanceling, setQuickCanceling] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    fetchStaffList()
      .then(setStaffList)
      .catch(() => undefined);
  }, [isAdmin]);

  const loadOrders = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchOrdersByRange(
          {
            dateMode,
            dateValue,
            monthValue,
            yearValue,
            staffUserId,
            isAdmin,
          },
          forceRefresh
        );
        setRawOrders(list);
      } catch (err) {
        const msg = formatBackendError(err, 'Không thể tải danh sách đơn hàng.');
        setError(msg);
        toast.error('Lỗi tải đơn hàng', msg);
      } finally {
        setLoading(false);
      }
    },
    [dateMode, dateValue, monthValue, yearValue, staffUserId, isAdmin, toast]
  );

  useEffect(() => {
    void loadOrders(false);
  }, [loadOrders]);

  // Instant 0ms, 0-read client filtering & pagination over cached range data
  const filteredOrders = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return rawOrders.filter((o) => {
      if (paymentMethod && o.payment_method !== paymentMethod) return false;
      if (orderStatus && o.order_status !== orderStatus) return false;
      if (q && !o.order_code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rawOrders, searchInput, paymentMethod, orderStatus]);

  const totalCount = filteredOrders.length;
  const orders = useMemo(() => {
    const from = (page - 1) * PAGE_SIZE;
    return filteredOrders.slice(from, from + PAGE_SIZE);
  }, [filteredOrders, page]);

  const handleCancelOrder = async (orderId: string) => {
    try {
      await cancelOrderById(orderId);
      toast.success('Đã hủy đơn hàng', 'Doanh thu và lịch sử thao tác đã được cập nhật tự động.');
      await loadOrders(true);
    } catch (err) {
      toast.error('Không thể hủy đơn hàng', formatBackendError(err));
      throw err;
    }
  };

  const handleQuickConfirmCancel = async () => {
    if (!quickCancelOrder) return;
    setQuickCanceling(true);
    try {
      await handleCancelOrder(quickCancelOrder.id);
      setQuickCancelOrder(null);
    } finally {
      setQuickCanceling(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const yearOptions = Array.from({ length: 6 }, (_, i) => vnNow.year - i);

  return (
    <div className="flex w-full max-w-full flex-col">
      {/* MOBILE DARK NAVY HEADER */}
      <div className="bg-navy-gradient px-4 pb-4 header-safe-top text-white lg:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="h-5 w-5 text-[#159BFF]" />
            <div>
              <h1 className="text-lg font-extrabold leading-tight">Đơn hàng</h1>
              <p className="text-[11px] text-blue-200/80">
                {totalCount} đơn phù hợp bộ lọc
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFiltersMobile((v) => !v)}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold',
                showFiltersMobile ? 'bg-electric-gradient text-white' : 'bg-white/10 text-blue-100'
              )}
            >
              <Filter className="h-3.5 w-3.5" />
              Lọc
            </button>
            <button
              type="button"
              onClick={() => void loadOrders(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-blue-100"
              aria-label="Làm mới"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1440px] space-y-4 px-3.5 py-4 lg:px-6 lg:py-5">
        {/* SEARCH & FILTERS CARD */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-2xs sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo mã đơn (VD: DH000001)..."
                className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] py-2.5 pr-4 pl-10 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            </div>

            <button
              type="button"
              onClick={() => void loadOrders(true)}
              className="hidden lg:inline-flex h-11 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-[#17243A] hover:border-[#0878F9] hover:text-[#0878F9]"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              Làm mới
            </button>
          </div>

          <div
            className={cn(
              'grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5',
              !showFiltersMobile && 'hidden lg:grid'
            )}
          >
            {/* Date Mode */}
            <select
              value={dateMode}
              onChange={(e) => {
                setDateMode(e.target.value as OrdersQueryRange['dateMode']);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
            >
              <option value="date">Lọc theo ngày</option>
              <option value="month">Lọc theo tháng</option>
              <option value="year">Lọc theo năm</option>
              <option value="all">Tất cả thời gian</option>
            </select>

            {/* Conditional Date Value */}
            {dateMode === 'date' && (
              <input
                type="date"
                value={dateValue}
                onChange={(e) => {
                  setDateValue(e.target.value || vnNow.isoDate);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            )}
            {dateMode === 'month' && (
              <input
                type="month"
                value={monthValue}
                onChange={(e) => {
                  setMonthValue(e.target.value || vnNow.isoMonth);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            )}
            {dateMode === 'year' && (
              <select
                value={yearValue}
                onChange={(e) => {
                  setYearValue(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    Năm {y}
                  </option>
                ))}
              </select>
            )}
            {dateMode === 'all' && <div className="hidden lg:block" />}

            {/* Staff Filter (Admin only) */}
            {isAdmin && (
              <select
                value={staffUserId}
                onChange={(e) => {
                  setStaffUserId(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              >
                <option value="">Tất cả nhân viên</option>
                {staffList.map((st) => (
                  <option key={st.user_id} value={st.user_id}>
                    {st.full_name}
                  </option>
                ))}
              </select>
            )}

            {/* Payment Method Filter */}
            <select
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value as '' | PaymentMethod);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
            >
              <option value="">Mọi phương thức</option>
              <option value="cash">Tiền mặt</option>
              <option value="transfer">Chuyển khoản</option>
            </select>

            {/* Status Filter */}
            <select
              value={orderStatus}
              onChange={(e) => {
                setOrderStatus(e.target.value as '' | OrderStatus);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
            >
              <option value="">Mọi trạng thái</option>
              <option value="completed">Đã thanh toán</option>
              <option value="canceled">Đã hủy</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* LIST / TABLE */}
        {loading ? (
          <TableRowsSkeleton rows={6} />
        ) : orders.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white py-14 text-center">
            <ClipboardList className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-bold text-[#17243A]">Không có đơn hàng nào</p>
            <p className="mt-1 text-xs text-slate-500">
              Thử thay đổi bộ lọc thời gian hoặc mã đơn tìm kiếm.
            </p>
          </div>
        ) : (
          <>
            {/* DESKTOP DATA TABLE */}
            <div className="hidden lg:block overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-[#F8FAFE] text-xs font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Mã đơn</th>
                      <th className="px-4 py-3.5">Ngày giờ</th>
                      <th className="px-4 py-3.5">Nhân viên</th>
                      <th className="px-4 py-3.5 text-center">SL dịch vụ</th>
                      <th className="px-4 py-3.5 text-right">Tổng thanh toán</th>
                      <th className="px-4 py-3.5">Thanh toán</th>
                      <th className="px-4 py-3.5">Trạng thái</th>
                      <th className="px-5 py-3.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((order) => {
                      const itemQty = order.order_items.reduce((s, i) => s + i.quantity, 0);
                      const isCanceled = order.order_status === 'canceled';
                      return (
                        <tr
                          key={order.id}
                          className="transition hover:bg-[#F8FAFE]"
                        >
                          <td className="px-5 py-3.5 font-extrabold text-[#17243A]">
                            {order.order_code}
                          </td>
                          <td className="px-4 py-3.5 text-xs font-medium text-slate-600 tabular-nums">
                            {formatVnDateTime(order.paid_at || order.created_at)}
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-[#17243A]">
                            {order.creator_name}
                          </td>
                          <td className="px-4 py-3.5 text-center font-bold text-slate-700 tabular-nums">
                            {itemQty}
                          </td>
                          <td
                            className={cn(
                              'px-4 py-3.5 text-right font-extrabold tabular-nums',
                              isCanceled ? 'text-slate-400 line-through' : 'text-[#0878F9]'
                            )}
                          >
                            {formatVND(order.final_amount)}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                              {order.payment_method === 'cash' ? (
                                <Banknote className="h-4 w-4 text-emerald-600" />
                              ) : (
                                <Landmark className="h-4 w-4 text-[#0878F9]" />
                              )}
                              {formatPaymentMethod(order.payment_method)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={cn(
                                'inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold',
                                isCanceled
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              )}
                            >
                              {formatOrderStatus(order.order_status)}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedOrder(order)}
                                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#17243A] hover:border-[#0878F9] hover:text-[#0878F9]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Chi tiết
                              </button>
                              <button
                                type="button"
                                onClick={() => setPrintingOrder(order)}
                                className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-[#0878F9] hover:bg-blue-100"
                              >
                                <Printer className="h-3.5 w-3.5" />
                                In
                              </button>
                              {isAdmin && !isCanceled && (
                                <button
                                  type="button"
                                  onClick={() => setQuickCancelOrder(order)}
                                  className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Hủy
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* MOBILE ORDER CARDS */}
            <div className="space-y-2.5 lg:hidden">
              {orders.map((order) => {
                const itemQty = order.order_items.reduce((s, i) => s + i.quantity, 0);
                const isCanceled = order.order_status === 'canceled';
                return (
                  <div
                    key={order.id}
                    onClick={() => setSelectedOrder(order)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setSelectedOrder(order);
                    }}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs active:scale-[0.99]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-[#17243A]">
                            {order.order_code}
                          </span>
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-bold',
                              isCanceled
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            )}
                          >
                            {formatOrderStatus(order.order_status)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {formatVnDateTime(order.paid_at || order.created_at)}
                        </p>
                      </div>
                      <p
                        className={cn(
                          'text-base font-black tabular-nums',
                          isCanceled ? 'text-slate-400 line-through' : 'text-[#0878F9]'
                        )}
                      >
                        {formatVND(order.final_amount)}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-[#17243A]">{order.creator_name}</span>
                        <span>• {itemQty} DV</span>
                        <span>• {formatPaymentMethod(order.payment_method)}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isAdmin && !isCanceled && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setQuickCancelOrder(order);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 font-bold text-rose-600"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Hủy
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPrintingOrder(order);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-[#0878F9]"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          In
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* PAGINATION */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-sm">
                <span className="text-xs font-semibold text-slate-500">
                  Trang {page} / {totalPages} ({totalCount} đơn)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#17243A] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#17243A] disabled:opacity-40"
                  >
                    Sau
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Order Detail + Admin Cancel Modal */}
      <OrderDetailModal
        order={selectedOrder}
        isAdmin={isAdmin}
        onClose={() => setSelectedOrder(null)}
        onPrint={(o) => setPrintingOrder(o)}
        onCancelOrder={handleCancelOrder}
      />

      {/* Reprint Invoice Modal */}
      <InvoicePrintModal
        open={Boolean(printingOrder)}
        onClose={() => setPrintingOrder(null)}
        order={printingOrder}
        storeSettings={storeSettings}
      />

      {/* Quick 1-Click Confirm Cancel Dialog */}
      <ConfirmDialog
        open={Boolean(quickCancelOrder)}
        onClose={() => setQuickCancelOrder(null)}
        onConfirm={handleQuickConfirmCancel}
        title={`Xác nhận hủy đơn ${quickCancelOrder?.order_code || ''}`}
        description={`Bạn có chắc muốn hủy đơn ${quickCancelOrder?.order_code || ''} (${formatVND(quickCancelOrder?.final_amount)})? Đơn sẽ không còn tính vào doanh thu.`}
        confirmLabel="Xác nhận hủy đơn"
        cancelLabel="Quay lại"
        variant="danger"
        loading={quickCanceling}
      />
    </div>
  );
}
