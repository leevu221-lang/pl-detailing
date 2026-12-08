import { useCallback, useMemo, useRef, useState } from 'react';
import type { Combo, DiscountType, PaymentMethod, Service, UserRole } from '@/types/database';
import type { CartItem, CheckoutResult } from '@/types/pos';
import { submitPosOrder } from '@/services/posService';
import {
  calculateCartTotals,
  generateIdempotencyKey,
  validateItemUnitPrice,
} from '@/utils/pricing';

export function usePosCart(role: UserRole) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('amount');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Stable idempotency key for the current checkout payload — prevents double orders on rapid clicks or retries
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const inFlightRef = useRef<boolean>(false);

  const rotateIdempotencyKey = useCallback(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, []);

  const addService = useCallback(
    (service: Service, customUnitPrice?: number) => {
      const unitPrice = customUnitPrice ?? service.price;
      // Variable price items with different custom prices get distinct cart rows
      const cartKey = service.is_variable_price
        ? `service:${service.id}:${unitPrice}`
        : `service:${service.id}`;

      rotateIdempotencyKey();
      setItems((prev) => {
        const existing = prev.find((i) => i.cart_key === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cart_key === cartKey ? { ...i, quantity: Math.min(999, i.quantity + 1) } : i
          );
        }
        return [
          ...prev,
          {
            cart_key: cartKey,
            item_id: service.id,
            item_type: 'service',
            name: service.name,
            unit_price: unitPrice,
            default_price: service.price,
            min_price: service.min_price,
            max_price: service.max_price,
            is_variable_price: service.is_variable_price,
            quantity: 1,
          },
        ];
      });
    },
    [rotateIdempotencyKey]
  );

  const addCombo = useCallback(
    (combo: Combo) => {
      const cartKey = `combo:${combo.id}`;
      rotateIdempotencyKey();
      setItems((prev) => {
        const existing = prev.find((i) => i.cart_key === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cart_key === cartKey ? { ...i, quantity: Math.min(999, i.quantity + 1) } : i
          );
        }
        return [
          ...prev,
          {
            cart_key: cartKey,
            item_id: combo.id,
            item_type: 'combo',
            name: combo.name,
            unit_price: combo.price,
            default_price: combo.price,
            min_price: null,
            max_price: null,
            is_variable_price: false,
            quantity: 1,
          },
        ];
      });
    },
    [rotateIdempotencyKey]
  );

  const updateQuantity = useCallback(
    (cartKey: string, delta: number) => {
      rotateIdempotencyKey();
      setItems((prev) =>
        prev
          .map((item) =>
            item.cart_key === cartKey
              ? { ...item, quantity: Math.min(999, item.quantity + delta) }
              : item
          )
          .filter((item) => item.quantity > 0)
      );
    },
    [rotateIdempotencyKey]
  );

  const updateItemPrice = useCallback(
    (cartKey: string, newPrice: number) => {
      rotateIdempotencyKey();
      setItems((prev) =>
        prev.map((item) =>
          item.cart_key === cartKey ? { ...item, unit_price: Math.max(0, newPrice) } : item
        )
      );
    },
    [rotateIdempotencyKey]
  );

  const removeItem = useCallback(
    (cartKey: string) => {
      rotateIdempotencyKey();
      setItems((prev) => prev.filter((item) => item.cart_key !== cartKey));
    },
    [rotateIdempotencyKey]
  );

  const clearCart = useCallback(() => {
    setItems([]);
    setDiscountType('amount');
    setDiscountValue(0);
    setPaymentMethod('cash');
    setNote('');
    rotateIdempotencyKey();
  }, [rotateIdempotencyKey]);

  const totals = useMemo(
    () => calculateCartTotals(items, discountType, discountValue),
    [items, discountType, discountValue]
  );

  const itemValidationError = useMemo(() => {
    for (const item of items) {
      const err = validateItemUnitPrice(item, role);
      if (err) return err;
    }
    return null;
  }, [items, role]);

  const handleSetDiscountType = useCallback(
    (nextType: DiscountType) => {
      rotateIdempotencyKey();
      setDiscountType(nextType);
      setDiscountValue(0);
    },
    [rotateIdempotencyKey]
  );

  const handleSetDiscountValue = useCallback(
    (val: number) => {
      rotateIdempotencyKey();
      setDiscountValue(Math.max(0, val));
    },
    [rotateIdempotencyKey]
  );

  const handleSetPaymentMethod = useCallback(
    (method: PaymentMethod) => {
      rotateIdempotencyKey();
      setPaymentMethod(method);
    },
    [rotateIdempotencyKey]
  );

  const checkout = useCallback(async (): Promise<CheckoutResult> => {
    if (inFlightRef.current) {
      throw new Error('Đơn hàng đang được xử lý, vui lòng chờ trong giây lát.');
    }
    if (items.length === 0) {
      throw new Error('Giỏ hàng đang trống. Vui lòng chọn ít nhất một dịch vụ.');
    }
    if (itemValidationError) {
      throw new Error(itemValidationError);
    }
    if (totals.discountError) {
      throw new Error(totals.discountError);
    }

    inFlightRef.current = true;
    setSubmitting(true);

    try {
      const result = await submitPosOrder({
        items: items.map((item) => ({
          item_id: item.item_id,
          item_type: item.item_type,
          quantity: item.quantity,
          unit_price: item.unit_price,
        })),
        payment_method: paymentMethod,
        discount_type: discountType,
        discount_value: discountValue,
        note: note.trim(),
        idempotency_key: idempotencyKeyRef.current,
      });

      clearCart();
      return result;
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }, [
    clearCart,
    discountType,
    discountValue,
    itemValidationError,
    items,
    note,
    paymentMethod,
    totals.discountError,
  ]);

  return {
    items,
    totals,
    itemValidationError,
    discountType,
    discountValue,
    paymentMethod,
    note,
    submitting,
    setDiscountType: handleSetDiscountType,
    setDiscountValue: handleSetDiscountValue,
    setPaymentMethod: handleSetPaymentMethod,
    setNote,
    addService,
    addCombo,
    updateQuantity,
    updateItemPrice,
    removeItem,
    clearCart,
    checkout,
  };
}
