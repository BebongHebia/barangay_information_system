import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { SystemSettings } from '../types';

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  barangayName: 'Barangay San Isidro',
  systemTitle: 'Barangay Management Information System',
  municipality: 'Calauan',
  province: 'Laguna',
  region: 'Region IV-A (CALABARZON)',
  address: 'Purok 1, National Highway, Barangay San Isidro, Calauan, Laguna',
  zipCode: '4012',
  contactNo: '(049) 568-0142',
  email: 'brgy.sanisidro.calauan@gov.ph',
  officeHours: 'Monday - Friday, 8:00 AM - 5:00 PM',
  punongBarangay: 'Hon. Roberto M. Dela Cruz',
  tagline:
    'Dedicated to unity, transparent local governance, and responsive public service for every household.',
  logoUrl: null,
};

interface SystemSettingsContextValue {
  settings: SystemSettings;
  loaded: boolean;
  setSettings: (next: SystemSettings) => void;
  refreshSettings: () => Promise<void>;
}

const SystemSettingsContext = createContext<SystemSettingsContextValue>({
  settings: DEFAULT_SYSTEM_SETTINGS,
  loaded: false,
  setSettings: () => {},
  refreshSettings: async () => {},
});

export function SystemSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettingsState] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  const applySettings = useCallback((next: SystemSettings) => {
    setSettingsState(next);
    if (typeof document !== 'undefined') {
      document.title = `${next.barangayName} — ${next.systemTitle}`;
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/public/settings', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as Partial<SystemSettings>;
      applySettings({ ...DEFAULT_SYSTEM_SETTINGS, ...data });
    } catch {
      // Keep current defaults when offline
    } finally {
      setLoaded(true);
    }
  }, [applySettings]);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  return (
    <SystemSettingsContext.Provider
      value={{
        settings,
        loaded,
        setSettings: applySettings,
        refreshSettings,
      }}
    >
      {children}
    </SystemSettingsContext.Provider>
  );
}

export function useSystemSettings() {
  return useContext(SystemSettingsContext);
}
