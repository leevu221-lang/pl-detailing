import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import {
  getFirebaseAuth,
  getFirebaseConfig,
  getFirebaseDb,
  getFirebaseStorage,
} from '@/lib/firebase';
import type { AuditLog, Profile, StoreSettings, UserRole } from '@/types/database';
import { cachedFetch, invalidateSettingsCaches } from '@/utils/dataCache';
import { generateIdempotencyKey } from '@/utils/pricing';

const SETTINGS_TTL_MS = 10 * 60 * 1000;
const AUDIT_TTL_MS = 2 * 60 * 1000;

async function getAdminActorName(): Promise<{ uid: string; name: string }> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Phiên đăng nhập không hợp lệ.');
  const snap = await getDoc(doc(db, 'profiles', uid));
  const name = snap.exists() ? String(snap.data()?.full_name || 'Quản trị viên') : 'Quản trị viên';
  return { uid, name };
}

async function appendAuditLog(
  action: string,
  tableName: string,
  recordId: string | null,
  description: string
) {
  try {
    const db = getFirebaseDb();
    const actor = await getAdminActorName();
    const logId = generateIdempotencyKey();
    await setDoc(doc(db, 'audit_logs', logId), {
      id: logId,
      user_id: actor.uid,
      actor_name: actor.name,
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

export async function fetchStoreSettings(forceServer = false): Promise<StoreSettings | null> {
  return cachedFetch(
    'settings:store',
    SETTINGS_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const ref = doc(db, 'store_settings', 'main');
      if (!forceServer) {
        try {
          const cached = await getDocFromCache(ref);
          if (cached.exists()) return { id: cached.id, ...cached.data() } as StoreSettings;
        } catch {
          // Cache miss — fetch from server
        }
      }
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      return { id: snap.id, ...snap.data() } as StoreSettings;
    },
    forceServer
  );
}

export async function saveStoreSettings(
  _id: string | null,
  input: Pick<
    StoreSettings,
    | 'store_name'
    | 'address'
    | 'phone'
    | 'logo_url'
    | 'invoice_footer'
    | 'bank_code'
    | 'bank_account_number'
    | 'bank_account_name'
  >
): Promise<StoreSettings> {
  const db = getFirebaseDb();
  const now = new Date().toISOString();
  const payload = {
    store_name: input.store_name.trim() || 'PL DETAILING',
    address: input.address.trim(),
    phone: input.phone.trim(),
    logo_url: input.logo_url || null,
    invoice_footer: input.invoice_footer.trim() || 'Cảm ơn quý khách!',
    bank_code: (input.bank_code ?? '').trim().toUpperCase(),
    bank_account_number: (input.bank_account_number ?? '').trim().replace(/\s+/g, ''),
    bank_account_name: (input.bank_account_name ?? '').trim().toUpperCase(),
    updated_at: now,
  };

  await setDoc(doc(db, 'store_settings', 'main'), payload);
  invalidateSettingsCaches();
  await appendAuditLog(
    'update_store_settings',
    'store_settings',
    'main',
    `Cập nhật thông tin cửa hàng "${payload.store_name}"${
      payload.bank_code && payload.bank_account_number
        ? ` (QR ${payload.bank_code} - ${payload.bank_account_number})`
        : ''
    }`
  );

  return { id: 'main', ...payload };
}

/**
 * Resize image to crisp compact WebP/PNG data URL (fallback if Firebase Storage isn't enabled on Spark tier)
 */
async function compressLogoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh logo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/webp', 0.85);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadStoreLogo(file: File): Promise<string> {
  try {
    const storage = getFirebaseStorage();
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(ext) ? ext : 'png';
    const fileRef = storageRef(storage, `store-assets/logo-${Date.now()}.${safeExt}`);
    await uploadBytes(fileRef, file, { contentType: file.type });
    return await getDownloadURL(fileRef);
  } catch {
    // Graceful fallback for Firebase Spark projects without Cloud Storage bucket activated
    return await compressLogoToDataUrl(file);
  }
}

// ============================================================================
// STAFF MANAGEMENT
// ============================================================================
export async function fetchStaffList(forceRefresh = false): Promise<Profile[]> {
  return cachedFetch(
    'staff:list',
    SETTINGS_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const snap = await getDocs(query(collection(db, 'profiles'), orderBy('created_at', 'asc')));
      const list = snap.docs.map((d) => d.data() as Profile);
      return list.sort((a, b) => {
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
        return a.created_at.localeCompare(b.created_at);
      });
    },
    forceRefresh
  );
}

/**
 * Create a new Firebase Auth staff user cleanly via a temporary secondary FirebaseApp
 * so the Admin stays signed in and no Service Account key is ever exposed to the browser!
 */
export async function createStaffAccount(input: {
  full_name: string;
  email: string;
  username: string;
  password: string;
  role: UserRole;
}): Promise<Profile> {
  const db = getFirebaseDb();
  const email = input.email.trim().toLowerCase();
  const username = input.username.trim().toLowerCase() || null;
  const fullName = input.full_name.trim();

  if (!fullName) throw new Error('Họ tên nhân viên không được để trống.');
  if (!email.includes('@')) throw new Error('Email nhân viên không hợp lệ.');
  if (input.password.length < 6) throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');

  if (username) {
    const existingLookup = await getDoc(doc(db, 'username_lookup', username));
    if (existingLookup.exists()) {
      throw new Error(`Tên đăng nhập "${username}" đã được sử dụng.`);
    }
  }

  const secondaryName = `staff-creator-${Date.now()}`;
  const secondaryApp = initializeApp(getFirebaseConfig(), secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  let newUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
    newUid = cred.user.uid;
    await signOut(secondaryAuth);
  } finally {
    await deleteApp(secondaryApp);
  }

  const now = new Date().toISOString();
  const actor = await getAdminActorName();
  const newProfile: Profile = {
    id: newUid,
    user_id: newUid,
    full_name: fullName,
    email,
    username,
    role: input.role,
    is_active: true,
    created_at: now,
    updated_at: now,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'profiles', newUid), newProfile);
  if (username) {
    batch.set(doc(db, 'username_lookup', username), {
      email,
      user_id: newUid,
    });
  }
  const logId = generateIdempotencyKey();
  batch.set(doc(db, 'audit_logs', logId), {
    id: logId,
    user_id: actor.uid,
    actor_name: actor.name,
    action: 'create_staff',
    table_name: 'profiles',
    record_id: newUid,
    description: `Tạo tài khoản nhân viên "${fullName}" (${email}) với vai trò ${input.role}`,
    created_at: now,
  });
  await batch.commit();
  invalidateSettingsCaches();

  return newProfile;
}

export async function updateStaffAccount(input: {
  profile_id: string;
  full_name: string;
  username: string;
  role: UserRole;
  is_active: boolean;
}): Promise<Profile> {
  const db = getFirebaseDb();
  const profileRef = doc(db, 'profiles', input.profile_id);
  const oldSnap = await getDoc(profileRef);
  if (!oldSnap.exists()) throw new Error('Không tìm thấy hồ sơ nhân viên.');
  const oldProfile = oldSnap.data() as Profile;

  const cleanName = input.full_name.trim();
  const cleanUsername = input.username.trim().toLowerCase() || null;

  if (!cleanName) throw new Error('Họ tên nhân viên không được để trống.');

  // Guard: ensure at least 1 active admin remains
  if (oldProfile.role === 'admin' && (input.role !== 'admin' || !input.is_active)) {
    const allStaff = await fetchStaffList();
    const otherActiveAdmins = allStaff.filter(
      (p) => p.id !== oldProfile.id && p.role === 'admin' && p.is_active
    );
    if (otherActiveAdmins.length === 0) {
      throw new Error('Hệ thống phải giữ lại ít nhất một tài khoản Quản trị viên (Admin) đang hoạt động.');
    }
  }

  if (cleanUsername && cleanUsername !== oldProfile.username) {
    const lookupSnap = await getDoc(doc(db, 'username_lookup', cleanUsername));
    if (lookupSnap.exists() && lookupSnap.data()?.user_id !== oldProfile.user_id) {
      throw new Error(`Tên đăng nhập "${cleanUsername}" đã được sử dụng.`);
    }
  }

  const now = new Date().toISOString();
  const actor = await getAdminActorName();
  const updated: Profile = {
    ...oldProfile,
    full_name: cleanName,
    username: cleanUsername,
    role: input.role,
    is_active: input.is_active,
    updated_at: now,
  };

  const batch = writeBatch(db);
  batch.update(profileRef, {
    full_name: cleanName,
    username: cleanUsername,
    role: input.role,
    is_active: input.is_active,
    updated_at: now,
  });

  if (oldProfile.username && oldProfile.username !== cleanUsername) {
    batch.delete(doc(db, 'username_lookup', oldProfile.username));
  }
  if (cleanUsername && oldProfile.email) {
    batch.set(doc(db, 'username_lookup', cleanUsername), {
      email: oldProfile.email,
      user_id: oldProfile.user_id,
    });
  }

  const logId = generateIdempotencyKey();
  batch.set(doc(db, 'audit_logs', logId), {
    id: logId,
    user_id: actor.uid,
    actor_name: actor.name,
    action: 'update_staff',
    table_name: 'profiles',
    record_id: oldProfile.id,
    description: `Cập nhật nhân viên "${cleanName}": vai trò ${oldProfile.role} -> ${input.role}, trạng thái ${
      oldProfile.is_active ? 'Hoạt động' : 'Khóa'
    } -> ${input.is_active ? 'Hoạt động' : 'Khóa'}`,
    created_at: now,
  });

  await batch.commit();
  invalidateSettingsCaches();
  return updated;
}

export async function sendStaffPasswordResetEmail(email: string, fullName: string): Promise<void> {
  if (!email || !email.includes('@')) {
    throw new Error('Tài khoản nhân viên chưa có email hợp lệ để gửi liên kết đặt lại mật khẩu.');
  }
  const auth = getFirebaseAuth();
  await sendPasswordResetEmail(auth, email);
  await appendAuditLog(
    'reset_staff_password',
    'profiles',
    null,
    `Gửi email đặt lại mật khẩu cho "${fullName}" (${email})`
  );
}

// ============================================================================
// AUDIT LOGS & DATA EXPORT BACKUP
// ============================================================================
export async function fetchAuditLogs(maxRows = 120, forceRefresh = false): Promise<AuditLog[]> {
  return cachedFetch(
    `audit:logs:${maxRows}`,
    AUDIT_TTL_MS,
    async () => {
      const db = getFirebaseDb();
      const snap = await getDocs(
        query(collection(db, 'audit_logs'), orderBy('created_at', 'desc'), limit(maxRows))
      );
      return snap.docs.map((d) => ({
        ...(d.data() as AuditLog),
        id: d.id,
      }));
    },
    forceRefresh
  );
}

export async function exportBusinessSnapshot(): Promise<Record<string, unknown>> {
  const db = getFirebaseDb();
  const [
    categoriesSnap,
    servicesSnap,
    combosSnap,
    comboItemsSnap,
    ordersSnap,
    dailyClosingsSnap,
    storeSnap,
    productsSnap,
    receiptsSnap,
    issuesSnap,
    cashTxSnap,
    openingBalanceSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'categories'), orderBy('sort_order', 'asc'))),
    getDocs(query(collection(db, 'services'), orderBy('created_at', 'asc'))),
    getDocs(query(collection(db, 'combos'), orderBy('price', 'asc'))),
    getDocs(collection(db, 'combo_items')),
    getDocs(query(collection(db, 'orders'), orderBy('created_at', 'desc'), limit(5000))),
    getDocs(query(collection(db, 'daily_closings'), orderBy('closing_date', 'desc'))),
    getDoc(doc(db, 'store_settings', 'main')),
    getDocs(query(collection(db, 'pl_products'), orderBy('created_at', 'asc'))),
    getDocs(query(collection(db, 'pl_stock_receipts'), orderBy('receipt_date', 'desc'), limit(2000))),
    getDocs(query(collection(db, 'pl_stock_issues'), orderBy('issue_date', 'desc'), limit(2000))),
    getDocs(
      query(collection(db, 'pl_cash_transactions'), orderBy('transaction_date', 'desc'), limit(5000))
    ),
    getDoc(doc(db, 'pl_finance_settings', 'opening_balances')),
  ]);

  return {
    exported_at: new Date().toISOString(),
    app: 'PL DETAILING',
    backend: 'Firebase Cloud Firestore',
    store_settings: storeSnap.exists() ? { id: storeSnap.id, ...storeSnap.data() } : null,
    categories: categoriesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    services: servicesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    combos: combosSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    combo_items: comboItemsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    orders: ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    daily_closings: dailyClosingsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    pl_finance_opening_balance: openingBalanceSnap.exists() ? openingBalanceSnap.data() : null,
    pl_products: productsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    pl_stock_receipts: receiptsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    pl_stock_issues: issuesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    pl_cash_transactions: cashTxSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
}
