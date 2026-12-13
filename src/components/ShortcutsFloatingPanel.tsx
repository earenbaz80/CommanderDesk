import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Move } from 'lucide-react';
import { TranslationDict } from '../lib/i18n';
import { RemoteMacro } from '../lib/macros';
import { PixelWindowControls } from './PixelGraphics';

interface ShortcutsFloatingPanelProps {
  t: TranslationDict;
  isConnected: boolean;
  canInjectInput: boolean;
  captureKeyboard: boolean;
  isFullscreen: boolean;
  showSidePanel: boolean;
  isSharingScreen: boolean;
  isSharingAudio?: boolean;
  localAudioMuted?: boolean;
  clipboardAutoSync: boolean;
  remoteCombos?: RemoteMacro[];
  onToggleCapture: () => void;
  onToggleFullscreen: () => void;
  onToggleSidePanel: () => void;
  onToggleScreenShare: () => void;
  onToggleAudioMute?: () => void;
  onToggleClipboardAuto: () => void;
  onInjectCombo: (combo: string) => void;
  onClose: () => void;
}

const REMOTE_COMBOS: Array<{ label: string; combo: string }> = [
  { label: 'Ctrl+Alt+Del', combo: 'CTRL+ALT+DEL' },
  { label: 'Alt+Tab', combo: 'ALT+TAB' },
  { label: 'Ctrl+Shift+Esc', combo: 'CTRL+SHIFT+ESC' },
  { label: 'Win / Meta', combo: 'META' },
  { label: 'PrtSc', combo: 'PRINTSCREEN' },
];

export const ShortcutsFloatingPanel: React.FC<ShortcutsFloatingPanelProps> = ({
  t,
  isConnected,
  canInjectInput,
  captureKeyboard,
  isFullscreen,
  showSidePanel,
  isSharingScreen,
  isSharingAudio = false,
  localAudioMuted = false,
  clipboardAutoSync,
  remoteCombos,
  onToggleCapture,
  onToggleFullscreen,
  onToggleSidePanel,
  onToggleScreenShare,
  onToggleAudioMute,
  onToggleClipboardAuto,
  onInjectCombo,
  onClose,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const d = dragStateRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      setOffset({
        x: Math.max(-720, Math.min(24, d.origX + dx)),
        y: Math.max(-460, Math.min(24, d.origY + dy)),
      });
    };

    const onPointerUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const sessionShortcuts: Array<{
    keys: string;
    label: string;
    active?: boolean;
    disabled?: boolean;
    onTrigger: () => void;
  }> = [
    {
      keys: 'Alt + K',
      label: t.shortcutToggleCapture,
      active: captureKeyboard,
      disabled: !isConnected,
      onTrigger: onToggleCapture,
    },
    {
      keys: 'Alt + F',
      label: t.shortcutToggleFullscreen,
      active: isFullscreen,
      onTrigger: onToggleFullscreen,
    },
    {
      keys: 'Alt + P',
      label: t.shortcutTogglePanel,
      active: showSidePanel,
      onTrigger: onToggleSidePanel,
    },
    {
      keys: 'Alt + S',
      label: t.shortcutToggleShare,
      active: isSharingScreen,
      disabled: !isConnected,
      onTrigger: onToggleScreenShare,
    },
    {
      keys: 'Alt + M',
      label: t.shortcutToggleAudioMute,
      active: isSharingAudio && !localAudioMuted,
      disabled: !isConnected || !isSharingAudio || !onToggleAudioMute,
      onTrigger: () => onToggleAudioMute?.(),
    },
    {
      keys: 'Alt + C',
      label: t.shortcutToggleClipboard,
      active: clipboardAutoSync,
      disabled: !isConnected,
      onTrigger: onToggleClipboardAuto,
    },
    {
      keys: '? / Esc',
      label: t.shortcutToggleHelp,
      onTrigger: onClose,
    },
  ];

  return (
    <aside
      aria-label={t.shortcutsWindowTitle}
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      className="absolute bottom-14 right-3 sm:right-4 z-40 w-[310px] sm:w-[360px] max-w-[calc(100%-1.5rem)] border-2 border-[var(--crt-border)] bg-[var(--crt-bg)] shadow-2xl font-terminal"
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={handleDragStart}
        className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--crt-border)] bg-[var(--crt-surface)] cursor-move select-none"
      >
        <span className="text-xs font-bold flex items-center gap-1.5 text-[var(--crt-secondary)] truncate">
          <Keyboard className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.shortcutsWindowTitle}</span>
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <Move className="w-3 h-3 text-[var(--crt-ink-dim)] hidden sm:block" aria-hidden="true" />
          <PixelWindowControls
            onMinimize={() => setMinimized((v) => !v)}
            onMaximize={() => setMinimized(false)}
            onClose={onClose}
          />
        </div>
      </div>

      {!minimized && (
        <div className="p-3 space-y-3 text-xs max-h-[380px] overflow-y-auto">
          {/* Session Control Shortcuts */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold tracking-wider text-[var(--crt-secondary)]">
              {t.shortcutsSessionGroup}
            </div>
            <div className="space-y-1">
              {sessionShortcuts.map((item) => (
                <button
                  key={item.keys}
                  type="button"
                  disabled={item.disabled}
                  onClick={item.onTrigger}
                  className={`w-full px-2 py-1.5 border text-left flex items-center justify-between gap-2 cursor-pointer disabled:opacity-40 transition-colors ${
                    item.active
                      ? 'border-[var(--crt-border)] bg-[var(--crt-surface)] text-[var(--crt-ink)]'
                      : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink)] hover:border-[var(--crt-border)] hover:bg-[var(--crt-surface)]'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5">
                    {item.active && (
                      <span className="w-1.5 h-1.5 bg-[var(--crt-secondary)] shrink-0" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <kbd className="px-1.5 py-0.5 border border-[var(--crt-border)] bg-[var(--crt-surface)] text-[var(--crt-highlight)] text-[10px] font-bold whitespace-nowrap shrink-0">
                    {item.keys}
                  </kbd>
                </button>
              ))}
            </div>
          </div>

          {/* Remote Key Combos */}
          <div className="space-y-1.5 border-t border-[var(--crt-border-dim)] pt-2.5">
            <div className="text-[10px] font-bold tracking-wider text-[var(--crt-secondary)]">
              {t.shortcutsRemoteGroup}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                (remoteCombos && remoteCombos.length > 0
                  ? remoteCombos
                  : REMOTE_COMBOS) as Array<{ id?: string; label: string; combo: string }>
              ).map((item, idx) => (
                <button
                  key={item.id ?? `${item.combo}-${idx}`}
                  type="button"
                  disabled={!isConnected || !canInjectInput}
                  onClick={() => onInjectCombo(item.combo)}
                  className="px-2 py-1 border border-[var(--crt-border-dim)] bg-[var(--crt-surface)] hover:border-[var(--crt-border)] hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] text-[11px] font-bold cursor-pointer disabled:opacity-40 transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-[10px] text-[var(--crt-ink-dim)] border-t border-[var(--crt-border-dim)] pt-2 flex items-center justify-between">
            <span>{t.shortcutsDragHint}</span>
            <span className="text-[var(--crt-secondary)] font-bold">[F1 / ?]</span>
          </div>
        </div>
      )}
    </aside>
  );
};
