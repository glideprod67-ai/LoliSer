/* LoliSer — мост между интерфейсом и Electron (аналог Android Bridge) */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const siteListeners = new Set();
let siteShown = null; /* { url, title, bookmark, loading } или null, если окно сайта скрыто */

ipcRenderer.on('ls:site-event', (_event, ev) => {
  if (ev && ev.type) {
    if (ev.type === 'show') {
      siteShown = {
        url: String(ev.url || ''),
        title: String(ev.title || ''),
        bookmark: !!ev.bookmark,
        loading: !!ev.loading,
      };
    } else if (ev.type === 'hide') {
      siteShown = null;
    } else if (siteShown) {
      if (ev.type === 'nav') {
        if (ev.url) siteShown.url = String(ev.url);
        if (ev.title) siteShown.title = String(ev.title);
      } else if (ev.type === 'bookmark') {
        siteShown.bookmark = !!ev.on;
      } else if (ev.type === 'loading') {
        siteShown.loading = !!ev.on;
      }
    }
  }
  for (const fn of siteListeners) {
    try { fn(ev); } catch (e) {}
  }
});

function str(v) { return v == null ? '' : String(v); }

contextBridge.exposeInMainWorld('LoliSerApp', {
  isDesktop: true,

  /* Общие методы, как в Android-версии */
  ready: () => ipcRenderer.send('ls:ready'),
  exit: () => ipcRenderer.send('ls:exit'),
  toast: (text) => ipcRenderer.send('ls:toast', str(text)),
  openUrl: (url) => ipcRenderer.send('ls:open-url', str(url)),
  openSite: (url, title) => ipcRenderer.send('ls:open-site', str(url), str(title)),
  closeSite: () => ipcRenderer.send('ls:close-site'),
  bookmarkState: (on) => ipcRenderer.send('ls:bookmark-state', !!on),
  setAdBlock: (on) => ipcRenderer.send('ls:set-adblock', !!on),
  getBlockedCount: () => Number(ipcRenderer.sendSync('ls:blocked-count')) || 0,
  isDefaultBrowser: () => !!ipcRenderer.sendSync('ls:is-default-browser'),
  requestDefaultBrowser: () => ipcRenderer.send('ls:request-default-browser'),

  /* Окно оригинального сайта */
  onSiteEvent: (cb) => {
    if (typeof cb !== 'function') return () => {};
    siteListeners.add(cb);
    /* Догоняем состояние, если событие show пришло до загрузки накладного слоя */
    if (siteShown) {
      const s = siteShown;
      try { cb({ type: 'show', url: s.url, title: s.title, bookmark: s.bookmark, loading: s.loading }); } catch (e) {}
    }
    return () => { siteListeners.delete(cb); };
  },
  setSiteSlot: (rect) => {
    if (!rect) return;
    ipcRenderer.send('ls:site-slot', {
      x: Number(rect.x) || 0, y: Number(rect.y) || 0,
      width: Number(rect.width) || 0, height: Number(rect.height) || 0,
    });
  },
  siteBack: () => ipcRenderer.send('ls:site-back'),
  siteReload: () => ipcRenderer.send('ls:site-reload'),
  siteClose: () => ipcRenderer.send('ls:site-close'),
});
