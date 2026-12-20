'use strict';
const { app, BrowserWindow, ipcMain, shell, safeStorage, powerSaveBlocker } = require('electron');
const path = require('path');
const spotify = require('./spotify');
const { fetchLyrics } = require('./lyrics');

let win = null;
let blockerId = null;
let normalBounds = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 640, minHeight: 420,
    backgroundColor: '#0b0a14', title: 'Lyricscape', show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
  // The app never navigates away or opens windows; external links go to the system browser.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  spotify.init({ app, shell, safeStorage, onStatus: (s) => send('spotify:status', s) });

  ipcMain.handle('spotify:status', () => spotify.status());
  ipcMain.handle('spotify:connect', async () => {
    try { await spotify.connect(); return { ok: true }; } catch (e) { return { ok: false, code: e.code || 'error' }; }
  });
  ipcMain.handle('spotify:cancel', () => spotify.cancel());
  ipcMain.handle('spotify:disconnect', () => spotify.disconnect());
  ipcMain.handle('spotify:now', () => spotify.now());
  ipcMain.handle('spotify:control', (_e, cmd) => spotify.control(String(cmd)));
  ipcMain.handle('config:setClientId', (_e, id) => {
    try { spotify.setClientId(id); return { ok: true, status: spotify.status() }; } catch (e) { return { ok: false, message: e.message }; }
  });
  ipcMain.handle('lyrics:get', (_e, track) => fetchLyrics(track));

  ipcMain.handle('win:pin', (_e, on) => { if (win) win.setAlwaysOnTop(!!on, 'floating'); return !!on; });
  ipcMain.handle('win:mini', (_e, on) => {
    if (!win) return false;
    if (on) {
      normalBounds = win.getBounds();
      win.setMinimumSize(300, 96);
      win.setSize(400, 150, true);
      win.setAlwaysOnTop(true, 'floating');
    } else {
      win.setMinimumSize(640, 420);
      if (normalBounds) win.setBounds(normalBounds, true);
      win.setAlwaysOnTop(false);
    }
    return !!on;
  });
  ipcMain.handle('power:keepAwake', (_e, on) => {
    if (on && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
    if (!on && blockerId !== null) { powerSaveBlocker.stop(blockerId); blockerId = null; }
    return blockerId !== null;
  });
  ipcMain.handle('shell:open', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
