import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { doc, getDoc, writeBatch } from 'firebase/firestore';
import { AUTH_USERNAME_DOMAIN, getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import { seedInitialCatalogIfEmpty } from '@/services/seedService';
import type { Profile } from '@/types/database';

export async function checkSystemInitialized(): Promise<boolean> {
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, 'system_meta', 'initialized'));
  return snap.exists() && snap.data()?.initialized === true;
}

/**
 * One-time secure first-Admin bootstrap.
 * Firestore Rules guarantee this can ONLY succeed when `system_meta/initialized` does NOT exist.
 */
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

  const alreadyInit = await checkSystemInitialized();
  if (alreadyInit) {
    throw new Error('Hệ thống đã có tài khoản Quản trị viên. Vui lòng đăng nhập.');
  }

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

  // Atomic bootstrap batch: locks system_meta/initialized + creates first Admin profile + audit log
  const batch = writeBatch(db);
  batch.set(doc(db, 'system_meta', 'initialized'), {
    initialized: true,
    initialized_at: now,
  });
  batch.set(doc(db, 'profiles', uid), profileData);
  if (username) {
    batch.set(doc(db, 'username_lookup', username), {
      email,
      user_id: uid,
    });
  }
  const logId = `bootstrap-${uid}`;
  batch.set(doc(db, 'audit_logs', logId), {
    id: logId,
    user_id: uid,
    actor_name: fullName,
    action: 'bootstrap_admin',
    table_name: 'profiles',
    record_id: uid,
    description: `Khởi tạo tài khoản Quản trị viên đầu tiên "${fullName}" (${email})`,
    created_at: now,
  });
  await batch.commit();

  // Seed initial PL DETAILING price list & store settings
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
  const profile = await fetchProfileByUserId(cred.user.uid);

  if (!profile) {
    await signOut(auth);
    throw new Error('Tài khoản chưa có hồ sơ nhân viên trong hệ thống. Vui lòng liên hệ Quản trị viên.');
  }

  if (!profile.is_active) {
    await signOut(auth);
    throw new Error('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.');
  }

  return profile;
}

export async function fetchProfileByUserId(userId: string): Promise<Profile | null> {
  const db = getFirebaseDb();
  const snap = await getDoc(doc(db, 'profiles', userId));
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
    throw new Error('Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.');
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
