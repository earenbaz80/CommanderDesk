const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('phosphorNative', {
  getSources: () => ipcRenderer.invoke('phosphor:get-sources'),
  getSystemInfo: () => ipcRenderer.invoke('phosphor:system-info'),
  showNotification: (title, body) => ipcRenderer.send('phosphor:notify', { title, body }),
  injectInput: (inputEvent) => ipcRenderer.send('phosphor:inject-input', inputEvent),
  writeClipboard: (text) => ipcRenderer.send('phosphor:write-clipboard', text),
  onClipboardChange: (cb) => {
    ipcRenderer.on('phosphor:clipboard-changed', (_event, text) => cb(text));
  },
  onThemeUpdated: (cb) => {
    ipcRenderer.on('phosphor:theme-updated', (_event, theme) => cb(theme));
  },
});
