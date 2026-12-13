import { useCallback, useEffect, useState } from 'react';
import { RemoteSession, SessionPermissions } from '../types/remote';

export interface AppSettings {
  defaultQuality: RemoteSession['quality'];
  autoClipboardByDefault: boolean;
  defaultPermissions: SessionPermissions;
  scanlinesEnabled: boolean;
  glowEnabled: boolean;
  cypherTitleEnabled: boolean;
  soundAlertsEnabled: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultQuality: 'auto',
  autoClipboardByDefault: true,
  defaultPermissions: {
    screen: true,
    input: true,
    files: true,
    chat: true,
    audio: true,
  },
  scanlinesEnabled: true,
  glowEnabled: true,
  cypherTitleEnabled: true,
  soundAlertsEnabled: true,
};

const SETTINGS_STORAGE_KEY = 'commanderdesk_settings_v1';

export function loadStoredSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const q = parsed.defaultQuality;
    const validQuality: RemoteSession['quality'] =
      q === 'auto' || q === 'low' || q === 'medium' || q === 'high' || q === '60fps' ? q : 'auto';

    return {
      defaultQuality: validQuality,
      autoClipboardByDefault:
        typeof parsed.autoClipboardByDefault === 'boolean'
          ? parsed.autoClipboardByDefault
          : DEFAULT_SETTINGS.autoClipboardByDefault,
      defaultPermissions: {
        screen:
          typeof parsed.defaultPermissions?.screen === 'boolean'
            ? parsed.defaultPermissions.screen
            : true,
        input:
          typeof parsed.defaultPermissions?.input === 'boolean'
            ? parsed.defaultPermissions.input
            : true,
        files:
          typeof parsed.defaultPermissions?.files === 'boolean'
            ? parsed.defaultPermissions.files
            : true,
        chat:
          typeof parsed.defaultPermissions?.chat === 'boolean'
            ? parsed.defaultPermissions.chat
            : true,
        audio:
          typeof parsed.defaultPermissions?.audio === 'boolean'
            ? parsed.defaultPermissions.audio
            : true,
      },
      scanlinesEnabled:
        typeof parsed.scanlinesEnabled === 'boolean'
          ? parsed.scanlinesEnabled
          : DEFAULT_SETTINGS.scanlinesEnabled,
      glowEnabled:
        typeof parsed.glowEnabled === 'boolean'
          ? parsed.glowEnabled
          : DEFAULT_SETTINGS.glowEnabled,
      cypherTitleEnabled:
        typeof parsed.cypherTitleEnabled === 'boolean'
          ? parsed.cypherTitleEnabled
          : DEFAULT_SETTINGS.cypherTitleEnabled,
      soundAlertsEnabled:
        typeof parsed.soundAlertsEnabled === 'boolean'
          ? parsed.soundAlertsEnabled
          : DEFAULT_SETTINGS.soundAlertsEnabled,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>(() => loadStoredSettings());

  useEffect(() => {
    const root = document.documentElement;
    if (settings.scanlinesEnabled) {
      root.classList.remove('no-scanlines');
    } else {
      root.classList.add('no-scanlines');
    }

    if (settings.glowEnabled) {
      root.classList.remove('no-crt-glow');
    } else {
      root.classList.add('no-crt-glow');
    }

    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  return { settings, updateSettings, resetSettings };
}
