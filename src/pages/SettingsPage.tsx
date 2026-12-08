import { useCallback, useEffect, useState } from 'react';
import {
  Car,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Edit3,
  FolderKanban,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  Settings,
  Shield,
  Store,
  UserCheck,
  Users,
} from 'lucide-react';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { CategoriesManager } from '@/components/settings/CategoriesManager';
import { ServicesManager } from '@/components/settings/ServicesManager';
import { CombosManager } from '@/components/settings/CombosManager';
import { StoreSettingsManager } from '@/components/settings/StoreSettingsManager';
import { StaffManager } from '@/components/settings/StaffManager';
import { AuditBackupManager } from '@/components/settings/AuditBackupManager';
import { useAuth } from '@/hooks/useAuth';
import { useCatalog } from '@/hooks/useCatalog';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { fetchAllCatalogForAdmin, type CatalogBundle } from '@/services/catalogService';
import { formatRoleLabel } from '@/utils/format';

type SettingsSectionId =
  | 'menu'
  | 'categories'
  | 'services'
  | 'combos'
  | 'store'
  | 'staff'
  | 'backup';

const ADMIN_CARDS: Array<{
  id: Exclude<SettingsSectionId, 'menu'>;
  title: string;
  subtitle: string;
  icon: typeof FolderKanban;
}> = [
  {
    id: 'categories',
    title: 'Danh mục dịch vụ',
    subtitle: 'Quản lý gói rửa, gói dưỡng, vệ sinh, combo',
    icon: FolderKanban,
  },
  {
    id: 'services',
    title: 'Dịch vụ',
    subtitle: 'Thêm, sửa, xóa dịch vụ và giá bán',
    icon: Car,
  },
  {
    id: 'combos',
    title: 'Combo dịch vụ',
    subtitle: 'Quản lý combo và dịch vụ đi kèm',
    icon: Layers,
  },
  {
    id: 'store',
    title: 'Thông tin cửa hàng',
    subtitle: 'Tên, địa chỉ, số điện thoại, logo, hóa đơn',
    icon: Store,
  },
  {
    id: 'staff',
    title: 'Tài khoản & phân quyền',
    subtitle: 'Quản lý nhân viên, khóa/mở và phân quyền sử dụng',
    icon: Users,
  },
  {
    id: 'backup',
    title: 'Sao lưu & Lịch sử thao tác',
    subtitle: 'Xuất dữ liệu an toàn và xem nhật ký kiểm toán',
    icon: CloudDownload,
  },
];

export function SettingsPage() {
  const { profile, isAdmin, isAnonymous, signOut, updateOperatorName } = useAuth();
  const { storeSettings, refreshCatalog, refreshStoreSettings } = useCatalog();
  const toast = useToast();

  const [activeSection, setActiveSection] = useState<SettingsSectionId>('menu');
  const [adminCatalog, setAdminCatalog] = useState<CatalogBundle | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [renameOpen, setRenameOpen] = useState(false);
  const [operatorNameInput, setOperatorNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);

  const loadAdminCatalog = useCallback(
    async (forceServer = false) => {
      if (!isAdmin) return;
      setLoadingCatalog(true);
      try {
        const data = await fetchAllCatalogForAdmin(forceServer);
        setAdminCatalog(data);
      } catch (err) {
        toast.error('Không thể tải dữ liệu cấu hình', formatBackendError(err));
      } finally {
        setLoadingCatalog(false);
      }
    },
    [isAdmin, toast]
  );

  useEffect(() => {
    if (
      isAdmin &&
      (activeSection === 'categories' || activeSection === 'services' || activeSection === 'combos') &&
      !adminCatalog
    ) {
      void loadAdminCatalog(false);
    }
  }, [isAdmin, activeSection, adminCatalog, loadAdminCatalog]);

  const handleCatalogMutated = useCallback(async () => {
    await Promise.all([loadAdminCatalog(true), refreshCatalog(true)]);
  }, [loadAdminCatalog, refreshCatalog]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      toast.info('Đã đăng xuất');
    } catch {
      toast.error('Lỗi đăng xuất');
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  };

  const activeCardMeta = ADMIN_CARDS.find((c) => c.id === activeSection);

  return (
    <div className="flex w-full max-w-full flex-col">
      {/* MOBILE DARK NAVY HEADER (Screen 4 of Reference Mockup) */}
      <div className="bg-navy-gradient px-4 pb-4 header-safe-top text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          {activeSection !== 'menu' ? (
            <button
              type="button"
              onClick={() => setActiveSection('menu')}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white"
              aria-label="Quay lại Cài đặt"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          ) : (
            <Settings className="h-5 w-5 text-[#159BFF]" />
          )}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-extrabold leading-tight">
              {activeCardMeta ? activeCardMeta.title : 'Cài đặt'}
            </h1>
            {activeCardMeta && (
              <p className="truncate text-[11px] text-blue-200/80">{activeCardMeta.subtitle}</p>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1280px] space-y-5 px-3.5 py-4 lg:px-6 lg:py-5">
        {/* Back button on Desktop when inside a sub-section */}
        {activeSection !== 'menu' && (
          <button
            type="button"
            onClick={() => setActiveSection('menu')}
            className="hidden lg:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-[#17243A] hover:border-[#0878F9] hover:text-[#0878F9]"
          >
            <ChevronLeft className="h-4 w-4" />
            Quay lại danh mục Cài đặt
          </button>
        )}

        {/* MAIN MENU VIEW (Screen 4 exact card stack on mobile, 2-col grid on desktop) */}
        {activeSection === 'menu' && (
          <div className="space-y-4">
            {/* Personal Account Card (Visible to both Admin & Staff) */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-navy-gradient p-5 text-white shadow-lg shadow-[#0B1425]/15">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-electric-gradient text-lg font-black text-white shadow">
                  {profile?.full_name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base font-extrabold">{profile?.full_name}</p>
                  <p className="truncate text-xs text-blue-200/80">
                    {profile?.email || profile?.username || 'Chế độ mở trực tiếp (không cần đăng nhập)'}
                  </p>
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-bold text-[#5BC0FF]">
                    {isAdmin ? <Shield className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                    {profile ? formatRoleLabel(profile.role) : ''}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOperatorNameInput(profile?.full_name || '');
                    setRenameOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/12 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Edit3 className="h-4 w-4" />
                  Đổi tên hiển thị
                </button>
                {!isAnonymous && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPasswordOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/12 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
                    >
                      <KeyRound className="h-4 w-4" />
                      Đổi mật khẩu
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogoutOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/25 px-3.5 py-2 text-xs font-bold text-rose-100 hover:bg-rose-500/40"
                    >
                      <LogOut className="h-4 w-4" />
                      Đăng xuất
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Admin Function Cards (Strictly Admin-only per Part 3 & RLS) */}
            {isAdmin ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {ADMIN_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setActiveSection(card.id)}
                      className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs transition hover:border-[#0878F9]/60 hover:shadow-md active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FF] text-[#0878F9] transition group-hover:bg-electric-gradient group-hover:text-white">
                          <Icon className="h-6 w-6" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-[#17243A] sm:text-base">
                            {card.title}
                          </p>
                          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                            {card.subtitle}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#0878F9]" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-2xs">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F7FC] text-[#0878F9]">
                  <Shield className="h-6 w-6" />
                </div>
                <h2 className="mt-3 text-base font-extrabold text-[#17243A]">
                  Quyền tài khoản Nhân viên (Staff)
                </h2>
                <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                  Các mục cài đặt quản trị (danh mục, giá dịch vụ, combo, thông tin cửa hàng và quản lý nhân viên) chỉ dành cho Quản trị viên (Admin). Bạn có thể đổi mật khẩu cá nhân hoặc đăng xuất ở phía trên.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ADMIN SUB-MODULES */}
        {isAdmin && activeSection === 'categories' && (
          loadingCatalog && !adminCatalog ? (
            <TableRowsSkeleton rows={4} />
          ) : (
            <CategoriesManager
              categories={adminCatalog?.categories ?? []}
              onChanged={handleCatalogMutated}
            />
          )
        )}

        {isAdmin && activeSection === 'services' && (
          loadingCatalog && !adminCatalog ? (
            <TableRowsSkeleton rows={6} />
          ) : (
            <ServicesManager
              categories={adminCatalog?.categories ?? []}
              services={adminCatalog?.services ?? []}
              onChanged={handleCatalogMutated}
            />
          )
        )}

        {isAdmin && activeSection === 'combos' && (
          loadingCatalog && !adminCatalog ? (
            <TableRowsSkeleton rows={4} />
          ) : (
            <CombosManager
              combos={adminCatalog?.combos ?? []}
              services={adminCatalog?.services ?? []}
              onChanged={handleCatalogMutated}
            />
          )
        )}

        {isAdmin && activeSection === 'store' && (
          <StoreSettingsManager
            settings={storeSettings}
            onChanged={refreshStoreSettings}
          />
        )}

        {isAdmin && activeSection === 'staff' && <StaffManager />}

        {isAdmin && activeSection === 'backup' && <AuditBackupManager />}
      </div>

      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <Modal
        open={renameOpen}
        onClose={() => (savingName ? undefined : setRenameOpen(false))}
        title="Đổi tên người thao tác"
        subtitle="Tên này sẽ hiển thị trên hóa đơn và lịch sử tạo đơn"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!operatorNameInput.trim()) return;
            setSavingName(true);
            try {
              await updateOperatorName(operatorNameInput.trim());
              toast.success('Đã cập nhật tên hiển thị', operatorNameInput.trim());
              setRenameOpen(false);
            } catch (err) {
              toast.error('Không thể cập nhật tên', formatBackendError(err));
            } finally {
              setSavingName(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
              Tên hiển thị trên hóa đơn
            </label>
            <input
              type="text"
              value={operatorNameInput}
              onChange={(e) => setOperatorNameInput(e.target.value)}
              placeholder="VD: PL DETAILING, Thu ngân ca sáng..."
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingName}
              onClick={() => setRenameOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingName}
              className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white"
            >
              {savingName && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu tên
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={handleLogout}
        title="Đăng xuất tài khoản"
        description="Bạn có chắc muốn đăng xuất khỏi hệ thống PL DETAILING?"
        confirmLabel="Đăng xuất"
        loading={loggingOut}
      />
    </div>
  );
}
