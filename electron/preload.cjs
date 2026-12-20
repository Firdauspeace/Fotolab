// Bridge for the page: the disk path of a picked/dropped file (so RAW originals can be re-read, never written).
const { contextBridge, webUtils, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('fotolabDesktop', {
  // the window was asked to close: the page may show "save the catalog first?", then calls closeNow()
  onClosing: cb => ipcRenderer.on('fotolab:closing', () => { ipcRenderer.send('fotolab:ack'); cb(); }),
  closeNow: () => ipcRenderer.send('fotolab:close-now'),
  pathFor: file => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } },
});
