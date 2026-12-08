import React, { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Banknote,
  Landmark,
  Loader2,
  Printer,
  User,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { OrderWithDetails } from '@/types/database';
import { formatVnDateTime } from '@/utils/date';
import { formatOrderStatus, formatPaymentMethod, formatVND } from '@/utils/format';

interface OrderDetailModalProps {
  order: OrderWithDetails | null;
  isAdmin: boolean;
  onClose: () => void;
  onPrint: (order: OrderWithDetails) => void;
  onCancelOrder: (orderId: string, reason: string) => Promise<void>;
}

export function OrderDetailModal({
  order,
  isAdmin,
  onClose,
  onPrint,
  onCancelOrder,
}: OrderDetailModalProps) {
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [canceling, setCanceling] = useState(false);

  if (!order) return null;

  const isCanceled = order.order_status === 'canceled';

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cancelReason.trim().length < 3) return;
    setCanceling(true);
    try {
      await onCancelOrder(order.id, cancelReason.trim());
      setShowCancelForm(false);
      setCancelReason('');
      onClose();
    } finally {
      setCanceling(false);
    }
  };

  return (
    <Modal
      open={Boolean(order)}
      onClose={canceling ? () => undefined : onClose}
      title={`Đơn hàng ${order.order_code}`}
      subtitle={formatVnDateTime(order.paid_at || order.created_at)}
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            {isAdmin && !isCanceled && !showCancelForm && (
              <button
                type="button"
                onClick={() => setShowCancelForm(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-bold text-rose-600 hover:bg-rose-100"
              >
                <Ban className="h-4 w-4" />
                Hủy đơn hàng
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPrint(order)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
            >
              <Printer className="h-4 w-4" />
              In hóa đơn
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Đóng
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Status & Meta */}
        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#F4F7FC] p-3.5 text-sm">
          <div>
            <p className="text-xs text-slate-500">Trạng thái</p>
            <span
              className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                isCanceled
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {formatOrderStatus(order.order_status)}
            </span>
          </div>
          <div>
            <p className="text-xs text-slate-500">Phương thức</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-bold text-[#17243A]">
              {order.payment_method === 'cash' ? (
                <Banknote className="h-4 w-4 text-emerald-600" />
              ) : (
                <Landmark className="h-4 w-4 text-[#0878F9]" />
              )}
              {formatPaymentMethod(order.payment_method)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Nhân viên tạo đơn</p>
            <p className="mt-0.5 inline-flex items-center gap-1 font-bold text-[#17243A]">
              <User className="h-3.5 w-3.5 text-slate-400" />
              {order.creator_name}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Thời gian thanh toán</p>
            <p className="mt-0.5 font-semibold text-[#17243A] tabular-nums">
              {formatVnDateTime(order.paid_at || order.created_at)}
            </p>
          </div>
        </div>

        {/* Cancel Audit Info (Part 6) */}
        {isCanceled && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 space-y-1">
            <div className="flex items-center gap-2 font-extrabold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Đơn hàng này đã bị hủy và không còn tính vào doanh thu
            </div>
            <p className="text-xs">
              <strong>Lý do hủy:</strong> {order.cancel_reason || '—'}
            </p>
            <p className="text-xs">
              <strong>Người thực hiện hủy:</strong> {order.canceler_name || 'Quản trị viên'} •{' '}
              {formatVnDateTime(order.canceled_at)}
            </p>
          </div>
        )}

        {/* Items Snapshot */}
        <div className="rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Chi tiết dịch vụ ({order.order_items.reduce((s, i) => s + i.quantity, 0)} hạng mục)
          </div>
          <div className="divide-y divide-slate-100 px-4">
            {order.order_items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-bold text-[#17243A]">
                    {item.item_name_snapshot}
                    {item.item_type === 'combo' && (
                      <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0878F9]">
                        Combo
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {formatVND(item.unit_price)} × {item.quantity}
                  </p>
                </div>
                <span className="font-extrabold text-[#17243A] tabular-nums">
                  {formatVND(item.subtotal)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Totals */}
        <div className="space-y-1.5 rounded-2xl border border-slate-200/80 bg-white p-4 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Tạm tính</span>
            <span className="font-bold tabular-nums">{formatVND(order.total_amount)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Giảm giá</span>
            <span className="font-bold text-rose-600 tabular-nums">
              {order.discount_amount > 0 ? `-${formatVND(order.discount_amount)}` : '0đ'}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-black text-[#17243A]">
            <span>Tổng thanh toán</span>
            <span className="text-[#0878F9] tabular-nums">{formatVND(order.final_amount)}</span>
          </div>
          {order.note && (
            <p className="pt-2 text-xs text-slate-600">
              <strong>Ghi chú:</strong> {order.note}
            </p>
          )}
        </div>

        {/* Admin Cancel Confirmation Form */}
        {showCancelForm && isAdmin && !isCanceled && (
          <form
            onSubmit={handleConfirmCancel}
            className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4"
          >
            <p className="text-sm font-extrabold text-rose-700">
              Xác nhận hủy đơn {order.order_code}
            </p>
            <p className="text-xs text-rose-700/90">
              Đơn hàng sẽ không bị xóa vật lý mà chuyển sang trạng thái Đã hủy, loại khỏi báo cáo doanh thu và ghi lịch sử kiểm toán.
            </p>
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Nhập bắt buộc lý do hủy đơn (tối thiểu 3 ký tự)..."
              className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-[#17243A] outline-none focus:border-rose-500"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={canceling}
                onClick={() => {
                  setShowCancelForm(false);
                  setCancelReason('');
                }}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700"
              >
                Bỏ qua
              </button>
              <button
                type="submit"
                disabled={canceling || cancelReason.trim().length < 3}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {canceling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Xác nhận hủy đơn
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
