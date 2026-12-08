import { useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  PackagePlus,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { ProductFormModal } from '@/components/finance/ProductFormModal';
import { ProductPickerModal } from '@/components/finance/ProductPickerModal';
import type { PrintableStockVoucher } from '@/components/finance/StockVoucherPrintModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import {
  cancelStockReceipt,
  createStockReceipt,
  payStockReceiptDebt,
} from '@/services/inventoryService';
import type { PaymentMethod } from '@/types/database';
import type {
  PlProduct,
  PlStockReceipt,
  ReceiptPaymentStatus,
} from '@/types/finance';
import { cn } from '@/utils/cn';
import { formatVnDate, formatVnDateTime, getVnNowParts } from '@/utils/date';
import { formatQuantity, roundQty } from '@/utils/finance';
import { formatPaymentMethod, formatVND, parseMoneyInput } from '@/utils/format';
import { generateIdempotencyKey } from '@/utils/pricing';

interface StockReceiptTabProps {
  products: PlProduct[];
  receipts: PlStockReceipt[];
  loading: boolean;
  onDataChanged: () => Promise<void> | void;
  onPrintVoucher: (voucher: PrintableStockVoucher) => void;
}

interface DraftReceiptLine {
  key: string;
  product_id: string;
  product_name: string;
  unit: string;
  quantityText: string;
  unitCostText: string;
}

export function StockReceiptTab({
  products,
  receipts,
  loading,
  onDataChanged,
  onPrintVoucher,
}: StockReceiptTabProps) {
  const toast = useToast();
  const todayIso = getVnNowParts().isoDate;

  // Create form toggle & fields
  const [formOpen, setFormOpen] = useState(true);
  const [receiptDate, setReceiptDate] = useState(todayIso);
  const [supplierName, setSupplierName] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<ReceiptPaymentStatus>('paid');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftReceiptLine[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [saving, setSaving] = useState(false);

  // Pickers & Quick Add Product
  const [pickerOpen, setPickerOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);

  // History filters & actions
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid' | 'canceled'>('all');
  const [detailReceipt, setDetailReceipt] = useState<PlStockReceipt | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PlStockReceipt | null>(null);
  const [canceling, setCanceling] = useState(false);

  // Settle unpaid debt modal
  const [payTarget, setPayTarget] = useState<PlStockReceipt | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('transfer');
  const [payDate, setPayDate] = useState(todayIso);
  const [payingDebt, setPayingDebt] = useState(false);

  const computedLines = useMemo(() => {
    return lines.map((line) => {
      const qty = Math.max(0, roundQty(Number(line.quantityText.replace(',', '.')) || 0));
      const unitCost = parseMoneyInput(line.unitCostText);
      const subtotal = Math.round(qty * unitCost * 100) / 100;
      return { ...line, qty, unitCost, subtotal };
    });
  }, [lines]);

  const draftTotals = useMemo(() => {
    let totalQty = 0;
    let totalAmount = 0;
    for (const l of computedLines) {
      totalQty = roundQty(totalQty + l.qty);
      totalAmount += l.subtotal;
    }
    return {
      totalQty,
      totalAmount: Math.round(totalAmount),
    };
  }, [computedLines]);

  const unpaidSummary = useMemo(() => {
    let count = 0;
    let amount = 0;
    for (const r of receipts) {
      if (r.status === 'completed' && r.payment_status === 'unpaid') {
        count += 1;
        amount += r.total_amount;
      }
    }
    return { count, amount };
  }, [receipts]);

  const filteredReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts.filter((r) => {
      if (statusFilter === 'canceled' && r.status !== 'canceled') return false;
      if (statusFilter === 'paid' && (r.status !== 'completed' || r.payment_status !== 'paid')) {
        return false;
      }
      if (
        statusFilter === 'unpaid' &&
        (r.status !== 'completed' || r.payment_status !== 'unpaid')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.receipt_code.toLowerCase().includes(q) ||
        (r.supplier_name ?? '').toLowerCase().includes(q) ||
        (r.note ?? '').toLowerCase().includes(q) ||
        r.items.some((i) => i.product_name_snapshot.toLowerCase().includes(q))
      );
    });
  }, [receipts, search, statusFilter]);

  const addProductLine = (product: PlProduct) => {
    const defaultCost = product.latest_cost || product.default_cost || 0;
    setLines((prev) => [
      ...prev,
      {
        key: `${product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        product_id: product.id,
        product_name: product.name,
        unit: product.unit,
        quantityText: '1',
        unitCostText: defaultCost > 0 ? defaultCost.toLocaleString('vi-VN') : '',
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<DraftReceiptLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSaveReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (computedLines.length === 0) {
      toast.warning('Chưa có sản phẩm', 'Vui lòng chọn ít nhất một sản phẩm để nhập kho.');
      return;
    }
    for (const l of computedLines) {
      if (l.qty <= 0) {
        toast.warning('Số lượng không hợp lệ', `Sản phẩm "${l.product_name}" cần số lượng > 0.`);
        return;
      }
    }

    setSaving(true);
    try {
      const created = await createStockReceipt({
        receipt_date: receiptDate,
        supplier_name: supplierName.trim(),
        payment_status: paymentStatus,
        payment_method: paymentMethod,
        note: note.trim(),
        items: computedLines.map((l) => ({
          product_id: l.product_id,
          quantity: l.qty,
          unit_cost: l.unitCost,
        })),
        idempotency_key: idempotencyKey,
      });

      toast.success(
        `Đã lưu phiếu nhập ${created.receipt_code}`,
        created.payment_status === 'paid'
          ? `Tăng tồn kho & tự động tạo khoản chi ${formatVND(created.total_amount)}`
          : `Tăng tồn kho & ghi nhận công nợ ${formatVND(created.total_amount)}`
      );

      // Reset draft cleanly with a fresh idempotency key
      setLines([]);
      setSupplierName('');
      setNote('');
      setReceiptDate(todayIso);
      setIdempotencyKey(generateIdempotencyKey());
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể lưu phiếu nhập hàng', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSettleDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPayingDebt(true);
    try {
      await payStockReceiptDebt(payTarget.id, payMethod, payDate);
      toast.success(
        `Đã thanh toán phiếu ${payTarget.receipt_code}`,
        `Đã tự động tạo khoản chi ${formatVND(payTarget.total_amount)} trong Thu chi.`
      );
      setPayTarget(null);
      if (detailReceipt?.id === payTarget.id) setDetailReceipt(null);
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể thanh toán công nợ', formatBackendError(err));
    } finally {
      setPayingDebt(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCanceling(true);
    try {
      await cancelStockReceipt(cancelTarget.id);
      toast.success(
        `Đã hủy phiếu nhập ${cancelTarget.receipt_code}`,
        'Đã hoàn trừ tồn kho và đảo khoản chi liên quan (nếu có).'
      );
      setCancelTarget(null);
      if (detailReceipt?.id === cancelTarget.id) setDetailReceipt(null);
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể hủy phiếu nhập', formatBackendError(err));
    } finally {
      setCanceling(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Unpaid Payable Alert Banner (if any) */}
      {unpaidSummary.count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Đang có <strong>{unpaidSummary.count} phiếu nhập chưa thanh toán</strong> — Tổng công
              nợ phải trả:{' '}
              <strong className="text-amber-800 tabular-nums">
                {formatVND(unpaidSummary.amount)}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('unpaid')}
            className="rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white hover:bg-amber-700"
          >
            Xem công nợ
          </button>
        </div>
      )}

      {/* Create Stock Receipt Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#0878F9]">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#17243A]">Lập phiếu nhập hàng mới</h3>
              <p className="text-xs text-slate-500">
                Nhập nhiều sản phẩm cùng lúc · Tự động cộng tồn kho & ghi sổ chi khi đã thanh toán
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
          >
            {formOpen ? 'Thu gọn form' : '+ Mở form nhập hàng'}
          </button>
        </div>

        {formOpen && (
          <form onSubmit={handleSaveReceipt} className="mt-4 space-y-4 border-t border-slate-100 pt-4">
            {/* Row 1: Date + Supplier */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Ngày nhập *
                </label>
                <input
                  type="date"
                  value={receiptDate}
                  onChange={(e) => setReceiptDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nhà cung cấp (không bắt buộc)
                </label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="VD: NPP Hóa chất Sonax, Shopee..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-medium text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Danh sách hàng hóa nhập ({lines.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setProductModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tạo SP mới
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-electric-gradient px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-[#0878F9]/25 hover:opacity-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Chọn sản phẩm nhập
                  </button>
                </div>
              </div>

              {computedLines.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 py-7 text-center transition hover:border-[#0878F9] hover:bg-blue-50/40"
                >
                  <PackagePlus className="h-7 w-7 text-[#0878F9]" />
                  <span className="mt-1.5 text-sm font-bold text-[#17243A]">
                    Bấm để chọn hàng hóa nhập kho
                  </span>
                  <span className="text-xs text-slate-500">
                    Có thể chọn nhiều sản phẩm trong cùng một phiếu nhập
                  </span>
                </button>
              ) : (
                <div className="space-y-2.5">
                  {computedLines.map((line, index) => (
                    <div
                      key={line.key}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0B1425] text-[10px] font-bold text-white">
                            {index + 1}
                          </span>
                          <span className="text-sm font-extrabold text-[#17243A]">
                            {line.product_name}
                          </span>
                          <span className="ml-1.5 rounded-md bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-500">
                            {line.unit}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"
                          title="Xóa dòng"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-slate-500">
                            Số lượng ({line.unit})
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={line.quantityText}
                            onChange={(e) => updateLine(line.key, { quantityText: e.target.value })}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] sm:text-sm"
                            required
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-slate-500">
                            Đơn giá nhập (VNĐ)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={line.unitCostText}
                            onChange={(e) => {
                              const n = parseMoneyInput(e.target.value);
                              updateLine(line.key, {
                                unitCostText: n > 0 ? n.toLocaleString('vi-VN') : '',
                              });
                            }}
                            placeholder="0"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] sm:text-sm"
                          />
                        </div>

                        <div className="col-span-2 flex items-center justify-between rounded-xl bg-white px-3 py-2 sm:col-span-1 sm:flex-col sm:items-end sm:justify-center">
                          <span className="text-[11px] font-semibold text-slate-500">Thành tiền</span>
                          <span className="text-sm font-black text-[#0878F9] tabular-nums">
                            {formatVND(line.subtotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payment Status + Method + Note */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Trạng thái thanh toán *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentStatus('paid')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                      paymentStatus === 'paid'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    )}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Đã thanh toán
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentStatus('unpaid')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                      paymentStatus === 'unpaid'
                        ? 'border-amber-500 bg-amber-50 text-amber-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    )}
                  >
                    <Clock className="h-4 w-4" />
                    Chưa thanh toán
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Phương thức thanh toán
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                      paymentMethod === 'cash'
                        ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                        : 'border-slate-200 bg-white text-slate-600'
                    )}
                  >
                    <Banknote className="h-4 w-4" />
                    Tiền mặt
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('transfer')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                      paymentMethod === 'transfer'
                        ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                        : 'border-slate-200 bg-white text-slate-600'
                    )}
                  >
                    <Building2 className="h-4 w-4" />
                    Chuyển khoản
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Ghi chú phiếu nhập
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Số hóa đơn NCC, hạn sử dụng, ghi chú giao hàng..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
              />
            </div>

            {/* Summary & Submit Bar */}
            <div className="flex flex-col gap-3 rounded-2xl bg-[#0B1425] p-4 text-white sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs text-blue-200/80">
                  Tổng phiếu nhập ({formatQuantity(draftTotals.totalQty)} sản phẩm) ·{' '}
                  {paymentStatus === 'paid'
                    ? 'Tự động ghi khoản chi'
                    : 'Ghi nhận công nợ (chưa chi tiền)'}
                </p>
                <p className="mt-0.5 text-2xl font-black text-white tabular-nums">
                  {formatVND(draftTotals.totalAmount)}
                </p>
              </div>
              <button
                type="submit"
                disabled={saving || lines.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-electric-gradient px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-[#0878F9]/30 transition hover:opacity-95 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Lưu phiếu nhập
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Receipt History Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#17243A]">
              Lịch sử nhập hàng ({filteredReceipts.length})
            </h3>
            <p className="text-xs text-slate-500">
              Xem chi tiết, in phiếu nhập hoặc thanh toán các phiếu công nợ
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'paid', label: 'Đã TT' },
                { id: 'unpaid', label: 'Công nợ' },
                { id: 'canceled', label: 'Đã hủy' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={cn(
                  'rounded-xl px-3 py-1.5 text-xs font-bold transition',
                  statusFilter === f.id
                    ? 'bg-[#0878F9] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã phiếu PN..., nhà cung cấp, tên hàng..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-base text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
          />
        </div>

        {loading ? (
          <div className="mt-4">
            <TableRowsSkeleton rows={4} />
          </div>
        ) : filteredReceipts.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
            Chưa có phiếu nhập hàng nào phù hợp.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-3">Mã phiếu</th>
                    <th className="py-2.5 px-3">Ngày nhập</th>
                    <th className="py-2.5 px-3">Nhà cung cấp</th>
                    <th className="py-2.5 px-3 text-right">Tổng SL</th>
                    <th className="py-2.5 px-3 text-right">Tổng tiền</th>
                    <th className="py-2.5 px-3 text-center">Thanh toán</th>
                    <th className="py-2.5 pl-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReceipts.map((r) => {
                    const isCanceled = r.status === 'canceled';
                    return (
                      <tr
                        key={r.id}
                        className={cn('hover:bg-slate-50/70', isCanceled && 'opacity-60')}
                      >
                        <td className="py-3 pr-3 font-mono text-xs font-extrabold text-[#17243A]">
                          {r.receipt_code}
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold text-slate-600 tabular-nums">
                          {formatVnDate(r.receipt_date)}
                        </td>
                        <td className="py-3 px-3">
                          <p className="text-xs font-bold text-[#17243A]">
                            {r.supplier_name || '—'}
                          </p>
                          <p className="max-w-xs truncate text-[11px] text-slate-500">
                            {r.items.map((i) => i.product_name_snapshot).join(', ')}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right text-xs font-bold tabular-nums">
                          {formatQuantity(r.total_quantity)}
                        </td>
                        <td
                          className={cn(
                            'py-3 px-3 text-right font-extrabold tabular-nums',
                            isCanceled ? 'text-slate-400 line-through' : 'text-[#17243A]'
                          )}
                        >
                          {formatVND(r.total_amount)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {isCanceled ? (
                            <span className="rounded-lg bg-rose-100 px-2 py-1 text-xs font-bold text-rose-700">
                              Đã hủy
                            </span>
                          ) : r.payment_status === 'paid' ? (
                            <span className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                              Đã thanh toán
                            </span>
                          ) : (
                            <span className="rounded-lg bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">
                              Chưa thanh toán
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!isCanceled && r.payment_status === 'unpaid' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(r);
                                  setPayMethod(r.payment_method);
                                  setPayDate(todayIso);
                                }}
                                className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                              >
                                Thanh toán
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailReceipt(r)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
                            >
                              Chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => onPrintVoucher({ type: 'receipt', data: r })}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50/70 text-[#0878F9] hover:bg-blue-100"
                              title="In phiếu nhập"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            {!isCanceled && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(r)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                                title="Hủy phiếu nhập"
                              >
                                <XCircle className="h-3.5 w-3.5" />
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

            {/* Mobile Cards */}
            <div className="mt-3 space-y-2.5 lg:hidden">
              {filteredReceipts.map((r) => {
                const isCanceled = r.status === 'canceled';
                return (
                  <div
                    key={r.id}
                    className={cn(
                      'rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs',
                      isCanceled && 'opacity-65'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-extrabold text-[#17243A]">
                            {r.receipt_code}
                          </span>
                          {isCanceled ? (
                            <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                              Đã hủy
                            </span>
                          ) : r.payment_status === 'paid' ? (
                            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              Đã thanh toán
                            </span>
                          ) : (
                            <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Chưa thanh toán
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-semibold text-slate-600">
                          {formatVnDate(r.receipt_date)}
                          {r.supplier_name ? ` · ${r.supplier_name}` : ''}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {r.items
                            .map((i) => `${i.product_name_snapshot} (${formatQuantity(i.quantity)})`)
                            .join(', ')}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p
                          className={cn(
                            'text-sm font-black tabular-nums',
                            isCanceled ? 'text-slate-400 line-through' : 'text-[#17243A]'
                          )}
                        >
                          {formatVND(r.total_amount)}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          SL: {formatQuantity(r.total_quantity)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5">
                      {!isCanceled && r.payment_status === 'unpaid' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(r);
                            setPayMethod(r.payment_method);
                            setPayDate(todayIso);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          Thanh toán
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailReceipt(r)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Chi tiết
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintVoucher({ type: 'receipt', data: r })}
                        className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-[#0878F9]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        In phiếu
                      </button>
                      {!isCanceled && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(r)}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-bold text-rose-600"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Hủy
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Product Picker & Quick Create Product */}
      <ProductPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        products={products}
        mode="receipt"
        onSelect={addProductLine}
        onCreateNewProduct={() => setProductModalOpen(true)}
      />

      <ProductFormModal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        editingProduct={null}
        onSaved={async (created) => {
          await onDataChanged();
          if (created) addProductLine(created);
        }}
      />

      {/* Receipt Detail Modal */}
      <Modal
        open={!!detailReceipt}
        onClose={() => setDetailReceipt(null)}
        title={detailReceipt ? `Chi tiết phiếu nhập ${detailReceipt.receipt_code}` : 'Chi tiết phiếu nhập'}
        subtitle={
          detailReceipt
            ? `Ngày nhập: ${formatVnDate(detailReceipt.receipt_date)} · ${detailReceipt.creator_name}`
            : undefined
        }
        maxWidthClass="max-w-lg"
        footer={
          detailReceipt && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDetailReceipt(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPrintVoucher({ type: 'receipt', data: detailReceipt })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-electric-gradient px-4 py-2 text-sm font-bold text-white"
                >
                  <Printer className="h-4 w-4" />
                  In phiếu
                </button>
              </div>
            </div>
          )
        }
      >
        {detailReceipt && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs">
              <div>
                <p className="text-slate-500">Nhà cung cấp</p>
                <p className="mt-0.5 font-bold text-[#17243A]">
                  {detailReceipt.supplier_name || 'Không ghi nhận'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Trạng thái</p>
                <p className="mt-0.5 font-bold text-[#17243A]">
                  {detailReceipt.status === 'canceled'
                    ? 'Đã hủy'
                    : detailReceipt.payment_status === 'paid'
                      ? `Đã thanh toán (${formatPaymentMethod(detailReceipt.payment_method)})`
                      : 'Công nợ chưa thanh toán'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Thời gian tạo</p>
                <p className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                  {formatVnDateTime(detailReceipt.created_at)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tổng tiền phiếu</p>
                <p className="mt-0.5 text-sm font-black text-[#0878F9] tabular-nums">
                  {formatVND(detailReceipt.total_amount)}
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
              {detailReceipt.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="font-bold text-[#17243A]">{item.product_name_snapshot}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {formatQuantity(item.quantity)} {item.unit_snapshot} × {formatVND(item.unit_cost)}
                    </p>
                  </div>
                  <span className="shrink-0 font-extrabold text-[#17243A] tabular-nums">
                    {formatVND(item.subtotal)}
                  </span>
                </div>
              ))}
            </div>

            {detailReceipt.note && (
              <div className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-700">
                <span className="font-bold">Ghi chú: </span>
                {detailReceipt.note}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Pay Unpaid Debt Modal */}
      <Modal
        open={!!payTarget}
        onClose={payingDebt ? () => undefined : () => setPayTarget(null)}
        title={payTarget ? `Thanh toán công nợ ${payTarget.receipt_code}` : 'Thanh toán công nợ'}
        subtitle="Hệ thống sẽ tự động ghi nhận 1 khoản chi Nhập hàng vào sổ Thu chi"
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={payingDebt}
              onClick={() => setPayTarget(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="pl-pay-debt-form"
              disabled={payingDebt}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {payingDebt && <Loader2 className="h-4 w-4 animate-spin" />}
              Xác nhận đã trả tiền
            </button>
          </div>
        }
      >
        {payTarget && (
          <form id="pl-pay-debt-form" onSubmit={handleSettleDebt} className="space-y-4">
            <div className="rounded-2xl bg-emerald-50 p-4 text-center">
              <p className="text-xs font-bold text-emerald-700">Số tiền thanh toán</p>
              <p className="mt-1 text-2xl font-black text-emerald-700 tabular-nums">
                {formatVND(payTarget.total_amount)}
              </p>
              {payTarget.supplier_name && (
                <p className="mt-0.5 text-xs text-emerald-800">NCC: {payTarget.supplier_name}</p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
                Ngày thanh toán *
              </label>
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-semibold text-[#17243A] sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase text-slate-600">
                Hình thức chi tiền *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayMethod('cash')}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-bold',
                    payMethod === 'cash'
                      ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                      : 'border-slate-200 bg-white text-slate-600'
                  )}
                >
                  <Banknote className="h-4 w-4" />
                  Tiền mặt
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod('transfer')}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-bold',
                    payMethod === 'transfer'
                      ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                      : 'border-slate-200 bg-white text-slate-600'
                  )}
                >
                  <Building2 className="h-4 w-4" />
                  Chuyển khoản
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Cancel Receipt Confirmation */}
      <ConfirmDialog
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
        title="Hủy phiếu nhập hàng"
        description={
          cancelTarget
            ? `Xác nhận hủy phiếu nhập ${cancelTarget.receipt_code} (${formatVND(cancelTarget.total_amount)})? Tồn kho sẽ được hoàn trừ và khoản chi liên quan (nếu đã thanh toán) sẽ tự động hủy.`
            : ''
        }
        confirmLabel="Xác nhận hủy"
        variant="danger"
        loading={canceling}
      />
    </div>
  );
}
