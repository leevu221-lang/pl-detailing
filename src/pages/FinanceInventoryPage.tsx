import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  PackageMinus,
  PackagePlus,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { CashflowTab } from '@/components/finance/CashflowTab';
import { InventoryOverviewTab } from '@/components/finance/InventoryOverviewTab';
import { StockIssueTab } from '@/components/finance/StockIssueTab';
import { StockReceiptTab } from '@/components/finance/StockReceiptTab';
import {
  StockVoucherPrintModal,
  type PrintableStockVoucher,
} from '@/components/finance/StockVoucherPrintModal';
import { useCatalog } from '@/hooks/useCatalog';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { fetchOpeningBalance } from '@/services/financeService';
import {
  fetchProducts,
  fetchStockIssues,
  fetchStockReceipts,
} from '@/services/inventoryService';
import type {
  PlFinanceOpeningBalance,
  PlProduct,
  PlStockIssue,
  PlStockReceipt,
} from '@/types/finance';
import { cn } from '@/utils/cn';
import { getProductStockStatus } from '@/utils/finance';

type FinanceTabKey = 'cashflow' | 'receipts' | 'issues' | 'inventory';

export function FinanceInventoryPage() {
  const { storeSettings } = useCatalog();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<FinanceTabKey>('cashflow');
  const [products, setProducts] = useState<PlProduct[]>([]);
  const [receipts, setReceipts] = useState<PlStockReceipt[]>([]);
  const [issues, setIssues] = useState<PlStockIssue[]>([]);
  const [openingBalance, setOpeningBalance] = useState<PlFinanceOpeningBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Print modal state shared across Receipts & Issues
  const [printVoucher, setPrintVoucher] = useState<PrintableStockVoucher | null>(null);

  const loadAll = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [prodData, rcptData, issData, openingData] = await Promise.all([
          fetchProducts(forceRefresh),
          fetchStockReceipts(forceRefresh),
          fetchStockIssues(forceRefresh),
          fetchOpeningBalance(forceRefresh),
        ]);
        setProducts(prodData);
        setReceipts(rcptData);
        setIssues(issData);
        setOpeningBalance(openingData);
        if (forceRefresh) {
          setRefreshTrigger((n) => n + 1);
        }
      } catch (err) {
        toast.error('Không thể tải dữ liệu Kho & Tài chính', formatBackendError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const badges = useMemo(() => {
    let alertStockCount = 0;
    for (const p of products) {
      if (!p.is_active) continue;
      const st = getProductStockStatus(p.current_stock, p.min_stock);
      if (st === 'out_of_stock' || st === 'low_stock') alertStockCount += 1;
    }
    let unpaidReceiptsCount = 0;
    for (const r of receipts) {
      if (r.status === 'completed' && r.payment_status === 'unpaid') {
        unpaidReceiptsCount += 1;
      }
    }
    return { alertStockCount, unpaidReceiptsCount };
  }, [products, receipts]);

  const tabs: Array<{
    key: FinanceTabKey;
    label: string;
    icon: typeof Wallet;
    badge?: number;
    badgeTone?: 'amber' | 'rose';
  }> = [
    { key: 'cashflow', label: 'Thu chi', icon: Wallet },
    {
      key: 'receipts',
      label: 'Nhập hàng',
      icon: PackagePlus,
      badge: badges.unpaidReceiptsCount,
      badgeTone: 'amber',
    },
    { key: 'issues', label: 'Xuất hàng', icon: PackageMinus },
    {
      key: 'inventory',
      label: 'Tồn kho',
      icon: Boxes,
      badge: badges.alertStockCount,
      badgeTone: 'rose',
    },
  ];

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
              <h1 className="text-base font-extrabold leading-tight">Kho & Tài chính</h1>
              <p className="text-[11px] text-blue-200/80">
                Thu chi · Nhập hàng · Xuất hàng · Tồn kho
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadAll(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
            aria-label="Làm mới dữ liệu"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-3.5 sm:p-5 lg:p-6">
        {/* Sub-Module Navigation Tabs (Mobile-first 4-tab bar + Desktop Refresh) */}
        <div className="flex items-center justify-between gap-3">
          <div className="grid w-full grid-cols-4 gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-2xs sm:flex sm:w-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'relative flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold transition sm:flex-row sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm',
                    isActive
                      ? 'bg-electric-gradient text-white shadow-md shadow-[#0878F9]/25'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#17243A]'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={cn(
                        'flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black tabular-nums sm:static',
                        'absolute top-1 right-1',
                        isActive
                          ? 'bg-white text-[#0878F9]'
                          : tab.badgeTone === 'amber'
                            ? 'bg-amber-500 text-white'
                            : 'bg-rose-500 text-white'
                      )}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadAll(true)}
            className="hidden h-11 shrink-0 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-600 shadow-2xs transition hover:border-[#0878F9] hover:text-[#0878F9] lg:inline-flex"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Làm mới
          </button>
        </div>

        {/* Active Tab Content */}
        {activeTab === 'cashflow' && (
          <CashflowTab
            products={products}
            receipts={receipts}
            issues={issues}
            openingBalance={openingBalance}
            refreshTrigger={refreshTrigger}
            onDataChanged={() => loadAll(true)}
          />
        )}

        {activeTab === 'receipts' && (
          <StockReceiptTab
            products={products}
            receipts={receipts}
            loading={loading}
            onDataChanged={() => loadAll(true)}
            onPrintVoucher={setPrintVoucher}
          />
        )}

        {activeTab === 'issues' && (
          <StockIssueTab
            products={products}
            issues={issues}
            loading={loading}
            onDataChanged={() => loadAll(true)}
            onPrintVoucher={setPrintVoucher}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryOverviewTab
            products={products}
            loading={loading}
            onDataChanged={() => loadAll(true)}
          />
        )}
      </div>

      {/* Shared Printable Voucher Modal for Receipts & Issues */}
      <StockVoucherPrintModal
        open={!!printVoucher}
        onClose={() => setPrintVoucher(null)}
        voucher={printVoucher}
        storeSettings={storeSettings}
      />
    </div>
  );
}
