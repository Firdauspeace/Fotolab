// Auto-update from GitHub Releases (installer build only; the portable exe and the browser mode can't update).
// The page asks via /api/update: GET = status, POST = check now, POST {install:true} = restart into the new version.
const { app, Notification } = require('electron');

function createUpdater({ onReadyClick } = {}) {
  const state = { supported: false, status: 'idle', version: app.getVersion(), available: null, percent: 0, error: null };
  let au = null;
  // electron-builder sets PORTABLE_EXECUTABLE_DIR for the portable exe; only the installed app can replace itself
  if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR) {
    try {
      au = require('electron-updater').autoUpdater;
      au.autoDownload = true;
      au.autoInstallOnAppQuit = true;
      au.on('checking-for-update', () => Object.assign(state, { status: 'checking', error: null }));
      au.on('update-available', i => Object.assign(state, { status: 'downloading', available: i.version, percent: 0 }));
      au.on('update-not-available', () => Object.assign(state, { status: 'latest', available: null }));
      au.on('download-progress', p => { state.percent = Math.round(p.percent); });
      au.on('update-downloaded', i => {
        Object.assign(state, { status: 'ready', available: i.version, percent: 100 });
        // a Windows notification too, so the owner sees it even when FotoLab is behind another window
        try {
          if (Notification.isSupported()) {
            const n = new Notification({ title: `FotoLab ${i.version} sedia`, body: 'Update kecil dah dimuat turun. Buka FotoLab dan tekan Update sekarang. Gambar dan edit kekal.' });
            n.on('click', () => onReadyClick?.()); n.show();
          }
        } catch { /* no notification centre: the card in the app is enough */ }
      });
      au.on('error', e => Object.assign(state, { status: 'error', error: String(e?.message || e).split('\n')[0] }));
      state.supported = true;
    } catch (e) { state.error = String(e.message); }
  }
  const check = () => { if (au && !['checking', 'downloading'].includes(state.status)) au.checkForUpdates().catch(() => {}); };
  const route = (method) => ({
    method, path: '/api/update',
    handler: async (req, res) => {
      if (method === 'POST') {
        let body = '';
        for await (const c of req) body += c;
        const install = (() => { try { return JSON.parse(body || '{}').install; } catch { return false; } })();
        if (install && au && state.status === 'ready') { setImmediate(() => au.quitAndInstall(false, true)); }
        else check();
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(state));
    },
  });
  return { state, check, routes: [route('GET'), route('POST')] };
}

module.exports = { createUpdater };
