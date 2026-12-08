import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { createProduct, updateProduct } from '@/services/inventoryService';
import { PRODUCT_UNIT_OPTIONS, type PlProduct } from '@/types/finance';
import { cn } from '@/utils/cn';
import { parseMoneyInput } from '@/utils/format';

interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  editingProduct: PlProduct | null;
  onSaved: (createdOrUpdated?: PlProduct) => Promise<void> | void;
}

export function ProductFormModal({
  open,
  onClose,
  editingProduct,
  onSaved,
}: ProductFormModalProps) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<string>('Chai');
  const [defaultCostText, setDefaultCostText] = useState('');
  const [minStockText, setMinStockText] = useState('2');
  const [openingStockText, setOpeningStockText] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingProduct) {
      setName(editingProduct.name);
      setUnit(editingProduct.unit);
      setDefaultCostText(
        editingProduct.default_cost > 0 ? editingProduct.default_cost.toLocaleString('vi-VN') : ''
      );
      setMinStockText(String(editingProduct.min_stock));
      setOpeningStockText(String(editingProduct.opening_stock));
      setIsActive(editingProduct.is_active);
    } else {
      setName('');
      setUnit('Chai');
      setDefaultCostText('');
      setMinStockText('2');
      setOpeningStockText('0');
      setIsActive(true);
    }
  }, [open, editingProduct]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanUnit = unit.trim();
    if (!cleanName) {
      toast.warning('Thiếu thông tin', 'Vui lòng nhập tên sản phẩm / vật tư.');
      return;
    }
    if (!cleanUnit) {
      toast.warning('Thiếu thông tin', 'Vui lòng chọn hoặc nhập đơn vị tính.');
      return;
    }

    const defaultCost = parseMoneyInput(defaultCostText);
    const minStock = Math.max(0, Number(minStockText.replace(',', '.')) || 0);
    const openingStock = Math.max(0, Number(openingStockText.replace(',', '.')) || 0);

    setSaving(true);
    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, {
          name: cleanName,
          unit: cleanUnit,
          default_cost: defaultCost,
          min_stock: minStock,
          is_active: isActive,
        });
        toast.success('Đã cập nhật sản phẩm', cleanName);
        await onSaved();
      } else {
        const created = await createProduct({
          name: cleanName,
          unit: cleanUnit,
          default_cost: defaultCost,
          min_stock: minStock,
          opening_stock: openingStock,
        });
        toast.success('Đã thêm sản phẩm kho', `${created.name} (${created.unit})`);
        await onSaved(created);
      }
      onClose();
    } catch (err) {
      toast.error('Không thể lưu sản phẩm', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={editingProduct ? 'Chỉnh sửa hàng hóa' : 'Thêm hàng hóa / vật tư mới'}
      subtitle="Dung dịch, hóa chất, khăn microfiber và vật tư chăm sóc xe"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            form="pl-product-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {editingProduct ? 'Lưu thay đổi' : 'Thêm sản phẩm'}
          </button>
        </div>
      }
    >
      <form id="pl-product-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
            Tên sản phẩm / vật tư *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Dung dịch rửa xe, Khăn microfiber..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-medium text-[#17243A] outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
            required
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
            Đơn vị tính *
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {PRODUCT_UNIT_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setUnit(opt)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs font-bold transition',
                  unit === opt
                    ? 'bg-[#0878F9] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                )}
              >
                {opt}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Hoặc nhập đơn vị khác..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-base font-medium text-[#17243A] outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Giá nhập mặc định (VNĐ)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={defaultCostText}
              onChange={(e) => {
                const n = parseMoneyInput(e.target.value);
                setDefaultCostText(n > 0 ? n.toLocaleString('vi-VN') : '');
              }}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-bold text-[#17243A] tabular-nums outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Tồn kho tối thiểu (cảnh báo)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={minStockText}
              onChange={(e) => setMinStockText(e.target.value)}
              placeholder="2"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-bold text-[#17243A] tabular-nums outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
          </div>
        </div>

        {!editingProduct && (
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Tồn kho đầu kỳ (nếu có sẵn tại tiệm)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={openingStockText}
              onChange={(e) => setOpeningStockText(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-bold text-[#17243A] tabular-nums outline-none transition focus:border-[#0878F9] focus:bg-white sm:text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Tồn hiện tại = Tồn đầu kỳ + Tổng nhập - Tổng xuất.
            </p>
          </div>
        )}

        {editingProduct && (
          <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-[#17243A]">Đang kinh doanh / sử dụng</p>
              <p className="text-xs text-slate-500">
                Tắt nếu muốn ngừng nhập thêm hàng hóa này (vẫn giữ lịch sử cũ)
              </p>
            </div>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-5 w-5 accent-[#0878F9]"
            />
          </label>
        )}
      </form>
    </Modal>
  );
}
