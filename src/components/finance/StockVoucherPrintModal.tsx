import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Printer, Receipt } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { StoreSettings } from '@/types/database';
import type { PlStockIssue, PlStockReceipt } from '@/types/finance';
import { cn } from '@/utils/cn';
import { formatVnDate, formatVnDateTime } from '@/utils/date';
import { formatQuantity } from '@/utils/finance';
import { formatPaymentMethod, formatVND } from '@/utils/format';

type PrintSize = '80mm' | 'a4';

export type PrintableStockVoucher =
  | { type: 'receipt'; data: PlStockReceipt }
  | { type: 'issue'; data: PlStockIssue };

interface StockVoucherPrintModalProps {
  open: boolean;
  onClose: () => void;
  voucher: PrintableStockVoucher | null;
  storeSettings: StoreSettings | null;
}

function VoucherContent({
  voucher,
  storeSettings,
  printSize,
}: {
  voucher: PrintableStockVoucher;
  storeSettings: StoreSettings | null;
  printSize: PrintSize;
}) {
  const storeName = storeSettings?.store_name || 'PL DETAILING';
  const address = storeSettings?.address || '';
  const phone = storeSettings?.phone || '';
  const isCompact = printSize === '80mm';
  const isReceipt = voucher.type === 'receipt';

  return (
    <div
      className={cn(
        'invoice-paper mx-auto bg-white text-[#17243A]',
        isCompact
          ? 'max-w-[302px] rounded-2xl border border-dashed border-slate-300 p-4 text-xs'
          : 'max-w-[680px] rounded-2xl border border-slate-200 p-6 text-sm'
      )}
    >
      {/* Store Header */}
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
        <p className={cn('mt-2 font-extrabold uppercase tracking-wider', isCompact ? 'text-xs' : 'text-sm')}>
          {isReceipt ? 'PHIẾU NHẬP HÀNG' : 'PHIẾU XUẤT HÀNG'}
        </p>
        {voucher.data.status === 'canceled' && (
          <span className="mt-1 inline-block rounded border border-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-rose-600">
            PHIẾU ĐÃ HỦY
          </span>
        )}
      </div>

      {/* Metadata */}
      {isReceipt ? (
        <div className="space-y-1 border-b border-dashed border-slate-300 py-2.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Mã phiếu:</span>
            <span className="font-bold">{voucher.data.receipt_code}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Ngày nhập:</span>
            <span className="font-medium tabular-nums">{formatVnDate(voucher.data.receipt_date)}</span>
          </div>
          {voucher.data.supplier_name && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Nhà cung cấp:</span>
              <span className="font-semibold text-right">{voucher.data.supplier_name}</span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Người lập:</span>
            <span className="font-medium">{voucher.data.creator_name}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Giờ tạo:</span>
            <span className="font-medium tabular-nums">{formatVnDateTime(voucher.data.created_at)}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-1 border-b border-dashed border-slate-300 py-2.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Mã phiếu:</span>
            <span className="font-bold">{voucher.data.issue_code}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Ngày xuất:</span>
            <span className="font-medium tabular-nums">{formatVnDate(voucher.data.issue_date)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Mục đích:</span>
            <span className="font-semibold">
              {voucher.data.issue_type === 'service_use' ? 'Xuất sử dụng dịch vụ' : 'Xuất khác'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Người thực hiện:</span>
            <span className="font-medium">{voucher.data.creator_name}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Giờ tạo:</span>
            <span className="font-medium tabular-nums">{formatVnDateTime(voucher.data.created_at)}</span>
          </div>
        </div>
      )}

      {/* Items Table */}
      <div className="border-b border-dashed border-slate-300 py-2.5">
        {isReceipt ? (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] font-bold text-slate-500">
                <th className="pb-1.5 pr-1">Hàng hóa</th>
                <th className="pb-1.5 px-1 text-center">SL</th>
                <th className="pb-1.5 px-1 text-right">Đơn giá</th>
                <th className="pb-1.5 pl-1 text-right">Thành tiền</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {voucher.data.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-1.5 pr-1 font-medium align-top">
                    {item.product_name_snapshot}
                    <span className="ml-1 text-[10px] text-slate-500">({item.unit_snapshot})</span>
                  </td>
                  <td className="py-1.5 px-1 text-center tabular-nums align-top">
                    {formatQuantity(item.quantity)}
                  </td>
                  <td className="py-1.5 px-1 text-right tabular-nums align-top">
                    {formatVND(item.unit_cost)}
                  </td>
                  <td className="py-1.5 pl-1 text-right font-semibold tabular-nums align-top">
                    {formatVND(item.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] font-bold text-slate-500">
                <th className="pb-1.5 pr-1">Hàng hóa</th>
                <th className="pb-1.5 px-1 text-center">ĐVT</th>
                <th className="pb-1.5 pl-1 text-right">Số lượng xuất</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {voucher.data.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-1.5 pr-1 font-medium align-top">{item.product_name_snapshot}</td>
                  <td className="py-1.5 px-1 text-center text-slate-600 align-top">
                    {item.unit_snapshot}
                  </td>
                  <td className="py-1.5 pl-1 text-right font-bold tabular-nums align-top">
                    {formatQuantity(item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Summary */}
      <div className="space-y-1.5 border-b border-dashed border-slate-300 py-2.5">
        <div className="flex justify-between">
          <span className="text-slate-600">Tổng số lượng:</span>
          <span className="font-bold tabular-nums">{formatQuantity(voucher.data.total_quantity)}</span>
        </div>

        {isReceipt && (
          <>
            <div
              className={cn(
                'flex justify-between border-t border-slate-200 pt-1.5 font-black',
                isCompact ? 'text-sm' : 'text-base'
              )}
            >
              <span>TỔNG TIỀN NHẬP:</span>
              <span className="tabular-nums">{formatVND(voucher.data.total_amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Trạng thái TT:</span>
              <span className="font-bold">
                {voucher.data.payment_status === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán (Công nợ)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Phương thức:</span>
              <span className="font-semibold">{formatPaymentMethod(voucher.data.payment_method)}</span>
            </div>
          </>
        )}

        {voucher.data.note && (
          <div className="pt-1 text-slate-600">
            <span className="font-semibold">Ghi chú: </span>
            <span>{voucher.data.note}</span>
          </div>
        )}
      </div>

      {/* Signature row on A4 */}
      {!isCompact ? (
        <div className="grid grid-cols-2 gap-6 pt-6 pb-8 text-center text-xs">
          <div>
            <p className="font-bold uppercase text-slate-700">Người lập phiếu</p>
            <p className="mt-1 italic text-slate-400">(Ký, ghi rõ họ tên)</p>
          </div>
          <div>
            <p className="font-bold uppercase text-slate-700">
              {isReceipt ? 'Nhà cung cấp / Giao hàng' : 'Người nhận hàng'}
            </p>
            <p className="mt-1 italic text-slate-400">(Ký, ghi rõ họ tên)</p>
          </div>
        </div>
      ) : (
        <div className="pt-3 text-center">
          <p className="text-[11px] font-semibold italic text-slate-500">
            Chứng từ nội bộ — {storeName}
          </p>
        </div>
      )}
    </div>
  );
}

export function StockVoucherPrintModal({
  open,
  onClose,
  voucher,
  storeSettings,
}: StockVoucherPrintModalProps) {
  const [printSize, setPrintSize] = useState<PrintSize>('a4');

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

  if (!open || !voucher) return null;

  const code = voucher.type === 'receipt' ? voucher.data.receipt_code : voucher.data.issue_code;
  const title =
    voucher.type === 'receipt' ? `In phiếu nhập ${code}` : `In phiếu xuất ${code}`;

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
        title={title}
        subtitle="Chọn khổ giấy 80mm hoặc A4 để in trực tiếp"
        maxWidthClass={printSize === 'a4' ? 'max-w-3xl' : 'max-w-lg'}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Đóng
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

          <VoucherContent voucher={voucher} storeSettings={storeSettings} printSize={printSize} />
        </div>
      </Modal>

      {createPortal(
        <div className="print-only-container hidden">
          <VoucherContent voucher={voucher} storeSettings={storeSettings} printSize={printSize} />
        </div>,
        document.body
      )}
    </>
  );
}
