import React, { useCallback, useEffect, useState } from 'react';
import {
  Banknote,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import {
  autoClosePastDaysIfNeeded,
  closeDailyRevenue,
  fetchDailyClosingsHistory,
  previewDailyClosing,
  reopenDailyClosing,
} from '@/services/reportsService';
import type { DailyClosing } from '@/types/database';
import type { DailyClosingPreview } from '@/types/reports';
import { formatVnDate, formatVnDateTime, getVnNowParts } from '@/utils/date';
import { formatVND } from '@/utils/format';

export function DailyClosingSection() {
  const toast = useToast();
  const todayIso = getVnNowParts().isoDate;

  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [preview, setPreview] = useState<DailyClosingPreview | null>(null);
  const [history, setHistory] = useState<DailyClosing[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reopenTargetDate, setReopenTargetDate] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  const loadPreview = useCallback(
    async (dateStr: string) => {
      setLoadingPreview(true);
      try {
        const data = await previewDailyClosing(dateStr);
        setPreview(data);
        setNote(data.existing_closing?.note ?? '');
      } catch (err) {
        toast.error('Không thể tải số liệu chốt ngày', formatBackendError(err));
      } finally {
        setLoadingPreview(false);
      }
    },
    [toast]
  );

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const rows = await fetchDailyClosingsHistory(60);
      setHistory(rows);
    } catch (err) {
      toast.error('Không thể tải lịch sử chốt doanh thu', formatBackendError(err));
    } finally {
      setLoadingHistory(false);
    }
  }, [toast]);

  // Run catch-up auto-close when opening this tab so any finished past days (< today 00:00) are sealed immediately
  useEffect(() => {
    let active = true;
    autoClosePastDaysIfNeeded()
      .catch(() => [])
      .finally(() => {
        if (active) {
          void Promise.all([loadPreview(selectedDate), loadHistory()]);
        }
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadPreview(selectedDate);
  }, [selectedDate, loadPreview]);

  const isToday = selectedDate === todayIso;
  const isLocked =
    Boolean(preview?.existing_closing) && preview?.existing_closing?.is_reopened === false;

  const handleCloseDay = async () => {
    setSubmitting(true);
    try {
      await closeDailyRevenue(selectedDate, note);
      toast.success(
        'Chốt doanh thu thành công',
        `Đã khóa sổ doanh thu ngày ${formatVnDate(selectedDate)}.`
      );
      await Promise.all([loadPreview(selectedDate), loadHistory()]);
    } catch (err) {
      toast.error('Không thể chốt doanh thu', formatBackendError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReopenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenTargetDate) return;
    if (reopenReason.trim().length < 3) {
      toast.warning('Thiếu lý do', 'Vui lòng nhập lý do mở lại ca (tối thiểu 3 ký tự).');
      return;
    }

    setReopening(true);
    try {
      await reopenDailyClosing(reopenTargetDate, reopenReason);
      toast.success(
        'Đã mở lại ca chốt sổ',
        `Ca ngày ${formatVnDate(reopenTargetDate)} đã được mở lại và ghi nhận lịch sử.`
      );
      setReopenTargetDate(null);
      setReopenReason('');
      await Promise.all([loadPreview(selectedDate), loadHistory()]);
    } catch (err) {
      toast.error('Không thể mở lại ca', formatBackendError(err));
    } finally {
      setReopening(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Auto-Closing Schedule Info Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-navy-gradient px-5 py-4 text-white shadow-lg shadow-[#0B1425]/15">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-electric-gradient text-white shadow-sm">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold sm:text-base">
                Chế độ tự động chốt doanh thu mỗi ngày
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/30">
                <Sparkles className="h-3 w-3" />
                Đang bật • 00:00 – 23:59
              </span>
            </div>
            <p className="mt-0.5 text-xs text-blue-200/85">
              Hệ thống tự động tổng hợp và khóa sổ doanh thu đến hết <strong>23:59</strong> hằng ngày (giờ Việt Nam).
            </p>
          </div>
        </div>
      </div>

      {/* Daily Closing Overview & Optional Early Close Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF3FF] text-[#0878F9]">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#17243A] sm:text-lg">
                Chi tiết sổ doanh thu ngày {formatVnDate(selectedDate)}
              </h3>
              <p className="text-xs text-slate-500">
                {isToday
                  ? 'Đang ghi nhận đơn trong ngày (00:00 – 23:59) — Tự động chốt sau 23:59'
                  : 'Số liệu thực tế từ tất cả đơn đã thanh toán hợp lệ trong ngày'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              max={todayIso}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || todayIso)}
              className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
            />
            <button
              type="button"
              onClick={() => void Promise.all([loadPreview(selectedDate), loadHistory()])}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
              aria-label="Làm mới số liệu chốt sổ"
            >
              <RefreshCw className={`h-4 w-4 ${loadingPreview ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {loadingPreview || !preview ? (
          <div className="mt-4">
            <TableRowsSkeleton rows={2} />
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* Status Banner */}
            {isLocked && preview.existing_closing ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="text-sm text-emerald-900">
                    <p className="font-bold">
                      Ngày {formatVnDate(selectedDate)} đã được chốt doanh thu
                      {preview.existing_closing.closer_name?.includes('Tự động')
                        ? ' (Tự động 23:59)'
                        : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-700">
                      Thực hiện bởi: <strong>{preview.existing_closing.closer_name}</strong> •{' '}
                      {formatVnDateTime(preview.existing_closing.closed_at)}
                      {preview.existing_closing.reopen_count > 0 &&
                        ` • Đã mở lại ${preview.existing_closing.reopen_count} lần`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReopenTargetDate(selectedDate);
                    setReopenReason('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-700 hover:bg-amber-50"
                >
                  <LockOpen className="h-4 w-4" />
                  Mở lại ca (có ghi log)
                </button>
              </div>
            ) : preview.existing_closing?.is_reopened ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                <p className="font-bold text-sm">
                  Ca ngày {formatVnDate(selectedDate)} đang ở trạng thái MỞ LẠI
                </p>
                <p className="mt-0.5">
                  Lý do mở lại gần nhất: <strong>{preview.existing_closing.reopen_reason}</strong>.
                  Sau khi hoàn tất điều chỉnh, bạn có thể bấm Chốt lại doanh thu bên dưới.
                </p>
              </div>
            ) : isToday ? (
              <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-[#12233D]">
                <Clock className="h-5 w-5 shrink-0 text-[#0878F9]" />
                <p className="leading-relaxed">
                  <strong>Hôm nay ({formatVnDate(todayIso)})</strong> sẽ tự động chốt sổ vào{' '}
                  <strong>23:59</strong>. Không cần thao tác thủ công trừ khi tiệm đóng cửa sớm và muốn khóa sổ ngay.
                </p>
              </div>
            ) : null}

            {/* Summary Figures */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl bg-navy-gradient p-4 text-white">
                <p className="text-xs font-medium text-blue-200/85">Tổng doanh thu</p>
                <p className="mt-1 text-xl font-black tabular-nums sm:text-2xl">
                  {formatVND(preview.total_revenue)}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-[#F4F7FC] p-4">
                <p className="text-xs font-semibold text-slate-500">Tổng số đơn hợp lệ</p>
                <p className="mt-1 text-xl font-black text-[#17243A] tabular-nums sm:text-2xl">
                  {preview.total_orders}
                </p>
                {preview.canceled_orders > 0 && (
                  <p className="mt-0.5 text-[11px] font-medium text-rose-600">
                    ({preview.canceled_orders} đơn đã hủy không tính)
                  </p>
                )}
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-[#F4F7FC] p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                  <Banknote className="h-4 w-4 text-emerald-600" />
                  Tiền mặt
                </div>
                <p className="mt-1 text-lg font-extrabold text-[#17243A] tabular-nums sm:text-xl">
                  {formatVND(preview.cash_amount)}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-[#F4F7FC] p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                  <Landmark className="h-4 w-4 text-[#0878F9]" />
                  Chuyển khoản
                </div>
                <p className="mt-1 text-lg font-extrabold text-[#17243A] tabular-nums sm:text-xl">
                  {formatVND(preview.transfer_amount)}
                </p>
              </div>
            </div>

            {!isLocked && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Ghi chú chốt ca (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Ví dụ: Đã đối soát két tiền mặt và sao kê chuyển khoản..."
                    className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCloseDay}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-electric-gradient px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-[#0878F9]/25 transition hover:opacity-95 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  {isToday
                    ? 'Chốt sớm ngay'
                    : `Chốt lại ngày ${formatVnDate(selectedDate)}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Closing History */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-6">
        <h3 className="text-base font-extrabold text-[#17243A]">Lịch sử chốt doanh thu</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Các ngày tự chốt lúc 23:59 và chốt thủ công đều được lưu trữ vĩnh viễn trên Cloud Firestore
        </p>

        {loadingHistory ? (
          <div className="mt-4">
            <TableRowsSkeleton rows={4} />
          </div>
        ) : history.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
            Chưa có ngày chốt doanh thu nào. Cuối ngày hôm nay (sau 23:59) hệ thống sẽ tự động chốt và lưu tại đây.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {history.map((row) => {
              const isAutoClosed = row.closer_name?.includes('Tự động');
              return (
                <div
                  key={row.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFE] p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[#17243A]">
                        Ngày {formatVnDate(row.closing_date)}
                      </span>
                      {row.is_reopened ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                          Đang mở lại
                        </span>
                      ) : isAutoClosed ? (
                        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-[#0878F9]">
                          Tự động 23:59
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          Đã khóa sổ
                        </span>
                      )}
                      <span className="text-xs font-semibold text-slate-500">
                        {row.total_orders} đơn
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Thực hiện: <strong className="text-[#17243A]">{row.closer_name}</strong> •{' '}
                      {formatVnDateTime(row.closed_at)}
                    </p>
                    {row.note && <p className="text-xs italic text-slate-600">Ghi chú: {row.note}</p>}
                    {row.reopen_reason && (
                      <p className="text-xs text-amber-700">
                        Mở lại ({row.reopen_count} lần): {row.reopen_reason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 sm:text-right">
                    <div className="text-xs space-y-0.5">
                      <p className="text-slate-500">
                        Tiền mặt:{' '}
                        <span className="font-bold text-[#17243A] tabular-nums">
                          {formatVND(row.cash_amount)}
                        </span>
                      </p>
                      <p className="text-slate-500">
                        Chuyển khoản:{' '}
                        <span className="font-bold text-[#17243A] tabular-nums">
                          {formatVND(row.transfer_amount)}
                        </span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-400">Tổng chốt</p>
                      <p className="text-base font-black text-[#0878F9] tabular-nums">
                        {formatVND(row.total_revenue)}
                      </p>
                    </div>
                    {!row.is_reopened && (
                      <button
                        type="button"
                        onClick={() => {
                          setReopenTargetDate(row.closing_date);
                          setReopenReason('');
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-amber-400 hover:text-amber-700"
                      >
                        Mở lại
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reopen Daily Closing Modal */}
      <Modal
        open={Boolean(reopenTargetDate)}
        onClose={() => (reopening ? undefined : setReopenTargetDate(null))}
        title={`Mở lại ca ngày ${reopenTargetDate ? formatVnDate(reopenTargetDate) : ''}`}
        subtitle="Thao tác mở lại ca sẽ được lưu vĩnh viễn vào lịch sử kiểm toán"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleReopenSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
              Lý do mở lại ca <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Nhập rõ lý do cần mở lại ca chốt doanh thu..."
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={reopening}
              onClick={() => setReopenTargetDate(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={reopening}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {reopening && <Loader2 className="h-4 w-4 animate-spin" />}
              Xác nhận mở lại ca
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
