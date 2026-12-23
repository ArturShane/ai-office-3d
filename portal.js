/* Личный кабинет покупателя — скрипт страницы */
(function () {
  'use strict';
  var API = '';
  var TOKEN_KEY = 'airoom.portal.token';
  var token = '';
  try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { token = ''; }
  var state = { client: null, deals: [], docs: [], messages: [], tab: 'deals' };
  var modalUrl = '';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function money(v) { return (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('ru-RU') + ' ₽'; }
  function fmt(ts) { try { return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function showMsg(el, text, ok) { el.textContent = text || ''; el.className = 'msg ' + (text ? (ok ? 'ok' : 'err') : ''); }
  var STAGE = { new: 'Новый лид', negotiation: 'Согласование', quote: 'КП отправлено', contract: 'Договор / оплата', shipment: 'Отгрузка', done: 'Закрыта', lost: 'Отказ' };
  var DSTAT = { draft: 'Черновик', sent: 'Отправлен', signed: 'Подписан', paid: 'Оплачен' };

  async function api(path, opts) {
    var r = await fetch(API + path, opts || {});
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error || ('Ошибка ' + r.status));
    return d;
  }
  function setLogged(on) {
    $('loginCard').hidden = !!on;
    $('portalCard').hidden = !on;
    $('logoutBtn').hidden = !on;
  }
  function renderTabs() {
    ['deals', 'docs', 'chat'].forEach(function (t) {
      $('pane' + t.charAt(0).toUpperCase() + t.slice(1)).hidden = state.tab !== t;
      var b = document.querySelector('#portalTabs button[data-ptab="' + t + '"]');
      if (b) b.classList.toggle('active', state.tab === t);
    });
  }
  function renderDeals() {
    var box = $('dealsBox');
    if (!state.deals.length) { box.innerHTML = '<div class="muted">Заказов пока нет. Как только менеджер оформит заказ, он появится здесь.</div>'; return; }
    box.innerHTML = state.deals.map(function (d) {
      var items = (d.items || []).map(function (i) { return esc(i.name) + ' × ' + (Number(i.qty) || 0) + ' — ' + money((Number(i.qty) || 0) * (Number(i.price) || 0)); }).join('<br>');
      return '<div class="deal"><div class="deal-top"><div><div class="deal-title">' + esc(d.title) + ' <span class="muted" style="font-weight:400">' + esc(d.number || '') + '</span></div>' +
        '<div class="deal-meta">' + (d.dueDate ? 'Срок: ' + esc(d.dueDate) + ' · ' : '') + 'Обновлён: ' + fmt(d.updatedAt) + '</div>' +
        (items ? '<div class="deal-meta" style="margin-top:5px">' + items + '</div>' : '') + '</div>' +
        '<div style="text-align:right"><div class="deal-amount">' + money(d.amount) + '</div><div class="stage">' + esc(STAGE[d.stage] || d.stage || '') + '</div></div></div>' +
        (d.note ? '<div class="deal-meta" style="margin-top:5px">Комментарий: ' + esc(d.note) + '</div>' : '') + '</div>';
    }).join('');
  }
  function renderDocs() {
    var box = $('docsBox');
    if (!state.docs.length) { box.innerHTML = '<div class="muted">Документов пока нет. Менеджер сможет отправить вам КП, счёт или договор — они появятся здесь.</div>'; return; }
    var html = '<table class="docs"><thead><tr><th>Документ</th><th>Дата</th><th>Сумма</th><th>Статус</th><th></th></tr></thead><tbody>';
    state.docs.forEach(function (d) {
      html += '<tr><td><b>' + esc(d.label) + ' № ' + esc(d.number) + '</b>' + (d.dealTitle ? '<div class="muted">' + esc(d.dealTitle) + '</div>' : '') + '</td><td>' + esc(d.date || '') + '</td><td>' + money(d.total) + '</td><td><span class="stage">' + esc(DSTAT[d.status] || d.status || '') + '</span></td>' +
        '<td style="text-align:right"><button class="btn" data-portal-doc="' + esc(d.id) + '" type="button">Открыть</button></td></tr>';
    });
    html += '</tbody></table>';
    box.innerHTML = html;
    box.querySelectorAll('[data-portal-doc]').forEach(function (b) { b.addEventListener('click', function () { openDoc(b.getAttribute('data-portal-doc')); }); });
  }
  function renderChat() {
    var box = $('chatBox');
    if (!state.messages.length) { box.innerHTML = '<div class="muted">Напишите менеджеру — ответ появится здесь.</div>'; return; }
    var html = '';
    state.messages.forEach(function (m) {
      var mine = m.direction !== 'out';
      html += '<div class="bubble ' + (mine ? 'in' : 'out') + '">' + esc(m.text || '') + '<small>' + esc(mine ? 'Вы' : 'Менеджер') + ' · ' + fmt(m.ts) + '</small></div>';
    });
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
  }
  function renderAll() {
    $('clientName').textContent = state.client ? (state.client.person || state.client.name) : '—';
    $('clientMeta').textContent = state.client ? [state.client.name, state.client.email, state.client.phone].filter(Boolean).join(' · ') : '';
    renderDeals(); renderDocs(); renderChat(); renderTabs();
  }
  async function loadData() {
    if (!token) return;
    try {
      var d = await api('/api/portal/data', { headers: { 'x-portal-token': token } });
      state.client = d.client; state.deals = d.deals || []; state.docs = d.docs || []; state.messages = d.messages || [];
      if (d.company && d.company.name) $('companyLine').textContent = d.company.name + ' · личный кабинет';
      setLogged(true); renderAll();
    } catch (e) {
      if (/вход|401|Нужен/i.test(e.message)) { token = ''; try { localStorage.removeItem(TOKEN_KEY); } catch (err) {} setLogged(false); }
      showMsg($('loginMsg'), e.message, false);
    }
  }
  async function openDoc(id) {
    try {
      var d = await api('/api/portal/doc?id=' + encodeURIComponent(id) + '&token=' + encodeURIComponent(token));
      if (modalUrl) { try { URL.revokeObjectURL(modalUrl); } catch (e) {} }
      modalUrl = URL.createObjectURL(new Blob([d.doc.html || ''], { type: 'text/html' }));
      $('docModalTitle').textContent = 'Документ № ' + (d.doc.number || '');
      $('docFrame').src = modalUrl;
      $('docModal').hidden = false;
    } catch (e) { alert(e.message); }
  }
  function closeModal() { $('docModal').hidden = true; $('docFrame').removeAttribute('src'); }
  $('docModalClose').addEventListener('click', closeModal);
  $('docCloseBtn').addEventListener('click', closeModal);
  $('docDownload').addEventListener('click', function () { if (!modalUrl) return; var a = document.createElement('a'); a.href = modalUrl; a.download = 'document.html'; document.body.appendChild(a); a.click(); a.remove(); });
  $('docPrint').addEventListener('click', function () { if (!modalUrl) return; var w = window.open(modalUrl, '_blank'); if (w) setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 400); });
  $('docModal').addEventListener('click', function (ev) { if (ev.target === $('docModal')) closeModal(); });

  var portalCaptchaId = '';
  async function loadPortalCaptcha() {
    try {
      var r = await fetch('/api/captcha/new'); var d = await r.json().catch(function () { return {}; });
      if (!d.ok || !d.svg) return;
      portalCaptchaId = d.id || '';
      var box = $('captchaBox'); if (box) box.innerHTML = d.svg;
      var inp = $('loginCaptcha'); if (inp) inp.value = '';
    } catch (e) { /* сеть */ }
  }
  loadPortalCaptcha();
  $('captchaRefresh').addEventListener('click', loadPortalCaptcha);
  $('getCodeBtn').addEventListener('click', async function () {
    var email = $('loginEmail').value.trim(); if (!email) { showMsg($('loginMsg'), 'Укажите email', false); return; }
    var captcha = ($('loginCaptcha').value || '').trim();
    if (!captcha) { showMsg($('loginMsg'), 'Введите код с картинки', false); return; }
    try {
      var d = await api('/api/portal/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, captchaId: portalCaptchaId, captcha: captcha }) });
      loadPortalCaptcha();
      $('codeStep').hidden = false;
      if (d.demoCode) { $('loginCode').value = d.demoCode; showMsg($('loginMsg'), 'Письмо не отправлено (почтовый сервис не настроен). Код для входа: ' + d.demoCode, true); }
      else showMsg($('loginMsg'), d.note || 'Код отправлен на email', true);
      $('loginCode').focus();
    } catch (e) { loadPortalCaptcha(); showMsg($('loginMsg'), e.message, false); }
  });
  $('verifyBtn').addEventListener('click', async function () {
    var email = $('loginEmail').value.trim(), code = $('loginCode').value.trim();
    if (!code) { showMsg($('loginMsg'), 'Введите код', false); return; }
    try {
      var d = await api('/api/portal/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, code: code }) });
      token = d.token; try { localStorage.setItem(TOKEN_KEY, token); } catch (e) {}
      $('codeStep').hidden = true; showMsg($('loginMsg'), '', false);
      await loadData();
    } catch (e) { showMsg($('loginMsg'), e.message, false); }
  });
  $('loginCode').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') $('verifyBtn').click(); });
  $('logoutBtn').addEventListener('click', function () { token = ''; try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} state = { client: null, deals: [], docs: [], messages: [], tab: 'deals' }; setLogged(false); });
  $('refreshBtn').addEventListener('click', function () { loadData(); });
  $('portalTabs').addEventListener('click', function (ev) { var b = ev.target.closest ? ev.target.closest('button[data-ptab]') : null; if (!b) return; state.tab = b.getAttribute('data-ptab'); renderTabs(); });
  $('msgSend').addEventListener('click', async function () {
    var txt = $('msgText').value.trim(); if (!txt) return;
    try {
      await api('/api/portal/message', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-portal-token': token }, body: JSON.stringify({ text: txt }) });
      $('msgText').value = ''; await loadData();
    } catch (e) { alert(e.message); }
  });
  setInterval(function () { if (token && !$('portalCard').hidden) loadData(); }, 6000);
  var qsEmail = ''; try { qsEmail = new URLSearchParams(location.search).get('email') || ''; } catch (e) {}
  if (qsEmail && !token) $('loginEmail').value = qsEmail;
  if (token) loadData(); else setLogged(false);
})();
