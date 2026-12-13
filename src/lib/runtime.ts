import { invoke } from '@tauri-apps/api/core';

const SERVER_URL_STORAGE_KEY = 'commanderdesk_server_url';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

export function isNativeShell(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  return (
    isTauriRuntime() ||
    proto === 'tauri:' ||
    proto === 'capacitor:' ||
    host === 'tauri.localhost'
  );
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getStoredServerBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(SERVER_URL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredServerBaseUrl(url: string): string {
  const normalized = normalizeServerUrl(url);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      }
      window.dispatchEvent(new Event('commanderdesk:server-url-changed'));
    } catch {
      // Ignore storage errors
    }
  }
  return normalized;
}

export function getServerBaseUrl(): string {
  const stored = normalizeServerUrl(getStoredServerBaseUrl());
  if (stored) return stored;

  const envUrl = normalizeServerUrl(
    (import.meta.env?.VITE_SIGNALING_URL as string | undefined) || ''
  );
  if (envUrl) return envUrl;

  if (typeof window !== 'undefined') {
    const { protocol, host, hostname } = window.location;
    if (
      (protocol === 'http:' || protocol === 'https:') &&
      hostname !== 'tauri.localhost'
    ) {
      return `${protocol}//${host}`;
    }
  }
  return '';
}

export function buildApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getServerBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function buildWebSocketUrl(): string {
  const base = getServerBaseUrl();
  if (base) {
    try {
      const parsed = new URL(base);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}/ws`;
    } catch {
      // Fall back to window location
    }
  }
  if (typeof window !== 'undefined') {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}/ws`;
  }
  return 'ws://localhost:3000/ws';
}

export async function invokeTauri<T>(
  command: string,
  args?: Record<string, unknown>
): Promise<T> {
  return invoke<T>(command, args);
}
