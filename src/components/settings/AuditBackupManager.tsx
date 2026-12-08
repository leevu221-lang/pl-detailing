import { useCallback, useEffect, useState } from 'react';
import { Download, History, Loader2, RefreshCw } from 'lucide-react';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { exportBusinessSnapshot, fetchAuditLogs } from '@/services/settingsService';
import type { AuditLog } from '@/types/database';
import { formatVnDateTime, getVnNowParts } from '@/utils/date';

const ACTION_LABELS: Record<string, string> = {
  create_order: 'Tạo đơn',
  cancel_order: 'Hủy đơn',
  close_daily_revenue: 'Chốt doanh thu',
  auto_close_daily_revenue: 'Tự chốt 23:59',
  reopen_daily_closing: 'Mở lại ca',
  create_category: 'Thêm danh mục',
  update_category: 'Sửa danh mục',
  delete_category: 'Xóa danh mục',
  create_service: 'Thêm dịch vụ',
  update_service: 'Sửa dịch vụ',
  delete_service: 'Xóa dịch vụ',
  create_combo: 'Thêm combo',
  update_combo: 'Sửa combo',
  delete_combo: 'Xóa combo',
  update_store_settings: 'Cài đặt cửa hàng',
  create_staff: 'Thêm nhân viên',
  update_staff: 'Sửa nhân viên',
  reset_staff_password: 'Đặt lại MK',
  create_product: 'Thêm hàng hóa',
  update_product: 'Sửa hàng hóa',
  delete_product: 'Xóa hàng hóa',
  deactivate_product: 'Ngừng KD hàng hóa',
  seed_products: 'Tạo vật tư mẫu',
  create_stock_receipt: 'Nhập hàng',
  pay_stock_receipt: 'Thanh toán công nợ',
  cancel_stock_receipt: 'Hủy phiếu nhập',
  create_stock_issue: 'Xuất hàng',
  cancel_stock_issue: 'Hủy phiếu xuất',
  create_cash_income: 'Ghi nhận Thu',
  create_cash_expense: 'Ghi nhận Chi',
  update_cash_transaction: 'Sửa Thu Chi',
  cancel_cash_transaction: 'Hủy Thu Chi',
};

export function AuditBackupManager() {
  const toast = useToast();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadLogs = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      try {
        const data = await fetchAuditLogs(120, forceRefresh);
        setLogs(data);
      } catch (err) {
        toast.error('Không thể tải lịch sử thao tác', formatBackendError(err));
      } finally {
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void loadLogs(false);
  }, [loadLogs]);

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const snapshot = await exportBusinessSnapshot();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pl-detailing-backup-${getVnNowParts().isoDate}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Đã xuất bản sao lưu dữ liệu', 'Tệp JSON đã được tải xuống thiết bị.');
    } catch (err) {
      toast.error('Xuất dữ liệu thất bại', formatBackendError(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Backup Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs">
        <div>
          <h2 className="text-base font-extrabold text-[#17243A] sm:text-lg">
            Sao lưu dữ liệu kinh doanh
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Xuất toàn bộ bảng giá, danh mục, combo, đơn hàng và lịch sử chốt sổ trực tiếp từ Cloud Firestore
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExportJson}
          className="inline-flex items-center gap-2 rounded-2xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95 disabled:opacity-60"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          Xuất tệp sao lưu (.JSON)
        </button>
      </div>

      {/* Audit Logs */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-[#0878F9]" />
            <div>
              <h3 className="text-base font-extrabold text-[#17243A]">
                Lịch sử thao tác hệ thống (Audit Logs)
              </h3>
              <p className="text-xs text-slate-500">
                120 thao tác gần nhất — Không thể chỉnh sửa hoặc xóa
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadLogs(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {loading ? (
          <TableRowsSkeleton rows={5} />
        ) : logs.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">Chưa có lịch sử thao tác.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => (
              <div key={log.id} className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#EAF3FF] px-2 py-0.5 text-[11px] font-bold text-[#0878F9]">
                      {ACTION_LABELS[log.action] || log.action}
                    </span>
                    <span className="text-xs font-bold text-[#17243A]">{log.actor_name}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{log.description}</p>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-slate-400 tabular-nums">
                  {formatVnDateTime(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
