/* LoliSer — страницы: поиск, картинки, читалка */
(function () {
  var P = window.LS_PAGES = window.LS_PAGES || {};

  function icon(n, cls) { return '<svg class="ic' + (cls ? ' ' + cls : '') + '"><use href="#i-' + n + '"/></svg>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  P.icon = icon; P.esc = esc;

  var STOP = ['что', 'такое', 'как', 'работает', 'тобой', 'зачем', 'нужен', 'нужна', 'это', 'или', 'для', 'про', 'под', 'над', 'они', 'твой', 'твои', 'меня', 'тебя', 'все', 'всё', 'сайты', 'сайт', 'за', 'на', 'по', 'из', 'от', 'до', 'ли', 'же', 'бы', 'не', 'ни', 'а', 'и', 'в', 'с', 'у', 'о', 'the', 'how', 'what', 'is'];
  function tokens(q) {
    return String(q || '').toLowerCase().replace(/[^a-zа-яё0-9\s]/gi, ' ').split(/\s+/).filter(function (w) { return w.length >= 2 && STOP.indexOf(w) < 0; });
  }
  P.highlight = function (text, query) {
    var out = esc(text), toks = tokens(query).filter(function (t) { return t.length >= 3; }).map(function (t) { return t.slice(0, Math.max(4, t.length - 2)); });
    toks.sort(function (a, b) { return b.length - a.length; });
    var done = [];
    toks.forEach(function (t) {
      if (done.indexOf(t) >= 0) return; done.push(t);
      var re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[а-яёa-z]*)', 'gi');
      out = out.replace(re, function (m) { return /<[^>]+>/.test(m) ? m : '<em>' + m + '</em>'; });
    });
    return out;
  };

  var FAV_BG = ['linear-gradient(140deg,#7c3aed,#c026d3)', 'linear-gradient(140deg,#0e7490,#38bdf8)', 'linear-gradient(140deg,#be185d,#fb7185)', 'linear-gradient(140deg,#047857,#34d399)', 'linear-gradient(140deg,#c2410c,#fbbf24)', 'linear-gradient(140deg,#4338ca,#818cf8)'];
  function favBg(s) { s = String(s || ''); var n = 0; for (var i = 0; i < s.length; i++) n = (n + s.charCodeAt(i)) % 97; return FAV_BG[n % FAV_BG.length]; }
  function plural(n, one, few, many) { n = Math.abs(n) % 100; var d = n % 10; if (n > 10 && n < 20) return many; if (d > 1 && d < 5) return few; if (d === 1) return one; return many; }
  P.plural = plural;

  function hostOnly(u) {
    try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (e) { return String(u || ''); }
  }

  /* ---------- SEARCH PAGE ---------- */
  P.searchPage = function (view) {
    var q = String(view.query || '').trim(), cat = view.cat === 'images' ? 'images' : 'all';
    var online = !(window.LS_SEARCH && window.LS_SEARCH.isOffline());
    var cats = [['all', 'Все'], ['images', 'Картинки']];
    var metaLeft, body;
    if (!q) {
      metaLeft = 'Введите запрос или выберите тему';
      body = P.searchLanding();
    } else if (online) {
      metaLeft = 'Ищем в открытых источниках…';
      body = P.searchLoading(cat);
    } else {
      metaLeft = 'Режим без сети';
      body = P.offlineNotice('offline');
    }
    return '<div class="page page-search" data-page="search">' +
      '<div class="search-pg-head">' +
        '<div class="sp-brand"><span class="sp-logo">' + icon('search') + '</span><span>Loli<b>Ser</b></span></div>' +
        '<form class="sp-form" data-search-form><input class="sp-input" type="search" value="' + esc(q) + '" placeholder="Поиск или адрес сайта" data-search-input aria-label="Поисковый запрос" spellcheck="false">' +
        '<button class="sp-submit" type="submit" aria-label="Найти">' + icon('search') + '</button></form>' +
        '<div class="sp-meta"><span>' + esc(metaLeft) + '</span><span>Приватный поиск · без истории</span></div>' +
        '<div class="sp-cats">' + cats.map(function (c) { return '<button class="sp-cat' + (c[0] === cat ? ' is-active' : '') + '" type="button" data-search-cat="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      '</div><div class="sp-results" id="spResults">' + body + '</div>' +
      '<p class="pg-foot">' + icon('shield') + ' LoliSer Поиск не сохраняет запросы</p></div>';
  };

  P.searchLanding = function () {
    var topics = ['Что такое Tor', 'Как работает VPN', 'Приватность в интернете', 'Нейросети 2026', 'Космос и планеты', 'Как защитить данные?'];
    return '<div class="sp-landing">' +
      '<div class="sp-landing-art"><span>' + icon('globe') + '</span></div>' +
      '<b>Спроси у интернета — без следа</b>' +
      '<span class="sp-landing-sub">LoliSer Поиск ищет по открытому интернету: ответы, сайты и картинки. Страницы открываются прямо здесь. Запросы не сохраняются.</span>' +
      '<div class="sp-topics-label">Популярные темы</div>' +
      '<div class="sp-topics">' + topics.map(function (t) { return '<button class="sp-topic" type="button" data-search-topic="' + esc(t) + '">' + icon('search') + '<span>' + esc(t) + '</span></button>'; }).join('') + '</div>' +
      '</div>';
  };

  P.searchLoading = function (cat) {
    var label = cat === 'images' ? 'картинки' : 'сайты и ответы';
    return '<div class="sp-loading"><div class="sp-loading-note"><span class="sk-spinner"></span>Ищем в открытых источниках: ' + label + '…</div>' +
      '<div class="sk sk-card"></div><div class="sk sk-card"></div><div class="sk sk-line" style="width:88%"></div><div class="sk sk-line" style="width:64%"></div></div>';
  };

  P.offlineNotice = function (kind) {
    var text = kind === 'error'
      ? 'Открытые источники не ответили. Проверь подключение и попробуй ещё раз.'
      : 'Режим без сети: онлайн-поиск недоступен. Подключись к интернету и повтори запрос.';
    return '<div class="sp-notice">' + icon('wifi') + '<span>' + text + '</span></div>';
  };

  P.onlineAnswer = function (a, q) {
    if (!a || !a.text) return '';
    var hasUrl = /^https?:\/\//i.test(a.url || '');
    return '<div class="ai-answer"><div class="ai-head"><span class="ai-logo">' + icon('sparkles') + '</span><b>LoliSer AI</b><span class="pg-tag">коротко</span></div>' +
      '<p>' + esc(a.text) + '</p>' +
      (a.points && a.points.length ? '<ul class="ai-points">' + a.points.slice(0, 4).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' : '') +
      (a.source ? '<div class="ai-src">' + icon('link') + '<span>' + esc(a.source) + '</span></div>' : '') +
      '<div class="ai-actions"><button class="pg-btn pg-btn-accent" type="button" data-ask-ai="' + esc(q) + '">' + icon('chat') + 'Спросить Loline</button>' +
      (hasUrl ? '<button class="pg-btn" type="button" data-open-url="' + esc(a.url) + '">' + icon('arrow-right') + 'Открыть в LoliSer</button>' : '') + '</div></div>';
  };

  P.onlineWebCard = function (r, q) {
    if (!r || !r.url) return '';
    var host = r.host || r.site || 'site';
    var letter = esc(String(host).replace(/^www\./i, '').charAt(0).toUpperCase() || 'S');
    return '<button class="result-card" type="button" data-open-url="' + esc(r.url) + '">' +
      '<div class="res-head"><span class="res-fav res-fav-txt" style="background:' + favBg(host) + '">' + letter + '</span>' +
      '<span class="res-site"><b>' + esc(host) + '</b><span>' + esc(r.site || host) + '</span></span>' +
      '<span class="res-lock">' + icon('lock') + '</span></div>' +
      '<h3>' + P.highlight(r.title || host, q) + '</h3>' + (r.snippet ? '<p>' + P.highlight(r.snippet, q) + '</p>' : '') +
      '<div class="res-foot">' + icon('globe') + '<span>откроется в LoliSer</span><span class="res-go">Открыть ' + icon('arrow-right') + '</span></div></button>';
  };

  P.onlineAll = function (res, q) {
    var out = '';
    if (res.answer) out += P.onlineAnswer(res.answer, q);
    if (res.web && res.web.length) {
      out += '<div class="pg-sec-title pg-sec-inline">Веб-результаты <span>' + esc(res.webProvider || 'открытый веб') + ' · ' + res.web.length + '</span></div>';
      out += res.web.map(function (r) { return P.onlineWebCard(r, q); }).join('');
    }
    if (res.cursor) out += P.searchMoreBtn('Показать ещё результаты');
    if (!out) return P.searchEmpty(q);
    return out;
  };

  P.onlineImageTiles = function (items, q, offset) {
    return (items || []).map(function (im, k) {
      if (!im || !im.thumb) return '';
      var bg = 'bg-' + (((offset || 0) + k) % 6 + 1), size = im.width && im.height ? im.width + '×' + im.height : '';
      return '<button class="img-tile img-real ' + bg + '" type="button" data-open-image="1" data-img-bg="' + bg + '" data-img-thumb="' + esc(im.thumb) + '" data-img-full="' + esc(im.image || im.thumb) + '" data-img-url="' + esc(im.url || '') + '" data-img-title="' + esc(im.title || 'Картинка') + '" data-img-source="' + esc(im.source || '') + '" data-img-size="' + esc(size) + '">' +
        '<img src="' + esc(im.thumb) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><b>' + esc(im.title || 'Картинка') + '</b></button>';
    }).join('');
  };

  P.onlineImages = function (res, q) {
    var items = res.results || [];
    if (!items.length) return P.searchEmpty(q);
    return '<div class="sp-src-line sp-src-images">' + icon('image') + '<span>' + esc(res.provider || 'Картинки') + ' · ' + items.length + ' ' + plural(items.length, 'картинка', 'картинки', 'картинок') + '</span></div>' +
      '<div class="img-grid">' + P.onlineImageTiles(items, q, 0) + '</div>' + (res.cursor ? P.searchMoreBtn('Показать ещё картинки') : '');
  };

  P.searchMoreBtn = function (label) {
    return '<button class="sp-more" type="button" data-search-more="1">' + icon('chevron-down') + '<span>' + esc(label || 'Показать ещё') + '</span></button>';
  };

  P.searchEmpty = function (q) {
    return '<div class="sheet-empty sp-empty"><span class="empty-ic">' + icon('ghost') + '</span><b>Ничего не нашлось</b>' +
      '<span>По запросу «' + esc(q) + '» открытые источники ничего не вернули. Попробуй сформулировать иначе или спроси Loline.</span>' +
      '<div class="confirm-actions"><button class="btn btn-accent" type="button" data-ask-ai="' + esc(q) + '">' + icon('sparkles') + '<span>Спросить Loline</span></button></div></div>';
  };

  P.searchMeta = function (cat, res) {
    if (!res || !res.ok) return '';
    var n = cat === 'all' ? (res.web || []).length : (res.results || []).length;
    var prov = String(res.provider || '').split(' · ')[0];
    return 'Найдено ' + n + ' ' + plural(n, 'результат', 'результата', 'результатов') + (prov ? ' · ' + prov : '');
  };

  /* ---------- READER (SITE VIEW) ---------- */
  function blocksToHtml(blocks) {
    var out = '', inList = false;
    (blocks || []).forEach(function (b) {
      if (!b) return;
      if (b.t === 'li') {
        if (!inList) { out += '<ul>'; inList = true; }
        out += '<li>' + esc(b.text) + '</li>';
        return;
      }
      if (inList) { out += '</ul>'; inList = false; }
      if (b.t === 'h2') out += '<h2>' + esc(b.text) + '</h2>';
      else if (b.t === 'h3') out += '<h3>' + esc(b.text) + '</h3>';
      else if (b.t === 'q') out += '<blockquote>' + esc(b.text) + '</blockquote>';
      else if (b.t === 'img' && b.src) out += '<figure class="reader-figure"><img class="reader-img" src="' + esc(b.src) + '" alt="' + esc(b.alt || '') + '" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>';
      else if (b.text) out += '<p>' + esc(b.text) + '</p>';
    });
    if (inList) out += '</ul>';
    return out;
  }

  P.sitePage = function (view, data) {
    data = data || {};
    var url = data.url || view.url || view.domain || '';
    var title = data.title || view.title || 'Страница';
    var site = data.site || data.host || hostOnly(url);
    var online = !(window.LS_SEARCH && window.LS_SEARCH.isOffline());
    var html = '<div class="page page-site" data-page="site">' +
      '<div class="reader-top"><span class="reader-site">' + icon(online ? 'lock' : 'wifi') + '<span>' + esc(site) + '</span></span>' +
      '<div class="reader-actions">' +
        '<button class="reader-act" type="button" data-toggle-bookmark="' + esc('site:' + url + '|' + title) + '" aria-label="В закладки">' + icon('bookmark') + '</button>' +
        '<button class="reader-act" type="button" data-action="reload-page" aria-label="Обновить страницу">' + icon('refresh') + '</button>' +
      '</div></div>' +
      '<div class="reader-head"><h1 class="reader-title">' + esc(title) + '</h1>' +
      '<div class="reader-meta"><b>' + esc(site) + '</b><span>·</span><span>читается в LoliSer без слежки</span></div></div>';
    if (data.image && /^https?:\/\//i.test(data.image)) {
      html += '<figure class="reader-figure"><img class="reader-img" src="' + esc(data.image) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>';
    }
    html += '<div class="reader-body">' + blocksToHtml(data.blocks) + '</div>' +
      '<div class="reader-source"><b>Источник</b><span>' + esc(url) + '</span>' +
      '<button class="btn btn-accent" type="button" data-open-external="' + esc(url) + '">' + icon('external') + '<span>Открыть оригинал</span></button></div>' +
      '<p class="pg-foot">' + icon('ghost') + ' Упрощённый вид страницы · LoliSer не сохраняет историю</p></div>';
    return html;
  };

  P.siteLoading = function (url) {
    var host = hostOnly(url);
    return '<div class="page page-site" data-page="site">' +
      '<div class="reader-top"><span class="reader-site">' + icon('lock') + '<span>' + esc(host) + '</span></span></div>' +
      '<div class="reader-head"><div class="sk sk-line" style="width:86%;height:22px"></div><div class="sk sk-line" style="width:48%"></div></div>' +
      '<div class="sk sk-card"></div><div class="sk sk-line" style="width:92%"></div><div class="sk sk-line" style="width:78%"></div><div class="sk sk-line" style="width:85%"></div>' +
      '<div class="sk-loading-note"><span class="sk-spinner"></span>Открываем страницу в LoliSer…</div></div>';
  };

  P.siteError = function (url, msg) {
    var host = hostOnly(url);
    return '<div class="page page-site" data-page="site">' +
      '<div class="reader-top"><span class="reader-site">' + icon('globe') + '<span>' + esc(host) + '</span></span>' +
      '<div class="reader-actions"><button class="reader-act" type="button" data-toggle-bookmark="' + esc('site:' + url + '|' + host) + '" aria-label="В закладки">' + icon('bookmark') + '</button></div></div>' +
      '<div class="reader-error"><span class="empty-ic">' + icon('globe') + '</span><b>Не удалось открыть страницу</b>' +
      '<span>' + esc(msg || 'Проверь подключение и попробуй ещё раз.') + '</span>' +
      '<div class="confirm-actions"><button class="btn btn-accent" type="button" data-action="reload-page">' + icon('refresh') + '<span>Повторить</span></button>' +
      '<button class="btn btn-ghost" type="button" data-open-external="' + esc(url) + '">' + icon('external') + '<span>Оригинал</span></button></div></div>' +
      '<p class="pg-foot">' + icon('lock') + ' ' + esc(host) + '</p></div>';
  };

  /* Заглушка под нативным окном сайта в APK: сам сайт рисуется поверх в оригинальном виде */
  P.siteNative = function (view) {
    var url = view.url, host = hostOnly(url), title = view.title || host;
    return '<div class="page page-site" data-page="site">' +
      '<div class="reader-top"><span class="reader-site">' + icon('lock') + '<span>' + esc(host) + '</span></span>' +
      '<div class="reader-actions"><button class="reader-act" type="button" data-toggle-bookmark="' + esc('site:' + url + '|' + title) + '" aria-label="В закладки">' + icon('bookmark') + '</button></div></div>' +
      '<div class="reader-error"><span class="empty-ic">' + icon('globe') + '</span><b>' + esc(title) + '</b>' +
      '<span>' + esc(host) + '</span>' +
      '<div class="confirm-actions"><button class="btn btn-accent" type="button" data-action="reload-page">' + icon('refresh') + '<span>Открыть сайт</span></button></div></div>' +
      '<p class="pg-foot">' + icon('lock') + ' ' + esc(host) + '</p></div>';
  };
})();
