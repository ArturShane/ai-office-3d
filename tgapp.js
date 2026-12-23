/* AI-Офис 3D — Telegram Mini App: история кодов подтверждения */
(function () {
  'use strict';
  var tg = (window.Telegram && window.Telegram.WebApp) || null;
  if (tg) { try { tg.ready(); tg.expand(); } catch (e) { /* ignore */ } }

  function initData() { return (tg && tg.initData) || ''; }
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function fmt(ts) {
    try {
      return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }
  function statusLabel(s) {
    return ({ sent: 'Отправлен', used: 'Использован', expired: 'Истёк', superseded: 'Заменён', confirmed: 'Подтверждён', rejected: 'Отклонён' })[s] || String(s || '');
  }
  function kindLabel(k) {
    return ({ portal: 'Вход в личный кабинет', guard: 'Код входа на ПК' })[k] || 'Код подтверждения';
  }
  function setMsg(text) { var el = $('msg'); if (el) el.textContent = text || ''; }

  async function api(path, body) {
    var r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ initData: initData() }, body || {}))
    });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error || ('Ошибка ' + r.status));
    return d;
  }

  function render(entries) {
    var list = $('list');
    var count = $('count');
    var clear = $('clear');
    if (!list) return;
    if (count) count.textContent = String(entries.length);
    if (clear) clear.disabled = entries.length === 0;
    if (!entries.length) {
      list.innerHTML = '<div class="empty">Кодов пока нет.<br>Когда бот отправит код подтверждения, он появится здесь.</div>';
      return;
    }
    list.innerHTML = entries.map(function (e) {
      var st = String(e.status || 'sent');
      return '<div class="item">' +
        '<div class="top"><span class="kind">' + esc(kindLabel(e.kind)) + '</span><span class="status ' + esc(st) + '">' + esc(statusLabel(st)) + '</span></div>' +
        '<div class="code">' + esc(e.code || '—') + '</div>' +
        '<div class="meta">' + (e.account ? esc(e.account) + ' · ' : '') + esc(fmt(e.ts)) +
        (e.usedAt ? ' · использован ' + esc(fmt(e.usedAt)) : (e.exp ? ' · действует до ' + esc(fmt(e.exp)) : '')) + '</div>' +
        '</div>';
    }).join('');
  }

  async function load() {
    if (!initData()) {
      var list = $('list');
      if (list) list.innerHTML = '<div class="empty">Откройте это мини-приложение из Telegram-бота: меню «Коды» или команда <b>/codes</b>.</div>';
      setMsg('Telegram не передал данные авторизации. Откройте мини-приложение кнопкой в боте.');
      return;
    }
    setMsg('');
    try {
      var d = await api('/api/guard/app/history', {});
      if (!d || !d.ok) {
        setMsg((d && d.error) || 'Не удалось загрузить историю');
        if ($('list')) $('list').innerHTML = '<div class="empty">История недоступна.</div>';
        return;
      }
      $('account').textContent = d.account || 'Владелец';
      render(Array.isArray(d.entries) ? d.entries : []);
    } catch (e) {
      setMsg((e && e.message) || 'Нет связи с сервером');
    }
  }

  function clearHistory() {
    if (!initData()) { setMsg('Откройте мини-приложение из Telegram-бота.'); return; }
    var run = async function () {
      try {
        var d = await api('/api/guard/app/history/clear', {});
        if (!d || !d.ok) { setMsg((d && d.error) || 'Не удалось очистить историю'); return; }
        setMsg('');
        await load();
      } catch (e) { setMsg((e && e.message) || 'Нет связи с сервером'); }
    };
    if (tg && typeof tg.showConfirm === 'function') {
      tg.showConfirm('Очистить всю историю кодов? Это действие нельзя отменить.', function (ok) { if (ok) run(); });
    } else if (window.confirm('Очистить всю историю кодов?')) {
      run();
    }
  }

  function init() {
    var r = $('refresh'); if (r) r.addEventListener('click', load);
    var c = $('clear'); if (c) c.addEventListener('click', clearHistory);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
    load();
    setInterval(function () { if (!document.hidden) load(); }, 10000);
  }

  init();
})();
