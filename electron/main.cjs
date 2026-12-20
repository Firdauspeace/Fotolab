// Electron shell: runs the FotoLab server inside the app and shows it in a window.
// Pages are served under a fixed custom origin (fotolab://app) so the photo library in IndexedDB
// survives restarts even though the local server port changes every launch.
const { app, BrowserWindow, protocol, shell, session, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { createUpdater } = require('./updater.cjs');
const { Menu } = require('electron');

protocol.registerSchemesAsPrivileged([{
  scheme: 'fotolab',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, codeCache: true },
}]);

// Face detection needs WebGL; on PCs whose GPU is blocked, fall back to software WebGL instead of failing.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

function startupError(error) {
  const details = error?.stack || String(error);
  console.error(details);
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.appendFileSync(path.join(app.getPath('userData'), 'startup.log'), `${new Date().toISOString()}\n${details}\n`);
  } catch {}
  dialog.showErrorBox('FotoLab tidak dapat dibuka', `Sila cuba buka semula FotoLab.\n\n${error?.message || error}`);
  app.exit(1);
}

let win;
// Windows shows notifications only for an app id that matches the installed shortcut
if (process.platform === 'win32') app.setAppUserModelId('local.fotolab.app');
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  const { createServer } = await import(pathToFileURL(path.join(__dirname, '..', 'server.js')).href);
  // packaged: model bundled in resources/models; dev: repo models/; otherwise downloaded once into userData
  const bundled = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(__dirname, '..', 'models');
  const modelsDir = fs.existsSync(path.join(bundled, 'face_landmarker.task')) ? bundled : path.join(app.getPath('userData'), 'models');
  const updater = createUpdater({ onReadyClick: () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } } });
  const server = createServer({ env: process.env, settingsPath: path.join(app.getPath('userData'), 'settings.json'), modelsDir, routes: updater.routes });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  protocol.handle('fotolab', req => {
    const u = new URL(req.url);
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const headers = new Headers(req.headers); headers.delete('host');
    // Node's own fetch: talks to 127.0.0.1 directly, never through a system proxy
    return fetch(base + u.pathname + u.search, {
      method: req.method, headers, body: hasBody ? req.body : undefined, duplex: hasBody ? 'half' : undefined,
    });
  });

  // fallback export path (no folder picker): save straight into Downloads, no prompt per photo
  session.defaultSession.on('will-download', (_e, item) => {
    item.setSavePath(path.join(app.getPath('downloads'), item.getFilename()));
  });

  // no built-in shortcuts that the app uses itself (Ctrl+S, Ctrl+O, Ctrl+Shift+I…): developer tools on F12
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Edit', submenu: ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].map(role => ({ role, registerAccelerator: false })) },
    { label: 'View', submenu: [{ role: 'toggleDevTools', accelerator: 'F12' }, { role: 'reload', accelerator: 'F5' }, { role: 'togglefullscreen', accelerator: 'F11' }] },
  ]));
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1000, minHeight: 650, backgroundColor: '#16171a', title: 'FotoLab',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  // links (where to get API keys) open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('fotolab://')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  // closing the window asks the page first (unsaved .fotolab file?). If the page doesn't answer in 2 s, close anyway.
  let leaving = false, ackTimer = null;
  app.on('before-quit', () => { leaving = true; }); // updates and Quit go straight through
  win.on('close', e => {
    if (leaving) return;
    e.preventDefault();
    win.webContents.send('fotolab:closing');
    clearTimeout(ackTimer); ackTimer = setTimeout(() => { leaving = true; win.close(); }, 2000);
  });
  ipcMain.on('fotolab:ack', () => clearTimeout(ackTimer));
  ipcMain.on('fotolab:close-now', () => { leaving = true; win.close(); });
  app.on('window-all-closed', () => { server.close(); app.quit(); });
  await win.loadURL('fotolab://app/');
  // look for a new version shortly after start, then every 6 hours while the app stays open
  setTimeout(updater.check, 8000);
  setInterval(updater.check, 6 * 3600 * 1000);
}).catch(startupError);
