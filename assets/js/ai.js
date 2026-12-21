/* LoliSer — ИИ-движок Loline: подготовка движка, сценарии и ответы по живому поиску */
(function () {
  'use strict';
  var AI = window.LS_AI = {};
  var engineReady = false, enginePromise = null, engineCheckDone = false;

  function isOffline() {
    try { if (window.LS_SEARCH && typeof window.LS_SEARCH.isOffline === 'function' && window.LS_SEARCH.isOffline()) return true; } catch (e) {}
    return /[?&]offline=1/.test(location.search);
  }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (e) { return ''; } }
  function trimSnippet(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    return s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
  }

  /* ---------- ENGINE (optional local hook /api/ai) ---------- */
  function checkEngine() {
    if (isOffline()) return Promise.resolve(false);
    var f = window.fetch;
    if (typeof f !== 'function') return Promise.resolve(false);
    return new Promise(function (resolve) {
      var done = false, ctrl = null, timer = null;
      function fin(v) { if (done) return; done = true; if (timer) clearTimeout(timer); engineReady = !!v; resolve(!!v); }
      try { if (window.AbortController) ctrl = new AbortController(); } catch (e) {}
      timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} fin(false); }, 1200);
      try {
        f.call(window, '/api/ai/status', { method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined, headers: { Accept: 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (d) { fin(!!(d && d.engine)); })
          .catch(function () { fin(false); });
      } catch (e) { fin(false); }
    });
  }
  AI.prepare = function () {
    if (!enginePromise) {
      enginePromise = checkEngine().then(function (v) { engineCheckDone = true; return v; }, function () { engineCheckDone = true; return false; });
    }
    return enginePromise;
  };
  AI.statusLabel = function () { return (engineCheckDone || engineReady) ? 'ИИ готов' : 'ИИ готовится'; };
  AI.isEngine = function () { return engineReady; };

  function askEngine(text) {
    var f = window.fetch;
    if (typeof f !== 'function') return Promise.resolve('');
    return new Promise(function (resolve) {
      var done = false, ctrl = null, timer = null;
      function fin(v) { if (done) return; done = true; if (timer) clearTimeout(timer); resolve(v || ''); }
      try { if (window.AbortController) ctrl = new AbortController(); } catch (e) {}
      timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} fin(''); }, 25000);
      try {
        f.call(window, '/api/ai?q=' + encodeURIComponent(text), { method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined, headers: { Accept: 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (d) { fin(d && d.ok && d.text ? String(d.text) : ''); })
          .catch(function () { fin(''); });
      } catch (e) { fin(''); }
    });
  }

  /* ---------- SAFE MATH ---------- */
  function fmtNum(v) {
    if (!isFinite(v)) return '∞';
    var a = Math.abs(v);
    if (a !== 0 && (a >= 1e12 || a < 1e-6)) return String(v.toExponential(6)).replace('.', ',');
    return String(Number(v.toFixed(6))).replace('.', ',');
  }
  function parseMath(raw) {
    var s = String(raw || '').toLowerCase().replace(/ё/g, 'е');
    if (!/(посчитай|вычисли|сколько будет|реши|равно|\d\s*[+\-*/×÷^]\s*\d|\d\s*%\s*от)/.test(s)) return null;
    var m = /(\d+(?:[.,]\d+)?)\s*%\s*от\s*(\d+(?:[.,]\d+)?)/.exec(s);
    if (m) {
      var p = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.'));
      if (isFinite(p) && isFinite(b)) return fmtNum(p) + '% от ' + fmtNum(b) + ' = ' + fmtNum(p * b / 100) + '.';
    }
    var shown = s.replace(/сколько будет|посчитай|вычисли|реши|пожалуйста|скажи|чему равно|равно|=|\?/g, ' ').replace(/[×х]/g, '*').replace(/[÷:]/g, '/').trim();
    var expr = shown.replace(/\s+/g, '');
    if (!/^[0-9+\-*/().^]+$/.test(expr) || !/\d/.test(expr) || !/[+\-*/^]/.test(expr)) return null;
    var pos = 0;
    function peek() { return expr.charAt(pos); }
    function num() { var st = pos; while (/[0-9.]/.test(expr.charAt(pos))) pos++; if (st === pos) throw new Error('syntax'); var v = parseFloat(expr.slice(st, pos)); if (!isFinite(v)) throw new Error('syntax'); return v; }
    function factor() {
      if (peek() === '-') { pos++; return -factor(); }
      if (peek() === '+') { pos++; return factor(); }
      if (peek() === '(') { pos++; var v = sum(); if (peek() !== ')') throw new Error('syntax'); pos++; return v; }
      return num();
    }
    function power() { var a = factor(); if (peek() === '^') { pos++; return Math.pow(a, power()); } return a; }
    function term() {
      var v = power();
      while (peek() === '*' || peek() === '/') {
        var op = peek(); pos++; var b = power();
        if (op === '/') { if (b === 0) throw new Error('div0'); v /= b; } else v *= b;
      }
      return v;
    }
    function sum() {
      var v = term();
      while (peek() === '+' || peek() === '-') { var op = peek(); pos++; var b = term(); v = op === '+' ? v + b : v - b; }
      return v;
    }
    try {
      var val = sum();
      if (pos !== expr.length || !isFinite(val)) return null;
      return 'Считаю: ' + shown.replace(/\s+/g, ' ') + ' = ' + fmtNum(val) + '.';
    } catch (e) {
      return e && e.message === 'div0' ? 'На ноль делить нельзя — даже в тени 🙂' : null;
    }
  }

  /* ---------- SCENARIOS & KNOWLEDGE BASE ---------- */
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var DAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateText() {
    var d = new Date();
    var now = d.getHours() < 5 ? 'Доброй ночи' : d.getHours() < 12 ? 'Доброе утро' : d.getHours() < 18 ? 'Добрый день' : 'Добрый вечер';
    return now + '! Сегодня ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ' г., ' + DAYS[d.getDay()] + '.';
  }
  function timeText() {
    var d = new Date();
    return 'Сейчас ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' по времени устройства.';
  }

  function scenario(text) {
    var t = norm(text);
    if (!t) return null;
    if (/^(привет|здравствуй(те)?|хай|hello|hi|добрый (день|вечер)|доброе утро|салют|ку)(?:$|[\s!,.?])/.test(t)) {
      return 'Привет! Я Loline — ИИ-собеседник LoliSer 💜 Спроси о приватности, технологиях или просто поболтаем. Могу и поискать ответ в интернете.';
    }
    if (/(?:^|\s)(спасибо|благодарю|thanks|thx)(?:$|[\s!,.?])/.test(t)) {
      return 'Пожалуйста! Обращайся, если появятся ещё вопросы 💜';
    }
    if (/^(пока|до свидания|до встречи|прощай|bye)(?:$|[\s!,.?])/.test(t)) {
      return 'Пока! Вкладки и закладки останутся на месте, а следы — нет 👻';
    }
    if (/(кто ты|как тебя зовут|ты кто|ты бот|ты робот|ты человек|ты ии|ты нейросеть)/.test(t)) {
      return 'Я Loline — встроенный ИИ-собеседник LoliSer. Отвечаю сама и, если нужно, ищу свежую информацию в открытом интернете, а источники показываю кнопками под ответом.';
    }
    if (/(что ты умеешь|что умеешь|что можешь|твои возможности|чем помочь|как тобой пользоваться)/.test(t)) {
      return 'Я умею:\n• отвечать на вопросы о приватности, Tor, VPN, DNS, паролях и технологиях;\n• считать простые примеры, включая проценты («15% от 2400»);\n• искать ответ в интернете и присылать ссылки-источники;\n• подсказывать дату и время.\nПросто напиши вопрос — или открой поиск LoliSer.';
    }
    if (/(анекдот|шутк|рассмеши|прикол)/.test(t)) {
      return '— Почему браузер никогда не спорит с пользователем?\n— Потому что всегда держит всё в приватности 🙃\n\nИ ещё: «Сколько программистов нужно, чтобы вкрутить лампочку? — Ни одного, это проблема железа».';
    }
    if (/(который час|сколько времени|время сейчас|текущее время)/.test(t)) return timeText();
    if (/(какое сегодня число|какая сегодня дата|какое число|какая дата|сегодняшняя дата|какой сегодня день)/.test(t)) return dateText();
    var m = parseMath(text);
    if (m) return m;
    if (/(^|[^a-zа-я])(tor|тор)([^a-zа-я]|$)|\.onion|луков/.test(t)) {
      return 'Tor (The Onion Router) — анонимная сеть поверх обычного интернета. Трафик проходит через три узла — входной, средний и выходной, — и каждый знает только соседей. Сайты .onion открываются только внутри Tor. Это не панацея: выходной узел видит незашифрованный трафик, а скорость обычно ниже.';
    }
    if (/(vpn|впн)/.test(t)) {
      return 'VPN создаёт зашифрованный туннель между устройством и сервером. Сайты видят адрес VPN, а провайдер — только поток шифрованных данных. Помогает в открытых Wi-Fi и скрывает IP, но не делает тебя невидимым: сервисы всё ещё узнают по логину и cookies.';
    }
    if (/(dns|днс)/.test(t)) {
      return 'DNS — телефонная книга интернета: превращает имя сайта в IP-адрес. Обычный DNS-запрос часто идёт открыто, и провайдер видит, какие сайты ты открываешь. DNS over HTTPS (DoH) или DNS over TLS шифруют эти запросы — в LoliSer за это отвечает переключатель «Шифрование DNS».';
    }
    if (/(куки|cookie)/.test(t)) {
      return 'Cookies — небольшие файлы, которыми сайт запоминает тебя между визитами: вход, корзина, настройки. Полезны, но рекламные сети с их помощью следят за тобой по разным сайтам. Очистка cookies после визита ломает часть входа, зато мешает слежке.';
    }
    if (/(https|tls|ssl|сертификат)/.test(t)) {
      return 'HTTPS — это HTTP внутри шифрованного соединения TLS. Замок в адресной строке значит, что данные между тобой и сайтом зашифрованы и их нельзя незаметно подменить. Но HTTPS не скрывает от провайдера сам домен и не гарантирует, что сайт честный.';
    }
    if (/(парол|взлом|двухфактор)/.test(t)) {
      return 'Надёжный пароль длинный (от 14 символов), уникальный для каждого сервиса и хранится в менеджере паролей. Включи двухфакторную защиту, не вводи пароли по ссылкам из писем и проверяй адрес сайта. Один пароль на всё — самый частый способ потерять аккаунты.';
    }
    if (/(защит\w* данн|безопасн\w* данн|как защитить|обезопас)/.test(t)) {
      return 'Главные шаги для защиты данных:\n• ставь обновления системы и приложений;\n• включай двухфакторную защиту и уникальные пароли;\n• проверяй адрес сайта и не вводи данные по спешным ссылкам;\n• не выдавай лишние разрешения приложениям;\n• в браузере блокируй трекеры и очищай cookies.\nВ LoliSer за часть этого отвечает щит.';
    }
    if (/(слеж|трекер|отпечат|приватн\w* в интернет|анонимн)/.test(t)) {
      return 'Сайты следят за тобой через cookies, рекламные трекеры, отпечаток браузера и вход в аккаунты. Меньше следов помогают: блокировщик трекеров, очистка cookies, антиотпечаток, шифрованный DNS и отдельные приватные вкладки. Идеальной анонимности не бывает — важно понимать, от кого ты прячешься.';
    }
    if (/(нейросет|искусственн\w* интеллект|что такое ии|(^|[^а-яa-z])ии([^а-яa-z]|$)|(^|[^a-z])ai([^a-z]|$))/.test(t)) {
      return 'Искусственный интеллект — это программы, которые находят закономерности в данных и решают задачи: понимают текст, распознают изображения, пишут код. Современные языковые модели предсказывают продолжение текста и потому умеют вести диалог, но могут ошибаться — важные факты стоит проверять.';
    }
    if (/(космос|планет|вселенн|галактик|звезд|солнечн\w* систем)/.test(t)) {
      return 'Солнечная система — это Солнце и восемь планет: Меркурий, Венера, Земля, Марс, Юпитер, Сатурн, Уран и Нептун. Наша галактика Млечный Путь содержит сотни миллиардов звёзд, а наблюдаемая Вселенная — миллиарды галактик. Большая часть массы Вселенной приходится на тёмную материю и тёмную энергию.';
    }
    return null;
  }

  /* ---------- LIVE SEARCH ANSWERS ---------- */
  function searchAnswer(t) {
    var LS = window.LS_SEARCH;
    if (!LS || typeof LS.search !== 'function' || isOffline()) {
      return Promise.resolve({ text: 'Сейчас нет подключения к интернету, поэтому поискать в сети я не могу. Зато отвечу на вопросы о приватности, Tor, VPN, паролях и технологиях — или посчитаю пример.' });
    }
    return LS.search(t, 'all').then(function (res) {
      if (!res || !res.ok) {
        return { text: 'По запросу «' + t + '» в открытых источниках ничего не нашлось. Попробуй переформулировать или спроси меня о приватности, Tor, VPN, паролях и технологиях.' };
      }
      var sources = [], seen = {};
      function addSrc(title, url) {
        if (!url || seen[url] || sources.length >= 3) return;
        seen[url] = 1;
        sources.push({ title: trimSnippet(title || hostOf(url), 46), url: url });
      }
      if (res.answer && res.answer.text) {
        var text = res.answer.text;
        addSrc(res.answer.source || hostOf(res.answer.url), res.answer.url);
        (res.web || []).forEach(function (w) { addSrc(w.title, w.url); });
        if (res.answer.points && res.answer.points.length) {
          text += '\n\n' + res.answer.points.slice(0, 2).map(function (p) { return '• ' + p; }).join('\n');
        }
        return { text: text, sources: sources };
      }
      var web = res.web || [];
      if (web.length) {
        var lines = ['Вот что удалось найти по запросу «' + t + '»:'];
        web.slice(0, 3).forEach(function (w, i) {
          var sn = w.snippet ? ' — ' + trimSnippet(w.snippet, 150) : '';
          lines.push((i + 1) + '. ' + (w.title || w.host) + sn);
          addSrc(w.title || w.host, w.url);
        });
        return { text: lines.join('\n'), sources: sources };
      }
      return { text: 'По запросу «' + t + '» в открытых источниках ничего не нашлось. Попробуй переформулировать или спроси меня о приватности, Tor, VPN, паролях и технологиях.' };
    }, function () {
      return { text: 'Не получилось связаться с интернетом. Проверь подключение или спроси меня о приватности и технологиях — на эти темы я отвечу сама.' };
    });
  }

  AI.ask = function (raw) {
    var text = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!text) return Promise.resolve({ text: 'Напиши вопрос — я на связи 💜' });
    var quick = scenario(text);
    if (quick) return Promise.resolve({ text: quick });
    if (engineReady && !isOffline()) {
      return askEngine(text).then(function (ans) {
        if (ans) return { text: ans };
        return searchAnswer(text);
      });
    }
    return searchAnswer(text);
  };
})();
