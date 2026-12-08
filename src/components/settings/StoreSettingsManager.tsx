import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Landmark, Loader2, QrCode, Save, Store, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { saveStoreSettings, uploadStoreLogo } from '@/services/settingsService';
import type { StoreSettings } from '@/types/database';
import {
  VIETNAM_BANKS,
  buildVietQrUrl,
  findBankByCode,
  hasBankQrConfigured,
} from '@/utils/vietqr';

interface StoreSettingsManagerProps {
  settings: StoreSettings | null;
  onChanged: () => Promise<void>;
}

export function StoreSettingsManager({ settings, onChanged }: StoreSettingsManagerProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [storeName, setStoreName] = useState(settings?.store_name || 'PL DETAILING');
  const [address, setAddress] = useState(settings?.address || '');
  const [phone, setPhone] = useState(settings?.phone || '');
  const [logoUrl, setLogoUrl] = useState<string | null>(settings?.logo_url || null);
  const [invoiceFooter, setInvoiceFooter] = useState(
    settings?.invoice_footer || 'Cảm ơn quý khách đã sử dụng dịch vụ tại PL DETAILING!'
  );
  const [bankCode, setBankCode] = useState(settings?.bank_code || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(
    settings?.bank_account_number || ''
  );
  const [bankAccountName, setBankAccountName] = useState(settings?.bank_account_name || '');

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setStoreName(settings.store_name || 'PL DETAILING');
    setAddress(settings.address || '');
    setPhone(settings.phone || '');
    setLogoUrl(settings.logo_url || null);
    setInvoiceFooter(settings.invoice_footer || 'Cảm ơn quý khách!');
    setBankCode(settings.bank_code || '');
    setBankAccountNumber(settings.bank_account_number || '');
    setBankAccountName(settings.bank_account_name || '');
  }, [settings]);

  const handleLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.warning('Ảnh quá lớn', 'Logo cửa hàng tối đa 2MB (PNG, JPG, WebP, SVG).');
      return;
    }
    setUploading(true);
    try {
      const publicUrl = await uploadStoreLogo(file);
      setLogoUrl(publicUrl);
      toast.success('Đã tải lên logo mới', 'Nhấn Lưu thông tin cửa hàng để áp dụng lên hóa đơn.');
    } catch (err) {
      toast.error('Không thể tải logo lên Firebase', formatBackendError(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((bankCode && !bankAccountNumber.trim()) || (!bankCode && bankAccountNumber.trim())) {
      toast.warning(
        'Thiếu thông tin ngân hàng',
        'Vui lòng chọn Ngân hàng và nhập đầy đủ Số tài khoản để tạo mã QR.'
      );
      return;
    }

    setSaving(true);
    try {
      await saveStoreSettings(settings?.id ?? null, {
        store_name: storeName,
        address,
        phone,
        logo_url: logoUrl,
        invoice_footer: invoiceFooter,
        bank_code: bankCode,
        bank_account_number: bankAccountNumber,
        bank_account_name: bankAccountName,
      });
      toast.success(
        'Đã lưu thông tin cửa hàng & ngân hàng',
        'Mã QR chuyển khoản và mẫu hóa đơn sẽ được áp dụng ngay.'
      );
      await onChanged();
    } catch (err) {
      toast.error('Không thể lưu thông tin cửa hàng', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const bankConfigured = hasBankQrConfigured({
    bank_code: bankCode,
    bank_account_number: bankAccountNumber,
  });
  const selectedBank = findBankByCode(bankCode);
  const sampleQrUrl = bankConfigured
    ? buildVietQrUrl({
        bankCode,
        accountNumber: bankAccountNumber,
        accountName: bankAccountName,
        description: storeName || 'PL DETAILING',
        template: 'compact2',
      })
    : null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-[#17243A]">
          Thông tin cửa hàng, Hóa đơn & Ngân hàng QR
        </h2>
        <p className="text-xs text-slate-500">
          Áp dụng tự động lên hóa đơn in 80mm / A4 và tạo mã VietQR chuyển khoản theo đúng số tiền đơn hàng
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs lg:col-span-7"
        >
          {/* Logo Upload */}
          <div>
            <label className="mb-2 block text-sm font-semibold text-[#17243A]">
              Logo cửa hàng (Firebase Storage)
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-[#F4F7FC]">
                {logoUrl ? (
                  <img src={logoUrl} alt="Logo" className="h-full w-full object-contain p-1.5" />
                ) : (
                  <Store className="h-8 w-8 text-slate-300" />
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#0878F9] bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#0878F9] hover:bg-blue-100 disabled:opacity-50"
                  >
                    {uploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ImagePlus className="h-4 w-4" />
                    )}
                    {uploading ? 'Đang tải lên...' : 'Chọn ảnh logo'}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl(null)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Gỡ logo
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">Hỗ trợ PNG, JPG, WebP, SVG tối đa 2MB.</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoFile}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
              Tên cửa hàng <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="PL DETAILING"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
                Số điện thoại / Hotline
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xx xxx xxx"
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">Địa chỉ</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Số nhà, đường, quận/huyện..."
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
              Nội dung chân hóa đơn
            </label>
            <textarea
              rows={2}
              value={invoiceFooter}
              onChange={(e) => setInvoiceFooter(e.target.value)}
              placeholder="Cảm ơn quý khách đã sử dụng dịch vụ!"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
            />
          </div>

          {/* Bank Account for VietQR Section */}
          <div className="space-y-3.5 rounded-2xl border border-blue-200/80 bg-[#F4F8FF] p-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-electric-gradient text-white shadow-xs">
                <Landmark className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#17243A]">
                  Thông tin ngân hàng tạo QR chuyển khoản (VietQR)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tự động tạo mã QR kèm đúng số tiền khi khách chọn thanh toán Chuyển khoản
                </p>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Ngân hàng thụ hưởng
              </label>
              <select
                value={bankCode}
                onChange={(e) => setBankCode(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9]"
              >
                <option value="">-- Chưa chọn ngân hàng --</option>
                {VIETNAM_BANKS.map((bank) => (
                  <option key={bank.code} value={bank.code}>
                    {bank.shortName} — {bank.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Số tài khoản
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value.replace(/\s+/g, ''))}
                  placeholder="VD: 0987654321"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Tên chủ tài khoản
                </label>
                <input
                  type="text"
                  value={bankAccountName}
                  onChange={(e) => setBankAccountName(e.target.value.toUpperCase())}
                  placeholder="VD: NGUYEN VAN A"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-semibold uppercase text-[#17243A] outline-none focus:border-[#0878F9]"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-2xl bg-electric-gradient px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-[#0878F9]/25 hover:opacity-95 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu thông tin cửa hàng
          </button>
        </form>

        {/* Right Preview Column: Invoice + Live VietQR Preview */}
        <div className="space-y-4 lg:col-span-5">
          {/* Live VietQR Preview Card */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2">
              <QrCode className="h-4.5 w-4.5 text-[#0878F9]" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Xem trước mã QR chuyển khoản (VietQR)
              </p>
            </div>

            {sampleQrUrl ? (
              <div className="mt-4 flex flex-col items-center rounded-2xl border border-blue-100 bg-[#F8FBFF] p-4 text-center">
                <img
                  src={sampleQrUrl}
                  alt="Xem trước VietQR"
                  className="h-56 w-56 rounded-xl bg-white object-contain p-1.5 shadow-sm"
                />
                <p className="mt-3 text-sm font-extrabold text-[#17243A]">
                  {selectedBank?.shortName || bankCode}
                </p>
                <p className="text-sm font-black tracking-wide text-[#0878F9] tabular-nums">
                  {bankAccountNumber}
                </p>
                {bankAccountName && (
                  <p className="mt-0.5 text-xs font-bold uppercase text-slate-600">
                    {bankAccountName}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-slate-500">
                  Khi thanh toán đơn hàng, hệ thống sẽ tự điền đúng số tiền & mã đơn vào QR này.
                </p>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-[#FAFBFD] px-4 py-8 text-center">
                <QrCode className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-500">
                  Chọn ngân hàng và nhập số tài khoản ở bên trái để xem trước mã QR chuyển khoản.
                </p>
              </div>
            )}
          </div>

          {/* Live Invoice Header/Footer Preview */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Xem trước mẫu đầu/chân hóa đơn (80mm)
            </p>
            <div className="mx-auto mt-4 max-w-[290px] rounded-2xl border border-dashed border-slate-300 bg-[#FAFBFD] p-4 text-center text-xs text-[#17243A]">
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt="Logo"
                  className="mx-auto mb-2 h-10 max-w-[120px] object-contain"
                />
              )}
              <p className="text-base font-black uppercase">{storeName || 'PL DETAILING'}</p>
              {address && <p className="mt-0.5 text-slate-600">{address}</p>}
              {phone && <p className="text-slate-600">Hotline: {phone}</p>}
              <div className="my-3 border-y border-dashed border-slate-300 py-3 text-left text-[11px] text-slate-400">
                [Chi tiết dịch vụ & tổng thanh toán]
              </div>
              {bankConfigured && (
                <p className="mb-2 text-[10px] font-semibold text-[#0878F9]">
                  [Tự động đính kèm mã VietQR khi thanh toán Chuyển khoản]
                </p>
              )}
              <p className="font-semibold italic text-slate-700">
                {invoiceFooter || 'Cảm ơn quý khách!'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
