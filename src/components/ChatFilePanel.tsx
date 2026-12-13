import React, { useRef, useState } from 'react';
import { Check, Clipboard, ClipboardCheck, Copy, Download, FileUp, Lock, Send, ShieldCheck } from 'lucide-react';
import { TRANSLATIONS, TranslationDict } from '../lib/i18n';
import { RemoteSession } from '../types/remote';
import { SegmentedBar } from './SegmentedBar';

interface ChatFilePanelProps {
  session: RemoteSession;
  clipboardPermission: 'unknown' | 'granted' | 'denied';
  onSendMessage: (sessionId: string, text: string) => Promise<void>;
  onSendFile: (sessionId: string, file: File) => Promise<void>;
  onSendClipboard: (sessionId: string, text: string) => Promise<boolean>;
  onToggleClipboardAuto: (sessionId: string) => void;
  onReadAndSyncClipboard: (sessionId?: string) => Promise<boolean>;
  t?: TranslationDict;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ChatFilePanel: React.FC<ChatFilePanelProps> = ({
  session,
  clipboardPermission,
  onSendMessage,
  onSendFile,
  onSendClipboard,
  onToggleClipboardAuto,
  onReadAndSyncClipboard,
  t = TRANSLATIONS.es,
}) => {
  const [activeTab, setActiveTab] = useState<'chat' | 'files' | 'clipboard' | 'crypto'>('chat');
  const [draft, setDraft] = useState('');
  const [clipDraft, setClipDraft] = useState('');
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft;
    setDraft('');
    await onSendMessage(session.sessionId, text);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    for (let i = 0; i < fileList.length; i++) {
      await onSendFile(session.sessionId, fileList[i]);
    }
  };

  return (
    <div className="flex flex-col h-full border border-[var(--crt-border)] bg-[var(--crt-surface)]">
      {/* Segmented panel tabs */}
      <div className="grid grid-cols-4 border-b border-[var(--crt-border)] bg-[var(--crt-bg)]">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`py-2.5 px-1.5 text-[11px] font-terminal uppercase tracking-wider border-r border-[var(--crt-border-dim)] whitespace-nowrap cursor-pointer transition-colors ${
            activeTab === 'chat'
              ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
              : 'text-[var(--crt-ink)] hover:bg-[var(--crt-surface)]'
          }`}
        >
          {t.chatTab} ({session.messages.filter((m) => m.direction !== 'system').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('files')}
          className={`py-2.5 px-1.5 text-[11px] font-terminal uppercase tracking-wider border-r border-[var(--crt-border-dim)] whitespace-nowrap cursor-pointer transition-colors ${
            activeTab === 'files'
              ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
              : 'text-[var(--crt-ink)] hover:bg-[var(--crt-surface)]'
          }`}
        >
          {t.filesTab} ({session.transfers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('clipboard')}
          className={`py-2.5 px-1.5 text-[11px] font-terminal uppercase tracking-wider border-r border-[var(--crt-border-dim)] whitespace-nowrap cursor-pointer transition-colors ${
            activeTab === 'clipboard'
              ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
              : 'text-[var(--crt-ink)] hover:bg-[var(--crt-surface)]'
          }`}
        >
          {t.clipboardTab} ({session.clipboardHistory.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('crypto')}
          className={`py-2.5 px-1.5 text-[11px] font-terminal uppercase tracking-wider whitespace-nowrap cursor-pointer transition-colors ${
            activeTab === 'crypto'
              ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
              : 'text-[var(--crt-ink)] hover:bg-[var(--crt-surface)]'
          }`}
        >
          {t.cryptoTab}
        </button>
      </div>

      {/* Chat Tab */}
      {activeTab === 'chat' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {session.messages.length === 0 ? (
              <div className="text-xs text-[var(--crt-ink-dim)] py-6 text-center border border-dashed border-[var(--crt-border-dim)] p-4">
                Canal de chat cifrado de extremo a extremo listo. Escribe un mensaje para enviarlo con AES-256-GCM.
              </div>
            ) : (
              session.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-2.5 border text-xs ${
                    msg.direction === 'system'
                      ? 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-ink-dim)]'
                      : msg.direction === 'out'
                      ? 'border-[var(--crt-border)] bg-[var(--crt-surface-alt)] ml-4'
                      : 'border-[var(--crt-border)] bg-[var(--crt-bg)] mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1 text-[11px] text-[var(--crt-ink-dim)]">
                    <span className="font-bold text-[var(--crt-ink)] truncate">
                      {msg.direction === 'out' ? 'TÚ' : msg.senderName}
                    </span>
                    <span className="tabular-nums shrink-0">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-2.5 border-t border-[var(--crt-border)] bg-[var(--crt-bg)] flex items-center gap-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={session.status !== 'connected'}
              placeholder={
                session.status === 'connected'
                  ? t.sendChatPlaceholder
                  : `${t.connecting}...`
              }
              className="flex-1 min-w-0 bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-3 py-2 text-xs text-[var(--crt-ink)] placeholder:text-[var(--crt-ink-dim)] focus:outline-none focus:border-[var(--crt-border)]"
            />
            <button
              type="submit"
              disabled={session.status !== 'connected' || !draft.trim()}
              aria-label={t.send}
              className="px-3 py-2 bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] border border-[var(--crt-border)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t.send}</span>
            </button>
          </form>
        </div>
      )}

      {/* Files Tab */}
      {activeTab === 'files' && (
        <div className="flex-1 flex flex-col min-h-0 p-3 gap-3 overflow-y-auto">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFilesSelected(e.dataTransfer.files);
            }}
            className={`border border-dashed p-4 text-center transition-colors ${
              isDragging
                ? 'border-[var(--crt-ink)] bg-[var(--crt-surface-alt)]'
                : 'border-[var(--crt-border)] bg-[var(--crt-bg)]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
            <FileUp className="w-6 h-6 mx-auto mb-2 text-[var(--crt-ink)]" />
            <p className="text-xs mb-2">
              {t.dragFilesHere}
            </p>
            <button
              type="button"
              disabled={session.status !== 'connected'}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              {t.selectFileBtn}
            </button>
          </div>

          {session.transfers.length === 0 ? (
            <div className="text-xs text-[var(--crt-ink-dim)] text-center py-6 border border-[var(--crt-border-dim)] bg-[var(--crt-bg)]">
              Sin transferencias en esta sesión. Los archivos se dividen en bloques y se cifran con AES-256-GCM.
            </div>
          ) : (
            <div className="space-y-2.5">
              {session.transfers.map((tx) => (
                <div
                  key={tx.id}
                  className="border border-[var(--crt-border)] bg-[var(--crt-bg)] p-2.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold truncate">{tx.fileName}</div>
                      <div className="text-[11px] text-[var(--crt-ink-dim)] tabular-nums">
                        {tx.direction === 'send' ? 'ENVÍO' : 'RECEPCIÓN'} · {formatBytes(tx.fileSize)} ·{' '}
                        {tx.status === 'completed'
                          ? 'COMPLETADO'
                          : `${formatBytes(tx.speedBps)}/s`}
                      </div>
                    </div>
                    {tx.status === 'completed' && tx.downloadUrl && (
                      <a
                        href={tx.downloadUrl}
                        download={tx.fileName}
                        className="px-2.5 py-1 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-[11px] font-bold flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3 h-3" />
                        <span>{t.save}</span>
                      </a>
                    )}
                  </div>
                  <SegmentedBar percent={tx.progress} segments={20} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Clipboard Sync Tab */}
      {activeTab === 'clipboard' && (
        <div className="flex-1 flex flex-col min-h-0 p-3 gap-3 overflow-y-auto text-xs">
          <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold flex items-center gap-1.5">
                {session.clipboardAutoSync ? (
                  <ClipboardCheck className="w-4 h-4 shrink-0" />
                ) : (
                  <Clipboard className="w-4 h-4 shrink-0" />
                )}
                <span>{t.autoClipboard}</span>
              </div>
              <button
                type="button"
                onClick={() => onToggleClipboardAuto(session.sessionId)}
                className={`px-2.5 py-1 border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                  session.clipboardAutoSync
                    ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                    : 'border-[var(--crt-border-dim)] bg-[var(--crt-surface)] text-[var(--crt-ink)]'
                }`}
              >
                {session.clipboardAutoSync ? t.autoOn : t.autoOff}
              </button>
            </div>

            <p className="text-[11px] text-[var(--crt-ink-dim)] leading-relaxed">
              {t.clipboardDesc}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={session.status !== 'connected'}
                onClick={() => void onReadAndSyncClipboard(session.sessionId)}
                className="px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-[11px] font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {clipboardPermission === 'granted'
                  ? t.readAndSendClipboard
                  : t.authorizeAndSync}
              </button>
              <span className="text-[11px] text-[var(--crt-ink-dim)]">
                {t.permissions}: {clipboardPermission === 'granted' ? 'OK' : clipboardPermission === 'denied' ? 'MANUAL' : '...'}
              </span>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!clipDraft.trim()) return;
              const ok = await onSendClipboard(session.sessionId, clipDraft);
              if (ok) setClipDraft('');
            }}
            className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-2.5 space-y-2"
          >
            <textarea
              rows={2}
              value={clipDraft}
              onChange={(e) => setClipDraft(e.target.value)}
              disabled={session.status !== 'connected'}
              placeholder={t.clipboardPlaceholder}
              className="w-full bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] p-2 text-xs focus:outline-none focus:border-[var(--crt-border)] resize-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={session.status !== 'connected' || !clipDraft.trim()}
                className="px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-[11px] font-bold disabled:opacity-40 cursor-pointer"
              >
                {t.sendClipboard}
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <div className="text-[11px] font-bold text-[var(--crt-ink-dim)]">
              {t.encryptedHistory} ({session.clipboardHistory.length})
            </div>
            {session.clipboardHistory.length === 0 ? (
              <div className="border border-dashed border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-4 text-center text-[11px] text-[var(--crt-ink-dim)]">
                Copia cualquier texto (Ctrl+C / Cmd+C) mientras estés conectado para sincronizarlo automáticamente.
              </div>
            ) : (
              session.clipboardHistory.map((item) => (
                <div
                  key={item.id}
                  className="border border-[var(--crt-border)] bg-[var(--crt-bg)] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--crt-ink-dim)]">
                    <span className="font-bold text-[var(--crt-ink)]">
                      {item.direction === 'sent' ? 'ENVIADO' : 'RECIBIDO'} · {item.senderName}
                    </span>
                    <span className="tabular-nums">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-terminal text-[11px] bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] p-2 max-h-24 overflow-y-auto">
                    {item.text}
                  </pre>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--crt-ink-dim)]">
                    <span>
                      {item.text.length} caracteres ·{' '}
                      {item.appliedToLocal ? 'Aplicado en portapapeles' : 'Listo para copiar'}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(item.text).catch(() => {});
                        setCopiedClipId(item.id);
                        window.setTimeout(() => setCopiedClipId(null), 1500);
                      }}
                      className="px-2 py-0.5 border border-[var(--crt-border)] text-[var(--crt-ink)] hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] flex items-center gap-1 cursor-pointer"
                    >
                      {copiedClipId === item.id ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedClipId === item.id ? t.copied : t.copy}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Crypto Tab */}
      {activeTab === 'crypto' && (
        <div className="flex-1 p-3 space-y-3 overflow-y-auto text-xs">
          <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)] p-3 space-y-2">
            <div className="flex items-center gap-2 font-bold text-[var(--crt-ink)]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{t.verifyE2eTitle}</span>
            </div>
            <p className="text-[var(--crt-ink-dim)] leading-relaxed">
              {t.verifyE2eDesc}
            </p>
          </div>

          <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)] p-3 space-y-2 font-terminal">
            <div className="flex justify-between gap-2 border-b border-[var(--crt-border-dim)] pb-1.5">
              <span className="text-[var(--crt-ink-dim)]">&gt; ECDH</span>
              <span>[ECDH P-256]</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-[var(--crt-border-dim)] pb-1.5">
              <span className="text-[var(--crt-ink-dim)]">&gt; AES</span>
              <span>[AES-256-GCM]</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-[var(--crt-border-dim)] pb-1.5">
              <span className="text-[var(--crt-ink-dim)]">&gt; MODE</span>
              <span>
                {session.transportMode === 'webrtc-p2p' ? '[WEBRTC P2P]' : '[RELAY E2E]'}
              </span>
            </div>
            <div className="pt-1">
              <div className="text-[var(--crt-ink-dim)] mb-1">&gt; {t.sessionFingerprint}</div>
              <div className="p-2 border border-[var(--crt-border)] bg-[var(--crt-surface)] font-bold tracking-widest text-center tabular-nums flex items-center justify-center gap-2">
                <Lock className="w-3.5 h-3.5" />
                <span>{session.fingerprint || 'NEGOCIANDO...'}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
