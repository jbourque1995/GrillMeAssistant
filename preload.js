const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('grillMeClipboard', {
  copyText: (text) => ipcRenderer.invoke('grill-me:copy-text', String(text || ''))
});
