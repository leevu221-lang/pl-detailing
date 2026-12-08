import React, { useEffect, useState } from 'react';
import { Check, Tag } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { Service } from '@/types/database';
import { formatPriceRange, formatVND, parseMoneyInput } from '@/utils/format';

interface VariablePriceModalProps {
  service: Service | null;
  onClose: () => void;
  onConfirm: (service: Service, chosenPrice: number) => void;
}

export function VariablePriceModal({ service, onClose, onConfirm }: VariablePriceModalProps) {
  const [priceText, setPriceText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (service) {
      const initial = service.min_price ?? service.price;
      setPriceText(initial > 0 ? String(Math.round(initial)) : '');
      setError(null);
    }
  }, [service]);

  if (!service) return null;

  const minPrice = service.min_price ?? 0;
  const maxPrice = service.max_price ?? service.price;
  const midPrice = Math.round(((minPrice + maxPrice) / 2) / 5000) * 5000;
  const quickPresets = Array.from(new Set([minPrice, midPrice, maxPrice])).filter(
    (p) => p >= minPrice && p <= maxPrice
  );

  const numericPrice = parseMoneyInput(priceText);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericPrice < minPrice || numericPrice > maxPrice) {
      setError(`Giá thực tế phải nằm trong khoảng ${formatPriceRange(minPrice, maxPrice)}.`);
      return;
    }
    onConfirm(service, numericPrice);
    onClose();
  };

  return (
    <Modal
      open={Boolean(service)}
      onClose={onClose}
      title={service.name}
      subtitle={`Khoảng giá quy định: ${formatPriceRange(minPrice, maxPrice)}`}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {service.description && (
          <p className="rounded-xl bg-[#F4F7FC] px-3.5 py-2.5 text-xs text-slate-600">
            {service.description}
          </p>
        )}

        <div>
          <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
            Nhập giá thực tế (VNĐ)
          </label>
          <div className="relative">
            <Tag className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#0878F9]" />
            <input
              type="text"
              inputMode="numeric"
              value={priceText ? Number(priceText).toLocaleString('vi-VN') : ''}
              onChange={(e) => {
                const val = parseMoneyInput(e.target.value);
                setPriceText(val > 0 ? String(val) : '');
                setError(null);
              }}
              placeholder={`${minPrice.toLocaleString('vi-VN')} - ${maxPrice.toLocaleString('vi-VN')}`}
              className="w-full rounded-2xl border border-slate-200 bg-[#F4F7FC] py-3 pr-10 pl-11 font-bold text-[#17243A] tabular-nums outline-none focus:border-[#0878F9] focus:bg-white focus:ring-2 focus:ring-[#0878F9]/20"
              autoFocus
            />
            <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm font-bold text-slate-400">
              đ
            </span>
          </div>
          {error && <p className="mt-1.5 text-xs font-semibold text-rose-600">{error}</p>}
        </div>

        {/* Quick Price Chips */}
        <div>
          <p className="mb-2 text-xs font-semibold text-slate-500">Chọn nhanh mức giá</p>
          <div className="grid grid-cols-3 gap-2">
            {quickPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setPriceText(String(preset));
                  setError(null);
                }}
                className={`rounded-xl border px-3 py-2.5 text-sm font-bold tabular-nums transition ${
                  numericPrice === preset
                    ? 'border-[#0878F9] bg-blue-50 text-[#0878F9]'
                    : 'border-slate-200 bg-white text-[#17243A] hover:border-blue-300'
                }`}
              >
                {formatVND(preset)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
          >
            <Check className="h-4 w-4" />
            Thêm vào giỏ ({formatVND(numericPrice)})
          </button>
        </div>
      </form>
    </Modal>
  );
}
