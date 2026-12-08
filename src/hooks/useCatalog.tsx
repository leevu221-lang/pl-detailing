import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchActiveCatalog, type CatalogBundle } from '@/services/catalogService';
import { fetchStoreSettings } from '@/services/settingsService';
import { formatBackendError } from '@/lib/firebase';
import type { Category, Combo, Service, StoreSettings } from '@/types/database';
import { useAuth } from './useAuth';

interface CatalogContextValue {
  categories: Category[];
  services: Service[];
  combos: Combo[];
  storeSettings: StoreSettings | null;
  loading: boolean;
  error: string | null;
  refreshCatalog: (forceServer?: boolean) => Promise<void>;
  refreshStoreSettings: (forceServer?: boolean) => Promise<void>;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

export function CatalogProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const [catalog, setCatalog] = useState<CatalogBundle>({
    categories: [],
    services: [],
    combos: [],
  });
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedForUserRef = useRef<string | null>(null);

  const refreshCatalog = useCallback(async (forceServer = true) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchActiveCatalog(forceServer);
      setCatalog(data);
    } catch (err) {
      setError(formatBackendError(err, 'Không thể tải danh mục và bảng giá dịch vụ.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshStoreSettings = useCallback(async (forceServer = true) => {
    try {
      const settings = await fetchStoreSettings(forceServer);
      setStoreSettings(settings);
    } catch {
      // Keep previous settings on transient error
    }
  }, []);

  useEffect(() => {
    if (!profile) {
      loadedForUserRef.current = null;
      setCatalog({ categories: [], services: [], combos: [] });
      setStoreSettings(null);
      return;
    }

    if (loadedForUserRef.current === profile.user_id) {
      return;
    }

    loadedForUserRef.current = profile.user_id;

    // Step 1: Load instantly from IndexedDB cache (0ms wait on repeat visits)
    let active = true;
    setLoading(true);
    Promise.all([fetchActiveCatalog(false), fetchStoreSettings(false)])
      .then(([catData, settingsData]) => {
        if (!active) return;
        setCatalog(catData);
        setStoreSettings(settingsData);
        setError(null);
        setLoading(false);

        // Step 2: Single silent background sync from server once per session so price updates on other devices show up cleanly
        void Promise.all([fetchActiveCatalog(true), fetchStoreSettings(true)])
          .then(([freshCat, freshSettings]) => {
            if (!active) return;
            setCatalog(freshCat);
            setStoreSettings(freshSettings);
          })
          .catch(() => undefined);
      })
      .catch((err) => {
        if (!active) return;
        setError(formatBackendError(err, 'Không thể tải danh mục và bảng giá dịch vụ.'));
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profile]);

  return (
    <CatalogContext.Provider
      value={{
        categories: catalog.categories,
        services: catalog.services,
        combos: catalog.combos,
        storeSettings,
        loading,
        error,
        refreshCatalog,
        refreshStoreSettings,
      }}
    >
      {children}
    </CatalogContext.Provider>
  );
}

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog phải được sử dụng bên trong CatalogProvider.');
  return ctx;
}
