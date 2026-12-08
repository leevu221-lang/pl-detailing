import { useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { autoClosePastDaysIfNeeded } from '@/services/reportsService';
import { addDaysToIsoDate, formatVnDate, getVnNowParts, vnDateStartIso } from '@/utils/date';

/**
 * Automatically runs end-of-day revenue closing after 23:59:59 Asia/Ho_Chi_Minh:
 * 1. Immediately catches up any unclosed past days when the app opens on a new day (costs 1 read when already up-to-date).
 * 2. Schedules a midnight rollover trigger at 00:00:02 VN time if the app stays open across 23:59.
 */
export function useAutoDailyClosing() {
  const { profile, isAdmin } = useAuth();
  const toast = useToast();
  const lastCheckedVnDateRef = useRef<string | null>(null);

  useEffect(() => {
    if (!profile || !isAdmin) return;

    let cancelled = false;
    let timerId: number | null = null;

    const runCheckAndScheduleNext = async () => {
      const todayIso = getVnNowParts().isoDate;

      if (lastCheckedVnDateRef.current !== todayIso) {
        lastCheckedVnDateRef.current = todayIso;
        try {
          const closedDates = await autoClosePastDaysIfNeeded();
          if (!cancelled && closedDates.length > 0) {
            const latest = closedDates[closedDates.length - 1];
            toast.info(
              'Đã tự động chốt doanh thu cuối ngày',
              closedDates.length === 1
                ? `Hệ thống đã tự động chốt sổ ngày ${formatVnDate(latest)} (đến 23:59).`
                : `Hệ thống đã tự động chốt sổ ${closedDates.length} ngày đến ${formatVnDate(latest)}.`
            );
          }
        } catch {
          // Non-fatal — retries on next visit or midnight boundary
        }
      }

      if (cancelled) return;

      // Schedule exact next Vietnam midnight (+2s buffer right after 23:59:59)
      const tomorrowStartMs = new Date(vnDateStartIso(addDaysToIsoDate(todayIso, 1))).getTime();
      const delayMs = Math.max(5000, tomorrowStartMs - Date.now() + 2000);
      // Cap setTimeout at 24h max safe interval
      timerId = window.setTimeout(() => {
        void runCheckAndScheduleNext();
      }, Math.min(delayMs, 24 * 60 * 60 * 1000));
    };

    void runCheckAndScheduleNext();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [profile, isAdmin, toast]);
}
