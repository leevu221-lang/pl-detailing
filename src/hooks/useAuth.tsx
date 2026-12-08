import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase';
import {
  bootstrapFirstAdmin,
  fetchProfileByUserId,
  signInWithIdentifier,
  signOutUser,
} from '@/services/authService';
import type { Profile } from '@/types/database';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  loading: boolean;
  authError: string | null;
  signIn: (identifier: string, password: string) => Promise<Profile>;
  setupFirstAdmin: (input: {
    full_name: string;
    email: string;
    username: string;
    password: string;
  }) => Promise<Profile>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadProfileForUser = useCallback(async (authUser: User | null) => {
    if (!authUser) {
      setUser(null);
      setProfile(null);
      return;
    }

    try {
      const fetched = await fetchProfileByUserId(authUser.uid);
      if (!fetched) {
        // Profile might still be committing during first-admin bootstrap; retry briefly once
        await new Promise((r) => window.setTimeout(r, 400));
        const retried = await fetchProfileByUserId(authUser.uid);
        if (!retried) {
          await signOutUser();
          setUser(null);
          setProfile(null);
          setAuthError('Không tìm thấy hồ sơ nhân viên trong Firestore.');
          return;
        }
        if (!retried.is_active) {
          await signOutUser();
          setUser(null);
          setProfile(null);
          setAuthError('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.');
          return;
        }
        setUser(authUser);
        setProfile(retried);
        setAuthError(null);
        return;
      }

      if (!fetched.is_active) {
        await signOutUser();
        setUser(null);
        setProfile(null);
        setAuthError('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.');
        return;
      }

      setUser(authUser);
      setProfile(fetched);
      setAuthError(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Không thể tải thông tin tài khoản.');
      setUser(null);
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const auth = getFirebaseAuth();
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!active) return;
      void loadProfileForUser(firebaseUser).finally(() => {
        if (active) setLoading(false);
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadProfileForUser]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    setAuthError(null);
    const signedProfile = await signInWithIdentifier(identifier, password);
    const auth = getFirebaseAuth();
    setUser(auth.currentUser);
    setProfile(signedProfile);
    return signedProfile;
  }, []);

  const setupFirstAdmin = useCallback(
    async (input: { full_name: string; email: string; username: string; password: string }) => {
      setAuthError(null);
      const createdProfile = await bootstrapFirstAdmin(input);
      const auth = getFirebaseAuth();
      setUser(auth.currentUser);
      setProfile(createdProfile);
      return createdProfile;
    },
    []
  );

  const signOut = useCallback(async () => {
    await signOutUser();
    setUser(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await loadProfileForUser(user);
  }, [user, loadProfileForUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin: profile?.role === 'admin' && profile.is_active,
        loading,
        authError,
        signIn,
        setupFirstAdmin,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được sử dụng bên trong AuthProvider.');
  return ctx;
}
