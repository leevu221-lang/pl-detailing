import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  BarChart3,
  Calendar,
  CalendarCheck2,
  Landmark,
  Layers,
  Percent,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Skeleton, TableRowsSkeleton } from '@/components/ui/Skeleton';
import { DailyClosingSection } from '@/components/revenue/DailyClosingSection';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { fetchRevenueReport } from '@/services/reportsService';
import type { RevenueFilterPreset, RevenueReport } from '@/types/reports';
import { getVnNowParts, resolveRevenueDateRange } from '@/utils/date';
import { formatCompactVND, formatPaymentMethod, formatVND } from '@/utils/format';
import { cn } from '@/utils/cn';

const PRIMARY_PRESETS: Array<{ id: RevenueFilterPreset; label: string }> = [
  { id: 'today', label: 'Hôm nay' },
  { id: 'this_month', label: 'Tháng này' },
  { id: 'this_year', label: 'Năm nay' },
  { id: 'custom_range', label: 'Tùy chỉnh' },
];

const EXTRA_PRESETS: Array<{ id: RevenueFilterPreset; label: string }> = [
  { id: 'yesterday', label: 'Hôm qua' },
  { id: 'last_7_days', label: '7 ngày gần nhất' },
  { id: 'last_month', label: 'Tháng trước' },
  { id: 'pick_date', label: 'Chọn ngày' },
  { id: 'pick_month', label: 'Chọn tháng' },
  { id: 'pick_year', label: 'Chọn năm' },
];

export function RevenuePage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const vnNow = useMemo(() => getVnNowParts(), []);

  const [activeTab, setActiveTab] = useState<'analytics' | 'closing'>('analytics');
  const [preset, setPreset] = useState<RevenueFilterPreset>('today');
  const [selectedDate, setSelectedDate] = useState(vnNow.isoDate);
  const [selectedMonth, setSelectedMonth] = useState(vnNow.isoMonth);
  const [selectedYear, setSelectedYear] = useState(vnNow.year);
  const [customStart, setCustomStart] = useState(vnNow.isoDate);
  const [customEnd, setCustomEnd] = useState(vnNow.isoDate);

  const [report, setReport] = useState<RevenueReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const resolvedRange = useMemo(
    () =>
      resolveRevenueDateRange(preset, {
        selectedDate,
        selectedMonth,
        selectedYear,
        customStart,
        customEnd,
      }),
    [preset, selectedDate, selectedMonth, selectedYear, customStart, customEnd]
  );

  const loadReport = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchRevenueReport(
          resolvedRange.startIso,
          resolvedRange.endIso,
          resolvedRange.granularity,
          isAdmin,
          forceRefresh
        );
        setReport(data);
      } catch (err) {
        const msg = formatBackendError(err, 'Không thể tải báo cáo doanh thu.');
        setError(msg);
        toast.error('Lỗi tải doanh thu', msg);
      } finally {
        setLoading(false);
      }
    },
    [resolvedRange.startIso, resolvedRange.endIso, resolvedRange.granularity, isAdmin, toast]
  );

  useEffect(() => {
    if (activeTab === 'analytics') {
      void loadReport(false);
    }
  }, [activeTab, loadReport]);

  const yearOptions = useMemo(() => {
    const list: number[] = [];
    for (let y = vnNow.year; y >= vnNow.year - 5; y -= 1) {
      list.push(y);
    }
    return list;
  }, [vnNow.year]);

  // Real delta calculation vs previous equivalent period (never fake!)
  const deltaPercent = useMemo(() => {
    if (!report) return null;
    const prev = report.summary.prev_total_revenue;
    const curr = report.summary.total_revenue;
    if (prev <= 0) return null;
    return Math.round(((curr - prev) / prev) * 1000) / 10;
  }, [report]);

  const chartTitle =
    resolvedRange.granularity === 'hour'
      ? 'Doanh thu theo giờ'
      : resolvedRange.granularity === 'day'
        ? 'Doanh thu theo ngày'
        : 'Doanh thu theo 12 tháng';

  const summary = report?.summary;

  return (
    <div className="flex w-full max-w-full flex-col">
      {/* MOBILE DARK NAVY HEADER (Screen 3 of Reference Mockup) */}
      <div className="bg-navy-gradient px-4 pb-4 header-safe-top text-white lg:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-[#159BFF]" />
            <div>
              <h1 className="text-lg font-extrabold leading-tight">Doanh thu</h1>
              <p className="text-[11px] text-blue-200/80">
                {isAdmin ? 'Toàn bộ cửa hàng' : 'Doanh thu đơn bạn tạo'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadReport(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-blue-100"
            aria-label="Làm mới báo cáo"
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1440px] space-y-4 px-3.5 py-4 lg:px-6 lg:py-5">
        {/* Admin Sub-tabs: Báo cáo vs Chốt doanh thu */}
        {isAdmin && (
          <div className="inline-flex rounded-2xl border border-slate-200/80 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition',
                activeTab === 'analytics'
                  ? 'bg-electric-gradient text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#17243A]'
              )}
            >
              <BarChart3 className="h-4 w-4" />
              Báo cáo doanh thu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('closing')}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition',
                activeTab === 'closing'
                  ? 'bg-electric-gradient text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#17243A]'
              )}
            >
              <CalendarCheck2 className="h-4 w-4" />
              Chốt doanh thu ngày
            </button>
          </div>
        )}

        {activeTab === 'closing' && isAdmin ? (
          <DailyClosingSection />
        ) : (
          <div className="space-y-4">
            {/* FILTER BAR */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-2xs sm:p-4 space-y-3">
              {/* Primary 4 Pills matching Screen 3 */}
              <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
                {PRIMARY_PRESETS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreset(item.id)}
                    className={cn(
                      'rounded-xl px-2.5 py-2 text-xs font-bold transition sm:px-4 sm:text-sm',
                      preset === item.id
                        ? 'bg-electric-gradient text-white shadow-md shadow-[#0878F9]/25'
                        : 'bg-[#F4F7FC] text-[#17243A] hover:bg-blue-50 hover:text-[#0878F9]'
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Extra Filter Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {EXTRA_PRESETS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreset(item.id)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                      preset === item.id
                        ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Dynamic Picker Inputs */}
              {preset === 'pick_date' && (
                <div className="flex items-center gap-2 pt-1">
                  <label className="text-xs font-bold text-slate-600">Chọn ngày:</label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value || vnNow.isoDate)}
                    className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-1.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                  />
                </div>
              )}

              {preset === 'pick_month' && (
                <div className="flex items-center gap-2 pt-1">
                  <label className="text-xs font-bold text-slate-600">Chọn tháng:</label>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value || vnNow.isoMonth)}
                    className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-1.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                  />
                </div>
              )}

              {preset === 'pick_year' && (
                <div className="flex items-center gap-2 pt-1">
                  <label className="text-xs font-bold text-slate-600">Chọn năm:</label>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-1.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        Năm {y}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {preset === 'custom_range' && (
                <div className="grid grid-cols-1 gap-2 pt-1 sm:flex sm:items-center">
                  <div className="flex items-center gap-2">
                    <label className="w-16 text-xs font-bold text-slate-600 sm:w-auto">Từ ngày:</label>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value || vnNow.isoDate)}
                      className="flex-1 rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-1.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="w-16 text-xs font-bold text-slate-600 sm:w-auto">Đến ngày:</label>
                    <input
                      type="date"
                      min={customStart}
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value || customStart)}
                      className="flex-1 rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-1.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                    />
                  </div>
                </div>
              )}

              {/* Active Range Label Row */}
              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[#17243A]">
                  <Calendar className="h-4 w-4 text-[#0878F9]" />
                  <span>{resolvedRange.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadReport(true)}
                  className="hidden lg:inline-flex items-center gap-1.5 font-semibold text-[#0878F9] hover:underline"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
                  Cập nhật số liệu
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                {error}
              </div>
            )}

            {/* HERO REVENUE CARD (Exact Navy Card from Mockup Screen 3) */}
            <div className="rounded-3xl bg-navy-gradient p-5 text-white shadow-xl shadow-[#0B1425]/20 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-[#159BFF] ring-1 ring-white/15">
                    <Wallet className="h-7 w-7" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-blue-200/85">
                      Tổng doanh thu thực thu
                    </p>
                    {loading && !summary ? (
                      <Skeleton className="mt-2 h-9 w-48 bg-white/15" />
                    ) : (
                      <p className="mt-0.5 text-3xl font-black tracking-tight tabular-nums sm:text-4xl">
                        {formatVND(summary?.total_revenue ?? 0)}
                      </p>
                    )}
                  </div>
                </div>

                {deltaPercent !== null && (
                  <div
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-extrabold',
                      deltaPercent >= 0
                        ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
                        : 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/30'
                    )}
                  >
                    {deltaPercent >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5" />
                    )}
                    {deltaPercent >= 0 ? `+${deltaPercent}%` : `${deltaPercent}%`} so với kỳ trước
                  </div>
                )}
              </div>
            </div>

            {/* ALL REQUIRED KPI METRICS GRID (Part 5) */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
              <KpiCard
                icon={<ShoppingBag className="h-4.5 w-4.5 text-[#0878F9]" />}
                label="Tổng số đơn"
                value={loading && !summary ? null : String(summary?.total_orders ?? 0)}
              />
              <KpiCard
                icon={<BarChart3 className="h-4.5 w-4.5 text-[#0878F9]" />}
                label="Giá trị TB / đơn"
                value={loading && !summary ? null : formatVND(summary?.avg_order_value ?? 0)}
              />
              <KpiCard
                icon={<Sparkles className="h-4.5 w-4.5 text-[#0878F9]" />}
                label="Doanh thu dịch vụ"
                value={loading && !summary ? null : formatVND(summary?.service_revenue ?? 0)}
              />
              <KpiCard
                icon={<Layers className="h-4.5 w-4.5 text-indigo-600" />}
                label="Doanh thu combo"
                value={loading && !summary ? null : formatVND(summary?.combo_revenue ?? 0)}
              />
              <KpiCard
                icon={<Banknote className="h-4.5 w-4.5 text-emerald-600" />}
                label="Tổng tiền mặt"
                value={loading && !summary ? null : formatVND(summary?.cash_revenue ?? 0)}
              />
              <KpiCard
                icon={<Landmark className="h-4.5 w-4.5 text-[#0878F9]" />}
                label="Tổng chuyển khoản"
                value={loading && !summary ? null : formatVND(summary?.transfer_revenue ?? 0)}
              />
              <KpiCard
                icon={<Percent className="h-4.5 w-4.5 text-rose-500" />}
                label="Tổng giảm giá"
                value={loading && !summary ? null : formatVND(summary?.total_discount ?? 0)}
                className="col-span-2 sm:col-span-1"
              />
            </div>

            {/* RECHARTS BAR CHART */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-[#17243A]">{chartTitle}</h2>
                  <p className="text-xs text-slate-500">
                    Chỉ tính các đơn đã thanh toán thành công và chưa hủy
                  </p>
                </div>
              </div>

              {loading && !report ? (
                <Skeleton className="h-64 w-full rounded-2xl" />
              ) : (
                <div className="h-64 w-full sm:h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={report?.chart_data ?? []}
                      margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="plBlueBar" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#159BFF" />
                          <stop offset="100%" stopColor="#0878F9" />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#64748B', fontSize: 11, fontWeight: 600 }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={formatCompactVND}
                        tick={{ fill: '#64748B', fontSize: 11, fontWeight: 600 }}
                      />
                      <Tooltip
                        cursor={{ fill: '#EFF6FF' }}
                        contentStyle={{
                          borderRadius: '16px',
                          border: '1px solid #E2E8F0',
                          boxShadow: '0 10px 30px rgba(11,20,37,0.12)',
                          fontSize: '12px',
                        }}
                        formatter={(value: number, name: string) => [
                          name === 'revenue' ? formatVND(value) : value,
                          name === 'revenue' ? 'Doanh thu' : 'Số đơn',
                        ]}
                      />
                      <Bar
                        dataKey="revenue"
                        fill="url(#plBlueBar)"
                        radius={[8, 8, 2, 2]}
                        maxBarSize={36}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* TABLES: TOP SERVICES, TOP COMBOS, PAYMENT BREAKDOWN */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Top Services */}
              <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-5">
                <h3 className="text-sm font-extrabold text-[#17243A] sm:text-base">
                  Top dịch vụ bán chạy
                </h3>
                {loading && !report ? (
                  <div className="mt-3">
                    <TableRowsSkeleton rows={4} />
                  </div>
                ) : (report?.top_services.length ?? 0) === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Chưa có dịch vụ bán ra trong khoảng thời gian này.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {report?.top_services.map((item, idx) => (
                      <div key={item.item_name} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold',
                              idx === 0
                                ? 'bg-electric-gradient text-white'
                                : 'bg-[#F4F7FC] text-[#17243A]'
                            )}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#17243A]">
                              {item.item_name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              SL: {item.quantity_sold} • {item.order_count} đơn
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold text-[#0878F9] tabular-nums">
                          {formatVND(item.revenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Combos */}
              <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-5">
                <h3 className="text-sm font-extrabold text-[#17243A] sm:text-base">
                  Top combo bán chạy
                </h3>
                {loading && !report ? (
                  <div className="mt-3">
                    <TableRowsSkeleton rows={4} />
                  </div>
                ) : (report?.top_combos.length ?? 0) === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Chưa có combo bán ra trong khoảng thời gian này.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {report?.top_combos.map((item, idx) => (
                      <div key={item.item_name} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold',
                              idx === 0
                                ? 'bg-navy-gradient text-[#159BFF]'
                                : 'bg-[#F4F7FC] text-[#17243A]'
                            )}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#17243A]">
                              {item.item_name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              SL: {item.quantity_sold} • {item.order_count} đơn
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold text-[#0878F9] tabular-nums">
                          {formatVND(item.revenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment Method Breakdown */}
              <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-5">
                <h3 className="text-sm font-extrabold text-[#17243A] sm:text-base">
                  Doanh thu theo phương thức
                </h3>
                <div className="mt-4 space-y-4">
                  {(report?.payment_breakdown ?? []).map((pm) => {
                    const totalRev = summary?.total_revenue || 0;
                    const ratio = totalRev > 0 ? Math.round((pm.revenue / totalRev) * 100) : 0;
                    return (
                      <div key={pm.payment_method} className="space-y-1.5">
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2 font-bold text-[#17243A]">
                            {pm.payment_method === 'cash' ? (
                              <Banknote className="h-4.5 w-4.5 text-emerald-600" />
                            ) : (
                              <Landmark className="h-4.5 w-4.5 text-[#0878F9]" />
                            )}
                            <span>{formatPaymentMethod(pm.payment_method)}</span>
                          </div>
                          <span className="font-extrabold text-[#17243A] tabular-nums">
                            {formatVND(pm.revenue)}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F4F7FC]">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all duration-500',
                              pm.payment_method === 'cash'
                                ? 'bg-emerald-500'
                                : 'bg-electric-gradient'
                            )}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] font-medium text-slate-500">
                          <span>{pm.order_count} đơn hàng</span>
                          <span>{ratio}% tổng doanh thu</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs',
        className
      )}
    >
      <div className="flex items-center gap-1.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F4F7FC]">
          {icon}
        </span>
        <span className="truncate text-[11px] font-semibold text-slate-500">{label}</span>
      </div>
      {value === null ? (
        <Skeleton className="mt-2 h-6 w-24" />
      ) : (
        <p className="mt-2 truncate text-base font-extrabold text-[#17243A] tabular-nums sm:text-lg">
          {value}
        </p>
      )}
    </div>
  );
}
