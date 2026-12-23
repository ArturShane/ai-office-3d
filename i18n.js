/* AI-ОФИС 3D — English UI layer (partial). Toggle: #langBtn (RU/EN). */
(function () {
  'use strict';
  var DICT = {
    'Офис': 'Office', 'Пространство': 'Space', 'Продажи': 'Sales', 'Кабинет': 'Account', 'Главное меню': 'Menu', 'Город': 'City', 'Планета': 'Planet', 'CRM': 'CRM', 'Входящие': 'Inbox', 'Справка': 'Help', 'Документы': 'Docs', 'Команда': 'Team', 'Задачи': 'Tasks', 'Отчёты': 'Reports', 'Пульс': 'Pulse',
    'Профиль': 'Profile', 'Документы': 'Docs', 'Админ': 'Admin',
    'Модель': 'Model', 'Выйти': 'Log out', 'Войти': 'Log in', 'Создать аккаунт': 'Create account',
    'Продолжить как гость': 'Continue as guest', 'QR-код': 'QR code', 'Телефон': 'Phone',
    'Логин и пароль': 'Login & password', 'Обновить QR-код': 'Refresh QR code',
    'Обзор': 'Overview', 'Набережная': 'Embankment', 'Парк': 'Park', 'Восток': 'East', 'Сверху': 'Top',
    'Тур': 'Tour', 'Дождь': 'Rain', 'Снег': 'Snow', 'Авто': 'Auto', 'Звук': 'Sound', 'Снимок': 'Snapshot',
    'Видео': 'Video', 'Вопросы': 'Questions', 'Киоск': 'Kiosk', 'Салют': 'Fireworks', 'Прогулка': 'Walk',
    'Сценарий': 'Scenario', 'Опрос': 'Poll', 'Логотип': 'Logo', 'Панорама 360°': '360° panorama',
    'QR для гостей': 'Guest QR', 'День': 'Day', 'Золотой час': 'Golden hour', 'Сумерки': 'Dusk', 'Ночь': 'Night',
    'Задать вопрос': 'Ask a question', 'Остановить': 'Stop', 'Очистить': 'Clear', 'Скрыть': 'Hide',
    'Обновить': 'Refresh', 'Отправить': 'Send', 'Отмена': 'Cancel', 'Понятно, начать': 'Got it, start',
    'Что на ПК': 'What is on PC', 'Ночная смена': 'Night shift', 'Пиксель': 'Pixel', 'Дизайн': 'Design',
    'Смотреть': 'Watch', 'Стоп': 'Stop', 'Сброс': 'Reset', 'Запустить': 'Start',
    'По часам': 'By clock', 'Сезон: лето': 'Season: summer', 'Сезон: осень': 'Season: autumn', 'Сезон: зима': 'Season: winter',
    'Качество: высокое': 'Quality: high', 'Качество: среднее': 'Quality: medium', 'Качество: низкое': 'Quality: low',
    'Опрос для зрителей': 'Audience poll', 'Вопросы от зрителей': 'Audience questions', 'С чего начать': 'Getting started',
    'Гости по QR-коду': 'Guests via QR', 'Офис 3D агентов': 'Office 3D agents', 'AI-офис 3D': 'AI Office 3D'
  };
  var PREFIX = [['Качество: ', 'Quality: '], ['Сезон: ', 'Season: '], ['Следовать за экраном: ', 'Follow screen: '],
    ['Смотрят: ', 'Viewing: '], ['Открыт офис: ', 'Office opened: '], ['Вопрос от зрителя', 'Audience question']];
  var SMALL = { 'высокое': 'high', 'среднее': 'medium', 'низкое': 'low', 'лето': 'summer', 'осень': 'autumn', 'зима': 'winter', 'вкл': 'on', 'выкл': 'off' };
  var enabled = false, observer = null, timer = null;

  function tr(s) {
    if (!s) return s;
    var t = String(s).trim();
    if (!t) return s;
    if (DICT[t] !== undefined) return s.replace(t, DICT[t]);
    for (var i = 0; i < PREFIX.length; i++) {
      if (t.indexOf(PREFIX[i][0]) === 0) {
        var rest = t.slice(PREFIX[i][0].length).trim();
        return s.replace(t, PREFIX[i][1] + (SMALL[rest] || rest));
      }
    }
    return s;
  }
  function applyNode(n) {
    if (!n || n.nodeType !== 3) return;
    var p = n.parentNode;
    if (!p || /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) return;
    if (n.__ru === undefined) n.__ru = n.nodeValue;
    var out = tr(n.__ru);
    if (n.nodeValue !== out) n.nodeValue = out;
  }
  function applyAttrs() {
    var els = document.querySelectorAll('[placeholder],[title]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.hasAttribute('placeholder')) {
        if (el.dataset.ruPh === undefined) el.dataset.ruPh = el.getAttribute('placeholder');
        var pv = tr(el.dataset.ruPh);
        if (el.getAttribute('placeholder') !== pv) el.setAttribute('placeholder', pv);
      }
      if (el.hasAttribute('title')) {
        if (el.dataset.ruTi === undefined) el.dataset.ruTi = el.getAttribute('title');
        var tv = tr(el.dataset.ruTi);
        if (el.getAttribute('title') !== tv) el.setAttribute('title', tv);
      }
    }
  }
  function walk(root) {
    if (!document.createTreeWalker) return;
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
    var list = [];
    while (w.nextNode()) list.push(w.currentNode);
    for (var i = 0; i < list.length; i++) applyNode(list[i]);
  }
  function applyAll() {
    if (!enabled || !document.body) return;
    walk();
    applyAttrs();
  }
  function restore() {
    if (!document.body) return;
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
    while (w.nextNode()) {
      var n = w.currentNode;
      if (n.__ru !== undefined && n.nodeValue !== n.__ru) n.nodeValue = n.__ru;
    }
    var els = document.querySelectorAll('[placeholder],[title]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.dataset.ruPh !== undefined) el.setAttribute('placeholder', el.dataset.ruPh);
      if (el.dataset.ruTi !== undefined) el.setAttribute('title', el.dataset.ruTi);
    }
  }
  function startObs() {
    if (observer || !document.body) return;
    observer = new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = null; if (enabled) applyAll(); }, 80);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  function setLang(lang) {
    enabled = lang === 'en';
    document.documentElement.lang = enabled ? 'en' : 'ru';
    if (enabled) { applyAll(); startObs(); }
    else { if (observer) { observer.disconnect(); observer = null; } restore(); }
    try { localStorage.setItem('airoom.lang', enabled ? 'en' : 'ru'); } catch (e) { /* ignore */ }
    return enabled;
  }
  window.AI_I18N = { setLang: setLang, t: tr, getLang: function () { return enabled ? 'en' : 'ru'; } };
  try {
    if (localStorage.getItem('airoom.lang') === 'en') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setLang('en'); });
      else setLang('en');
    }
  } catch (e) { /* ignore */ }
})();
