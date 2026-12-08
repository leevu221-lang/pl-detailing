import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, Sparkles, User } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useAuth } from '@/hooks/useAuth';
import { formatBackendError } from '@/lib/firebase';
import { checkSystemInitialized } from '@/services/authService';

export function LoginPage() {
  const { signIn, setupFirstAdmin, authError } = useAuth();

  const [checkingInit, setCheckingInit] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // First-admin bootstrap fields
  const [adminName, setAdminName] = useState('Quản trị viên PL DETAILING');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    checkSystemInitialized()
      .then((initialized) => {
        if (active) setNeedsBootstrap(!initialized);
      })
      .catch(() => {
        if (active) setNeedsBootstrap(false);
      })
      .finally(() => {
        if (active) setCheckingInit(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identifier.trim() || !password) {
      setError('Vui lòng nhập đầy đủ email / tên đăng nhập và mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(identifier, password);
    } catch (err) {
      setError(formatBackendError(err, 'Đăng nhập không thành công.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!adminName.trim() || !adminEmail.trim() || !adminPassword) {
      setError('Vui lòng nhập đầy đủ thông tin tài khoản Quản trị viên.');
      return;
    }
    if (adminPassword.length < 6) {
      setError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (adminPassword !== adminConfirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSubmitting(true);
    try {
      await setupFirstAdmin({
        full_name: adminName,
        email: adminEmail,
        username: adminUsername,
        password: adminPassword,
      });
    } catch (err) {
      setError(formatBackendError(err, 'Không thể khởi tạo tài khoản Quản trị viên.'));
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || authError;

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-navy-gradient px-4 pt-[calc(env(safe-area-inset-top,0px)+2rem)] pb-[calc(env(safe-area-inset-bottom,0px)+2rem)]">
      <div className="pointer-events-none absolute -top-32 -right-32 h-96 w-96 rounded-full bg-[#0878F9]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-[#159BFF]/15 blur-3xl" />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandLogo size="lg" showSubtitle />
        </div>

        <div className="rounded-3xl border border-white/10 bg-white p-6 shadow-2xl shadow-black/30 sm:p-8">
          {checkingInit ? (
            <div className="flex flex-col items-center justify-center py-10 text-slate-500">
              <Loader2 className="h-7 w-7 animate-spin text-[#0878F9]" />
              <p className="mt-3 text-sm font-semibold">Đang kiểm tra kết nối Firebase...</p>
            </div>
          ) : needsBootstrap ? (
            <>
              <div className="mb-5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#0878F9]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Khởi tạo lần đầu
                </span>
                <h1 className="mt-2 text-xl font-extrabold text-[#17243A]">
                  Tạo tài khoản Quản trị (Admin)
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Thiết lập tài khoản Admin đầu tiên và tự động khởi tạo bảng giá dịch vụ PL DETAILING lên Cloud Firestore.
                </p>
              </div>

              {displayError && (
                <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {displayError}
                </div>
              )}

              <form onSubmit={handleBootstrap} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Họ và tên Admin
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Quản trị viên PL DETAILING"
                      className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] py-2.5 pr-4 pl-10 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Email quản trị
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@pldetailing.vn"
                      className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] py-2.5 pr-4 pl-10 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Tên đăng nhập ngắn
                  </label>
                  <input
                    type="text"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                      Mật khẩu
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder=">= 6 ký tự"
                      className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                      Xác nhận MK
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={adminConfirmPassword}
                      onChange={(e) => setAdminConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu"
                      className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-electric-gradient py-3.5 text-sm font-extrabold text-white shadow-lg shadow-[#0878F9]/30 transition hover:opacity-95 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Đang khởi tạo hệ thống...
                    </>
                  ) : (
                    'Khởi tạo Admin & Bảng giá PL DETAILING'
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setNeedsBootstrap(false)}
                  className="w-full text-center text-xs font-semibold text-slate-500 hover:text-[#0878F9]"
                >
                  Đã có tài khoản? Chuyển sang Đăng nhập
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-6">
                <h1 className="text-xl font-extrabold text-[#17243A]">Đăng nhập hệ thống</h1>
                <p className="mt-1 text-sm text-slate-500">
                  Dành cho Quản trị viên và Nhân viên PL DETAILING
                </p>
              </div>

              {displayError && (
                <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {displayError}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="mb-1.5 block text-sm font-semibold text-[#17243A]"
                  >
                    Email hoặc Tên đăng nhập
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-identifier"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="admin@pldetailing.vn hoặc admin"
                      className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] py-3 pr-4 pl-11 text-[#17243A] outline-none transition focus:border-[#0878F9] focus:bg-white focus:ring-2 focus:ring-[#0878F9]/20"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-sm font-semibold text-[#17243A]"
                  >
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu"
                      className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] py-3 pr-12 pl-11 text-[#17243A] outline-none transition focus:border-[#0878F9] focus:bg-white focus:ring-2 focus:ring-[#0878F9]/20"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-electric-gradient py-3.5 text-base font-bold text-white shadow-lg shadow-[#0878F9]/30 transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Đang xác thực...
                    </>
                  ) : (
                    'Đăng nhập'
                  )}
                </button>
              </form>
            </>
          )}

          <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
            <ShieldCheck className="h-4 w-4 text-[#0878F9]" />
            <span>Xác thực & phân quyền trực tiếp qua Firebase Cloud Firestore</span>
          </div>
        </div>
      </div>
    </div>
  );
}
