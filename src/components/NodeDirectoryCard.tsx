import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  Laptop,
  Pencil,
  Plus,
  Power,
  Smartphone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { formatPeerId } from '../hooks/useRemoteEngine';
import { normalizePeerId, SavedPeerEntry } from '../lib/favorites';
import { TranslationDict } from '../lib/i18n';
import {
  isValidMacAddress,
  isValidWolBroadcastIp,
  normalizeMacAddress,
  WolTargetEntry,
} from '../lib/wol';
import { PeerDirectoryEntry } from '../types/remote';

interface NodeDirectoryCardProps {
  peers: PeerDirectoryEntry[];
  savedPeers: SavedPeerEntry[];
  wolTargets: WolTargetEntry[];
  localPeerId: string;
  wsConnected: boolean;
  wakingKey: string | null;
  pendingAutoConnectPeerId: string | null;
  isFavorite: (peerId: string) => boolean;
  onConnect: (peerId: string) => void;
  onToggleFavorite: (peerId: string, fallbackName?: string, fallbackOs?: string) => void;
  onSaveManual: (peerId: string, alias: string) => boolean;
  onRenameSaved: (peerId: string, nextAlias: string) => void;
  onUpdateSavedWol: (
    peerId: string,
    macAddress: string,
    broadcastAddress?: string,
    port?: number
  ) => void;
  onRemoveSaved: (peerId: string) => void;
  onPrefillId: (peerId: string) => void;
  onWakeTarget: (params: {
    key: string;
    label?: string;
    macAddress: string;
    broadcastAddress?: string;
    port?: number;
    linkedPeerId?: string;
    autoConnect?: boolean;
  }) => Promise<boolean>;
  onSaveWolTarget: (input: {
    label?: string;
    macAddress: string;
    broadcastAddress?: string;
    port?: number;
    linkedPeerId?: string;
  }) => boolean;
  onRemoveWolTarget: (id: string) => void;
  onCancelAutoConnect: () => void;
  t: TranslationDict;
}

type DirectoryTab = 'online' | 'favorites' | 'wol';

export const NodeDirectoryCard: React.FC<NodeDirectoryCardProps> = ({
  peers,
  savedPeers,
  wolTargets,
  localPeerId,
  wsConnected,
  wakingKey,
  pendingAutoConnectPeerId,
  isFavorite,
  onConnect,
  onToggleFavorite,
  onSaveManual,
  onRenameSaved,
  onUpdateSavedWol,
  onRemoveSaved,
  onPrefillId,
  onWakeTarget,
  onSaveWolTarget,
  onRemoveWolTarget,
  onCancelAutoConnect,
  t,
}) => {
  const [tab, setTab] = useState<DirectoryTab>('online');
  const [newIdInput, setNewIdInput] = useState('');
  const [newAliasInput, setNewAliasInput] = useState('');
  const [editingPeerId, setEditingPeerId] = useState<string | null>(null);
  const [editingAlias, setEditingAlias] = useState('');

  // Inline MAC binding editor inside Favorites tab
  const [macEditorPeerId, setMacEditorPeerId] = useState<string | null>(null);
  const [macEditorValue, setMacEditorValue] = useState('');
  const [macEditorBroadcast, setMacEditorBroadcast] = useState('255.255.255.255');
  const [macEditorPort, setMacEditorPort] = useState<number>(9);

  // Wake-on-LAN tab form state
  const [wolAlias, setWolAlias] = useState('');
  const [wolMac, setWolMac] = useState('');
  const [wolBroadcast, setWolBroadcast] = useState('255.255.255.255');
  const [wolPort, setWolPort] = useState<number>(9);
  const [wolLinkedPeerId, setWolLinkedPeerId] = useState('');
  const [wolAutoConnect, setWolAutoConnect] = useState(true);
  const [wolFormError, setWolFormError] = useState<string | null>(null);

  const cleanNewId = normalizePeerId(newIdInput);
  const canSaveManual = cleanNewId.length >= 6 && cleanNewId !== localPeerId;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveManual) return;
    const saved = onSaveManual(cleanNewId, newAliasInput);
    if (saved) {
      setNewIdInput('');
      setNewAliasInput('');
    }
  };

  const startEditing = (entry: SavedPeerEntry) => {
    setEditingPeerId(entry.peerId);
    setEditingAlias(entry.alias);
  };

  const commitEditing = (peerId: string) => {
    if (editingAlias.trim().length > 0) {
      onRenameSaved(peerId, editingAlias);
    }
    setEditingPeerId(null);
    setEditingAlias('');
  };

  const openMacEditor = (entry: SavedPeerEntry) => {
    if (macEditorPeerId === entry.peerId) {
      setMacEditorPeerId(null);
      return;
    }
    setMacEditorPeerId(entry.peerId);
    setMacEditorValue(entry.macAddress || '');
    setMacEditorBroadcast(entry.wolBroadcast || '255.255.255.255');
    setMacEditorPort(entry.wolPort === 7 ? 7 : 9);
  };

  const commitMacEditor = (peerId: string) => {
    const trimmed = macEditorValue.trim();
    if (trimmed.length > 0 && !isValidMacAddress(trimmed)) {
      return;
    }
    const cleanMac = trimmed.length > 0 ? normalizeMacAddress(trimmed) : '';
    const cleanBroadcast = isValidWolBroadcastIp(macEditorBroadcast)
      ? macEditorBroadcast.trim() || '255.255.255.255'
      : '255.255.255.255';
    onUpdateSavedWol(peerId, cleanMac, cleanBroadcast, macEditorPort);
    setMacEditorPeerId(null);
  };

  const handleWolWakeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidMacAddress(wolMac)) {
      setWolFormError(t.wolInvalidMac);
      return;
    }
    if (!isValidWolBroadcastIp(wolBroadcast)) {
      setWolFormError(t.wolPacketError);
      return;
    }
    setWolFormError(null);
    const cleanPeer = normalizePeerId(wolLinkedPeerId);
    const ok = await onWakeTarget({
      key: 'wol-form',
      label: wolAlias.trim() || undefined,
      macAddress: wolMac,
      broadcastAddress: wolBroadcast,
      port: wolPort,
      linkedPeerId: cleanPeer.length >= 6 ? cleanPeer : undefined,
      autoConnect: wolAutoConnect && cleanPeer.length >= 6,
    });
    if (ok) {
      onSaveWolTarget({
        label: wolAlias,
        macAddress: wolMac,
        broadcastAddress: wolBroadcast,
        port: wolPort,
        linkedPeerId: cleanPeer.length >= 6 ? cleanPeer : undefined,
      });
    }
  };

  const handleWolSaveOnly = () => {
    if (!isValidMacAddress(wolMac)) {
      setWolFormError(t.wolInvalidMac);
      return;
    }
    setWolFormError(null);
    const cleanPeer = normalizePeerId(wolLinkedPeerId);
    const saved = onSaveWolTarget({
      label: wolAlias,
      macAddress: wolMac,
      broadcastAddress: wolBroadcast,
      port: wolPort,
      linkedPeerId: cleanPeer.length >= 6 ? cleanPeer : undefined,
    });
    if (saved) {
      setWolAlias('');
      setWolMac('');
      setWolLinkedPeerId('');
    }
  };

  return (
    <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-5 space-y-3 flex-1 flex flex-col">
      {/* Header with Online / Favorites / WoL Tabs + Open 2nd Tab */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--crt-border-dim)] pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t.onlineNodes}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'online'}
            onClick={() => setTab('online')}
            className={`px-2.5 py-1 border text-xs font-bold tracking-wider cursor-pointer transition-colors ${
              tab === 'online'
                ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-secondary)] hover:border-[var(--crt-border)]'
            }`}
          >
            {t.onlineNodes}{' '}
            <span className={tab === 'online' ? '' : 'text-[var(--crt-highlight)]'}>
              ({peers.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'favorites'}
            onClick={() => setTab('favorites')}
            className={`px-2.5 py-1 border text-xs font-bold tracking-wider cursor-pointer flex items-center gap-1.5 transition-colors ${
              tab === 'favorites'
                ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-secondary)] hover:border-[var(--crt-border)]'
            }`}
          >
            <Star className="w-3 h-3" />
            <span>
              {t.savedNodesTab}{' '}
              <span className={tab === 'favorites' ? '' : 'text-[var(--crt-highlight)]'}>
                ({savedPeers.length})
              </span>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'wol'}
            onClick={() => setTab('wol')}
            className={`px-2.5 py-1 border text-xs font-bold tracking-wider cursor-pointer flex items-center gap-1.5 transition-colors ${
              tab === 'wol'
                ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                : 'border-[var(--crt-border-dim)] bg-[var(--crt-bg)] text-[var(--crt-secondary)] hover:border-[var(--crt-border)]'
            }`}
          >
            <Power className="w-3 h-3" />
            <span>
              {t.wolTab}{' '}
              <span className={tab === 'wol' ? '' : 'text-[var(--crt-highlight)]'}>
                ({wolTargets.length})
              </span>
            </span>
          </button>
        </div>

        <a
          href={typeof window !== 'undefined' ? window.location.href : '/'}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] underline text-[var(--crt-secondary)] flex items-center gap-1 hover:opacity-80"
        >
          <span>{t.openSecondTab}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Pending Auto-Connect Banner after Magic Packet */}
      {pendingAutoConnectPeerId && (
        <div className="border border-[var(--crt-secondary)] bg-[var(--crt-bg)] px-3 py-2 text-xs font-terminal flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-[var(--crt-secondary)] font-bold truncate">
            <Power className="w-3.5 h-3.5 shrink-0 animate-pulse" />
            <span className="truncate">
              {t.wolWaitingBoot} {formatPeerId(pendingAutoConnectPeerId)}...
            </span>
          </span>
          <button
            type="button"
            onClick={onCancelAutoConnect}
            className="px-2 py-0.5 border border-[var(--crt-border-dim)] text-[11px] hover:border-[var(--crt-border)] cursor-pointer shrink-0"
          >
            {t.wolCancelWait}
          </button>
        </div>
      )}

      {tab === 'online' ? (
        peers.length === 0 ? (
          <div className="border border-dashed border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-4 text-xs text-[var(--crt-ink-dim)] space-y-2.5 flex-1 flex flex-col justify-center">
            <p>{t.noOnlineNodes}</p>
            <p>{t.noOnlineNodesDesc}</p>
            <div className="pt-1 flex flex-wrap gap-2">
              {savedPeers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTab('favorites')}
                  className="px-2.5 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-surface)] text-[var(--crt-secondary)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Star className="w-3 h-3 fill-current" />
                  <span>
                    {t.savedNodesTab} ({savedPeers.length})
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('wol')}
                className="px-2.5 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-surface)] text-[var(--crt-highlight)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Power className="w-3 h-3" />
                <span>{t.wolTab}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2 max-h-[260px] overflow-y-auto">
            {peers.map((peer) => {
              const fav = isFavorite(peer.peerId);
              const savedEntry = savedPeers.find((s) => s.peerId === peer.peerId);
              const displayName =
                savedEntry && savedEntry.alias && savedEntry.alias !== peer.name
                  ? `${savedEntry.alias} (${peer.name})`
                  : peer.name;

              return (
                <div
                  key={peer.peerId}
                  className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-2.5 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5 truncate">
                      {peer.os === 'Android' || peer.os === 'iOS' ? (
                        <Smartphone className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Laptop className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{displayName}</span>
                    </div>
                    <div className="text-[11px] text-[var(--crt-ink-dim)] tabular-nums">
                      {formatPeerId(peer.peerId)} · {peer.os}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(peer.peerId, peer.name, peer.os)}
                      aria-label={fav ? t.unpinFavorite : t.pinFavorite}
                      title={fav ? t.unpinFavorite : t.pinFavorite}
                      className={`p-1.5 border cursor-pointer transition-colors ${
                        fav
                          ? 'border-[var(--crt-secondary)] text-[var(--crt-secondary)] bg-[var(--crt-surface)]'
                          : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-secondary)] hover:border-[var(--crt-border)]'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${fav ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      disabled={!wsConnected}
                      onClick={() => onConnect(peer.peerId)}
                      className="px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer disabled:opacity-40"
                    >
                      {t.connectAction}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'favorites' ? (
        <div className="space-y-3 flex-1 flex flex-col">
          {/* Manual Quick-Save Form */}
          <form
            onSubmit={handleManualSubmit}
            className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-2.5 space-y-2"
          >
            <div className="text-[10px] font-bold tracking-wider text-[var(--crt-secondary)]">
              {t.addFavoriteTitle}
            </div>
            <div className="flex flex-col sm:flex-row gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={newIdInput}
                onChange={(e) => setNewIdInput(e.target.value)}
                placeholder={t.remoteIdPlaceholder}
                aria-label={t.remoteIdPlaceholder}
                className="sm:w-32 bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs font-terminal tabular-nums focus:outline-none focus:border-[var(--crt-border)]"
              />
              <input
                type="text"
                value={newAliasInput}
                onChange={(e) => setNewAliasInput(e.target.value)}
                placeholder={t.favoriteAliasPlaceholder}
                aria-label={t.favoriteAliasPlaceholder}
                className="flex-1 min-w-0 bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs font-terminal focus:outline-none focus:border-[var(--crt-border)]"
              />
              <button
                type="submit"
                disabled={!canSaveManual}
                className="px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.saveNodeBtn}</span>
              </button>
            </div>
          </form>

          {/* Saved Peers List */}
          {savedPeers.length === 0 ? (
            <div className="border border-dashed border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-4 text-xs text-[var(--crt-ink-dim)] space-y-1.5 flex-1 flex flex-col justify-center">
              <p className="font-bold text-[var(--crt-ink)]">{t.noSavedNodes}</p>
              <p>{t.noSavedNodesDesc}</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[240px] overflow-y-auto">
              {savedPeers.map((entry) => {
                const livePeer = peers.find((p) => p.peerId === entry.peerId);
                const isEditing = editingPeerId === entry.peerId;
                const isEditingMac = macEditorPeerId === entry.peerId;
                const osLabel = livePeer?.os || entry.os;
                const hasValidMac = Boolean(entry.macAddress && isValidMacAddress(entry.macAddress));

                return (
                  <div
                    key={entry.peerId}
                    className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingAlias}
                              onChange={(e) => setEditingAlias(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitEditing(entry.peerId);
                                } else if (e.key === 'Escape') {
                                  setEditingPeerId(null);
                                }
                              }}
                              autoFocus
                              className="flex-1 min-w-0 bg-[var(--crt-surface)] border border-[var(--crt-border)] px-2 py-0.5 text-xs focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => commitEditing(entry.peerId)}
                              aria-label={t.save}
                              className="p-1 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPeerId(null)}
                              aria-label={t.settingsCancel}
                              className="p-1 border border-[var(--crt-border-dim)] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-xs font-bold flex items-center gap-1.5 truncate">
                            {osLabel === 'Android' || osLabel === 'iOS' ? (
                              <Smartphone className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Laptop className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="truncate">{entry.alias}</span>
                            <span
                              className={`text-[10px] font-terminal px-1 border ${
                                livePeer
                                  ? 'border-[var(--crt-border)] text-[var(--crt-ink)]'
                                  : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)]'
                              }`}
                            >
                              {livePeer ? t.statusOnlineTag : t.statusOfflineTag}
                            </span>
                          </div>
                        )}

                        <div className="text-[11px] text-[var(--crt-ink-dim)] tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span>
                            {formatPeerId(entry.peerId)} · {osLabel}
                          </span>
                          {hasValidMac && (
                            <span className="text-[var(--crt-secondary)]">
                              WoL: {entry.macAddress}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(entry.peerId, entry.alias, osLabel)}
                          aria-label={entry.favorite ? t.unpinFavorite : t.pinFavorite}
                          title={entry.favorite ? t.unpinFavorite : t.pinFavorite}
                          className={`p-1.5 border cursor-pointer transition-colors ${
                            entry.favorite
                              ? 'border-[var(--crt-secondary)] text-[var(--crt-secondary)] bg-[var(--crt-surface)]'
                              : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-secondary)]'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${entry.favorite ? 'fill-current' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={() => openMacEditor(entry)}
                          aria-label={t.wolConfigureMac}
                          title={t.wolConfigureMac}
                          className={`p-1.5 border cursor-pointer transition-colors ${
                            isEditingMac || hasValidMac
                              ? 'border-[var(--crt-border)] text-[var(--crt-secondary)] bg-[var(--crt-surface)]'
                              : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)]'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditing(entry)}
                          aria-label={t.renameAlias}
                          title={t.renameAlias}
                          className="p-1.5 border border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-ink)] hover:border-[var(--crt-border)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemoveSaved(entry.peerId)}
                          aria-label={t.removeSaved}
                          title={t.removeSaved}
                          className="p-1.5 border border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-danger)] hover:border-[var(--crt-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        {livePeer ? (
                          <button
                            type="button"
                            disabled={!wsConnected}
                            onClick={() => onConnect(entry.peerId)}
                            className="px-2.5 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer disabled:opacity-40"
                          >
                            {t.connectAction}
                          </button>
                        ) : (
                          <>
                            {hasValidMac && entry.macAddress && (
                              <button
                                type="button"
                                disabled={wakingKey === `fav-${entry.peerId}`}
                                onClick={() =>
                                  void onWakeTarget({
                                    key: `fav-${entry.peerId}`,
                                    label: entry.alias,
                                    macAddress: entry.macAddress!,
                                    broadcastAddress: entry.wolBroadcast,
                                    port: entry.wolPort,
                                    linkedPeerId: entry.peerId,
                                    autoConnect: true,
                                  })
                                }
                                className="px-2.5 py-1.5 border border-[var(--crt-secondary)] bg-[var(--crt-surface)] text-[var(--crt-secondary)] hover:bg-[var(--crt-secondary)] hover:text-black text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                              >
                                <Power className="w-3 h-3" />
                                <span>{t.wolWakeBtn}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onPrefillId(entry.peerId)}
                              className="px-2.5 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-surface)] text-[var(--crt-ink)] text-xs font-bold cursor-pointer hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)]"
                            >
                              {t.fillId}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {isEditingMac && (
                      <div className="border-t border-[var(--crt-border-dim)] pt-2 flex flex-wrap items-center gap-1.5 text-xs">
                        <input
                          type="text"
                          value={macEditorValue}
                          onChange={(e) => setMacEditorValue(normalizeMacAddress(e.target.value))}
                          placeholder={t.wolMacPlaceholder}
                          aria-label={t.wolMacPlaceholder}
                          className="w-40 bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2 py-1 font-terminal tabular-nums focus:outline-none focus:border-[var(--crt-border)]"
                        />
                        <input
                          type="text"
                          value={macEditorBroadcast}
                          onChange={(e) => setMacEditorBroadcast(e.target.value)}
                          placeholder={t.wolBroadcastPlaceholder}
                          aria-label={t.wolBroadcastPlaceholder}
                          className="w-32 bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2 py-1 font-terminal tabular-nums focus:outline-none focus:border-[var(--crt-border)]"
                        />
                        <select
                          aria-label="UDP Port"
                          value={macEditorPort}
                          onChange={(e) => setMacEditorPort(Number(e.target.value))}
                          className="bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2 py-1 font-terminal focus:outline-none"
                        >
                          <option value={9}>UDP :9</option>
                          <option value={7}>UDP :7</option>
                        </select>
                        <button
                          type="button"
                          disabled={
                            macEditorValue.trim().length > 0 && !isValidMacAddress(macEditorValue)
                          }
                          onClick={() => commitMacEditor(entry.peerId)}
                          className="px-2.5 py-1 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold cursor-pointer disabled:opacity-40"
                        >
                          {t.wolSaveMac}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Wake-on-LAN Tab */
        <div className="space-y-3 flex-1 flex flex-col">
          <form
            onSubmit={handleWolWakeSubmit}
            className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 space-y-2.5"
          >
            <div className="text-[10px] font-bold tracking-wider text-[var(--crt-secondary)] flex items-center gap-1.5">
              <Power className="w-3 h-3" />
              <span>{t.wolFormTitle}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input
                type="text"
                value={wolAlias}
                onChange={(e) => setWolAlias(e.target.value)}
                placeholder={t.wolAliasPlaceholder}
                aria-label={t.wolAliasPlaceholder}
                className="bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs font-terminal focus:outline-none focus:border-[var(--crt-border)]"
              />
              <input
                type="text"
                value={wolMac}
                onChange={(e) => {
                  setWolMac(normalizeMacAddress(e.target.value));
                  setWolFormError(null);
                }}
                placeholder={t.wolMacPlaceholder}
                aria-label={t.wolMacPlaceholder}
                className="bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs font-terminal tabular-nums focus:outline-none focus:border-[var(--crt-border)]"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={wolBroadcast}
                  onChange={(e) => setWolBroadcast(e.target.value)}
                  placeholder={t.wolBroadcastPlaceholder}
                  aria-label={t.wolBroadcastPlaceholder}
                  className="flex-1 min-w-0 bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs font-terminal tabular-nums focus:outline-none focus:border-[var(--crt-border)]"
                />
                <select
                  aria-label="UDP Port"
                  value={wolPort}
                  onChange={(e) => setWolPort(Number(e.target.value))}
                  className="bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2 py-1.5 text-xs font-terminal focus:outline-none"
                >
                  <option value={9}>:9</option>
                  <option value={7}>:7</option>
                </select>
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={wolLinkedPeerId}
                onChange={(e) => setWolLinkedPeerId(e.target.value)}
                placeholder={t.wolLinkedPeerPlaceholder}
                aria-label={t.wolLinkedPeerPlaceholder}
                className="bg-[var(--crt-surface)] border border-[var(--crt-border-dim)] px-2.5 py-1.5 text-xs font-terminal tabular-nums focus:outline-none focus:border-[var(--crt-border)]"
              />
            </div>

            {wolFormError && (
              <div className="text-[11px] text-[var(--crt-danger)] font-bold">
                {wolFormError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <label className="flex items-center gap-2 text-[11px] text-[var(--crt-ink-dim)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={wolAutoConnect}
                  onChange={(e) => setWolAutoConnect(e.target.checked)}
                  className="accent-[var(--crt-accent)]"
                />
                <span>{t.wolAutoConnectLabel}</span>
              </label>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!isValidMacAddress(wolMac)}
                  onClick={handleWolSaveOnly}
                  className="px-2.5 py-1.5 border border-[var(--crt-border-dim)] bg-[var(--crt-surface)] hover:border-[var(--crt-border)] text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  {t.wolSaveTarget}
                </button>
                <button
                  type="submit"
                  disabled={!isValidMacAddress(wolMac) || wakingKey === 'wol-form'}
                  className="px-3 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{t.wolSendMagicPacket}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Saved WoL Targets List */}
          {wolTargets.length === 0 ? (
            <div className="border border-dashed border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-4 text-xs text-[var(--crt-ink-dim)] space-y-1.5 flex-1 flex flex-col justify-center">
              <p className="font-bold text-[var(--crt-ink)]">{t.wolNoTargets}</p>
              <p>{t.wolNoTargetsDesc}</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[210px] overflow-y-auto">
              {wolTargets.map((target) => {
                const livePeer = target.linkedPeerId
                  ? peers.find((p) => p.peerId === target.linkedPeerId)
                  : undefined;
                const isWaking = wakingKey === target.id;

                return (
                  <div
                    key={target.id}
                    className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold flex items-center gap-1.5 truncate">
                        <Laptop className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{target.label}</span>
                        {target.linkedPeerId && (
                          <span
                            className={`text-[10px] font-terminal px-1 border ${
                              livePeer
                                ? 'border-[var(--crt-border)] text-[var(--crt-ink)]'
                                : 'border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)]'
                            }`}
                          >
                            {livePeer ? t.statusOnlineTag : t.statusOfflineTag}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--crt-ink-dim)] tabular-nums mt-0.5 truncate">
                        {target.macAddress} · {target.broadcastAddress}:{target.port}
                        {target.linkedPeerId ? ` · ID ${formatPeerId(target.linkedPeerId)}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRemoveWolTarget(target.id)}
                        aria-label={t.removeSaved}
                        title={t.removeSaved}
                        className="p-1.5 border border-[var(--crt-border-dim)] text-[var(--crt-ink-dim)] hover:text-[var(--crt-danger)] hover:border-[var(--crt-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      {livePeer && target.linkedPeerId ? (
                        <button
                          type="button"
                          disabled={!wsConnected}
                          onClick={() => onConnect(target.linkedPeerId!)}
                          className="px-2.5 py-1.5 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold cursor-pointer disabled:opacity-40"
                        >
                          {t.connectAction}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isWaking}
                          onClick={() =>
                            void onWakeTarget({
                              key: target.id,
                              label: target.label,
                              macAddress: target.macAddress,
                              broadcastAddress: target.broadcastAddress,
                              port: target.port,
                              linkedPeerId: target.linkedPeerId,
                              autoConnect: wolAutoConnect && Boolean(target.linkedPeerId),
                            })
                          }
                          className="px-2.5 py-1.5 border border-[var(--crt-secondary)] bg-[var(--crt-surface)] text-[var(--crt-secondary)] hover:bg-[var(--crt-secondary)] hover:text-black text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{t.wolWakeBtn}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
