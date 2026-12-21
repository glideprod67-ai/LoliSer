/* LoliSer для Windows — Electron-оболочка: локальный интерфейс, оригинальные сайты, загрузки, реклама */
'use strict';

const { app, BrowserWindow, WebContentsView, Menu, protocol, ipcMain, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const serve = require('./serve.js');
const adblock = require('./adblock.js');
const defaults = require('./default-browser.js');

const SCHEME = 'loliser';
const APP_URL = SCHEME + '://app/index.html';
const ROOT = path.join(__dirname, '..');
const BG = '#090412';
const OVERLAY_CSS = fs.readFileSync(path.join(__dirname, 'renderer', 'overlay.css'), 'utf8');
const OVERLAY_JS = fs.readFileSync(path.join(__dirname, 'renderer', 'overlay.js'), 'utf8');
const ICON_FILE = path.join(__dirname, 'build', 'icon.ico');
const ICON_PATH = fs.existsSync(ICON_FILE) ? ICON_FILE : undefined;

const FILE_EXT = new Set(('apk xapk zip rar 7z tar gz pdf doc docx xls xlsx ppt pptx txt csv epub fb2 ' +
  'mp3 m4a wav flac ogg mp4 mkv avi mov webm exe msi dmg iso torrent bin obb').split(' '));

let win = null;
let siteView = null;
let siteSession = null;
let siteAttached = false;
let siteVisible = false;
let siteSlot = null;
let siteBookmarked = false;
let siteState = { url: '', title: '' };

let pageReady = false;
let pendingOpenUrl = null;
let adBlockOn = true;
let blockedCount = 0;
const reservedPaths = new Set();

protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

function isHttpUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u); }

function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (e) { return ''; }
}

function isFileLink(u) {
  try {
    const p = new URL(u).pathname || '';
    const seg = p.slice(p.lastIndexOf('/') + 1).toLowerCase();
    const dot = seg.lastIndexOf('.');
    if (dot < 0 || dot === seg.length - 1) return false;
    return FILE_EXT.has(seg.slice(dot + 1));
  } catch (e) { return false; }
}

function runUi(code) {
  if (!win || win.isDestroyed()) return;
  try { win.webContents.executeJavaScript(code, true).catch(function () {}); } catch (e) {}
}

function sendSiteEvent(ev) {
  if (!win || win.isDestroyed()) return;
  try { win.webContents.send('ls:site-event', ev); } catch (e) {}
}

function sendToast(text, icon) {
  sendSiteEvent({ type: 'toast', text: String(text || ''), icon: icon || 'info' });
}

/* ---------- ВХОДЯЩИЕ ССЫЛКИ (браузер по умолчанию) ---------- */

function pickUrlArg(argv) {
  if (!Array.isArray(argv)) return null;
  for (const a of argv) {
    if (typeof a === 'string' && isHttpUrl(a)) return a.slice(0, 2000);
  }
  return null;
}

function deliverPendingUrl() {
  const u = pendingOpenUrl;
  if (!u || !pageReady || !win || win.isDestroyed()) return;
  pendingOpenUrl = null;
  if (siteVisible) closeSite(false, false);
  runUi('window.LS_ANDROID_OPEN_URL&&window.LS_ANDROID_OPEN_URL(' + JSON.stringify(u) + ')');
}

function handleIncomingUrl(url) {
  if (!isHttpUrl(url)) return;
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  pendingOpenUrl = String(url).slice(0, 2000);
  deliverPendingUrl();
}

/* ---------- ЗАГРУЗКА ФАЙЛОВ ---------- */

function safeFileName(name) {
  let n = String(name || 'file').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
  if (!n) n = 'file';
  if (n.length > 140) {
    const dot = n.lastIndexOf('.');
    const ext = dot > 0 && n.length - dot <= 12 ? n.slice(dot) : '';
    n = n.slice(0, 140 - ext.length) + ext;
  }
  return n;
}

function uniquePath(dir, name) {
  let p = path.join(dir, name);
  if (!fs.existsSync(p) && !reservedPaths.has(p)) return p;
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let i = 1; i < 10000; i++) {
    p = path.join(dir, base + ' (' + i + ')' + ext);
    if (!fs.existsSync(p) && !reservedPaths.has(p)) return p;
  }
  return path.join(dir, Date.now() + '-' + name);
}

function handleDownloadItem(item) {
  const dir = app.getPath('downloads');
  const target = uniquePath(dir, safeFileName(item.getFilename()));
  reservedPaths.add(target);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
  try { item.setSavePath(target); } catch (e) {}
  const name = path.basename(target);
  sendToast('Скачивание: ' + name + ' → Загрузки', 'arrow-up');
  item.once('done', (_event, state) => {
    reservedPaths.delete(target);
    if (state === 'completed') sendToast('Скачано: ' + name, 'check');
    else if (state === 'interrupted') sendToast('Не удалось скачать: ' + name, 'info');
  });
}

/* ---------- ОРИГИНАЛЬНЫЙ САЙТ (WebContentsView) ---------- */

function setupSiteSession() {
  siteSession = session.fromPartition('persist:loliser-site');
  try {
    let ua = siteSession.getUserAgent();
    ua = ua.replace(/\sLoliSer\/\S+/g, '').replace(/\sElectron\/\S+/g, '');
    siteSession.setUserAgent(ua);
  } catch (e) {}
  siteSession.webRequest.onBeforeRequest((details, callback) => {
    if (adBlockOn && details.resourceType !== 'mainFrame' && adblock.isBlocked(details.url)) {
      blockedCount++;
      callback({ cancel: true });
    } else {
      callback({});
    }
  });
  siteSession.on('will-download', (_event, item) => {
    try { handleDownloadItem(item); } catch (e) {}
  });
  try {
    siteSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  } catch (e) {}
}

function canSiteGoBack() {
  try {
    const wc = siteView && siteView.webContents;
    if (!wc || wc.isDestroyed()) return false;
    if (wc.navigationHistory) return wc.navigationHistory.canGoBack();
    return typeof wc.canGoBack === 'function' ? wc.canGoBack() : false;
  } catch (e) { return false; }
}

function siteGoBack() {
  try {
    const wc = siteView && siteView.webContents;
    if (!wc || wc.isDestroyed()) return;
    if (wc.navigationHistory) wc.navigationHistory.goBack();
    else if (typeof wc.goBack === 'function') wc.goBack();
  } catch (e) {}
}

function createSiteView() {
  siteView = new WebContentsView({
    webPreferences: {
      session: siteSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  try { siteView.setBackgroundColor(BG); } catch (e) {}
  const wc = siteView.webContents;

  wc.setWindowOpenHandler(({ url }) => {
    handleSitePopup(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (event, url) => {
    const m = /^([a-z][a-z0-9+.-]*):/i.exec(String(url || ''));
    const scheme = m ? m[1].toLowerCase() : '';
    if (scheme === 'http' || scheme === 'https') {
      if (isFileLink(url)) {
        event.preventDefault();
        try { wc.downloadURL(url); } catch (e) { sendToast('Не удалось начать скачивание', 'info'); }
      }
      return;
    }
    event.preventDefault();
    if (scheme === 'mailto' || scheme === 'tel') shell.openExternal(url).catch(() => {});
  });
  wc.on('did-start-loading', () => { if (siteVisible) sendSiteEvent({ type: 'loading', on: true }); });
  wc.on('did-stop-loading', () => { if (siteVisible) sendSiteEvent({ type: 'loading', on: false }); });
  wc.on('did-navigate', (_e, url) => { if (siteVisible && isHttpUrl(url)) notifySiteState(''); });
  wc.on('did-navigate-in-page', (_e, url, isMainFrame) => { if (siteVisible && isMainFrame && isHttpUrl(url)) notifySiteState(''); });
  wc.on('page-title-updated', (_e, title) => { if (siteVisible) notifySiteState(title); });
  wc.on('did-fail-load', (_e, code, _desc, _url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    if (siteVisible) { sendSiteEvent({ type: 'loading', on: false }); sendToast('Не удалось загрузить сайт', 'info'); }
  });
  wc.on('before-input-event', (event, input) => {
    if (!input || input.type !== 'keyDown') return;
    const key = input.key || '';
    if (key === 'F5' || (input.control && key.toLowerCase() === 'r')) {
      event.preventDefault();
      try { wc.reload(); } catch (e) {}
    } else if (key === 'Escape' || (input.alt && key === 'ArrowLeft')) {
      event.preventDefault();
      if (canSiteGoBack()) siteGoBack(); else closeSite(true, false);
    }
  });
}

function handleSitePopup(url) {
  if (!isHttpUrl(url) && !/^(mailto|tel):/i.test(String(url || ''))) return;
  if (isHttpUrl(url)) {
    if (isFileLink(url)) {
      try { siteView.webContents.downloadURL(url); } catch (e) {}
    } else {
      try { siteView.webContents.loadURL(url).catch(() => {}); } catch (e) {}
    }
  } else {
    shell.openExternal(url).catch(() => {});
  }
}

function notifySiteState(title) {
  if (!siteView || !siteVisible) return;
  let url = '';
  try { url = siteView.webContents.getURL(); } catch (e) {}
  if (!isHttpUrl(url)) return;
  let t = title;
  if (typeof t !== 'string') {
    try { t = siteView.webContents.getTitle() || ''; } catch (e) { t = ''; }
  }
  if (t) siteState.title = t;
  siteState.url = url;
  sendSiteEvent({ type: 'nav', url, title: siteState.title || '' });
  runUi('window.LS_ANDROID_SITE_STATE&&window.LS_ANDROID_SITE_STATE(' +
    JSON.stringify(url) + ',' + JSON.stringify(siteState.title || '') + ')');
}

function applySiteBounds() {
  if (!siteView || !win || win.isDestroyed()) return;
  if (!siteVisible || !siteSlot || siteSlot.width < 2 || siteSlot.height < 2) {
    detachSiteView();
    return;
  }
  try { siteView.setBounds(siteSlot); } catch (e) {}
  if (!siteAttached) {
    try { win.contentView.addChildView(siteView); siteAttached = true; } catch (e) {}
  }
}

function detachSiteView() {
  if (!siteAttached || !win || win.isDestroyed()) { siteAttached = false; return; }
  try { win.contentView.removeChildView(siteView); } catch (e) {}
  siteAttached = false;
}

function showSite(url, title) {
  if (!isHttpUrl(url) || !siteView || !win) return;
  url = String(url).slice(0, 4000);
  siteState = { url, title: title || '' };
  siteBookmarked = false;
  siteVisible = true;
  sendSiteEvent({ type: 'show', url, title: title || hostOf(url), bookmark: false, loading: true });
  try {
    const wc = siteView.webContents;
    if (wc.navigationHistory) wc.navigationHistory.clear();
    wc.loadURL(url).catch(() => {});
  } catch (e) {}
  applySiteBounds();
}

function closeSite(notifyJs, exit) {
  if (!siteView) return;
  const wasVisible = siteVisible;
  siteVisible = false;
  detachSiteView();
  try {
    const wc = siteView.webContents;
    if (!wc.isDestroyed()) {
      wc.stop();
      if (wc.navigationHistory) wc.navigationHistory.clear();
      wc.loadURL('about:blank').catch(() => {});
      /* после закрытия окна сайта история не должна возвращать к about:blank */
      wc.once('did-finish-load', () => {
        if (siteVisible || wc.isDestroyed()) return;
        try { if (wc.navigationHistory) wc.navigationHistory.clear(); } catch (e) {}
      });
    }
  } catch (e) {}
  sendSiteEvent({ type: 'hide' });
  if (notifyJs && wasVisible) {
    runUi('window.LS_ANDROID_SITE_CLOSED&&window.LS_ANDROID_SITE_CLOSED(' + (exit ? 'true' : 'false') + ')');
  }
}

function siteBackAction() {
  if (canSiteGoBack()) siteGoBack();
  else closeSite(true, false);
}


/* ---------- ОКНО ИНТЕРФЕЙСА ---------- */

function injectOverlay() {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  try { wc.insertCSS(OVERLAY_CSS).catch(() => {}); } catch (e) {}
  try { wc.executeJavaScript(OVERLAY_JS, true).catch(() => {}); } catch (e) {}
}

function notifyDefaultState() {
  if (!pageReady) return;
  const on = defaults.isDefaultBrowser();
  runUi('window.LS_ANDROID_DEFAULT_STATE&&window.LS_ANDROID_DEFAULT_STATE(' + (on ? 'true' : 'false') + ')');
}

function requestDefaultBrowser() {
  defaults.registerDefaultBrowser();
  defaults.openDefaultAppsSettings();
  notifyDefaultState();
}

function focusMainWindow() {
  if (!win || win.isDestroyed()) return;
  try {
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  } catch (e) {}
}

function createWindow() {
  pageReady = false;
  win = new BrowserWindow({
    width: 960,
    height: 840,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: BG,
    title: 'LoliSer',
    icon: ICON_PATH,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    if (win && !win.isDestroyed()) win.show();
  });
  win.on('focus', () => { if (pageReady) notifyDefaultState(); });
  win.on('closed', () => {
    win = null;
    pageReady = false;
    siteVisible = false;
    siteAttached = false;
    siteSlot = null;
    pendingOpenUrl = null;
  });

  const wc = win.webContents;
  wc.on('dom-ready', injectOverlay);
  wc.on('will-navigate', (event, url) => {
    event.preventDefault();
    if (isHttpUrl(url)) handleIncomingUrl(url);
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) handleIncomingUrl(url);
    return { action: 'deny' };
  });

  win.loadURL(APP_URL).catch(() => {});
}

/* ---------- IPC: ИНТЕРФЕЙС ↔ ОБОЛОЧКА ---------- */

ipcMain.on('ls:ready', () => {
  pageReady = true;
  deliverPendingUrl();
  notifyDefaultState();
});

ipcMain.on('ls:exit', () => { app.quit(); });

ipcMain.on('ls:toast', (_event, text) => {
  const t = String(text || '').slice(0, 300);
  if (!t) return;
  sendToast(t, /закладк/i.test(t) ? 'bookmark' : 'check');
});

ipcMain.on('ls:open-url', (_event, url) => {
  if (!isHttpUrl(url)) return;
  shell.openExternal(String(url).slice(0, 4000)).catch(() => {});
});

ipcMain.on('ls:open-site', (_event, url, title) => {
  showSite(String(url || ''), String(title || '').slice(0, 300));
});

ipcMain.on('ls:close-site', () => { closeSite(false, false); });

ipcMain.on('ls:bookmark-state', (_event, on) => {
  siteBookmarked = !!on;
  if (siteVisible) sendSiteEvent({ type: 'bookmark', on: siteBookmarked });
});

ipcMain.on('ls:set-adblock', (_event, on) => { adBlockOn = !!on; });

ipcMain.on('ls:blocked-count', (event) => { event.returnValue = blockedCount; });

ipcMain.on('ls:is-default-browser', (event) => { event.returnValue = defaults.isDefaultBrowser(); });

ipcMain.on('ls:request-default-browser', () => { requestDefaultBrowser(); });

ipcMain.on('ls:site-slot', (_event, rect) => {
  if (!rect || typeof rect !== 'object') return;
  siteSlot = {
    x: Math.round(Number(rect.x) || 0),
    y: Math.round(Number(rect.y) || 0),
    width: Math.round(Number(rect.width) || 0),
    height: Math.round(Number(rect.height) || 0),
  };
  applySiteBounds();
});

ipcMain.on('ls:site-back', () => { siteBackAction(); });

ipcMain.on('ls:site-reload', () => {
  if (!siteVisible || !siteView) return;
  try { siteView.webContents.reload(); } catch (e) {}
});

ipcMain.on('ls:site-close', () => { closeSite(true, true); });

/* ---------- ЗАПУСК ---------- */

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const u = pickUrlArg(argv);
    if (u) handleIncomingUrl(u);
    else focusMainWindow();
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleIncomingUrl(url);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else focusMainWindow();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('app.loliser.browser');
    Menu.setApplicationMenu(null);
    setupSiteSession();
    protocol.handle(SCHEME, (request) => serve.handleRequest(request, ROOT)
      .catch(() => new Response('Ошибка', { status: 500 })));
    createSiteView();
    createWindow();
    const initial = pickUrlArg(process.argv);
    if (initial) handleIncomingUrl(initial);
  });
}
