import { useCallback, useEffect, useState } from 'react';

export interface RemoteMacro {
  id: string;
  label: string;
  combo: string;
  pinned: boolean;
}

const MACROS_STORAGE_KEY = 'commanderdesk_macros_v1';

export const DEFAULT_MACROS: RemoteMacro[] = [
  { id: 'macro-cad', label: 'Ctrl+Alt+Del', combo: 'CTRL+ALT+DEL', pinned: true },
  { id: 'macro-alt-tab', label: 'Alt+Tab', combo: 'ALT+TAB', pinned: true },
  { id: 'macro-win-d', label: 'Win+D', combo: 'WIN+D', pinned: true },
  { id: 'macro-taskmgr', label: 'Ctrl+Shift+Esc', combo: 'CTRL+SHIFT+ESC', pinned: true },
  { id: 'macro-win-r', label: 'Win+R', combo: 'WIN+R', pinned: true },
  { id: 'macro-win-l', label: 'Win+L', combo: 'WIN+L', pinned: false },
  { id: 'macro-alt-f4', label: 'Alt+F4', combo: 'ALT+F4', pinned: false },
  { id: 'macro-prtsc', label: 'PrtSc', combo: 'PRINTSCREEN', pinned: false },
];

export function normalizeComboString(raw: string): string {
  return raw
    .split('+')
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean)
    .map((token) => {
      if (token === 'CONTROL') return 'CTRL';
      if (token === 'META' || token === 'SUPER' || token === 'CMD') return 'WIN';
      if (token === 'DELETE') return 'DEL';
      if (token === 'ESCAPE') return 'ESC';
      return token;
    })
    .join('+');
}

const MODIFIER_KEYS = new Set([
  'Control',
  'Alt',
  'Shift',
  'Meta',
  'OS',
  'AltGraph',
  'CapsLock',
  'NumLock',
]);

export function captureKeyboardCombo(
  e: Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'key'>
): string | null {
  if (MODIFIER_KEYS.has(e.key)) {
    return null;
  }

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('CTRL');
  if (e.altKey) parts.push('ALT');
  if (e.shiftKey) parts.push('SHIFT');
  if (e.metaKey) parts.push('WIN');

  let mainKey = e.key;
  if (mainKey === ' ') mainKey = 'SPACE';
  else if (mainKey === 'Delete') mainKey = 'DEL';
  else if (mainKey === 'Escape') mainKey = 'ESC';
  else if (mainKey === 'PrintScreen') mainKey = 'PRINTSCREEN';
  else if (mainKey === 'ArrowUp') mainKey = 'UP';
  else if (mainKey === 'ArrowDown') mainKey = 'DOWN';
  else if (mainKey === 'ArrowLeft') mainKey = 'LEFT';
  else if (mainKey === 'ArrowRight') mainKey = 'RIGHT';
  else mainKey = mainKey.toUpperCase();

  parts.push(mainKey);
  return parts.join('+');
}

function loadStoredMacros(): RemoteMacro[] {
  if (typeof window === 'undefined') return DEFAULT_MACROS;
  try {
    const raw = window.localStorage.getItem(MACROS_STORAGE_KEY);
    if (!raw) return DEFAULT_MACROS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_MACROS;
    const valid = parsed.filter(
      (item): item is RemoteMacro =>
        item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        typeof item.combo === 'string' &&
        typeof item.pinned === 'boolean'
    );
    return valid.length > 0 ? valid : DEFAULT_MACROS;
  } catch {
    return DEFAULT_MACROS;
  }
}

export function useRemoteMacros() {
  const [macros, setMacros] = useState<RemoteMacro[]>(() => loadStoredMacros());

  useEffect(() => {
    try {
      window.localStorage.setItem(MACROS_STORAGE_KEY, JSON.stringify(macros));
    } catch {
      // Ignore storage quota errors
    }
  }, [macros]);

  const addMacro = useCallback((rawLabel: string, rawCombo: string) => {
    const combo = normalizeComboString(rawCombo);
    if (!combo) return false;
    const label = rawLabel.trim() || combo;
    const id = `macro-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setMacros((prev) => [...prev, { id, label, combo, pinned: true }]);
    return true;
  }, []);

  const removeMacro = useCallback((id: string) => {
    setMacros((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const togglePinMacro = useCallback((id: string) => {
    setMacros((prev) =>
      prev.map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m))
    );
  }, []);

  const moveMacro = useCallback((id: string, dir: -1 | 1) => {
    setMacros((prev) => {
      const idx = prev.findIndex((m) => m.id === id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  }, []);

  const resetMacros = useCallback(() => {
    setMacros(DEFAULT_MACROS);
  }, []);

  return {
    macros,
    addMacro,
    removeMacro,
    togglePinMacro,
    moveMacro,
    resetMacros,
  };
}
