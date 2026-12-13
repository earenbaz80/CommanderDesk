const {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  ipcMain,
  nativeTheme,
  Notification,
  session,
  Tray,
  Menu,
} = require('electron');
const os = require('os');
const path = require('path');
const { injectInputEvent } = require('./input-injector.cjs');

let mainWindow = null;
let tray = null;
let lastNativeClipboardText = '';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#030603' : '#edf6e9',
    title: 'PhosphorDesk',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Enable WebRTC desktopCapturer handler for getDisplayMedia across Windows/macOS/Linux
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
    if (sources.length > 0) {
      callback({ video: sources[0], audio: 'loopback' });
    } else {
      callback({});
    }
  });

  const serverUrl = process.env.PHOSPHORDESK_URL || 'http://localhost:3000';
  mainWindow.loadURL(serverUrl);

  nativeTheme.on('updated', () => {
    mainWindow?.webContents.send(
      'phosphor:theme-updated',
      nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
    );
  });

  // Native OS background clipboard watcher for Windows/macOS/Linux
  lastNativeClipboardText = clipboard.readText();
  setInterval(() => {
    const current = clipboard.readText();
    if (current && current !== lastNativeClipboardText) {
      lastNativeClipboardText = current;
      mainWindow?.webContents.send('phosphor:clipboard-changed', current);
    }
  }, 1200);
}

app.whenReady().then(() => {
  createWindow();

  // System Tray for background unattended access
  tray = new Tray(path.join(__dirname, '../../public/pwa-192x192.png'));
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Abrir PhosphorDesk', click: () => mainWindow?.show() },
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() },
  ]);
  tray.setToolTip('PhosphorDesk — Escritorio Remoto E2E');
  tray.setContextMenu(contextMenu);

  ipcMain.handle('phosphor:get-sources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
    return sources.map((s) => ({ id: s.id, name: s.name }));
  });

  ipcMain.handle('phosphor:system-info', () => ({
    platform: os.platform(),
    arch: os.arch(),
    hostname: os.hostname(),
    darkMode: nativeTheme.shouldUseDarkColors,
  }));

  ipcMain.on('phosphor:notify', (_event, { title, body }) => {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  });

  ipcMain.on('phosphor:inject-input', (_event, inputEvent) => {
    injectInputEvent(inputEvent).catch(() => {});
  });

  ipcMain.on('phosphor:write-clipboard', (_event, text) => {
    if (typeof text === 'string' && text.length > 0) {
      lastNativeClipboardText = text;
      clipboard.writeText(text);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
