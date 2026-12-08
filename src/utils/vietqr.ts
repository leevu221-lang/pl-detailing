export interface BankOption {
  code: string;
  bin: string;
  shortName: string;
  name: string;
}

export const VIETNAM_BANKS: BankOption[] = [
  { code: 'MB', bin: '970422', shortName: 'MB Bank', name: 'Ngân hàng Quân Đội (MB Bank)' },
  { code: 'VCB', bin: '970436', shortName: 'Vietcombank', name: 'Ngân hàng Ngoại thương (Vietcombank)' },
  { code: 'TCB', bin: '970407', shortName: 'Techcombank', name: 'Ngân hàng Kỹ thương (Techcombank)' },
  { code: 'BIDV', bin: '970418', shortName: 'BIDV', name: 'Ngân hàng Đầu tư và Phát triển (BIDV)' },
  { code: 'ICB', bin: '970415', shortName: 'VietinBank', name: 'Ngân hàng Công thương (VietinBank)' },
  { code: 'VBA', bin: '970405', shortName: 'Agribank', name: 'Ngân hàng Nông nghiệp (Agribank)' },
  { code: 'ACB', bin: '970416', shortName: 'ACB', name: 'Ngân hàng Á Châu (ACB)' },
  { code: 'VPB', bin: '970432', shortName: 'VPBank', name: 'Ngân hàng Việt Nam Thịnh Vượng (VPBank)' },
  { code: 'TPB', bin: '970423', shortName: 'TPBank', name: 'Ngân hàng Tiên Phong (TPBank)' },
  { code: 'STB', bin: '970403', shortName: 'Sacombank', name: 'Ngân hàng Sài Gòn Thương Tín (Sacombank)' },
  { code: 'HDB', bin: '970437', shortName: 'HDBank', name: 'Ngân hàng Phát triển TP.HCM (HDBank)' },
  { code: 'VIB', bin: '970441', shortName: 'VIB', name: 'Ngân hàng Quốc tế (VIB)' },
  { code: 'SHB', bin: '970443', shortName: 'SHB', name: 'Ngân hàng Sài Gòn - Hà Nội (SHB)' },
  { code: 'MSB', bin: '970426', shortName: 'MSB', name: 'Ngân hàng Hàng Hải (MSB)' },
  { code: 'OCB', bin: '970448', shortName: 'OCB', name: 'Ngân hàng Phương Đông (OCB)' },
  { code: 'EIB', bin: '970431', shortName: 'Eximbank', name: 'Ngân hàng Xuất Nhập Khẩu (Eximbank)' },
  { code: 'SEAB', bin: '970440', shortName: 'SeABank', name: 'Ngân hàng Đông Nam Á (SeABank)' },
  { code: 'LPB', bin: '970449', shortName: 'LPBank', name: 'Ngân hàng Lộc Phát Việt Nam (LPBank)' },
  { code: 'NAB', bin: '970428', shortName: 'Nam A Bank', name: 'Ngân hàng Nam Á (Nam A Bank)' },
  { code: 'SCB', bin: '970429', shortName: 'SCB', name: 'Ngân hàng Sài Gòn (SCB)' },
  { code: 'BAB', bin: '970409', shortName: 'Bac A Bank', name: 'Ngân hàng Bắc Á (Bac A Bank)' },
  { code: 'ABB', bin: '970425', shortName: 'ABBANK', name: 'Ngân hàng An Bình (ABBANK)' },
  { code: 'NCB', bin: '970419', shortName: 'NCB', name: 'Ngân hàng Quốc Dân (NCB)' },
  { code: 'CAKE', bin: '546034', shortName: 'CAKE by VPBank', name: 'Ngân hàng số CAKE by VPBank' },
  { code: 'TIMO', bin: '963388', shortName: 'Timo', name: 'Ngân hàng số Timo' },
];

export function findBankByCode(code?: string | null): BankOption | undefined {
  if (!code) return undefined;
  const upper = code.trim().toUpperCase();
  return VIETNAM_BANKS.find((b) => b.code === upper || b.bin === upper);
}

export function hasBankQrConfigured(settings?: {
  bank_code?: string | null;
  bank_account_number?: string | null;
} | null): boolean {
  return Boolean(
    settings?.bank_code?.trim() && settings?.bank_account_number?.trim()
  );
}

/**
 * Strip Vietnamese diacritics for clean bank transfer memo compatibility
 */
export function normalizeTransferText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildVietQrUrl(params: {
  bankCode: string;
  accountNumber: string;
  accountName?: string;
  amount?: number;
  description?: string;
  template?: 'compact' | 'compact2' | 'qr_only' | 'print';
}): string {
  const bank = params.bankCode.trim();
  const acc = params.accountNumber.trim().replace(/\s+/g, '');
  const template = params.template ?? 'compact2';

  const query = new URLSearchParams();
  if (params.amount && params.amount > 0) {
    query.set('amount', String(Math.round(params.amount)));
  }
  if (params.description?.trim()) {
    query.set('addInfo', normalizeTransferText(params.description).slice(0, 60));
  }
  if (params.accountName?.trim()) {
    query.set('accountName', normalizeTransferText(params.accountName).toUpperCase().slice(0, 80));
  }

  const qs = query.toString();
  return `https://img.vietqr.io/image/${encodeURIComponent(bank)}-${encodeURIComponent(acc)}-${template}.png${qs ? `?${qs}` : ''}`;
}
