/* LoliSer — онлайн-поиск: сеть, провайдеры, парсеры, кэш */
(function () {
  'use strict';
  var LS = window.LS_SEARCH = {};
  var seq = 0, pending = {};
  var offline = /[?&]offline=1/.test(location.search);
  var nativeBridge = false;
  try { nativeBridge = !!(window.LoliSerApp && window.LoliSerApp.fetch); } catch (e) {}
  var CACHE_TTL = 5 * 60 * 1000, SUG_TTL = 10 * 60 * 1000, REQ_TIMEOUT = 16000;
  var cache = {}, cacheOrder = [], inflight = {}, sugCache = {}, sugInflight = {};

  LS.isOffline = function () { return offline; };
  LS.setOffline = function (v) { offline = !!v; };
  LS.isNative = function () { return nativeBridge; };
  LS._cacheClear = function () { cache = {}; cacheOrder = []; inflight = {}; sugCache = {}; sugInflight = {}; };

  /* ---------- TEXT & URL HELPERS ---------- */
  var NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•', times: '×', euro: '€', pound: '£', deg: '°', plusmn: '±' };
  function decodeEntities(s) {
    s = String(s == null ? '' : s);
    s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, function (m, e) {
      if (e.charAt(0) === '#') {
        var code = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!isFinite(code) || code < 1 || code > 0x10ffff) return m;
        try { return String.fromCodePoint(code); } catch (err) { return m; }
      }
      var v = NAMED[e.toLowerCase()];
      return v != null ? v : m;
    });
  }
  LS.decodeEntities = decodeEntities;
  function clean(s) {
    s = String(s == null ? '' : s).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
    s = s.replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/td)\b[^>]*>/gi, ' ');
    s = decodeEntities(s.replace(/<[^>]*>/g, ''));
    return s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  }
  LS.clean = clean;
  function attr(tag, name) {
    var re = new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
    var m = re.exec(tag || '');
    return m ? decodeEntities(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]) : '';
  }
  function extractParam(u, name) {
    var m = new RegExp('[?&]' + name + '=([^&#]+)', 'i').exec(String(u || ''));
    if (!m) return '';
    var v = m[1].replace(/\+/g, ' ');
    try { return decodeURIComponent(v); } catch (e) { return v; }
  }
  LS.extractParam = extractParam;
  function normUrl(raw) {
    var u = decodeEntities(String(raw || '').trim());
    if (!u) return '';
    if (u.indexOf('//') === 0) u = 'https:' + u;
    if (/duckduckgo\.com\/l\/\?/i.test(u) || /^\/l\/\?/i.test(u)) {
      var d = extractParam(u, 'uddg');
      if (d) u = d;
    }
    if (!/^https?:\/\//i.test(u)) return '';
    try { u = new URL(u).href; } catch (e) { return ''; }
    if (!/^https?:\/\//i.test(u)) return '';
    return u;
  }
  LS.normUrl = normUrl;
  function absUrl(u, base) {
    u = decodeEntities(String(u || '').trim());
    if (!u) return '';
    try { return new URL(u, base || 'https://duckduckgo.com/').href; } catch (e) { return ''; }
  }
  function hostOf(u) {
    try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (e) { return ''; }
  }
  LS.hostOf = hostOf;
  function pretty(u) {
    try {
      var x = new URL(u), p = x.pathname === '/' ? '' : decodeURIComponent(x.pathname);
      var s = x.hostname.replace(/^www\./i, '') + p;
      return s.length > 48 ? s.slice(0, 46) + '…' : s;
    } catch (e) { return String(u || '').slice(0, 48); }
  }
  LS.prettyUrl = pretty;
  function enc(s) { return encodeURIComponent(String(s == null ? '' : s)); }
  LS.enc = enc;

  /* ---------- NETWORK LAYER ---------- */
  function cacheGet(key, ttl) {
    var c = cache[key];
    if (!c) return null;
    if (Date.now() - c.t > ttl) { delete cache[key]; return null; }
    return c.v;
  }
  function cachePut(key, val) {
    cache[key] = { t: Date.now(), v: val };
    cacheOrder.push(key);
    while (cacheOrder.length > 40) { var k = cacheOrder.shift(); if (cache[k]) delete cache[k]; }
  }
  function bridgeFetch(url, idPrefix, timeoutMs) {
    return new Promise(function (resolve) {
      var id = (idPrefix || 'f') + (++seq), done = false;
      function finish(res) { if (done) return; done = true; delete pending[id]; resolve(res); }
      pending[id] = finish;
      setTimeout(function () { finish({ ok: false, status: 0, body: '', url: '', error: 'timeout' }); }, timeoutMs || REQ_TIMEOUT);
      try { window.LoliSerApp.fetch(url, id); } catch (e) { finish({ ok: false, status: 0, body: '', url: '', error: 'bridge' }); }
    });
  }
  LS._native = function (id, status, body, error) {
    var fn = pending[id];
    if (!fn) return;
    status = +status || 0;
    var ok = !error && status >= 200 && status < 300;
    fn({ ok: ok, status: status, body: String(body == null ? '' : body), url: '', error: error ? String(error) : (ok ? '' : 'HTTP ' + status) });
  };
  function proxyFetch(url, base, timeoutMs) {
    var f = window.fetch;
    if (typeof f !== 'function') return Promise.resolve({ ok: false, status: 0, body: '', url: '', error: 'fetch' });
    base = base || window.LS_PROXY || '/api/fetch';
    return new Promise(function (resolve) {
      var done = false;
      function finish(res) { if (done) return; done = true; clearTimeout(timer); resolve(res); }
      var timer = setTimeout(function () { finish({ ok: false, status: 0, body: '', url: '', error: 'timeout' }); }, timeoutMs || REQ_TIMEOUT);
      try {
        f.call(window, base + '?url=' + encodeURIComponent(url), { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            finish({ ok: !!(d && d.ok), status: (d && d.status) | 0, body: String((d && d.body) || ''), url: String((d && d.url) || ''), error: (d && d.error) || '' });
          })
          .catch(function () { finish({ ok: false, status: 0, body: '', url: '', error: 'network' }); });
      } catch (e) { finish({ ok: false, status: 0, body: '', url: '', error: 'network' }); }
    });
  }
  function request(url) {
    if (offline) return Promise.resolve({ ok: false, status: 0, body: '', url: '', error: 'offline' });
    if (nativeBridge) return bridgeFetch(url, 'f', REQ_TIMEOUT);
    return proxyFetch(url, '/api/fetch', REQ_TIMEOUT);
  }
  LS._request = request;
  LS._requestPage = function (url) {
    if (offline) return Promise.resolve({ ok: false, status: 0, body: '', url: '', error: 'offline' });
    if (nativeBridge) return bridgeFetch(url, 'p', REQ_TIMEOUT + 4000);
    return proxyFetch(url, '/api/page', REQ_TIMEOUT + 4000);
  };
  function getJson(url) {
    return request(url).then(function (r) {
      if (!r.ok) return null;
      try { return JSON.parse(r.body); } catch (e) { return null; }
    });
  }

  /* ---------- SEARCH ENGINE PARSERS ---------- */
  function safeUrl(u, base) {
    var a = absUrl(u, base);
    return /^https?:\/\//i.test(a) ? a : '';
  }
  LS.parseDdgHtml = function (html) {
    html = String(html || '');
    var chunks = html.split(/(?=<div[^>]+class="[^"]*results_links)/i);
    var results = [], seen = {};
    for (var i = 0; i < chunks.length; i++) {
      var ch = chunks[i];
      if (ch.indexOf('result__a') < 0) continue;
      if (/\bresult--ad\b|\bbadge--ad\b/.test(ch.slice(0, 420))) continue;
      var am = /<a\b[^>]*\bclass="[^"]*result__a[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(ch);
      if (!am) continue;
      var openTag = am[0].slice(0, am[0].indexOf('>') + 1);
      var url = normUrl(attr(openTag, 'href'));
      var title = clean(am[1]);
      if (!url) {
        var um = /<a\b[^>]*\bclass="[^"]*result__url[^"]*"[^>]*>/i.exec(ch);
        if (um) url = normUrl(attr(um[0], 'href'));
      }
      if (!url || !title) continue;
      var host = hostOf(url);
      if (host === 'duckduckgo.com' || /(^|\.)duckduckgo\.com$/.test(host) || seen[url]) continue;
      var sm = /<(?:a|div|span)\b[^>]*\bclass="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i.exec(ch);
      var snippet = sm ? clean(sm[1]) : '';
      seen[url] = 1;
      results.push({ title: title, url: url, snippet: snippet, host: host, site: pretty(url) });
    }
    var next = null;
    var fm = /<form\b[^>]*class="[^"]*form_links[^"]*"[^>]*>([\s\S]*?)<\/form>/i.exec(html);
    if (fm) {
      var formOpen = fm[0].slice(0, fm[0].indexOf('>') + 1);
      var action = attr(formOpen, 'action') || '/html/';
      var inputs = fm[1].match(/<input\b[^>]*>/gi) || [], params = [], sVal = '';
      for (var j = 0; j < inputs.length; j++) {
        var nm = attr(inputs[j], 'name'), vl = attr(inputs[j], 'value');
        if (!nm) continue;
        if (nm === 's') { if (+vl > 0) sVal = vl; }
        else params.push(enc(nm) + '=' + enc(vl));
      }
      if (sVal) {
        next = absUrl(action + (action.indexOf('?') >= 0 ? '&' : '?') + 's=' + enc(sVal) + (params.length ? '&' + params.join('&') : ''), 'https://html.duckduckgo.com/html/');
      }
    }
    if (!next) {
      var tags = html.match(/<a\b[^>]*>/gi) || [];
      for (var t = 0; t < tags.length; t++) {
        if (!/\bclass="[^"]*nav-link[^"]*"/i.test(tags[t])) continue;
        var h = attr(tags[t], 'href');
        if (/(?:^|[?&])s=\d+/.test(h)) { next = absUrl(h, 'https://html.duckduckgo.com/html/'); break; }
      }
    }
    return { results: results, next: next };
  };

  LS.parseSeznam = function (html) {
    html = String(html || '');
    var parts = html.split(/(?=<a[^>]*data-e-a="heading")/i);
    var withSnip = [], noSnip = [], seen = {};
    for (var i = 1; i < parts.length; i++) {
      var ch = parts[i];
      var gt = ch.indexOf('>'), end = ch.indexOf('</a>');
      if (gt < 0 || end < 0 || end < gt) continue;
      var url = normUrl(attr(ch.slice(0, gt + 1), 'href'));
      if (!url) continue;
      var host = hostOf(url);
      if (!host || /(^|\.)seznam\.cz$/.test(host) || /(^|\.)szn\.cz$/.test(host)) continue;
      var title = clean(ch.slice(gt + 1, end));
      if (!title) continue;
      var sm = /<div\b[^>]*class="[^"]*\be69e8d\b[^"]*"[^>]*>\s*<span>([\s\S]*?)<\/span>\s*<\/div>/i.exec(ch);
      if (!sm) sm = /<div\b[^>]*\bclass="[^"]*\be69e8d\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(ch);
      var snippet = sm ? clean(sm[1]) : '';
      if (seen[url]) continue;
      seen[url] = 1;
      var item = { title: title, url: url, snippet: snippet, host: host, site: pretty(url) };
      if (snippet.length >= 20) withSnip.push(item); else noSnip.push(item);
    }
    var results = withSnip.slice();
    for (var k = 0; k < noSnip.length && results.length < 5; k++) results.push(noSnip[k]);
    var next = null, tags = html.match(/<a\b[^>]*>/gi) || [];
    for (var t = 0; t < tags.length; t++) {
      if (!/\bdata-e-a="next"/i.test(tags[t])) continue;
      var nh = attr(tags[t], 'href');
      if (nh) { next = absUrl(nh, 'https://search.seznam.cz/'); if (next) break; }
    }
    return { results: results, next: next };
  };

  LS.parseDdgImages = function (data) {
    var out = [], next = null;
    try {
      ((data && data.results) || []).forEach(function (r) {
        if (!r) return;
        var thumb = safeUrl(r.thumbnail || r.image || ''), full = safeUrl(r.image || r.thumbnail || '');
        if (!thumb) return;
        var page = safeUrl(r.url || '');
        out.push({ title: clean(r.title || 'Картинка'), thumb: thumb, image: full || thumb, url: page, source: clean(r.source || hostOf(page) || 'DuckDuckGo'), width: r.width | 0, height: r.height | 0 });
      });
      if (data && data.next) next = absUrl(data.next, 'https://duckduckgo.com/');
    } catch (e) {}
    return { results: out, next: next };
  };

  LS.parseOpenverse = function (data) {
    var out = [];
    try {
      ((data && data.results) || []).forEach(function (r) {
        if (!r) return;
        var full = safeUrl(r.url || ''), thumb = safeUrl(r.thumbnail || r.url || '');
        if (!thumb) return;
        out.push({ title: clean(r.title || 'Картинка'), thumb: thumb, image: full || thumb, url: safeUrl(r.foreign_landing_url || ''), source: clean(r.source || r.provider || 'Openverse'), width: r.width | 0, height: r.height | 0 });
      });
    } catch (e) {}
    return { results: out, page: (data && data.page) | 0, pageCount: (data && data.page_count) | 0 };
  };

  LS.parseSuggest = function (text) {
    var out = [], seen = {}, txt = String(text || '').trim();
    if (!txt) return out;
    var data;
    try { data = JSON.parse(txt); } catch (e) {
      var m = /^[^\(]*\(([\s\S]*)\)\s*;?\s*$/.exec(txt);
      if (!m) return out;
      try { data = JSON.parse(m[1]); } catch (e2) { return out; }
    }
    var arr = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : (Array.isArray(data) ? data : []);
    for (var i = 0; i < arr.length && out.length < 8; i++) {
      var s = typeof arr[i] === 'string' ? arr[i] : (arr[i] && (arr[i].phrase || arr[i].q)) || '';
      s = String(s).replace(/\s+/g, ' ').trim();
      if (!s || seen[s.toLowerCase()]) continue;
      seen[s.toLowerCase()] = 1;
      out.push(s);
    }
    return out;
  };

  LS.parseDdgAnswer = function (data) {
    if (!data || typeof data !== 'object') return null;
    var text = clean(data.AbstractText || data.Answer || data.Definition || '');
    if (!text) return null;
    var points = [];
    if (data.AbstractSource) points.push('Источник: ' + clean(data.AbstractSource));
    var rel = data.RelatedTopics || [];
    for (var i = 0; i < rel.length && points.length < 4; i++) {
      var t = rel[i];
      if (t && t.Text) points.push(clean(t.Text).slice(0, 160));
      else if (t && Array.isArray(t.Topics)) {
        for (var j = 0; j < t.Topics.length && points.length < 4; j++) if (t.Topics[j].Text) points.push(clean(t.Topics[j].Text).slice(0, 160));
      }
    }
    return { text: text, source: clean(data.AbstractSource || (data.Heading ? 'DuckDuckGo · ' + data.Heading : 'DuckDuckGo')), url: safeUrl(data.AbstractURL || ''), points: points };
  };

  LS.extractVqd = function (html) {
    var m = /vqd\s*[=:]\s*["']?([0-9][0-9-]{8,})/i.exec(String(html || ''));
    return m ? m[1] : '';
  };

  /* ---------- PROVIDERS ---------- */
  var URLS = {
    ddgHtml: function (q) { return 'https://html.duckduckgo.com/html/?q=' + enc(q) + '&kl=ru-ru'; },
    seznam: function (q) { return 'https://search.seznam.cz/?q=' + enc(q); },
    ddgImgPage: function (q) { return 'https://duckduckgo.com/?q=' + enc(q) + '&iax=images&ia=images&kl=ru-ru'; },
    ddgIjs: function (q, vqd) { return 'https://duckduckgo.com/i.js?l=ru-ru&o=json&q=' + enc(q) + '&vqd=' + enc(vqd) + '&f=,,,&p=1'; },
    openverse: function (q, page) { return 'https://api.openverse.org/v1/images/?q=' + enc(q) + '&page_size=20&page=' + (page || 1); },
    gsuggest: function (q) { return 'https://suggestqueries.google.com/complete/search?client=firefox&hl=ru&q=' + enc(q); },
    ddgAc: function (q) { return 'https://duckduckgo.com/ac/?q=' + enc(q) + '&kl=ru-ru&type=list'; },
    ddgIa: function (q) { return 'https://api.duckduckgo.com/?q=' + enc(q) + '&format=json&no_html=1&skip_disambig=1'; }
  };
  LS._urls = URLS;

  function safe(p, fallback) { return p.then(null, function () { return fallback; }); }
  function webFromDdg(q, nextUrl) {
    return request(nextUrl || URLS.ddgHtml(q)).then(function (r) {
      if (!r.ok) return null;
      var p = LS.parseDdgHtml(r.body);
      if (!p.results.length) return null;
      return { provider: 'DuckDuckGo', results: p.results, next: p.next };
    });
  }
  function webFromSeznam(q) {
    return request(URLS.seznam(q)).then(function (r) {
      if (!r.ok) return { provider: '', results: [], next: null };
      var p = LS.parseSeznam(r.body);
      return { provider: p.results.length ? 'Seznam' : '', results: p.results, next: p.next };
    });
  }
  function webSearch(q) { return webFromDdg(q).then(function (r) { return r || webFromSeznam(q); }); }
  function answerIa(q) { return getJson(URLS.ddgIa(q)).then(function (d) { return LS.parseDdgAnswer(d); }); }
  function ddgVqd(pageUrl) {
    return request(pageUrl).then(function (r) { return r.ok ? LS.extractVqd(r.body) : ''; });
  }
  function imagesSearch(q) {
    return ddgVqd(URLS.ddgImgPage(q)).then(function (vqd) {
      if (!vqd) return null;
      return getJson(URLS.ddgIjs(q, vqd)).then(function (d) {
        if (!d) return null;
        var p = LS.parseDdgImages(d);
        if (!p.results.length) return null;
        return { provider: 'DuckDuckGo', results: p.results, next: p.next, cursor: p.next ? { provider: 'ddg', next: p.next } : null };
      });
    }).then(function (res) {
      if (res) return res;
      return getJson(URLS.openverse(q, 1)).then(function (d) {
        var p = LS.parseOpenverse(d);
        var next = p.page && p.pageCount && p.page < p.pageCount ? p.page + 1 : 0;
        return { provider: p.results.length ? 'Openverse' : '', results: p.results, next: null, cursor: next ? { provider: 'openverse', page: next } : null };
      });
    });
  }
  function suggestOnce(q, key) {
    if (sugInflight[key]) return sugInflight[key];
    var p = request(URLS.gsuggest(q)).then(function (r) {
      var list = r.ok ? LS.parseSuggest(r.body) : [];
      if (list.length) return list;
      return request(URLS.ddgAc(q)).then(function (r2) { return r2.ok ? LS.parseSuggest(r2.body) : []; });
    }).then(function (list) {
      delete sugInflight[key];
      sugCache[key] = { t: Date.now(), v: list };
      return list;
    }, function () { delete sugInflight[key]; return []; });
    sugInflight[key] = p;
    return p;
  }
  LS.suggest = function (q) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (!q || offline) return Promise.resolve([]);
    var key = q.toLowerCase(), c = sugCache[key];
    if (c && Date.now() - c.t < SUG_TTL) return Promise.resolve(c.v);
    return suggestOnce(q, key);
  };

  function buildAnswer(ia, web) {
    if (ia && ia.text) {
      var pts = ia.points && ia.points.length ? ia.points.slice(0, 3) : [];
      return { text: ia.text, source: ia.source || 'DuckDuckGo', url: ia.url || '', points: pts };
    }
    if (web && web.results && web.results.length) {
      var t = web.results[0], pts3 = [];
      if (t.snippet) pts3.push('Подробности — в первом результате: ' + t.title);
      if (web.results[1]) pts3.push('Ещё один источник: ' + web.results[1].title + ' · ' + web.results[1].host);
      return { text: t.snippet || ('Лучший результат по запросу — «' + t.title + '» на сайте ' + t.host + '.'), source: t.host || 'Веб', url: t.url, points: pts3 };
    }
    return null;
  }

  function runSearch(q, cat) {
    if (cat === 'images') {
      return imagesSearch(q).then(function (r) {
        return { ok: r.results.length > 0, online: true, query: q, cat: cat, provider: r.provider, results: r.results, cursor: r.cursor, next: r.next };
      });
    }
    return Promise.all([
      safe(webSearch(q), { provider: '', results: [], next: null }),
      safe(answerIa(q), null)
    ]).then(function (arr) {
      var web = arr[0], ia = arr[1], providers = [];
      if (web.provider) providers.push(web.provider);
      if (ia && ia.text) providers.push('DuckDuckGo Instant Answer');
      var answer = buildAnswer(ia, web);
      return { ok: !!(web.results.length || answer), online: true, query: q, cat: 'all', provider: providers.join(' · '), providers: providers, webProvider: web.provider, answer: answer, web: web.results, next: web.next, cursor: web.next ? { provider: 'web', next: web.next } : null };
    });
  }

  LS.search = function (q, cat) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    cat = cat === 'images' ? 'images' : 'all';
    if (!q) return Promise.resolve({ ok: false, empty: true, query: '', cat: cat, online: !offline });
    if (offline) return Promise.resolve({ ok: false, offline: true, query: q, cat: cat, online: false });
    var key = cat + '|' + q.toLowerCase(), hit = cacheGet(key, CACHE_TTL);
    if (hit) return Promise.resolve(hit);
    if (inflight[key]) return inflight[key];
    var p = runSearch(q, cat).then(function (res) {
      delete inflight[key];
      if (res.ok) cachePut(key, res);
      return res;
    }, function () {
      delete inflight[key];
      return { ok: false, error: 'network', online: true, query: q, cat: cat, results: [], web: [] };
    });
    inflight[key] = p;
    return p;
  };

  LS.more = function (q, cat, cursor) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (!cursor || offline) return Promise.resolve({ ok: false, results: [], cursor: null });
    if (cursor.provider === 'openverse') {
      return getJson(URLS.openverse(q, cursor.page || 1)).then(function (d) {
        var p = LS.parseOpenverse(d);
        var next = p.page && p.pageCount && p.page < p.pageCount ? p.page + 1 : 0;
        return { ok: p.results.length > 0, results: p.results, cursor: next ? { provider: 'openverse', page: next } : null };
      });
    }
    if (cursor.provider === 'ddg' && cursor.next) {
      return getJson(cursor.next).then(function (d) {
        var p = LS.parseDdgImages(d);
        return { ok: p.results.length > 0, results: p.results, cursor: p.next ? { provider: 'ddg', next: p.next } : null };
      });
    }
    if (cursor.provider === 'web' && cursor.next) {
      return request(cursor.next).then(function (r) {
        if (!r.ok) return { ok: false, results: [], cursor: null };
        var p = /seznam\.cz/i.test(cursor.next) ? LS.parseSeznam(r.body) : LS.parseDdgHtml(r.body);
        return { ok: p.results.length > 0, results: p.results, cursor: p.next ? { provider: 'web', next: p.next } : null };
      });
    }
    return Promise.resolve({ ok: false, results: [], cursor: null });
  };

  LS.openUrl = function (url) {
    url = String(url || '');
    if (!/^https?:\/\//i.test(url)) return false;
    try {
      if (window.LoliSerApp && typeof window.LoliSerApp.openUrl === 'function') { window.LoliSerApp.openUrl(url); return true; }
    } catch (e) {}
    try { return !!window.open(url, '_blank', 'noopener,noreferrer'); } catch (e2) { return false; }
  };
})();
