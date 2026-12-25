const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('doraDesktop', {
  isDesktop: true,
  web: (kind, params) => ipcRenderer.invoke('dora:web', kind, params),
  openExternal: (url) => ipcRenderer.invoke('dora:open', url),
  info: () => ipcRenderer.invoke('dora:info'),
  update: () => ipcRenderer.invoke('dora:update'),
  onUpdateProgress: (fn) => ipcRenderer.on('dora:update-progress', (_e, v) => fn(v)),
  license: {
    status: () => ipcRenderer.invoke('dora:lic:status'),
    activate: (key) => ipcRenderer.invoke('dora:lic:activate', key),
    refresh: () => ipcRenderer.invoke('dora:lic:refresh'),
    enter: () => ipcRenderer.invoke('dora:lic:enter'),
    dialog: () => ipcRenderer.invoke('dora:lic:dialog'),
    open: (url) => ipcRenderer.invoke('dora:open', url),
    payInfo: () => ipcRenderer.invoke('dora:lic:payinfo'),
    buy: (b) => ipcRenderer.invoke('dora:lic:buy', b),
    claim: (id) => ipcRenderer.invoke('dora:lic:claim', id),
  },
});
