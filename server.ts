import express from 'express';
import http from 'http';
import dgram from 'dgram';
import net from 'net';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PeerRecord {
  peerId: string;
  name: string;
  os: string;
  platform: string;
  publicKeyJwk: JsonWebKey | null;
  status: 'online' | 'busy';
  connectedAt: number;
  ws: WebSocket;
}

const peers = new Map<string, PeerRecord>();

function serializePeerList(excludeId?: string) {
  const list: Array<{
    peerId: string;
    name: string;
    os: string;
    platform: string;
    publicKeyJwk: JsonWebKey | null;
    status: string;
    connectedAt: number;
  }> = [];
  for (const peer of peers.values()) {
    if (excludeId && peer.peerId === excludeId) continue;
    list.push({
      peerId: peer.peerId,
      name: peer.name,
      os: peer.os,
      platform: peer.platform,
      publicKeyJwk: peer.publicKeyJwk,
      status: peer.status,
      connectedAt: peer.connectedAt,
    });
  }
  return list;
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastDirectory() {
  for (const peer of peers.values()) {
    sendJson(peer.ws, {
      type: 'peers:directory',
      peers: serializePeerList(peer.peerId),
    });
  }
}

function readPlatformFiles(dir: string, baseDir: string): Array<{ path: string; name: string; content: string; size: number }> {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: Array<{ path: string; name: string; content: string; size: number }> = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...readPlatformFiles(full, baseDir));
    } else {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      const content = fs.readFileSync(full, 'utf-8');
      results.push({
        path: rel,
        name: entry.name,
        content,
        size: Buffer.byteLength(content, 'utf-8'),
      });
    }
  }
  return results;
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  app.use(express.json({ limit: '32kb' }));

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin === 'tauri://localhost' ||
      origin === 'http://tauri.localhost' ||
      origin === 'https://tauri.localhost' ||
      origin === 'capacitor://localhost' ||
      origin === 'http://localhost' ||
      origin === 'https://localhost' ||
      (typeof origin === 'string' && /^http:\/\/localhost:\d+$/.test(origin))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const wolSendHistory: number[] = [];

  function parseMacAddress(raw: string): { bytes: Buffer; formatted: string } | null {
    const cleaned = raw.trim().replace(/[:-]/g, '');
    if (!/^[0-9a-fA-F]{12}$/.test(cleaned)) {
      return null;
    }
    const upper = cleaned.toUpperCase();
    const formatted = upper.match(/.{2}/g)?.join(':') ?? upper;
    return {
      bytes: Buffer.from(upper, 'hex'),
      formatted,
    };
  }

  function isAllowedWolBroadcastIp(raw: string): boolean {
    if (!net.isIPv4(raw)) return false;
    if (raw === '255.255.255.255') return true;
    const octets = raw.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return false;
    }
    // Restrict custom broadcast targets strictly to RFC 1918 private LAN ranges
    if (octets[0] === 10) return true;
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    if (octets[0] === 192 && octets[1] === 168) return true;
    return false;
  }

  function buildMagicPacket(macBytes: Buffer): Buffer {
    const packet = Buffer.alloc(102);
    packet.fill(0xff, 0, 6);
    for (let i = 0; i < 16; i++) {
      macBytes.copy(packet, 6 + i * 6);
    }
    return packet;
  }

  function sendMagicPacketUdp(
    macBytes: Buffer,
    broadcastAddress: string,
    port: number
  ): Promise<number> {
    const packet = buildMagicPacket(macBytes);
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket('udp4');
      let settled = false;
      const finish = (err?: Error | null, bytes?: number) => {
        if (settled) return;
        settled = true;
        try {
          socket.close();
        } catch {
          // Ignore close errors
        }
        if (err) reject(err);
        else resolve(bytes ?? packet.length);
      };

      socket.on('error', (err) => finish(err));
      socket.bind(0, () => {
        try {
          socket.setBroadcast(true);
          socket.send(packet, 0, packet.length, port, broadcastAddress, (err, bytes) => {
            finish(err, bytes);
          });
        } catch (err) {
          finish(err instanceof Error ? err : new Error('UDP broadcast failed'));
        }
      });
    });
  }

  app.post('/api/wol', async (req, res) => {
    const now = Date.now();
    while (wolSendHistory.length > 0 && now - wolSendHistory[0] > 60_000) {
      wolSendHistory.shift();
    }
    if (wolSendHistory.length >= 30) {
      res.status(429).json({ ok: false, error: 'Too many Wake-on-LAN requests. Wait a moment.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawMac = typeof body.mac === 'string' ? body.mac : '';
    const parsedMac = parseMacAddress(rawMac);
    if (!parsedMac) {
      res.status(400).json({ ok: false, error: 'Invalid MAC address format (expected AA:BB:CC:DD:EE:FF).' });
      return;
    }

    const rawBroadcast =
      typeof body.broadcastAddress === 'string' && body.broadcastAddress.trim().length > 0
        ? body.broadcastAddress.trim()
        : '255.255.255.255';
    if (!isAllowedWolBroadcastIp(rawBroadcast)) {
      res.status(400).json({
        ok: false,
        error: 'Broadcast target must be 255.255.255.255 or a private LAN IPv4 address.',
      });
      return;
    }

    const rawPort = body.port === undefined ? 9 : Number(body.port);
    if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
      res.status(400).json({ ok: false, error: 'Invalid UDP port (must be 1..65535).' });
      return;
    }

    wolSendHistory.push(now);
    try {
      const packetBytes = await sendMagicPacketUdp(parsedMac.bytes, rawBroadcast, rawPort);
      res.json({
        ok: true,
        mac: parsedMac.formatted,
        broadcastAddress: rawBroadcast,
        port: rawPort,
        packetBytes,
        sentAt: now,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to dispatch UDP Wake-on-LAN packet.' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      activePeers: peers.size,
      timestamp: Date.now(),
    });
  });

  app.get('/api/platforms', (_req, res) => {
    const platformsDir = path.resolve(__dirname, 'platforms');
    const files = readPlatformFiles(platformsDir, platformsDir);
    res.json({
      platforms: [
        {
          id: 'windows',
          name: 'Windows (10 / 11 x64 & ARM64 · Tauri v2 / Electron)',
          kind: 'desktop',
          runtime: 'Tauri v2 (Rust + WebView2) · Electron + WebRTC',
          artifacts: 'CommanderDesk-Setup.exe · .msi · Portable',
          prefix: 'desktop-electron/',
        },
        {
          id: 'macos',
          name: 'macOS (Apple Silicon & Intel · Tauri v2 / Electron)',
          kind: 'desktop',
          runtime: 'Tauri v2 (WKWebView) · ScreenCaptureKit',
          artifacts: 'CommanderDesk-Universal.dmg · .app',
          prefix: 'desktop-electron/',
        },
        {
          id: 'linux',
          name: 'Linux (X11 & Wayland · Tauri v2 / Electron)',
          kind: 'desktop',
          runtime: 'Tauri v2 (WebKitGTK) · PipeWire + xdotool',
          artifacts: 'CommanderDesk.AppImage · .deb · .rpm',
          prefix: 'desktop-electron/',
        },
        {
          id: 'android',
          name: 'Android (7 - 15 · Tauri v2 Mobile / Capacitor)',
          kind: 'mobile',
          runtime: 'Tauri v2 Android (Rust NDK) + MediaProjection',
          artifacts: 'app-universal-release.apk / .aab',
          prefix: 'mobile-capacitor/',
        },
        {
          id: 'ios',
          name: 'iOS / iPadOS (16+)',
          kind: 'mobile',
          runtime: 'Capacitor + ReplayKit + APNs',
          artifacts: 'PhosphorDesk.ipa (Xcode Archive)',
          prefix: 'mobile-capacitor/',
        },
      ],
      files,
    });
  });

  app.get('/api/platforms/file', (req, res) => {
    const relPath = String(req.query.path || '');
    const platformsDir = path.resolve(__dirname, 'platforms');
    const resolved = path.resolve(platformsDir, relPath);
    if (!resolved.startsWith(platformsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Archivo no encontrado' });
      return;
    }
    res.download(resolved, path.basename(resolved));
  });

  wss.on('connection', (ws) => {
    let registeredPeerId: string | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      switch (msg.type) {
        case 'ping': {
          sendJson(ws, { type: 'pong', ts: msg.ts, serverTs: Date.now() });
          break;
        }

        case 'register': {
          const peerId = String(msg.peerId || '').replace(/\s+/g, '');
          if (!peerId) return;
          if (registeredPeerId && registeredPeerId !== peerId) {
            peers.delete(registeredPeerId);
          }
          registeredPeerId = peerId;
          peers.set(peerId, {
            peerId,
            name: String(msg.name || `Equipo-${peerId.slice(-4)}`),
            os: String(msg.os || 'Web'),
            platform: String(msg.platform || 'Web PWA'),
            publicKeyJwk: msg.publicKeyJwk || null,
            status: 'online',
            connectedAt: Date.now(),
            ws,
          });
          sendJson(ws, {
            type: 'registered',
            peerId,
            peers: serializePeerList(peerId),
          });
          broadcastDirectory();
          break;
        }

        case 'connect:request': {
          const targetId = String(msg.targetPeerId || '').replace(/\s+/g, '');
          const target = peers.get(targetId);
          if (!target) {
            sendJson(ws, {
              type: 'connect:error',
              sessionId: msg.sessionId,
              targetPeerId: targetId,
              reason: `El nodo ${targetId} no está conectado en el servidor de señalización.`,
            });
            return;
          }
          sendJson(target.ws, {
            type: 'connect:request',
            sessionId: msg.sessionId,
            fromPeerId: registeredPeerId || msg.fromPeerId,
            fromName: msg.fromName,
            fromOs: msg.fromOs,
            fromPublicKeyJwk: msg.fromPublicKeyJwk,
            permissions: msg.permissions,
          });
          break;
        }

        case 'connect:response': {
          const targetId = String(msg.targetPeerId || '').replace(/\s+/g, '');
          const target = peers.get(targetId);
          if (!target) return;
          sendJson(target.ws, {
            type: 'connect:response',
            sessionId: msg.sessionId,
            fromPeerId: registeredPeerId || msg.fromPeerId,
            fromName: msg.fromName,
            fromOs: msg.fromOs,
            fromPublicKeyJwk: msg.fromPublicKeyJwk,
            accepted: Boolean(msg.accepted),
            reason: msg.reason,
          });
          break;
        }

        case 'webrtc:signal': {
          const targetId = String(msg.targetPeerId || '').replace(/\s+/g, '');
          const target = peers.get(targetId);
          if (!target) return;
          sendJson(target.ws, {
            type: 'webrtc:signal',
            sessionId: msg.sessionId,
            fromPeerId: registeredPeerId,
            signal: msg.signal,
          });
          break;
        }

        case 'relay:packet': {
          const targetId = String(msg.targetPeerId || '').replace(/\s+/g, '');
          const target = peers.get(targetId);
          if (!target) return;
          // Server forwards ciphertext & IV verbatim without decrypting (zero-knowledge E2E)
          sendJson(target.ws, {
            type: 'relay:packet',
            sessionId: msg.sessionId,
            fromPeerId: registeredPeerId,
            iv: msg.iv,
            ciphertext: msg.ciphertext,
          });
          break;
        }

        case 'session:close': {
          const targetId = String(msg.targetPeerId || '').replace(/\s+/g, '');
          const target = peers.get(targetId);
          if (target) {
            sendJson(target.ws, {
              type: 'session:close',
              sessionId: msg.sessionId,
              fromPeerId: registeredPeerId,
            });
          }
          break;
        }
      }
    });

    ws.on('close', () => {
      if (registeredPeerId) {
        const current = peers.get(registeredPeerId);
        if (current && current.ws === ws) {
          peers.delete(registeredPeerId);
          broadcastDirectory();
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      plugins: [
        {
          name: 'commanderdesk-vite-ws-guard',
          transform(code, id) {
            if (!id.endsWith('dist/client/client.mjs')) return null;
            let patched = code
              .replace(
                'else throw new SendBeforeConnectError("send was called before connect");',
                'else return;'
              )
              .replace(
                'else throw new SendBeforeConnectError("invoke was called before connect");',
                'else return;'
              );
            if (hmrDisabled) {
              return patched.replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '// HMR WebSocket disabled'
              );
            }
            return patched
              .replace(
                ':${hmrPort || importMetaUrl.port}',
                '${(hmrPort || importMetaUrl.port) ? ":" + (hmrPort || importMetaUrl.port) : ""}'
              )
              .replace(
                'transport.connect(createHMRHandler(handleMessage));',
                'Promise.resolve(transport.connect(createHMRHandler(handleMessage))).catch(() => {});'
              );
          },
        },
      ],
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: hmrDisabled ? false : { server, path: '/vite-hmr' },
        hmr: hmrDisabled ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`CommanderDesk server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
