import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Globe,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { formatPeerId } from '../hooks/useRemoteEngine';
import { playTerminalBeep } from '../lib/audio';
import { LANGUAGE_OPTIONS, Language, TranslationDict } from '../lib/i18n';
import { PushPermissionState } from '../lib/notifications';
import { getStoredServerBaseUrl, setStoredServerBaseUrl } from '../lib/runtime';
import { AppSettings } from '../lib/settings';
import { COLOR_SCHEMES, ColorScheme, ThemePreference } from '../lib/theme';
import { RemoteSession, SessionPermissions } from '../types/remote';
import { PixelWindowControls } from './PixelGraphics';

interface SettingsViewProps {
  t: TranslationDict;
  lang: Language;
  onLanguageChange: (next: Language) => void;
  themePreference: ThemePreference;
  onThemePreferenceChange: (next: ThemePreference) => void;
  colorScheme: ColorScheme;
  onColorSchemeChange: (next: ColorScheme) => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetAll: () => void;
  peerId: string;
  deviceName: string;
  onUpdateDeviceName: (nextName: string) => void;
  onRegeneratePeerId: () => string;
  pushState: PushPermissionState;
  onEnablePush: () => Promise<void>;
  onClose: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  t,
  lang,
  onLanguageChange,
  themePreference,
  onThemePreferenceChange,
  colorScheme,
  onColorSchemeChange,
  settings,
  onUpdateSettings,
  onResetAll,
  peerId,
  deviceName,
  onUpdateDeviceName,
  onRegeneratePeerId,
  pushState,
  onEnablePush,
  onClose,
}) => {
  const [aliasInput, setAliasInput] = useState(deviceName);
  const [aliasSaved, setAliasSaved] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getStoredServerBaseUrl());
  const [serverUrlSaved, setServerUrlSaved] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSaveAlias = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateDeviceName(aliasInput);
    setAliasSaved(true);
    window.setTimeout(() => setAliasSaved(false), 1800);
  };

  const handleSaveServerUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = setStoredServerBaseUrl(serverUrlInput);
    setServerUrlInput(saved);
    setServerUrlSaved(true);
    window.setTimeout(() => setServerUrlSaved(false), 1800);
  };

  return (
    <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)]">
      {/* Window Title Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
        <span className="font-terminal text-xs font-bold flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5" />
          <span>{t.settingsWindowTitle}</span>
        </span>
        <PixelWindowControls onClose={onClose} />
      </div>

      <div className="p-5 sm:p-7 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--crt-border-dim)] pb-5">
          <div>
            <h2 className="font-pixel text-xl sm:text-2xl crt-glow">{t.settingsHeading}</h2>
            <p className="text-xs text-[var(--crt-ink-dim)] mt-1.5 max-w-2xl leading-relaxed font-terminal">
              {t.settingsSubheading}
            </p>
          </div>
          <div className="text-[11px] font-terminal text-[var(--crt-ink-dim)] border border-[var(--crt-border-dim)] bg-[var(--crt-surface)] px-3 py-1.5 shrink-0">
            {t.settingsSavedAuto}
          </div>
        </div>

        {/* Grid of Configuration Modules */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 1. Interface Language */}
          <section className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--crt-border-dim)] pb-2.5">
              <Globe className="w-4 h-4 text-[var(--crt-ink)]" />
              <h3 className="text-xs font-bold tracking-wider font-terminal">
                {t.settingsLangSection}
              </h3>
            </div>
            <p className="text-xs text-[var(--crt-ink-dim)] leading-relaxed">
              {t.settingsLangDesc}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = lang === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onLanguageChange(opt.id)}
                    className={`p-3 border text-left cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                        : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div
                        className={`text-[11px] font-terminal ${
                          active ? 'opacity-90' : 'text-[var(--crt-ink-dim)]'
                        }`}
                      >
                        [{opt.code}]
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Appearance & CRT Display */}
          <section className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--crt-border-dim)] pb-2.5">
              <Palette className="w-4 h-4 text-[var(--crt-ink)]" />
              <h3 className="text-xs font-bold tracking-wider font-terminal">
                {t.settingsAppearanceSection}
              </h3>
            </div>

            {/* Brightness Mode */}
            <div className="space-y-2">
              <div className="text-xs font-bold font-terminal">{t.settingsThemeModeLabel}</div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['auto', t.themeAuto, Monitor],
                    ['dark', t.themeDark, Moon],
                    ['light', t.themeLight, Sun],
                  ] as Array<[ThemePreference, string, React.FC<{ className?: string }>]>
                ).map(([mode, label, Icon]) => {
                  const active = themePreference === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onThemePreferenceChange(mode)}
                      className={`px-3 py-2 border text-xs font-terminal flex items-center justify-center gap-1.5 cursor-pointer ${
                        active
                          ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                          : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color Scheme */}
            <div className="space-y-3">
              <div className="text-xs font-bold font-terminal">{t.settingsColorSchemeLabel}</div>
              <div className="space-y-2">
                <div className="text-[11px] font-terminal text-[var(--crt-secondary)] font-bold">
                  CRT PHOSPHOR (VERDE · ÁMBAR · ROJO)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {COLOR_SCHEMES.filter((s) => s.category === 'phosphor').map((scheme) => {
                    const active = colorScheme === scheme.id;
                    return (
                      <button
                        key={scheme.id}
                        type="button"
                        onClick={() => onColorSchemeChange(scheme.id)}
                        className={`px-3 py-2 border text-xs font-terminal flex items-center gap-2 cursor-pointer ${
                          active
                            ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                            : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
                        }`}
                      >
                        <span
                          className="w-5 h-4 border border-current shrink-0 flex items-center justify-center gap-0.5"
                          style={{ backgroundColor: scheme.swatchBg }}
                          aria-hidden="true"
                        >
                          <span
                            className="w-1 h-2.5"
                            style={{ backgroundColor: scheme.swatchFg }}
                          />
                          {scheme.swatchAccent && (
                            <span
                              className="w-1 h-2.5"
                              style={{ backgroundColor: scheme.swatchAccent }}
                            />
                          )}
                          {scheme.swatchAccent2 && (
                            <span
                              className="w-1 h-2.5"
                              style={{ backgroundColor: scheme.swatchAccent2 }}
                            />
                          )}
                        </span>
                        <span className="truncate">{scheme.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="text-[11px] font-terminal text-[var(--crt-ink-dim)] pt-1">
                  CLASSIC / E-INK
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {COLOR_SCHEMES.filter((s) => s.category === 'classic').map((scheme) => {
                    const active = colorScheme === scheme.id;
                    return (
                      <button
                        key={scheme.id}
                        type="button"
                        onClick={() => onColorSchemeChange(scheme.id)}
                        className={`px-3 py-2 border text-xs font-terminal flex items-center gap-2 cursor-pointer ${
                          active
                            ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                            : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
                        }`}
                      >
                        <span
                          className="w-4 h-4 border border-current shrink-0 flex items-center justify-center gap-0.5"
                          style={{ backgroundColor: scheme.swatchBg }}
                          aria-hidden="true"
                        >
                          <span
                            className="w-1.5 h-2.5"
                            style={{ backgroundColor: scheme.swatchFg }}
                          />
                          {scheme.swatchAccent && (
                            <span
                              className="w-1 h-2.5"
                              style={{ backgroundColor: scheme.swatchAccent }}
                            />
                          )}
                        </span>
                        <span className="truncate">{scheme.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Visual CRT Effects */}
            <div className="space-y-2 pt-1">
              <div className="text-xs font-bold font-terminal">{t.settingsEffectsLabel}</div>
              <div className="space-y-2">
                {(
                  [
                    [
                      'scanlinesEnabled',
                      t.effectScanlines,
                      t.effectScanlinesDesc,
                      settings.scanlinesEnabled,
                    ],
                    ['glowEnabled', t.effectGlow, t.effectGlowDesc, settings.glowEnabled],
                    [
                      'cypherTitleEnabled',
                      t.effectCypher,
                      t.effectCypherDesc,
                      settings.cypherTitleEnabled,
                    ],
                  ] as Array<[keyof AppSettings, string, string, boolean]>
                ).map(([key, title, desc, checked]) => (
                  <label
                    key={key}
                    className="flex items-start justify-between gap-3 border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-2.5 cursor-pointer select-none"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{title}</div>
                      <div className="text-[11px] text-[var(--crt-ink-dim)] leading-snug">
                        {desc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onUpdateSettings({ [key]: e.target.checked })}
                      className="mt-1 accent-[var(--crt-accent)] w-4 h-4 shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          </section>

          {/* 3. Streaming, Network & Session */}
          <section className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--crt-border-dim)] pb-2.5">
              <Wifi className="w-4 h-4 text-[var(--crt-ink)]" />
              <h3 className="text-xs font-bold tracking-wider font-terminal">
                {t.settingsStreamSection}
              </h3>
            </div>

            {/* Default Stream Quality */}
            <div className="space-y-1.5">
              <label
                htmlFor="default-stream-quality"
                className="block text-xs font-bold font-terminal"
              >
                {t.settingsQualityLabel}
              </label>
              <select
                id="default-stream-quality"
                value={settings.defaultQuality}
                onChange={(e) =>
                  onUpdateSettings({
                    defaultQuality: e.target.value as RemoteSession['quality'],
                  })
                }
                className="w-full bg-[var(--crt-bg)] border border-[var(--crt-border)] px-3 py-2 text-xs font-terminal text-[var(--crt-ink)] focus:outline-none"
              >
                <option value="auto">{t.qualityAuto}</option>
                <option value="low">{t.qualityLow}</option>
                <option value="medium">{t.qualityMedium}</option>
                <option value="high">{t.qualityHigh}</option>
                <option value="60fps">{t.quality60fps}</option>
              </select>
            </div>

            {/* Default Auto Clipboard Sync */}
            <label className="flex items-start justify-between gap-3 border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 cursor-pointer select-none">
              <div className="min-w-0">
                <div className="text-xs font-bold">{t.settingsAutoClipboard}</div>
                <div className="text-[11px] text-[var(--crt-ink-dim)] leading-snug mt-0.5">
                  {t.settingsAutoClipboardDesc}
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoClipboardByDefault}
                onChange={(e) =>
                  onUpdateSettings({ autoClipboardByDefault: e.target.checked })
                }
                className="mt-1 accent-[var(--crt-accent)] w-4 h-4 shrink-0"
              />
            </label>

            {/* Default Outgoing Permissions */}
            <div className="space-y-2">
              <div className="text-xs font-bold font-terminal">{t.settingsDefaultPermsLabel}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {(
                  [
                    ['screen', t.screen],
                    ['input', t.input],
                    ['files', t.files],
                    ['chat', t.chat],
                    ['audio', t.audioPerm],
                  ] as Array<[keyof SessionPermissions, string]>
                ).map(([permKey, label]) => (
                  <label
                    key={permKey}
                    className="flex items-center gap-2 border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] px-2.5 py-2 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={settings.defaultPermissions[permKey] !== false}
                      onChange={(e) =>
                        onUpdateSettings({
                          defaultPermissions: {
                            ...settings.defaultPermissions,
                            [permKey]: e.target.checked,
                          },
                        })
                      }
                      className="accent-[var(--crt-accent)]"
                    />
                    <span className="truncate">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Workstation Alias */}
            <form onSubmit={handleSaveAlias} className="space-y-1.5 pt-1">
              <label
                htmlFor="settings-alias-input"
                className="block text-xs font-bold font-terminal"
              >
                {t.settingsWorkstationAlias}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="settings-alias-input"
                  type="text"
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  placeholder={t.aliasPlaceholder}
                  className="flex-1 min-w-0 bg-[var(--crt-bg)] border border-[var(--crt-border)] px-3 py-2 text-xs font-terminal focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-2 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                >
                  {aliasSaved && <Check className="w-3.5 h-3.5" />}
                  <span>{t.save}</span>
                </button>
              </div>
            </form>

            {/* Signaling Server URL Override (for Tauri Desktop & Android builds) */}
            <form onSubmit={handleSaveServerUrl} className="space-y-1.5 pt-1 border-t border-[var(--crt-border-dim)]">
              <label
                htmlFor="settings-server-url-input"
                className="block text-xs font-bold font-terminal"
              >
                {t.settingsServerUrlLabel}
              </label>
              <p className="text-[11px] text-[var(--crt-ink-dim)] leading-snug">
                {t.settingsServerUrlDesc}
              </p>
              <div className="flex items-center gap-2">
                <input
                  id="settings-server-url-input"
                  type="url"
                  value={serverUrlInput}
                  onChange={(e) => setServerUrlInput(e.target.value)}
                  placeholder={t.settingsServerUrlPlaceholder}
                  className="flex-1 min-w-0 bg-[var(--crt-bg)] border border-[var(--crt-border)] px-3 py-2 text-xs font-terminal focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-2 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                >
                  {serverUrlSaved && <Check className="w-3.5 h-3.5" />}
                  <span>{t.save}</span>
                </button>
              </div>
            </form>
          </section>

          {/* 4. Notifications, Audio & Identity */}
          <section className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--crt-border-dim)] pb-2.5">
              <Bell className="w-4 h-4 text-[var(--crt-ink)]" />
              <h3 className="text-xs font-bold tracking-wider font-terminal">
                {t.settingsSystemSection}
              </h3>
            </div>

            {/* Push Notifications */}
            <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-bold">{t.settingsPushLabel}</div>
                <div className="text-[11px] text-[var(--crt-ink-dim)] font-terminal mt-0.5">
                  {pushState === 'granted'
                    ? t.activePush
                    : pushState === 'unsupported'
                    ? t.inAppAlerts
                    : t.enablePush}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onEnablePush()}
                className={`px-3 py-1.5 border border-[var(--crt-border)] text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  pushState === 'granted'
                    ? 'bg-[var(--crt-surface)] text-[var(--crt-ink)]'
                    : 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                }`}
              >
                {pushState === 'granted' ? (
                  <Bell className="w-3.5 h-3.5" />
                ) : (
                  <BellOff className="w-3.5 h-3.5" />
                )}
                <span>{pushState === 'granted' ? t.activePush : t.enablePush}</span>
              </button>
            </div>

            {/* Retro Sound Alerts */}
            <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 space-y-2.5">
              <label className="flex items-start justify-between gap-3 cursor-pointer select-none">
                <div className="min-w-0">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    {settings.soundAlertsEnabled ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    <span>{t.settingsSoundAlerts}</span>
                  </div>
                  <div className="text-[11px] text-[var(--crt-ink-dim)] leading-snug mt-0.5">
                    {t.settingsSoundAlertsDesc}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.soundAlertsEnabled}
                  onChange={(e) => onUpdateSettings({ soundAlertsEnabled: e.target.checked })}
                  className="mt-1 accent-[var(--crt-accent)] w-4 h-4 shrink-0"
                />
              </label>

              <button
                type="button"
                onClick={() => playTerminalBeep('alert')}
                className="px-2.5 py-1 border border-[var(--crt-border-dim)] bg-[var(--crt-surface)] text-[11px] font-terminal hover:border-[var(--crt-border)] cursor-pointer"
              >
                {t.settingsTestSound}
              </button>
            </div>

            {/* Regenerate Peer ID */}
            <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold">
                  {t.settingsRegenerateId} ({formatPeerId(peerId)})
                </div>
                <div className="text-[11px] text-[var(--crt-ink-dim)]">
                  {t.settingsRegenerateDesc}
                </div>
              </div>

              {!confirmRegen ? (
                <button
                  type="button"
                  onClick={() => setConfirmRegen(true)}
                  className="px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-surface)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.settingsRegenerateBtn}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onRegeneratePeerId();
                      setConfirmRegen(false);
                    }}
                    className="px-2.5 py-1 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer"
                  >
                    {t.settingsConfirmYes}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRegen(false)}
                    className="px-2.5 py-1 border border-[var(--crt-border-dim)] text-xs cursor-pointer"
                  >
                    {t.settingsCancel}
                  </button>
                </div>
              )}
            </div>

            {/* Reset All Preferences */}
            <div className="border border-[var(--crt-danger)]/60 bg-[var(--crt-bg)] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--crt-danger)]">
                  {t.settingsResetAll}
                </div>
                <div className="text-[11px] text-[var(--crt-ink-dim)]">
                  {t.settingsResetDesc}
                </div>
              </div>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="px-3 py-1.5 border border-[var(--crt-danger)] text-[var(--crt-danger)] hover:bg-[var(--crt-danger)] hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.settingsResetBtn}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetAll();
                      setConfirmReset(false);
                    }}
                    className="px-2.5 py-1 border border-[var(--crt-danger)] bg-[var(--crt-danger)] text-white text-xs font-bold cursor-pointer"
                  >
                    {t.settingsConfirmYes}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2.5 py-1 border border-[var(--crt-border-dim)] text-xs cursor-pointer"
                  >
                    {t.settingsCancel}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
