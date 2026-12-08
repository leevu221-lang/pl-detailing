import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Eye,
  Info,
  Loader2,
  PackageMinus,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { ProductPickerModal } from '@/components/finance/ProductPickerModal';
import type { PrintableStockVoucher } from '@/components/finance/StockVoucherPrintModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { cancelStockIssue, createStockIssue } from '@/services/inventoryService';
import type {
  PlProduct,
  PlStockIssue,
  StockIssuePurpose,
} from '@/types/finance';
import { cn } from '@/utils/cn';
import { formatVnDate, formatVnDateTime, getVnNowParts } from '@/utils/date';
import { formatQuantity, roundQty } from '@/utils/finance';
import { generateIdempotencyKey } from '@/utils/pricing';

interface StockIssueTabProps {
  products: PlProduct[];
  issues: PlStockIssue[];
  loading: boolean;
  onDataChanged: () => Promise<void> | void;
  onPrintVoucher: (voucher: PrintableStockVoucher) => void;
}

interface DraftIssueLine {
  key: string;
  product_id: string;
  quantityText: string;
}

export function StockIssueTab({
  products,
  issues,
  loading,
  onDataChanged,
  onPrintVoucher,
}: StockIssueTabProps) {
  const toast = useToast();
  const todayIso = getVnNowParts().isoDate;

  // Create Form state
  const [formOpen, setFormOpen] = useState(true);
  const [issueDate, setIssueDate] = useState(todayIso);
  const [issueType, setIssueType] = useState<StockIssuePurpose>('service_use');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftIssueLine[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [saving, setSaving] = useState(false);

  // Picker & history controls
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'service_use' | 'other' | 'canceled'>('all');
  const [detailIssue, setDetailIssue] = useState<PlStockIssue | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PlStockIssue | null>(null);
  const [canceling, setCanceling] = useState(false);

  const productById = useMemo(() => {
    const map = new Map<string, PlProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const computedLines = useMemo(() => {
    const reqTotals = new Map<string, number>();
    const parsed = lines.map((line) => {
      const qty = roundQty(Number(line.quantityText.replace(',', '.')) || 0);
      if (qty > 0) {
        reqTotals.set(line.product_id, roundQty((reqTotals.get(line.product_id) ?? 0) + qty));
      }
      return { ...line, qty };
    });

    return parsed.map((line) => {
      const product = productById.get(line.product_id);
      const available = product?.current_stock ?? 0;
      const totalRequestedForProduct = reqTotals.get(line.product_id) ?? 0;
      const invalidQty = line.qty <= 0;
      const overStock = totalRequestedForProduct > available;
      return {
        ...line,
        product,
        available,
        totalRequestedForProduct,
        invalidQty,
        overStock,
      };
    });
  }, [lines, productById]);

  const totalIssueQty = useMemo(
    () => roundQty(computedLines.reduce((acc, l) => acc + Math.max(0, l.qty), 0)),
    [computedLines]
  );

  const hasValidationError = useMemo(
    () => computedLines.some((l) => l.invalidQty || l.overStock || !l.product),
    [computedLines]
  );

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((iss) => {
      if (typeFilter === 'canceled' && iss.status !== 'canceled') return false;
      if (
        typeFilter === 'service_use' &&
        (iss.status !== 'completed' || iss.issue_type !== 'service_use')
      ) {
        return false;
      }
      if (typeFilter === 'other' && (iss.status !== 'completed' || iss.issue_type !== 'other')) {
        return false;
      }
      if (!q) return true;
      return (
        iss.issue_code.toLowerCase().includes(q) ||
        (iss.note ?? '').toLowerCase().includes(q) ||
        iss.items.some((i) => i.product_name_snapshot.toLowerCase().includes(q))
      );
    });
  }, [issues, search, typeFilter]);

  const addProductLine = (product: PlProduct) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.product_id === product.id);
      if (existing) {
        const nextQty = roundQty((Number(existing.quantityText.replace(',', '.')) || 0) + 1);
        return prev.map((l) =>
          l.key === existing.key
            ? { ...l, quantityText: String(Math.min(nextQty, product.current_stock)) }
            : l
        );
      }
      return [
        ...prev,
        {
          key: `${product.id}_${Date.now()}`,
          product_id: product.id,
          quantityText: product.current_stock >= 1 ? '1' : String(product.current_stock),
        },
      ];
    });
  };

  const updateLineQty = (key: string, quantityText: string) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, quantityText } : l)));
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (computedLines.length === 0) {
      toast.warning('Chưa có sản phẩm', 'Vui lòng chọn ít nhất một sản phẩm để xuất kho.');
      return;
    }
    if (hasValidationError) {
      toast.warning(
        'Số lượng xuất không hợp lệ',
        'Vui lòng kiểm tra lại: số lượng phải > 0 và không được vượt quá tồn kho hiện tại.'
      );
      return;
    }

    setSaving(true);
    try {
      const created = await createStockIssue({
        issue_date: issueDate,
        issue_type: issueType,
        note: note.trim(),
        items: computedLines.map((l) => ({
          product_id: l.product_id,
          quantity: l.qty,
        })),
        idempotency_key: idempotencyKey,
      });

      toast.success(
        `Đã lưu phiếu xuất ${created.issue_code}`,
        `Đã trừ tồn kho ${formatQuantity(created.total_quantity)} sản phẩm (không tạo khoản chi tiền).`
      );

      setLines([]);
      setNote('');
      setIssueDate(todayIso);
      setIdempotencyKey(generateIdempotencyKey());
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể lưu phiếu xuất hàng', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCanceling(true);
    try {
      await cancelStockIssue(cancelTarget.id);
      toast.success(
        `Đã hủy phiếu xuất ${cancelTarget.issue_code}`,
        'Số lượng hàng đã xuất được hoàn cộng trở lại tồn kho.'
      );
      setCancelTarget(null);
      if (detailIssue?.id === cancelTarget.id) setDetailIssue(null);
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể hủy phiếu xuất', formatBackendError(err));
    } finally {
      setCanceling(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Create Stock Issue Form Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <PackageMinus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#17243A]">Lập phiếu xuất hàng</h3>
              <p className="text-xs text-slate-500">
                Theo dõi hóa chất, dung dịch & vật tư xuất sử dụng tại tiệm
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
          >
            {formOpen ? 'Thu gọn form' : '+ Mở form xuất hàng'}
          </button>
        </div>

        {formOpen && (
          <form onSubmit={handleSaveIssue} className="mt-4 space-y-4 border-t border-slate-100 pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Ngày xuất *
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Mục đích xuất *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIssueType('service_use')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                      issueType === 'service_use'
                        ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                        : 'border-slate-200 bg-white text-slate-600'
                    )}
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Sử dụng dịch vụ
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssueType('other')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition',
                      issueType === 'other'
                        ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                        : 'border-slate-200 bg-white text-slate-600'
                    )}
                  >
                    Xuất khác
                  </button>
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Sản phẩm xuất kho ({lines.length})
                </span>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-electric-gradient px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-[#0878F9]/25 hover:opacity-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Chọn sản phẩm xuất
                </button>
              </div>

              {computedLines.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 py-7 text-center transition hover:border-[#0878F9] hover:bg-blue-50/40"
                >
                  <PackageMinus className="h-7 w-7 text-[#0878F9]" />
                  <span className="mt-1.5 text-sm font-bold text-[#17243A]">
                    Bấm để chọn sản phẩm cần xuất sử dụng
                  </span>
                  <span className="text-xs text-slate-500">
                    Hệ thống tự kiểm tra tồn kho và ngăn xuất vượt quá số lượng đang có
                  </span>
                </button>
              ) : (
                <div className="space-y-2.5">
                  {computedLines.map((line, index) => (
                    <div
                      key={line.key}
                      className={cn(
                        'rounded-2xl border p-3',
                        line.overStock || line.invalidQty
                          ? 'border-rose-300 bg-rose-50/40'
                          : 'border-slate-200 bg-slate-50/70'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0B1425] text-[10px] font-bold text-white">
                            {index + 1}
                          </span>
                          <span className="text-sm font-extrabold text-[#17243A]">
                            {line.product?.name ?? 'Sản phẩm'}
                          </span>
                          <span className="ml-2 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 tabular-nums">
                            Tồn: {formatQuantity(line.available)} {line.product?.unit ?? ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-3">
                        <div className="w-40">
                          <label className="mb-1 block text-[11px] font-bold text-slate-500">
                            Số lượng xuất ({line.product?.unit ?? ''})
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            max={line.available}
                            step="any"
                            value={line.quantityText}
                            onChange={(e) => updateLineQty(line.key, e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] sm:text-sm"
                            required
                          />
                        </div>

                        {line.overStock && (
                          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>
                              Vượt tồn kho! Hiện chỉ còn {formatQuantity(line.available)}{' '}
                              {line.product?.unit}.
                            </span>
                          </div>
                        )}
                        {!line.overStock && line.invalidQty && (
                          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>Số lượng xuất phải lớn hơn 0.</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Ghi chú (không bắt buộc)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Xuất hóa chất cho khu rửa xe, thay khăn mới..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
              />
            </div>

            <div className="flex items-start gap-2 rounded-2xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0878F9]" />
              <span>
                Phiếu xuất hàng chỉ tự động trừ số lượng tồn kho, <strong>không tạo khoản chi tiền</strong>{' '}
                (chi phí nhập hàng đã được ghi nhận khi thanh toán phiếu nhập).
              </span>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl bg-[#0B1425] p-4 text-white sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs text-blue-200/80">
                  Mục đích: {issueType === 'service_use' ? 'Xuất sử dụng dịch vụ' : 'Xuất khác'}
                </p>
                <p className="mt-0.5 text-xl font-black text-white tabular-nums">
                  Tổng xuất: {formatQuantity(totalIssueQty)} đơn vị
                </p>
              </div>
              <button
                type="submit"
                disabled={saving || lines.length === 0 || hasValidationError}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-electric-gradient px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-[#0878F9]/30 transition hover:opacity-95 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Lưu phiếu xuất
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Issue History Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#17243A]">
              Lịch sử xuất hàng ({filteredIssues.length})
            </h3>
            <p className="text-xs text-slate-500">
              Xem chi tiết, in phiếu xuất hoặc hủy phiếu để hoàn lại tồn kho
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'service_use', label: 'Sử dụng DV' },
                { id: 'other', label: 'Xuất khác' },
                { id: 'canceled', label: 'Đã hủy' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={cn(
                  'rounded-xl px-3 py-1.5 text-xs font-bold transition',
                  typeFilter === f.id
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
            placeholder="Tìm mã phiếu PX..., tên sản phẩm, ghi chú..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-base text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
          />
        </div>

        {loading ? (
          <div className="mt-4">
            <TableRowsSkeleton rows={4} />
          </div>
        ) : filteredIssues.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
            Chưa có phiếu xuất hàng nào phù hợp.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-3">Mã phiếu</th>
                    <th className="py-2.5 px-3">Ngày xuất</th>
                    <th className="py-2.5 px-3">Sản phẩm</th>
                    <th className="py-2.5 px-3 text-right">Số lượng</th>
                    <th className="py-2.5 px-3">Mục đích</th>
                    <th className="py-2.5 px-3">Ghi chú</th>
                    <th className="py-2.5 pl-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIssues.map((iss) => {
                    const isCanceled = iss.status === 'canceled';
                    return (
                      <tr
                        key={iss.id}
                        className={cn('hover:bg-slate-50/70', isCanceled && 'opacity-60')}
                      >
                        <td className="py-3 pr-3 font-mono text-xs font-extrabold text-[#17243A]">
                          {iss.issue_code}
                          {isCanceled && (
                            <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 font-sans text-[10px] font-bold text-rose-700">
                              Đã hủy
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold text-slate-600 tabular-nums">
                          {formatVnDate(iss.issue_date)}
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          <p className="truncate text-xs font-bold text-[#17243A]">
                            {iss.items
                              .map(
                                (i) =>
                                  `${i.product_name_snapshot} (${formatQuantity(i.quantity)} ${i.unit_snapshot})`
                              )
                              .join(', ')}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-[#17243A] tabular-nums">
                          {formatQuantity(iss.total_quantity)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-bold text-[#0878F9]">
                            {iss.issue_type === 'service_use' ? 'Sử dụng dịch vụ' : 'Xuất khác'}
                          </span>
                        </td>
                        <td className="py-3 px-3 max-w-[180px] truncate text-xs text-slate-500">
                          {iss.note || '—'}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailIssue(iss)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
                            >
                              Chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => onPrintVoucher({ type: 'issue', data: iss })}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50/70 text-[#0878F9] hover:bg-blue-100"
                              title="In phiếu xuất"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            {!isCanceled && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(iss)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                                title="Hủy phiếu xuất"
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
              {filteredIssues.map((iss) => {
                const isCanceled = iss.status === 'canceled';
                return (
                  <div
                    key={iss.id}
                    className={cn(
                      'rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs',
                      isCanceled && 'opacity-65'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-extrabold text-[#17243A]">
                            {iss.issue_code}
                          </span>
                          <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0878F9]">
                            {iss.issue_type === 'service_use' ? 'Sử dụng DV' : 'Xuất khác'}
                          </span>
                          {isCanceled && (
                            <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                              Đã hủy
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-semibold text-slate-600">
                          {formatVnDate(iss.issue_date)} · {iss.creator_name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-700">
                          {iss.items
                            .map(
                              (i) =>
                                `${i.product_name_snapshot} (${formatQuantity(i.quantity)} ${i.unit_snapshot})`
                            )
                            .join(', ')}
                        </p>
                        {iss.note && (
                          <p className="mt-0.5 text-[11px] italic text-slate-500">{iss.note}</p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-black text-[#17243A] tabular-nums">
                        -{formatQuantity(iss.total_quantity)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setDetailIssue(iss)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Chi tiết
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintVoucher({ type: 'issue', data: iss })}
                        className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-[#0878F9]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        In phiếu
                      </button>
                      {!isCanceled && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(iss)}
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

      {/* Product Picker (Issue mode — shows live stock) */}
      <ProductPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        products={products}
        mode="issue"
        onSelect={addProductLine}
      />

      {/* Detail Modal */}
      <Modal
        open={!!detailIssue}
        onClose={() => setDetailIssue(null)}
        title={detailIssue ? `Chi tiết phiếu xuất ${detailIssue.issue_code}` : 'Chi tiết phiếu xuất'}
        subtitle={
          detailIssue
            ? `Ngày xuất: ${formatVnDate(detailIssue.issue_date)} · ${detailIssue.creator_name}`
            : undefined
        }
        maxWidthClass="max-w-lg"
        footer={
          detailIssue && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDetailIssue(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => onPrintVoucher({ type: 'issue', data: detailIssue })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-electric-gradient px-4 py-2 text-sm font-bold text-white"
              >
                <Printer className="h-4 w-4" />
                In phiếu
              </button>
            </div>
          )
        }
      >
        {detailIssue && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs">
              <div>
                <p className="text-slate-500">Mục đích xuất</p>
                <p className="mt-0.5 font-bold text-[#17243A]">
                  {detailIssue.issue_type === 'service_use' ? 'Xuất sử dụng dịch vụ' : 'Xuất khác'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Trạng thái</p>
                <p className="mt-0.5 font-bold text-[#17243A]">
                  {detailIssue.status === 'canceled' ? 'Đã hủy (đã hoàn tồn)' : 'Đã hoàn thành'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Thời gian lập</p>
                <p className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                  {formatVnDateTime(detailIssue.created_at)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tổng số lượng xuất</p>
                <p className="mt-0.5 text-sm font-black text-[#0878F9] tabular-nums">
                  {formatQuantity(detailIssue.total_quantity)}
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
              {detailIssue.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="font-bold text-[#17243A]">{item.product_name_snapshot}</p>
                    <p className="text-xs text-slate-500">ĐVT: {item.unit_snapshot}</p>
                  </div>
                  <span className="shrink-0 font-extrabold text-[#17243A] tabular-nums">
                    -{formatQuantity(item.quantity)} {item.unit_snapshot}
                  </span>
                </div>
              ))}
            </div>

            {detailIssue.note && (
              <div className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-700">
                <span className="font-bold">Ghi chú: </span>
                {detailIssue.note}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Cancel Issue Confirmation */}
      <ConfirmDialog
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
        title="Hủy phiếu xuất hàng"
        description={
          cancelTarget
            ? `Xác nhận hủy phiếu xuất ${cancelTarget.issue_code}? Toàn bộ số lượng hàng đã xuất (${formatQuantity(cancelTarget.total_quantity)}) sẽ được hoàn cộng lại vào tồn kho.`
            : ''
        }
        confirmLabel="Xác nhận hủy"
        variant="danger"
        loading={canceling}
      />
    </div>
  );
}
