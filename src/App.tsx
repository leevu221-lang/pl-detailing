import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { CatalogProvider } from '@/hooks/useCatalog';
import { ToastProvider } from '@/hooks/useToast';
import { isFirebaseConfigured } from '@/lib/firebase';
import { LoginPage } from '@/pages/LoginPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { PosPage } from '@/pages/PosPage';
import { RevenuePage } from '@/pages/RevenuePage';
import { SettingsPage } from '@/pages/SettingsPage';
import { SetupRequiredPage } from '@/pages/SetupRequiredPage';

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

function AuthenticatedRoutes() {
  const { profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-navy-gradient text-white">
        <BrandLogo size="md" showSubtitle />
        <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-blue-200">
          <Loader2 className="h-4 w-4 animate-spin text-[#159BFF]" />
          <span>Đang tải phiên làm việc...</span>
        </div>
      </div>
    );
  }

  if (!profile) {
    return <LoginPage />;
  }

  return (
    <CatalogProvider>
      <AppLayout>
        <Routes>
          <Route path="/pos" element={<PosPage />} />
          <Route path="/revenue" element={<RevenuePage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/pos" replace />} />
        </Routes>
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
            <AuthenticatedRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
