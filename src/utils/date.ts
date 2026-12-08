import type { ReportGranularity, RevenueFilterPreset } from '@/types/reports';

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const VN_OFFSET = '+07:00';

/**
 * Get current date components in Asia/Ho_Chi_Minh timezone
 */
export function getVnNowParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
  isoDate: string;
  isoMonth: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';

  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const hour = Number(get('hour'));
  const minute = Number(get('minute'));

  const weekday = new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    weekday: 'long',
  }).format(date);

  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const isoMonth = `${year}-${String(month).padStart(2, '0')}`;

  return { year, month, day, hour, minute, weekday, isoDate, isoMonth };
}

/**
 * Convert YYYY-MM-DD (VN local date) to ISO start timestamp (+07:00)
 */
export function vnDateStartIso(isoDate: string): string {
  return `${isoDate}T00:00:00${VN_OFFSET}`;
}

/**
 * Add days to YYYY-MM-DD safely in UTC calendar arithmetic
 */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatVnDateTime(isoTs: string | null | undefined): string {
  if (!isoTs) return '—';
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return `${datePart} - ${timePart}`;
}

export function formatVnDate(isoDateOrTs: string | null | undefined): string {
  if (!isoDateOrTs) return '—';
  const target = /^\d{4}-\d{2}-\d{2}$/.test(isoDateOrTs)
    ? `${isoDateOrTs}T12:00:00${VN_OFFSET}`
    : isoDateOrTs;
  const d = new Date(target);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatVnFullDayHeading(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00${VN_OFFSET}`);
  if (Number.isNaN(d.getTime())) return isoDate;
  const weekday = new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    weekday: 'long',
  }).format(d);
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized}, ${formatVnDate(isoDate)}`;
}

export interface ResolvedDateRange {
  startIso: string;
  endIso: string;
  granularity: ReportGranularity;
  label: string;
}

export function resolveRevenueDateRange(
  preset: RevenueFilterPreset,
  options: {
    selectedDate: string;
    selectedMonth: string; // YYYY-MM
    selectedYear: number;
    customStart: string;
    customEnd: string;
  }
): ResolvedDateRange {
  const now = getVnNowParts();

  switch (preset) {
    case 'today': {
      const startIso = vnDateStartIso(now.isoDate);
      const endIso = vnDateStartIso(addDaysToIsoDate(now.isoDate, 1));
      return {
        startIso,
        endIso,
        granularity: 'hour',
        label: formatVnFullDayHeading(now.isoDate),
      };
    }

    case 'yesterday': {
      const yest = addDaysToIsoDate(now.isoDate, -1);
      return {
        startIso: vnDateStartIso(yest),
        endIso: vnDateStartIso(now.isoDate),
        granularity: 'hour',
        label: `Hôm qua — ${formatVnFullDayHeading(yest)}`,
      };
    }

    case 'last_7_days': {
      const start = addDaysToIsoDate(now.isoDate, -6);
      const end = addDaysToIsoDate(now.isoDate, 1);
      return {
        startIso: vnDateStartIso(start),
        endIso: vnDateStartIso(end),
        granularity: 'day',
        label: `7 ngày gần nhất (${formatVnDate(start)} – ${formatVnDate(now.isoDate)})`,
      };
    }

    case 'this_month': {
      const firstDay = `${now.year}-${String(now.month).padStart(2, '0')}-01`;
      const nextMonthYear = now.month === 12 ? now.year + 1 : now.year;
      const nextMonth = now.month === 12 ? 1 : now.month + 1;
      const endDay = `${nextMonthYear}-${String(nextMonth).padStart(2, '0')}-01`;
      return {
        startIso: vnDateStartIso(firstDay),
        endIso: vnDateStartIso(endDay),
        granularity: 'day',
        label: `Tháng ${String(now.month).padStart(2, '0')}/${now.year}`,
      };
    }

    case 'last_month': {
      const prevYear = now.month === 1 ? now.year - 1 : now.year;
      const prevMonth = now.month === 1 ? 12 : now.month - 1;
      const firstDay = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
      const endDay = `${now.year}-${String(now.month).padStart(2, '0')}-01`;
      return {
        startIso: vnDateStartIso(firstDay),
        endIso: vnDateStartIso(endDay),
        granularity: 'day',
        label: `Tháng trước (${String(prevMonth).padStart(2, '0')}/${prevYear})`,
      };
    }

    case 'this_year': {
      return {
        startIso: vnDateStartIso(`${now.year}-01-01`),
        endIso: vnDateStartIso(`${now.year + 1}-01-01`),
        granularity: 'month',
        label: `Năm ${now.year}`,
      };
    }

    case 'pick_date': {
      const target = options.selectedDate || now.isoDate;
      return {
        startIso: vnDateStartIso(target),
        endIso: vnDateStartIso(addDaysToIsoDate(target, 1)),
        granularity: 'hour',
        label: formatVnFullDayHeading(target),
      };
    }

    case 'pick_month': {
      const [yStr, mStr] = (options.selectedMonth || now.isoMonth).split('-');
      const y = Number(yStr) || now.year;
      const m = Number(mStr) || now.month;
      const firstDay = `${y}-${String(m).padStart(2, '0')}-01`;
      const nextY = m === 12 ? y + 1 : y;
      const nextM = m === 12 ? 1 : m + 1;
      const endDay = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
      return {
        startIso: vnDateStartIso(firstDay),
        endIso: vnDateStartIso(endDay),
        granularity: 'day',
        label: `Tháng ${String(m).padStart(2, '0')}/${y}`,
      };
    }

    case 'pick_year': {
      const y = options.selectedYear || now.year;
      return {
        startIso: vnDateStartIso(`${y}-01-01`),
        endIso: vnDateStartIso(`${y + 1}-01-01`),
        granularity: 'month',
        label: `Năm ${y}`,
      };
    }

    case 'custom_range': {
      const start = options.customStart || now.isoDate;
      const end = options.customEnd && options.customEnd >= start ? options.customEnd : start;
      const isSingleDay = start === end;
      return {
        startIso: vnDateStartIso(start),
        endIso: vnDateStartIso(addDaysToIsoDate(end, 1)),
        granularity: isSingleDay ? 'hour' : 'day',
        label: isSingleDay
          ? formatVnFullDayHeading(start)
          : `${formatVnDate(start)} – ${formatVnDate(end)}`,
      };
    }
  }
}
