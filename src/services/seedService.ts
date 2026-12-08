import { collection, doc, getDocs, limit, query, writeBatch } from 'firebase/firestore';
import { getFirebaseDb } from '@/lib/firebase';

/**
 * Seed initial PL DETAILING store settings, 4 categories, 14 exact services, and 4 combos
 * directly into Cloud Firestore on first Admin initialization (idempotent — never overwrites).
 */
export async function seedInitialCatalogIfEmpty(): Promise<void> {
  const db = getFirebaseDb();
  const existingCats = await getDocs(query(collection(db, 'categories'), limit(1)));
  if (!existingCats.empty) {
    return;
  }

  const now = new Date().toISOString();
  const batch = writeBatch(db);

  // 1. Store settings singleton
  batch.set(doc(db, 'store_settings', 'main'), {
    store_name: 'PL DETAILING',
    address: '',
    phone: '',
    logo_url: null,
    invoice_footer: 'Cảm ơn quý khách đã sử dụng dịch vụ tại PL DETAILING!',
    bank_code: '',
    bank_account_number: '',
    bank_account_name: '',
    updated_at: now,
  });

  // 2. Categories (4 core categories)
  const catWashRef = doc(db, 'categories', 'cat-goi-rua');
  const catCareRef = doc(db, 'categories', 'cat-goi-duong');
  const catCleanRef = doc(db, 'categories', 'cat-ve-sinh-them');
  const catComboRef = doc(db, 'categories', 'cat-combo-dich-vu');

  batch.set(catWashRef, {
    name: 'Gói rửa',
    icon_key: 'wash',
    is_combo_category: false,
    sort_order: 1,
    is_active: true,
    created_at: now,
    updated_at: now,
  });
  batch.set(catCareRef, {
    name: 'Gói dưỡng',
    icon_key: 'care',
    is_combo_category: false,
    sort_order: 2,
    is_active: true,
    created_at: now,
    updated_at: now,
  });
  batch.set(catCleanRef, {
    name: 'Vệ sinh thêm',
    icon_key: 'clean',
    is_combo_category: false,
    sort_order: 3,
    is_active: true,
    created_at: now,
    updated_at: now,
  });
  batch.set(catComboRef, {
    name: 'Combo dịch vụ',
    icon_key: 'combo',
    is_combo_category: true,
    sort_order: 4,
    is_active: true,
    created_at: now,
    updated_at: now,
  });

  // 3. Services — exact PL DETAILING price list
  const initialServices: Array<{
    id: string;
    category_id: string;
    name: string;
    description: string | null;
    price: number;
    min_price: number | null;
    max_price: number | null;
    is_variable_price: boolean;
  }> = [
    // 1. Gói rửa
    {
      id: 'srv-rua-co-ban',
      category_id: catWashRef.id,
      name: 'Rửa cơ bản',
      description: null,
      price: 35000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-rua-chi-tiet',
      category_id: catWashRef.id,
      name: 'Rửa chi tiết',
      description: null,
      price: 45000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },

    // 2. Gói dưỡng
    {
      id: 'srv-duong-bong',
      category_id: catCareRef.id,
      name: 'Dưỡng bóng',
      description: null,
      price: 15000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-duong-nham',
      category_id: catCareRef.id,
      name: 'Dưỡng nhám',
      description: null,
      price: 15000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-duong-lop',
      category_id: catCareRef.id,
      name: 'Dưỡng lốp',
      description: null,
      price: 10000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-phu-nano',
      category_id: catCareRef.id,
      name: 'Phủ nano',
      description: null,
      price: 15000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-duong-dan-chan',
      category_id: catCareRef.id,
      name: 'Dưỡng dàn chân',
      description: null,
      price: 15000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-xoa-xuoc-co-ban',
      category_id: catCareRef.id,
      name: 'Xóa xước cơ bản',
      description: null,
      price: 50000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-danh-bong-co-ban',
      category_id: catCareRef.id,
      name: 'Đánh bóng cơ bản',
      description: null,
      price: 200000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-danh-bong-chuyen-sau',
      category_id: catCareRef.id,
      name: 'Đánh bóng chuyên sâu',
      description: null,
      price: 500000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },

    // 3. Vệ sinh thêm
    {
      id: 'srv-vs-khoang-may',
      category_id: catCleanRef.id,
      name: 'Vệ sinh khoang máy + dưỡng',
      description: null,
      price: 100000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
    {
      id: 'srv-vs-nhong-sen-dia',
      category_id: catCleanRef.id,
      name: 'Vệ sinh nhông sên dĩa + dưỡng',
      description: 'Giá tùy tình trạng thực tế (35.000đ – 60.000đ)',
      price: 35000,
      min_price: 35000,
      max_price: 60000,
      is_variable_price: true,
    },
    {
      id: 'srv-tay-nhua-duong',
      category_id: catCleanRef.id,
      name: 'Tẩy nhựa đường',
      description: 'Giá tùy mức độ bám nhựa đường (25.000đ – 80.000đ)',
      price: 25000,
      min_price: 25000,
      max_price: 80000,
      is_variable_price: true,
    },
    {
      id: 'srv-vs-noi',
      category_id: catCleanRef.id,
      name: 'Vệ sinh nồi',
      description: null,
      price: 100000,
      min_price: null,
      max_price: null,
      is_variable_price: false,
    },
  ];

  initialServices.forEach((srv, idx) => {
    const ts = new Date(Date.now() + idx * 10).toISOString();
    batch.set(doc(db, 'services', srv.id), {
      category_id: srv.category_id,
      name: srv.name,
      description: srv.description,
      price: srv.price,
      min_price: srv.min_price,
      max_price: srv.max_price,
      is_variable_price: srv.is_variable_price,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    });
  });

  // 4. Combos (exact names & prices — admin edits component services in Settings)
  const initialCombos = [
    { id: 'combo-1', name: 'Combo 1', price: 70000 },
    { id: 'combo-2', name: 'Combo 2', price: 100000 },
    { id: 'combo-3', name: 'Combo 3', price: 200000 },
    { id: 'combo-4', name: 'Combo 4', price: 600000 },
  ];

  initialCombos.forEach((cb, idx) => {
    const ts = new Date(Date.now() + idx * 10).toISOString();
    batch.set(doc(db, 'combos', cb.id), {
      name: cb.name,
      description: null,
      price: cb.price,
      is_active: true,
      combo_items: [],
      created_at: ts,
      updated_at: ts,
    });
  });

  await batch.commit();
}
