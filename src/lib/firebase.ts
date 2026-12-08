import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() ?? '',
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() ?? '',
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim() ?? '',
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim() ?? '',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim() ?? '',
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim() ?? '',
};

const databaseId =
  (import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined)?.trim() || '(default)';

export const AUTH_USERNAME_DOMAIN =
  (import.meta.env.VITE_AUTH_USERNAME_DOMAIN as string | undefined)?.trim() || 'pldetailing.vn';

export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  Boolean(firebaseConfig.projectId) &&
  Boolean(firebaseConfig.appId) &&
  !firebaseConfig.projectId.includes('your-project-id');

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(appInstance);
  try {
    dbInstance = initializeFirestore(
      appInstance,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId && databaseId !== '(default)' ? databaseId : undefined
    );
  } catch {
    dbInstance =
      databaseId && databaseId !== '(default)'
        ? getFirestore(appInstance, databaseId)
        : getFirestore(appInstance);
  }
  storageInstance = getStorage(appInstance);
}

export function getFirebaseConfig() {
  return firebaseConfig;
}

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    throw new Error('Chưa cấu hình kết nối Firebase (.env).');
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    throw new Error('Chưa cấu hình Firebase Auth.');
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore {
  if (!dbInstance) {
    throw new Error('Chưa cấu hình Cloud Firestore.');
  }
  return dbInstance;
}

export function getFirebaseStorage(): FirebaseStorage {
  if (!storageInstance) {
    throw new Error('Chưa cấu hình Firebase Storage.');
  }
  return storageInstance;
}

/**
 * Translate Firebase Auth & Firestore errors into clear Vietnamese user messages
 */
export function formatBackendError(
  error: unknown,
  fallback = 'Đã xảy ra lỗi. Vui lòng thử lại.'
): string {
  if (!error) return fallback;

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  const raw =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message: unknown }).message)
          : fallback;

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Email / tên đăng nhập hoặc mật khẩu không chính xác.';
    case 'auth/email-already-in-use':
      return 'Email này đã được đăng ký cho một tài khoản khác.';
    case 'auth/weak-password':
      return 'Mật khẩu quá yếu (yêu cầu tối thiểu 6 ký tự).';
    case 'auth/too-many-requests':
      return 'Thao tác quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.';
    case 'auth/network-request-failed':
      return 'Mất kết nối mạng tới máy chủ Firebase. Vui lòng kiểm tra Internet.';
    case 'permission-denied':
      return 'Bạn không có quyền thực hiện thao tác này (đã được bảo vệ bởi Firestore Security Rules).';
    case 'unavailable':
      return 'Kết nối tới Cloud Firestore tạm gián đoạn. Vui lòng thử lại.';
    case 'failed-precondition':
      return raw.includes('index')
        ? 'Chỉ mục Cloud Firestore đang được khởi tạo. Vui lòng đợi 1–2 phút và thử lại.'
        : raw || fallback;
    default:
      if (raw.toLowerCase().includes('missing or insufficient permissions')) {
        return 'Bạn không có quyền thực hiện thao tác này.';
      }
      return raw || fallback;
  }
}
