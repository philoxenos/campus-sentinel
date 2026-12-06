import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { AuthConfig, SystemSettingsMap } from '../types';

interface SettingsContextValue {
  settings: SystemSettingsMap;
  authConfig: AuthConfig;
  loading: boolean;
  refreshSettings: () => Promise<void>;
}

const defaultSettings: SystemSettingsMap = {
  school_name: 'University of the Philippines Integrated School',
  school_short_name: 'UPIS',
  system_title: 'CAMPUS SENTINEL',
  system_tagline: 'School Behavioral Monitoring & Early Warning System',
  board_title: 'Kudos Wall',
  academic_year: '2026-2027',
  academic_quarter: 'Quarter 2',
  emergency_campus_security: '(02) 8981-8500 loc. 4000',
  emergency_national: '911',
  emergency_crisis_hotline: '1553',
  enable_student_self_mood: 'true',
  allow_public_submissions: 'false',
  convert_flagged_kudos_to_vent: 'true',
  notice_version: 'v1.0-RA10173',
};

const SettingsContext = createContext<SettingsContextValue>({
  settings: defaultSettings,
  authConfig: { google_client_id: '', demo_mode: false },
  loading: true,
  refreshSettings: async () => {},
});

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<SystemSettingsMap>(defaultSettings);
  const [authConfig, setAuthConfig] = useState<AuthConfig>({ google_client_id: '', demo_mode: false });
  const [loading, setLoading] = useState(true);

  const refreshSettings = useCallback(async () => {
    try {
      const [sRes, cRes] = await Promise.all([api.system.getSettings(), api.auth.getConfig()]);
      const merged = { ...defaultSettings, ...(sRes.settings || {}) };
      setSettings(merged);
      setAuthConfig(cRes);
      const title = merged.system_title || 'Campus Sentinel';
      const short = merged.school_short_name || '';
      document.title = short ? `${title} — ${short}` : title;
    } catch {
      // Retain default institutional labels silently while offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshSettings();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshSettings]);

  return (
    <SettingsContext.Provider value={{ settings, authConfig, loading, refreshSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
