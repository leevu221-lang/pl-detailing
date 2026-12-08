import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  Boxes,
  CheckCircle2,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ProductFormModal } from '@/components/finance/ProductFormModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import {
  deleteOrDeactivateProduct,
  seedStarterDetailingProducts,
} from '@/services/inventoryService';
import type { PlProduct } from '@/types/finance';
import { cn } from '@/utils/cn';
import { formatQuantity, getProductStockStatus } from '@/utils/finance';
import { formatVND } from '@/utils/format';

interface InventoryOverviewTabProps {
  products: PlProduct[];
  loading: boolean;
  onDataChanged: () => Promise<void> | void;
}

type StatusFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'inactive';

export function InventoryOverviewTab({
  products,
  loading,
  onDataChanged,
}: InventoryOverviewTabProps) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<PlProduct | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PlProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const stats = useMemo(() => {
    let activeCount = 0;
    let totalValue = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const p of products) {
      if (!p.is_active) continue;
      activeCount += 1;
      const cost = p.latest_cost || p.default_cost || 0;
      if (p.current_stock > 0 && cost > 0) {
        totalValue += Math.round(p.current_stock * cost);
      }
      const st = getProductStockStatus(p.current_stock, p.min_stock);
      if (st === 'out_of_stock') outCount += 1;
      else if (st === 'low_stock') lowCount += 1;
    }

    return { activeCount, totalValue, lowCount, outCount };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === 'inactive') {
        if (p.is_active) return false;
      } else {
        if (!p.is_active && statusFilter !== 'all') return false;
        const st = getProductStockStatus(p.current_stock, p.min_stock);
        if (statusFilter === 'in_stock' && st !== 'in_stock') return false;
        if (statusFilter === 'low_stock' && st !== 'low_stock') return false;
        if (statusFilter === 'out_of_stock' && st !== 'out_of_stock') return false;
      }

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q)
      );
    });
  }, [products, search, statusFilter]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const outcome = await deleteOrDeactivateProduct(deleteTarget);
      if (outcome === 'deleted') {
        toast.success('Đã xóa sản phẩm', deleteTarget.name);
      } else {
        toast.info(
          'Đã ngừng kinh doanh sản phẩm',
          `"${deleteTarget.name}" đã có lịch sử nhập/xuất nên được ẩn để bảo toàn dữ liệu.`
        );
      }
      setDeleteTarget(null);
      await onDataChanged();
    } catch (err) {
      toast.error('Không thể xóa sản phẩm', formatBackendError(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleSeedStarters = async () => {
    setSeeding(true);
    try {
      const count = await seedStarterDetailingProducts();
      if (count > 0) {
        toast.success('Đã tạo 7 vật tư cơ bản', 'Bạn có thể chỉnh sửa giá và lập phiếu nhập ngay.');
        await onDataChanged();
      }
    } catch (err) {
      toast.error('Không thể khởi tạo danh mục mẫu', formatBackendError(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 4 Inventory KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Mặt hàng đang dùng</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-[#0878F9]">
              <Boxes className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-xl font-black text-[#17243A] tabular-nums">{stats.activeCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Tổng danh mục: {products.length}</p>
        </div>

        <div className="rounded-3xl bg-navy-gradient p-4 text-white shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-200">Giá trị tồn kho</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-[#5BC0FF]">
              <Package className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-lg font-black text-white tabular-nums sm:text-xl">
            {formatVND(stats.totalValue)}
          </p>
          <p className="mt-0.5 text-[11px] text-blue-200/80">Theo giá nhập gần nhất</p>
        </div>

        <div
          className={cn(
            'rounded-3xl border bg-white p-4 shadow-2xs',
            stats.lowCount > 0 ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200/80'
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-700">Sắp hết hàng</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-xl font-black text-amber-600 tabular-nums">{stats.lowCount}</p>
          <p className="mt-0.5 text-[11px] text-amber-700/80">Tồn ≤ mức tối thiểu</p>
        </div>

        <div
          className={cn(
            'rounded-3xl border bg-white p-4 shadow-2xs',
            stats.outCount > 0 ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200/80'
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-700">Hết hàng</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
              <AlertOctagon className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-xl font-black text-rose-600 tabular-nums">{stats.outCount}</p>
          <p className="mt-0.5 text-[11px] text-rose-700/80">Tồn hiện tại = 0</p>
        </div>
      </div>

      {/* Main Inventory Table Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#17243A]">
              Bảng tồn kho & Danh mục hàng hóa
            </h3>
            <p className="text-xs text-slate-500">
              Công thức: Tồn hiện tại = Tồn đầu kỳ + Tổng nhập - Tổng xuất
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            Thêm sản phẩm
          </button>
        </div>

        {/* Search & Status Filters */}
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên sản phẩm, đơn vị tính..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-base text-[#17243A] outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'in_stock', label: 'Còn hàng' },
                { id: 'low_stock', label: 'Sắp hết' },
                { id: 'out_of_stock', label: 'Hết hàng' },
                { id: 'inactive', label: 'Ngừng KD' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={cn(
                  'shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition',
                  statusFilter === st.id
                    ? 'bg-[#0B1425] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                )}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="mt-4">
            <TableRowsSkeleton rows={5} />
          </div>
        ) : products.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-10 text-center">
            <Package className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2.5 text-sm font-bold text-[#17243A]">
              Danh mục hàng hóa kho đang trống
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Thêm các loại hóa chất, dung dịch, khăn microfiber hoặc bấm nạp nhanh 7 vật tư chăm
              sóc xe cơ bản để bắt đầu nhập/xuất kho ngay.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-sm"
              >
                <Plus className="h-4 w-4" />
                Thêm sản phẩm thủ công
              </button>
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedStarters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0878F9] bg-white px-4 py-2.5 text-sm font-bold text-[#0878F9] hover:bg-blue-50 disabled:opacity-60"
              >
                {seeding ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Nạp nhanh 7 vật tư mẫu
              </button>
            </div>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
            Không tìm thấy sản phẩm nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-3">Tên sản phẩm</th>
                    <th className="py-2.5 px-2 text-center">ĐVT</th>
                    <th className="py-2.5 px-2 text-right">Tổng nhập</th>
                    <th className="py-2.5 px-2 text-right">Tổng xuất</th>
                    <th className="py-2.5 px-2 text-right">Tồn hiện tại</th>
                    <th className="py-2.5 px-2 text-right">Giá nhập gần nhất</th>
                    <th className="py-2.5 px-2 text-right">Giá trị tồn kho</th>
                    <th className="py-2.5 px-2 text-center">Trạng thái</th>
                    <th className="py-2.5 pl-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const st = getProductStockStatus(p.current_stock, p.min_stock);
                    const cost = p.latest_cost || p.default_cost || 0;
                    const stockValue = Math.round(Math.max(0, p.current_stock) * cost);

                    return (
                      <tr
                        key={p.id}
                        className={cn(
                          'transition hover:bg-slate-50/70',
                          !p.is_active && 'opacity-55'
                        )}
                      >
                        <td className="py-3 pr-3">
                          <p className="font-bold text-[#17243A]">{p.name}</p>
                          <p className="text-[11px] text-slate-400">
                            Tối thiểu: {formatQuantity(p.min_stock)} {p.unit}
                            {p.opening_stock > 0 && ` · Đầu kỳ: ${formatQuantity(p.opening_stock)}`}
                          </p>
                        </td>
                        <td className="py-3 px-2 text-center text-xs font-semibold text-slate-600">
                          {p.unit}
                        </td>
                        <td className="py-3 px-2 text-right text-xs font-semibold text-emerald-700 tabular-nums">
                          +{formatQuantity(p.total_in)}
                        </td>
                        <td className="py-3 px-2 text-right text-xs font-semibold text-slate-600 tabular-nums">
                          -{formatQuantity(p.total_out)}
                        </td>
                        <td className="py-3 px-2 text-right font-black text-[#17243A] tabular-nums">
                          {formatQuantity(p.current_stock)}
                        </td>
                        <td className="py-3 px-2 text-right text-xs font-semibold text-slate-700 tabular-nums">
                          {formatVND(cost)}
                        </td>
                        <td className="py-3 px-2 text-right font-bold text-[#0878F9] tabular-nums">
                          {formatVND(stockValue)}
                        </td>
                        <td className="py-3 px-2 text-center">
                          {!p.is_active ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-500">
                              <Archive className="h-3.5 w-3.5" />
                              Ngừng KD
                            </span>
                          ) : st === 'out_of_stock' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2 py-1 text-xs font-bold text-rose-700">
                              <AlertOctagon className="h-3.5 w-3.5" />
                              Hết hàng
                            </span>
                          ) : st === 'low_stock' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Sắp hết
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Còn hàng
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(p);
                                setModalOpen(true);
                              }}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
                              title="Chỉnh sửa"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                              title="Xóa / Ngừng kinh doanh"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="mt-3 space-y-2.5 lg:hidden">
              {filteredProducts.map((p) => {
                const st = getProductStockStatus(p.current_stock, p.min_stock);
                const cost = p.latest_cost || p.default_cost || 0;
                const stockValue = Math.round(Math.max(0, p.current_stock) * cost);

                return (
                  <div
                    key={p.id}
                    className={cn(
                      'rounded-2xl border p-3.5 shadow-2xs',
                      !p.is_active
                        ? 'border-slate-200 bg-slate-50 opacity-65'
                        : st === 'out_of_stock'
                          ? 'border-rose-200 bg-rose-50/25'
                          : st === 'low_stock'
                            ? 'border-amber-200 bg-amber-50/25'
                            : 'border-slate-200/80 bg-white'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-extrabold text-[#17243A]">{p.name}</h4>
                        <p className="mt-0.5 text-xs text-slate-500">
                          ĐVT: {p.unit} · Tối thiểu: {formatQuantity(p.min_stock)}
                        </p>
                      </div>
                      {!p.is_active ? (
                        <span className="shrink-0 rounded-lg bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                          Ngừng KD
                        </span>
                      ) : st === 'out_of_stock' ? (
                        <span className="shrink-0 rounded-lg bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                          Hết hàng
                        </span>
                      ) : st === 'low_stock' ? (
                        <span className="shrink-0 rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          Sắp hết
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          Còn hàng
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                      <div>
                        <p className="text-[10px] font-semibold text-slate-500">Tổng nhập</p>
                        <p className="text-xs font-bold text-emerald-700 tabular-nums">
                          +{formatQuantity(p.total_in)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-slate-500">Tổng xuất</p>
                        <p className="text-xs font-bold text-slate-700 tabular-nums">
                          -{formatQuantity(p.total_out)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-slate-500">Tồn hiện tại</p>
                        <p className="text-sm font-black text-[#17243A] tabular-nums">
                          {formatQuantity(p.current_stock)} {p.unit}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5">
                      <div className="text-xs">
                        <span className="text-slate-500">Giá nhập: </span>
                        <span className="font-bold text-slate-700 tabular-nums">{formatVND(cost)}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span className="text-slate-500">Giá trị: </span>
                        <span className="font-extrabold text-[#0878F9] tabular-nums">
                          {formatVND(stockValue)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProduct(p);
                            setModalOpen(true);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add/Edit Product Modal */}
      <ProductFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingProduct={editingProduct}
        onSaved={onDataChanged}
      />

      {/* Delete / Deactivate Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={
          deleteTarget && deleteTarget.total_in === 0 && deleteTarget.total_out === 0
            ? 'Xóa sản phẩm khỏi danh mục'
            : 'Ngừng kinh doanh sản phẩm'
        }
        description={
          deleteTarget
            ? deleteTarget.total_in === 0 && deleteTarget.total_out === 0
              ? `Bạn có chắc chắn muốn xóa sản phẩm "${deleteTarget.name}" không?`
              : `Sản phẩm "${deleteTarget.name}" đã phát sinh phiếu nhập/xuất. Xác nhận chuyển sang trạng thái Ngừng kinh doanh để bảo toàn lịch sử kho?`
            : ''
        }
        confirmLabel="Xác nhận"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
