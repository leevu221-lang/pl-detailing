import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  ClipboardList,
  KeyRound,
  LogOut,
  Settings,
  Shield,
  ShoppingCart,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useAuth } from '@/hooks/useAuth';
import { useAutoDailyClosing } from '@/hooks/useAutoDailyClosing';
import { useCatalog } from '@/hooks/useCatalog';
import { useKeyboardOpen } from '@/hooks/useKeyboardOpen';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useToast } from '@/hooks/useToast';
import { formatVnFullDayHeading, getVnNowParts } from '@/utils/date';
import { formatRoleLabel } from '@/utils/format';
import { cn } from '@/utils/cn';

const NAV_ITEMS = [
  { to: '/pos', label: 'Bán hàng', icon: ShoppingCart },
  { to: '/revenue', label: 'Doanh thu', icon: BarChart3 },
  { to: '/orders', label: 'Đơn hàng', icon: ClipboardList },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
] as const;

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin, isAnonymous, signOut } = useAuth();
  useAutoDailyClosing();
  const { storeSettings } = useCatalog();
  const isOnline = useOnlineStatus();
  const keyboardOpen = useKeyboardOpen();
  const location = useLocation();
  const toast = useToast();

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const activeNav = NAV_ITEMS.find((item) => location.pathname.startsWith(item.to)) ?? NAV_ITEMS[0];
  const todayHeading = formatVnFullDayHeading(getVnNowParts().isoDate);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      toast.info('Đã đăng xuất', 'Hẹn gặp lại bạn ở ca làm việc tiếp theo.');
    } catch {
      toast.error('Lỗi đăng xuất', 'Vui lòng thử lại.');
    } finally {
      setLoggingOut(false);
      setLogoutConfirmOpen(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] w-full max-w-[100vw] overflow-x-clip bg-[#F4F7FC]">
      {/* Fixed dark-navy iOS status bar backdrop so notch / Dynamic Island never shows white */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed top-0 right-0 left-0 z-40 bg-[#0B1425] lg:hidden"
        style={{ height: 'env(safe-area-inset-top, 0px)' }}
      />
      {/* ================================================================
          DESKTOP SIDEBAR (>= 1024px) — DARK NAVY #0B1425
         ================================================================ */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col bg-navy-gradient text-white shadow-xl">
        {/* Brand */}
        <div className="flex h-20 items-center border-b border-white/10 px-5">
          <BrandLogo
            size="md"
            showSubtitle
            logoUrl={storeSettings?.logo_url}
            storeName={storeSettings?.store_name}
          />
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1.5 px-3.5 py-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-all',
                    isActive
                      ? 'bg-electric-gradient text-white shadow-lg shadow-[#0878F9]/30'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  )
                }
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* User Profile & Quick Actions */}
        <div className="border-t border-white/10 p-4">
          <div className="rounded-2xl bg-white/8 p-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-electric-gradient text-white font-bold shadow-sm">
                {profile?.full_name?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">
                  {profile?.full_name || 'Nhân viên'}
                </p>
                <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-[#159BFF]/20 px-1.5 py-0.5 text-[11px] font-semibold text-[#5BC0FF]">
                  {isAdmin ? <Shield className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                  {profile ? formatRoleLabel(profile.role) : ''}
                </span>
              </div>
            </div>

            {!isAnonymous && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/15 hover:text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Đổi MK
                </button>
                <button
                  type="button"
                  onClick={() => setLogoutConfirmOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/20 px-2.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Thoát
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ================================================================
          MAIN CONTENT COLUMN
         ================================================================ */}
      <div className="flex min-h-[100dvh] w-full flex-1 flex-col lg:pl-64">
        {/* Offline Alert Banner */}
        {!isOnline && (
          <div className="no-print sticky top-0 z-50 flex items-center justify-center gap-2 bg-rose-600 px-4 py-2 text-xs font-semibold text-white">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>Mất kết nối Internet — Vui lòng kiểm tra mạng trước khi thanh toán hoặc lưu dữ liệu.</span>
          </div>
        )}

        {/* Desktop Top Header */}
        <header className="no-print sticky top-0 z-20 hidden h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-6 backdrop-blur-md lg:flex">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#0878F9]">
              <activeNav.icon className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-[#17243A] leading-tight">
                {activeNav.label}
              </h1>
              <p className="text-xs font-medium text-slate-500">{todayHeading}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Firebase Live
            </span>
            <div className="text-right">
              <p className="text-sm font-bold text-[#17243A] leading-tight">
                {profile?.full_name}
              </p>
              <p className="text-xs text-slate-500">
                {profile?.email || profile?.username || 'Chế độ truy cập trực tiếp'}
              </p>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main
          className={cn(
            'flex-1 w-full max-w-full',
            !keyboardOpen ? 'pb-nav-safe lg:pb-6' : 'pb-4 lg:pb-6'
          )}
        >
          {children}
        </main>
      </div>

      {/* ================================================================
          MOBILE FIXED BOTTOM NAVIGATION (< 1024px) — DARK NAVY #0B1425
          Auto-hides when virtual keyboard is open so buttons are never covered
         ================================================================ */}
      {!keyboardOpen && (
        <nav
          aria-label="Điều hướng chính"
          className="no-print fixed right-0 bottom-0 left-0 z-40 border-t border-white/10 bg-[#0B1425]/98 px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom,0px))] shadow-[0_-6px_24px_rgba(11,20,37,0.28)] backdrop-blur-md lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-4 gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-semibold transition-all',
                      isActive
                        ? 'bg-electric-gradient text-white shadow-md shadow-[#0878F9]/35'
                        : 'text-slate-300/85 hover:text-white'
                    )
                  }
                >
                  <Icon className="h-5 w-5" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      )}

      {/* Modals */}
      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
        title="Đăng xuất hệ thống"
        description="Bạn có chắc chắn muốn đăng xuất khỏi tài khoản PL DETAILING hiện tại không?"
        confirmLabel="Đăng xuất"
        variant="danger"
        loading={loggingOut}
      />
    </div>
  );
}
