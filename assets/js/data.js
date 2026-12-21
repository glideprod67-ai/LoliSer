/* LoliSer — данные интерфейса */
(function () {
  var D = window.LS_DATA = window.LS_DATA || {};

  D.STORAGE_KEY = 'loliser-v1';

  D.sites = {
    search: { name: 'LoliSer Поиск', domain: 'search.loliser.app', cover: 'cover-search', emoji: '🔎', fav: 'search', tint: 'linear-gradient(145deg,#8b5cf6,#d946ef)' },
    chat: { name: 'LoliChat', domain: 'chat.loliser.app', cover: 'cover-chat', emoji: '💬', fav: 'chat', tint: 'linear-gradient(145deg,#7c3aed,#c084fc)' }
  };

  D.suggestions = [
    { q: 'Что такое Tor?', sub: 'Поиск и ответ ИИ', icon: 'flame' },
    { q: 'Как работает VPN', sub: 'Приватность и сеть', icon: 'shield' },
    { q: 'Как защитить данные?', sub: 'Советы по безопасности', icon: 'lock' },
    { q: 'Как сайты следят за тобой', sub: 'Приватность в сети', icon: 'eye' },
    { q: 'Как работает искусственный интеллект', sub: 'Технологии', icon: 'sparkles' },
    { q: 'Что такое DNS', sub: 'Сеть и домены', icon: 'globe' }
  ];

  D.shieldToggles = [
    { id: 'track', title: 'Блокировка трекеров', desc: 'Не даём рекламным сетям следить за тобой', icon: 'eye', color: 'ic-violet', weight: 25 },
    { id: 'ads', title: 'Блокировка рекламы', desc: 'Убираем баннеры и всплывающие окна', icon: 'shield', color: 'ic-cyan', weight: 20 },
    { id: 'cookies', title: 'Очистка cookies', desc: 'Стираем cookies сразу после визита', icon: 'cookie', color: 'ic-amber', weight: 20 },
    { id: 'fp', title: 'Антиотпечаток', desc: 'Подменяем цифровой отпечаток браузера', icon: 'fingerprint', color: 'ic-rose', weight: 20 },
    { id: 'dns', title: 'Шифрование DNS', desc: 'Скрываем, какие сайты ты открываешь', icon: 'lock', color: 'ic-green', weight: 15 }
  ];

  D.locations = [
    { city: 'Амстердам', country: 'Нидерланды · узел NL-01', flag: '🇳🇱', ip: '185.•••.•••.42' },
    { city: 'Франкфурт', country: 'Германия · узел DE-04', flag: '🇩🇪', ip: '91.•••.•••.17' },
    { city: 'Цюрих', country: 'Швейцария · узел CH-02', flag: '🇨🇭', ip: '178.•••.•••.85' },
    { city: 'Сингапур', country: 'Сингапур · узел SG-03', flag: '🇸🇬', ip: '103.•••.•••.29' }
  ];

  D.initialLog = [
    { icon: 'shield', title: 'Щит LoliSer запущен', sub: 'Все модули защиты активны', time: 'сейчас' },
    { icon: 'eye', title: 'Остановлено 12 трекеров', sub: 'search.loliser.app', time: '2 мин' },
    { icon: 'cookie', title: 'Удалено 8 cookies', sub: 'После закрытия вкладки', time: '5 мин' },
    { icon: 'globe', title: 'Подключение к NL-01', sub: 'WireGuard · Амстердам', time: '8 мин' }
  ];

  D.chatPrompts = ['Что такое Tor?', 'Дай совет по приватности', 'Расскажи анекдот', 'Кто ты?'];

  D.chatWelcome = 'Привет! Я Loline — твой ИИ-собеседник в LoliSer 💜 Спроси меня о приватности, технологиях или просто поболтаем. Могу и поискать ответ в интернете.';
})();
