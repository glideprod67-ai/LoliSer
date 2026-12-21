/* LoliSer — чат, скелетон и нижние листы */
(function () {
  var D = window.LS_DATA, P = window.LS_PAGES, icon = P.icon, esc = P.esc;

  function hostOf(u) {
    try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (e) { return String(u || ''); }
  }

  /* ---------- CHAT ---------- */
  P.chatMsg = function (m) {
    if (m.who === 'user') {
      return '<div class="msg user"><div class="msg-bubble">' + esc(m.text) + '</div>' + (m.time ? '<span class="msg-meta">' + esc(m.time) + '</span>' : '') + '</div>';
    }
    var src = '';
    if (m.sources && m.sources.length) {
      src = '<div class="msg-sources">' + m.sources.slice(0, 3).map(function (s) {
        if (!s || !s.url) return '';
        return '<button class="msg-src" type="button" data-open-url="' + esc(s.url) + '">' + icon('link') + '<span>' + esc(s.title || hostOf(s.url)) + '</span></button>';
      }).join('') + '</div>';
    }
    return '<div class="msg bot"><div class="msg-bubble">' + esc(m.text) + '</div>' + src + (m.time ? '<span class="msg-meta">Loline · ' + esc(m.time) + '</span>' : '') + '</div>';
  };

  P.typingHtml = '<div class="msg bot" id="chatTyping"><div class="msg-bubble msg-typing"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div></div>';

  P.chatPage = function (tab) {
    var msgs = [{ who: 'bot', text: D.chatWelcome }].concat((tab && tab.chat) || []);
    return '<div class="page page-chat" data-page="chat">' +
      '<div class="chat-intro"><span class="chat-intro-ava"><img src="assets/img/avatar-192.jpg" alt=""></span><div><b>Loline <span class="status-dot"></span></b><span>ИИ-собеседник LoliSer · отвечает сам и ищет в интернете</span></div></div>' +
      '<div class="chat-messages" id="chatMessages">' + msgs.map(P.chatMsg).join('') + '</div>' +
      '<div class="chat-panel"><div class="chat-prompts" id="chatPrompts">' +
      D.chatPrompts.map(function (p) { return '<button class="chat-prompt" type="button" data-chat-prompt="' + esc(p) + '">' + icon('sparkles') + esc(p) + '</button>'; }).join('') +
      '</div><form class="chat-form" id="chatForm" autocomplete="off"><input class="chat-input" id="chatInput" type="text" placeholder="Напиши Loline…" maxlength="300" aria-label="Сообщение для Loline">' +
      '<button class="chat-send" type="submit" aria-label="Отправить">' + icon('send') + '</button></form></div></div>';
  };

  /* ---------- SKELETON ---------- */
  P.skeleton = function (domain) {
    return '<div class="page-skeleton"><div class="sk-row"><div class="sk sk-circle"></div><div style="flex:1"><div class="sk sk-line" style="width:55%"></div><div class="sk sk-line" style="width:35%;margin-bottom:0"></div></div></div>' +
      '<div class="sk sk-card"></div><div class="sk sk-line" style="width:90%"></div><div class="sk sk-line" style="width:76%"></div><div class="sk sk-line" style="width:84%;margin-bottom:18px"></div>' +
      '<div><span class="sk sk-chip"></span><span class="sk sk-chip"></span><span class="sk sk-chip"></span></div>' +
      '<div class="sk-loading-note"><span class="sk-spinner"></span>Загружаем ' + esc(domain) + ' приватно…</div></div>';
  };

  /* ---------- SHEETS ---------- */
  function menuRow(act, ic, col, title, sub, attrs, danger) {
    return '<button class="menu-item' + (danger ? ' is-danger' : '') + '" type="button" data-action="' + act + '"' + (attrs || '') + '>' +
      '<span class="row-ic ' + col + '">' + icon(ic) + '</span><span class="menu-text"><b>' + title + '</b><span>' + esc(sub) + '</span></span>' + icon('chevron-right', 'row-chev') + '</button>';
  }

  P.menuSheet = function (domain, bm, link) {
    var out = '';
    out += menuRow('new-tab-from-browser', 'plus', 'ic-violet', 'Новая вкладка', 'Открыть чистую приватную вкладку');
    out += menuRow('reload-page', 'refresh', 'ic-cyan', 'Обновить страницу', domain || 'loliser.app');
    if (bm && bm.raw) {
      out += '<button class="menu-item' + (bm.on ? ' is-bookmarked' : '') + '" type="button" data-toggle-bookmark="' + esc(bm.raw) + '">' +
        '<span class="row-ic ic-rose">' + icon('bookmark') + '</span><span class="menu-text"><b><span data-bm-label>' + (bm.on ? 'В закладках' : 'В закладки') + '</span></b><span>Сохранить страницу в LoliSer</span></span>' + icon('chevron-right', 'row-chev') + '</button>';
    }
    out += menuRow('browser-home', 'home', 'ic-amber', 'На главную', 'Вернуться к стартовой LoliSer');
    out += menuRow('sheet-history', 'clock', 'ic-blue', 'История', 'Посмотреть, что открывал');
    out += menuRow('sheet-bookmarks', 'bookmark', 'ic-rose', 'Закладки', 'Сохранённые страницы');
    if (link) out += menuRow('copy-link', 'link', 'ic-green', 'Скопировать ссылку', 'Адрес страницы в буфер', ' data-link="' + esc(link) + '"');
    out += menuRow('close-current-tab', 'x', 'ic-slate', 'Закрыть вкладку', 'Страница исчезнет без следа', '', true);
    return out + '<div class="sheet-sep"></div><p class="soft-note" style="margin:8px 10px 4px">' + icon('ghost') + 'Действия в меню работают только внутри LoliSer.</p>';
  };

  P.historySheet = function (state) {
    if (!state.history.length) return '<div class="sheet-empty"><span class="empty-ic">' + icon('clock') + '</span><b>История пуста</b><span>Здесь появятся страницы, которые ты открывал в этой сессии.</span><button class="btn btn-accent" type="button" data-action="sheet-close">Понятно</button></div>';
    return state.history.slice().reverse().map(function (h, ri) {
      var i = state.history.length - 1 - ri;
      return '<button class="hist-item" type="button" data-open-history="' + i + '"><span class="hist-emoji ' + h.bg + '">' + h.emoji + '</span><span class="hist-text"><b>' + esc(h.title) + '</b><span>' + esc(h.domain) + '</span></span><span class="hist-time">' + esc(h.time) + '</span></button>';
    }).join('') + '<div class="sheet-sep"></div><button class="btn btn-ghost btn-wide" type="button" data-action="clear-history">' + icon('trash') + '<span>Очистить историю</span></button>';
  };

  P.bookmarksSheet = function (state) {
    var keys = Object.keys(state.bookmarks);
    if (!keys.length) return '<div class="sheet-empty"><span class="empty-ic">' + icon('bookmark') + '</span><b>Закладок пока нет</b><span>Нажми «В закладки» на открытой странице — и она появится здесь.</span><button class="btn btn-accent" type="button" data-action="sheet-close">Понятно</button></div>';
    return keys.map(function (k) {
      var b = state.bookmarks[k];
      return '<button class="hist-item" type="button" data-open-bookmark="' + esc(k) + '"><span class="hist-emoji ' + b.bg + '">' + b.emoji + '</span><span class="hist-text"><b>' + esc(b.title) + '</b><span>' + esc(b.domain) + '</span></span>' + icon('chevron-right', 'row-chev') + '</button>';
    }).join('') + '<div class="sheet-sep"></div><button class="btn btn-ghost btn-wide" type="button" data-action="clear-bookmarks">' + icon('trash') + '<span>Удалить все закладки</span></button>';
  };

  P.profileSheet = function (state) {
    return '<div class="profile-hero"><span class="profile-hero-avatar"><img src="assets/img/avatar-512.jpg" alt="Аватар LoliSer"></span><b>Гость LoliSer</b><span>ID 7F3A · приватный профиль</span></div>' +
      '<div class="profile-stats"><div><b>' + state.tabs.length + '</b><span>вкладок</span></div><div><b>' + state.stats.trackers + '</b><span>трекеров скрыто</span></div><div><b>' + Object.keys(state.bookmarks).length + '</b><span>закладок</span></div></div>' +
      '<button class="menu-item" type="button" data-action="features"><span class="row-ic ic-violet">' + icon('sparkles') + '</span><span class="menu-text"><b>Что умеет LoliSer</b><span>Поиск, сайты, загрузки, реклама и чат</span></span>' + icon('chevron-right', 'row-chev') + '</button>' +
      '<button class="menu-item" type="button" data-action="go-settings"><span class="row-ic ic-cyan">' + icon('sliders') + '</span><span class="menu-text"><b>Настройки</b><span>Анимации, вкладки, приватность</span></span>' + icon('chevron-right', 'row-chev') + '</button>' +
      '<button class="menu-item" type="button" data-action="reset-app"><span class="row-ic ic-slate">' + icon('trash') + '</span><span class="menu-text"><b>Сбросить данные LoliSer</b><span>Вкладки, история и настройки</span></span>' + icon('chevron-right', 'row-chev') + '</button>';
  };

  P.featuresSheet = function () {
    var items = [
      ['shield', 'ic-violet', 'LoliSer Щит', 'Пять модулей защиты, оценка 0–100%, живой журнал и смена локации.'],
      ['search', 'ic-cyan', 'Умный поиск', 'Подсказки, категории, ответы и подсветка слов в результатах.'],
      ['globe', 'ic-green', 'Оригинальные сайты', 'Результат или закладка открываются как настоящий сайт прямо внутри LoliSer.'],
      ['arrow-up', 'ic-amber', 'Загрузка файлов', 'Скачивай файлы с сайтов — они сохраняются в «Загрузки» телефона.'],
      ['eye', 'ic-rose', 'Блокировка рекламы', 'Рекламные баннеры, всплывающие окна и трекеры не загружаются на сайтах.'],
      ['globe', 'ic-blue', 'Браузер по умолчанию', 'В настройках можно выбрать LoliSer для открытия ссылок из других приложений.'],
      ['chat', 'ic-cyan', 'Loline — ИИ-чат', 'Отвечает на вопросы, ищет в интернете и показывает источники.'],
      ['tabs', 'ic-violet', 'Вкладки и закладки', 'У каждой вкладки своя история переходов, а сохранённые страницы видны на главной.']
    ];
    return items.map(function (it) { return '<div class="feature-item"><span class="row-ic ' + it[1] + '">' + icon(it[0]) + '</span><div><b>' + it[2] + '</b><span>' + it[3] + '</span></div></div>'; }).join('') +
      '<div class="sheet-sep"></div><p class="soft-note" style="margin:10px 6px 4px">' + icon('info') + 'Поиск, сайты, загрузки, блокировка рекламы, браузер по умолчанию и Loline работают по-настоящему; часть остальных показателей щита — условная.</p>';
  };

  P.confirmSheet = function (text, okLabel) {
    return '<div class="confirm-box"><div class="empty-ic">' + icon('trash') + '</div><p>' + text + '</p><div class="confirm-actions">' +
      '<button class="btn btn-ghost" type="button" data-action="sheet-close">Отмена</button>' +
      '<button class="btn btn-danger" type="button" data-action="confirm-reset">' + icon('refresh') + '<span>' + (okLabel || 'Сбросить') + '</span></button></div></div>';
  };

  P.realImageSheet = function (d) {
    d = d || {};
    var full = /^https?:\/\//i.test(d.full || '') ? d.full : (d.thumb || '');
    var thumb = /^https?:\/\//i.test(d.thumb || '') ? d.thumb : full;
    var page = /^https?:\/\//i.test(d.url || '') ? d.url : '';
    var size = /^\d+×\d+$/.test(d.size || '') ? ' · ' + d.size : '';
    return '<div class="img-preview img-preview-real ' + (d.bg || 'bg-3') + '">' +
      (full ? '<img src="' + esc(full) + '" data-fallback-src="' + esc(thumb) + '" alt="' + esc(d.title || '') + '" referrerpolicy="no-referrer">' : '') +
      '<b>' + esc(d.title || 'Картинка') + '</b></div>' +
      '<div class="img-real-meta"><b>' + esc(d.title || 'Картинка') + '</b><span>' + icon('image') + '<span>' + esc(d.source || 'Открытый источник') + size + '</span></span></div>' +
      '<div class="confirm-actions">' +
      (page ? '<button class="btn btn-accent" type="button" data-open-url="' + esc(page) + '">' + icon('globe') + '<span>Открыть страницу</span></button>' : '') +
      (full ? '<button class="btn btn-ghost" type="button" data-open-external="' + esc(full) + '">' + icon('image') + '<span>Оригинал</span></button>' : '') +
      '</div>' +
      '<p class="soft-note" style="margin:10px 6px 4px">' + icon('info') + 'Картинка загружается из открытого источника. LoliSer не хранит её у себя.</p>';
  };
})();
