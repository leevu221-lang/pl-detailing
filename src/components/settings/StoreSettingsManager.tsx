import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Save, Store, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { saveStoreSettings, uploadStoreLogo } from '@/services/settingsService';
import type { StoreSettings } from '@/types/database';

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
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setStoreName(settings.store_name || 'PL DETAILING');
    setAddress(settings.address || '');
    setPhone(settings.phone || '');
    setLogoUrl(settings.logo_url || null);
    setInvoiceFooter(settings.invoice_footer || 'Cảm ơn quý khách!');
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
    setSaving(true);
    try {
      await saveStoreSettings(settings?.id ?? null, {
        store_name: storeName,
        address,
        phone,
        logo_url: logoUrl,
        invoice_footer: invoiceFooter,
      });
      toast.success('Đã lưu thông tin cửa hàng', 'Thông tin mới sẽ áp dụng ngay khi in hóa đơn.');
      await onChanged();
    } catch (err) {
      toast.error('Không thể lưu thông tin cửa hàng', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-[#17243A]">Thông tin cửa hàng & Hóa đơn</h2>
        <p className="text-xs text-slate-500">
          Các thông tin này được tự động áp dụng lên hóa đơn in khổ 80mm và A4
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs lg:col-span-7"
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

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-2xl bg-electric-gradient px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-[#0878F9]/25 hover:opacity-95 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu thông tin cửa hàng
          </button>
        </form>

        {/* Live Invoice Header/Footer Preview */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs lg:col-span-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Xem trước mẫu đầu/chân hóa đơn (80mm)
          </p>
          <div className="mx-auto mt-4 max-w-[290px] rounded-2xl border border-dashed border-slate-300 bg-[#FAFBFD] p-4 text-center text-xs text-[#17243A]">
            {logoUrl && (
              <img src={logoUrl} alt="Logo" className="mx-auto mb-2 h-10 max-w-[120px] object-contain" />
            )}
            <p className="text-base font-black uppercase">{storeName || 'PL DETAILING'}</p>
            {address && <p className="mt-0.5 text-slate-600">{address}</p>}
            {phone && <p className="text-slate-600">Hotline: {phone}</p>}
            <div className="my-3 border-y border-dashed border-slate-300 py-3 text-left text-[11px] text-slate-400">
              [Nội dung chi tiết dịch vụ & tổng thanh toán sẽ hiển thị tại đây]
            </div>
            <p className="font-semibold italic text-slate-700">
              {invoiceFooter || 'Cảm ơn quý khách!'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
