import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Keyboard,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Zap,
} from 'lucide-react';
import { TranslationDict } from '../lib/i18n';
import {
  captureKeyboardCombo,
  normalizeComboString,
  RemoteMacro,
} from '../lib/macros';

interface MacroToolbarProps {
  t: TranslationDict;
  macros: RemoteMacro[];
  isConnected: boolean;
  canInjectInput: boolean;
  onTriggerMacro: (combo: string) => void;
  onAddMacro: (label: string, combo: string) => boolean;
  onRemoveMacro: (id: string) => void;
  onTogglePin: (id: string) => void;
  onMoveMacro: (id: string, dir: -1 | 1) => void;
  onResetMacros: () => void;
}

const MODIFIER_CHIPS = ['CTRL', 'ALT', 'SHIFT', 'WIN'] as const;
const QUICK_KEYS = ['DEL', 'TAB', 'ESC', 'D', 'R', 'L', 'F4', 'PRINTSCREEN'] as const;

export const MacroToolbar: React.FC<MacroToolbarProps> = ({
  t,
  macros,
  isConnected,
  canInjectInput,
  onTriggerMacro,
  onAddMacro,
  onRemoveMacro,
  onTogglePin,
  onMoveMacro,
  onResetMacros,
}) => {
  const [customizing, setCustomizing] = useState(false);
  const [sentMacroId, setSentMacroId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState('');
  const [comboDraft, setComboDraft] = useState('');
  const [recording, setRecording] = useState(false);
  const sentTimerRef = useRef<number | null>(null);
  const recordBoxRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (sentTimerRef.current) {
        window.clearTimeout(sentTimerRef.current);
      }
    };
  }, []);

  const pinnedMacros = macros.filter((m) => m.pinned);
  const disabledInput = !isConnected || !canInjectInput;

  const handleFire = (macro: RemoteMacro) => {
    if (disabledInput) return;
    onTriggerMacro(macro.combo);
    setSentMacroId(macro.id);
    if (sentTimerRef.current) {
      window.clearTimeout(sentTimerRef.current);
    }
    sentTimerRef.current = window.setTimeout(() => {
      setSentMacroId(null);
    }, 650);
  };

  const toggleToken = (token: string) => {
    const parts = normalizeComboString(comboDraft)
      .split('+')
      .filter(Boolean);
    const exists = parts.includes(token);
    const nextParts = exists
      ? parts.filter((p) => p !== token)
      : [...parts, token];
    setComboDraft(nextParts.join('+'));
  };

  const handleRecordKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    const captured = captureKeyboardCombo(e.nativeEvent);
    if (captured) {
      setComboDraft(captured);
      if (!labelDraft.trim()) {
        setLabelDraft(
          captured
            .split('+')
            .map((part) =>
              part.length > 1
                ? part.charAt(0) + part.slice(1).toLowerCase()
                : part
            )
            .join('+')
        );
      }
      setRecording(false);
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeComboString(comboDraft);
    if (!normalized) return;
    if (onAddMacro(labelDraft, normalized)) {
      setLabelDraft('');
      setComboDraft('');
      setRecording(false);
    }
  };

  return (
    <div className="border-b border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-xs font-terminal">
      {/* Instant 1-Click Pinned Macro Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="flex items-center gap-1.5 font-bold text-[var(--crt-secondary)] mr-1">
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>{t.macroStripLabel}:</span>
          </span>

          {pinnedMacros.map((macro) => {
            const wasSent = sentMacroId === macro.id;
            return (
              <button
                key={macro.id}
                type="button"
                disabled={disabledInput}
                onClick={() => handleFire(macro)}
                title={macro.combo}
                className={`px-2.5 py-1 border text-xs font-terminal flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap transition-colors ${
                  wasSent
                    ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                    : 'border-[var(--crt-border-dim)] bg-[var(--crt-surface)] text-[var(--crt-ink)] hover:border-[var(--crt-border)] hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)]'
                }`}
              >
                {wasSent && <Check className="w-3 h-3 shrink-0" />}
                <span>{macro.label}</span>
              </button>
            );
          })}

          {isConnected && !canInjectInput && (
            <span className="px-1.5 py-0.5 border border-[var(--crt-border-dim)] text-[10px] text-[var(--crt-warn)]">
              [{t.macroReadOnlyHint}]
            </span>
          )}
        </div>

        <button
          type="button"
          aria-expanded={customizing}
          onClick={() => setCustomizing((v) => !v)}
          className={`px-2.5 py-1 border text-[11px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors shrink-0 ${
            customizing
              ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
              : 'border-[var(--crt-border-dim)] bg-[var(--crt-surface)] text-[var(--crt-secondary)] hover:border-[var(--crt-border)]'
          }`}
        >
          <SlidersHorizontal className="w-3 h-3" />
          <span>{customizing ? t.macroDone : t.macroCustomize}</span>
        </button>
      </div>

      {/* Collapsible Macro Customizer Drawer */}
      {customizing && (
        <div className="border-t border-[var(--crt-border-dim)] bg-[var(--crt-surface)] p-3 space-y-3">
          {/* Add / Record New Macro */}
          <form onSubmit={handleAddSubmit} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[var(--crt-secondary)]">
                {t.macroAddTitle}
              </span>
              <button
                type="button"
                onClick={onResetMacros}
                className="px-2 py-0.5 border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] hover:border-[var(--crt-border)] text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.macroResetBtn}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {MODIFIER_CHIPS.map((mod) => {
                const active = normalizeComboString(comboDraft)
                  .split('+')
                  .includes(mod);
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => toggleToken(mod)}
                    className={`px-2 py-0.5 border text-[10px] font-bold cursor-pointer transition-colors ${
                      active
                        ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                        : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
                    }`}
                  >
                    {mod}
                  </button>
                );
              })}
              <span className="text-[var(--crt-ink-dim)] mx-0.5">+</span>
              {QUICK_KEYS.map((keyToken) => {
                const active = normalizeComboString(comboDraft)
                  .split('+')
                  .includes(keyToken);
                return (
                  <button
                    key={keyToken}
                    type="button"
                    onClick={() => toggleToken(keyToken)}
                    className={`px-2 py-0.5 border text-[10px] cursor-pointer transition-colors ${
                      active
                        ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                        : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
                    }`}
                  >
                    {keyToken}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                placeholder={t.macroLabelPlaceholder}
                className="sm:col-span-4 bg-[var(--crt-bg)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[var(--crt-border)]"
              />
              <div className="sm:col-span-6 flex items-center gap-1.5">
                <input
                  ref={recordBoxRef}
                  type="text"
                  value={comboDraft}
                  onChange={(e) => setComboDraft(e.target.value.toUpperCase())}
                  onKeyDown={handleRecordKeyDown}
                  onBlur={() => setRecording(false)}
                  placeholder={
                    recording ? t.macroRecordingHint : t.macroComboPlaceholder
                  }
                  className={`flex-1 min-w-0 bg-[var(--crt-bg)] border px-2.5 py-1.5 text-xs font-terminal focus:outline-none ${
                    recording
                      ? 'border-[var(--crt-secondary)] text-[var(--crt-secondary)]'
                      : 'border-[var(--crt-border-dim)] focus:border-[var(--crt-border)]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setRecording((v) => {
                      const next = !v;
                      if (next) {
                        window.setTimeout(() => recordBoxRef.current?.focus(), 0);
                      }
                      return next;
                    });
                  }}
                  className={`px-2.5 py-1.5 border text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    recording
                      ? 'border-[var(--crt-secondary)] bg-[var(--crt-secondary)] text-black font-bold'
                      : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] hover:border-[var(--crt-border)]'
                  }`}
                >
                  <Keyboard className="w-3 h-3" />
                  <span>{t.macroRecordBtn}</span>
                </button>
              </div>
              <button
                type="submit"
                disabled={!normalizeComboString(comboDraft)}
                className="sm:col-span-2 px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.macroAddBtn}</span>
              </button>
            </div>
          </form>

          {/* Saved Macros List (Pin / Reorder / Remove) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {macros.map((macro, index) => (
              <div
                key={macro.id}
                className={`flex items-center justify-between gap-2 px-2 py-1.5 border ${
                  macro.pinned
                    ? 'border-[var(--crt-border)] bg-[var(--crt-bg)]'
                    : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)]/60 opacity-75'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold truncate">{macro.label}</div>
                  <div className="text-[10px] text-[var(--crt-ink-dim)] truncate">
                    {macro.combo}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTogglePin(macro.id)}
                    title={t.macroShowOnBar}
                    aria-label={`${t.macroShowOnBar}: ${macro.label}`}
                    className={`p-1 border cursor-pointer ${
                      macro.pinned
                        ? 'border-[var(--crt-border)] text-[var(--crt-secondary)]'
                        : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)]'
                    }`}
                  >
                    {macro.pinned ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <EyeOff className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => onMoveMacro(macro.id, -1)}
                    title={t.macroMoveUp}
                    aria-label={`${t.macroMoveUp}: ${macro.label}`}
                    className="p-1 border border-[var(--crt-border-dim)] hover:border-[var(--crt-border)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={index === macros.length - 1}
                    onClick={() => onMoveMacro(macro.id, 1)}
                    title={t.macroMoveDown}
                    aria-label={`${t.macroMoveDown}: ${macro.label}`}
                    className="p-1 border border-[var(--crt-border-dim)] hover:border-[var(--crt-border)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveMacro(macro.id)}
                    title={t.macroDelete}
                    aria-label={`${t.macroDelete}: ${macro.label}`}
                    className="p-1 border border-[var(--crt-border-dim)] text-[var(--crt-danger)] hover:border-[var(--crt-danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
