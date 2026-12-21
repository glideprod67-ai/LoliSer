/* LoliSer — логика приложения */
(function () {
  'use strict';
  var D = window.LS_DATA, P = window.LS_PAGES;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  var docEl = document.documentElement, app = $('#app');
  function icon(n, cls) { return P.icon(n, cls); }
  function esc(s) { return P.esc(s); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function clock() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (e) { return ''; } }

  /* ---------- STATE ---------- */
  function defaultState() {
    return {
      v: 2,
      tabs: [
        { id: 't1', stack: [{ type: 'chat', prefill: '' }], idx: 0, chat: [] },
        { id: 't2', stack: [{ type: 'search', query: 'Что такое Tor и как он работает', cat: 'all' }], idx: 0, chat: [] }
      ],
      activeTabId: 't1', nextTab: 3,
      history: [], bookmarks: {},
      shield: { toggles: { track: true, ads: true, cookies: true, fp: true, dns: true }, paused: false, location: 0, log: clone(D.initialLog) },
      stats: { trackers: 47, ads: 128, cookies: 36 },
      settings: { animations: true, tabBadge: true, autoClear: true, hideStats: false }
    };
  }
  var state = defaultState();
  function save() { try { localStorage.setItem(D.STORAGE_KEY, JSON.stringify(state)); } catch (e) {} }

  function cleanView(v) {
    if (!v || typeof v !== 'object') return null;
    if (v.type === 'search') return { type: 'search', query: String(v.query || '').slice(0, 200), cat: v.cat === 'images' ? 'images' : 'all' };
    if (v.type === 'chat') return { type: 'chat', prefill: String(v.prefill || '').slice(0, 300) };
    if (v.type === 'site') {
      var url = String(v.url || '').trim();
      if (!/^https?:\/\//i.test(url)) return null;
      var out = { type: 'site', url: url.slice(0, 2000) };
      if (v.title) out.title = String(v.title).slice(0, 160);
      if (v.domain) out.domain = String(v.domain).slice(0, 120);
      return out;
    }
    return null;
  }
  function load() {
    try {
      var raw = localStorage.getItem(D.STORAGE_KEY); if (!raw) return;
      var s = JSON.parse(raw); if (!s || s.v !== 2) return;
      var base = defaultState();
      state = base;
      if (Array.isArray(s.tabs)) {
        var tabs = [];
        s.tabs.forEach(function (t) {
          if (!t || !Array.isArray(t.stack)) return;
          var stack = [];
          t.stack.forEach(function (v) { var cv = cleanView(v); if (cv) stack.push(cv); });
          if (!stack.length) return;
          tabs.push({ id: String(t.id || ('t' + (base.nextTab++))), stack: stack, idx: Math.max(0, Math.min(stack.length - 1, t.idx | 0)), chat: Array.isArray(t.chat) ? t.chat.filter(function (m) { return m && (m.who === 'user' || m.who === 'bot') && m.text; }).slice(-60) : [] });
        });
        state.tabs = tabs;
      }
      state.tabs.forEach(function (t) { if (!Array.isArray(t.chat)) t.chat = []; });
      if (activeTabIdOk(s.activeTabId)) state.activeTabId = s.activeTabId;
      else state.activeTabId = state.tabs.length ? state.tabs[0].id : null;
      state.nextTab = Math.max(3, s.nextTab | 0);
      if (Array.isArray(s.history)) {
        state.history = [];
        s.history.forEach(function (h) {
          if (!h) return;
          var cv = cleanView(h.view);
          if (!cv) return;
          state.history.push({ title: String(h.title || '').slice(0, 160), domain: String(h.domain || '').slice(0, 120), emoji: String(h.emoji || '🔎').slice(0, 4), bg: String(h.bg || 'bg-3').slice(0, 12), view: cv, time: String(h.time || '').slice(0, 12) });
        });
        if (state.history.length > 40) state.history = state.history.slice(-40);
      }
      if (s.bookmarks && typeof s.bookmarks === 'object') {
        Object.keys(s.bookmarks).forEach(function (k) {
          if (k.indexOf('site:') !== 0) return;
          var b = s.bookmarks[k], v = b && cleanView(b.view);
          if (!b || !v || v.type !== 'site') return;
          state.bookmarks[k] = { title: String(b.title || hostOf(v.url) || v.url).slice(0, 160), emoji: '🌐', bg: String(b.bg || 'bg-3').slice(0, 12), domain: String(b.domain || hostOf(v.url)).slice(0, 120), view: v };
        });
      }
      if (s.shield && typeof s.shield === 'object') {
        state.shield.paused = !!s.shield.paused;
        state.shield.location = Math.abs(s.shield.location | 0) % D.locations.length;
        if (s.shield.toggles) D.shieldToggles.forEach(function (t) { if (typeof s.shield.toggles[t.id] === 'boolean') state.shield.toggles[t.id] = s.shield.toggles[t.id]; });
        if (Array.isArray(s.shield.log)) state.shield.log = s.shield.log.slice(0, 14);
      }
      if (s.stats) ['trackers', 'ads', 'cookies'].forEach(function (k) { if (typeof s.stats[k] === 'number') state.stats[k] = s.stats[k]; });
      if (s.settings) Object.keys(base.settings).forEach(function (k) { if (typeof s.settings[k] === typeof base.settings[k]) state.settings[k] = s.settings[k]; });
      if (!state.tabs.length) state.activeTabId = null;
    } catch (e) { state = defaultState(); }
  }
  function activeTabIdOk(id) { return state.tabs.some(function (t) { return t.id === id; }); }
  function activeTab() { for (var i = 0; i < state.tabs.length; i++) if (state.tabs[i].id === state.activeTabId) return state.tabs[i]; return null; }
  function tabById(id) { for (var i = 0; i < state.tabs.length; i++) if (state.tabs[i].id === id) return state.tabs[i]; return null; }
  function curView(tab) { return tab ? tab.stack[tab.idx] : null; }

  /* ---------- VIEWS & META ---------- */
  function metaOf(view) {
    var s = D.sites;
    view = view || { type: 'search', query: '' };
    if (view.type === 'chat') {
      return { title: 'LoliChat — Loline', short: 'LoliChat', domain: s.chat.domain, cover: s.chat.cover, emoji: '💬', fav: 'chat', bg: 'bg-3' };
    }
    if (view.type === 'site') {
      var host = hostOf(view.url) || view.domain || 'site';
      var title = view.title || host || 'Страница';
      return { title: title, short: host, domain: host, cover: 'cover-site', emoji: '🌐', fav: 'globe', bg: 'bg-6' };
    }
    return { title: view.query || 'LoliSer Поиск', short: 'LoliSer Поиск', domain: s.search.domain, cover: s.search.cover, emoji: '🔎', fav: 'search', bg: 'bg-3' };
  }
  function htmlFor(view, tab) {
    if (view.type === 'chat') return P.chatPage(tab);
    if (view.type === 'site') return P.sitePage(view, {});
    return P.searchPage(view);
  }

  /* ---------- REFS ---------- */
  var browserEl = $('#browserView'), contentEl = $('#browserContent'), toastWrap = $('#toastWrap');
  var sheetEl = $('#sheet'), sheetBackdrop = $('#sheetBackdrop');
  var homeInput = $('#searchInput'), suggestPanel = $('#suggestPanel');
  var currentScreen = 'home';

  /* ---------- TOAST ---------- */
  function toast(text, ic) {
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<span class="toast-ic">' + icon(ic || 'check') + '</span><span>' + esc(text) + '</span>';
    toastWrap.appendChild(el);
    while (toastWrap.children.length > 3) toastWrap.removeChild(toastWrap.firstChild);
    setTimeout(function () { el.classList.add('is-out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320); }, 2100);
  }
  function bump(el) { if (!el) return; el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump'); }

  /* ---------- SPLASH ---------- */
  var splashDone = false;
  function finishSplash() {
    if (splashDone) return; splashDone = true;
    var splash = $('#splash');
    splash.classList.add('is-leaving');
    setTimeout(function () { splash.classList.add('is-hidden'); }, 700);
    app.classList.add('is-ready'); app.setAttribute('aria-hidden', 'false');
    setTimeout(replayReveal, 140);
  }
  function runSplash() {
    var bar = $('#splashBar'), pct = $('#splashPercent'), status = $('#splashStatus'), stars = $('#splashStars');
    var statuses = ['Запуск защищённого ядра…', 'Шифруем соединение…', 'Готовим ИИ-движок…', 'Проверяем трекеры…', 'Почти готово…'];
    var frag = '';
    for (var i = 0; i < 46; i++) {
      var sz = (Math.random() * 2 + 1).toFixed(1);
      frag += '<span class="star" style="left:' + (Math.random() * 100).toFixed(1) + '%;top:' + (Math.random() * 100).toFixed(1) + '%;width:' + sz + 'px;height:' + sz + 'px;--dur:' + (1.8 + Math.random() * 2.6).toFixed(2) + 's;--delay:' + (Math.random() * -3).toFixed(2) + 's;opacity:' + (0.15 + Math.random() * 0.6).toFixed(2) + '"></span>';
    }
    stars.innerHTML = frag;
    $('#skipIntro').addEventListener('click', finishSplash);
    var AI = window.LS_AI;
    var aiP = AI && typeof AI.prepare === 'function' ? Promise.resolve(AI.prepare()).then(function () {}, function () {}) : Promise.resolve();
    if (/[?&]skipintro=1/.test(location.search)) { finishSplash(); bar.style.width = '100%'; pct.textContent = '100%'; return; }
    var start = performance.now(), dur = 2400, si = -1, progressDone = false, aiDone = false, finishing = false;
    function setPct(p) { p = Math.max(0, Math.min(94, Math.round(p))); bar.style.width = p + '%'; pct.textContent = p + '%'; }
    function maybeFinish() {
      if (finishing || !aiDone || !progressDone || splashDone) return;
      finishing = true;
      bar.style.width = '100%'; pct.textContent = '100%';
      status.textContent = 'ИИ готов · можно всё';
      setTimeout(finishSplash, 260);
    }
    function tick(now) {
      if (splashDone) return;
      var t = Math.min(1, (now - start) / dur), p = (1 - Math.pow(1 - t, 2.2)) * 94;
      setPct(p);
      var idx = Math.min(statuses.length - 1, Math.floor(t * statuses.length));
      if (idx !== si) { si = idx; status.textContent = statuses[idx]; }
      if (t < 1) { requestAnimationFrame(tick); return; }
      progressDone = true; setPct(94);
      status.textContent = 'Готовим ИИ-движок…';
      var settled = false;
      function ready() { if (settled) return; settled = true; aiDone = true; maybeFinish(); }
      aiP.then(ready, ready);
      setTimeout(ready, 1600);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- SCREENS ---------- */
  function setScreen(name) {
    if (!name || !$('#screen-' + name)) name = 'home';
    currentScreen = name;
    $$('.screen').forEach(function (s) { s.classList.toggle('is-active', s.getAttribute('data-screen') === name); });
    $$('.nav-item[data-nav]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-nav') === name); });
    if (name === 'tabs') renderTabsUI();
    if (name === 'shield') renderShield();
    if (name === 'home') { renderHome(); var hs = $('#homeScroll'); if (hs) hs.scrollTop = 0; replayReveal(); }
  }
  function replayReveal() {
    $$('#screen-home .reveal').forEach(function (el) { el.classList.remove('reveal'); void el.offsetWidth; el.classList.add('reveal'); });
  }
  function renderHome() { renderRecent(); renderHomeBookmarks(); renderShield(); }

  /* ---------- TABS UI ---------- */
  var prevCount = -1;
  function updateBadges(changed) {
    var n = state.tabs.length;
    ['#navTabsBadge', '#brTabsCount', '#brTabsCountBottom'].forEach(function (sel) { var el = $(sel); if (el) el.textContent = n; });
    var nb = $('#navTabsBadge');
    if (nb) nb.classList.toggle('is-hidden', !state.settings.tabBadge || n === 0);
    if (changed && prevCount >= 0 && n !== prevCount && nb) bump(nb);
    prevCount = n;
  }
  function renderTabsUI(changed) {
    var grid = $('#tabsGrid'), n = state.tabs.length;
    if (grid) {
      grid.innerHTML = state.tabs.map(function (t, i) {
        var m = metaOf(curView(t));
        return '<div class="tab-card' + (t.id === state.activeTabId ? ' is-current' : '') + '" role="button" tabindex="0" data-open-tab="' + t.id + '" style="animation-delay:' + (i * 45) + 'ms">' +
          '<div class="tab-cover ' + m.cover + '"><span class="tc-emoji">' + m.emoji + '</span><span class="tc-site">' + icon(m.fav) + esc(m.short) + '</span></div>' +
          '<button class="tab-close" type="button" data-close-tab="' + t.id + '" aria-label="Закрыть вкладку">' + icon('x') + '</button>' +
          '<div class="tab-body"><b>' + esc(m.title) + '</b><span class="tab-domain">' + icon('lock') + esc(m.domain) + '</span></div></div>';
      }).join('');
    }
    var te = $('#tabsEmpty'); if (te) te.hidden = n > 0;
    var tc = $('#tabsCountBadge'); if (tc) tc.textContent = n;
    updateBadges(changed);
  }

  /* ---------- BROWSER ---------- */
  var loadToken = 0, loadTimers = [], siteSeq = 0;
  function clearLoadTimers() { loadTimers.forEach(clearTimeout); loadTimers = []; }
  function browserOpen() { return browserEl.classList.contains('is-open'); }
  function updateBrowserButtons() {
    var tab = activeTab();
    var canFwd = !!tab && tab.idx < tab.stack.length - 1;
    var fwd = $('#brForward');
    if (fwd) { fwd.disabled = !canFwd; fwd.classList.toggle('is-off', !canFwd); }
  }
  function paint(tab, view) {
    if (!view) view = { type: 'search', query: '', cat: 'all' };
    if (view.type === 'site') {
      contentEl.innerHTML = P.siteLoading(view.url);
      syncView(view);
      contentEl.scrollTop = 0;
      initSite(tab, view);
      return;
    }
    contentEl.innerHTML = htmlFor(view, tab);
    syncView(view);
    contentEl.scrollTop = 0;
    if (view.type === 'chat') initChat(tab, view);
    else if (view.type === 'search') initSearch(tab, view);
  }
  function nativeSite() { try { return !!(window.LoliSerApp && typeof window.LoliSerApp.openSite === 'function'); } catch (e) { return false; } }
  function notifyNativeBookmark(view) {
    try {
      if (view && window.LoliSerApp && typeof window.LoliSerApp.bookmarkState === 'function') {
        window.LoliSerApp.bookmarkState(!!state.bookmarks['site:' + view.url]);
      }
    } catch (e) {}
  }
  function initSite(tab, view) {
    var seq = ++siteSeq, url = view.url;
    if (nativeSite()) {
      contentEl.innerHTML = P.siteNative(view);
      syncView(view);
      contentEl.scrollTop = 0;
      try { window.LoliSerApp.openSite(url, view.title || hostOf(url) || ''); } catch (e) {}
      notifyNativeBookmark(view);
      return;
    }
    var R = window.LS_READER;
    if (!R || typeof R.load !== 'function') {
      contentEl.innerHTML = P.siteError(url, 'Читалка недоступна. Проверь подключение.');
      syncView(view);
      return;
    }
    R.load(url).then(function (data) {
      if (seq !== siteSeq) return;
      if (activeTab() !== tab || curView(tab) !== view) return;
      if (!data || !data.ok) {
        var failUrl = (data && data.finalUrl) || url;
        view.url = failUrl; view.domain = hostOf(failUrl) || view.domain;
        contentEl.innerHTML = P.siteError(failUrl, (data && data.error) || 'Не удалось открыть страницу.');
        syncView(view);
        return;
      }
      var finalUrl = data.url || url;
      view.url = finalUrl;
      view.title = data.title;
      view.site = data.site;
      view.domain = data.host || view.domain || hostOf(finalUrl);
      contentEl.innerHTML = P.sitePage(view, data);
      syncView(view);
      updateBrowserButtons();
      var m = metaOf(view);
      var ud = $('#urlDomain'); if (ud) ud.textContent = m.domain;
      for (var i = state.history.length - 1; i >= 0; i--) {
        var h = state.history[i];
        if (h && h.view && h.view.type === 'site' && (h.view.url === url || h.view.url === finalUrl)) {
          h.title = m.title; h.domain = m.domain; h.view.url = finalUrl; h.view.title = m.title; h.view.domain = view.domain;
          break;
        }
      }
      save(); renderHome(); renderTabsUI(false);
    });
  }
  function showTab(tab, animate) {
    if (!tab) return;
    state.activeTabId = tab.id;
    var view = curView(tab); if (!view) { view = { type: 'search', query: '', cat: 'all' }; tab.stack = [view]; tab.idx = 0; }
    var m = metaOf(view);
    browserEl.classList.add('is-open'); browserEl.setAttribute('aria-hidden', 'false');
    toastWrap.classList.add('is-raised');
    closeSheet();
    var ud = $('#urlDomain'); if (ud) ud.textContent = m.domain;
    clearLoadTimers(); var token = ++loadToken;
    var bar = $('#loadBar'), fill = $('#loadBarFill');
    if (animate === false) {
      if (bar) bar.classList.remove('is-loading', 'is-done');
      if (fill) fill.style.width = '0%';
      paint(tab, view);
    } else {
      contentEl.innerHTML = P.skeleton(m.domain);
      contentEl.scrollTop = 0;
      if (bar) { bar.classList.remove('is-done'); bar.classList.add('is-loading'); }
      if (fill) fill.style.width = '0%';
      requestAnimationFrame(function () { if (token === loadToken && fill) fill.style.width = '70%'; });
      loadTimers.push(setTimeout(function () { if (token !== loadToken) return; if (fill) fill.style.width = '100%'; paint(tab, view); }, 430));
      loadTimers.push(setTimeout(function () {
        if (token !== loadToken) return; if (bar) bar.classList.add('is-done');
        loadTimers.push(setTimeout(function () { if (token === loadToken) { if (bar) bar.classList.remove('is-loading', 'is-done'); if (fill) fill.style.width = '0%'; } }, 420));
      }, 620));
    }
    updateBrowserButtons();
    save();
    renderHome(); renderTabsUI(true);
  }
  function pushHistory(view) {
    var m = metaOf(view), hv = clone(view);
    if (hv.type === 'chat') hv.prefill = '';
    state.history.push({ title: m.title, domain: m.domain, emoji: m.emoji, bg: m.bg, view: hv, time: clock() });
    if (state.history.length > 40) state.history.shift();
  }
  function createTabModel(view) { return { id: 't' + (state.nextTab++), stack: [view], idx: 0, chat: [] }; }

  function openView(view, opts) {
    opts = opts || {};
    view = cleanView(view);
    if (!view) return;
    var tab = opts.tab || activeTab();
    if (!tab) {
      tab = createTabModel(view);
      state.tabs.push(tab); state.activeTabId = tab.id;
    } else if (opts.reset) {
      tab.stack = [view]; tab.idx = 0;
    } else {
      tab.stack = tab.stack.slice(0, tab.idx + 1); tab.stack.push(view); tab.idx = tab.stack.length - 1;
    }
    if (!opts.noHistory) pushHistory(view);
    showTab(tab, opts.animate !== false);
  }
  function openChat() {
    closeSuggest();
    var found = null, ci = -1;
    for (var i = 0; i < state.tabs.length; i++) {
      var st = state.tabs[i].stack;
      for (var j = st.length - 1; j >= 0; j--) {
        if (st[j] && st[j].type === 'chat') { found = state.tabs[i]; ci = j; break; }
      }
      if (found) break;
    }
    if (found) {
      found.idx = ci;
      showTab(found, true);
    } else {
      openView({ type: 'chat', prefill: '' });
    }
  }
  function askAi(q) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (!q) return;
    closeSuggest();
    openView({ type: 'chat', prefill: q.slice(0, 300) });
  }
  function goStep(d) {
    var tab = activeTab(); if (!tab) return;
    var ni = tab.idx + d; if (ni < 0 || ni >= tab.stack.length) return;
    tab.idx = ni; showTab(tab, true);
  }
  function browserBack() { var tab = activeTab(); if (tab && tab.idx > 0) goStep(-1); else closeBrowser(); }
  function closeBrowser() {
    if (!browserOpen()) return;
    clearLoadTimers(); loadToken++; siteSeq++;
    browserEl.classList.remove('is-open'); browserEl.setAttribute('aria-hidden', 'true');
    toastWrap.classList.remove('is-raised');
    closeSheet();
    save(); renderHome(); renderTabsUI(true);
  }
  function newTab(open) {
    var tab = createTabModel({ type: 'search', query: '', cat: 'all' });
    state.tabs.push(tab); state.activeTabId = tab.id;
    if (open === false) { save(); renderHome(); renderTabsUI(true); return tab; }
    showTab(tab, true);
    return tab;
  }
  function closeTab(id) {
    var idx = -1, inBrowser = browserOpen();
    state.tabs.forEach(function (t, i) { if (t.id === id) idx = i; });
    if (idx < 0) return;
    var tab = state.tabs[idx], wasActive = tab.id === state.activeTabId;
    state.tabs.splice(idx, 1);
    if (wasActive) {
      state.activeTabId = state.tabs.length ? state.tabs[Math.min(idx, state.tabs.length - 1)].id : null;
      if (inBrowser) {
        if (state.activeTabId) { showTab(activeTab(), true); return; }
        closeBrowser();
        save(); renderHome(); renderTabsUI(true);
        setScreen('tabs');
        toast('Вкладка закрыта. Следов не осталось', 'ghost');
        return;
      }
    }
    save(); renderHome(); renderTabsUI(true);
  }
  function closeAllTabs() {
    if (!state.tabs.length) { toast('Вкладок и так нет', 'info'); return; }
    state.tabs = []; state.activeTabId = null;
    var inBrowser = browserOpen();
    closeBrowser(); save(); renderHome(); renderTabsUI(true);
    if (inBrowser) setScreen('tabs');
    toast('Все вкладки закрыты. Следов не осталось', 'ghost');
  }

  /* ---------- HOME SEARCH ---------- */
  var suggestItems = [];
  function markMatch(text, q) {
    q = String(q || '').trim(); if (!q) return esc(text);
    var i = text.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }
  function closeSuggest() {
    suggestPanel.classList.remove('is-open');
    setTimeout(function () { if (!suggestPanel.classList.contains('is-open')) suggestPanel.innerHTML = ''; }, 260);
  }
  var sugTimer = null, sugSeq = 0;
  function renderSuggest(q, list) {
    suggestItems = list;
    suggestPanel.innerHTML = '<div class="suggest-inner"><div class="suggest-card">' + list.map(function (s, i) {
      return '<button class="suggest-item' + (i === 0 ? ' is-query' : '') + '" type="button" data-suggest="' + i + '"><span class="s-ic">' + icon(s.icon || 'search') + '</span><span class="s-text"><b>' + markMatch(s.q, q) + '</b><span>' + esc(s.sub) + '</span></span><span class="s-go">' + icon(s.raw ? 'arrow-right' : 'chevron-right') + '</span></button>';
    }).join('') + '</div></div>';
    suggestPanel.classList.add('is-open');
  }
  function openSuggest() {
    var q = homeInput.value.trim(); suggestItems = [];
    if (sugTimer) { clearTimeout(sugTimer); sugTimer = null; }
    var seq = ++sugSeq;
    if (!q) { closeSuggest(); return; }
    var low = q.toLowerCase();
    var list = [{ q: q, sub: 'Искать в LoliSer Поиск', icon: 'search', raw: true }];
    D.suggestions.forEach(function (s) { if (list.length < 6 && (s.q + ' ' + s.sub).toLowerCase().indexOf(low) >= 0) list.push(s); });
    if (list.length === 1) D.suggestions.forEach(function (s) { if (list.length < 4) list.push(s); });
    renderSuggest(q, list);
    if (!isOnlineSearch() || !window.LS_SEARCH || typeof window.LS_SEARCH.suggest !== 'function' || q.length < 2) return;
    sugTimer = setTimeout(function () {
      sugTimer = null;
      window.LS_SEARCH.suggest(q).then(function (arr) {
        if (seq !== sugSeq || homeInput.value.trim() !== q || !arr || !arr.length) return;
        var merged = [{ q: q, sub: 'Искать в LoliSer Поиск', icon: 'search', raw: true }], seen = {};
        seen[q.toLowerCase()] = 1;
        arr.forEach(function (s) { var k = String(s).toLowerCase(); if (merged.length < 7 && !seen[k]) { seen[k] = 1; merged.push({ q: s, sub: 'Поиск в интернете', icon: 'search' }); } });
        D.suggestions.forEach(function (s) { if (merged.length < 7 && (s.q + ' ' + s.sub).toLowerCase().indexOf(low) >= 0 && !seen[s.q.toLowerCase()]) { seen[s.q.toLowerCase()] = 1; merged.push(s); } });
        renderSuggest(q, merged);
      }, function () {});
    }, 160);
  }
  function normalizeUrlInput(raw) {
    var q = String(raw || '').trim();
    if (!q || /\s/.test(q)) return '';
    var explicit = /^https?:\/\//i.test(q);
    var cand = explicit ? q : 'https://' + q;
    var host = '', href = '';
    try { var u = new URL(cand); host = u.hostname.toLowerCase().replace(/^www\./, ''); href = u.href; } catch (e) { return ''; }
    if (!host) return '';
    if (host === 'loliser.app' || host === 'search.loliser.app' || host === 'start.loliser.app') return 'search:';
    if (host === 'chat.loliser.app') return 'chat:';
    if (!explicit) {
      var bare = q.split(/[\/?#]/)[0].toLowerCase().replace(/^www\./, '');
      if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(app|ru|com|org|net|io|dev|me|tv|info|pro|site|online|ai|su|by|kz|ua|xyz|co|edu|gov|club|tech|blog)$/.test(bare)) return '';
    }
    return href;
  }
  function routeHomeSearch(raw) {
    var q = String(raw == null ? homeInput.value : raw).trim();
    if (!q) { homeInput.focus(); return; }
    closeSuggest(); homeInput.blur();
    var target = normalizeUrlInput(q);
    if (target === 'search:') { homeInput.value = ''; openView({ type: 'search', query: '', cat: 'all' }); return; }
    if (target === 'chat:') { homeInput.value = ''; openChat(); return; }
    if (target) { homeInput.value = ''; openView({ type: 'site', url: target }); return; }
    homeInput.value = '';
    openView({ type: 'search', query: q.replace(/\s+/g, ' '), cat: 'all' });
  }

  /* ---------- SHIELD ---------- */
  var CIRC_BIG = 326.73, lastBlocked = 0;
  function shieldScore() {
    var s = 0, on = 0;
    D.shieldToggles.forEach(function (t) { if (state.shield.toggles[t.id]) { s += t.weight; on++; } });
    return { score: s, on: on, total: D.shieldToggles.length };
  }
  function toggleRowHtml(t) {
    var on = !!state.shield.toggles[t.id];
    return '<div class="list-row toggle-row' + (on ? '' : ' is-off') + '" data-row="' + t.id + '"><span class="row-ic ' + t.color + '">' + icon(t.icon) + '</span><span class="row-text"><b>' + esc(t.title) + '</b><i>' + esc(t.desc) + '</i></span><label class="switch"><input type="checkbox" data-toggle-shield="' + t.id + '"' + (on ? ' checked' : '') + ' aria-label="' + esc(t.title) + '"><span class="switch-track"></span></label></div>';
  }
  function renderShieldToggles() {
    var box = $('#shieldToggles'); if (box) box.innerHTML = D.shieldToggles.map(toggleRowHtml).join('');
  }
  function relTime(t) { var m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'сейчас' : m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч'; }
  function renderLog() {
    var box = $('#shieldLog'); if (!box) return;
    box.innerHTML = state.shield.log.map(function (l) {
      return '<div class="log-row' + (state.shield.paused ? ' is-muted' : '') + '"><span class="log-ic">' + icon(l.icon) + '</span><span class="log-text"><b>' + esc(l.title) + '</b><span>' + esc(l.sub) + '</span></span><span class="log-time">' + esc(l.t ? relTime(l.t) : l.time) + '</span></div>';
    }).join('');
  }
  function addLog(e) {
    state.shield.log.unshift({ icon: e.icon || 'shield', title: e.title, sub: e.sub || 'loliser.app', t: e.t || Date.now() });
    if (state.shield.log.length > 12) state.shield.log.length = 12;
  }
  function syncShield() {
    var sc = shieldScore(), paused = state.shield.paused, loc = D.locations[state.shield.location] || D.locations[0];
    var score = paused ? 0 : sc.score;
    var fill = $('#shieldRingFill'); if (fill) fill.style.strokeDashoffset = (CIRC_BIG * (1 - score / 100)).toFixed(1);
    var rv = $('#shieldRingVal'); if (rv) rv.textContent = score + '%';
    var ht = $('#headShieldText'); if (ht) ht.textContent = paused ? 'Щит на паузе' : 'Щит активен';
    var pp = $('#shieldPagePillText'); if (pp) pp.textContent = paused ? 'На паузе' : 'Активен';
    var title = 'Ты под щитом', sub = 'Трафик зашифрован,<br>следы запутаны.';
    if (paused) { title = 'Щит на паузе'; sub = 'Защита отдыхает.<br>Трафик снова как есть.'; }
    else if (score <= 40) { title = 'Щит почти спит'; sub = 'Почти все модули<br>выключены — включи их.'; }
    else if (score < 100) { title = 'Щит ослаблен'; sub = 'Часть защиты выключена.<br>Верни все модули.'; }
    var st = $('#shieldScoreTitle'); if (st) st.textContent = title;
    var ss = $('#shieldScoreSub'); if (ss) ss.innerHTML = sub;
    var tn = $('#shieldTogglesNote'); if (tn) tn.textContent = sc.on + ' из ' + sc.total + ' включено';
    var stt = $('#shieldStatTrackers'); if (stt) stt.textContent = String(state.stats.trackers);
    var sta = $('#shieldStatAds'); if (sta) sta.textContent = String(state.stats.ads);
    var stc = $('#shieldStatCookies'); if (stc) stc.textContent = String(state.stats.cookies);
    var nf = $('#netFlag'); if (nf) nf.textContent = loc.flag;
    var nc = $('#netCity'); if (nc) nc.textContent = loc.city;
    var nco = $('#netCountry'); if (nco) nco.textContent = loc.country;
    var nip = $('#netIp'); if (nip) nip.textContent = loc.ip;
    var he = $('#heroEyebrow'); if (he) he.textContent = state.settings.hideStats ? 'Приватный браузер · счётчики скрыты' : 'Приватный браузер';
    var sab = $('#setAdBlock'); if (sab) sab.checked = !!state.shield.toggles.ads;
    notifyAdBlock();
    app.classList.toggle('is-paused', paused);
  }
  function notifyAdBlock() {
    var on = !!(state.shield.toggles.ads && !state.shield.paused);
    try { if (window.LoliSerApp && typeof window.LoliSerApp.setAdBlock === 'function') window.LoliSerApp.setAdBlock(on); } catch (e) {}
  }
  function nativeBlocked() {
    try {
      if (window.LoliSerApp && typeof window.LoliSerApp.getBlockedCount === 'function') return window.LoliSerApp.getBlockedCount() | 0;
    } catch (e) {}
    return -1;
  }
  function renderShield() { renderShieldToggles(); syncShield(); renderLog(); }

  function setPaused(val, silent) {
    state.shield.paused = !!val;
    addLog(state.shield.paused
      ? { icon: 'info', title: 'Щит поставлен на паузу', sub: 'Защита временно приостановлена' }
      : { icon: 'shield', title: 'Щит снова активен', sub: 'Все модули вернулись к работе' });
    save(); syncShield(); renderLog();
    if (!silent) toast(state.shield.paused ? 'Щит на паузе — трафик больше не прячется' : 'Щит снова защищает тебя', state.shield.paused ? 'info' : 'shield');
  }
  function onShieldToggle(input) {
    var id = input.getAttribute('data-toggle-shield');
    state.shield.toggles[id] = input.checked;
    var row = input.closest('.toggle-row'); if (row) row.classList.toggle('is-off', !input.checked);
    var t = D.shieldToggles.filter(function (x) { return x.id === id; })[0];
    save(); syncShield();
    if (t) toast(t.title + (input.checked ? ' — включено' : ' — выключено'), input.checked ? 'shield' : 'info');
  }
  function changeLocation() {
    var btn = $('#changeLocationBtn'), card = $('#netCard');
    if (btn) btn.classList.add('is-switching'); if (card) card.classList.add('is-switching');
    setTimeout(function () {
      state.shield.location = (state.shield.location + 1) % D.locations.length;
      var loc = D.locations[state.shield.location];
      addLog({ icon: 'globe', title: 'Подключение к ' + loc.country.split(' · ')[1], sub: 'WireGuard · ' + loc.city });
      save(); syncShield(); renderLog();
      if (btn) btn.classList.remove('is-switching'); if (card) card.classList.remove('is-switching');
      toast('Локация сменена: ' + loc.city + ' ' + loc.flag, 'globe');
    }, 320);
  }

  var LOG_POOL = [
    { need: 'track', mk: function (d) { return { icon: 'eye', title: 'Остановлено ' + (1 + Math.floor(Math.random() * 4)) + ' трекера', sub: d }; } },
    { need: 'ads', mk: function (d) { return { icon: 'shield', title: 'Заблокировано ' + (1 + Math.floor(Math.random() * 3)) + ' баннера', sub: d }; } },
    { need: 'cookies', mk: function () { return { icon: 'cookie', title: 'Удалено ' + (1 + Math.floor(Math.random() * 3)) + ' cookies', sub: 'После закрытия вкладки' }; } },
    { need: 'fp', mk: function (d) { return { icon: 'fingerprint', title: 'Отпечаток подменён', sub: 'Антиотпечаток · ' + d }; } },
    { need: 'dns', mk: function () { return { icon: 'lock', title: 'DNS-запрос зашифрован', sub: 'LoliDNS · без логов' }; } }
  ];
  function shieldHosts() {
    var out = [D.sites.search.domain, D.sites.chat.domain], seen = {};
    out.forEach(function (h) { seen[h] = 1; });
    state.history.slice(-10).forEach(function (h) {
      var d = h && h.domain ? String(h.domain).replace(/^www\./i, '') : '';
      if (d && !seen[d] && d.indexOf('.') > 0) { seen[d] = 1; out.push(d); }
    });
    return out;
  }
  function shieldTick() {
    if (state.shield.paused) return;
    var tg = state.shield.toggles, changed = false;
    if (tg.track) { state.stats.trackers += Math.floor(Math.random() * 3); changed = true; }
    if (tg.ads) {
      var nb = nativeBlocked();
      if (nb >= 0) {
        if (nb > lastBlocked) { state.stats.ads += nb - lastBlocked; changed = true; }
        lastBlocked = nb;
      } else { state.stats.ads += Math.floor(Math.random() * 4); changed = true; }
    }
    if (tg.cookies) { state.stats.cookies += Math.random() < 0.5 ? 1 : 0; changed = true; }
    if (!changed) return;
    if (Math.random() < 0.38) {
      var avail = LOG_POOL.filter(function (p) { return tg[p.need]; });
      if (avail.length) { var hosts = shieldHosts(); addLog(avail[Math.floor(Math.random() * avail.length)].mk(hosts[Math.floor(Math.random() * hosts.length)])); }
    }
    save(); syncShield(); renderLog();
  }

  /* ---------- SETTINGS ---------- */
  function applySettings() {
    var s = state.settings;
    docEl.classList.toggle('no-motion', !s.animations);
    var a = $('#setAnimations'); if (a) a.checked = !!s.animations;
    var b = $('#setTabBadge'); if (b) b.checked = !!s.tabBadge;
    var c = $('#setAutoClear'); if (c) c.checked = !!s.autoClear;
    var h = $('#setHideStats'); if (h) h.checked = !!s.hideStats;
    updateBadges(false); syncShield(); refreshDefaultBrowser();
  }
  function setSetting(key, val) { state.settings[key] = val; save(); applySettings(); }

  /* ---------- БРАУЗЕР ПО УМОЛЧАНИЮ (APK) ---------- */
  var lastDefaultOn = null;
  function nativeDefault() {
    try {
      if (window.LoliSerApp && typeof window.LoliSerApp.isDefaultBrowser === 'function') return !!window.LoliSerApp.isDefaultBrowser();
    } catch (e) {}
    return null;
  }
  function updateDefaultBrowserUI(on) {
    lastDefaultOn = !!on;
    var row = $('#rowDefaultBrowser'); if (!row) return;
    row.style.display = 'flex';
    var val = $('#defaultBrowserValue'), tag = $('#setDefaultBrowser');
    if (val) val.textContent = on ? 'LoliSer открывает ссылки из других приложений' : 'Нажми, чтобы открывать ссылки из других приложений';
    if (tag) { tag.textContent = on ? 'Выбран' : 'Выбрать'; tag.className = 'tag ' + (on ? 'tag-green' : 'tag-violet'); }
  }
  function refreshDefaultBrowser() {
    var on = nativeDefault();
    if (on === null) { var row = $('#rowDefaultBrowser'); if (row) row.style.display = 'none'; return; }
    updateDefaultBrowserUI(on);
  }
  function requestDefaultBrowser() {
    if (nativeDefault() === null) { toast('Доступно в приложении LoliSer для Android', 'info'); return; }
    if (nativeDefault()) { toast('LoliSer уже браузер по умолчанию', 'shield'); return; }
    try {
      if (window.LoliSerApp && typeof window.LoliSerApp.requestDefaultBrowser === 'function') window.LoliSerApp.requestDefaultBrowser();
    } catch (e) { toast('Не удалось открыть настройки Android', 'info'); }
  }

  /* ---------- SHEETS ---------- */
  function openSheet(title, sub, body) {
    var t = $('#sheetTitle'), s = $('#sheetSub'), b = $('#sheetBody');
    if (t) t.textContent = title; if (s) s.textContent = sub || '';
    if (b) { b.innerHTML = body; b.scrollTop = 0; }
    sheetBackdrop.classList.add('is-open'); sheetEl.classList.add('is-open'); sheetEl.setAttribute('aria-hidden', 'false');
  }
  function closeSheet() {
    if (!sheetEl.classList.contains('is-open')) return;
    sheetBackdrop.classList.remove('is-open'); sheetEl.classList.remove('is-open'); sheetEl.setAttribute('aria-hidden', 'true');
    sheetEl.style.transform = ''; sheetEl.classList.remove('is-dragging');
  }
  function openMenu() {
    var view = curView(activeTab()), m = metaOf(view);
    var bm = null, link = '';
    if (view && view.type === 'site' && view.url) {
      var key = 'site:' + view.url, title = view.title || hostOf(view.url) || m.title;
      bm = { raw: key + '|' + title, on: !!state.bookmarks[key] };
      link = view.url;
    }
    openSheet('Меню', m.domain, P.menuSheet(m.domain, bm, link));
  }
  function openHistory() { openSheet('История', 'Только в этой сессии', P.historySheet(state)); }
  function openBookmarks() { openSheet('Закладки', 'Сохранённые страницы', P.bookmarksSheet(state)); }
  function openProfile() { openSheet('Профиль', 'Гостевое пространство LoliSer', P.profileSheet(state)); }
  function openFeatures() { openSheet('Что умеет LoliSer', 'Поиск, читалка, ИИ-чат и приватность', P.featuresSheet()); }
  function openConfirmReset() {
    openSheet('Сбросить данные LoliSer?', 'Действие нельзя отменить',
      P.confirmSheet('Вкладки, история, закладки, настройки и щит вернутся к начальному состоянию.', 'Сбросить всё'));
  }
  function resetData() {
    state = defaultState(); save(); closeSheet(); closeBrowser();
    applySettings(); renderTabsUI(true); renderHome();
    setScreen('home'); replayReveal();
    toast('Данные LoliSer сброшены — как будто ничего и не было', 'refresh');
  }

  /* ---------- SHEET DRAG ---------- */
  function initSheetDrag() {
    var grab = $('#sheetGrab'), startY = 0, dy = 0, dragging = false;
    if (!grab) return;
    grab.addEventListener('pointerdown', function (e) {
      dragging = true; startY = e.clientY; dy = 0; sheetEl.classList.add('is-dragging');
      try { grab.setPointerCapture(e.pointerId); } catch (err) {}
    });
    grab.addEventListener('pointermove', function (e) {
      if (!dragging) return; dy = Math.max(0, e.clientY - startY);
      sheetEl.style.transform = 'translateY(' + dy + 'px)';
    });
    function end() {
      if (!dragging) return; dragging = false;
      sheetEl.classList.remove('is-dragging'); sheetEl.style.transform = '';
      if (dy > 90) closeSheet();
    }
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  }

  /* ---------- RECENT TABS & BOOKMARKS ON HOME ---------- */
  function renderRecent() {
    var box = $('#recentTabs');
    if (!box) return;
    if (!state.tabs.length) {
      box.innerHTML = '<button class="recent-empty" type="button" data-action="new-tab">' + icon('plus') + '<span>Открытых вкладок нет — открыть новую приватную</span></button>';
      return;
    }
    box.innerHTML = state.tabs.map(function (t) {
      var m = metaOf(curView(t));
      return '<button class="recent-card" type="button" data-open-tab="' + t.id + '">' +
        '<span class="recent-cover ' + m.cover + '"><span class="rc-fav">' + icon(m.fav) + '</span><span class="rc-lock">' + icon('lock') + 'щит</span><span class="rc-emoji">' + m.emoji + '</span></span>' +
        '<span class="recent-body"><b>' + esc(m.title) + '</b><span>' + esc(m.domain) + '</span></span></button>';
    }).join('');
  }
  function renderHomeBookmarks() {
    var box = $('#homeBookmarks');
    if (!box) return;
    var keys = Object.keys(state.bookmarks);
    if (!keys.length) {
      box.innerHTML = '<button class="recent-empty" type="button" data-action="sheet-bookmarks">' + icon('bookmark') + '<span>Закладок пока нет — сохрани первую страницу</span></button>';
      return;
    }
    box.innerHTML = keys.slice(-12).reverse().map(function (k) {
      var b = state.bookmarks[k];
      return '<button class="recent-card" type="button" data-open-bookmark="' + esc(k) + '">' +
        '<span class="recent-cover cover-site"><span class="rc-fav">' + icon('globe') + '</span><span class="rc-lock">' + icon('bookmark') + 'закладка</span><span class="rc-emoji">' + (b.emoji || '🌐') + '</span></span>' +
        '<span class="recent-body"><b>' + esc(b.title) + '</b><span>' + esc(b.domain) + '</span></span></button>';
    }).join('');
  }

  /* ---------- CHAT ---------- */
  function scrollChat() {
    if (!$('#chatMessages')) return;
    contentEl.scrollTop = contentEl.scrollHeight;
    requestAnimationFrame(function () { if ($('#chatMessages')) contentEl.scrollTop = contentEl.scrollHeight; });
  }
  function setChatBusy(tab, busy) {
    tab.chatBusy = !!busy;
    if (activeTab() !== tab) return;
    var form = $('#chatForm'), msgs = $('#chatMessages'); if (!form || !msgs) return;
    var input = $('#chatInput'), send = form.querySelector('.chat-send');
    if (input) input.disabled = !!busy;
    if (send) send.disabled = !!busy;
    var typing = $('#chatTyping');
    if (busy) { if (!typing) msgs.insertAdjacentHTML('beforeend', P.typingHtml); scrollChat(); }
    else if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
  }
  function sendChat(tab, raw) {
    var text = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!tab || !text || tab.chatBusy) return false;
    var um = { who: 'user', text: text.slice(0, 300), time: clock() };
    tab.chat.push(um);
    if (activeTab() === tab && $('#chatMessages')) $('#chatMessages').insertAdjacentHTML('beforeend', P.chatMsg(um));
    setChatBusy(tab, true);
    save();
    var AI = window.LS_AI;
    var answerP = AI && typeof AI.ask === 'function'
      ? Promise.resolve(AI.ask(text)).then(null, function () { return { text: 'Что-то пошло не так. Попробуй спросить ещё раз.' }; })
      : Promise.resolve({ text: 'ИИ-движок ещё не готов. Попробуй чуть позже.' });
    var minDelay = new Promise(function (resolve) { setTimeout(resolve, 420); });
    Promise.all([answerP, minDelay]).then(function (arr) {
      if (tabById(tab.id) !== tab) return;
      var ans = arr[0];
      if (typeof ans === 'string') ans = { text: ans };
      ans = ans || {};
      var btext = String(ans.text || '').trim() || 'Я пока не знаю, что ответить. Попробуй переформулировать вопрос.';
      var bm = { who: 'bot', text: btext, time: clock() };
      if (ans.sources && ans.sources.length) {
        var srcs = ans.sources.slice(0, 3).map(function (s) {
          return { title: String((s && s.title) || '').slice(0, 80), url: String((s && s.url) || '') };
        }).filter(function (s) { return /^https?:\/\//i.test(s.url); });
        if (srcs.length) bm.sources = srcs;
      }
      tab.chat.push(bm);
      if (tab.chat.length > 60) tab.chat = tab.chat.slice(-60);
      tab.chatBusy = false;
      save();
      if (activeTab() === tab && $('#chatMessages')) {
        var typing = $('#chatTyping'); if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
        $('#chatMessages').insertAdjacentHTML('beforeend', P.chatMsg(bm));
        var form = $('#chatForm');
        if (form) {
          var send = form.querySelector('.chat-send'); if (send) send.disabled = false;
          var inp = $('#chatInput'); if (inp) inp.disabled = false;
        }
        scrollChat();
      }
      renderTabsUI(false);
    });
    return true;
  }
  function initChat(tab, view) {
    scrollChat();
    if (tab.chatBusy) {
      var form = $('#chatForm'), msgs = $('#chatMessages');
      if (form && msgs) {
        var inp = $('#chatInput'), send = form.querySelector('.chat-send');
        if (inp) inp.disabled = true; if (send) send.disabled = true;
        if (!$('#chatTyping')) msgs.insertAdjacentHTML('beforeend', P.typingHtml);
      }
    }
    if (view.prefill) {
      var q = view.prefill; view.prefill = '';
      sendChat(tab, q);
    }
  }

  /* ---------- VIEW HELPERS ---------- */
  function syncView(view) {
    if (!view || view.type !== 'site') return;
    var key = 'site:' + view.url, on = !!state.bookmarks[key];
    $$('[data-toggle-bookmark]', contentEl).forEach(function (btn) {
      var raw = btn.getAttribute('data-toggle-bookmark') || '', i = raw.indexOf('|'), k = i >= 0 ? raw.slice(0, i) : raw;
      if (k !== key) return;
      btn.classList.toggle('is-bookmarked', on);
      var label = btn.querySelector('[data-bm-label]'); if (label) label.textContent = on ? 'В закладках' : 'В закладки';
      btn.setAttribute('aria-label', on ? 'В закладках' : 'В закладки');
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) { navigator.clipboard.writeText(text).catch(function () {}); return; }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    } catch (e) {}
  }
  function toggleBookmark(el) {
    var raw = el.getAttribute('data-toggle-bookmark') || '', i = raw.indexOf('|');
    var key = i >= 0 ? raw.slice(0, i) : raw, title = i >= 0 ? raw.slice(i + 1) : '';
    if (key.indexOf('site:') !== 0) return;
    var url = key.slice(5);
    if (!/^https?:\/\//i.test(url)) return;
    var on = !state.bookmarks[key];
    if (on) {
      var host = hostOf(url) || 'site';
      state.bookmarks[key] = { title: title || host, emoji: '🌐', bg: 'bg-3', domain: host, view: { type: 'site', url: url, title: title || host } };
    } else delete state.bookmarks[key];
    $$('[data-toggle-bookmark]').forEach(function (btn) {
      var r = btn.getAttribute('data-toggle-bookmark') || '', j = r.indexOf('|'), k = j >= 0 ? r.slice(0, j) : r;
      if (k !== key) return;
      btn.classList.toggle('is-bookmarked', on);
      var label = btn.querySelector('[data-bm-label]'); if (label) label.textContent = on ? 'В закладках' : 'В закладки';
      btn.setAttribute('aria-label', on ? 'В закладках' : 'В закладки');
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    bump(el); save(); renderHomeBookmarks();
    toast(on ? 'Добавлено в закладки' : 'Удалено из закладок', on ? 'bookmark' : 'trash');
  }

  /* ---------- CLICK HANDLERS (actions) ---------- */
  function reloadPage() {
    closeSheet();
    var tab = activeTab(); if (!tab) return;
    var v = curView(tab);
    if (v && v.type === 'site' && window.LS_READER && typeof window.LS_READER.clear === 'function') window.LS_READER.clear(v.url);
    if (v && v.type === 'chat') v.prefill = '';
    showTab(tab, true);
    toast(v && v.type === 'site' ? 'Загружаем страницу заново' : 'Страница обновлена', 'refresh');
  }
  function handleAction(el) {
    var act = el.getAttribute('data-action'), tab, only;
    switch (act) {
      case 'open-chat': openChat(); break;
      case 'profile': openProfile(); break;
      case 'features': openFeatures(); break;
      case 'default-browser': requestDefaultBrowser(); break;
      case 'new-tab': closeSuggest(); newTab(true); break;
      case 'new-tab-from-browser': closeSheet(); newTab(true); break;
      case 'reload-page': reloadPage(); break;
      case 'browser-home': closeSheet(); closeBrowser(); setScreen('home'); toast('Ты на главной LoliSer', 'home'); break;
      case 'sheet-history': openHistory(); break;
      case 'sheet-bookmarks': openBookmarks(); break;
      case 'sheet-close': closeSheet(); break;
      case 'copy-link': closeSheet(); copyText(el.getAttribute('data-link') || ''); toast('Ссылка скопирована', 'link'); break;
      case 'close-current-tab':
        closeSheet(); tab = activeTab();
        if (tab) { only = state.tabs.length === 1; closeTab(tab.id); if (!only) toast('Вкладка закрыта. Следов не осталось', 'ghost'); }
        break;
      case 'clear-history': state.history = []; save(); renderHome(); openHistory(); toast('История очищена', 'trash'); break;
      case 'clear-bookmarks': state.bookmarks = {}; save(); renderHome(); openBookmarks(); toast('Закладки удалены', 'trash'); break;
      case 'go-settings': closeSheet(); if (browserOpen()) closeBrowser(); setScreen('settings'); break;
      case 'reset-app': openConfirmReset(); break;
      case 'confirm-reset': resetData(); break;
      case 'toggle-pause': setPaused(!state.shield.paused); break;
      case 'toast': toast(el.getAttribute('data-toast') || 'Готово', 'sparkles'); break;
    }
  }

  /* ---------- ONLINE SEARCH ---------- */
  var searchRT = {}, searchSeq = 0;
  function isOnlineSearch() { return !(window.LS_SEARCH && window.LS_SEARCH.isOffline()); }
  function catWord(cat) { return cat === 'images' ? 'картинки' : 'веб'; }
  function animateResults(res) { if (!res) return; res.classList.remove('is-switching'); void res.offsetWidth; res.classList.add('is-switching'); }
  function setSearchMeta(left, right) {
    var meta = $('.sp-meta', contentEl); if (!meta) return;
    var spans = meta.querySelectorAll('span');
    if (spans[0] && left != null) spans[0].textContent = String(left);
    if (spans[1] && right != null) spans[1].textContent = String(right);
  }
  function renderLocalSearch(view, kind) {
    var res = $('#spResults'); if (!res) return;
    var html = P.offlineNotice(kind);
    if (kind === 'error') {
      html += '<div class="confirm-actions" style="margin-top:12px"><button class="btn btn-accent" type="button" data-action="reload-page">' + icon('refresh') + '<span>Повторить</span></button></div>';
    }
    res.innerHTML = html;
    animateResults(res);
    setSearchMeta(kind === 'error' ? 'Источники не ответили' : 'Режим без сети', 'Приватный поиск · без истории');
  }
  function fetchSearch(view) {
    var tab = activeTab(); if (!tab) return;
    var LS = window.LS_SEARCH;
    var q = String(view.query || '').trim(), cat = view.cat || 'all';
    var resEl = $('#spResults'); if (!resEl) return;
    if (!q) { setSearchMeta('Введите запрос или выберите тему', 'Приватный поиск · без истории'); return; }
    if (!LS || !isOnlineSearch() || typeof LS.search !== 'function') { renderLocalSearch(view, 'offline'); return; }
    var token = ++searchSeq;
    searchRT[tab.id] = { token: token, q: q, cat: cat, res: null, cursor: null, loadingMore: false };
    resEl.innerHTML = P.searchLoading(cat); animateResults(resEl);
    setSearchMeta('Ищем: ' + catWord(cat) + '…', 'Приватный поиск · без истории');
    LS.search(q, cat).then(function (res) {
      var rt = searchRT[tab.id];
      if (!rt || rt.token !== token) return;
      var box = $('#spResults'); if (!box) return;
      if (!res) { renderLocalSearch(view, 'error'); return; }
      if (!res.ok) {
        if (res.error) { renderLocalSearch(view, 'error'); return; }
        rt.res = res; rt.cursor = null;
        box.innerHTML = P.searchEmpty(q); animateResults(box);
        setSearchMeta('Ничего не нашлось', 'Приватный поиск · без истории');
        return;
      }
      rt.res = res; rt.cursor = res.cursor || null;
      box.innerHTML = cat === 'images' ? P.onlineImages(res, q) : P.onlineAll(res, q);
      animateResults(box);
      setSearchMeta(P.searchMeta(cat, res), 'Приватный поиск · без истории');
    }, function () {
      var rt = searchRT[tab.id];
      if (!rt || rt.token !== token) return;
      renderLocalSearch(view, 'error');
    });
  }
  function initSearch(tab, view) {
    if (!tab || !view || view.type !== 'search') return;
    delete searchRT[tab.id];
    var q = String(view.query || '').trim();
    if (!q) return;
    if (!isOnlineSearch()) return;
    fetchSearch(view);
  }
  function loadMoreSearch(el) {
    var tab = activeTab(), view = curView(tab);
    if (!tab || !view || view.type !== 'search') return;
    var rt = searchRT[tab.id]; if (!rt || !rt.res || rt.loadingMore) return;
    var box = $('#spResults'); if (!box) return;
    var q = rt.q, cat = rt.cat;
    if (!rt.cursor) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
    rt.loadingMore = true; el.disabled = true; el.classList.add('is-loading');
    var label = el.innerHTML; el.innerHTML = '<span class="sk-spinner"></span><span>Загружаем ещё…</span>';
    var token = rt.token, cursor = rt.cursor;
    function restore() { var btn = $('[data-search-more]', box); if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); btn.innerHTML = label; } }
    window.LS_SEARCH.more(q, cat, cursor).then(function (r) {
      var cur = searchRT[tab.id];
      if (!cur || cur.token !== token) return;
      cur.loadingMore = false;
      if (!r || !r.ok || !r.results || !r.results.length) {
        if (r && !r.cursor) { var gone = $('[data-search-more]', box); if (gone && gone.parentNode) gone.parentNode.removeChild(gone); } else restore();
        toast('Больше результатов нет', 'info'); return;
      }
      cur.cursor = r.cursor || null;
      var moreEl = $('[data-search-more]', box);
      if (moreEl && moreEl.parentNode) moreEl.parentNode.removeChild(moreEl);
      if (cat === 'images') {
        var grid = $('.img-grid', box);
        if (grid) grid.insertAdjacentHTML('beforeend', P.onlineImageTiles(r.results, q, grid.children.length));
        var line = $('.sp-src-line span', box);
        if (line) { var nn = grid ? grid.children.length : r.results.length; line.textContent = (cur.res.provider || 'Картинки') + ' · ' + nn + ' ' + P.plural(nn, 'картинка', 'картинки', 'картинок'); }
      } else {
        box.insertAdjacentHTML('beforeend', r.results.map(function (x) { return P.onlineWebCard(x, q); }).join(''));
      }
      if (cur.cursor) box.insertAdjacentHTML('beforeend', P.searchMoreBtn(cat === 'images' ? 'Показать ещё картинки' : 'Показать ещё результаты'));
    }, function () { var cur = searchRT[tab.id]; if (cur && cur.token === token) { cur.loadingMore = false; restore(); toast('Не удалось загрузить ещё', 'info'); } });
  }
  function switchSearchCat(el) {
    var cat = el.getAttribute('data-search-cat'), tab = activeTab(), view = curView(tab);
    if (!tab || !view || view.type !== 'search' || view.cat === cat) return;
    view.cat = cat; save();
    $$('.sp-cat', contentEl).forEach(function (b) { b.classList.toggle('is-active', b === el); });
    if (!String(view.query || '').trim()) return;
    if (!isOnlineSearch()) { renderLocalSearch(view, 'offline'); return; }
    fetchSearch(view);
  }

  /* ---------- CLICK DELEGATION ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var el, tab, s;
    if (!t.closest('#searchWrap')) closeSuggest();

    el = t.closest('[data-nav]');
    if (el) { setScreen(el.getAttribute('data-nav')); return; }

    el = t.closest('[data-close-tab]');
    if (el) { e.stopPropagation(); closeTab(el.getAttribute('data-close-tab')); return; }

    el = t.closest('[data-open-tab]');
    if (el) { tab = tabById(el.getAttribute('data-open-tab')); if (tab) showTab(tab, true); return; }

    el = t.closest('[data-toggle-bookmark]');
    if (el) { toggleBookmark(el); return; }

    el = t.closest('[data-action]');
    if (el) { handleAction(el); return; }

    el = t.closest('[data-toast]');
    if (el) { toast(el.getAttribute('data-toast'), 'info'); return; }

    el = t.closest('[data-open-external]');
    if (el) {
      var ext = el.getAttribute('data-open-external') || '';
      if (!/^https?:\/\//i.test(ext)) { toast('Ссылка недоступна', 'info'); return; }
      if (el.closest('#sheetBody')) closeSheet();
      var okOpen = window.LS_SEARCH && window.LS_SEARCH.openUrl ? window.LS_SEARCH.openUrl(ext) : !!window.open(ext, '_blank', 'noopener,noreferrer');
      toast(okOpen ? 'Открываем в браузере' : 'Не удалось открыть ссылку', okOpen ? 'external' : 'info');
      return;
    }

    el = t.closest('[data-open-url]');
    if (el) {
      var target = el.getAttribute('data-open-url') || '';
      if (!/^https?:\/\//i.test(target)) { toast('Ссылка недоступна', 'info'); return; }
      if (el.closest('#sheetBody')) closeSheet();
      openView({ type: 'site', url: target });
      return;
    }

    el = t.closest('[data-ask-ai]');
    if (el) { askAi(el.getAttribute('data-ask-ai')); return; }

    el = t.closest('[data-suggest]');
    if (el) {
      s = suggestItems[+el.getAttribute('data-suggest')];
      if (s) { homeInput.value = s.q; routeHomeSearch(s.q); }
      return;
    }

    el = t.closest('[data-search-topic]');
    if (el) {
      var topic = el.getAttribute('data-search-topic') || '';
      homeInput.value = topic; closeSuggest(); routeHomeSearch(topic); return;
    }

    el = t.closest('[data-search]');
    if (el) { homeInput.value = el.getAttribute('data-search'); closeSuggest(); routeHomeSearch(); return; }

    el = t.closest('[data-search-cat]');
    if (el) { switchSearchCat(el); return; }

    el = t.closest('[data-search-more]');
    if (el) { loadMoreSearch(el); return; }

    el = t.closest('[data-open-image]');
    if (el) {
      var imgData = {
        thumb: el.getAttribute('data-img-thumb') || '', full: el.getAttribute('data-img-full') || '',
        url: el.getAttribute('data-img-url') || '', title: el.getAttribute('data-img-title') || '',
        source: el.getAttribute('data-img-source') || '', size: el.getAttribute('data-img-size') || '',
        bg: el.getAttribute('data-img-bg') || 'bg-3'
      };
      openSheet('Картинка', 'LoliSer Картинки · ' + (imgData.source || 'интернет'), P.realImageSheet(imgData));
      return;
    }

    el = t.closest('[data-open-history]');
    if (el) {
      var hi = +el.getAttribute('data-open-history'), h = state.history[hi];
      closeSheet();
      if (!h || !h.view) { toast('Запись уже недоступна', 'info'); return; }
      openView(clone(h.view)); return;
    }

    el = t.closest('[data-open-bookmark]');
    if (el) {
      var b = state.bookmarks[el.getAttribute('data-open-bookmark')];
      closeSheet();
      if (!b || !b.view) { toast('Закладка не найдена', 'info'); return; }
      openView(clone(b.view)); return;
    }

    el = t.closest('[data-chat-prompt]');
    if (el) {
      tab = activeTab();
      if (tab && sendChat(tab, el.getAttribute('data-chat-prompt'))) { var ci = $('#chatInput'); if (ci) ci.value = ''; }
      return;
    }
  });

  /* ---------- FORMS, SEARCH INPUT, MIC ---------- */
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f || !f.tagName) return;
    if (f.id === 'searchForm') { e.preventDefault(); routeHomeSearch(); return; }
    if (f.id === 'chatForm') {
      e.preventDefault();
      var tab = activeTab(), inp = $('#chatInput');
      if (tab && inp && sendChat(tab, inp.value)) inp.value = '';
      return;
    }
    if (f.hasAttribute && f.hasAttribute('data-search-form')) {
      e.preventDefault();
      var field = f.querySelector('[data-search-input]'), q = field ? field.value.replace(/\s+/g, ' ').trim() : '';
      if (!q) { if (field) field.focus(); return; }
      if (field) field.blur();
      openView({ type: 'search', query: q, cat: 'all' });
    }
  });
  if (homeInput) {
    homeInput.addEventListener('input', function () { openSuggest(); });
    homeInput.addEventListener('focus', function () { if (homeInput.value.trim()) openSuggest(); });
    homeInput.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeSuggest(); homeInput.blur(); } });
  }
  var micBtn = $('#micBtn');
  if (micBtn) micBtn.addEventListener('click', function () {
    var btn = this, SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Голосовой ввод не поддерживается на этом устройстве', 'mic'); return; }
    if (window._lsRec && btn.classList.contains('is-listening')) { try { window._lsRec.stop(); } catch (e) {} return; }
    try {
      var rec = new SR(); rec.lang = 'ru-RU'; rec.interimResults = false; rec.maxAlternatives = 1;
      window._lsRec = rec; btn.classList.add('is-listening');
      rec.onresult = function (ev) {
        var t = ev && ev.results && ev.results[0] && ev.results[0][0] ? String(ev.results[0][0].transcript || '').trim() : '';
        if (t && homeInput) { homeInput.value = t; openSuggest(); homeInput.focus(); toast('Распознано: «' + t + '»', 'mic'); }
      };
      rec.onerror = function () { toast('Не удалось распознать речь', 'mic'); };
      rec.onend = function () { btn.classList.remove('is-listening'); window._lsRec = null; };
      rec.start(); toast('Слушаю…', 'mic');
    } catch (e) { btn.classList.remove('is-listening'); toast('Голосовой ввод недоступен', 'mic'); }
  });

  /* ---------- SETTINGS SWITCHES ---------- */
  function bindSwitch(id, key, onMsg, offMsg) {
    var el = $(id); if (!el) return;
    el.addEventListener('change', function () {
      setSetting(key, el.checked);
      toast(el.checked ? onMsg : offMsg, el.checked ? 'sparkles' : 'info');
    });
  }
  bindSwitch('#setAnimations', 'animations', 'Плавные анимации включены', 'Анимации отключены — интерфейс отвечает мгновенно');
  bindSwitch('#setTabBadge', 'tabBadge', 'Счётчик вкладок на панели включён', 'Счётчик вкладок скрыт');
  bindSwitch('#setAutoClear', 'autoClear', 'Автоочистка при выходе включена', 'Автоочистка при выходе выключена');
  bindSwitch('#setHideStats', 'hideStats', 'Счётчики на главной скрыты', 'Счётчики на главной снова видны');
  var setAdBlockEl = $('#setAdBlock');
  if (setAdBlockEl) setAdBlockEl.addEventListener('change', function () {
    state.shield.toggles.ads = setAdBlockEl.checked;
    var rowInput = $('#shieldToggles input[data-toggle-shield="ads"]');
    if (rowInput) { rowInput.checked = setAdBlockEl.checked; var row = rowInput.closest('.toggle-row'); if (row) row.classList.toggle('is-off', !setAdBlockEl.checked); }
    save(); syncShield();
    toast(setAdBlockEl.checked ? 'Блокировка рекламы включена' : 'Блокировка рекламы выключена', setAdBlockEl.checked ? 'shield' : 'info');
  });

  /* ---------- BROKEN IMAGE FALLBACK ---------- */
  function onImgError(e) {
    var img = e.target;
    if (!img || !img.tagName || img.tagName !== 'IMG' || !img.closest) return;
    var preview = img.closest('.img-preview-real');
    if (preview) {
      var fb = img.getAttribute('data-fallback-src');
      if (fb && img.getAttribute('src') !== fb) { img.setAttribute('src', fb); return; }
      preview.classList.add('is-broken'); if (img.parentNode) img.parentNode.removeChild(img); return;
    }
    var holder = img.closest('.img-tile, .reader-figure');
    if (holder) { holder.classList.add('is-broken'); if (img.parentNode) img.parentNode.removeChild(img); }
  }
  document.addEventListener('error', onImgError, true);

  /* ---------- DIRECT BINDINGS ---------- */
  function on(sel, ev, fn) { $$(sel).forEach(function (el) { el.addEventListener(ev, fn); }); }
  on('#brBack, #brBackTop', 'click', browserBack);
  on('#brForward', 'click', function () { goStep(1); });
  on('#brHome', 'click', function () { closeBrowser(); setScreen('home'); });
  on('#brTabs, #brTabsBtn', 'click', function () { closeBrowser(); setScreen('tabs'); });
  on('#brMenu, #brMenuBtn', 'click', openMenu);
  on('#urlPill', 'click', function () {
    if (state.shield.paused) toast('Щит на паузе — соединение не защищено', 'info');
    else toast('Соединение зашифровано · щит активен', 'lock');
  });
  on('#newTabBtn', 'click', function () { newTab(true); });
  on('#closeAllTabs', 'click', closeAllTabs);
  on('#changeLocationBtn', 'click', changeLocation);
  on('#resetStatsBtn', 'click', function () {
    state.stats = { trackers: 0, ads: 0, cookies: 0 };
    addLog({ icon: 'refresh', title: 'Статистика сброшена', sub: 'Счётчики щита обнулены' });
    save(); syncShield(); renderLog();
    toast('Статистика щита сброшена', 'refresh');
  });
  on('#sheetBackdrop', 'click', closeSheet);
  on('#sheetClose', 'click', closeSheet);
  on('#resetDataBtn', 'click', openConfirmReset);
  var togglesEl = $('#shieldToggles');
  if (togglesEl) togglesEl.addEventListener('change', function (e) {
    var inp = e.target && e.target.closest ? e.target.closest('input[data-toggle-shield]') : null;
    if (inp) onShieldToggle(inp);
  });

  /* ---------- KEYBOARD ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      if (sheetEl.classList.contains('is-open')) { closeSheet(); return; }
      if (suggestPanel && suggestPanel.classList.contains('is-open')) { closeSuggest(); return; }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      var t = e.target; if (!t || !t.closest) return;
      var card = t.closest('.tab-card');
      if (card && !t.closest('[data-close-tab]')) {
        e.preventDefault();
        var tb = tabById(card.getAttribute('data-open-tab'));
        if (tb) showTab(tb, true);
      }
    }
  });

  /* ---------- ANDROID BACK (WebView APK) ---------- */
  window.LS_ANDROID_BACK = function () {
    if (!splashDone) { finishSplash(); return true; }
    if (sheetEl.classList.contains('is-open')) { closeSheet(); return true; }
    if (suggestPanel && suggestPanel.classList.contains('is-open')) { closeSuggest(); return true; }
    if (browserOpen()) { browserBack(); return true; }
    if (currentScreen !== 'home') { setScreen('home'); return true; }
    return false;
  };
  /* Нативное окно сайта в APK: синхронизация адреса/заголовка и возврат в LoliSer */
  window.LS_ANDROID_SITE_STATE = function (url, title) {
    var tab = activeTab(); if (!tab || !/^https?:\/\//i.test(String(url || ''))) return;
    var view = curView(tab); if (!view || view.type !== 'site') return;
    var oldUrl = view.url;
    view.url = String(url).slice(0, 2000);
    if (title) view.title = String(title).replace(/\s+/g, ' ').trim().slice(0, 160);
    view.domain = hostOf(view.url) || view.domain;
    var m = metaOf(view);
    var ud = $('#urlDomain'); if (ud) ud.textContent = m.domain;
    var pill = $('[data-page="site"] .reader-site span', contentEl); if (pill) pill.textContent = m.domain;
    var h1 = $('[data-page="site"] .reader-error b', contentEl); if (h1) h1.textContent = m.title;
    var siteLink = $('[data-page="site"] .reader-error > span', contentEl); if (siteLink) siteLink.textContent = m.domain;
    var bmBtn = $('[data-page="site"] [data-toggle-bookmark]', contentEl);
    if (bmBtn) bmBtn.setAttribute('data-toggle-bookmark', 'site:' + view.url + '|' + m.title);
    for (var i = state.history.length - 1; i >= 0; i--) {
      var h = state.history[i];
      if (h && h.view && h.view.type === 'site' && (h.view.url === oldUrl || h.view.url === view.url)) {
        h.title = m.title; h.domain = m.domain; h.view.url = view.url; h.view.title = view.title; h.view.domain = view.domain;
        break;
      }
    }
    save(); syncView(view); renderHome(); renderTabsUI(false); updateBrowserButtons();
    notifyNativeBookmark(view);
  };
  window.LS_ANDROID_TOGGLE_BOOKMARK = function () {
    var tab = activeTab(); if (!tab) return;
    var view = curView(tab); if (!view || view.type !== 'site' || !/^https?:\/\//i.test(view.url || '')) return;
    var key = 'site:' + view.url, host = hostOf(view.url) || 'site', title = view.title || host;
    var on = !state.bookmarks[key];
    if (on) state.bookmarks[key] = { title: title, emoji: '🌐', bg: 'bg-3', domain: host, view: { type: 'site', url: view.url, title: title } };
    else delete state.bookmarks[key];
    save(); syncView(view); renderHomeBookmarks(); renderHome(); renderTabsUI(false);
    notifyNativeBookmark(view);
    try {
      if (window.LoliSerApp && typeof window.LoliSerApp.toast === 'function') window.LoliSerApp.toast(on ? 'Добавлено в закладки' : 'Удалено из закладок');
    } catch (e) {}
  };
  window.LS_ANDROID_SITE_CLOSED = function (exit) {
    var tab = activeTab(); if (!tab) return;
    if (exit) closeBrowser(); else browserBack();
  };
  /* Браузер по умолчанию: состояние роли и входящие ссылки из других приложений */
  window.LS_ANDROID_DEFAULT_STATE = function (on) {
    on = !!on;
    var changed = lastDefaultOn !== null && lastDefaultOn !== on;
    updateDefaultBrowserUI(on);
    if (on && changed) toast('LoliSer — браузер по умолчанию', 'shield');
  };
  window.LS_ANDROID_OPEN_URL = function (url) {
    var u = String(url || '').trim();
    if (!/^https?:\/\//i.test(u)) return;
    if (sheetEl && sheetEl.classList.contains('is-open')) closeSheet();
    if (suggestPanel && suggestPanel.classList.contains('is-open')) closeSuggest();
    openView({ type: 'site', url: u.slice(0, 2000) });
    toast('Ссылка открыта в LoliSer', 'globe');
  };

  /* ---------- INIT ---------- */
  function init() {
    load();
    try { if (window.LoliSerApp && window.LoliSerApp.ready) window.LoliSerApp.ready(); } catch (e) {}
    applySettings();
    renderShield();
    renderTabsUI();
    renderHome();
    initSheetDrag();
    $$('#screen-home .reveal').forEach(function (el, i) { if (!el.style.getPropertyValue('--d')) el.style.setProperty('--d', String(i)); });
    runSplash();
    setInterval(shieldTick, 6000);
    setInterval(function () { renderLog(); }, 30000);
    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      var reg = function () { navigator.serviceWorker.register('sw.js').catch(function () {}); };
      if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
