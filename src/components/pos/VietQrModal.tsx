import { useState } from 'react';
import { Check, Copy, Landmark, QrCode } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { StoreSettings } from '@/types/database';
import { formatVND } from '@/utils/format';
import { buildVietQrUrl, findBankByCode, hasBankQrConfigured } from '@/utils/vietqr';

interface VietQrModalProps {
  open: boolean;
  onClose: () => void;
  storeSettings: StoreSettings | null;
  amount: number;
  description: string;
}

export function VietQrModal({
  open,
  onClose,
  storeSettings,
  amount,
  description,
}: VietQrModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open || !hasBankQrConfigured(storeSettings)) return null;

  const bankCode = storeSettings!.bank_code!;
  const accountNumber = storeSettings!.bank_account_number!;
  const accountName = storeSettings?.bank_account_name || '';
  const bankInfo = findBankByCode(bankCode);

  const qrUrl = buildVietQrUrl({
    bankCode,
    accountNumber,
    accountName,
    amount,
    description,
    template: 'compact2',
  });

  const handleCopyAccount = async () => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission denial
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Quét mã QR chuyển khoản"
      subtitle={storeSettings?.store_name || 'PL DETAILING'}
      maxWidthClass="max-w-md"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-2xl bg-navy-gradient py-3 text-sm font-bold text-white"
        >
          Đóng mã QR
        </button>
      }
    >
      <div className="flex flex-col items-center text-center">
        <div className="w-full rounded-2xl bg-navy-gradient px-4 py-3 text-white">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-200/85">
            Số tiền cần chuyển
          </p>
          <p className="mt-0.5 text-2xl font-black text-[#159BFF] tabular-nums">
            {formatVND(amount)}
          </p>
        </div>

        <div className="mt-4 rounded-3xl border border-blue-100 bg-[#F8FBFF] p-3 shadow-sm">
          <img
            src={qrUrl}
            alt="Mã VietQR thanh toán"
            className="h-72 w-72 max-w-full rounded-2xl bg-white object-contain p-1.5"
          />
        </div>

        <div className="mt-4 w-full space-y-2 rounded-2xl border border-slate-200/80 bg-[#F4F7FC] p-3.5 text-left text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Landmark className="h-3.5 w-3.5 text-[#0878F9]" />
              Ngân hàng
            </span>
            <span className="font-bold text-[#17243A]">{bankInfo?.shortName || bankCode}</span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">Số tài khoản</span>
            <button
              type="button"
              onClick={() => void handleCopyAccount()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 font-black text-[#0878F9] tabular-nums shadow-2xs"
            >
              {accountNumber}
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>
          </div>

          {accountName && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">Chủ tài khoản</span>
              <span className="font-bold uppercase text-[#17243A]">{accountName}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <QrCode className="h-3.5 w-3.5 text-slate-400" />
              Nội dung CK
            </span>
            <span className="font-semibold text-[#17243A]">{description}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
