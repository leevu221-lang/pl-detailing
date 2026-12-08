import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { CATEGORY_ICON_OPTIONS, CategoryIcon } from '@/components/ui/CategoryIcon';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { createCategory, deleteCategory, updateCategory } from '@/services/catalogService';
import type { Category } from '@/types/database';

interface CategoriesManagerProps {
  categories: Category[];
  onChanged: () => Promise<void>;
}

export function CategoriesManager({ categories, onChanged }: CategoriesManagerProps) {
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [iconKey, setIconKey] = useState('sparkles');
  const [sortOrder, setSortOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<Category | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setIconKey('sparkles');
    setSortOrder(categories.length + 1);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setIconKey(cat.icon_key);
    setSortOrder(cat.sort_order);
    setIsActive(cat.is_active);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await updateCategory(editing.id, {
          name: name.trim(),
          icon_key: iconKey,
          sort_order: sortOrder,
          is_active: isActive,
        });
        toast.success('Đã cập nhật danh mục', name.trim());
      } else {
        await createCategory({
          name: name.trim(),
          icon_key: iconKey,
          sort_order: sortOrder,
          is_active: isActive,
        });
        toast.success('Đã thêm danh mục mới', name.trim());
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      toast.error('Không thể lưu danh mục', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat: Category) => {
    setBusyId(cat.id);
    try {
      await updateCategory(cat.id, { is_active: !cat.is_active });
      toast.success(
        cat.is_active ? 'Đã ẩn danh mục' : 'Đã hiện danh mục',
        cat.name
      );
      await onChanged();
    } catch (err) {
      toast.error('Không thể cập nhật trạng thái', formatBackendError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const current = categories[index];
    const swap = categories[targetIndex];
    setBusyId(current.id);
    try {
      await Promise.all([
        updateCategory(current.id, { sort_order: swap.sort_order }),
        updateCategory(swap.id, { sort_order: current.sort_order }),
      ]);
      await onChanged();
    } catch (err) {
      toast.error('Không thể thay đổi thứ tự', formatBackendError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await deleteCategory(deleting.id, deleting.name);
      toast.success('Đã xóa danh mục', deleting.name);
      setDeleting(null);
      await onChanged();
    } catch (err) {
      toast.error('Không thể xóa danh mục', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#17243A]">Quản lý danh mục dịch vụ</h2>
          <p className="text-xs text-slate-500">
            Thêm, sửa tên, sắp xếp thứ tự hiển thị và ẩn/hiện danh mục trên màn hình bán hàng
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
        >
          <Plus className="h-4 w-4" />
          Thêm danh mục
        </button>
      </div>

      <div className="space-y-2.5">
        {categories.map((cat, idx) => (
          <div
            key={cat.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF3FF] text-[#0878F9]">
                <CategoryIcon iconKey={cat.icon_key} className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-extrabold text-[#17243A]">{cat.name}</p>
                  {cat.is_combo_category && (
                    <span className="rounded-md bg-navy-gradient px-2 py-0.5 text-[10px] font-bold text-[#159BFF]">
                      Nhóm Combo
                    </span>
                  )}
                  {!cat.is_active && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                      Đang ẩn
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">Thứ tự hiển thị: #{cat.sort_order}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={idx === 0 || busyId === cat.id}
                onClick={() => void handleMove(idx, -1)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9] disabled:opacity-30"
                title="Đưa lên trước"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={idx === categories.length - 1 || busyId === cat.id}
                onClick={() => void handleMove(idx, 1)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9] disabled:opacity-30"
                title="Đưa xuống sau"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={busyId === cat.id}
                onClick={() => void handleToggleActive(cat)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#0878F9] hover:text-[#0878F9]"
                title={cat.is_active ? 'Ẩn danh mục' : 'Hiện danh mục'}
              >
                {cat.is_active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => openEdit(cat)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#0878F9] hover:bg-blue-50"
                title="Chỉnh sửa"
              >
                <Edit3 className="h-4 w-4" />
              </button>
              {!cat.is_combo_category && (
                <button
                  type="button"
                  onClick={() => setDeleting(cat)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                  title="Xóa danh mục"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => (saving ? undefined : setModalOpen(false))}
        title={editing ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
              Tên danh mục <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Phủ Ceramic, Chăm sóc nội thất..."
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">Biểu tượng</label>
              <select
                value={iconKey}
                onChange={(e) => setIconKey(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              >
                {CATEGORY_ICON_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">Thứ tự</label>
              <input
                type="number"
                min={0}
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl bg-[#F4F7FC] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-5 w-5 accent-[#0878F9]"
            />
            <span className="text-sm font-semibold text-[#17243A]">
              Hiển thị danh mục này trên màn hình Bán hàng
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={saving}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu danh mục
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        title="Xóa danh mục dịch vụ"
        description={`Bạn có chắc muốn xóa danh mục "${deleting?.name}"? Lưu ý: không thể xóa nếu vẫn còn dịch vụ thuộc danh mục này.`}
        confirmLabel="Xóa danh mục"
        loading={saving}
      />
    </div>
  );
}
