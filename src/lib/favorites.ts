import { useCallback, useEffect, useMemo, useState } from 'react';

export interface SavedPeerEntry {
  peerId: string;
  alias: string;
  os: string;
  favorite: boolean;
  macAddress?: string;
  wolBroadcast?: string;
  wolPort?: number;
  createdAt: number;
  lastConnectedAt: number | null;
}

const SAVED_PEERS_STORAGE_KEY = 'commanderdesk_saved_peers_v1';

export function normalizePeerId(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 9);
}

function loadStoredPeers(): SavedPeerEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_PEERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedPeerEntry =>
          Boolean(item) &&
          typeof item.peerId === 'string' &&
          normalizePeerId(item.peerId).length >= 6
      )
      .map((item) => ({
        peerId: normalizePeerId(item.peerId),
        alias:
          typeof item.alias === 'string' && item.alias.trim().length > 0
            ? item.alias.trim().slice(0, 40)
            : `Node ${normalizePeerId(item.peerId).slice(-4)}`,
        os: typeof item.os === 'string' && item.os.trim().length > 0 ? item.os : 'Remote',
        favorite: typeof item.favorite === 'boolean' ? item.favorite : true,
        macAddress: typeof item.macAddress === 'string' ? item.macAddress : undefined,
        wolBroadcast: typeof item.wolBroadcast === 'string' ? item.wolBroadcast : undefined,
        wolPort: typeof item.wolPort === 'number' ? item.wolPort : undefined,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        lastConnectedAt:
          typeof item.lastConnectedAt === 'number' ? item.lastConnectedAt : null,
      }));
  } catch {
    return [];
  }
}

export function useSavedPeers() {
  const [entries, setEntries] = useState<SavedPeerEntry[]>(() => loadStoredPeers());

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_PEERS_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore storage quota errors
    }
  }, [entries]);

  const savedPeers = useMemo(() => {
    return [...entries].sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      const aTime = a.lastConnectedAt ?? a.createdAt;
      const bTime = b.lastConnectedAt ?? b.createdAt;
      return bTime - aTime;
    });
  }, [entries]);

  const savePeer = useCallback(
    (input: { peerId: string; alias?: string; os?: string; favorite?: boolean }): boolean => {
      const normalized = normalizePeerId(input.peerId);
      if (normalized.length < 6) return false;
      const cleanAlias = input.alias?.trim().slice(0, 40);
      setEntries((prev) => {
        const idx = prev.findIndex((p) => p.peerId === normalized);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            alias: cleanAlias && cleanAlias.length > 0 ? cleanAlias : updated[idx].alias,
            os: input.os || updated[idx].os,
            favorite: input.favorite ?? updated[idx].favorite,
          };
          return updated;
        }
        return [
          {
            peerId: normalized,
            alias:
              cleanAlias && cleanAlias.length > 0
                ? cleanAlias
                : `Node ${normalized.slice(-4)}`,
            os: input.os || 'Remote',
            favorite: input.favorite ?? true,
            createdAt: Date.now(),
            lastConnectedAt: null,
          },
          ...prev,
        ];
      });
      return true;
    },
    []
  );

  const toggleFavorite = useCallback(
    (rawPeerId: string, fallbackName?: string, fallbackOs?: string) => {
      const normalized = normalizePeerId(rawPeerId);
      if (normalized.length < 6) return;
      setEntries((prev) => {
        const idx = prev.findIndex((p) => p.peerId === normalized);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            favorite: !next[idx].favorite,
            os: fallbackOs || next[idx].os,
          };
          return next;
        }
        return [
          {
            peerId: normalized,
            alias: fallbackName?.trim().slice(0, 40) || `Node ${normalized.slice(-4)}`,
            os: fallbackOs || 'Remote',
            favorite: true,
            createdAt: Date.now(),
            lastConnectedAt: null,
          },
          ...prev,
        ];
      });
    },
    []
  );

  const renameSavedPeer = useCallback((rawPeerId: string, nextAlias: string) => {
    const normalized = normalizePeerId(rawPeerId);
    const clean = nextAlias.trim().slice(0, 40);
    if (!clean) return;
    setEntries((prev) =>
      prev.map((p) => (p.peerId === normalized ? { ...p, alias: clean } : p))
    );
  }, []);

  const markConnected = useCallback(
    (rawPeerId: string, fallbackName?: string, fallbackOs?: string) => {
      const normalized = normalizePeerId(rawPeerId);
      if (normalized.length < 6) return;
      setEntries((prev) => {
        const idx = prev.findIndex((p) => p.peerId === normalized);
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          alias: next[idx].alias || fallbackName?.trim() || next[idx].alias,
          os: fallbackOs || next[idx].os,
          lastConnectedAt: Date.now(),
        };
        return next;
      });
    },
    []
  );

  const removeSavedPeer = useCallback((rawPeerId: string) => {
    const normalized = normalizePeerId(rawPeerId);
    setEntries((prev) => prev.filter((p) => p.peerId !== normalized));
  }, []);

  const isSaved = useCallback(
    (rawPeerId: string) => {
      const normalized = normalizePeerId(rawPeerId);
      return entries.some((p) => p.peerId === normalized);
    },
    [entries]
  );

  const isFavorite = useCallback(
    (rawPeerId: string) => {
      const normalized = normalizePeerId(rawPeerId);
      return entries.some((p) => p.peerId === normalized && p.favorite);
    },
    [entries]
  );

  const updateSavedWol = useCallback(
    (
      rawPeerId: string,
      macAddress: string,
      wolBroadcast = '255.255.255.255',
      wolPort = 9
    ) => {
      const normalized = normalizePeerId(rawPeerId);
      const cleanMac = macAddress.trim().toUpperCase();
      setEntries((prev) =>
        prev.map((p) =>
          p.peerId === normalized
            ? {
                ...p,
                macAddress: cleanMac || undefined,
                wolBroadcast: cleanMac ? wolBroadcast.trim() || '255.255.255.255' : undefined,
                wolPort: cleanMac ? wolPort : undefined,
              }
            : p
        )
      );
    },
    []
  );

  return {
    savedPeers,
    savePeer,
    toggleFavorite,
    renameSavedPeer,
    updateSavedWol,
    markConnected,
    removeSavedPeer,
    isSaved,
    isFavorite,
  };
}
