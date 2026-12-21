/* LoliSer — накладной слой оригинального сайта для Windows-версии */
(function () {
  'use strict';
  var app = window.LoliSerApp;
  if (!app || !app.isDesktop || window.__lsDesktopOverlay) return;
  var appEl = document.querySelector('.app');
  if (!appEl) return;
  window.__lsDesktopOverlay = true;

  var layer = document.createElement('div');
  layer.className = 'ls-site-layer';
  layer.id = 'lsSiteLayer';
  layer.hidden = true;
  layer.setAttribute('aria-label', 'Оригинальный сайт');
  layer.innerHTML =
    '<div class="ls-site-bar">' +
      '<button class="ls-site-btn" type="button" id="lsSiteBack" aria-label="Назад" title="Назад (Esc)"><svg class="ic"><use href="#i-arrow-left"/></svg></button>' +
      '<div class="ls-site-pill"><svg class="ic"><use href="#i-lock"/></svg><span id="lsSiteDomain">Сайт</span></div>' +
      '<button class="ls-site-btn" type="button" id="lsSiteBookmark" aria-label="В закладки" title="В закладки"><svg class="ic"><use href="#i-bookmark"/></svg></button>' +
      '<button class="ls-site-btn" type="button" id="lsSiteReload" aria-label="Обновить" title="Обновить (F5)"><svg class="ic"><use href="#i-refresh"/></svg></button>' +
      '<button class="ls-site-btn" type="button" id="lsSiteClose" aria-label="Закрыть сайт" title="Закрыть сайт"><svg class="ic"><use href="#i-x"/></svg></button>' +
    '</div>' +
    '<div class="ls-site-progress" id="lsSiteProgress"><i></i></div>' +
    '<div class="ls-site-slot" id="lsSiteSlot"></div>' +
    '<div class="ls-site-toast-wrap" id="lsSiteToastWrap" aria-live="polite"></div>';
  appEl.appendChild(layer);

  function byId(id) { return layer.querySelector('#' + id); }
  var slot = byId('lsSiteSlot');
  var domain = byId('lsSiteDomain');
  var progress = byId('lsSiteProgress');
  var bookmark = byId('lsSiteBookmark');
  var shown = false;
  var raf = 0;
  var retry = 0;

  function hostOf(u) {
    try { return new URL(u).hostname.replace(/^www\./i, '') || 'сайт'; } catch (e) { return 'сайт'; }
  }

  function lsToast(text, ic) {
    /* Пока открыт оригинальный сайт, его WebContentsView перекрывает низ экрана,
       поэтому уведомление показываем поверх верхней панели */
    var wrap = shown ? document.getElementById('lsSiteToastWrap') : document.getElementById('toastWrap');
    if (!wrap || !text) return;
    var el = document.createElement('div');
    el.className = 'toast';
    var icEl = document.createElement('span');
    icEl.className = 'toast-ic';
    icEl.innerHTML = '<svg class="ic"><use href="#i-' + (ic || 'info') + '"/></svg>';
    var tx = document.createElement('span');
    tx.textContent = String(text).slice(0, 160);
    el.appendChild(icEl);
    el.appendChild(tx);
    wrap.appendChild(el);
    while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
    setTimeout(function () {
      el.classList.add('is-out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
    }, 2600);
  }

  function sendSlot() {
    if (!shown) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () {
      if (!shown) return;
      var r = slot.getBoundingClientRect();
      try {
        app.setSiteSlot({
          x: Math.round(r.left), y: Math.round(r.top),
          width: Math.round(r.width), height: Math.round(r.height),
        });
      } catch (e) {}
    });
  }

  function setBookmark(on) {
    bookmark.classList.toggle('is-on', !!on);
    bookmark.setAttribute('aria-label', on ? 'В закладках' : 'В закладки');
    bookmark.setAttribute('title', on ? 'В закладках' : 'В закладки');
  }

  function setLoading(on) {
    progress.classList.toggle('is-on', !!on);
  }

  function show(ev) {
    shown = true;
    layer.hidden = false;
    domain.textContent = hostOf(ev.url || '');
    setBookmark(!!ev.bookmark);
    setLoading(!!ev.loading);
    sendSlot();
    clearTimeout(retry);
    retry = setTimeout(sendSlot, 90);
  }

  function hide() {
    shown = false;
    clearTimeout(retry);
    layer.hidden = true;
    setLoading(false);
  }

  app.onSiteEvent(function (ev) {
    if (!ev || !ev.type) return;
    if (ev.type === 'show') show(ev);
    else if (ev.type === 'hide') hide();
    else if (ev.type === 'nav') {
      if (ev.url) domain.textContent = hostOf(ev.url);
      if (ev.title) layer.setAttribute('aria-label', String(ev.title));
    } else if (ev.type === 'loading') setLoading(ev.on);
    else if (ev.type === 'bookmark') setBookmark(ev.on);
    else if (ev.type === 'toast') lsToast(ev.text, ev.icon);
  });

  byId('lsSiteBack').addEventListener('click', function () { try { app.siteBack(); } catch (e) {} });
  byId('lsSiteReload').addEventListener('click', function () { try { app.siteReload(); } catch (e) {} });
  byId('lsSiteClose').addEventListener('click', function () { try { app.siteClose(); } catch (e) {} });
  bookmark.addEventListener('click', function () {
    try { if (typeof window.LS_ANDROID_TOGGLE_BOOKMARK === 'function') window.LS_ANDROID_TOGGLE_BOOKMARK(); } catch (e) {}
  });

  window.addEventListener('resize', sendSlot);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(sendSlot);
    ro.observe(slot);
    ro.observe(appEl);
  }
  document.addEventListener('keydown', function (e) {
    if (!shown) return;
    var key = e.key || '';
    if (key === 'Escape' || (e.altKey && key === 'ArrowLeft')) { e.preventDefault(); try { app.siteBack(); } catch (err) {} }
    else if (key === 'F5' || (e.ctrlKey && key.toLowerCase() === 'r')) { e.preventDefault(); try { app.siteReload(); } catch (err) {} }
  }, true);

  window.__lsDesktopOverlayToast = lsToast;
})();
