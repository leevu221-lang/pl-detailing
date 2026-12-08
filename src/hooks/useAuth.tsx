import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { formatBackendError, getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase';
import {
  bootstrapFirstAdmin,
  ensureDirectAccessSession,
  fetchProfileByUserId,
  signInWithIdentifier,
  signOutUser,
  updateCurrentOperatorName,
} from '@/services/authService';
import type { Profile } from '@/types/database';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  isAnonymous: boolean;
  loading: boolean;
  authError: string | null;
  signIn: (identifier: string, password: string) => Promise<Profile>;
  setupFirstAdmin: (input: {
    full_name: string;
    email: string;
    username: string;
    password: string;
  }) => Promise<Profile>;
  updateOperatorName: (fullName: string) => Promise<void>;
  signOut: () => Promise<void>;
  retryConnect: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const connectingRef = useRef(false);

  const connectDirect = useCallback(async () => {
    if (connectingRef.current) return;
    connectingRef.current = true;
    setLoading(true);
    setAuthError(null);
    try {
      const activeProfile = await ensureDirectAccessSession();
      const auth = getFirebaseAuth();
      setUser(auth.currentUser);
      setProfile(activeProfile);
    } catch (err) {
      setAuthError(
        formatBackendError(err, 'Không thể kết nối tự động tới Firebase. Vui lòng thử lại.')
      );
      setUser(null);
      setProfile(null);
    } finally {
      connectingRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const auth = getFirebaseAuth();
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;

      // Never race with an in-flight connectDirect() that is creating profiles/{uid} on server
      if (connectingRef.current) return;

      if (!firebaseUser) {
        await connectDirect();
        return;
      }

      try {
        // Always ensure profile exists and is committed on server before unlocking UI
        const activeProfile = await ensureDirectAccessSession();
        if (!active) return;

        if (!activeProfile.is_active) {
          await signOutUser();
          if (!active) return;
          setUser(null);
          setProfile(null);
          setAuthError('Tài khoản này đã bị khóa.');
        } else {
          setUser(firebaseUser);
          setProfile(activeProfile);
          setAuthError(null);
        }
      } catch (err) {
        if (!active) return;
        setAuthError(formatBackendError(err, 'Không thể tải dữ liệu phiên làm việc.'));
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [connectDirect]);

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

  const updateOperatorName = useCallback(
    async (fullName: string) => {
      if (!user) return;
      await updateCurrentOperatorName(user.uid, fullName);
      const refreshed = await fetchProfileByUserId(user.uid, false);
      if (refreshed) setProfile(refreshed);
    },
    [user]
  );

  const signOut = useCallback(async () => {
    await signOutUser();
    setUser(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const fetched = await fetchProfileByUserId(user.uid, false);
    if (fetched) setProfile(fetched);
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin: profile?.role === 'admin' && profile.is_active,
        isAnonymous: Boolean(user?.isAnonymous),
        loading,
        authError,
        signIn,
        setupFirstAdmin,
        updateOperatorName,
        signOut,
        retryConnect: connectDirect,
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
