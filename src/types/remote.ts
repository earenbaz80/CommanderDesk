export type SupportedOS = 'Windows' | 'macOS' | 'Linux' | 'Android' | 'iOS' | 'Web';

export interface PeerDirectoryEntry {
  peerId: string;
  name: string;
  os: string;
  platform: string;
  publicKeyJwk: JsonWebKey | null;
  status: 'online' | 'busy';
  connectedAt: number;
}

export interface SessionPermissions {
  screen: boolean;
  input: boolean;
  files: boolean;
  chat: boolean;
  audio?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  encrypted: boolean;
  direction: 'in' | 'out' | 'system';
}

export interface ClipboardSyncItem {
  id: string;
  text: string;
  direction: 'sent' | 'received';
  senderName: string;
  timestamp: number;
  encrypted: boolean;
  appliedToLocal: boolean;
}

export interface FileTransferItem {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  direction: 'send' | 'receive';
  progress: number; // 0 to 100
  status: 'queued' | 'transferring' | 'completed' | 'error';
  encrypted: boolean;
  speedBps: number;
  downloadUrl?: string;
  createdAt: number;
}

export interface RemoteInputEvent {
  kind: 'mousemove' | 'mousedown' | 'mouseup' | 'wheel' | 'keydown' | 'shortcut';
  x?: number; // normalized 0..1
  y?: number; // normalized 0..1
  button?: number;
  deltaY?: number;
  key?: string;
  combo?: string;
}

export interface RemoteSession {
  sessionId: string;
  remotePeerId: string;
  remoteName: string;
  remoteOs: string;
  role: 'controller' | 'host';
  status: 'requesting' | 'handshaking' | 'connected' | 'closed' | 'error';
  errorMessage?: string;
  fingerprint: string | null;
  transportMode: 'webrtc-p2p' | 'e2e-relay';
  permissions: SessionPermissions;
  messages: ChatMessage[];
  transfers: FileTransferItem[];
  clipboardAutoSync: boolean;
  clipboardHistory: ClipboardSyncItem[];
  remoteStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  localAudioStream: MediaStream | null;
  isSharingLocalScreen: boolean;
  isSharingLocalAudio: boolean;
  localAudioMuted: boolean;
  localAudioSource: 'system' | 'mic' | null;
  lastRemoteCursor: { x: number; y: number; ts: number } | null;
  lastRemoteKey: { label: string; ts: number } | null;
  unreadChatCount: number;
  quality: 'auto' | 'low' | 'medium' | 'high' | '60fps';
  createdAt: number;
}

export interface IncomingConnectionRequest {
  sessionId: string;
  fromPeerId: string;
  fromName: string;
  fromOs: string;
  fromPublicKeyJwk: JsonWebKey;
  permissions: SessionPermissions;
  receivedAt: number;
}

export interface InAppNotification {
  id: string;
  title: string;
  body: string;
  kind: 'info' | 'success' | 'warning' | 'danger';
  timestamp: number;
}

export interface PlatformInfo {
  id: string;
  name: string;
  kind: 'desktop' | 'mobile';
  runtime: string;
  artifacts: string;
  prefix: string;
}

export interface PlatformSourceFile {
  path: string;
  name: string;
  content: string;
  size: number;
}

export interface NetworkTelemetryPoint {
  ts: number;
  timeLabel: string;
  rttMs: number;
  jitterMs: number;
  throughputKbps: number;
  encryptedPackets: number;
}

