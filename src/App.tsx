import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Copy,
  Download,
  Lock,
  Plus,
  ShieldCheck,
  Sliders,
  Star,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { NetworkTelemetryChart } from './components/NetworkTelemetryChart';
import { NodeDirectoryCard } from './components/NodeDirectoryCard';
import { PlatformsView } from './components/PlatformsView';
import { CypherTitle } from './components/CypherTitle';
import {
  PixelHourglass,
  PixelLockIcon,
  PixelMonitorIcon,
  PixelWindowControls,
} from './components/PixelGraphics';
import { RemoteViewport } from './components/RemoteViewport';
import { SegmentedBar } from './components/SegmentedBar';
import { SettingsView } from './components/SettingsView';
import { formatPeerId, useRemoteEngine } from './hooks/useRemoteEngine';
import { normalizePeerId, useSavedPeers } from './lib/favorites';
import {
  getPushPermissionState,
  PushPermissionState,
  requestPushPermission,
} from './lib/notifications';
import { useOnlineStatus, usePWAInstall } from './lib/pwa';
import { useAppSettings } from './lib/settings';
import { useAutoTheme } from './lib/theme';
import { sendWakeOnLanPacket, useWakeOnLan } from './lib/wol';
import { Language, TRANSLATIONS, getStoredLanguage, setStoredLanguage } from './lib/i18n';
import { SessionPermissions } from './types/remote';

type MainSection = 'desktop' | 'sessions' | 'platforms' | 'security' | 'settings' | 'about';

export default function App() {
  const { settings, updateSettings, resetSettings } = useAppSettings();
  const engine = useRemoteEngine({
    defaultQuality: settings.defaultQuality,
    defaultClipboardAutoSync: settings.autoClipboardByDefault,
    soundAlertsEnabled: settings.soundAlertsEnabled,
  });
  const { preference, setPreference, colorScheme, setColorScheme, resolvedTheme } = useAutoTheme();
  const [lang, setLang] = useState<Language>(() => getStoredLanguage());
  const t = TRANSLATIONS[lang];
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const {
    savedPeers,
    savePeer,
    toggleFavorite,
    renameSavedPeer,
    updateSavedWol,
    markConnected,
    removeSavedPeer,
    isFavorite,
  } = useSavedPeers();
  const {
    targets: wolTargets,
    saveTarget: saveWolTarget,
    removeTarget: removeWolTarget,
    markWoken,
  } = useWakeOnLan();
  const [wakingKey, setWakingKey] = useState<string | null>(null);
  const [pendingAutoConnectPeerId, setPendingAutoConnectPeerId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const handleLanguageChange = (nextLang: Language) => {
    setLang(nextLang);
    setStoredLanguage(nextLang);
  };

  const handleResetAll = () => {
    resetSettings();
    setPreference('auto');
    setColorScheme('phosphor');
    handleLanguageChange('en');
  };

  const [section, setSection] = useState<MainSection>('desktop');
  const [targetIdInput, setTargetIdInput] = useState('');
  const [aliasDraft, setAliasDraft] = useState(engine.deviceName);
  const [copiedId, setCopiedId] = useState(false);
  const [showIOSInstall, setShowIOSInstall] = useState(false);
  const [consoleMinimized, setConsoleMinimized] = useState(false);
  const [pushState, setPushState] = useState<PushPermissionState>(() => getPushPermissionState());
  const [permissions, setPermissions] = useState<SessionPermissions>(settings.defaultPermissions);

  useEffect(() => {
    setPermissions(settings.defaultPermissions);
  }, [settings.defaultPermissions]);

  const targetInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAliasDraft(engine.deviceName);
  }, [engine.deviceName]);

  const activeSession =
    engine.sessions.find((s) => s.sessionId === engine.activeSessionId) || null;

  const readinessPercent =
    (engine.cryptoReady ? 50 : 15) + (engine.wsStatus === 'connected' ? 50 : 10);

  const handleCopyId = async () => {
    await navigator.clipboard.writeText(engine.peerId);
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleEnablePush = async () => {
    const res = await requestPushPermission();
    setPushState(res);
    if (res === 'granted') {
      engine.pushToast(
        'Notificaciones push activadas',
        'Recibirás alertas cuando un equipo solicite conexión o envíe archivos.',
        'success',
        true
      );
    } else if (res === 'denied') {
      engine.pushToast(
        'Permiso denegado en el navegador',
        'Habilita las notificaciones en la configuración del sitio para recibir alertas push.',
        'warning'
      );
    }
  };

  const handleConnectPeer = (rawId: string) => {
    const matched = engine.peers.find((p) => p.peerId === normalizePeerId(rawId));
    engine.connectToPeer(rawId, permissions);
    markConnected(rawId, matched?.name, matched?.os);
    setSection('desktop');
  };

  useEffect(() => {
    if (!pendingAutoConnectPeerId || engine.wsStatus !== 'connected') return;
    const online = engine.peers.find((p) => p.peerId === pendingAutoConnectPeerId);
    if (!online) return;
    setPendingAutoConnectPeerId(null);
    engine.connectToPeer(online.peerId, permissions);
    markConnected(online.peerId, online.name, online.os);
    setSection('desktop');
  }, [engine, markConnected, pendingAutoConnectPeerId, permissions]);

  const handleWakeTarget = async (params: {
    key: string;
    label?: string;
    macAddress: string;
    broadcastAddress?: string;
    port?: number;
    linkedPeerId?: string;
    autoConnect?: boolean;
  }): Promise<boolean> => {
    setWakingKey(params.key);
    const result = await sendWakeOnLanPacket({
      macAddress: params.macAddress,
      broadcastAddress: params.broadcastAddress,
      port: params.port,
    });
    setWakingKey(null);

    if (!result.ok) {
      engine.pushToast(t.wolPacketError, result.error || t.wolPacketError, 'danger');
      return false;
    }

    markWoken(params.key);
    markWoken(params.macAddress);
    if (params.autoConnect && params.linkedPeerId) {
      setPendingAutoConnectPeerId(params.linkedPeerId);
    }

    engine.pushToast(
      t.wolPacketSent,
      `${params.label ? `${params.label} · ` : ''}${result.mac} -> ${result.broadcastAddress}:${result.port}`,
      'success'
    );
    return true;
  };

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleConnectPeer(targetIdInput);
  };

  const handlePrimaryHeaderCta = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setSection('desktop');
    window.setTimeout(() => targetInputRef.current?.focus(), 60);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--crt-bg)] text-[var(--crt-ink)] relative">
      {/* Subtle CRT scanline texture layer */}
      <div className="pointer-events-none fixed inset-0 crt-scanlines z-40" aria-hidden="true" />

      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--crt-border)] bg-[var(--crt-bg)]/95 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setSection('desktop')}
            className="cursor-pointer"
          >
            <CypherTitle
              text="CommanderDesk"
              enabled={settings.cypherTitleEnabled}
              className="font-pixel text-base sm:text-lg tracking-tight crt-glow whitespace-nowrap shrink-0"
            />
          </button>

          {/* Zone 2: Single-line Navigation Links */}
          <nav className="hidden md:flex items-center gap-5 text-xs font-terminal">
            <button
              type="button"
              onClick={() => setSection('desktop')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'desktop'
                  ? 'border-[var(--crt-ink)] font-bold'
                  : 'border-transparent text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)]'
              }`}
            >
              {t.desktop}
            </button>
            <button
              type="button"
              onClick={() => setSection('sessions')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'sessions'
                  ? 'border-[var(--crt-ink)] font-bold'
                  : 'border-transparent text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)]'
              }`}
            >
              {t.sessions} ({engine.sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('platforms')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'platforms'
                  ? 'border-[var(--crt-ink)] font-bold'
                  : 'border-transparent text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)]'
              }`}
            >
              {t.platforms}
            </button>
            <button
              type="button"
              onClick={() => setSection('security')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'security'
                  ? 'border-[var(--crt-ink)] font-bold'
                  : 'border-transparent text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)]'
              }`}
            >
              {t.security}
            </button>
            <button
              type="button"
              onClick={() => setSection('settings')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                section === 'settings'
                  ? 'border-[var(--crt-ink)] font-bold'
                  : 'border-transparent text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{t.settings}</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('about')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'about'
                  ? 'border-[var(--crt-ink)] font-bold'
                  : 'border-transparent text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)]'
              }`}
            >
              {t.about}
            </button>
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handlePrimaryHeaderCta}
              className="px-4 py-2 bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border border-[var(--crt-border)] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity flex items-center gap-2"
            >
              {isInstallable ? (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.installApp}</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.connectDevice}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="md:hidden border-t border-[var(--crt-border-dim)] px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-terminal">
          {(
            [
              ['desktop', t.desktop],
              ['sessions', `${t.sessions} (${engine.sessions.length})`],
              ['platforms', t.platforms],
              ['security', t.security],
              ['settings', t.settings],
              ['about', t.about],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 ${
                section === key
                  ? 'border-[var(--crt-ink)] font-bold'
                  : 'border-transparent text-[var(--crt-ink-dim)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Workspace Utility Bar (Signaling, Local ID, Push Alerts, Settings shortcut) */}
      <div className="border-b border-[var(--crt-border-dim)] bg-[var(--crt-surface)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs font-terminal">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              {engine.wsStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 text-[var(--crt-ink)]" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-[var(--crt-danger)]" />
              )}
              <span>
                {t.signaling}:{' '}
                <strong
                  className={
                    engine.wsStatus === 'connected'
                      ? 'text-[var(--crt-secondary)]'
                      : 'text-[var(--crt-warn)]'
                  }
                >
                  {engine.wsStatus === 'connected'
                    ? t.connected
                    : engine.wsStatus === 'connecting'
                    ? t.connecting
                    : t.reconnecting}
                </strong>
                {engine.serverRttMs !== null && engine.wsStatus === 'connected' ? (
                  <span className="text-[var(--crt-highlight)]"> · {engine.serverRttMs} ms</span>
                ) : (
                  ''
                )}
              </span>
            </div>
            <span className="text-[var(--crt-ink-dim)] hidden sm:inline">·</span>
            <span className="text-[var(--crt-ink-dim)] hidden sm:inline">
              {t.localId}: <strong className="text-[var(--crt-secondary)]">{formatPeerId(engine.peerId)}</strong> ({engine.localOS})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Push Notifications Button */}
            <button
              type="button"
              onClick={() => void handleEnablePush()}
              className={`px-2.5 py-1 border text-[11px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                pushState === 'granted'
                  ? 'border-[var(--crt-border)] bg-[var(--crt-bg)] text-[var(--crt-ink)]'
                  : 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
              }`}
            >
              {pushState === 'granted' ? (
                <Bell className="w-3 h-3" />
              ) : (
                <BellOff className="w-3 h-3" />
              )}
              <span>
                {pushState === 'granted'
                  ? t.activePush
                  : pushState === 'unsupported'
                  ? t.inAppAlerts
                  : t.enablePush}
              </span>
            </button>

            {/* Quick Settings Shortcut */}
            <button
              type="button"
              onClick={() => setSection('settings')}
              aria-label={t.settings}
              className={`px-2.5 py-1 border text-[11px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                section === 'settings'
                  ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                  : 'border-[var(--crt-border)] bg-[var(--crt-bg)] text-[var(--crt-ink)] hover:bg-[var(--crt-surface)]'
              }`}
            >
              <Sliders className="w-3 h-3" />
              <span>{t.settings}</span>
            </button>

            {/* iOS Install Guide trigger if on Safari iOS */}
            {isIOS && !isInstalled && (
              <button
                type="button"
                onClick={() => setShowIOSInstall(true)}
                className="px-2.5 py-1 border border-[var(--crt-border)] bg-[var(--crt-bg)] text-[11px] cursor-pointer whitespace-nowrap"
              >
                {t.installIos}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Multi-Connection Session Tabs */}
        {section === 'desktop' && engine.sessions.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => engine.selectSession('')}
              className={`px-3 py-2 border text-xs font-terminal flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                !activeSession
                  ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                  : 'border-[var(--crt-border-dim)] bg-[var(--crt-surface)] hover:border-[var(--crt-border)]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.newConnection}</span>
            </button>

            {engine.sessions.map((s) => {
              const isSelected = activeSession?.sessionId === s.sessionId;
              return (
                <div
                  key={s.sessionId}
                  className={`flex items-center border shrink-0 ${
                    isSelected
                      ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                      : 'border-[var(--crt-border-dim)] bg-[var(--crt-surface)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => engine.selectSession(s.sessionId)}
                    className="px-3 py-2 text-xs font-terminal flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <PixelMonitorIcon className="w-3.5 h-3.5" />
                    <span>
                      {s.remoteName} ({formatPeerId(s.remotePeerId)})
                    </span>
                    {s.unreadChatCount > 0 && (
                      <span className="px-1 border border-current text-[10px]">
                        +{s.unreadChatCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => engine.closeSession(s.sessionId)}
                    aria-label={`${t.closeSession} ${s.remoteName}`}
                    className="px-2 py-2 border-l border-current/25 hover:bg-[var(--crt-danger)] hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Active Remote Session View */}
        {section === 'desktop' && activeSession ? (
          <RemoteViewport
            session={activeSession}
            clipboardPermission={engine.clipboardPermission}
            onStartScreenShare={engine.startScreenShare}
            onStopScreenShare={engine.stopScreenShare}
            onStartAudioShare={engine.startAudioShare}
            onStopAudioShare={engine.stopAudioShare}
            onToggleLocalAudioMute={engine.toggleLocalAudioMute}
            onSendInput={engine.sendRemoteInput}
            onSendMessage={engine.sendChatMessage}
            onSendFile={engine.sendFile}
            onSendClipboard={engine.sendClipboardToSession}
            onToggleClipboardAuto={engine.toggleClipboardAutoSync}
            onReadAndSyncClipboard={engine.readAndSyncLocalClipboard}
            onCloseSession={engine.closeSession}
            onQualityChange={engine.updateSessionQuality}
            t={t}
          />
        ) : section === 'desktop' ? (
          /* Home Command Console matching C:\AI_HUSTLE.EXE visual identity */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Dominant CRT Window */}
            <section className="lg:col-span-7 border border-[var(--crt-border)] bg-[var(--crt-bg)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
                  <span className="font-terminal text-xs font-bold text-[var(--crt-secondary)]">
                    C:\COMMANDERDESK.EXE
                  </span>
                  <PixelWindowControls
                    onMinimize={() => setConsoleMinimized((v) => !v)}
                    onMaximize={() => setConsoleMinimized(false)}
                    onClose={() => setSection('sessions')}
                  />
                </div>

                {!consoleMinimized && (
                  <div className="p-5 sm:p-7 space-y-6">
                    <h1 className="font-pixel text-2xl sm:text-4xl leading-tight crt-glow text-balance">
                      {t.heroTitle}
                    </h1>

                    {/* Framed Checklist Box */}
                    <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 sm:p-5 space-y-3 text-xs sm:text-sm font-terminal">
                      <div className="flex items-center justify-between gap-4">
                        <span>{t.e2eRow}</span>
                        <span className="font-bold text-[var(--crt-secondary)]">
                          {engine.cryptoReady ? '[ECDH+AES256]' : t.generatingLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span>{t.multiConnRow}</span>
                        <span className="font-bold text-[var(--crt-highlight)]">
                          [{engine.sessions.length} {t.activeLabel}]
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span>{t.filesChatRow}</span>
                        <span className="font-bold text-[var(--crt-secondary)]">{t.readyLabel}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span>{t.platformsRow}</span>
                        <span className="font-bold text-[var(--crt-highlight)]">{t.compatibleLabel}</span>
                      </div>
                    </div>

                    <SegmentedBar
                      percent={readinessPercent}
                      label={t.barLoadingLabel}
                    />

                    <div className="flex items-end justify-between gap-4 pt-2">
                      <div className="space-y-1">
                        <div className="text-xs text-[var(--crt-ink-dim)]">
                          {t.nodeStatusLabel}{' '}
                          <span className={engine.wsStatus === 'connected' ? 'text-[var(--crt-secondary)] font-bold' : 'text-[var(--crt-warn)] font-bold'}>
                            {engine.wsStatus === 'connected' ? t.onlineLabel : t.syncingLabel}
                          </span>
                        </div>
                        <div className="font-pixel text-xl sm:text-2xl crt-glow">
                          {engine.wsStatus === 'connected' ? t.readyToConnect : t.startingNetwork}
                        </div>
                      </div>
                      <PixelHourglass
                        className="w-11 h-13 text-[var(--crt-highlight)] shrink-0"
                        animated={engine.wsStatus !== 'connected'}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-[var(--crt-border)] bg-[var(--crt-surface)] text-xs text-[var(--crt-ink-dim)] flex flex-wrap items-center justify-between gap-2">
                <span>{t.p2pFooterNote}</span>
                <button
                  type="button"
                  onClick={() => setSection('platforms')}
                  className="underline font-bold text-[var(--crt-secondary)] cursor-pointer"
                >
                  {t.viewPlatformCode}
                </button>
              </div>
            </section>

            {/* Right Column: Local Peer Card + Connect Form + Live Network Directory */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              {/* Local ID & Alias Card */}
              <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--crt-border-dim)] pb-2.5">
                  <span className="text-xs font-bold tracking-wider text-[var(--crt-secondary)]">{t.thisWorkstation}</span>
                  <span className="text-xs text-[var(--crt-ink-dim)]">
                    {engine.localOS} · {resolvedTheme === 'dark' ? t.darkCrt : t.lightLcd}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 bg-[var(--crt-bg)] border border-[var(--crt-border)] p-3.5">
                  <div>
                    <div className="text-[11px] text-[var(--crt-ink-dim)] mb-0.5">
                      {t.yourConnId}
                    </div>
                    <div className="font-pixel text-2xl sm:text-3xl tracking-wider tabular-nums crt-glow">
                      {formatPeerId(engine.peerId)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyId()}
                    className="px-3 py-2 border border-[var(--crt-border)] bg-[var(--crt-surface)] hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                  >
                    {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId ? t.copied : t.copy}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={aliasDraft}
                    onChange={(e) => setAliasDraft(e.target.value)}
                    aria-label={t.aliasPlaceholder}
                    placeholder={t.aliasPlaceholder}
                    className="flex-1 min-w-0 bg-[var(--crt-bg)] border border-[var(--crt-border-dim)] px-3 py-2 text-xs focus:outline-none focus:border-[var(--crt-border)]"
                  />
                  <button
                    type="button"
                    onClick={() => engine.updateDeviceName(aliasDraft)}
                    className="px-3 py-2 border border-[var(--crt-border)] text-xs font-bold hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] cursor-pointer transition-colors"
                  >
                    {t.saveAlias}
                  </button>
                </div>
              </div>

              {/* Remote Connect Form */}
              <form
                onSubmit={handleConnectSubmit}
                className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[var(--crt-border-dim)] pb-2.5">
                  <span className="text-xs font-bold tracking-wider text-[var(--crt-secondary)]">{t.connectToRemote}</span>
                  <PixelLockIcon className="w-4 h-4 text-[var(--crt-highlight)]" />
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    ref={targetInputRef}
                    type="text"
                    inputMode="numeric"
                    value={targetIdInput}
                    onChange={(e) => setTargetIdInput(e.target.value)}
                    placeholder={t.remoteIdPlaceholder}
                    className="flex-1 min-w-0 bg-[var(--crt-bg)] border border-[var(--crt-border)] px-3 py-2.5 text-sm font-terminal tabular-nums focus:outline-none"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={
                        normalizePeerId(targetIdInput).length < 6 ||
                        normalizePeerId(targetIdInput) === engine.peerId
                      }
                      onClick={() => {
                        const clean = normalizePeerId(targetIdInput);
                        const matched = engine.peers.find((p) => p.peerId === clean);
                        toggleFavorite(clean, matched?.name, matched?.os);
                      }}
                      aria-label={
                        isFavorite(targetIdInput) ? t.unpinFavorite : t.saveToFavorites
                      }
                      title={
                        isFavorite(targetIdInput) ? t.unpinFavorite : t.saveToFavorites
                      }
                      className={`px-3 py-2.5 border text-xs font-bold cursor-pointer disabled:opacity-40 transition-colors ${
                        isFavorite(targetIdInput)
                          ? 'border-[var(--crt-secondary)] bg-[var(--crt-bg)] text-[var(--crt-secondary)]'
                          : 'border-[var(--crt-border)] bg-[var(--crt-bg)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-secondary)]'
                      }`}
                    >
                      <Star
                        className={`w-4 h-4 ${isFavorite(targetIdInput) ? 'fill-current' : ''}`}
                      />
                    </button>
                    <button
                      type="submit"
                      disabled={engine.wsStatus !== 'connected' || !targetIdInput.trim()}
                      className="flex-1 sm:flex-initial px-5 py-2.5 bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border border-[var(--crt-border)] text-xs font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      {t.connectBtn}
                    </button>
                  </div>
                </div>

                {/* Permission Checkboxes */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {(
                    [
                      ['screen', t.screen],
                      ['input', t.input],
                      ['files', t.files],
                      ['chat', t.chat],
                      ['audio', t.audioPerm],
                    ] as Array<[keyof SessionPermissions, string]>
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] px-2.5 py-1.5 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={permissions[key] !== false}
                        onChange={(e) =>
                          setPermissions((p) => ({ ...p, [key]: e.target.checked }))
                        }
                        className="accent-[var(--crt-accent)]"
                      />
                      <span className="truncate">{label}</span>
                    </label>
                  ))}
                </div>
              </form>

              {/* Live Online, Saved Favorites & Wake-on-LAN Node Directory */}
              <NodeDirectoryCard
                peers={engine.peers}
                savedPeers={savedPeers}
                wolTargets={wolTargets}
                localPeerId={engine.peerId}
                wsConnected={engine.wsStatus === 'connected'}
                wakingKey={wakingKey}
                pendingAutoConnectPeerId={pendingAutoConnectPeerId}
                isFavorite={isFavorite}
                onConnect={handleConnectPeer}
                onToggleFavorite={toggleFavorite}
                onSaveManual={(peerIdToSave, alias) => {
                  const matched = engine.peers.find((p) => p.peerId === peerIdToSave);
                  return savePeer({
                    peerId: peerIdToSave,
                    alias: alias || matched?.name,
                    os: matched?.os,
                    favorite: true,
                  });
                }}
                onRenameSaved={renameSavedPeer}
                onUpdateSavedWol={updateSavedWol}
                onRemoveSaved={removeSavedPeer}
                onPrefillId={(id) => {
                  setTargetIdInput(formatPeerId(id));
                  targetInputRef.current?.focus();
                }}
                onWakeTarget={handleWakeTarget}
                onSaveWolTarget={saveWolTarget}
                onRemoveWolTarget={removeWolTarget}
                onCancelAutoConnect={() => setPendingAutoConnectPeerId(null)}
                t={t}
              />
            </div>
          </div>
        ) : section === 'sessions' ? (
          /* Multi-Session Overview Grid */
          <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)]">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
              <span className="font-terminal text-xs font-bold text-[var(--crt-secondary)]">
                {t.sessionsWindowTitle}
              </span>
              <PixelWindowControls onClose={() => setSection('desktop')} />
            </div>

            <div className="p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-pixel text-xl crt-glow">{t.sessionsHeading}</h2>
                  <p className="text-xs text-[var(--crt-ink-dim)] mt-1">
                    {t.sessionsSubheading}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    engine.selectSession('');
                    setSection('desktop');
                  }}
                  className="px-4 py-2 bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border border-[var(--crt-border)] text-xs font-bold cursor-pointer"
                >
                  + {t.newConnection}
                </button>
              </div>

              {engine.sessions.length === 0 ? (
                <div className="border border-dashed border-[var(--crt-border)] bg-[var(--crt-surface)] p-8 text-center space-y-3">
                  <PixelMonitorIcon className="w-8 h-8 mx-auto text-[var(--crt-ink-dim)]" />
                  <p className="text-sm font-bold">{t.noActiveSessions}</p>
                  <p className="text-xs text-[var(--crt-ink-dim)] max-w-md mx-auto">
                    {t.noActiveSessionsDesc}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('desktop')}
                    className="px-4 py-2 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer"
                  >
                    {t.goToDesktop}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {engine.sessions.map((s) => (
                    <div
                      key={s.sessionId}
                      className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm">{s.remoteName}</div>
                            <div className="text-xs text-[var(--crt-ink-dim)] tabular-nums">
                              {formatPeerId(s.remotePeerId)} · {s.remoteOs}
                            </div>
                          </div>
                          <span className="text-[11px] font-terminal border border-[var(--crt-border)] px-2 py-0.5 bg-[var(--crt-bg)]">
                            {s.status.toUpperCase()}
                          </span>
                        </div>

                        <div className="text-xs font-terminal space-y-1 border-t border-[var(--crt-border-dim)] pt-2">
                          <div className="flex justify-between">
                            <span className="text-[var(--crt-ink-dim)]">{t.e2eFingerprint}</span>
                            <span className="tabular-nums">{s.fingerprint || t.pending}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--crt-ink-dim)]">{t.messagesLabel}</span>
                            <span className="tabular-nums">
                              {s.messages.filter((m) => m.direction !== 'system').length}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--crt-ink-dim)]">{t.filesLabel}</span>
                            <span className="tabular-nums">{s.transfers.length}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            engine.selectSession(s.sessionId);
                            setSection('desktop');
                          }}
                          className="flex-1 py-2 bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border border-[var(--crt-border)] text-xs font-bold cursor-pointer"
                        >
                          {t.openSession}
                        </button>
                        <button
                          type="button"
                          onClick={() => engine.closeSession(s.sessionId)}
                          className="px-3 py-2 border border-[var(--crt-danger)] text-[var(--crt-danger)] text-xs font-bold hover:bg-[var(--crt-danger)] hover:text-white cursor-pointer transition-colors"
                        >
                          {t.closeSession}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : section === 'platforms' ? (
          <PlatformsView />
        ) : section === 'security' ? (
          /* Security E2E Audit View */
          <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)]">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
              <span className="font-terminal text-xs font-bold text-[var(--crt-secondary)]">
                {t.securityWindowTitle}
              </span>
              <PixelWindowControls onClose={() => setSection('desktop')} />
            </div>

            <div className="p-5 sm:p-7 space-y-6">
              <div className="flex items-start gap-4 border-b border-[var(--crt-border-dim)] pb-5">
                <ShieldCheck className="w-9 h-9 text-[var(--crt-secondary)] shrink-0" />
                <div>
                  <h2 className="font-pixel text-xl sm:text-2xl crt-glow">
                    {t.securityHeading}
                  </h2>
                  <p className="text-xs text-[var(--crt-ink-dim)] mt-1 max-w-2xl leading-relaxed">
                    {t.securitySubheading}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 space-y-2">
                  <div className="font-bold flex items-center gap-2 text-[var(--crt-secondary)]">
                    <Lock className="w-4 h-4" />
                    <span>{t.secStep1Title}</span>
                  </div>
                  <p className="text-[var(--crt-ink-dim)] leading-relaxed">
                    {t.secStep1Desc}
                  </p>
                </div>

                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 space-y-2">
                  <div className="font-bold flex items-center gap-2 text-[var(--crt-highlight)]">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t.secStep2Title}</span>
                  </div>
                  <p className="text-[var(--crt-ink-dim)] leading-relaxed">
                    {t.secStep2Desc}
                  </p>
                </div>

                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 space-y-2">
                  <div className="font-bold flex items-center gap-2 text-[var(--crt-secondary)]">
                    <Bell className="w-4 h-4" />
                    <span>{t.secStep3Title}</span>
                  </div>
                  <p className="text-[var(--crt-ink-dim)] leading-relaxed">
                    {t.secStep3Desc}
                  </p>
                </div>
              </div>

              <NetworkTelemetryChart
                history={engine.telemetryHistory}
                wsStatus={engine.wsStatus}
                currentRttMs={engine.serverRttMs}
                onMeasureNow={engine.measureLatencyNow}
                t={t}
              />
            </div>
          </div>
        ) : section === 'settings' ? (
          <SettingsView
            t={t}
            lang={lang}
            onLanguageChange={handleLanguageChange}
            themePreference={preference}
            onThemePreferenceChange={setPreference}
            colorScheme={colorScheme}
            onColorSchemeChange={setColorScheme}
            settings={settings}
            onUpdateSettings={updateSettings}
            onResetAll={handleResetAll}
            peerId={engine.peerId}
            deviceName={engine.deviceName}
            onUpdateDeviceName={engine.updateDeviceName}
            onRegeneratePeerId={engine.regeneratePeerId}
            pushState={pushState}
            onEnablePush={handleEnablePush}
            onClose={() => setSection('desktop')}
          />
        ) : (
          /* About / Acerca de View */
          <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)]">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
              <span className="font-terminal text-xs font-bold text-[var(--crt-secondary)]">
                {t.systemInfo}
              </span>
              <PixelWindowControls onClose={() => setSection('desktop')} />
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-[var(--crt-border-dim)] pb-6">
                <div>
                  <h2 className="font-pixel text-2xl sm:text-3xl crt-glow">
                    CommanderDesk
                  </h2>
                  <p className="text-xs text-[var(--crt-ink-dim)] mt-2 max-w-2xl leading-relaxed font-terminal">
                    {t.aboutDesc}
                  </p>
                </div>
                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 font-terminal text-xs space-y-1.5 shrink-0">
                  <div className="flex justify-between gap-4">
                    <span className="text-[var(--crt-ink-dim)]">{t.version}:</span>
                    <span className="font-bold text-[var(--crt-secondary)]">v1.2.0-PROD</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[var(--crt-ink-dim)]">{t.creationDate}:</span>
                    <span className="font-bold">{t.creationDateValue}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[var(--crt-ink-dim)]">{t.author}:</span>
                    <span className="font-bold text-[var(--crt-highlight)]">Edel Arencibia Baez</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-terminal">
                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 space-y-2">
                  <div className="font-bold text-sm text-[var(--crt-ink)]">{t.aboutCard1Title}</div>
                  <p className="text-[var(--crt-ink-dim)] leading-relaxed">
                    {t.aboutCard1Desc}
                  </p>
                </div>

                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 space-y-2">
                  <div className="font-bold text-sm text-[var(--crt-ink)]">{t.aboutCard2Title}</div>
                  <p className="text-[var(--crt-ink-dim)] leading-relaxed">
                    {t.aboutCard2Desc}
                  </p>
                </div>

                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 space-y-2">
                  <div className="font-bold text-sm text-[var(--crt-ink)]">{t.aboutCard3Title}</div>
                  <p className="text-[var(--crt-ink-dim)] leading-relaxed">
                    {t.aboutCard3Desc}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Incoming Connection Request Modal */}
      {engine.incomingRequests.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md border-2 border-[var(--crt-border)] bg-[var(--crt-bg)] shadow-2xl">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
              <span className="font-terminal text-xs font-bold">
                {t.incomingAlert}
              </span>
              <PixelWindowControls
                onClose={() =>
                  void engine.respondToRequest(engine.incomingRequests[0].sessionId, false)
                }
              />
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-pixel text-lg crt-glow">{t.incomingRemoteRequest}</div>
                  <div className="text-xs text-[var(--crt-ink-dim)] mt-0.5">
                    {engine.incomingRequests[0].fromName} ·{' '}
                    {formatPeerId(engine.incomingRequests[0].fromPeerId)} (
                    {engine.incomingRequests[0].fromOs})
                  </div>
                </div>
                <PixelHourglass className="w-9 h-10 text-[var(--crt-ink)] shrink-0" animated />
              </div>

              <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-surface)] p-3 text-xs font-terminal space-y-1">
                <div className="flex justify-between">
                  <span>&gt; {t.screen.toUpperCase()}</span>
                  <span>{engine.incomingRequests[0].permissions.screen ? '[SI]' : '[NO]'}</span>
                </div>
                <div className="flex justify-between">
                  <span>&gt; {t.input.toUpperCase()}</span>
                  <span>{engine.incomingRequests[0].permissions.input ? '[SI]' : '[NO]'}</span>
                </div>
                <div className="flex justify-between">
                  <span>&gt; {t.files.toUpperCase()}</span>
                  <span>{engine.incomingRequests[0].permissions.files ? '[SI]' : '[NO]'}</span>
                </div>
                <div className="flex justify-between">
                  <span>&gt; {t.chat.toUpperCase()}</span>
                  <span>{engine.incomingRequests[0].permissions.chat ? '[SI]' : '[NO]'}</span>
                </div>
                <div className="flex justify-between">
                  <span>&gt; {t.audioPerm.toUpperCase()}</span>
                  <span>
                    {engine.incomingRequests[0].permissions.audio !== false ? '[SI]' : '[NO]'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    void engine.respondToRequest(engine.incomingRequests[0].sessionId, true)
                  }
                  className="flex-1 py-2.5 bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border border-[var(--crt-border)] text-xs font-bold cursor-pointer"
                >
                  {t.acceptConnection}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void engine.respondToRequest(engine.incomingRequests[0].sessionId, false)
                  }
                  className="px-4 py-2.5 border border-[var(--crt-danger)] text-[var(--crt-danger)] text-xs font-bold hover:bg-[var(--crt-danger)] hover:text-white cursor-pointer"
                >
                  {t.reject}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* iOS Safari PWA Install Modal */}
      {showIOSInstall && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm border border-[var(--crt-border)] bg-[var(--crt-bg)] p-5 space-y-4">
            <h3 className="font-pixel text-base crt-glow">{t.iosInstallTitle}</h3>
            <p className="text-xs leading-relaxed text-[var(--crt-ink-dim)]">
              1. Pulsa el botón <strong>Compartir</strong> en Safari.<br />
              2. Desplázate y selecciona <strong>Añadir a pantalla de inicio</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSInstall(false)}
              className="w-full py-2 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer"
            >
              {t.iosInstallClose}
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification Stack */}
      {engine.notifications.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-xs w-full pointer-events-none">
          {engine.notifications.map((n) => (
            <div
              key={n.id}
              className={`pointer-events-auto border p-3 bg-[var(--crt-bg)] shadow-lg flex items-start justify-between gap-2 text-xs ${
                n.kind === 'danger'
                  ? 'border-[var(--crt-danger)]'
                  : 'border-[var(--crt-border)]'
              }`}
            >
              <div className="min-w-0">
                <div className="font-bold truncate">{n.title}</div>
                <div className="text-[var(--crt-ink-dim)] mt-0.5 leading-snug">{n.body}</div>
              </div>
              <button
                type="button"
                onClick={() => engine.dismissNotification(n.id)}
                aria-label={t.dismissAlert}
                className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Offline PWA Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 border border-[var(--crt-warn)] bg-[var(--crt-bg)] px-3 py-2 text-xs font-terminal flex items-center gap-2">
          <WifiOff className="w-3.5 h-3.5 text-[var(--crt-warn)]" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-[var(--crt-border-dim)] bg-[var(--crt-surface)] mt-auto">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--crt-ink-dim)]">
          <span>{t.footerTagline}</span>
          <span>Windows · macOS · Linux · Web PWA · Android · iOS</span>
        </div>
      </footer>
    </div>
  );
}
