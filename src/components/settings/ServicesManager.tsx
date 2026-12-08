import React, { useMemo, useState } from 'react';
import {
  Edit3,
  Loader2,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { createService, deleteService, updateService } from '@/services/catalogService';
import type { Category, Service } from '@/types/database';
import { formatVND, parseMoneyInput } from '@/utils/format';
import { cn } from '@/utils/cn';

interface ServicesManagerProps {
  categories: Category[];
  services: Service[];
  onChanged: () => Promise<void>;
}

export function ServicesManager({ categories, services, onChanged }: ServicesManagerProps) {
  const toast = useToast();
  const serviceCategories = useMemo(
    () => categories.filter((c) => !c.is_combo_category),
    [categories]
  );

  const [search, setSearch] = useState('');
  const [filterCatId, setFilterCatId] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [isVariablePrice, setIsVariablePrice] = useState(false);
  const [price, setPrice] = useState(0);
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Service | null>(null);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (filterCatId && s.category_id !== filterCatId) return false;
      if (q && !s.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, search, filterCatId]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategoryId(serviceCategories[0]?.id ?? '');
    setDescription('');
    setIsVariablePrice(false);
    setPrice(0);
    setMinPrice(0);
    setMaxPrice(0);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (srv: Service) => {
    setEditing(srv);
    setName(srv.name);
    setCategoryId(srv.category_id);
    setDescription(srv.description ?? '');
    setIsVariablePrice(srv.is_variable_price);
    setPrice(srv.price);
    setMinPrice(srv.min_price ?? srv.price);
    setMaxPrice(srv.max_price ?? srv.price);
    setIsActive(srv.is_active);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !categoryId) {
      toast.warning('Thiếu thông tin', 'Vui lòng nhập tên dịch vụ và chọn danh mục.');
      return;
    }
    if (isVariablePrice && maxPrice < minPrice) {
      toast.warning('Khoảng giá không hợp lệ', 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        category_id: categoryId,
        name: name.trim(),
        description: description.trim(),
        is_variable_price: isVariablePrice,
        price: isVariablePrice ? minPrice : price,
        min_price: isVariablePrice ? minPrice : null,
        max_price: isVariablePrice ? maxPrice : null,
        is_active: isActive,
      };

      if (editing) {
        await updateService(editing.id, payload);
        toast.success('Đã cập nhật dịch vụ', payload.name);
      } else {
        await createService(payload);
        toast.success('Đã thêm dịch vụ mới', payload.name);
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      toast.error('Không thể lưu dịch vụ', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (srv: Service) => {
    try {
      await updateService(srv.id, { is_active: !srv.is_active });
      toast.success(srv.is_active ? 'Đã tắt dịch vụ' : 'Đã bật dịch vụ', srv.name);
      await onChanged();
    } catch (err) {
      toast.error('Lỗi cập nhật trạng thái', formatBackendError(err));
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await deleteService(deleting.id, deleting.name);
      toast.success(
        'Đã xóa dịch vụ',
        `Dịch vụ "${deleting.name}" đã bị xóa. Dữ liệu đơn hàng cũ vẫn được bảo toàn.`
      );
      setDeleting(null);
      await onChanged();
    } catch (err) {
      toast.error('Không thể xóa dịch vụ', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const getCategoryName = (catId: string) =>
    categories.find((c) => c.id === catId)?.name ?? '—';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#17243A]">Quản lý dịch vụ & bảng giá</h2>
          <p className="text-xs text-slate-500">
            Cấu hình giá cố định hoặc khoảng giá (tối thiểu – tối đa) cho từng dịch vụ
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
        >
          <Plus className="h-4 w-4" />
          Thêm dịch vụ
        </button>
      </div>

      {/* Filter Row */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm kiếm tên dịch vụ..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-[#17243A] outline-none focus:border-[#0878F9]"
          />
        </div>
        <select
          value={filterCatId}
          onChange={(e) => setFilterCatId(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-semibold text-[#17243A] outline-none focus:border-[#0878F9]"
        >
          <option value="">Tất cả danh mục</option>
          {serviceCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop Table */}
      <div className="hidden lg:block overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-[#F8FAFE] text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Tên dịch vụ</th>
                <th className="px-4 py-3.5">Danh mục</th>
                <th className="px-4 py-3.5 text-right">Giá bán</th>
                <th className="px-4 py-3.5 text-right">Giá tối thiểu</th>
                <th className="px-4 py-3.5 text-right">Giá tối đa</th>
                <th className="px-4 py-3.5 text-center">Trạng thái</th>
                <th className="px-5 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredServices.map((srv) => (
                <tr key={srv.id} className="hover:bg-[#F8FAFE]">
                  <td className="px-5 py-3.5">
                    <p className="font-bold text-[#17243A]">{srv.name}</p>
                    {srv.description && (
                      <p className="text-xs text-slate-500 line-clamp-1">{srv.description}</p>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="rounded-lg bg-[#EAF3FF] px-2.5 py-1 text-xs font-bold text-[#0878F9]">
                      {getCategoryName(srv.category_id)}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right font-extrabold text-[#17243A] tabular-nums">
                    {srv.is_variable_price ? 'Khoảng giá' : formatVND(srv.price)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-slate-600 tabular-nums">
                    {srv.is_variable_price ? formatVND(srv.min_price) : '—'}
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-slate-600 tabular-nums">
                    {srv.is_variable_price ? formatVND(srv.max_price) : '—'}
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(srv)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold',
                        srv.is_active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      )}
                    >
                      {srv.is_active ? (
                        <ToggleRight className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <ToggleLeft className="h-4 w-4 text-slate-400" />
                      )}
                      {srv.is_active ? 'Đang bật' : 'Đã tắt'}
                    </button>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(srv)}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-[#0878F9] hover:bg-blue-50"
                        title="Sửa dịch vụ"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(srv)}
                        className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-600 hover:bg-rose-100"
                        title="Xóa dịch vụ"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="space-y-2.5 lg:hidden">
        {filteredServices.map((srv) => (
          <div
            key={srv.id}
            className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-extrabold text-[#17243A]">{srv.name}</p>
                <span className="mt-0.5 inline-block rounded-md bg-[#EAF3FF] px-2 py-0.5 text-[11px] font-bold text-[#0878F9]">
                  {getCategoryName(srv.category_id)}
                </span>
              </div>
              <p className="shrink-0 text-sm font-black text-[#0878F9] tabular-nums">
                {srv.is_variable_price
                  ? `${formatVND(srv.min_price)} – ${formatVND(srv.max_price)}`
                  : formatVND(srv.price)}
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={() => void handleToggleActive(srv)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold',
                  srv.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                )}
              >
                {srv.is_active ? 'Đang bật' : 'Đã tắt'}
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(srv)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0878F9]"
                >
                  Sửa
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(srv)}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600"
                >
                  Xóa
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Service Modal (Part 7B Form) */}
      <Modal
        open={modalOpen}
        onClose={() => (saving ? undefined : setModalOpen(false))}
        title={editing ? 'Chỉnh sửa dịch vụ' : 'Thêm dịch vụ mới'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
              Tên dịch vụ <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Rửa chi tiết, Tẩy ố kính..."
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
              Danh mục <span className="text-rose-600">*</span>
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            >
              {serviceCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">Mô tả</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú thêm về quy trình hoặc phạm vi dịch vụ..."
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
            />
          </div>

          {/* Pricing Type Switch */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">Loại giá</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsVariablePrice(false)}
                className={cn(
                  'rounded-xl border-2 py-2.5 text-sm font-bold transition',
                  !isVariablePrice
                    ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                    : 'border-slate-200 bg-white text-slate-600'
                )}
              >
                Giá cố định
              </button>
              <button
                type="button"
                onClick={() => setIsVariablePrice(true)}
                className={cn(
                  'rounded-xl border-2 py-2.5 text-sm font-bold transition',
                  isVariablePrice
                    ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                    : 'border-slate-200 bg-white text-slate-600'
                )}
              >
                Khoảng giá (Min – Max)
              </button>
            </div>
          </div>

          {!isVariablePrice ? (
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
                Giá bán (VNĐ)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={price > 0 ? price.toLocaleString('vi-VN') : ''}
                onChange={(e) => setPrice(parseMoneyInput(e.target.value))}
                placeholder="35.000"
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white"
                required
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
                  Giá tối thiểu (VNĐ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={minPrice > 0 ? minPrice.toLocaleString('vi-VN') : ''}
                  onChange={(e) => setMinPrice(parseMoneyInput(e.target.value))}
                  placeholder="25.000"
                  className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white"
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
                  Giá tối đa (VNĐ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={maxPrice > 0 ? maxPrice.toLocaleString('vi-VN') : ''}
                  onChange={(e) => setMaxPrice(parseMoneyInput(e.target.value))}
                  placeholder="80.000"
                  className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white"
                  required
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2.5 rounded-xl bg-[#F4F7FC] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-5 w-5 accent-[#0878F9]"
            />
            <span className="text-sm font-semibold text-[#17243A]">
              Kích hoạt dịch vụ để bán ngay
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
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
              Lưu dịch vụ
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        title="Xóa dịch vụ"
        description={`Xác nhận xóa dịch vụ "${deleting?.name}"? Các đơn hàng đã bán trước đây vẫn giữ nguyên tên và giá snapshot, không bị mất lịch sử.`}
        confirmLabel="Xóa dịch vụ"
        loading={saving}
      />
    </div>
  );
}
