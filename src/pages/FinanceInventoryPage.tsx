import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Wallet } from 'lucide-react';
import { CashflowTab } from '@/components/finance/CashflowTab';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { fetchOpeningBalance } from '@/services/financeService';
import type { PlFinanceOpeningBalance } from '@/types/finance';
import { cn } from '@/utils/cn';

export function FinanceInventoryPage() {
  const toast = useToast();

  const [openingBalance, setOpeningBalance] = useState<PlFinanceOpeningBalance | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const loadOpening = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      try {
        const openingData = await fetchOpeningBalance(forceRefresh);
        setOpeningBalance(openingData);
        if (forceRefresh) {
          setRefreshTrigger((n) => n + 1);
        }
      } catch (err) {
        toast.error('Không thể tải dữ liệu Thu chi', formatBackendError(err));
      } finally {
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void loadOpening(false);
  }, [loadOpening]);

  return (
    <div className="flex min-h-full flex-col">
      {/* Mobile Dark Navy Header */}
      <div className="bg-navy-gradient header-safe-top px-4 pb-3.5 text-white lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-electric-gradient text-white shadow-sm">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold leading-tight">Thu chi</h1>
              <p className="text-[11px] text-blue-200/80">
                Theo dõi thu, chi mua hàng & dòng tiền cửa hàng
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadOpening(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
            aria-label="Làm mới dữ liệu"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-3.5 sm:p-5 lg:p-6">
        <CashflowTab
          openingBalance={openingBalance}
          refreshTrigger={refreshTrigger}
          refreshing={refreshing}
          onRefresh={() => loadOpening(true)}
          onDataChanged={() => loadOpening(true)}
        />
      </div>
    </div>
  );
}
