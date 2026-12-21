/* LoliSer — читалка страниц: загрузка через прокси и разбор в аккуратный текст */
(function () {
  'use strict';
  var R = window.LS_READER = {};
  var TTL = 5 * 60 * 1000, MAX = 12;
  var cache = {}, order = [], inflight = {};

  function normUrl(raw) {
    var u = String(raw == null ? '' : raw).trim();
    if (!u) return '';
    if (u.indexOf('//') === 0) u = 'https:' + u;
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try { u = new URL(u).href; } catch (e) { return ''; }
    if (!/^https?:\/\//i.test(u)) return '';
    return u;
  }
  R.normUrl = normUrl;
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (e) { return String(u || ''); } }
  function textOf(el) { return String((el && (el.textContent || el.innerText)) || '').replace(/\s+/g, ' ').trim(); }
  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function meta(doc, sel) { var el = doc.querySelector(sel); return el ? clean(el.getAttribute('content') || '') : ''; }
  function abs(u, base) { try { var x = new URL(String(u || '').trim(), base).href; return /^https?:\/\//i.test(x) ? x : ''; } catch (e) { return ''; } }

  var JUNK = 'script,style,noscript,template,svg,canvas,iframe,object,embed,form,nav,footer,aside,button,select,textarea,header,[aria-hidden="true"],[role="navigation"],[role="banner"],[role="contentinfo"],[role="complementary"]';

  R.parse = function (html, url) {
    var out = { ok: false, url: url, title: '', site: '', host: hostOf(url), image: '', blocks: [], error: '' };
    var doc;
    try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); } catch (e) { return out; }
    if (!doc || !doc.body) return out;
    out.title = meta(doc, 'meta[property="og:title"]') || meta(doc, 'meta[name="twitter:title"]') || textOf(doc.querySelector('title')) || doc.title || out.host;
    if (out.title.length > 140) out.title = out.title.slice(0, 138).trim() + '…';
    out.site = meta(doc, 'meta[property="og:site_name"]') || out.host;
    out.image = abs(meta(doc, 'meta[property="og:image"]') || meta(doc, 'meta[name="twitter:image"]'), url);

    var roots = [doc.querySelector('article'), doc.querySelector('[role="main"]'), doc.querySelector('main'), doc.body];
    var root = doc.body;
    for (var i = 0; i < roots.length; i++) {
      if (roots[i] && textOf(roots[i]).replace(/\s/g, '').length >= 180) { root = roots[i]; break; }
    }
    try { Array.prototype.slice.call(root.querySelectorAll(JUNK)).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); } catch (e) {}

    var blocks = [], seenText = {}, seenImg = {}, totalChars = 0;
    if (out.image) seenImg[out.image] = 1;
    function uniqText(t, limit) {
      t = clean(t);
      if (!t) return '';
      if (limit && t.length > limit) t = t.slice(0, limit - 1).replace(/\s+\S*$/, '') + '…';
      var key = t.toLowerCase();
      if (seenText[key]) return '';
      seenText[key] = 1;
      return t;
    }
    function push(b) {
      if (!b || blocks.length >= 120) return;
      if (b.t !== 'img') {
        var add = b.text ? b.text.length : 0;
        if (totalChars + add > 26000) {
          var room = 26000 - totalChars;
          if (room < 80) return;
          b.text = b.text.slice(0, room - 1).replace(/\s+\S*$/, '') + '…';
          totalChars = 26000;
          blocks.push(b);
          return;
        }
        totalChars += add;
      }
      blocks.push(b);
    }
    function collectImg(img) {
      if (!img || !img.getAttribute) return;
      var src = abs(img.getAttribute('src') || img.getAttribute('data-src') || '', url);
      if (!src || seenImg[src]) return;
      if (/^data:/i.test(src) || /\.(svg|gif|ico)(\?|#|$)/i.test(src)) return;
      var w = +img.getAttribute('width') || 0, h = +img.getAttribute('height') || 0;
      if (w && w < 160) return;
      if (h && h < 100) return;
      seenImg[src] = 1;
      push({ t: 'img', src: src, alt: clean(img.getAttribute('alt') || '').slice(0, 160) });
    }
    function walk(node) {
      if (!node || blocks.length >= 120) return;
      var kids = node.childNodes || [];
      for (var k = 0; k < kids.length; k++) {
        var ch = kids[k];
        if (ch.nodeType !== 1) continue;
        var tag = String(ch.tagName || '').toLowerCase();
        if (tag === 'h1' || tag === 'h2') {
          var ht = uniqText(textOf(ch), 160);
          if (ht && ht.length >= 2) { push({ t: 'h2', text: ht }); continue; }
        } else if (tag === 'h3' || tag === 'h4' || tag === 'h5') {
          var h3t = uniqText(textOf(ch), 160);
          if (h3t && h3t.length >= 2) { push({ t: 'h3', text: h3t }); continue; }
        } else if (tag === 'p') {
          var imgs = ch.querySelectorAll('img');
          for (var q = 0; q < imgs.length; q++) collectImg(imgs[q]);
          var pt = uniqText(textOf(ch), 1400);
          if (pt && pt.length >= 20) { push({ t: 'p', text: pt }); continue; }
        } else if (tag === 'li') {
          var lt = uniqText(textOf(ch), 600);
          if (lt && lt.length >= 4) { push({ t: 'li', text: lt }); continue; }
        } else if (tag === 'blockquote') {
          var qt = uniqText(textOf(ch), 800);
          if (qt && qt.length >= 4) { push({ t: 'q', text: qt }); continue; }
        } else if (tag === 'pre') {
          var pre = uniqText(String(ch.textContent || ''), 1200);
          if (pre && pre.length >= 2) { push({ t: 'p', text: pre }); continue; }
        } else if (tag === 'img') {
          collectImg(ch); continue;
        } else if (tag === 'figure') {
          collectImg(ch.querySelector('img'));
          continue;
        }
        walk(ch);
      }
    }
    walk(root);

    var hasText = blocks.some(function (b) { return b.t === 'p' || b.t === 'li' || b.t === 'h2' || b.t === 'h3'; });
    if (!hasText) {
      var raw = textOf(root);
      if (raw) {
        if (raw.length > 26000) raw = raw.slice(0, 26000);
        var parts = raw.match(/[^.!?…]+[.!?…]*/g) || [raw], chunks = [], buf = '';
        parts.forEach(function (p) {
          p = clean(p); if (!p) return;
          if (buf && buf.length + p.length > 480) { chunks.push(buf); buf = p; }
          else buf = buf ? buf + ' ' + p : p;
        });
        if (buf) chunks.push(buf);
        chunks.slice(0, 12).forEach(function (c) { push({ t: 'p', text: c }); });
      }
    }
    out.blocks = blocks;
    out.ok = blocks.length > 0;
    return out;
  };

  function cachePut(key, val) {
    cache[key] = { t: Date.now(), v: val };
    order.push(key);
    while (order.length > MAX) { var k = order.shift(); if (cache[k]) delete cache[k]; }
  }

  function errText(err) {
    err = String(err || 'network');
    if (err === 'offline') return 'Нет подключения к интернету. Включи сеть и попробуй снова.';
    if (/^HTTP 403/.test(err)) return 'Сайт не пустил напрямую. Можно открыть оригинал в браузере.';
    if (/^HTTP 404/.test(err)) return 'Страница не найдена (404).';
    if (/^HTTP /.test(err)) return 'Сайт ответил ошибкой (' + err.replace(/^HTTP\s+/, '') + ').';
    if (err === 'timeout') return 'Сайт слишком долго не отвечает.';
    return 'Не удалось загрузить страницу. Проверь адрес или подключение.';
  }

  R.load = function (rawUrl) {
    var url = normUrl(rawUrl);
    if (!url) return Promise.resolve({ ok: false, url: rawUrl, title: '', site: '', host: '', image: '', blocks: [], error: 'Некорректный адрес страницы.' });
    var hit = cache[url];
    if (hit && Date.now() - hit.t < TTL) return Promise.resolve(hit.v);
    if (inflight[url]) return inflight[url];
    var LS = window.LS_SEARCH;
    var p = Promise.resolve().then(function () {
      if (!LS || typeof LS._requestPage !== 'function') return { ok: false, status: 0, body: '', error: 'network' };
      return LS._requestPage(url);
    }).then(function (r) {
      delete inflight[url];
      if (!r || !r.ok) {
        var err = (r && r.error) || 'network';
        return { ok: false, url: url, finalUrl: (r && r.url) || url, title: '', site: '', host: hostOf(url), image: '', blocks: [], error: errText(err), code: err };
      }
      var finalUrl = (r && r.url) || url;
      var parsed = R.parse(r.body, finalUrl);
      if (!parsed.ok) {
        parsed.error = 'На странице не нашлось текста для чтения.';
        parsed.url = finalUrl;
        return parsed;
      }
      cachePut(url, parsed);
      if (finalUrl !== url) cachePut(finalUrl, parsed);
      return parsed;
    }, function () {
      delete inflight[url];
      return { ok: false, url: url, finalUrl: url, title: '', site: '', host: hostOf(url), image: '', blocks: [], error: errText('network'), code: 'network' };
    });
    inflight[url] = p;
    return p;
  };

  R.get = function (url) {
    var k = normUrl(url) || String(url || ''), c = cache[k];
    return c && Date.now() - c.t < TTL ? c.v : null;
  };
  R.clear = function (url) {
    if (url == null) { cache = {}; order = []; inflight = {}; return; }
    var k = normUrl(url) || String(url || '');
    delete cache[k];
  };
})();
