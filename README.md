# PL DETAILING — Hệ Thống Quản Lý Dịch Vụ Chăm Sóc Xe

Ứng dụng web PWA quản lý hoạt động kinh doanh chăm sóc xe thực tế dành cho **PL DETAILING**: bán hàng POS siêu tốc, quản lý đơn hàng, báo cáo doanh thu trực tiếp từ **Firebase Cloud Firestore**, chốt doanh thu cuối ngày, in hóa đơn nhiệt 80mm / A4, và phân quyền Admin / Staff bảo mật bằng **Firestore Security Rules**.

## Công nghệ sử dụng

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS 4, Recharts, Lucide Icons, Vite PWA.
- **Backend & Database**: Firebase Authentication (Email/Password + Tên đăng nhập), Cloud Firestore (`asia-southeast1`), Firebase Storage (Logo), Firebase Hosting (HTTPS CDN toàn cầu).
- **Bảo mật**: `firestore.rules` (chặn tự nâng quyền, kiểm tra giá bán/khoảng giá phía server, chống xóa vật lý đơn hàng, chống trùng đơn bằng `idempotency_key` transaction, khóa ngày đã chốt sổ).

## Liên kết triển khai

- **Website Live (Firebase Hosting):** https://pl-detailing-vn.web.app
- **Firebase Console:** https://console.firebase.google.com/project/pl-detailing-vn/overview

## Hướng dẫn chạy cục bộ & triển khai

### 1. Cấu hình biến môi trường

Sao chép `.env.example` thành `.env` và điền thông tin Firebase Web App (chỉ dùng client config, tuyệt đối không đưa Service Account key vào frontend).

### 2. Cài đặt & chạy phát triển

```bash
npm install
npm run dev
```

### 3. Kiểm thử & build production

```bash
npm run typecheck
npm test
npm run build
```

### 4. Triển khai lên Firebase (Auth, Firestore Rules/Indexes, Hosting)

```bash
npx -y firebase-tools@latest deploy --only auth,firestore,hosting
```
