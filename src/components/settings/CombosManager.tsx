import React, { useState } from 'react';
import {
  Edit3,
  Layers,
  Loader2,
  Minus,
  Plus,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import { createCombo, deleteCombo, updateCombo } from '@/services/catalogService';
import type { Combo, Service } from '@/types/database';
import { formatVND, parseMoneyInput } from '@/utils/format';
import { cn } from '@/utils/cn';

interface CombosManagerProps {
  combos: Combo[];
  services: Service[];
  onChanged: () => Promise<void>;
}

interface DraftComboItem {
  service_id: string;
  quantity: number;
}

export function CombosManager({ combos, services, onChanged }: CombosManagerProps) {
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Combo | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<DraftComboItem[]>([]);
  const [selectedServiceToAdd, setSelectedServiceToAdd] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Combo | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setPrice(0);
    setIsActive(true);
    setItems([]);
    setSelectedServiceToAdd(services[0]?.id ?? '');
    setModalOpen(true);
  };

  const openEdit = (combo: Combo) => {
    setEditing(combo);
    setName(combo.name);
    setDescription(combo.description ?? '');
    setPrice(combo.price);
    setIsActive(combo.is_active);
    setItems(
      (combo.combo_items ?? []).map((ci) => ({
        service_id: ci.service_id,
        quantity: ci.quantity,
      }))
    );
    setSelectedServiceToAdd(services[0]?.id ?? '');
    setModalOpen(true);
  };

  const handleAddComponent = () => {
    if (!selectedServiceToAdd) return;
    setItems((prev) => {
      const existing = prev.find((i) => i.service_id === selectedServiceToAdd);
      if (existing) {
        return prev.map((i) =>
          i.service_id === selectedServiceToAdd ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { service_id: selectedServiceToAdd, quantity: 1 }];
    });
  };

  const handleChangeComponentQty = (serviceId: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((i) => (i.service_id === serviceId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        price,
        is_active: isActive,
        items,
      };
      if (editing) {
        await updateCombo(editing.id, payload);
        toast.success('Đã cập nhật combo', payload.name);
      } else {
        await createCombo(payload);
        toast.success('Đã thêm combo mới', payload.name);
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      toast.error('Không thể lưu combo', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (combo: Combo) => {
    try {
      await updateCombo(combo.id, { is_active: !combo.is_active });
      toast.success(combo.is_active ? 'Đã tắt combo' : 'Đã bật combo', combo.name);
      await onChanged();
    } catch (err) {
      toast.error('Lỗi cập nhật combo', formatBackendError(err));
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await deleteCombo(deleting.id, deleting.name);
      toast.success('Đã xóa combo', deleting.name);
      setDeleting(null);
      await onChanged();
    } catch (err) {
      toast.error('Không thể xóa combo', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const componentStandaloneTotal = items.reduce((sum, item) => {
    const srv = services.find((s) => s.id === item.service_id);
    return sum + (srv ? srv.price * item.quantity : 0);
  }, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#17243A]">Quản lý Combo dịch vụ</h2>
          <p className="text-xs text-slate-500">
            Cập nhật tên, giá bán, mô tả và danh sách dịch vụ thành phần cho từng gói combo
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
        >
          <Plus className="h-4 w-4" />
          Thêm combo
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {combos.map((combo) => (
          <div
            key={combo.id}
            className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-navy-gradient text-[#159BFF]">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-[#17243A]">{combo.name}</h3>
                    <p className="text-base font-black text-[#0878F9] tabular-nums">
                      {formatVND(combo.price)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggle(combo)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold',
                    combo.is_active
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                  )}
                >
                  {combo.is_active ? (
                    <ToggleRight className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <ToggleLeft className="h-4 w-4 text-slate-400" />
                  )}
                  {combo.is_active ? 'Đang bật' : 'Đã tắt'}
                </button>
              </div>

              {combo.description && (
                <p className="mt-2.5 text-xs text-slate-600">{combo.description}</p>
              )}

              <div className="mt-3 rounded-2xl bg-[#F4F7FC] p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Dịch vụ thành phần ({combo.combo_items?.length ?? 0})
                </p>
                {combo.combo_items && combo.combo_items.length > 0 ? (
                  <ul className="mt-1.5 space-y-1 text-xs text-[#17243A]">
                    {combo.combo_items.map((ci) => (
                      <li key={ci.id} className="flex items-center justify-between">
                        <span className="font-semibold">
                          • {ci.service?.name || 'Dịch vụ'}
                        </span>
                        <span className="font-bold text-slate-500">× {ci.quantity}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-xs italic text-slate-400">
                    Chưa gắn dịch vụ thành phần — nhấn Sửa để thiết lập.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => openEdit(combo)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-[#0878F9] hover:bg-blue-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Chỉnh sửa
              </button>
              <button
                type="button"
                onClick={() => setDeleting(combo)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Combo Modal */}
      <Modal
        open={modalOpen}
        onClose={() => (saving ? undefined : setModalOpen(false))}
        title={editing ? `Chỉnh sửa ${editing.name}` : 'Tạo Combo dịch vụ mới'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
                Tên combo <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Combo 1, Combo Toàn Diện..."
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
                Giá combo (VNĐ) <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={price > 0 ? price.toLocaleString('vi-VN') : ''}
                onChange={(e) => setPrice(parseMoneyInput(e.target.value))}
                placeholder="70.000"
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">Mô tả combo</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả ngắn gọn quyền lợi của gói combo..."
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
            />
          </div>

          {/* Component Services Builder */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-[#F8FAFE] p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Dịch vụ thành phần trong combo
              </p>
              {componentStandaloneTotal > 0 && (
                <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  Giá lẻ cộng dồn: {formatVND(componentStandaloneTotal)}
                </span>
              )}
            </div>

            <div className="flex gap-2">
              <select
                value={selectedServiceToAdd}
                onChange={(e) => setSelectedServiceToAdd(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[#17243A] outline-none focus:border-[#0878F9]"
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatVND(s.price)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddComponent}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-navy-gradient px-3.5 py-2 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                Thêm
              </button>
            </div>

            {items.length > 0 ? (
              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white px-3">
                {items.map((item) => {
                  const srv = services.find((s) => s.id === item.service_id);
                  return (
                    <div
                      key={item.service_id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <span className="truncate text-sm font-semibold text-[#17243A]">
                        {srv?.name ?? 'Dịch vụ'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleChangeComponentQty(item.service_id, -1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-[#F4F7FC]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-6 text-center text-sm font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleChangeComponentQty(item.service_id, 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-[#F4F7FC]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) =>
                              prev.filter((i) => i.service_id !== item.service_id)
                            )
                          }
                          className="ml-1 rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-center text-xs text-slate-400 py-2">
                Chọn dịch vụ ở trên và nhấn Thêm để gắn vào combo.
              </p>
            )}
          </div>

          <label className="flex items-center gap-2.5 rounded-xl bg-[#F4F7FC] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-5 w-5 accent-[#0878F9]"
            />
            <span className="text-sm font-semibold text-[#17243A]">
              Kích hoạt combo trên màn hình Bán hàng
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
              Lưu combo
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        title="Xóa combo dịch vụ"
        description={`Xác nhận xóa "${deleting?.name}"? Các đơn hàng đã bán trước đây vẫn giữ nguyên snapshot tên và giá combo.`}
        confirmLabel="Xóa combo"
        loading={saving}
      />
    </div>
  );
}
