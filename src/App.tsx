import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AlertCircle, Loader2, RotateCcw } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { CatalogProvider } from '@/hooks/useCatalog';
import { ToastProvider } from '@/hooks/useToast';
import { isFirebaseConfigured } from '@/lib/firebase';
import { PosPage } from '@/pages/PosPage';
import { SetupRequiredPage } from '@/pages/SetupRequiredPage';

// Lazy-load secondary pages (keeps initial POS bundle ultra-fast by deferring Recharts + Settings)
const RevenuePage = lazy(() =>
  import('@/pages/RevenuePage').then((m) => ({ default: m.RevenuePage }))
);
const OrdersPage = lazy(() =>
  import('@/pages/OrdersPage').then((m) => ({ default: m.OrdersPage }))
);
const FinanceInventoryPage = lazy(() =>
  import('@/pages/FinanceInventoryPage').then((m) => ({ default: m.FinanceInventoryPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-[50dvh] items-center justify-center p-8 text-slate-400">
      <Loader2 className="h-6 w-6 animate-spin text-[#0878F9]" />
    </div>
  );
}

/**
 * Lock pinch-zoom and double-tap zoom inside the app viewport on iOS Safari & Android Chrome
 * (without affecting OS-level accessibility features outside the app).
 */
function useMobileZoomLock() {
  useEffect(() => {
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    let lastTouchEnd = 0;
    const preventDoubleTapZoom = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }
      const now = Date.now();
      if (now - lastTouchEnd <= 300) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    };

    const preventMultiTouch = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };

    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('touchstart', preventMultiTouch, { passive: false });
    document.addEventListener('touchend', preventDoubleTapZoom, { passive: false });

    return () => {
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('touchstart', preventMultiTouch);
      document.removeEventListener('touchend', preventDoubleTapZoom);
    };
  }, []);
}

function MainAppRoutes() {
  const { profile, loading, authError, retryConnect } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-navy-gradient text-white">
        <BrandLogo size="md" showSubtitle />
        <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-blue-200">
          <Loader2 className="h-4 w-4 animate-spin text-[#159BFF]" />
          <span>Đang kết nối dữ liệu PL DETAILING...</span>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-navy-gradient p-4">
        <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-lg font-extrabold text-[#17243A]">
            Không thể kết nối Firebase
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {authError || 'Kết nối tới Cloud Firestore tạm gián đoạn. Vui lòng thử lại.'}
          </p>
          <button
            type="button"
            onClick={() => void retryConnect()}
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md"
          >
            <RotateCcw className="h-4 w-4" />
            Thử kết nối lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <CatalogProvider>
      <AppLayout>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/pos" element={<PosPage />} />
            <Route path="/revenue" element={<RevenuePage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/finance" element={<FinanceInventoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/pos" replace />} />
          </Routes>
        </Suspense>
      </AppLayout>
    </CatalogProvider>
  );
}

export default function App() {
  useMobileZoomLock();

  if (!isFirebaseConfigured) {
    return (
      <ErrorBoundary>
        <SetupRequiredPage />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <MainAppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
