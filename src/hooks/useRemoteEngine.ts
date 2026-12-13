import { useCallback, useEffect, useRef, useState } from 'react';
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  decryptPacket,
  deriveSessionAesKey,
  E2EKeyBundle,
  encryptPacket,
  generateIdentityKeyPair,
} from '../lib/crypto';
import { playTerminalBeep } from '../lib/audio';
import { triggerPushNotification } from '../lib/notifications';
import { buildWebSocketUrl } from '../lib/runtime';
import {
  ChatMessage,
  ClipboardSyncItem,
  FileTransferItem,
  InAppNotification,
  IncomingConnectionRequest,
  NetworkTelemetryPoint,
  PeerDirectoryEntry,
  RemoteInputEvent,
  RemoteSession,
  SessionPermissions,
  SupportedOS,
} from '../types/remote';

function detectClientOS(): SupportedOS {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Win/i.test(ua)) return 'Windows';
  if (/Mac/i.test(ua)) return 'macOS';
  if (/Linux|X11/i.test(ua)) return 'Linux';
  return 'Web';
}

function getOrCreatePeerId(): string {
  const key = 'phosphordesk_peer_id';
  const existing = window.localStorage.getItem(key);
  if (existing && /^\d{9}$/.test(existing)) return existing;
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const id = String(100000000 + (arr[0] % 899999999));
  window.localStorage.setItem(key, id);
  return id;
}

function getOrCreateDeviceName(os: SupportedOS, peerId: string): string {
  const key = 'phosphordesk_device_name';
  const existing = window.localStorage.getItem(key);
  if (existing && existing.trim().length > 0) return existing;
  const fallback = `${os}-${peerId.slice(-4)}`;
  window.localStorage.setItem(key, fallback);
  return fallback;
}

export function formatPeerId(id: string): string {
  const clean = id.replace(/\D/g, '').slice(0, 9);
  return clean.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

interface SessionRuntime {
  aesKey: CryptoKey | null;
  pc: RTCPeerConnection | null;
  dc: RTCDataChannel | null;
  localStream: MediaStream | null;
  localAudioStream: MediaStream | null;
  localScreenSenders: RTCRtpSender[];
  localAudioSenders: RTCRtpSender[];
  remoteVideoStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  makingOffer: boolean;
  ignoreOffer: boolean;
  incomingFiles: Map<
    string,
    {
      fileName: string;
      fileSize: number;
      mimeType: string;
      totalChunks: number;
      receivedChunks: ArrayBuffer[];
      receivedBytes: number;
      startedAt: number;
    }
  >;
}

type DecryptedWirePacket =
  | { kind: 'chat'; id: string; text: string; senderName: string; timestamp: number }
  | {
      kind: 'file:meta';
      transferId: string;
      fileName: string;
      fileSize: number;
      mimeType: string;
      totalChunks: number;
    }
  | {
      kind: 'file:chunk';
      transferId: string;
      index: number;
      dataB64: string;
    }
  | { kind: 'file:complete'; transferId: string }
  | { kind: 'input'; event: RemoteInputEvent }
  | { kind: 'clipboard'; id: string; text: string; senderName: string; timestamp: number };

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export interface RemoteEngineConfig {
  defaultQuality?: RemoteSession['quality'];
  defaultClipboardAutoSync?: boolean;
  soundAlertsEnabled?: boolean;
}

export function useRemoteEngine(engineConfig?: RemoteEngineConfig) {
  const [localOS] = useState<SupportedOS>(() => detectClientOS());
  const [peerId, setPeerId] = useState<string>(() => getOrCreatePeerId());
  const [deviceName, setDeviceNameState] = useState<string>(() =>
    getOrCreateDeviceName(detectClientOS(), getOrCreatePeerId())
  );

  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [serverRttMs, setServerRttMs] = useState<number | null>(null);
  const [telemetryHistory, setTelemetryHistory] = useState<NetworkTelemetryPoint[]>([]);
  const [peers, setPeers] = useState<PeerDirectoryEntry[]>([]);
  const [sessions, setSessions] = useState<RemoteSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [incomingRequests, setIncomingRequests] = useState<IncomingConnectionRequest[]>([]);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [cryptoReady, setCryptoReady] = useState(false);
  const [clipboardPermission, setClipboardPermission] = useState<'unknown' | 'granted' | 'denied'>('unknown');

  const keyBundleRef = useRef<E2EKeyBundle | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const runtimesRef = useRef<Map<string, SessionRuntime>>(new Map());
  const sessionsRef = useRef<RemoteSession[]>([]);
  const deviceNameRef = useRef(deviceName);
  const engineConfigRef = useRef<RemoteEngineConfig>(engineConfig || {});
  const reconnectTimerRef = useRef<number | null>(null);
  const lastRttRef = useRef<number | null>(null);
  const windowBytesRef = useRef<number>(0);
  const windowPacketsRef = useRef<number>(0);
  const lastSampleTsRef = useRef<number>(Date.now());
  const lastSentClipboardRef = useRef<string>('');
  const lastReceivedClipboardRef = useRef<string>('');

  useEffect(() => {
    engineConfigRef.current = engineConfig || {};
  }, [engineConfig]);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    deviceNameRef.current = deviceName;
  }, [deviceName]);

  const pushToast = useCallback(
    (title: string, body: string, kind: InAppNotification['kind'] = 'info', desktopPush = false) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setNotifications((prev) => [{ id, title, body, kind, timestamp: Date.now() }, ...prev].slice(0, 6));
      if (desktopPush) {
        void triggerPushNotification(title, body, id);
      }
      window.setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }, 6500);
    },
    []
  );

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const encoded = JSON.stringify(payload);
      windowBytesRef.current += encoded.length;
      ws.send(encoded);
      return true;
    }
    return false;
  }, []);

  const ensureRuntime = useCallback((sessionId: string): SessionRuntime => {
    let rt = runtimesRef.current.get(sessionId);
    if (!rt) {
      rt = {
        aesKey: null,
        pc: null,
        dc: null,
        localStream: null,
        localAudioStream: null,
        localScreenSenders: [],
        localAudioSenders: [],
        remoteVideoStream: null,
        remoteAudioStream: null,
        makingOffer: false,
        ignoreOffer: false,
        incomingFiles: new Map(),
      };
      runtimesRef.current.set(sessionId, rt);
    }
    return rt;
  }, []);

  const sendEncryptedWire = useCallback(
    async (sessionId: string, targetPeerId: string, packet: DecryptedWirePacket) => {
      const rt = runtimesRef.current.get(sessionId);
      if (!rt?.aesKey) return false;
      const encrypted = await encryptPacket(rt.aesKey, packet);
      windowPacketsRef.current += 1;

      if (rt.dc && rt.dc.readyState === 'open') {
        const wireStr = JSON.stringify(encrypted);
        windowBytesRef.current += wireStr.length;
        rt.dc.send(wireStr);
        return true;
      }

      return sendWs({
        type: 'relay:packet',
        sessionId,
        targetPeerId,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
      });
    },
    [sendWs]
  );

  const handleDecryptedPacket = useCallback(
    (sessionId: string, packet: DecryptedWirePacket) => {
      const rt = ensureRuntime(sessionId);

      if (packet.kind === 'chat') {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.sessionId !== sessionId) return s;
            if (s.messages.some((m) => m.id === packet.id)) return s;
            const newMsg: ChatMessage = {
              id: packet.id,
              senderId: s.remotePeerId,
              senderName: packet.senderName,
              text: packet.text,
              timestamp: packet.timestamp,
              encrypted: true,
              direction: 'in',
            };
            const isActive = activeSessionId === sessionId;
            return {
              ...s,
              messages: [...s.messages, newMsg],
              unreadChatCount: isActive ? s.unreadChatCount : s.unreadChatCount + 1,
            };
          })
        );
        pushToast(
          `Mensaje de ${packet.senderName}`,
          packet.text.slice(0, 90),
          'info',
          document.hidden
        );
        return;
      }

      if (packet.kind === 'file:meta') {
        rt.incomingFiles.set(packet.transferId, {
          fileName: packet.fileName,
          fileSize: packet.fileSize,
          mimeType: packet.mimeType,
          totalChunks: packet.totalChunks,
          receivedChunks: new Array(packet.totalChunks),
          receivedBytes: 0,
          startedAt: Date.now(),
        });
        const newTransfer: FileTransferItem = {
          id: packet.transferId,
          fileName: packet.fileName,
          fileSize: packet.fileSize,
          mimeType: packet.mimeType,
          direction: 'receive',
          progress: 0,
          status: 'transferring',
          encrypted: true,
          speedBps: 0,
          createdAt: Date.now(),
        };
        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? { ...s, transfers: [newTransfer, ...s.transfers] }
              : s
          )
        );
        return;
      }

      if (packet.kind === 'file:chunk') {
        const fileState = rt.incomingFiles.get(packet.transferId);
        if (!fileState) return;
        const buf = base64ToArrayBuffer(packet.dataB64);
        fileState.receivedChunks[packet.index] = buf;
        fileState.receivedBytes += buf.byteLength;
        const elapsedSec = Math.max(0.1, (Date.now() - fileState.startedAt) / 1000);
        const speedBps = Math.round(fileState.receivedBytes / elapsedSec);
        const progress = Math.min(
          99,
          Math.round((fileState.receivedBytes / Math.max(1, fileState.fileSize)) * 100)
        );
        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? {
                  ...s,
                  transfers: s.transfers.map((t) =>
                    t.id === packet.transferId ? { ...t, progress, speedBps } : t
                  ),
                }
              : s
          )
        );
        return;
      }

      if (packet.kind === 'file:complete') {
        const fileState = rt.incomingFiles.get(packet.transferId);
        if (!fileState) return;
        const blob = new Blob(fileState.receivedChunks, {
          type: fileState.mimeType || 'application/octet-stream',
        });
        const url = URL.createObjectURL(blob);
        rt.incomingFiles.delete(packet.transferId);

        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? {
                  ...s,
                  transfers: s.transfers.map((t) =>
                    t.id === packet.transferId
                      ? { ...t, progress: 100, status: 'completed', downloadUrl: url }
                      : t
                  ),
                }
              : s
          )
        );
        pushToast(
          'Archivo recibido (E2E)',
          `${fileState.fileName} listo para guardar`,
          'success',
          true
        );
        return;
      }

      if (packet.kind === 'input') {
        const ev = packet.event;
        setSessions((prev) =>
          prev.map((s) => {
            if (s.sessionId !== sessionId) return s;
            return {
              ...s,
              lastRemoteCursor:
                typeof ev.x === 'number' && typeof ev.y === 'number'
                  ? { x: ev.x, y: ev.y, ts: Date.now() }
                  : s.lastRemoteCursor,
              lastRemoteKey:
                ev.kind === 'keydown' || ev.kind === 'shortcut'
                  ? { label: ev.combo || ev.key || ev.kind, ts: Date.now() }
                  : s.lastRemoteKey,
            };
          })
        );

        // Bridge to native Electron desktop injector if running inside desktop app
        const nativeApi = (window as unknown as { phosphorNative?: Record<string, (e: RemoteInputEvent) => void> })
          .phosphorNative;
        if (nativeApi && typeof nativeApi.injectInput === 'function') {
          nativeApi.injectInput(ev);
        }
        return;
      }

      if (packet.kind === 'clipboard') {
        const currentSession = sessionsRef.current.find((s) => s.sessionId === sessionId);
        if (!currentSession) return;

        lastReceivedClipboardRef.current = packet.text;
        lastSentClipboardRef.current = packet.text;

        const applyRemoteClipboard = async () => {
          let applied = false;
          if (currentSession.clipboardAutoSync) {
            try {
              const nativeApi = (
                window as unknown as {
                  phosphorNative?: { writeClipboard?: (txt: string) => void };
                }
              ).phosphorNative;
              if (nativeApi && typeof nativeApi.writeClipboard === 'function') {
                nativeApi.writeClipboard(packet.text);
                applied = true;
              } else if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(packet.text);
                applied = true;
              }
            } catch {
              applied = false;
            }
          }

          const entry: ClipboardSyncItem = {
            id: packet.id,
            text: packet.text,
            direction: 'received',
            senderName: packet.senderName,
            timestamp: packet.timestamp,
            encrypted: true,
            appliedToLocal: applied,
          };

          setSessions((prev) =>
            prev.map((s) => {
              if (s.sessionId !== sessionId) return s;
              if (s.clipboardHistory.some((c) => c.id === packet.id)) return s;
              return {
                ...s,
                clipboardHistory: [entry, ...s.clipboardHistory].slice(0, 25),
              };
            })
          );

          pushToast(
            applied ? 'Portapapeles sincronizado (E2E)' : 'Texto remoto recibido (E2E)',
            `${packet.senderName}: "${packet.text.slice(0, 60)}${packet.text.length > 60 ? '...' : ''}"`,
            'info',
            false
          );
        };

        void applyRemoteClipboard();
      }
    },
    [activeSessionId, ensureRuntime, pushToast]
  );

  const wireDataChannel = useCallback(
    (sessionId: string, dc: RTCDataChannel) => {
      const rt = ensureRuntime(sessionId);
      rt.dc = dc;

      dc.onopen = () => {
        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId ? { ...s, transportMode: 'webrtc-p2p' } : s
          )
        );
      };

      dc.onclose = () => {
        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId ? { ...s, transportMode: 'e2e-relay' } : s
          )
        );
      };

      dc.onmessage = async (event) => {
        if (!rt.aesKey) return;
        try {
          const parsed = JSON.parse(String(event.data)) as { iv: string; ciphertext: string };
          const decrypted = await decryptPacket<DecryptedWirePacket>(
            rt.aesKey,
            parsed.iv,
            parsed.ciphertext
          );
          handleDecryptedPacket(sessionId, decrypted);
        } catch {
          // Ignore malformed frame
        }
      };
    },
    [ensureRuntime, handleDecryptedPacket]
  );

  const setupPeerConnection = useCallback(
    (sessionId: string, targetPeerId: string, initiator: boolean) => {
      const rt = ensureRuntime(sessionId);
      if (rt.pc) return rt.pc;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      rt.pc = pc;

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWs({
            type: 'webrtc:signal',
            sessionId,
            targetPeerId,
            signal: { type: 'ice-candidate', candidate: e.candidate },
          });
        }
      };

      pc.ontrack = (e) => {
        const track = e.track;
        if (track.kind === 'video') {
          const vStream = rt.remoteVideoStream || new MediaStream();
          if (!vStream.getVideoTracks().some((t) => t.id === track.id)) {
            vStream.addTrack(track);
          }
          rt.remoteVideoStream = vStream;
          setSessions((prev) =>
            prev.map((s) =>
              s.sessionId === sessionId
                ? { ...s, remoteStream: new MediaStream(vStream.getVideoTracks()) }
                : s
            )
          );
          const removeVideoTrack = () => {
            vStream.removeTrack(track);
            const remaining = vStream.getVideoTracks();
            setSessions((prev) =>
              prev.map((s) =>
                s.sessionId === sessionId
                  ? {
                      ...s,
                      remoteStream: remaining.length > 0 ? new MediaStream(remaining) : null,
                    }
                  : s
              )
            );
          };
          track.onended = removeVideoTrack;
          e.streams[0]?.addEventListener('removetrack', (ev) => {
            if (ev.track.id === track.id) removeVideoTrack();
          });
        } else if (track.kind === 'audio') {
          const aStream = rt.remoteAudioStream || new MediaStream();
          if (!aStream.getAudioTracks().some((t) => t.id === track.id)) {
            aStream.addTrack(track);
          }
          rt.remoteAudioStream = aStream;
          setSessions((prev) =>
            prev.map((s) =>
              s.sessionId === sessionId
                ? { ...s, remoteAudioStream: new MediaStream(aStream.getAudioTracks()) }
                : s
            )
          );
          const removeAudioTrack = () => {
            aStream.removeTrack(track);
            const remaining = aStream.getAudioTracks();
            setSessions((prev) =>
              prev.map((s) =>
                s.sessionId === sessionId
                  ? {
                      ...s,
                      remoteAudioStream:
                        remaining.length > 0 ? new MediaStream(remaining) : null,
                    }
                  : s
              )
            );
          };
          track.onended = removeAudioTrack;
          e.streams[0]?.addEventListener('removetrack', (ev) => {
            if (ev.track.id === track.id) removeAudioTrack();
          });
        }
      };

      pc.ondatachannel = (e) => {
        wireDataChannel(sessionId, e.channel);
      };

      if (initiator) {
        const dc = pc.createDataChannel('phosphor-e2e', { ordered: true });
        wireDataChannel(sessionId, dc);
      }

      return pc;
    },
    [ensureRuntime, sendWs, wireDataChannel]
  );

  const renegotiatePeerConnection = useCallback(
    async (sessionId: string, targetPeerId: string) => {
      const rt = runtimesRef.current.get(sessionId);
      const pc = rt?.pc;
      if (!rt || !pc) return;
      try {
        rt.makingOffer = true;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs({
          type: 'webrtc:signal',
          sessionId,
          targetPeerId,
          signal: { type: 'offer', sdp: pc.localDescription || offer },
        });
      } catch {
        // Ignore renegotiation race; polite peer or next offer recovers
      } finally {
        rt.makingOffer = false;
      }
    },
    [sendWs]
  );

  // Initialize ECDH keypair + WebSocket signaling connection
  useEffect(() => {
    let active = true;

    async function init() {
      const bundle = await generateIdentityKeyPair();
      if (!active) return;
      keyBundleRef.current = bundle;
      setCryptoReady(true);

      const connectWs = () => {
        if (!active) return;
        const wsUrl = buildWebSocketUrl();
        setWsStatus('connecting');
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          setWsStatus('connected');
          ws.send(
            JSON.stringify({
              type: 'register',
              peerId,
              name: deviceNameRef.current,
              os: localOS,
              platform: `${localOS} (${navigator.maxTouchPoints > 0 ? 'Táctil' : 'Escritorio'})`,
              publicKeyJwk: bundle.publicKeyJwk,
            })
          );
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        };

        ws.onmessage = async (event) => {
          const rawStr = String(event.data);
          windowBytesRef.current += rawStr.length;
          let msg: Record<string, any>;
          try {
            msg = JSON.parse(rawStr);
          } catch {
            return;
          }

          switch (msg.type) {
            case 'pong': {
              if (typeof msg.ts === 'number') {
                const now = Date.now();
                const rttMs = Math.max(1, now - msg.ts);
                const prevRtt = lastRttRef.current;
                const jitterMs = prevRtt === null ? 0 : Math.abs(rttMs - prevRtt);
                lastRttRef.current = rttMs;
                setServerRttMs(rttMs);

                const elapsedSec = Math.max(0.25, (now - lastSampleTsRef.current) / 1000);
                const kbps = Number(((windowBytesRef.current * 8) / 1000 / elapsedSec).toFixed(1));
                const pktCount = windowPacketsRef.current;
                windowBytesRef.current = 0;
                windowPacketsRef.current = 0;
                lastSampleTsRef.current = now;

                const timeLabel = new Date(now).toLocaleTimeString([], {
                  hour12: false,
                  minute: '2-digit',
                  second: '2-digit',
                });

                setTelemetryHistory((prev) => [
                  ...prev.slice(-29),
                  {
                    ts: now,
                    timeLabel,
                    rttMs,
                    jitterMs,
                    throughputKbps: kbps,
                    encryptedPackets: pktCount,
                  },
                ]);
              }
              break;
            }
            case 'registered':
            case 'peers:directory': {
              setPeers(Array.isArray(msg.peers) ? msg.peers : []);
              break;
            }
            case 'connect:request': {
              const req: IncomingConnectionRequest = {
                sessionId: msg.sessionId,
                fromPeerId: msg.fromPeerId,
                fromName: msg.fromName || `Nodo ${msg.fromPeerId}`,
                fromOs: msg.fromOs || 'Web',
                fromPublicKeyJwk: msg.fromPublicKeyJwk,
                permissions: msg.permissions || {
                  screen: true,
                  input: true,
                  files: true,
                  chat: true,
                },
                receivedAt: Date.now(),
              };
              setIncomingRequests((prev) => [
                req,
                ...prev.filter((r) => r.sessionId !== req.sessionId),
              ]);
              pushToast(
                'Solicitud de conexión entrante',
                `${req.fromName} (${formatPeerId(req.fromPeerId)}) solicita acceso remoto`,
                'warning',
                true
              );
              if (engineConfigRef.current.soundAlertsEnabled !== false) {
                playTerminalBeep('alert');
              }
              break;
            }
            case 'connect:error': {
              setSessions((prev) =>
                prev.map((s) =>
                  s.sessionId === msg.sessionId
                    ? { ...s, status: 'error', errorMessage: msg.reason }
                    : s
                )
              );
              pushToast('Error de conexión', msg.reason, 'danger', false);
              break;
            }
            case 'connect:response': {
              const { sessionId, accepted, fromPublicKeyJwk, fromName, fromOs, fromPeerId, reason } = msg;
              if (!accepted) {
                setSessions((prev) =>
                  prev.map((s) =>
                    s.sessionId === sessionId
                      ? { ...s, status: 'error', errorMessage: reason || 'Conexión rechazada por el equipo remoto.' }
                      : s
                  )
                );
                pushToast('Acceso rechazado', `${fromName || fromPeerId} rechazó la sesión`, 'danger', true);
                return;
              }

              const rt = ensureRuntime(sessionId);
              if (keyBundleRef.current && fromPublicKeyJwk) {
                const { aesKey, fingerprint } = await deriveSessionAesKey(
                  keyBundleRef.current.keyPair.privateKey,
                  fromPublicKeyJwk
                );
                rt.aesKey = aesKey;

                const pc = setupPeerConnection(sessionId, fromPeerId, true);
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                sendWs({
                  type: 'webrtc:signal',
                  sessionId,
                  targetPeerId: fromPeerId,
                  signal: { type: 'offer', sdp: offer },
                });

                setSessions((prev) =>
                  prev.map((s) =>
                    s.sessionId === sessionId
                      ? {
                          ...s,
                          status: 'connected',
                          remoteName: fromName || s.remoteName,
                          remoteOs: fromOs || s.remoteOs,
                          fingerprint,
                          messages: [
                            ...s.messages,
                            {
                              id: `sys-${Date.now()}`,
                              senderId: 'system',
                              senderName: 'SISTEMA E2E',
                              text: `Túnel cifrado AES-256-GCM activo. Huella verificada: ${fingerprint}`,
                              timestamp: Date.now(),
                              encrypted: true,
                              direction: 'system',
                            },
                          ],
                        }
                      : s
                  )
                );
                pushToast(
                  'Sesión remota establecida',
                  `Conectado con ${fromName || formatPeerId(fromPeerId)} · E2E ${fingerprint}`,
                  'success',
                  true
                );
              }
              break;
            }
            case 'webrtc:signal': {
              const { sessionId, fromPeerId, signal } = msg;
              const rt = ensureRuntime(sessionId);
              const pc = rt.pc || setupPeerConnection(sessionId, fromPeerId, false);
              const currentSession = sessionsRef.current.find((s) => s.sessionId === sessionId);
              const polite = currentSession?.role === 'host';
              try {
                if (signal.type === 'offer') {
                  const offerCollision = rt.makingOffer || pc.signalingState !== 'stable';
                  rt.ignoreOffer = !polite && offerCollision;
                  if (rt.ignoreOffer) break;

                  await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
                  const answer = await pc.createAnswer();
                  await pc.setLocalDescription(answer);
                  sendWs({
                    type: 'webrtc:signal',
                    sessionId,
                    targetPeerId: fromPeerId,
                    signal: { type: 'answer', sdp: pc.localDescription || answer },
                  });
                } else if (signal.type === 'answer') {
                  await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
                } else if (signal.type === 'ice-candidate' && signal.candidate) {
                  try {
                    await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
                  } catch {
                    if (!rt.ignoreOffer) {
                      // Ignore invalid late ICE candidate
                    }
                  }
                }
              } catch {
                // Keep E2E WebSocket relay active even if WebRTC renegotiation races
              }
              break;
            }
            case 'relay:packet': {
              const rt = runtimesRef.current.get(msg.sessionId);
              if (!rt?.aesKey) return;
              try {
                const decrypted = await decryptPacket<DecryptedWirePacket>(
                  rt.aesKey,
                  msg.iv,
                  msg.ciphertext
                );
                handleDecryptedPacket(msg.sessionId, decrypted);
              } catch {
                // Invalid key or corrupted packet
              }
              break;
            }
            case 'session:close': {
              const { sessionId } = msg;
              const rt = runtimesRef.current.get(sessionId);
              if (rt) {
                rt.localStream?.getTracks().forEach((t) => t.stop());
                rt.localAudioStream?.getTracks().forEach((t) => t.stop());
                rt.dc?.close();
                rt.pc?.close();
                runtimesRef.current.delete(sessionId);
              }
              setSessions((prev) =>
                prev.map((s) =>
                  s.sessionId === sessionId
                    ? {
                        ...s,
                        status: 'closed',
                        isSharingLocalScreen: false,
                        isSharingLocalAudio: false,
                        localAudioMuted: false,
                        localAudioSource: null,
                        localAudioStream: null,
                        remoteStream: null,
                        remoteAudioStream: null,
                      }
                    : s
                )
              );
              pushToast('Sesión finalizada', 'El equipo remoto cerró la conexión.', 'info', false);
              break;
            }
          }
        };

        ws.onclose = () => {
          setWsStatus('disconnected');
          if (active) {
            reconnectTimerRef.current = window.setTimeout(connectWs, 2500);
          }
        };
      };

      connectWs();
    }

    init();

    const heartbeat = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        const pingPayload = JSON.stringify({ type: 'ping', ts: Date.now() });
        windowBytesRef.current += pingPayload.length;
        wsRef.current.send(pingPayload);
      }
    }, 2500);

    const onServerUrlChanged = () => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
    window.addEventListener('commanderdesk:server-url-changed', onServerUrlChanged);

    return () => {
      active = false;
      window.removeEventListener('commanderdesk:server-url-changed', onServerUrlChanged);
      window.clearInterval(heartbeat);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      for (const rt of runtimesRef.current.values()) {
        rt.localStream?.getTracks().forEach((t) => t.stop());
        rt.localAudioStream?.getTracks().forEach((t) => t.stop());
        rt.dc?.close();
        rt.pc?.close();
      }
      runtimesRef.current.clear();
    };
  }, [ensureRuntime, handleDecryptedPacket, localOS, peerId, pushToast, sendWs, setupPeerConnection]);

  const updateDeviceName = useCallback(
    (nextName: string) => {
      const cleaned = nextName.trim().slice(0, 32) || `${localOS}-${peerId.slice(-4)}`;
      setDeviceNameState(cleaned);
      window.localStorage.setItem('phosphordesk_device_name', cleaned);
      if (keyBundleRef.current) {
        sendWs({
          type: 'register',
          peerId,
          name: cleaned,
          os: localOS,
          platform: `${localOS} (${navigator.maxTouchPoints > 0 ? 'Táctil' : 'Escritorio'})`,
          publicKeyJwk: keyBundleRef.current.publicKeyJwk,
        });
      }
    },
    [localOS, peerId, sendWs]
  );

  const regeneratePeerId = useCallback(() => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const nextId = String(100000000 + (arr[0] % 899999999));
    window.localStorage.setItem('phosphordesk_peer_id', nextId);
    setPeerId(nextId);
    return nextId;
  }, []);

  const connectToPeer = useCallback(
    (
      rawTargetId: string,
      permissions: SessionPermissions = {
        screen: true,
        input: true,
        files: true,
        chat: true,
        audio: true,
      }
    ) => {
      const targetId = rawTargetId.replace(/\D/g, '');
      if (targetId.length < 6) {
        pushToast('ID inválido', 'Introduce un ID de equipo válido (9 dígitos).', 'danger');
        return;
      }
      if (targetId === peerId) {
        pushToast(
          'Mismo nodo local',
          'Abre otra pestaña o dispositivo para probar la conexión remota entre dos nodos.',
          'warning'
        );
        return;
      }
      if (!keyBundleRef.current) return;

      const matchedPeer = peers.find((p) => p.peerId === targetId);
      const sessionId = `ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newSession: RemoteSession = {
        sessionId,
        remotePeerId: targetId,
        remoteName: matchedPeer?.name || `Equipo ${formatPeerId(targetId)}`,
        remoteOs: matchedPeer?.os || 'Remoto',
        role: 'controller',
        status: 'requesting',
        fingerprint: null,
        transportMode: 'e2e-relay',
        permissions,
        messages: [],
        transfers: [],
        clipboardAutoSync: engineConfigRef.current.defaultClipboardAutoSync ?? true,
        clipboardHistory: [],
        remoteStream: null,
        remoteAudioStream: null,
        localAudioStream: null,
        isSharingLocalScreen: false,
        isSharingLocalAudio: false,
        localAudioMuted: false,
        localAudioSource: null,
        lastRemoteCursor: null,
        lastRemoteKey: null,
        unreadChatCount: 0,
        quality: engineConfigRef.current.defaultQuality ?? 'auto',
        createdAt: Date.now(),
      };

      setSessions((prev) => [...prev, newSession]);
      setActiveSessionId(sessionId);

      sendWs({
        type: 'connect:request',
        sessionId,
        targetPeerId: targetId,
        fromPeerId: peerId,
        fromName: deviceName,
        fromOs: localOS,
        fromPublicKeyJwk: keyBundleRef.current.publicKeyJwk,
        permissions,
      });
    },
    [deviceName, localOS, peerId, peers, pushToast, sendWs]
  );

  const respondToRequest = useCallback(
    async (sessionId: string, accept: boolean) => {
      const req = incomingRequests.find((r) => r.sessionId === sessionId);
      setIncomingRequests((prev) => prev.filter((r) => r.sessionId !== sessionId));
      if (!req || !keyBundleRef.current) return;

      if (!accept) {
        sendWs({
          type: 'connect:response',
          sessionId,
          targetPeerId: req.fromPeerId,
          fromPeerId: peerId,
          fromName: deviceName,
          fromOs: localOS,
          accepted: false,
          reason: 'El usuario rechazó la solicitud de acceso.',
        });
        return;
      }

      const rt = ensureRuntime(sessionId);
      const { aesKey, fingerprint } = await deriveSessionAesKey(
        keyBundleRef.current.keyPair.privateKey,
        req.fromPublicKeyJwk
      );
      rt.aesKey = aesKey;
      setupPeerConnection(sessionId, req.fromPeerId, false);

      const newSession: RemoteSession = {
        sessionId,
        remotePeerId: req.fromPeerId,
        remoteName: req.fromName,
        remoteOs: req.fromOs,
        role: 'host',
        status: 'connected',
        fingerprint,
        transportMode: 'e2e-relay',
        permissions: req.permissions,
        messages: [
          {
            id: `sys-${Date.now()}`,
            senderId: 'system',
            senderName: 'SISTEMA E2E',
            text: `Sesión entrante aceptada. Cifrado AES-256-GCM activo · Huella: ${fingerprint}`,
            timestamp: Date.now(),
            encrypted: true,
            direction: 'system',
          },
        ],
        transfers: [],
        clipboardAutoSync: engineConfigRef.current.defaultClipboardAutoSync ?? true,
        clipboardHistory: [],
        remoteStream: null,
        remoteAudioStream: null,
        localAudioStream: null,
        isSharingLocalScreen: false,
        isSharingLocalAudio: false,
        localAudioMuted: false,
        localAudioSource: null,
        lastRemoteCursor: null,
        lastRemoteKey: null,
        unreadChatCount: 0,
        quality: engineConfigRef.current.defaultQuality ?? 'auto',
        createdAt: Date.now(),
      };

      setSessions((prev) => [...prev, newSession]);
      setActiveSessionId(sessionId);

      sendWs({
        type: 'connect:response',
        sessionId,
        targetPeerId: req.fromPeerId,
        fromPeerId: peerId,
        fromName: deviceName,
        fromOs: localOS,
        fromPublicKeyJwk: keyBundleRef.current.publicKeyJwk,
        accepted: true,
      });

      pushToast(
        'Acceso concedido (E2E)',
        `Sesión activa con ${req.fromName}. Pulsa "Compartir Pantalla" si deseas transmitir tu escritorio.`,
        'success'
      );
    },
    [deviceName, ensureRuntime, incomingRequests, localOS, peerId, pushToast, sendWs, setupPeerConnection]
  );

  const closeSession = useCallback(
    (sessionId: string) => {
      const target = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (target && target.status !== 'closed') {
        sendWs({
          type: 'session:close',
          sessionId,
          targetPeerId: target.remotePeerId,
        });
      }
      const rt = runtimesRef.current.get(sessionId);
      if (rt) {
        rt.localStream?.getTracks().forEach((t) => t.stop());
        rt.localAudioStream?.getTracks().forEach((t) => t.stop());
        rt.dc?.close();
        rt.pc?.close();
        runtimesRef.current.delete(sessionId);
      }
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.sessionId !== sessionId);
        if (activeSessionId === sessionId) {
          setActiveSessionId(remaining.length > 0 ? remaining[remaining.length - 1].sessionId : null);
        }
        return remaining;
      });
    },
    [activeSessionId, sendWs]
  );

  const startScreenShare = useCallback(
    async (sessionId: string, includeSystemAudio = true) => {
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (!session) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        pushToast(
          'Captura no disponible en este navegador',
          'Usa Chrome/Edge/Firefox en escritorio o la app nativa Windows/macOS/Linux para capturar pantalla.',
          'warning'
        );
        return;
      }

      const q = session.quality;
      let width = 1920,
        height = 1080,
        frameRate = 30,
        maxBitrate = 2500000;
      if (q === 'low') {
        width = 854;
        height = 480;
        frameRate = 15;
        maxBitrate = 350000;
      } else if (q === 'medium') {
        width = 1280;
        height = 720;
        frameRate = 24;
        maxBitrate = 850000;
      } else if (q === 'high') {
        width = 1920;
        height = 1080;
        frameRate = 30;
        maxBitrate = 2500000;
      } else if (q === '60fps') {
        width = 1920;
        height = 1080;
        frameRate = 60;
        maxBitrate = 5000000;
      } else if (q === 'auto') {
        const rtt = serverRttMs || 40;
        if (rtt > 300) {
          width = 854;
          height = 480;
          frameRate = 15;
          maxBitrate = 300000;
        } else if (rtt > 180) {
          width = 1280;
          height = 720;
          frameRate = 24;
          maxBitrate = 800000;
        } else {
          width = 1920;
          height = 1080;
          frameRate = 30;
          maxBitrate = 2500000;
        }
      }

      const wantAudio = includeSystemAudio && session.permissions.audio !== false;
      const videoConstraint = {
        width: { ideal: width, max: width },
        height: { ideal: height, max: height },
        frameRate: { ideal: frameRate, max: frameRate },
      };

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraint,
            audio: wantAudio
              ? {
                  echoCancellation: false,
                  noiseSuppression: false,
                  autoGainControl: false,
                }
              : false,
          });
        } catch {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraint,
            audio: wantAudio,
          });
        }

        const rt = ensureRuntime(sessionId);
        const pc = setupPeerConnection(
          sessionId,
          session.remotePeerId,
          session.role === 'controller'
        );

        rt.localStream?.getTracks().forEach((t) => t.stop());
        rt.localScreenSenders.forEach((sender) => {
          try {
            pc.removeTrack(sender);
          } catch {
            // Ignore detached sender
          }
        });
        rt.localScreenSenders = [];
        rt.localStream = stream;

        const videoTracks = stream.getVideoTracks();
        for (const track of videoTracks) {
          const sender = pc.addTrack(track, stream);
          rt.localScreenSenders.push(sender);
          try {
            const params = sender.getParameters();
            if (params.encodings && params.encodings.length > 0) {
              params.encodings[0].maxBitrate = maxBitrate;
              await sender.setParameters(params);
            }
          } catch {
            // Ignore if parameter tuning not supported
          }

          track.onended = () => {
            setSessions((prev) =>
              prev.map((s) =>
                s.sessionId === sessionId ? { ...s, isSharingLocalScreen: false } : s
              )
            );
          };
        }

        const audioTracks = stream.getAudioTracks();
        let capturedSystemAudioStream: MediaStream | null = null;
        if (audioTracks.length > 0) {
          rt.localAudioStream?.getTracks().forEach((t) => t.stop());
          rt.localAudioSenders.forEach((sender) => {
            try {
              pc.removeTrack(sender);
            } catch {
              // Ignore detached sender
            }
          });
          rt.localAudioSenders = [];

          capturedSystemAudioStream = new MediaStream(audioTracks);
          rt.localAudioStream = capturedSystemAudioStream;
          for (const aTrack of audioTracks) {
            const aSender = pc.addTrack(aTrack, capturedSystemAudioStream);
            rt.localAudioSenders.push(aSender);
            aTrack.onended = () => {
              setSessions((prev) =>
                prev.map((s) =>
                  s.sessionId === sessionId
                    ? {
                        ...s,
                        isSharingLocalAudio: false,
                        localAudioMuted: false,
                        localAudioSource: null,
                        localAudioStream: null,
                      }
                    : s
                )
              );
            };
          }
        }

        await renegotiatePeerConnection(sessionId, session.remotePeerId);

        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? {
                  ...s,
                  isSharingLocalScreen: true,
                  ...(capturedSystemAudioStream
                    ? {
                        isSharingLocalAudio: true,
                        localAudioMuted: false,
                        localAudioSource: 'system' as const,
                        localAudioStream: capturedSystemAudioStream,
                      }
                    : {}),
                }
              : s
          )
        );
        pushToast(
          'Transmisión adaptativa activa',
          `Transmitiendo en calidad [${q.toUpperCase()}] a ${frameRate} FPS${
            capturedSystemAudioStream ? ' + Audio del sistema' : ''
          } (${Math.round(maxBitrate / 1000)} kbps).`,
          'success'
        );
      } catch {
        pushToast('Captura cancelada', 'No se seleccionó ninguna pantalla o ventana.', 'info');
      }
    },
    [ensureRuntime, pushToast, renegotiatePeerConnection, serverRttMs, setupPeerConnection]
  );

  const stopScreenShare = useCallback(
    (sessionId: string) => {
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      const rt = runtimesRef.current.get(sessionId);
      const screenAudioIds = new Set(
        rt?.localStream?.getAudioTracks().map((t) => t.id) || []
      );
      if (rt?.localStream) {
        rt.localStream.getTracks().forEach((t) => t.stop());
        rt.localStream = null;
      }
      if (rt?.pc) {
        rt.localScreenSenders.forEach((sender) => {
          try {
            rt.pc?.removeTrack(sender);
          } catch {
            // Ignore
          }
        });
        rt.localScreenSenders = [];

        if (screenAudioIds.size > 0) {
          rt.localAudioSenders = rt.localAudioSenders.filter((sender) => {
            if (sender.track && screenAudioIds.has(sender.track.id)) {
              try {
                rt.pc?.removeTrack(sender);
              } catch {
                // Ignore
              }
              return false;
            }
            return true;
          });
          if (rt.localAudioSenders.length === 0) {
            rt.localAudioStream = null;
          }
        }
        if (session) {
          void renegotiatePeerConnection(sessionId, session.remotePeerId);
        }
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.sessionId === sessionId
            ? {
                ...s,
                isSharingLocalScreen: false,
                ...(screenAudioIds.size > 0
                  ? {
                      isSharingLocalAudio: false,
                      localAudioMuted: false,
                      localAudioSource: null,
                      localAudioStream: null,
                    }
                  : {}),
              }
            : s
        )
      );
    },
    [renegotiatePeerConnection]
  );

  const startAudioShare = useCallback(
    async (sessionId: string, source: 'system' | 'mic') => {
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (!session || session.status !== 'connected') return;
      if (session.permissions.audio === false) {
        pushToast(
          'Audio deshabilitado por permisos',
          'Esta sesión se inició sin permiso de transmisión de audio.',
          'warning'
        );
        return;
      }
      if (!navigator.mediaDevices) {
        pushToast(
          'Captura de audio no disponible',
          'Tu navegador no expone APIs de captura multimedia en este contexto.',
          'warning'
        );
        return;
      }

      try {
        let audioTracks: MediaStreamTrack[] = [];
        if (source === 'system') {
          if (!navigator.mediaDevices.getDisplayMedia) {
            pushToast(
              'Captura de sistema no disponible',
              'Usa Chrome/Edge de escritorio o cambia a Micrófono/Línea.',
              'warning'
            );
            return;
          }
          let displayStream: MediaStream;
          try {
            displayStream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
              },
            });
          } catch {
            displayStream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: true,
            });
          }
          // Stop temporary video tracks; we only want system audio in standalone audio share
          displayStream.getVideoTracks().forEach((t) => t.stop());
          audioTracks = displayStream.getAudioTracks();
          if (audioTracks.length === 0) {
            pushToast(
              'Sin pista de audio del sistema',
              'Marca la casilla "Compartir audio del sistema/pestaña" o usa Micrófono/Línea.',
              'warning'
            );
            return;
          }
        } else {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          audioTracks = micStream.getAudioTracks();
        }

        if (audioTracks.length === 0) return;

        const audioStream = new MediaStream(audioTracks);
        const rt = ensureRuntime(sessionId);
        const pc = setupPeerConnection(
          sessionId,
          session.remotePeerId,
          session.role === 'controller'
        );

        // Stop previous standalone/embedded audio senders cleanly
        rt.localAudioStream?.getTracks().forEach((t) => t.stop());
        rt.localAudioSenders.forEach((sender) => {
          try {
            pc.removeTrack(sender);
          } catch {
            // Ignore
          }
        });
        rt.localAudioSenders = [];
        rt.localAudioStream = audioStream;

        for (const aTrack of audioTracks) {
          const sender = pc.addTrack(aTrack, audioStream);
          rt.localAudioSenders.push(sender);
          aTrack.onended = () => {
            setSessions((prev) =>
              prev.map((s) =>
                s.sessionId === sessionId
                  ? {
                      ...s,
                      isSharingLocalAudio: false,
                      localAudioMuted: false,
                      localAudioSource: null,
                      localAudioStream: null,
                    }
                  : s
              )
            );
          };
        }

        await renegotiatePeerConnection(sessionId, session.remotePeerId);

        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? {
                  ...s,
                  isSharingLocalAudio: true,
                  localAudioMuted: false,
                  localAudioSource: source,
                  localAudioStream: audioStream,
                }
              : s
          )
        );
        pushToast(
          'Audio WebRTC activo (TX)',
          source === 'system'
            ? 'Transmitiendo audio del sistema en tiempo real.'
            : 'Transmitiendo audio de micrófono/línea en tiempo real.',
          'success'
        );
      } catch {
        pushToast(
          'Captura de audio cancelada',
          'No se concedió acceso al audio del sistema o micrófono.',
          'info'
        );
      }
    },
    [ensureRuntime, pushToast, renegotiatePeerConnection, setupPeerConnection]
  );

  const stopAudioShare = useCallback(
    (sessionId: string) => {
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      const rt = runtimesRef.current.get(sessionId);
      if (rt) {
        rt.localAudioStream?.getTracks().forEach((t) => t.stop());
        rt.localAudioStream = null;
        if (rt.pc) {
          rt.localAudioSenders.forEach((sender) => {
            try {
              rt.pc?.removeTrack(sender);
            } catch {
              // Ignore
            }
          });
          rt.localAudioSenders = [];
          if (session) {
            void renegotiatePeerConnection(sessionId, session.remotePeerId);
          }
        }
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.sessionId === sessionId
            ? {
                ...s,
                isSharingLocalAudio: false,
                localAudioMuted: false,
                localAudioSource: null,
                localAudioStream: null,
              }
            : s
        )
      );
    },
    [renegotiatePeerConnection]
  );

  const toggleLocalAudioMute = useCallback((sessionId: string) => {
    const rt = runtimesRef.current.get(sessionId);
    let nextMuted = false;
    setSessions((prev) =>
      prev.map((s) => {
        if (s.sessionId !== sessionId || !s.isSharingLocalAudio) return s;
        nextMuted = !s.localAudioMuted;
        if (rt?.localAudioStream) {
          rt.localAudioStream.getAudioTracks().forEach((t) => {
            t.enabled = !nextMuted;
          });
        }
        return { ...s, localAudioMuted: nextMuted };
      })
    );
  }, []);

  const sendChatMessage = useCallback(
    async (sessionId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (!session || session.status !== 'connected') return;

      const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const timestamp = Date.now();
      const ok = await sendEncryptedWire(sessionId, session.remotePeerId, {
        kind: 'chat',
        id: msgId,
        text: clean,
        senderName: deviceName,
        timestamp,
      });

      if (ok) {
        const localMsg: ChatMessage = {
          id: msgId,
          senderId: peerId,
          senderName: deviceName,
          text: clean,
          timestamp,
          encrypted: true,
          direction: 'out',
        };
        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? { ...s, messages: [...s.messages, localMsg] }
              : s
          )
        );
      }
    },
    [deviceName, peerId, sendEncryptedWire]
  );

  const sendFile = useCallback(
    async (sessionId: string, file: File) => {
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (!session || session.status !== 'connected') {
        pushToast('Sesión no conectada', 'Conecta con un equipo antes de enviar archivos.', 'warning');
        return;
      }

      const CHUNK_SIZE = 32768;
      const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
      const transferId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const startedAt = Date.now();

      const item: FileTransferItem = {
        id: transferId,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        direction: 'send',
        progress: 0,
        status: 'transferring',
        encrypted: true,
        speedBps: 0,
        createdAt: startedAt,
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.sessionId === sessionId ? { ...s, transfers: [item, ...s.transfers] } : s
        )
      );

      await sendEncryptedWire(sessionId, session.remotePeerId, {
        kind: 'file:meta',
        transferId,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        totalChunks,
      });

      let sentBytes = 0;
      for (let i = 0; i < totalChunks; i++) {
        const slice = file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        const buf = await slice.arrayBuffer();
        const dataB64 = arrayBufferToBase64(buf);

        await sendEncryptedWire(sessionId, session.remotePeerId, {
          kind: 'file:chunk',
          transferId,
          index: i,
          dataB64,
        });

        sentBytes += buf.byteLength;
        const elapsedSec = Math.max(0.05, (Date.now() - startedAt) / 1000);
        const speedBps = Math.round(sentBytes / elapsedSec);
        const progress = Math.min(99, Math.round(((i + 1) / totalChunks) * 100));

        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? {
                  ...s,
                  transfers: s.transfers.map((t) =>
                    t.id === transferId ? { ...t, progress, speedBps } : t
                  ),
                }
              : s
          )
        );
      }

      await sendEncryptedWire(sessionId, session.remotePeerId, {
        kind: 'file:complete',
        transferId,
      });

      setSessions((prev) =>
        prev.map((s) =>
          s.sessionId === sessionId
            ? {
                ...s,
                transfers: s.transfers.map((t) =>
                  t.id === transferId ? { ...t, progress: 100, status: 'completed' } : t
                ),
              }
            : s
        )
      );

      pushToast('Archivo enviado (E2E)', `${file.name} transferido y cifrado.`, 'success', true);
    },
    [pushToast, sendEncryptedWire]
  );

  const sendRemoteInput = useCallback(
    async (sessionId: string, event: RemoteInputEvent) => {
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (!session || session.status !== 'connected' || !session.permissions.input) return;
      await sendEncryptedWire(sessionId, session.remotePeerId, {
        kind: 'input',
        event,
      });
    },
    [sendEncryptedWire]
  );

  const selectSession = useCallback((sessionId: string) => {
    setActiveSessionId(sessionId);
    setSessions((prev) =>
      prev.map((s) => (s.sessionId === sessionId ? { ...s, unreadChatCount: 0 } : s))
    );
  }, []);

  const updateSessionQuality = useCallback(
    async (sessionId: string, quality: RemoteSession['quality']) => {
      setSessions((prev) =>
        prev.map((s) => (s.sessionId === sessionId ? { ...s, quality } : s))
      );
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (session && session.isSharingLocalScreen) {
        pushToast(
          'Perfil de calidad actualizado',
          `Se aplicará la calidad [${quality.toUpperCase()}] al reiniciar o adaptar la transmisión.`,
          'info'
        );
      }
    },
    [pushToast]
  );

  const sendClipboardToSession = useCallback(
    async (sessionId: string, rawText: string) => {
      const text = rawText.slice(0, 65536);
      if (!text) return false;
      const session = sessionsRef.current.find((s) => s.sessionId === sessionId);
      if (!session || session.status !== 'connected') return false;

      const id = `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const timestamp = Date.now();
      lastSentClipboardRef.current = text;

      const ok = await sendEncryptedWire(sessionId, session.remotePeerId, {
        kind: 'clipboard',
        id,
        text,
        senderName: deviceName,
        timestamp,
      });

      if (ok) {
        const entry: ClipboardSyncItem = {
          id,
          text,
          direction: 'sent',
          senderName: deviceName,
          timestamp,
          encrypted: true,
          appliedToLocal: true,
        };
        setSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId
              ? { ...s, clipboardHistory: [entry, ...s.clipboardHistory].slice(0, 25) }
              : s
          )
        );
      }
      return ok;
    },
    [deviceName, sendEncryptedWire]
  );

  const toggleClipboardAutoSync = useCallback((sessionId: string) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.sessionId === sessionId ? { ...s, clipboardAutoSync: !s.clipboardAutoSync } : s
      )
    );
  }, []);

  const readAndSyncLocalClipboard = useCallback(
    async (targetSessionId?: string) => {
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
          setClipboardPermission('denied');
          return false;
        }
        const text = await navigator.clipboard.readText();
        setClipboardPermission('granted');
        if (!text || text === lastSentClipboardRef.current || text === lastReceivedClipboardRef.current) {
          return false;
        }
        const targets = targetSessionId
          ? sessionsRef.current.filter((s) => s.sessionId === targetSessionId && s.status === 'connected')
          : sessionsRef.current.filter((s) => s.status === 'connected' && s.clipboardAutoSync);

        if (targets.length === 0) return false;
        for (const s of targets) {
          await sendClipboardToSession(s.sessionId, text);
        }
        return true;
      } catch {
        setClipboardPermission('denied');
        return false;
      }
    },
    [sendClipboardToSession]
  );

  // Automatic local clipboard sync listeners (copy/cut, window focus, polling when focused, and Electron native bridge)
  useEffect(() => {
    const syncIfNeeded = async (explicitText?: string) => {
      const autoSessions = sessionsRef.current.filter(
        (s) => s.status === 'connected' && s.clipboardAutoSync
      );
      if (autoSessions.length === 0) return;

      let text = explicitText;
      if (!text && document.hasFocus() && navigator.clipboard?.readText) {
        try {
          text = await navigator.clipboard.readText();
          setClipboardPermission('granted');
        } catch {
          return;
        }
      }
      if (!text) return;
      if (text === lastSentClipboardRef.current || text === lastReceivedClipboardRef.current) {
        return;
      }
      for (const s of autoSessions) {
        await sendClipboardToSession(s.sessionId, text);
      }
    };

    const handleCopyOrCut = () => {
      const selected = window.getSelection()?.toString() || '';
      if (selected) {
        void syncIfNeeded(selected);
      } else {
        window.setTimeout(() => void syncIfNeeded(), 60);
      }
    };

    const handleFocus = () => {
      void syncIfNeeded();
    };

    window.addEventListener('copy', handleCopyOrCut);
    window.addEventListener('cut', handleCopyOrCut);
    window.addEventListener('focus', handleFocus);

    const pollTimer = window.setInterval(() => {
      if (document.hasFocus()) {
        void syncIfNeeded();
      }
    }, 1800);

    const nativeApi = (
      window as unknown as {
        phosphorNative?: { onClipboardChange?: (cb: (txt: string) => void) => void };
      }
    ).phosphorNative;
    if (nativeApi && typeof nativeApi.onClipboardChange === 'function') {
      nativeApi.onClipboardChange((txt) => {
        void syncIfNeeded(txt);
      });
    }

    return () => {
      window.removeEventListener('copy', handleCopyOrCut);
      window.removeEventListener('cut', handleCopyOrCut);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(pollTimer);
    };
  }, [sendClipboardToSession]);

  const measureLatencyNow = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      const pingPayload = JSON.stringify({ type: 'ping', ts: Date.now() });
      windowBytesRef.current += pingPayload.length;
      wsRef.current.send(pingPayload);
    }
  }, []);

  return {
    localOS,
    peerId,
    regeneratePeerId,
    deviceName,
    updateDeviceName,
    wsStatus,
    serverRttMs,
    telemetryHistory,
    measureLatencyNow,
    cryptoReady,
    clipboardPermission,
    peers,
    sessions,
    activeSessionId,
    selectSession,
    incomingRequests,
    notifications,
    dismissNotification,
    pushToast,
    connectToPeer,
    respondToRequest,
    closeSession,
    startScreenShare,
    stopScreenShare,
    startAudioShare,
    stopAudioShare,
    toggleLocalAudioMute,
    sendChatMessage,
    sendFile,
    sendRemoteInput,
    sendClipboardToSession,
    toggleClipboardAutoSync,
    readAndSyncLocalClipboard,
    updateSessionQuality,
  };
}
