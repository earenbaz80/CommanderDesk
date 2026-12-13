import React, { useEffect, useRef, useState } from 'react';
import {
  Clipboard,
  ClipboardCheck,
  HelpCircle,
  Keyboard,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  MousePointer,
  PhoneOff,
  Radio,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatPeerId } from '../hooks/useRemoteEngine';
import { TRANSLATIONS, TranslationDict } from '../lib/i18n';
import { useRemoteMacros } from '../lib/macros';
import { RemoteInputEvent, RemoteSession } from '../types/remote';
import { ChatFilePanel } from './ChatFilePanel';
import { MacroToolbar } from './MacroToolbar';
import { PixelHourglass, PixelWindowControls } from './PixelGraphics';
import { ShortcutsFloatingPanel } from './ShortcutsFloatingPanel';

interface AudioLevelMeterProps {
  stream: MediaStream | null;
  muted?: boolean;
  label: string;
}

const AudioLevelMeter: React.FC<AudioLevelMeterProps> = ({ stream, muted = false, label }) => {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!stream || muted || stream.getAudioTracks().length === 0) {
      setLevel(0);
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let rafId = 0;
    let closed = false;
    let ctx: AudioContext | null = null;

    try {
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const tick = () => {
        if (closed) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        const normalized = Math.min(1, rms * 3.8);
        setLevel(normalized);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      setLevel(0);
    }

    return () => {
      closed = true;
      cancelAnimationFrame(rafId);
      if (ctx) {
        void ctx.close().catch(() => {});
      }
    };
  }, [stream, muted]);

  const activeBars = Math.round(level * 8);

  return (
    <div
      className="flex items-center gap-0.5 px-1.5 py-1 border border-[var(--crt-border-dim)] bg-[var(--crt-bg)]"
      aria-label={label}
      title={label}
    >
      {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
        const isLit = !muted && idx < activeBars;
        const barColor =
          idx >= 6
            ? 'bg-[var(--crt-danger)]'
            : idx >= 4
              ? 'bg-[var(--crt-secondary)]'
              : 'bg-[var(--crt-highlight)]';
        return (
          <span
            key={idx}
            className={`w-1 h-3 transition-opacity ${
              isLit ? `${barColor} opacity-100` : 'bg-[var(--crt-border-dim)] opacity-35'
            }`}
          />
        );
      })}
    </div>
  );
};

interface RemoteViewportProps {
  session: RemoteSession;
  clipboardPermission: 'unknown' | 'granted' | 'denied';
  onStartScreenShare: (sessionId: string) => Promise<void>;
  onStopScreenShare: (sessionId: string) => void;
  onStartAudioShare: (sessionId: string, source: 'system' | 'mic') => Promise<void>;
  onStopAudioShare: (sessionId: string) => void;
  onToggleLocalAudioMute: (sessionId: string) => void;
  onSendInput: (sessionId: string, event: RemoteInputEvent) => Promise<void>;
  onSendMessage: (sessionId: string, text: string) => Promise<void>;
  onSendFile: (sessionId: string, file: File) => Promise<void>;
  onSendClipboard: (sessionId: string, text: string) => Promise<boolean>;
  onToggleClipboardAuto: (sessionId: string) => void;
  onReadAndSyncClipboard: (sessionId?: string) => Promise<boolean>;
  onCloseSession: (sessionId: string) => void;
  onQualityChange: (sessionId: string, quality: RemoteSession['quality']) => void;
  t?: TranslationDict;
}

export const RemoteViewport: React.FC<RemoteViewportProps> = ({
  session,
  clipboardPermission,
  onStartScreenShare,
  onStopScreenShare,
  onStartAudioShare,
  onStopAudioShare,
  onToggleLocalAudioMute,
  onSendInput,
  onSendMessage,
  onSendFile,
  onSendClipboard,
  onToggleClipboardAuto,
  onReadAndSyncClipboard,
  onCloseSession,
  onQualityChange,
  t = TRANSLATIONS.es,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [captureKeyboard, setCaptureKeyboard] = useState(false);
  const [mobileKeyInput, setMobileKeyInput] = useState('');
  const [showSidePanel, setShowSidePanel] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [remoteAudioMuted, setRemoteAudioMuted] = useState(false);
  const [remoteVolume, setRemoteVolume] = useState(0.85);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const lastMoveSentRef = useRef(0);
  const {
    macros,
    addMacro,
    removeMacro,
    togglePinMacro,
    moveMacro,
    resetMacros,
  } = useRemoteMacros();

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = session.remoteStream;
    }
  }, [session.remoteStream]);

  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    audioEl.srcObject = session.remoteAudioStream;
    audioEl.volume = remoteVolume;
    audioEl.muted = remoteAudioMuted;
    if (session.remoteAudioStream) {
      void audioEl
        .play()
        .then(() => setAutoplayBlocked(false))
        .catch(() => setAutoplayBlocked(true));
    } else {
      setAutoplayBlocked(false);
    }
  }, [session.remoteAudioStream, remoteAudioMuted, remoteVolume]);

  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    audioEl.volume = remoteVolume;
    audioEl.muted = remoteAudioMuted;
  }, [remoteAudioMuted, remoteVolume]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      await stageRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        return;
      }

      const lowerKey = e.key.toLowerCase();

      // Local session shortcuts (Alt+Key, ?, F1, Escape)
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (lowerKey === 'k' && session.status === 'connected') {
          e.preventDefault();
          setCaptureKeyboard((v) => !v);
          return;
        }
        if (lowerKey === 'f') {
          e.preventDefault();
          void toggleFullscreen();
          return;
        }
        if (lowerKey === 'p') {
          e.preventDefault();
          setShowSidePanel((v) => !v);
          return;
        }
        if (lowerKey === 's' && session.status === 'connected') {
          e.preventDefault();
          if (session.isSharingLocalScreen) {
            onStopScreenShare(session.sessionId);
          } else {
            void onStartScreenShare(session.sessionId);
          }
          return;
        }
        if (lowerKey === 'c' && session.status === 'connected') {
          e.preventDefault();
          onToggleClipboardAuto(session.sessionId);
          return;
        }
        if (lowerKey === 'm' && session.status === 'connected' && session.isSharingLocalAudio) {
          e.preventDefault();
          onToggleLocalAudioMute(session.sessionId);
          return;
        }
      }

      if (!captureKeyboard) {
        if (e.key === '?' || e.key === 'F1') {
          e.preventDefault();
          setShowShortcuts((v) => !v);
          return;
        }
        if (e.key === 'Escape' && showShortcuts) {
          e.preventDefault();
          setShowShortcuts(false);
          return;
        }
      }

      if (!captureKeyboard || session.status !== 'connected') return;
      e.preventDefault();
      void onSendInput(session.sessionId, {
        kind: 'keydown',
        key: e.key,
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    captureKeyboard,
    onSendInput,
    onStartScreenShare,
    onStopScreenShare,
    onToggleClipboardAuto,
    onToggleLocalAudioMute,
    session.isSharingLocalAudio,
    session.isSharingLocalScreen,
    session.sessionId,
    session.status,
    showShortcuts,
  ]);

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (session.status !== 'connected' || !session.permissions.input) return;
    const now = performance.now();
    if (now - lastMoveSentRef.current < 45) return;
    lastMoveSentRef.current = now;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    void onSendInput(session.sessionId, { kind: 'mousemove', x, y });
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (session.status !== 'connected' || !session.permissions.input) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    void onSendInput(session.sessionId, { kind: 'mousedown', x, y, button: e.button });
  };

  return (
    <div
      ref={stageRef}
      className="relative border border-[var(--crt-border)] bg-[var(--crt-bg)] flex flex-col"
    >
      {/* Retro Window Chrome Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-terminal text-xs font-bold truncate">
            C:\SESION_{formatPeerId(session.remotePeerId).replace(/\s/g, '_')}.EXE
          </span>
          <span className="text-xs text-[var(--crt-ink-dim)] whitespace-nowrap hidden sm:inline">
            {session.remoteName} · {session.remoteOs}
          </span>
          {session.fingerprint && (
            <span className="text-[11px] font-terminal text-[var(--crt-ink)] whitespace-nowrap hidden md:inline">
              [E2E {session.fingerprint}]
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowShortcuts((v) => !v)}
            aria-pressed={showShortcuts}
            className={`px-2.5 py-1 border text-xs font-terminal flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              showShortcuts
                ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                : 'border-[var(--crt-border)] text-[var(--crt-secondary)] hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{t.shortcutsBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSidePanel((v) => !v)}
            className="px-2.5 py-1 border border-[var(--crt-border)] text-xs font-terminal hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] transition-colors cursor-pointer whitespace-nowrap"
          >
            {showSidePanel ? t.hidePanel : t.chatAndFiles}
          </button>
          <PixelWindowControls
            onMinimize={() => setShowSidePanel((v) => !v)}
            onMaximize={() => void toggleFullscreen()}
            onClose={() => onCloseSession(session.sessionId)}
          />
        </div>
      </div>

      {/* Session Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--crt-border-dim)] bg-[var(--crt-bg)]">
        <div className="flex flex-wrap items-center gap-2">
          {!session.isSharingLocalScreen ? (
            <button
              type="button"
              disabled={session.status !== 'connected'}
              onClick={() => void onStartScreenShare(session.sessionId)}
              className="px-3 py-1.5 bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border border-[var(--crt-border)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{t.shareScreen}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onStopScreenShare(session.sessionId)}
              className="px-3 py-1.5 bg-[var(--crt-danger)] text-white border border-[var(--crt-danger)] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <MonitorOff className="w-3.5 h-3.5" />
              <span>{t.stopScreen}</span>
            </button>
          )}

          <button
            type="button"
            disabled={session.status !== 'connected'}
            onClick={() => setCaptureKeyboard((v) => !v)}
            className={`px-3 py-1.5 border text-xs font-terminal flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40 ${
              captureKeyboard
                ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border-[var(--crt-border)] font-bold'
                : 'border-[var(--crt-border-dim)] text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>{captureKeyboard ? t.keyboardCaptured : t.captureKeyboard}</span>
          </button>

          <button
            type="button"
            disabled={session.status !== 'connected'}
            onClick={() => onToggleClipboardAuto(session.sessionId)}
            className={`px-3 py-1.5 border text-xs font-terminal flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40 ${
              session.clipboardAutoSync
                ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border-[var(--crt-border)] font-bold'
                : 'border-[var(--crt-border-dim)] text-[var(--crt-ink)] hover:border-[var(--crt-border)]'
            }`}
          >
            {session.clipboardAutoSync ? (
              <ClipboardCheck className="w-3.5 h-3.5" />
            ) : (
              <Clipboard className="w-3.5 h-3.5" />
            )}
            <span>
              {session.clipboardAutoSync ? 'Portapapeles E2E: ON' : 'Portapapeles E2E: OFF'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Calidad de transmisión"
            value={session.quality}
            onChange={(e) =>
              onQualityChange(session.sessionId, e.target.value as RemoteSession['quality'])
            }
            className="bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs font-terminal text-[var(--crt-ink)] focus:outline-none"
          >
            <option value="auto">{t.qualityAuto}</option>
            <option value="low">{t.qualityLow}</option>
            <option value="medium">{t.qualityMedium}</option>
            <option value="high">{t.qualityHigh}</option>
            <option value="60fps">{t.quality60fps}</option>
          </select>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label="Fullscreen"
            className="p-1.5 border border-[var(--crt-border-dim)] hover:border-[var(--crt-border)] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => onCloseSession(session.sessionId)}
            className="px-3 py-1.5 border border-[var(--crt-danger)] text-[var(--crt-danger)] hover:bg-[var(--crt-danger)] hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>{t.endCall}</span>
          </button>
        </div>
      </div>

      {/* Customizable Key-Combo Macro Toolbar */}
      <MacroToolbar
        t={t}
        macros={macros}
        isConnected={session.status === 'connected'}
        canInjectInput={session.permissions.input}
        onTriggerMacro={(combo) =>
          void onSendInput(session.sessionId, { kind: 'shortcut', combo })
        }
        onAddMacro={addMacro}
        onRemoveMacro={removeMacro}
        onTogglePin={togglePinMacro}
        onMoveMacro={moveMacro}
        onResetMacros={resetMacros}
      />

      {/* Bidirectional WebRTC Audio Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 border-b border-[var(--crt-border-dim)] bg-[var(--crt-surface)] text-xs font-terminal">
        {/* Outgoing TX Audio */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 font-bold text-[var(--crt-secondary)]">
            <Radio className="w-3.5 h-3.5" />
            <span>{t.audioStripLabel}:</span>
          </span>
          <span
            className={`px-1.5 py-0.5 border text-[10px] font-bold ${
              session.isSharingLocalAudio
                ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)]'
            }`}
          >
            TX:{' '}
            {session.isSharingLocalAudio
              ? `${t.txActive}${session.localAudioSource ? ` (${session.localAudioSource.toUpperCase()})` : ''}`
              : t.txOff}
          </span>

          <button
            type="button"
            disabled={session.status !== 'connected' || session.permissions.audio === false}
            onClick={() => void onStartAudioShare(session.sessionId, 'system')}
            className={`px-2.5 py-1 border text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap transition-colors ${
              session.isSharingLocalAudio && session.localAudioSource === 'system'
                ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] hover:border-[var(--crt-border)]'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{t.shareSystemAudio}</span>
          </button>

          <button
            type="button"
            disabled={session.status !== 'connected' || session.permissions.audio === false}
            onClick={() => void onStartAudioShare(session.sessionId, 'mic')}
            className={`px-2.5 py-1 border text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap transition-colors ${
              session.isSharingLocalAudio && session.localAudioSource === 'mic'
                ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] hover:border-[var(--crt-border)]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{t.shareMicAudio}</span>
          </button>

          {session.isSharingLocalAudio && (
            <>
              <button
                type="button"
                onClick={() => onToggleLocalAudioMute(session.sessionId)}
                className={`px-2.5 py-1 border text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  session.localAudioMuted
                    ? 'border-[var(--crt-warn)] text-[var(--crt-warn)] bg-[var(--crt-bg)] font-bold'
                    : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] hover:border-[var(--crt-border)]'
                }`}
              >
                {session.localAudioMuted ? (
                  <MicOff className="w-3.5 h-3.5" />
                ) : (
                  <Mic className="w-3.5 h-3.5" />
                )}
                <span>{session.localAudioMuted ? t.unmuteTx : t.muteTx}</span>
              </button>

              <button
                type="button"
                onClick={() => onStopAudioShare(session.sessionId)}
                className="px-2.5 py-1 border border-[var(--crt-danger)] text-[var(--crt-danger)] hover:bg-[var(--crt-danger)] hover:text-white text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
              >
                {t.stopAudioBtn}
              </button>
            </>
          )}

          <AudioLevelMeter
            stream={session.localAudioStream}
            muted={session.localAudioMuted}
            label="TX Audio Level"
          />
        </div>

        {/* Incoming RX Audio */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-1.5 py-0.5 border text-[10px] font-bold ${
              session.remoteAudioStream
                ? 'border-[var(--crt-border)] bg-[var(--crt-bg)] text-[var(--crt-highlight)]'
                : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)]'
            }`}
          >
            RX: {session.remoteAudioStream ? t.rxReceiving : t.rxStandby}
          </span>

          <AudioLevelMeter
            stream={session.remoteAudioStream}
            muted={remoteAudioMuted}
            label="RX Audio Level"
          />

          <button
            type="button"
            disabled={!session.remoteAudioStream}
            onClick={() => setRemoteAudioMuted((v) => !v)}
            className={`px-2.5 py-1 border text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap ${
              remoteAudioMuted
                ? 'border-[var(--crt-warn)] text-[var(--crt-warn)] bg-[var(--crt-bg)] font-bold'
                : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] hover:border-[var(--crt-border)]'
            }`}
          >
            {remoteAudioMuted ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            <span>{remoteAudioMuted ? t.unmuteRx : t.muteRx}</span>
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={remoteVolume}
            onChange={(e) => setRemoteVolume(Number(e.target.value))}
            aria-label="RX Volume"
            className="w-20 accent-[var(--crt-accent)] cursor-pointer"
          />

          {autoplayBlocked && session.remoteAudioStream && (
            <button
              type="button"
              onClick={() => {
                const el = remoteAudioRef.current;
                if (!el) return;
                void el
                  .play()
                  .then(() => setAutoplayBlocked(false))
                  .catch(() => setAutoplayBlocked(true));
              }}
              className="px-2.5 py-1 border border-[var(--crt-warn)] bg-[var(--crt-warn)] text-black text-xs font-bold cursor-pointer whitespace-nowrap animate-pulse"
            >
              {t.unlockAudioRx}
            </button>
          )}
        </div>
      </div>

      {/* Hidden Audio Sink for Incoming WebRTC Audio Stream */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Main Split: Remote Screen + Side Chat/File Dock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* Remote Screen Canvas */}
        <div
          className={`${
            showSidePanel ? 'lg:col-span-8' : 'lg:col-span-12'
          } flex flex-col border-b lg:border-b-0 ${
            showSidePanel ? 'lg:border-r border-[var(--crt-border)]' : ''
          }`}
        >
          <div
            onMouseMove={handleStageMouseMove}
            onClick={handleStageClick}
            className="relative flex-1 min-h-[380px] bg-[var(--crt-bg)] flex items-center justify-center overflow-hidden select-none cursor-crosshair"
          >
            {session.remoteStream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full max-h-[620px] object-contain bg-black"
              />
            ) : session.status === 'requesting' || session.status === 'handshaking' ? (
              <div className="p-6 text-center max-w-md space-y-4">
                <PixelHourglass className="w-12 h-14 mx-auto text-[var(--crt-ink)]" animated />
                <h3 className="font-pixel text-lg crt-glow">{t.waitingAuth}</h3>
                <p className="text-xs text-[var(--crt-ink-dim)] leading-relaxed">
                  {t.waitingAuthDesc} ({formatPeerId(session.remotePeerId)})
                </p>
              </div>
            ) : session.status === 'error' || session.status === 'closed' ? (
              <div className="p-6 text-center max-w-md space-y-3 border border-[var(--crt-danger)] bg-[var(--crt-surface)]">
                <h3 className="font-pixel text-base text-[var(--crt-danger)]">
                  {session.status === 'closed' ? t.sessionEnded : t.connError}
                </h3>
                <p className="text-xs text-[var(--crt-ink)]">
                  {session.errorMessage || t.sessionEnded}
                </p>
              </div>
            ) : (
              <div className="p-6 w-full max-w-xl">
                <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3 border-b border-[var(--crt-border-dim)] pb-3">
                    <div>
                      <div className="font-pixel text-sm sm:text-base crt-glow">
                        {t.sessionConnectedTitle}
                      </div>
                      <div className="text-xs text-[var(--crt-ink-dim)] mt-0.5">
                        {session.remoteName} ({session.remoteOs}) · {formatPeerId(session.remotePeerId)}
                      </div>
                    </div>
                    <Shield className="w-7 h-7 text-[var(--crt-ink)] shrink-0" />
                  </div>

                  <div className="space-y-1.5 text-xs font-terminal">
                    <div className="flex justify-between">
                      <span className="text-[var(--crt-ink-dim)]">&gt; TUNEL CRIPTOGRAFICO</span>
                      <span>[AES-256-GCM ACTIVO]</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--crt-ink-dim)]">&gt; CHAT Y ARCHIVOS</span>
                      <span>[LISTO]</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--crt-ink-dim)]">&gt; CONTROL DE ENTRADA</span>
                      <span>
                        {session.permissions.input ? '[HABILITADO]' : '[SOLO LECTURA]'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--crt-ink-dim)]">&gt; STREAM DE VIDEO</span>
                      <span>
                        {session.isSharingLocalScreen
                          ? '[ENVIANDO PANTALLA]'
                          : '[ESPERANDO PANTALLA REMOTA]'}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--crt-ink-dim)] leading-relaxed">
                    Mueve el ratón sobre este lienzo para enviar coordenadas de cursor cifradas, usa el chat o transfiere archivos en el panel derecho, o pulsa{' '}
                    <strong className="text-[var(--crt-ink)]">Compartir Mi Pantalla</strong> para transmitir tu escritorio por WebRTC.
                  </p>
                </div>
              </div>
            )}

            {/* Live remote cursor indicator (when remote peer sends pointer events) */}
            {session.lastRemoteCursor && Date.now() - session.lastRemoteCursor.ts < 8000 && (
              <div
                style={{
                  left: `${session.lastRemoteCursor.x * 100}%`,
                  top: `${session.lastRemoteCursor.y * 100}%`,
                }}
                className="pointer-events-none absolute -translate-x-1 -translate-y-1 flex items-center gap-1"
              >
                <MousePointer className="w-4 h-4 text-[var(--crt-ink)] fill-[var(--crt-accent)]" />
                <span className="px-1 py-0.5 text-[10px] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold">
                  {session.remoteName}
                </span>
              </div>
            )}

            {session.lastRemoteKey && Date.now() - session.lastRemoteKey.ts < 3500 && (
              <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 border border-[var(--crt-border)] bg-[var(--crt-bg)] text-xs font-terminal">
                Tecla remota: <strong>{session.lastRemoteKey.label}</strong>
              </div>
            )}
          </div>

          {/* Mobile Touch / Quick Key Injection Bar */}
          <div className="flex items-center gap-2 p-2.5 border-t border-[var(--crt-border-dim)] bg-[var(--crt-surface)]">
            <input
              type="text"
              value={mobileKeyInput}
              onChange={(e) => setMobileKeyInput(e.target.value)}
              placeholder={t.keyInjectPlaceholder}
              className="flex-1 min-w-0 bg-[var(--crt-bg)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[var(--crt-border)]"
            />
            <button
              type="button"
              disabled={session.status !== 'connected' || !mobileKeyInput}
              onClick={() => {
                void onSendInput(session.sessionId, {
                  kind: 'keydown',
                  key: mobileKeyInput,
                });
                setMobileKeyInput('');
              }}
              className="px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {t.injectKey}
            </button>
          </div>
        </div>

        {/* Right Docked Chat / Files / Crypto Panel */}
        {showSidePanel && (
          <div className="lg:col-span-4 min-h-[380px] max-h-[680px]">
            <ChatFilePanel
              session={session}
              clipboardPermission={clipboardPermission}
              onSendMessage={onSendMessage}
              onSendFile={onSendFile}
              onSendClipboard={onSendClipboard}
              onToggleClipboardAuto={onToggleClipboardAuto}
              onReadAndSyncClipboard={onReadAndSyncClipboard}
              t={t}
            />
          </div>
        )}
      </div>

      {/* Floating Keyboard Shortcuts Quick Reference Panel */}
      {showShortcuts && (
        <ShortcutsFloatingPanel
          t={t}
          isConnected={session.status === 'connected'}
          canInjectInput={session.permissions.input}
          captureKeyboard={captureKeyboard}
          isFullscreen={isFullscreen}
          showSidePanel={showSidePanel}
          isSharingScreen={session.isSharingLocalScreen}
          isSharingAudio={session.isSharingLocalAudio}
          localAudioMuted={session.localAudioMuted}
          clipboardAutoSync={session.clipboardAutoSync}
          remoteCombos={macros}
          onToggleCapture={() => setCaptureKeyboard((v) => !v)}
          onToggleFullscreen={() => void toggleFullscreen()}
          onToggleSidePanel={() => setShowSidePanel((v) => !v)}
          onToggleScreenShare={() => {
            if (session.isSharingLocalScreen) {
              onStopScreenShare(session.sessionId);
            } else {
              void onStartScreenShare(session.sessionId);
            }
          }}
          onToggleAudioMute={() => onToggleLocalAudioMute(session.sessionId)}
          onToggleClipboardAuto={() => onToggleClipboardAuto(session.sessionId)}
          onInjectCombo={(combo) =>
            void onSendInput(session.sessionId, { kind: 'shortcut', combo })
          }
          onClose={() => setShowShortcuts(false)}
        />
      )}
    </div>
  );
};
