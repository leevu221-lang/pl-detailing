import { Database, KeyRound, ShieldCheck, Terminal } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

export function SetupRequiredPage() {
  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-navy-gradient px-4 pt-[calc(env(safe-area-inset-top,0px)+2rem)] pb-[calc(env(safe-area-inset-bottom,0px)+2rem)]">
      <div className="w-full max-w-xl rounded-3xl border border-white/10 bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-6 flex flex-col items-center rounded-2xl bg-navy-gradient px-5 py-6 text-center">
          <BrandLogo size="md" showSubtitle />
          <p className="mt-3 text-xs font-medium text-blue-200/90">
            Hệ thống sử dụng dữ liệu trực tiếp từ Firebase Cloud Firestore — Không dùng dữ liệu giả lập
          </p>
        </div>

        <h1 className="text-lg font-extrabold text-[#17243A]">
          Cấu hình kết nối Firebase để bắt đầu vận hành
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Hoàn tất 3 bước sau để kích hoạt cơ sở dữ liệu thực tế cho PL DETAILING:
        </p>

        <ol className="mt-5 space-y-3.5 text-sm">
          <li className="flex gap-3 rounded-2xl border border-slate-200/80 bg-[#F4F7FC] p-3.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-electric-gradient text-white">
              <KeyRound className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-[#17243A]">1. Thêm biến môi trường Firebase (.env)</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Sao chép <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[#0878F9]">.env.example</code> thành{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[#0878F9]">.env</code> và điền cấu hình Web App Firebase (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, ...).
              </p>
            </div>
          </li>

          <li className="flex gap-3 rounded-2xl border border-slate-200/80 bg-[#F4F7FC] p-3.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-electric-gradient text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-[#17243A]">2. Triển khai Auth & Firestore Rules</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Chạy <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[#0878F9]">npx -y firebase-tools@latest deploy --only auth,firestore</code> để bật Email/Password và áp dụng toàn bộ luật bảo mật phân quyền.
              </p>
            </div>
          </li>

          <li className="flex gap-3 rounded-2xl border border-slate-200/80 bg-[#F4F7FC] p-3.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-electric-gradient text-white">
              <Database className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-[#17243A]">3. Tạo Admin đầu tiên ngay trên màn hình Đăng nhập</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Tải lại trang để khởi tạo tài khoản Quản trị viên đầu tiên và tự động nạp bảng giá chuẩn PL DETAILING lên Firestore.
              </p>
            </div>
          </li>
        </ol>

        <div className="mt-5 flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-blue-200">
          <Terminal className="h-4 w-4 shrink-0 text-[#159BFF]" />
          <span className="truncate">npm run dev</span>
        </div>
      </div>
    </div>
  );
}
