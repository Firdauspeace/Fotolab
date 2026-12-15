// Bridge for the page: the disk path of a picked/dropped file (so RAW originals can be re-read, never written).
const { contextBridge, webUtils } = require('electron');
contextBridge.exposeInMainWorld('fotolabDesktop', {
  pathFor: file => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } },
});
