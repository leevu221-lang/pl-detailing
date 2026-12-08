import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, FileText, Printer, Receipt } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { OrderItem, OrderWithDetails, StoreSettings } from '@/types/database';
import { formatPaymentMethod, formatVND } from '@/utils/format';
import { formatVnDateTime } from '@/utils/date';
import { buildVietQrUrl, findBankByCode, hasBankQrConfigured } from '@/utils/vietqr';
import { cn } from '@/utils/cn';

type PrintSize = '80mm' | 'a4';

interface InvoicePrintModalProps {
  open: boolean;
  onClose: () => void;
  order: OrderWithDetails | null;
  storeSettings: StoreSettings | null;
  justPaid?: boolean;
}

function InvoiceContent({
  order,
  items,
  storeSettings,
  printSize,
}: {
  order: OrderWithDetails;
  items: OrderItem[];
  storeSettings: StoreSettings | null;
  printSize: PrintSize;
}) {
  const storeName = storeSettings?.store_name || 'PL DETAILING';
  const address = storeSettings?.address || '';
  const phone = storeSettings?.phone || '';
  const footer = storeSettings?.invoice_footer || 'Cảm ơn quý khách!';
  const isCompact = printSize === '80mm';
  const showInvoiceQr =
    order.payment_method === 'transfer' &&
    order.order_status !== 'canceled' &&
    order.final_amount > 0 &&
    hasBankQrConfigured(storeSettings);
  const bankInfo = findBankByCode(storeSettings?.bank_code);
  const invoiceQrUrl = showInvoiceQr
    ? buildVietQrUrl({
        bankCode: storeSettings!.bank_code!,
        accountNumber: storeSettings!.bank_account_number!,
        accountName: storeSettings?.bank_account_name,
        amount: order.final_amount,
        description: `${storeName} ${order.order_code}`,
        template: 'qr_only',
      })
    : null;

  return (
    <div
      className={cn(
        'invoice-paper mx-auto bg-white text-[#17243A]',
        isCompact
          ? 'max-w-[302px] rounded-2xl border border-dashed border-slate-300 p-4 text-xs'
          : 'max-w-[680px] rounded-2xl border border-slate-200 p-6 text-sm'
      )}
    >
      {/* Header */}
      <div className="border-b border-dashed border-slate-300 pb-3 text-center">
        {storeSettings?.logo_url && (
          <img
            src={storeSettings.logo_url}
            alt={storeName}
            className={cn(
              'mx-auto mb-2 object-contain',
              isCompact ? 'h-10 max-w-[120px]' : 'h-14 max-w-[180px]'
            )}
          />
        )}
        <h3 className={cn('font-black tracking-wide uppercase', isCompact ? 'text-base' : 'text-xl')}>
          {storeName}
        </h3>
        {address && <p className="mt-0.5 text-slate-600">{address}</p>}
        {phone && <p className="text-slate-600">Hotline: {phone}</p>}
        <p className={cn('mt-2 font-bold uppercase tracking-wider', isCompact ? 'text-xs' : 'text-sm')}>
          HÓA ĐƠN DỊCH VỤ
        </p>
        {order.order_status === 'canceled' && (
          <span className="mt-1 inline-block rounded border border-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-rose-600">
            ĐƠN ĐÃ HỦY
          </span>
        )}
      </div>

      {/* Metadata */}
      <div className="space-y-1 border-b border-dashed border-slate-300 py-2.5">
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Mã đơn:</span>
          <span className="font-bold">{order.order_code}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Ngày giờ:</span>
          <span className="font-medium tabular-nums">
            {formatVnDateTime(order.paid_at || order.created_at)}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Nhân viên:</span>
          <span className="font-medium">{order.creator_name || 'Nhân viên'}</span>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="border-b border-dashed border-slate-300 py-2.5">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[11px] font-bold text-slate-500">
              <th className="pb-1.5 pr-1">Tên dịch vụ</th>
              <th className="pb-1.5 px-1 text-center">SL</th>
              <th className="pb-1.5 px-1 text-right">Đơn giá</th>
              <th className="pb-1.5 pl-1 text-right">Thành tiền</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="py-1.5 pr-1 font-medium align-top">
                  {item.item_name_snapshot}
                  {item.item_type === 'combo' && (
                    <span className="ml-1 text-[10px] font-semibold text-slate-500">(Combo)</span>
                  )}
                </td>
                <td className="py-1.5 px-1 text-center tabular-nums align-top">{item.quantity}</td>
                <td className="py-1.5 px-1 text-right tabular-nums align-top">
                  {formatVND(item.unit_price)}
                </td>
                <td className="py-1.5 pl-1 text-right font-semibold tabular-nums align-top">
                  {formatVND(item.subtotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="space-y-1.5 border-b border-dashed border-slate-300 py-2.5">
        <div className="flex justify-between">
          <span className="text-slate-600">Tổng tiền:</span>
          <span className="font-semibold tabular-nums">{formatVND(order.total_amount)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">Giảm giá:</span>
          <span className="font-semibold tabular-nums">
            {order.discount_amount > 0 ? `-${formatVND(order.discount_amount)}` : '0đ'}
          </span>
        </div>
        <div
          className={cn(
            'flex justify-between border-t border-slate-200 pt-1.5 font-black',
            isCompact ? 'text-sm' : 'text-base'
          )}
        >
          <span>TỔNG THANH TOÁN:</span>
          <span className="tabular-nums">{formatVND(order.final_amount)}</span>
        </div>
        <div className="flex justify-between pt-0.5">
          <span className="text-slate-600">Phương thức thanh toán:</span>
          <span className="font-bold">{formatPaymentMethod(order.payment_method)}</span>
        </div>
        {order.note && (
          <div className="pt-1 text-slate-600">
            <span className="font-semibold">Ghi chú: </span>
            <span>{order.note}</span>
          </div>
        )}
      </div>

      {/* Optional VietQR on Transfer Invoices */}
      {showInvoiceQr && invoiceQrUrl && (
        <div className="border-b border-dashed border-slate-300 py-3 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Quét mã QR chuyển khoản
          </p>
          <img
            src={invoiceQrUrl}
            alt="VietQR thanh toán"
            className={cn('mx-auto my-2 object-contain', isCompact ? 'h-32 w-32' : 'h-40 w-40')}
          />
          <p className="font-bold text-[#17243A]">
            {bankInfo?.shortName || storeSettings?.bank_code} — {storeSettings?.bank_account_number}
          </p>
          {storeSettings?.bank_account_name && (
            <p className="text-[11px] font-semibold uppercase text-slate-600">
              {storeSettings.bank_account_name}
            </p>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="pt-3 text-center">
        <p className="font-semibold italic text-slate-700">{footer}</p>
      </div>
    </div>
  );
}

export function InvoicePrintModal({
  open,
  onClose,
  order,
  storeSettings,
  justPaid = false,
}: InvoicePrintModalProps) {
  const [printSize, setPrintSize] = useState<PrintSize>('80mm');

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('print-mode-80mm', 'print-mode-a4');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  if (!open || !order) return null;

  const handlePrint = (size: PrintSize) => {
    setPrintSize(size);
    document.body.classList.remove('print-mode-80mm', 'print-mode-a4');
    document.body.classList.add(size === '80mm' ? 'print-mode-80mm' : 'print-mode-a4');
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={justPaid ? 'Thanh toán thành công' : `Hóa đơn ${order.order_code}`}
        subtitle={
          justPaid
            ? `Đơn hàng ${order.order_code} đã được lưu vào hệ thống`
            : formatVnDateTime(order.paid_at || order.created_at)
        }
        maxWidthClass={printSize === 'a4' ? 'max-w-3xl' : 'max-w-lg'}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {justPaid ? 'Tạo đơn mới' : 'Đóng'}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePrint('80mm')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0878F9] bg-blue-50 px-3.5 py-2.5 text-sm font-bold text-[#0878F9] hover:bg-blue-100"
              >
                <Printer className="h-4 w-4" />
                In 80mm
              </button>
              <button
                type="button"
                onClick={() => handlePrint('a4')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
              >
                <FileText className="h-4 w-4" />
                In khổ A4
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {justPaid && (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              <div className="text-sm">
                <p className="font-bold">Đã ghi nhận thanh toán {formatVND(order.final_amount)}</p>
                <p className="text-xs text-emerald-700">
                  Doanh thu đã được cập nhật tự động. Bạn có thể chọn khổ in hóa đơn bên dưới.
                </p>
              </div>
            </div>
          )}

          {/* Preview Size Switcher */}
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setPrintSize('80mm')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition',
                printSize === '80mm'
                  ? 'bg-[#0B1425] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              )}
            >
              <Receipt className="h-3.5 w-3.5" />
              Xem trước 80mm
            </button>
            <button
              type="button"
              onClick={() => setPrintSize('a4')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition',
                printSize === 'a4'
                  ? 'bg-[#0B1425] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              )}
            >
              <FileText className="h-3.5 w-3.5" />
              Xem trước A4
            </button>
          </div>

          <InvoiceContent
            order={order}
            items={order.order_items}
            storeSettings={storeSettings}
            printSize={printSize}
          />
        </div>
      </Modal>

      {/* Dedicated Print-Only Portal (Clean, zero chrome, zero buttons) */}
      {createPortal(
        <div className="print-only-container hidden">
          <InvoiceContent
            order={order}
            items={order.order_items}
            storeSettings={storeSettings}
            printSize={printSize}
          />
        </div>,
        document.body
      )}
    </>
  );
}
