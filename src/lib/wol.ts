import { useCallback, useEffect, useState } from 'react';
import { normalizePeerId } from './favorites';
import { buildApiUrl, invokeTauri, isTauriRuntime } from './runtime';

export interface WolTargetEntry {
  id: string;
  label: string;
  macAddress: string;
  broadcastAddress: string;
  port: number;
  linkedPeerId?: string;
  lastWokenAt: number | null;
  createdAt: number;
}

export interface WolDispatchResult {
  ok: boolean;
  mac?: string;
  broadcastAddress?: string;
  port?: number;
  packetBytes?: number;
  sentAt?: number;
  error?: string;
}

const WOL_STORAGE_KEY = 'commanderdesk_wol_targets_v1';

export function normalizeMacAddress(raw: string): string {
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, 12);
  const pairs = hex.match(/.{1,2}/g);
  return pairs ? pairs.join(':') : '';
}

export function isValidMacAddress(raw: string): boolean {
  const hex = raw.replace(/[^0-9a-fA-F]/g, '');
  return /^[0-9A-Fa-f]{12}$/.test(hex);
}

export function isValidWolBroadcastIp(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true; // defaults to 255.255.255.255
  if (trimmed === '255.255.255.255') return true;
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  if (nums[0] === 10) return true;
  if (nums[0] === 172 && nums[1] >= 16 && nums[1] <= 31) return true;
  if (nums[0] === 192 && nums[1] === 168) return true;
  return false;
}

function loadStoredWolTargets(): WolTargetEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WOL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is WolTargetEntry =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.macAddress === 'string' &&
          isValidMacAddress(item.macAddress)
      )
      .map((item) => ({
        id: item.id,
        label:
          typeof item.label === 'string' && item.label.trim().length > 0
            ? item.label.trim().slice(0, 40)
            : normalizeMacAddress(item.macAddress),
        macAddress: normalizeMacAddress(item.macAddress),
        broadcastAddress:
          typeof item.broadcastAddress === 'string' &&
          isValidWolBroadcastIp(item.broadcastAddress) &&
          item.broadcastAddress.trim().length > 0
            ? item.broadcastAddress.trim()
            : '255.255.255.255',
        port: item.port === 7 ? 7 : 9,
        linkedPeerId:
          typeof item.linkedPeerId === 'string' && normalizePeerId(item.linkedPeerId).length >= 6
            ? normalizePeerId(item.linkedPeerId)
            : undefined,
        lastWokenAt: typeof item.lastWokenAt === 'number' ? item.lastWokenAt : null,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

export async function sendWakeOnLanPacket(params: {
  macAddress: string;
  broadcastAddress?: string;
  port?: number;
}): Promise<WolDispatchResult> {
  const mac = normalizeMacAddress(params.macAddress);
  if (!isValidMacAddress(mac)) {
    return { ok: false, error: 'Invalid MAC address format' };
  }
  const broadcastAddress =
    params.broadcastAddress && params.broadcastAddress.trim().length > 0
      ? params.broadcastAddress.trim()
      : '255.255.255.255';
  const port = params.port && params.port >= 1 && params.port <= 65535 ? params.port : 9;

  if (isTauriRuntime()) {
    try {
      const nativeRes = await invokeTauri<WolDispatchResult>('send_wol_magic_packet', {
        mac,
        broadcastAddress,
        port,
      });
      if (nativeRes && nativeRes.ok) {
        return nativeRes;
      }
    } catch {
      // Fallback to signaling server API if native socket call fails
    }
  }

  try {
    const res = await fetch(buildApiUrl('/api/wol'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mac, broadcastAddress, port }),
    });
    const data = (await res.json().catch(() => ({}))) as WolDispatchResult;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || `HTTP ${res.status}`,
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      error: 'Network error dispatching Wake-on-LAN packet',
    };
  }
}

export function useWakeOnLan() {
  const [targets, setTargets] = useState<WolTargetEntry[]>(() => loadStoredWolTargets());

  useEffect(() => {
    try {
      window.localStorage.setItem(WOL_STORAGE_KEY, JSON.stringify(targets));
    } catch {
      // Ignore storage quota errors
    }
  }, [targets]);

  const saveTarget = useCallback(
    (input: {
      label?: string;
      macAddress: string;
      broadcastAddress?: string;
      port?: number;
      linkedPeerId?: string;
    }): boolean => {
      if (!isValidMacAddress(input.macAddress)) return false;
      const mac = normalizeMacAddress(input.macAddress);
      const broadcast =
        input.broadcastAddress &&
        input.broadcastAddress.trim().length > 0 &&
        isValidWolBroadcastIp(input.broadcastAddress)
          ? input.broadcastAddress.trim()
          : '255.255.255.255';
      const port = input.port === 7 ? 7 : 9;
      const linked =
        input.linkedPeerId && normalizePeerId(input.linkedPeerId).length >= 6
          ? normalizePeerId(input.linkedPeerId)
          : undefined;
      const cleanLabel = input.label?.trim().slice(0, 40) || `PC ${mac.slice(-5)}`;

      setTargets((prev) => {
        const existingIdx = prev.findIndex((t) => t.macAddress === mac);
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = {
            ...next[existingIdx],
            label: cleanLabel || next[existingIdx].label,
            broadcastAddress: broadcast,
            port,
            linkedPeerId: linked ?? next[existingIdx].linkedPeerId,
          };
          return next;
        }
        return [
          {
            id: `wol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            label: cleanLabel,
            macAddress: mac,
            broadcastAddress: broadcast,
            port,
            linkedPeerId: linked,
            lastWokenAt: null,
            createdAt: Date.now(),
          },
          ...prev,
        ];
      });
      return true;
    },
    []
  );

  const removeTarget = useCallback((id: string) => {
    setTargets((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const markWoken = useCallback((macOrId: string) => {
    const normMac = normalizeMacAddress(macOrId);
    const now = Date.now();
    setTargets((prev) =>
      prev.map((t) =>
        t.id === macOrId || t.macAddress === normMac
          ? { ...t, lastWokenAt: now }
          : t
      )
    );
  }, []);

  return {
    targets,
    saveTarget,
    removeTarget,
    markWoken,
  };
}
