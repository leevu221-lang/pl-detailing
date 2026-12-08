import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromCache,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import { seedInitialCatalogIfEmpty } from '@/services/seedService';
import type { Category, Combo, ComboItem, Service } from '@/types/database';
import { cachedFetch, invalidateCatalogCaches } from '@/utils/dataCache';
import { generateIdempotencyKey } from '@/utils/pricing';

const CATALOG_TTL_MS = 10 * 60 * 1000; // 10 phút — bảng giá ít thay đổi, tự xóa cache ngay khi Admin sửa

async function getDocsCacheFirst(q: Query, forceServer: boolean): Promise<QuerySnapshot> {
  if (!forceServer) {
    try {
      const cached = await getDocsFromCache(q);
      if (!cached.empty) return cached;
    } catch {
      // Cache miss — fallback to server
    }
  }
  return getDocs(q);
}

async function writeAuditLog(
  action: string,
  tableName: string,
  recordId: string | null,
  description: string
) {
  try {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const logId = generateIdempotencyKey();
    await setDoc(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: uid,
      actor_name: auth.currentUser?.email || 'Quản trị viên',
      action,
      table_name: tableName,
      record_id: recordId,
      description,
      created_at: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

export interface CatalogBundle {
  categories: Category[];
  services: Service[];
  combos: Combo[];
}

function hydrateCombos(rawCombos: Combo[], allServices: Service[]): Combo[] {
  const serviceMap = new Map(allServices.map((s) => [s.id, s]));
  return rawCombos.map((cb) => ({
    ...cb,
    price: Number(cb.price),
    combo_items: (cb.combo_items ?? []).map((ci) => {
      const matched = serviceMap.get(ci.service_id);
      return {
        ...ci,
        quantity: Number(ci.quantity),
        service: matched
          ? {
              id: matched.id,
              name: matched.name,
              price: matched.price,
              is_active: matched.is_active,
            }
          : ci.service,
      };
    }),
  }));
}

export async function fetchActiveCatalog(forceServer = false): Promise<CatalogBundle> {
  return cachedFetch(
    'catalog:active',
    CATALOG_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const catQ = query(
        collection(db, 'categories'),
        where('is_active', '==', true),
        orderBy('sort_order', 'asc'),
        orderBy('name', 'asc')
      );
      const srvQ = query(
        collection(db, 'services'),
        where('is_active', '==', true),
        orderBy('created_at', 'asc')
      );
      const comboQ = query(
        collection(db, 'combos'),
        where('is_active', '==', true),
        orderBy('price', 'asc')
      );

      let [catSnap, srvSnap, comboSnap] = await Promise.all([
        getDocsCacheFirst(catQ, forceServer),
        getDocsCacheFirst(srvQ, forceServer),
        getDocsCacheFirst(comboQ, forceServer),
      ]);

      // Safety net: if brand-new database has 0 categories on server, seed once
      if (catSnap.empty) {
        await seedInitialCatalogIfEmpty();
        [catSnap, srvSnap, comboSnap] = await Promise.all([
          getDocs(catQ),
          getDocs(srvQ),
          getDocs(comboQ),
        ]);
      }

      const categories = catSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Category[];

      const services = srvSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          price: Number(data.price),
          min_price: data.min_price != null ? Number(data.min_price) : null,
          max_price: data.max_price != null ? Number(data.max_price) : null,
        } as Service;
      });

      const rawCombos = comboSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Combo[];

      return {
        categories,
        services,
        combos: hydrateCombos(rawCombos, services),
      };
    },
    forceServer
  );
}

export async function fetchAllCatalogForAdmin(forceServer = false): Promise<CatalogBundle> {
  return cachedFetch(
    'catalog:admin',
    CATALOG_TTL_MS,
    async () => {
      const db = getFirebaseDb();

      const [catSnap, srvSnap, comboSnap] = await Promise.all([
        getDocs(query(collection(db, 'categories'), orderBy('sort_order', 'asc'))),
        getDocs(query(collection(db, 'services'), orderBy('created_at', 'asc'))),
        getDocs(query(collection(db, 'combos'), orderBy('price', 'asc'))),
      ]);

      const categories = catSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Category)
        .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));

      const catMap = new Map(categories.map((c) => [c.id, c]));

      const services = srvSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          price: Number(data.price),
          min_price: data.min_price != null ? Number(data.min_price) : null,
          max_price: data.max_price != null ? Number(data.max_price) : null,
          category: catMap.get(data.category_id as string),
        } as Service;
      });

      const rawCombos = comboSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Combo[];

      return {
        categories,
        services,
        combos: hydrateCombos(rawCombos, services),
      };
    },
    forceServer
  );
}

// ============================================================================
// CATEGORIES CRUD
// ============================================================================
export async function createCategory(input: {
  name: string;
  icon_key: string;
  sort_order: number;
  is_active: boolean;
}): Promise<Category> {
  const db = getFirebaseDb();
  const ref = doc(collection(db, 'categories'));
  const now = new Date().toISOString();
  const payload = {
    name: input.name.trim(),
    icon_key: input.icon_key,
    is_combo_category: false,
    sort_order: Math.round(input.sort_order),
    is_active: input.is_active,
    created_at: now,
    updated_at: now,
  };
  await setDoc(ref, payload);
  invalidateCatalogCaches();
  await writeAuditLog('create_category', 'categories', ref.id, `Thêm danh mục "${payload.name}"`);
  return { id: ref.id, ...payload };
}

export async function updateCategory(
  id: string,
  input: Partial<Pick<Category, 'name' | 'icon_key' | 'sort_order' | 'is_active'>>
): Promise<void> {
  const db = getFirebaseDb();
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.icon_key !== undefined) payload.icon_key = input.icon_key;
  if (input.sort_order !== undefined) payload.sort_order = Math.round(input.sort_order);
  if (input.is_active !== undefined) payload.is_active = input.is_active;

  await updateDoc(doc(db, 'categories', id), payload);
  invalidateCatalogCaches();
  await writeAuditLog(
    'update_category',
    'categories',
    id,
    `Cập nhật danh mục ${input.name ? `"${input.name.trim()}"` : id}`
  );
}

export async function deleteCategory(id: string, name: string): Promise<void> {
  const db = getFirebaseDb();
  const linked = await getDocs(query(collection(db, 'services'), where('category_id', '==', id)));
  if (!linked.empty) {
    throw new Error(
      `Không thể xóa danh mục "${name}" vì vẫn còn ${linked.size} dịch vụ thuộc danh mục này.`
    );
  }
  await deleteDoc(doc(db, 'categories', id));
  invalidateCatalogCaches();
  await writeAuditLog('delete_category', 'categories', id, `Xóa danh mục "${name}"`);
}

// ============================================================================
// SERVICES CRUD
// ============================================================================
export interface ServiceInput {
  category_id: string;
  name: string;
  description: string;
  is_variable_price: boolean;
  price: number;
  min_price: number | null;
  max_price: number | null;
  is_active: boolean;
}

export async function createService(input: ServiceInput): Promise<Service> {
  const db = getFirebaseDb();
  const ref = doc(collection(db, 'services'));
  const now = new Date().toISOString();
  const payload = {
    category_id: input.category_id,
    name: input.name.trim(),
    description: input.description.trim() || null,
    is_variable_price: input.is_variable_price,
    price: input.is_variable_price ? (input.min_price ?? input.price) : input.price,
    min_price: input.is_variable_price ? input.min_price : null,
    max_price: input.is_variable_price ? input.max_price : null,
    is_active: input.is_active,
    created_at: now,
    updated_at: now,
  };
  await setDoc(ref, payload);
  invalidateCatalogCaches();
  await writeAuditLog('create_service', 'services', ref.id, `Thêm dịch vụ "${payload.name}"`);
  return { id: ref.id, ...payload };
}

export async function updateService(id: string, input: Partial<ServiceInput>): Promise<void> {
  const db = getFirebaseDb();
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (input.category_id !== undefined) payload.category_id = input.category_id;
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.description !== undefined) payload.description = input.description.trim() || null;
  if (input.is_active !== undefined) payload.is_active = input.is_active;
  if (input.is_variable_price !== undefined) {
    payload.is_variable_price = input.is_variable_price;
    if (input.is_variable_price) {
      payload.min_price = input.min_price ?? 0;
      payload.max_price = input.max_price ?? 0;
      payload.price = input.min_price ?? input.price ?? 0;
    } else {
      payload.price = input.price ?? 0;
      payload.min_price = null;
      payload.max_price = null;
    }
  } else if (input.price !== undefined) {
    payload.price = input.price;
  }

  await updateDoc(doc(db, 'services', id), payload);
  invalidateCatalogCaches();
  await writeAuditLog(
    'update_service',
    'services',
    id,
    `Cập nhật dịch vụ ${input.name ? `"${input.name.trim()}"` : id}`
  );
}

export async function deleteService(id: string, name: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, 'services', id));
  invalidateCatalogCaches();
  await writeAuditLog('delete_service', 'services', id, `Xóa dịch vụ "${name}"`);
}

// ============================================================================
// COMBOS CRUD + NORMALIZED COMBO_ITEMS SYNC
// ============================================================================
export interface ComboInput {
  name: string;
  description: string;
  price: number;
  is_active: boolean;
  items: Array<{ service_id: string; quantity: number }>;
}

export async function createCombo(input: ComboInput): Promise<Combo> {
  const db = getFirebaseDb();
  const ref = doc(collection(db, 'combos'));
  const now = new Date().toISOString();

  const comboItemsList: ComboItem[] = input.items.map((it) => ({
    id: `${ref.id}_${it.service_id}`,
    combo_id: ref.id,
    service_id: it.service_id,
    quantity: Math.max(1, Math.round(it.quantity)),
  }));

  const payload = {
    name: input.name.trim(),
    description: input.description.trim() || null,
    price: input.price,
    is_active: input.is_active,
    combo_items: comboItemsList,
    created_at: now,
    updated_at: now,
  };

  const batch = writeBatch(db);
  batch.set(ref, payload);
  for (const ci of comboItemsList) {
    batch.set(doc(db, 'combo_items', ci.id), {
      combo_id: ci.combo_id,
      service_id: ci.service_id,
      quantity: ci.quantity,
    });
  }
  await batch.commit();
  invalidateCatalogCaches();

  await writeAuditLog('create_combo', 'combos', ref.id, `Thêm combo "${payload.name}" (${input.price}đ)`);
  return { id: ref.id, ...payload };
}

export async function updateCombo(id: string, input: Partial<ComboInput>): Promise<void> {
  const db = getFirebaseDb();
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = { updated_at: now };

  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.description !== undefined) payload.description = input.description.trim() || null;
  if (input.price !== undefined) payload.price = input.price;
  if (input.is_active !== undefined) payload.is_active = input.is_active;

  const batch = writeBatch(db);

  if (input.items !== undefined) {
    const comboItemsList: ComboItem[] = input.items.map((it) => ({
      id: `${id}_${it.service_id}`,
      combo_id: id,
      service_id: it.service_id,
      quantity: Math.max(1, Math.round(it.quantity)),
    }));
    payload.combo_items = comboItemsList;

    const existingSnap = await getDocs(
      query(collection(db, 'combo_items'), where('combo_id', '==', id))
    );
    existingSnap.forEach((d) => batch.delete(d.ref));

    for (const ci of comboItemsList) {
      batch.set(doc(db, 'combo_items', ci.id), {
        combo_id: ci.combo_id,
        service_id: ci.service_id,
        quantity: ci.quantity,
      });
    }
  }

  batch.update(doc(db, 'combos', id), payload);
  await batch.commit();
  invalidateCatalogCaches();

  await writeAuditLog(
    'update_combo',
    'combos',
    id,
    `Cập nhật combo ${input.name ? `"${input.name.trim()}"` : id}`
  );
}

export async function deleteCombo(id: string, name: string): Promise<void> {
  const db = getFirebaseDb();
  const existingSnap = await getDocs(
    query(collection(db, 'combo_items'), where('combo_id', '==', id))
  );
  const batch = writeBatch(db);
  existingSnap.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'combos', id));
  await batch.commit();
  invalidateCatalogCaches();

  await writeAuditLog('delete_combo', 'combos', id, `Xóa combo "${name}"`);
}
