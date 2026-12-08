import { useMemo, useState } from 'react';
import { Package, Plus, Search } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { PlProduct } from '@/types/finance';
import { cn } from '@/utils/cn';
import { formatQuantity, getProductStockStatus } from '@/utils/finance';
import { formatVND } from '@/utils/format';

interface ProductPickerModalProps {
  open: boolean;
  onClose: () => void;
  products: PlProduct[];
  mode: 'receipt' | 'issue';
  onSelect: (product: PlProduct) => void;
  onCreateNewProduct?: () => void;
}

export function ProductPickerModal({
  open,
  onClose,
  products,
  mode,
  onSelect,
  onCreateNewProduct,
}: ProductPickerModalProps) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (mode === 'receipt' && !p.is_active) return false;
        if (mode === 'issue' && p.current_stock <= 0 && !p.is_active) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.unit.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (mode === 'issue') {
          if (a.current_stock > 0 && b.current_stock <= 0) return -1;
          if (a.current_stock <= 0 && b.current_stock > 0) return 1;
        }
        return a.name.localeCompare(b.name, 'vi');
      });
  }, [products, search, mode]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'receipt' ? 'Chọn hàng hóa nhập kho' : 'Chọn hàng hóa xuất kho'}
      subtitle={
        mode === 'receipt'
          ? 'Tìm nhanh theo tên vật tư, hóa chất'
          : 'Chỉ chọn được sản phẩm đang còn tồn kho > 0'
      }
      maxWidthClass="max-w-lg"
      footer={
        mode === 'receipt' && onCreateNewProduct ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateNewProduct();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#0878F9] bg-blue-50/70 px-4 py-2.5 text-sm font-bold text-[#0878F9] hover:bg-blue-50"
          >
            <Plus className="h-4 w-4" />
            Chưa có trong danh mục? Thêm sản phẩm mới
          </button>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên dung dịch, khăn, bàn chải..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-10 text-base text-[#17243A] outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center">
            <Package className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-500">
              Không tìm thấy hàng hóa phù hợp
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {mode === 'receipt'
                ? 'Bạn có thể bấm nút bên dưới để thêm nhanh sản phẩm mới.'
                : 'Hãy kiểm tra tồn kho hoặc lập phiếu nhập trước khi xuất.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white">
            {filtered.map((product) => {
              const stockStatus = getProductStockStatus(product.current_stock, product.min_stock);
              const disabled = mode === 'issue' && product.current_stock <= 0;
              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onSelect(product);
                    setSearch('');
                    onClose();
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition first:rounded-t-2xl last:rounded-b-2xl',
                    disabled
                      ? 'cursor-not-allowed bg-slate-50/70 opacity-55'
                      : 'hover:bg-blue-50/60 active:bg-blue-50'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[#17243A]">{product.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      ĐVT: <span className="font-semibold text-slate-700">{product.unit}</span>
                      {' · '}
                      Giá nhập:{' '}
                      <span className="font-semibold text-slate-700 tabular-nums">
                        {formatVND(product.latest_cost || product.default_cost)}
                      </span>
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-lg px-2 py-1 text-xs font-bold tabular-nums',
                        stockStatus === 'out_of_stock'
                          ? 'bg-rose-50 text-rose-600'
                          : stockStatus === 'low_stock'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                      )}
                    >
                      Tồn: {formatQuantity(product.current_stock)} {product.unit}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
