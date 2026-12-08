import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromCache,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { AUTH_USERNAME_DOMAIN, getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import { seedInitialCatalogIfEmpty } from '@/services/seedService';
import type { Profile } from '@/types/database';
import { invalidateSettingsCaches } from '@/utils/dataCache';

// Serialize concurrent direct-access initializations so onAuthStateChanged never races setDoc(profiles/{uid})
let directSessionPromise: Promise<Profile> | null = null;

export async function checkSystemInitialized(): Promise<boolean> {
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, 'system_meta', 'initialized'));
  return snap.exists() && snap.data()?.initialized === true;
}

/**
 * Direct zero-login entry via Firebase Anonymous Authentication:
 * - Deduplicates concurrent calls via `directSessionPromise`
 * - Ensures `profiles/{uid}` is committed on Firestore server BEFORE returning
 * - Uses cache-first read only for already-synced returning sessions
 */
export async function ensureDirectAccessSession(): Promise<Profile> {
  if (directSessionPromise) {
    return directSessionPromise;
  }

  directSessionPromise = (async () => {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();

    let currentUser = auth.currentUser;
    if (!currentUser) {
      const cred = await signInAnonymously(auth);
      currentUser = cred.user;
    }

    const uid = currentUser.uid;
    const profileRef = doc(db, 'profiles', uid);

    // Check server-backed profile first unless already confirmed in local cache without pending writes
    let profile: Profile | null = null;
    try {
      const cachedSnap = await getDocFromCache(profileRef);
      if (cachedSnap.exists() && !cachedSnap.metadata.hasPendingWrites) {
        profile = cachedSnap.data() as Profile;
      }
    } catch {
      // Cache miss — fetch from Firestore server below
    }

    if (!profile) {
      const existingSnap = await getDoc(profileRef);
      if (existingSnap.exists()) {
        profile = existingSnap.data() as Profile;
      } else {
        const now = new Date().toISOString();
        profile = {
          id: uid,
          user_id: uid,
          full_name: 'Quản lý PL DETAILING',
          email: currentUser.email ?? null,
          username: null,
          role: 'admin',
          is_active: true,
          created_at: now,
          updated_at: now,
        };
        // Await full server acknowledgement before exposing profile to UI/CatalogProvider
        await setDoc(profileRef, profile);
        await seedInitialCatalogIfEmpty();
      }
    }

    return profile;
  })().finally(() => {
    directSessionPromise = null;
  });

  return directSessionPromise;
}

export async function updateCurrentOperatorName(userId: string, fullName: string): Promise<void> {
  const db = getFirebaseDb();
  const cleanName = fullName.trim();
  if (!cleanName) throw new Error('Tên hiển thị không được để trống.');
  await updateDoc(doc(db, 'profiles', userId), {
    full_name: cleanName,
    updated_at: new Date().toISOString(),
  });
  invalidateSettingsCaches();
}

export async function bootstrapFirstAdmin(input: {
  full_name: string;
  email: string;
  username: string;
  password: string;
}): Promise<Profile> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();

  const email = input.email.trim().toLowerCase();
  const fullName = input.full_name.trim();
  const username = input.username.trim().toLowerCase() || null;

  if (!fullName) throw new Error('Vui lòng nhập họ tên Quản trị viên.');
  if (!email.includes('@')) throw new Error('Email không hợp lệ.');
  if (input.password.length < 6) throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');

  const cred = await createUserWithEmailAndPassword(auth, email, input.password);
  const uid = cred.user.uid;
  const now = new Date().toISOString();

  const profileData: Profile = {
    id: uid,
    user_id: uid,
    full_name: fullName,
    email,
    username,
    role: 'admin',
    is_active: true,
    created_at: now,
    updated_at: now,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'profiles', uid), profileData);
  if (username) {
    batch.set(doc(db, 'username_lookup', username), {
      email,
      user_id: uid,
    });
  }
  await batch.commit();

  await seedInitialCatalogIfEmpty();
  return profileData;
}

export async function signInWithIdentifier(identifier: string, password: string): Promise<Profile> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const cleanId = identifier.trim().toLowerCase();

  let emailToUse = cleanId;
  if (!cleanId.includes('@')) {
    const lookupSnap = await getDoc(doc(db, 'username_lookup', cleanId));
    if (lookupSnap.exists() && typeof lookupSnap.data()?.email === 'string') {
      emailToUse = lookupSnap.data().email as string;
    } else {
      emailToUse = `${cleanId}@${AUTH_USERNAME_DOMAIN}`;
    }
  }

  const cred = await signInWithEmailAndPassword(auth, emailToUse, password);
  const profile = await fetchProfileByUserId(cred.user.uid, false);

  if (!profile) {
    await signOut(auth);
    throw new Error('Tài khoản chưa có hồ sơ nhân viên trong hệ thống.');
  }

  if (!profile.is_active) {
    await signOut(auth);
    throw new Error('Tài khoản của bạn đã bị khóa.');
  }

  return profile;
}

export async function fetchProfileByUserId(
  userId: string,
  preferCache = true
): Promise<Profile | null> {
  const db = getFirebaseDb();
  const ref = doc(db, 'profiles', userId);
  if (preferCache) {
    try {
      const cached = await getDocFromCache(ref);
      if (cached.exists() && !cached.metadata.hasPendingWrites) {
        return cached.data() as Profile;
      }
    } catch {
      // Cache miss — fall back to server
    }
  }
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return snap.data() as Profile;
}

export async function signOutUser(): Promise<void> {
  const auth = getFirebaseAuth();
  await signOut(auth);
}

export async function changeCurrentUserPassword(
  email: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const auth = getFirebaseAuth();
  const currentUser = auth.currentUser;

  if (!currentUser) {
    throw new Error('Phiên đăng nhập không hợp lệ.');
  }
  if (newPassword.length < 6) {
    throw new Error('Mật khẩu mới phải có ít nhất 6 ký tự.');
  }

  const credential = EmailAuthProvider.credential(email, currentPassword);
  try {
    await reauthenticateWithCredential(currentUser, credential);
  } catch {
    throw new Error('Mật khẩu hiện tại không chính xác.');
  }

  await updatePassword(currentUser, newPassword);
}
