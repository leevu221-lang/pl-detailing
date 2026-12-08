import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  Loader2,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import {
  cancelManualCashTransaction,
  createManualCashTransaction,
  fetchCashLedgerForRange,
  fetchCumulativeBalances,
  saveOpeningBalance,
  updateManualCashTransaction,
} from '@/services/financeService';
import type { PaymentMethod } from '@/types/database';
import {
  MANUAL_EXPENSE_CATEGORIES,
  MANUAL_INCOME_CATEGORIES,
  type CashTransactionType,
  type FinancePeriodPreset,
  type PlCashTransaction,
  type PlFinanceOpeningBalance,
  type PlProduct,
  type PlStockIssue,
  type PlStockReceipt,
} from '@/types/finance';
import { cn } from '@/utils/cn';
import { formatVnDate, formatVnDateTime, getVnNowParts } from '@/utils/date';
import {
  computeComprehensiveFinanceSummary,
  formatQuantity,
  resolveFinanceDateRange,
} from '@/utils/finance';
import { formatPaymentMethod, formatVND, parseMoneyInput } from '@/utils/format';

interface CashflowTabProps {
  products: PlProduct[];
  receipts: PlStockReceipt[];
  issues: PlStockIssue[];
  openingBalance: PlFinanceOpeningBalance | null;
  refreshTrigger: number;
  onDataChanged: () => Promise<void> | void;
}

const PERIOD_OPTIONS: Array<{ key: FinancePeriodPreset; label: string }> = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'yesterday', label: 'Hôm qua' },
  { key: 'this_month', label: 'Tháng này' },
  { key: 'last_month', label: 'Tháng trước' },
  { key: 'this_year', label: 'Năm nay' },
  { key: 'custom', label: 'Tùy chỉnh' },
];

export function CashflowTab({
  products,
  receipts,
  issues,
  openingBalance,
  refreshTrigger,
  onDataChanged,
}: CashflowTabProps) {
  const toast = useToast();
  const todayIso = getVnNowParts().isoDate;

  // Date filter state
  const [preset, setPreset] = useState<FinancePeriodPreset>('this_month');
  const [customStart, setCustomStart] = useState(todayIso);
  const [customEnd, setCustomEnd] = useState(todayIso);

  // Data state
  const [transactions, setTransactions] = useState<PlCashTransaction[]>([]);
  const [cumulativeBalances, setCumulativeBalances] = useState<{
    cash_balance: number;
    transfer_balance: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [showSummaryReport, setShowSummaryReport] = useState(true);

  // List filter state
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense' | 'canceled'>('all');

  // Create/Edit manual transaction modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<PlCashTransaction | null>(null);
  const [txType, setTxType] = useState<CashTransactionType>('expense');
  const [txDate, setTxDate] = useState(todayIso);
  const [txCategory, setTxCategory] = useState<string>(MANUAL_EXPENSE_CATEGORIES[0]);
  const [txDescription, setTxDescription] = useState('');
  const [txAmountText, setTxAmountText] = useState('');
  const [txPaymentMethod, setTxPaymentMethod] = useState<PaymentMethod>('cash');
  const [txNote, setTxNote] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // Detail modal & Cancel confirm
  const [detailTx, setDetailTx] = useState<PlCashTransaction | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PlCashTransaction | null>(null);
  const [canceling, setCanceling] = useState(false);

  // Opening balance modal
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingCashText, setOpeningCashText] = useState('');
  const [openingTransferText, setOpeningTransferText] = useState('');
  const [openingDate, setOpeningDate] = useState(todayIso);
  const [savingOpening, setSavingOpening] = useState(false);

  const dateRange = useMemo(
    () => resolveFinanceDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const loadLedger = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      try {
        const [ledger, balances] = await Promise.all([
          fetchCashLedgerForRange(dateRange.startDate, dateRange.endDate, forceRefresh),
          fetchCumulativeBalances(openingBalance, forceRefresh),
        ]);
        setTransactions(ledger);
        setCumulativeBalances(balances);
      } catch (err) {
        toast.error('Không thể tải dữ liệu Thu Chi', formatBackendError(err));
      } finally {
        setLoading(false);
      }
    },
    [dateRange.startDate, dateRange.endDate, openingBalance, toast]
  );

  useEffect(() => {
    void loadLedger(refreshTrigger > 0);
  }, [loadLedger, refreshTrigger]);

  const summary = useMemo(
    () =>
      computeComprehensiveFinanceSummary({
        transactions,
        receipts,
        issues,
        products,
        openingBalance,
        cumulativeCashBalances: cumulativeBalances,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    [
      transactions,
      receipts,
      issues,
      products,
      openingBalance,
      cumulativeBalances,
      dateRange.startDate,
      dateRange.endDate,
    ]
  );

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter === 'canceled') {
        if (tx.status !== 'canceled') return false;
      } else if (typeFilter === 'income') {
        if (tx.status !== 'active' || tx.transaction_type !== 'income') return false;
      } else if (typeFilter === 'expense') {
        if (tx.status !== 'active' || tx.transaction_type !== 'expense') return false;
      }

      if (!q) return true;
      return (
        tx.description.toLowerCase().includes(q) ||
        tx.transaction_code.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        (tx.note ?? '').toLowerCase().includes(q)
      );
    });
  }, [transactions, search, typeFilter]);

  const openCreateModal = (type: CashTransactionType) => {
    setEditingTx(null);
    setTxType(type);
    setTxDate(todayIso);
    setTxCategory(type === 'income' ? MANUAL_INCOME_CATEGORIES[0] : MANUAL_EXPENSE_CATEGORIES[0]);
    setTxDescription('');
    setTxAmountText('');
    setTxPaymentMethod('cash');
    setTxNote('');
    setTxModalOpen(true);
  };

  const openEditModal = (tx: PlCashTransaction) => {
    if (tx.source_type !== 'manual' || tx.status !== 'active') return;
    setEditingTx(tx);
    setTxType(tx.transaction_type);
    setTxDate(tx.transaction_date);
    setTxCategory(tx.category);
    setTxDescription(tx.description);
    setTxAmountText(tx.amount.toLocaleString('vi-VN'));
    setTxPaymentMethod(tx.payment_method);
    setTxNote(tx.note ?? '');
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseMoneyInput(txAmountText);
    if (!txDescription.trim()) {
      toast.warning('Thiếu nội dung', 'Vui lòng nhập nội dung khoản thu/chi.');
      return;
    }
    if (amount <= 0) {
      toast.warning('Số tiền không hợp lệ', 'Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }

    setSavingTx(true);
    try {
      const payload = {
        transaction_date: txDate,
        transaction_type: txType,
        category: txCategory,
        description: txDescription.trim(),
        amount,
        payment_method: txPaymentMethod,
        note: txNote.trim(),
      };
      if (editingTx) {
        await updateManualCashTransaction(editingTx.id, payload);
        toast.success('Đã cập nhật giao dịch', `${editingTx.transaction_code} — ${formatVND(amount)}`);
      } else {
        const created = await createManualCashTransaction(payload);
        toast.success(
          txType === 'income' ? 'Đã ghi nhận khoản thu' : 'Đã ghi nhận khoản chi',
          `${created.transaction_code} — ${formatVND(amount)}`
        );
      }
      setTxModalOpen(false);
      await loadLedger(true);
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể lưu giao dịch', formatBackendError(err));
    } finally {
      setSavingTx(false);
    }
  };

  const handleConfirmCancelTx = async () => {
    if (!cancelTarget) return;
    setCanceling(true);
    try {
      await cancelManualCashTransaction(cancelTarget.id);
      toast.success('Đã hủy giao dịch', cancelTarget.transaction_code);
      setCancelTarget(null);
      if (detailTx?.id === cancelTarget.id) setDetailTx(null);
      await loadLedger(true);
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể hủy giao dịch', formatBackendError(err));
    } finally {
      setCanceling(false);
    }
  };

  const openOpeningBalanceModal = () => {
    setOpeningCashText(
      openingBalance && openingBalance.cash_opening_balance > 0
        ? openingBalance.cash_opening_balance.toLocaleString('vi-VN')
        : ''
    );
    setOpeningTransferText(
      openingBalance && openingBalance.transfer_opening_balance > 0
        ? openingBalance.transfer_opening_balance.toLocaleString('vi-VN')
        : ''
    );
    setOpeningDate(openingBalance?.opening_date || todayIso);
    setOpeningModalOpen(true);
  };

  const handleSaveOpeningBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOpening(true);
    try {
      await saveOpeningBalance({
        cash_opening_balance: parseMoneyInput(openingCashText),
        transfer_opening_balance: parseMoneyInput(openingTransferText),
        opening_date: openingDate || todayIso,
      });
      toast.success('Đã lưu số dư đầu kỳ', 'Số dư tiền mặt & chuyển khoản đã được cập nhật.');
      setOpeningModalOpen(false);
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể lưu số dư đầu kỳ', formatBackendError(err));
    } finally {
      setSavingOpening(false);
    }
  };

  const categoryChoices =
    txType === 'income' ? MANUAL_INCOME_CATEGORIES : MANUAL_EXPENSE_CATEGORIES;

  return (
    <div className="space-y-4">
      {/* Action Bar + Period Filter */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <Calendar className="h-4 w-4 text-[#0878F9]" />
            <span>Kỳ xem: {dateRange.label}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => openCreateModal('income')}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              Ghi nhận Thu
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('expense')}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-rose-600/20 transition hover:bg-rose-700 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              Ghi nhận Chi
            </button>
          </div>
        </div>

        {/* Period Filter Pills */}
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setPreset(opt.key)}
              className={cn(
                'shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition',
                preset === opt.key
                  ? 'bg-[#0B1425] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-2xl bg-slate-50 p-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                Từ ngày
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-semibold text-[#17243A] outline-none focus:border-[#0878F9] sm:text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-500">
                Đến ngày
              </label>
              <input
                type="date"
                value={customEnd}
                min={customStart}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-semibold text-[#17243A] outline-none focus:border-[#0878F9] sm:text-sm"
              />
            </div>
          </div>
        )}
      </div>

      {/* 4 Primary Dashboard KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Tổng thu */}
        <div className="rounded-3xl border border-emerald-200/70 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500">Tổng thu</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-lg font-black text-emerald-600 tabular-nums sm:text-xl">
            {formatVND(summary.total_income)}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            DV: {formatVND(summary.service_revenue)} · Khác: {formatVND(summary.other_income)}
          </p>
        </div>

        {/* Tổng chi */}
        <div className="rounded-3xl border border-rose-200/70 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500">Tổng chi đã TT</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <TrendingDown className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-lg font-black text-rose-600 tabular-nums sm:text-xl">
            {formatVND(summary.total_expense)}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            Nhập: {formatVND(summary.paid_import_expense)} · VH: {formatVND(summary.operating_expense)}
          </p>
        </div>

        {/* Thu - Chi */}
        <div className="rounded-3xl bg-navy-gradient p-4 text-white shadow-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-blue-200">Thu - Chi (Ròng)</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-[#5BC0FF]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p
            className={cn(
              'mt-2 text-lg font-black tabular-nums sm:text-xl',
              summary.net_cashflow >= 0 ? 'text-emerald-300' : 'text-rose-300'
            )}
          >
            {summary.net_cashflow >= 0 ? '+' : ''}
            {formatVND(summary.net_cashflow)}
          </p>
          <p className="mt-1 truncate text-[11px] text-blue-200/80">
            TM ròng kỳ: {formatVND(summary.cash_in - summary.cash_out)}
          </p>
        </div>

        {/* Số dư Tiền mặt & Chuyển khoản */}
        <div className="rounded-3xl border border-blue-200/70 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-bold text-slate-500">Số dư quỹ</span>
            <button
              type="button"
              onClick={openOpeningBalanceModal}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-bold text-[#0878F9] hover:bg-blue-100"
            >
              <Settings2 className="h-3 w-3" />
              Đầu kỳ
            </button>
          </div>
          {openingBalance && summary.cash_balance !== null && summary.transfer_balance !== null ? (
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                  TM:
                </span>
                <span className="font-extrabold text-[#17243A] tabular-nums">
                  {formatVND(summary.cash_balance)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Building2 className="h-3.5 w-3.5 text-[#0878F9]" />
                  CK:
                </span>
                <span className="font-extrabold text-[#17243A] tabular-nums">
                  {formatVND(summary.transfer_balance)}
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                Tính từ {formatVnDate(openingBalance.opening_date)}
              </p>
            </div>
          ) : (
            <div className="mt-2">
              <p className="text-xs font-medium text-slate-500">
                Chưa cài số dư đầu kỳ.
              </p>
              <button
                type="button"
                onClick={openOpeningBalanceModal}
                className="mt-1.5 text-xs font-bold text-[#0878F9] hover:underline"
              >
                + Thiết lập số dư quỹ
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Báo cáo tổng hợp (Section 8 — All 10 Indicators) */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <button
          type="button"
          onClick={() => setShowSummaryReport((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <div>
            <h3 className="text-sm font-extrabold text-[#17243A] sm:text-base">
              Báo cáo tổng hợp Tài chính & Kho
            </h3>
            <p className="text-xs text-slate-500">
              Tổng hợp dòng tiền, chi phí nhập hàng và giá trị tồn kho theo kỳ lọc
            </p>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            {showSummaryReport ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {showSummaryReport && (
          <div className="mt-3.5 space-y-3 border-t border-slate-100 pt-3.5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Doanh thu dịch vụ</p>
                <p className="mt-1 text-sm font-extrabold text-emerald-700 tabular-nums">
                  {formatVND(summary.service_revenue)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Thu khác</p>
                <p className="mt-1 text-sm font-extrabold text-emerald-700 tabular-nums">
                  {formatVND(summary.other_income)}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50/70 p-3">
                <p className="text-[11px] font-bold text-emerald-700">Tổng thu</p>
                <p className="mt-1 text-sm font-black text-emerald-700 tabular-nums">
                  {formatVND(summary.total_income)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Chi phí vận hành</p>
                <p className="mt-1 text-sm font-extrabold text-rose-700 tabular-nums">
                  {formatVND(summary.operating_expense)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Nhập hàng đã TT</p>
                <p className="mt-1 text-sm font-extrabold text-rose-700 tabular-nums">
                  {formatVND(summary.paid_import_expense)}
                </p>
              </div>
              <div className="rounded-2xl bg-rose-50/70 p-3">
                <p className="text-[11px] font-bold text-rose-700">Tổng chi tiền</p>
                <p className="mt-1 text-sm font-black text-rose-700 tabular-nums">
                  {formatVND(summary.total_expense)}
                </p>
              </div>
              <div className="rounded-2xl bg-blue-50/80 p-3">
                <p className="text-[11px] font-bold text-[#0878F9]">Thu - Chi</p>
                <p
                  className={cn(
                    'mt-1 text-sm font-black tabular-nums',
                    summary.net_cashflow >= 0 ? 'text-[#0878F9]' : 'text-rose-600'
                  )}
                >
                  {summary.net_cashflow >= 0 ? '+' : ''}
                  {formatVND(summary.net_cashflow)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Giá trị tồn kho</p>
                <p className="mt-1 text-sm font-extrabold text-[#17243A] tabular-nums">
                  {formatVND(summary.inventory_value)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Tổng SL nhập (kỳ)</p>
                <p className="mt-1 text-sm font-extrabold text-[#17243A] tabular-nums">
                  +{formatQuantity(summary.total_stock_in_qty)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Tổng SL xuất (kỳ)</p>
                <p className="mt-1 text-sm font-extrabold text-[#17243A] tabular-nums">
                  -{formatQuantity(summary.total_stock_out_qty)}
                </p>
              </div>
            </div>

            {summary.unpaid_import_payable > 0 && (
              <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                <Info className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Công nợ nhập hàng chưa thanh toán trong kỳ:{' '}
                  <strong className="tabular-nums">{formatVND(summary.unpaid_import_payable)}</strong>{' '}
                  (không cộng vào Tổng chi tiền cho tới khi thanh toán phiếu nhập).
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Danh sách Thu Chi */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#17243A]">
              Danh sách giao dịch Thu Chi ({filteredTransactions.length})
            </h3>
            <p className="text-xs text-slate-500">
              Doanh thu đơn hàng & phiếu nhập đã thanh toán được đồng bộ tự động
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'income', label: 'Thu' },
                { id: 'expense', label: 'Chi' },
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

        {/* Search */}
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã giao dịch, nội dung, danh mục..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-base text-[#17243A] outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
          />
        </div>

        {loading ? (
          <div className="mt-4">
            <TableRowsSkeleton rows={5} />
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-200 py-10 text-center">
            <Wallet className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-500">
              Chưa có giao dịch thu chi trong kỳ đã chọn
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              Doanh thu đơn hàng sẽ tự động hiển thị tại đây, hoặc bấm Ghi nhận Thu / Chi.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-3">Ngày</th>
                    <th className="py-2.5 px-3">Nội dung</th>
                    <th className="py-2.5 px-3">Loại</th>
                    <th className="py-2.5 px-3">Danh mục</th>
                    <th className="py-2.5 px-3">Thanh toán</th>
                    <th className="py-2.5 px-3 text-right">Số tiền</th>
                    <th className="py-2.5 pl-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTransactions.map((tx) => {
                    const isCanceled = tx.status === 'canceled';
                    const isIncome = tx.transaction_type === 'income';
                    const isManual = tx.source_type === 'manual';

                    return (
                      <tr
                        key={tx.id}
                        className={cn(
                          'transition hover:bg-slate-50/70',
                          isCanceled && 'opacity-60'
                        )}
                      >
                        <td className="py-3 pr-3 whitespace-nowrap text-xs font-semibold text-slate-600 tabular-nums">
                          {formatVnDate(tx.transaction_date)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#17243A]">
                              {tx.transaction_code}
                            </span>
                            {tx.source_type === 'order' && (
                              <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0878F9]">
                                Tự động từ đơn
                              </span>
                            )}
                            {tx.source_type === 'stock_receipt' && (
                              <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                Tự động nhập kho
                              </span>
                            )}
                            {isCanceled && (
                              <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                                Đã hủy
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 max-w-md truncate text-xs text-slate-600">
                            {tx.description}
                          </p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold',
                              isIncome
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            )}
                          >
                            {isIncome ? (
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            )}
                            {isIncome ? 'Thu' : 'Chi'}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-xs font-semibold text-slate-700">
                          {tx.category}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-xs text-slate-600">
                          {formatPaymentMethod(tx.payment_method)}
                        </td>
                        <td
                          className={cn(
                            'py-3 px-3 text-right whitespace-nowrap font-extrabold tabular-nums',
                            isCanceled
                              ? 'text-slate-400 line-through'
                              : isIncome
                                ? 'text-emerald-600'
                                : 'text-rose-600'
                          )}
                        >
                          {isIncome ? '+' : '-'}
                          {formatVND(tx.amount)}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailTx(tx)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
                            >
                              Chi tiết
                            </button>
                            {isManual && !isCanceled && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(tx)}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
                                  title="Chỉnh sửa"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(tx)}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                                  title="Hủy giao dịch"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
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
              {filteredTransactions.map((tx) => {
                const isCanceled = tx.status === 'canceled';
                const isIncome = tx.transaction_type === 'income';
                const isManual = tx.source_type === 'manual';

                return (
                  <div
                    key={tx.id}
                    className={cn(
                      'rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs',
                      isCanceled && 'opacity-65'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold',
                              isIncome
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            )}
                          >
                            {isIncome ? 'THU' : 'CHI'}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#17243A]">
                            {tx.transaction_code}
                          </span>
                          {tx.source_type === 'order' && (
                            <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0878F9]">
                              Đơn hàng
                            </span>
                          )}
                          {tx.source_type === 'stock_receipt' && (
                            <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                              Nhập kho
                            </span>
                          )}
                          {isCanceled && (
                            <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                              Đã hủy
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-bold text-[#17243A]">{tx.description}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatVnDate(tx.transaction_date)} · {tx.category} ·{' '}
                          {formatPaymentMethod(tx.payment_method)}
                        </p>
                      </div>

                      <p
                        className={cn(
                          'shrink-0 text-sm font-black tabular-nums',
                          isCanceled
                            ? 'text-slate-400 line-through'
                            : isIncome
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                        )}
                      >
                        {isIncome ? '+' : '-'}
                        {formatVND(tx.amount)}
                      </p>
                    </div>

                    <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setDetailTx(tx)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Chi tiết
                      </button>
                      {isManual && !isCanceled && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(tx)}
                            className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-[#0878F9]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancelTarget(tx)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-bold text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hủy
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Manual Cash Transaction Modal */}
      <Modal
        open={txModalOpen}
        onClose={savingTx ? () => undefined : () => setTxModalOpen(false)}
        title={
          editingTx
            ? `Chỉnh sửa giao dịch ${editingTx.transaction_code}`
            : txType === 'income'
              ? 'Ghi nhận khoản Thu'
              : 'Ghi nhận khoản Chi'
        }
        subtitle={
          txType === 'income'
            ? 'Doanh thu dịch vụ tự động đồng bộ từ Đơn hàng (không nhập trùng)'
            : 'Chi nhập hàng tự động đồng bộ từ Phiếu nhập đã thanh toán'
        }
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={savingTx}
              onClick={() => setTxModalOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Đóng
            </button>
            <button
              type="submit"
              form="pl-manual-cash-form"
              disabled={savingTx}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-md disabled:opacity-60',
                txType === 'income'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              )}
            >
              {savingTx && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingTx ? 'Lưu cập nhật' : txType === 'income' ? 'Lưu khoản thu' : 'Lưu khoản chi'}
            </button>
          </div>
        }
      >
        <form id="pl-manual-cash-form" onSubmit={handleSaveTx} className="space-y-4">
          {/* Type Switcher */}
          {!editingTx && (
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setTxType('income');
                  setTxCategory(MANUAL_INCOME_CATEGORIES[0]);
                }}
                className={cn(
                  'rounded-xl py-2 text-sm font-bold transition',
                  txType === 'income'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                )}
              >
                Khoản Thu (+)
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxType('expense');
                  setTxCategory(MANUAL_EXPENSE_CATEGORIES[0]);
                }}
                className={cn(
                  'rounded-xl py-2 text-sm font-bold transition',
                  txType === 'expense'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                )}
              >
                Khoản Chi (-)
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                {txType === 'income' ? 'Ngày thu *' : 'Ngày chi *'}
              </label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Số tiền (VNĐ) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={txAmountText}
                onChange={(e) => {
                  const n = parseMoneyInput(e.target.value);
                  setTxAmountText(n > 0 ? n.toLocaleString('vi-VN') : '');
                }}
                placeholder="0"
                required
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-extrabold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Danh mục *
            </label>
            <div className="flex flex-wrap gap-1.5">
              {categoryChoices.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTxCategory(cat)}
                  className={cn(
                    'rounded-xl px-3 py-2 text-xs font-bold transition',
                    txCategory === cat
                      ? 'bg-[#0878F9] text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              {txType === 'income' ? 'Nội dung thu *' : 'Nội dung chi *'}
            </label>
            <input
              type="text"
              value={txDescription}
              onChange={(e) => setTxDescription(e.target.value)}
              placeholder={
                txType === 'income'
                  ? 'VD: Thu hồi công nợ khách A...'
                  : 'VD: Tiền điện tháng này, mua vật tư sửa máy rửa xe...'
              }
              required
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-medium text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Hình thức thanh toán *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTxPaymentMethod('cash')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-bold transition',
                  txPaymentMethod === 'cash'
                    ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                )}
              >
                <Banknote className="h-4 w-4" />
                Tiền mặt
              </button>
              <button
                type="button"
                onClick={() => setTxPaymentMethod('transfer')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-bold transition',
                  txPaymentMethod === 'transfer'
                    ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                )}
              >
                <Building2 className="h-4 w-4" />
                Chuyển khoản
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Ghi chú (không bắt buộc)
            </label>
            <textarea
              rows={2}
              value={txNote}
              onChange={(e) => setTxNote(e.target.value)}
              placeholder="Thêm ghi chú nếu cần..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* Transaction Detail Modal */}
      <Modal
        open={!!detailTx}
        onClose={() => setDetailTx(null)}
        title={detailTx ? `Chi tiết giao dịch ${detailTx.transaction_code}` : 'Chi tiết giao dịch'}
        maxWidthClass="max-w-md"
        footer={
          detailTx && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDetailTx(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
              {detailTx.source_type === 'manual' && detailTx.status === 'active' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailTx;
                      setDetailTx(null);
                      openEditModal(target);
                    }}
                    className="rounded-xl border border-[#0878F9] bg-blue-50 px-3.5 py-2 text-sm font-bold text-[#0878F9]"
                  >
                    Chỉnh sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => setCancelTarget(detailTx)}
                    className="rounded-xl bg-rose-600 px-3.5 py-2 text-sm font-bold text-white"
                  >
                    Hủy giao dịch
                  </button>
                </div>
              )}
            </div>
          )
        }
      >
        {detailTx && (
          <div className="space-y-3 text-sm">
            <div className="rounded-2xl bg-slate-50 p-4 text-center">
              <p className="text-xs font-bold uppercase text-slate-500">
                {detailTx.transaction_type === 'income' ? 'Khoản thu' : 'Khoản chi'}
              </p>
              <p
                className={cn(
                  'mt-1 text-2xl font-black tabular-nums',
                  detailTx.status === 'canceled'
                    ? 'text-slate-400 line-through'
                    : detailTx.transaction_type === 'income'
                      ? 'text-emerald-600'
                      : 'text-rose-600'
                )}
              >
                {detailTx.transaction_type === 'income' ? '+' : '-'}
                {formatVND(detailTx.amount)}
              </p>
              {detailTx.status === 'canceled' && (
                <span className="mt-1 inline-block rounded-lg bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                  Giao dịch đã hủy
                </span>
              )}
            </div>

            <div className="space-y-2 divide-y divide-slate-100 rounded-2xl border border-slate-200/80 p-3.5">
              <div className="flex justify-between gap-2 pt-0.5">
                <span className="text-slate-500">Ngày ghi nhận</span>
                <span className="font-bold text-[#17243A]">{formatVnDate(detailTx.transaction_date)}</span>
              </div>
              <div className="flex justify-between gap-2 pt-2">
                <span className="text-slate-500">Danh mục</span>
                <span className="font-bold text-[#17243A]">{detailTx.category}</span>
              </div>
              <div className="flex justify-between gap-2 pt-2">
                <span className="text-slate-500">Hình thức</span>
                <span className="font-bold text-[#17243A]">
                  {formatPaymentMethod(detailTx.payment_method)}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-2">
                <span className="text-slate-500">Nguồn dữ liệu</span>
                <span className="font-bold text-[#17243A]">
                  {detailTx.source_type === 'order'
                    ? 'Tự động từ Đơn hàng'
                    : detailTx.source_type === 'stock_receipt'
                      ? 'Tự động từ Phiếu nhập hàng'
                      : 'Nhập thủ công'}
                </span>
              </div>
              <div className="pt-2">
                <p className="text-xs text-slate-500">Nội dung</p>
                <p className="mt-0.5 font-semibold text-[#17243A]">{detailTx.description}</p>
              </div>
              {detailTx.note && (
                <div className="pt-2">
                  <p className="text-xs text-slate-500">Ghi chú</p>
                  <p className="mt-0.5 text-slate-700">{detailTx.note}</p>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-2 text-xs text-slate-500">
                <span>Người thực hiện</span>
                <span>
                  {detailTx.creator_name} · {formatVnDateTime(detailTx.created_at)}
                </span>
              </div>
            </div>

            {detailTx.source_type !== 'manual' && (
              <div className="flex items-start gap-2 rounded-2xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0878F9]" />
                <span>
                  Giao dịch này được tạo tự động từ chứng từ gốc (Đơn hàng hoặc Phiếu nhập). Không
                  thể chỉnh sửa trực tiếp tại Thu chi — nếu cần thay đổi, vui lòng điều chỉnh từ
                  chứng từ gốc.
                </span>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Opening Balance Modal */}
      <Modal
        open={openingModalOpen}
        onClose={savingOpening ? () => undefined : () => setOpeningModalOpen(false)}
        title="Thiết lập số dư đầu kỳ"
        subtitle="Số dư quỹ = Đầu kỳ + Thu - Chi tính từ ngày bắt đầu"
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={savingOpening}
              onClick={() => setOpeningModalOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="pl-opening-balance-form"
              disabled={savingOpening}
              className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md disabled:opacity-60"
            >
              {savingOpening && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu số dư đầu kỳ
            </button>
          </div>
        }
      >
        <form id="pl-opening-balance-form" onSubmit={handleSaveOpeningBalance} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Ngày bắt đầu tính số dư *
            </label>
            <input
              type="date"
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Số dư đầu kỳ Tiền mặt (VNĐ)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={openingCashText}
              onChange={(e) => {
                const n = parseMoneyInput(e.target.value);
                setOpeningCashText(n > 0 ? n.toLocaleString('vi-VN') : '');
              }}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Số dư đầu kỳ Chuyển khoản (VNĐ)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={openingTransferText}
              onChange={(e) => {
                const n = parseMoneyInput(e.target.value);
                setOpeningTransferText(n > 0 ? n.toLocaleString('vi-VN') : '');
              }}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* Cancel Confirmation Dialog (No mandatory reason input) */}
      <ConfirmDialog
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancelTx}
        title="Hủy giao dịch thu chi"
        description={
          cancelTarget
            ? `Bạn có chắc chắn muốn hủy giao dịch ${cancelTarget.transaction_code} (${formatVND(cancelTarget.amount)})? Giao dịch sẽ được đánh dấu Đã hủy và không còn tính vào dòng tiền.`
            : ''
        }
        confirmLabel="Xác nhận hủy"
        variant="danger"
        loading={canceling}
      />
    </div>
  );
}
