/* AI-Офис — мобильное приложение: заказы и статусы для клиентов и сотрудников, уведомления (Web Push + Telegram) */
(function () {
  'use strict';
  var CLIENT_KEY = 'airoom.mobile.clientToken';
  var EMP_KEY = 'airoom.mobile.employeeToken';
  var PASS_EYE_OPEN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 12s3.6-6.5 10.2-6.5S22.2 12 22.2 12s-3.6 6.5-10.2 6.5S1.8 12 1.8 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  var PASS_EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 12s3.6-6.5 10.2-6.5S22.2 12 22.2 12s-3.6 6.5-10.2 6.5S1.8 12 1.8 12Z"/><circle cx="12" cy="12" r="2.8"/><path d="M3.5 3.5l17 17"/></svg>';
  function passEyeSvg(show) { return show ? PASS_EYE_OFF : PASS_EYE_OPEN; }
  var STAGES = { new: 'Новый лид', negotiation: 'Согласование', quote: 'КП отправлено', contract: 'Договор / оплата', shipment: 'Отгрузка', done: 'Закрыта', lost: 'Отказ' };
  var STEPS = ['new', 'negotiation', 'quote', 'contract', 'shipment', 'done'];
  var state = {
    mode: '', tab: 'orders', clientToken: '', empToken: '', client: null, emp: null,
    notifications: [], unread: 0, activeChat: '', pushBusy: false, pushSubscribed: false, poll: null, loginMode: 'client', demoCode: '',
    pcSession: null, pcSessionLoading: false, pcSessionBusy: false, pcSessionError: ''
  };
  var captchaState = { clientId: '', gateId: '' };
  async function loadCaptchaInto(kind) {
    try {
      var r = await fetch('/api/captcha/new');
      var d = await r.json().catch(function () { return {}; });
      if (!d.ok || !d.svg) return;
      if (kind === 'client') { captchaState.clientId = d.id || ''; var box = $('clCaptchaBox'); if (box) box.innerHTML = d.svg; var inp = $('clCaptcha'); if (inp) inp.value = ''; }
      else { captchaState.gateId = d.id || ''; var gb = $('pcGateCaptchaBox'); if (gb) gb.innerHTML = d.svg; var gi = $('pcGateCaptcha'); if (gi) gi.value = ''; }
    } catch (e) { /* сеть */ }
  }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function money(v) { return (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('ru-RU') + ' ₽'; }
  function fmt(ts, short) { try { return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function setMsg(id, text, cls) { var el = $(id); if (!el) return; el.textContent = text || ''; el.className = 'msg' + (text ? ' ' + (cls || 'info') : ''); }
  function toast(text) { var old = document.querySelector('.toast'); if (old) old.remove(); var d = document.createElement('div'); d.className = 'toast'; d.textContent = text; document.body.appendChild(d); setTimeout(function () { if (d.parentNode) d.remove(); }, 3200); }
  function authHeaders(kind, json) {
    var h = {};
    if (json) h['Content-Type'] = 'application/json';
    if (kind === 'client') h['x-portal-token'] = state.clientToken;
    else h['x-auth-token'] = state.empToken;
    return h;
  }
  function api(path, opts) {
    opts = opts || {};
    var kind = opts.kind || (state.mode === 'client' ? 'client' : 'employee');
    return fetch(path, { method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'), headers: Object.assign(authHeaders(kind, opts.body !== undefined), opts.headers || {}), body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || ('Ошибка ' + r.status)); return d; }); });
  }
  function setLoginMode() {
    // Мобильный доступ — только для клиентов. Сотрудник может лишь подтвердить вход на ПК.
    state.loginMode = 'client';
    var cl = $('clientLogin'); if (cl) cl.classList.remove('hidden');
    setMsg('loginMsg', '');
  }
  function setMobileTab(tab) {
    var guard = tab === 'guard';
    var loginPane = $('mobileLoginPane'), guardPane = $('mobileGuardPane');
    if (loginPane) loginPane.classList.toggle('hidden', guard);
    if (guardPane) guardPane.classList.toggle('hidden', !guard);
    var tabs = document.querySelectorAll('#mobileAuthTabs [data-mtab]');
    tabs.forEach(function (b) {
      var on = b.getAttribute('data-mtab') === (guard ? 'guard' : 'login');
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (!guard) loadCaptchaInto('client');
  }
  function showLogin() {
    state.mode = ''; state.client = null; state.emp = null; state.notifications = []; state.unread = 0;
    $('loginScreen').classList.remove('hidden'); $('clientApp').classList.add('hidden');
    var ea = $('employeeApp'); if (ea) ea.classList.add('hidden');
    $('bottomNav').classList.add('hidden'); $('logoutBtn').classList.add('hidden');
    var pq = $('pcQuickBtn'); if (pq) pq.classList.add('hidden');
    var pgt = $('pcGateTop'); if (pgt) pgt.classList.add('hidden');
    setMobileTab('login');
    $('topSub').textContent = 'вход и подтверждение';
    if (state.poll) { clearInterval(state.poll); state.poll = null; }
  }
  function startPoll() {
    if (state.poll) clearInterval(state.poll);
    state.poll = setInterval(function () {
      if (!state.mode) return;
      loadNotifications().then(function () { if (state.tab === 'notifications') render(); else renderNav(); }).catch(function () {});
    }, 20000);
  }
  function showApp(kind) {
    state.mode = 'client';
    $('loginScreen').classList.add('hidden');
    $('clientApp').classList.remove('hidden');
    var ea = $('employeeApp'); if (ea) ea.classList.add('hidden');
    $('bottomNav').classList.remove('hidden'); $('logoutBtn').classList.remove('hidden');
    var pq = $('pcQuickBtn'); if (pq) pq.classList.remove('hidden');
    var pgt = $('pcGateTop'); if (pgt) pgt.classList.add('hidden');
    $('topSub').textContent = 'клиент · ' + (state.client ? state.client.name : '');
  }
  function logout() {
    try { localStorage.removeItem(CLIENT_KEY); localStorage.removeItem(EMP_KEY); } catch (e) { /* ignore */ }
    state.clientToken = ''; state.empToken = ''; state.client = null; state.emp = null; state.activeChat = '';
    state.tab = 'orders'; state.pcSession = null; state.pcSessionError = ''; state.pcSessionLoading = false; state.pcSessionBusy = false;
    var gate = $('pcGate'); if (gate) gate.classList.add('hidden');
    showLogin();
  }

  /* ---------------- вход на ПК: подтверждение прямо в приложении ---------------- */
  var pcGate = { token: '', code: '', info: null, busy: false, error: '', needAuth: false, done: '' };
  var pcGateTick = null;
  var qrStream = null, qrScanTimer = null, qrScanning = false;

  function pcGateNeedLogin() { return !state.empToken || pcGate.needAuth; }
  function stopPcTick() { if (pcGateTick) { clearTimeout(pcGateTick); pcGateTick = null; } }
  function startPcTick() {
    stopPcTick();
    if (!pcGate.info || !pcGate.info.expiresAt) return;
    var el = $('pcGateProgress');
    var ms = Math.max(500, Number(pcGate.info.expiresAt) - Date.now() + 150);
    if (el) {
      var fill = el.querySelector('.guard-bar-fill');
      if (fill) {
        fill.style.setProperty('--bar-ms', Math.round(ms) + 'ms');
        fill.style.animation = 'none';
        void fill.offsetWidth;
        fill.style.animation = '';
      }
      el.classList.remove('expired');
    }
    pcGateTick = setTimeout(function () {
      pcGateTick = null;
      var bar = $('pcGateProgress');
      if (bar) bar.classList.add('expired');
      var cb = $('pcGateConfirm'), rb = $('pcGateReject');
      if (cb) cb.disabled = true;
      if (rb) rb.disabled = true;
    }, ms);
  }

  async function pcAuthApi(path, body) {
    var r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': state.empToken || '' },
      body: JSON.stringify(body || {})
    });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      var err = new Error(d.error || ('Ошибка ' + r.status));
      err.status = r.status;
      throw err;
    }
    return d;
  }

  function openPcGate(opts) {
    opts = opts || {};
    stopPcTick();
    pcGate = {
      token: String(opts.token || ''),
      code: String(opts.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6),
      info: null, busy: false, error: '', needAuth: false, done: ''
    };
    var el = $('pcGate'); if (el) el.classList.remove('hidden');
    if (!state.empToken) { pcGate.needAuth = true; renderPcGate(); return; }
    if (pcGate.token || /^[A-Z0-9]{6}$/.test(pcGate.code)) pcGateFetch();
    else renderPcGate();
  }

  function closePcGate() {
    stopPcTick();
    var el = $('pcGate'); if (el) el.classList.add('hidden');
  }

  async function pcGateFetch() {
    if (pcGate.busy) return;
    if (pcGateNeedLogin()) { pcGate.needAuth = true; renderPcGate(); return; }
    if (!pcGate.token && !/^[A-Z0-9]{6}$/.test(pcGate.code)) {
      pcGate.error = 'Введите 6 символов: заглавные буквы и цифры';
      renderPcGate(); return;
    }
    pcGate.busy = true; pcGate.error = '';
    renderPcGate();
    try {
      var body = pcGate.token ? { token: pcGate.token } : { code: pcGate.code };
      var d = await pcAuthApi('/api/mobile/pc/info', body);
      pcGate.busy = false;
      if (d && d.ok) {
        pcGate.info = d;
        if (d.status === 'pending') {
          // Сканирование/ввод кода уже означает согласие: подтверждаем сразу, без лишних кнопок.
          pcGate.busy = false;
          await pcGateConfirm('ok');
          return;
        }
        if (d.status && d.status !== 'pending') pcGate.done = d.status;
      } else {
        pcGate.error = (d && d.error) || 'Не удалось проверить запрос входа';
      }
    } catch (e) {
      pcGate.busy = false;
      if (e && e.status === 401) {
        pcGate.needAuth = true; pcGate.info = null;
        state.empToken = '';
        try { localStorage.removeItem(EMP_KEY); } catch (e2) { /* ignore */ }
        pcGate.error = 'Войдите как сотрудник, чтобы подтвердить вход на компьютер';
      } else {
        pcGate.error = (e && e.message) || 'Нет связи с сервером';
      }
    }
    renderPcGate();
  }

  async function pcGateLoginOrFetch() {
    if (pcGate.busy) return;
    var codeBox = $('pcGateCodeField');
    if (!pcGate.token && codeBox) pcGate.code = Array.prototype.map.call(codeBox.querySelectorAll('.code-cell'), function (c) { return c.value || ''; }).join('').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (!pcGate.token && !/^[A-Z0-9]{6}$/.test(pcGate.code)) {
      pcGate.error = 'Введите 6 символов: заглавные буквы и цифры';
      renderPcGate(); return;
    }
    if (!pcGateNeedLogin()) { await pcGateFetch(); return; }
    var loginEl = $('pcGateLogin'), passEl = $('pcGatePass');
    var login = String((loginEl && loginEl.value) || '').trim();
    var pass = String((passEl && passEl.value) || '');
    if (!login || !pass) {
      pcGate.error = 'Введите логин и пароль сотрудника';
      renderPcGate(); return;
    }
    var gateCaptcha = (($('pcGateCaptcha') || {}).value || '').trim();
    if (!gateCaptcha) { pcGate.error = 'Введите код с картинки'; renderPcGate(); return; }
    pcGate.busy = true; pcGate.error = '';
    renderPcGate();
    try {
      var r = await fetch('/api/mobile/employee/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: login, pass: pass, captchaId: captchaState.gateId, captcha: gateCaptcha }) });
      var d = await r.json().catch(function () { return {}; });
      if (!r.ok || !d.token) {
        pcGate.busy = false;
        pcGate.error = d.error || 'Неверный логин или пароль';
        renderPcGate(); return;
      }
      // Токен сотрудника используется только для подтверждения входа на ПК.
      // Мобильный офис сотруднику недоступен: не переключаем режим и не открываем employeeApp.
      state.empToken = d.token;
      try { localStorage.setItem(EMP_KEY, d.token); } catch (e2) { /* ignore */ }
      pcGate.needAuth = false; pcGate.busy = false;
      await pcGateFetch();
    } catch (e) {
      pcGate.busy = false;
      pcGate.error = 'Нет связи с сервером';
      renderPcGate();
    }
  }

  async function pcGateConfirm(action) {
    if (pcGate.busy) return;
    pcGate.busy = true; pcGate.error = '';
    renderPcGate();
    try {
      var body = { action: action };
      if (pcGate.token) body.token = pcGate.token; else body.code = pcGate.code;
      var d = await pcAuthApi('/api/mobile/pc/confirm', body);
      pcGate.busy = false;
      if (d && d.ok) {
        pcGate.done = d.status || (action === 'ok' ? 'confirmed' : 'rejected');
        pcGate.info = null;
      } else {
        pcGate.error = (d && d.error) || 'Не удалось подтвердить вход';
      }
    } catch (e) {
      pcGate.busy = false;
      if (e && e.status === 401) {
        pcGate.needAuth = true; state.empToken = '';
        try { localStorage.removeItem(EMP_KEY); } catch (e2) { /* ignore */ }
        pcGate.error = 'Сессия истекла — войдите как сотрудник ещё раз';
      } else {
        pcGate.error = (e && e.message) || 'Нет связи с сервером';
      }
    }
    renderPcGate();
  }

  function pcCodeFieldHtml() {
    var html = '<div class="code-field" id="pcGateCodeField" role="group" aria-label="Код с экрана компьютера">';
    for (var i = 0; i < 6; i++) {
      var ch = pcGate.code.charAt(i) || '';
      html += '<input class="code-cell" type="text" inputmode="text" autocapitalize="characters" autocomplete="' + (i === 0 ? 'one-time-code' : 'off') + '" maxlength="1" aria-label="Символ ' + (i + 1) + '" value="' + esc(ch) + '"' + (pcGate.busy ? ' disabled' : '') + '>';
    }
    return html + '</div>';
  }

  function bindPcCodeCells() {
    var box = $('pcGateCodeField'); if (!box) return;
    var cells = Array.prototype.slice.call(box.querySelectorAll('.code-cell'));
    cells.forEach(function (cell, idx) {
      cell.addEventListener('input', function () {
        var clean = String(cell.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        cell.value = clean.slice(-1);
        if (clean && idx < cells.length - 1) cells[idx + 1].focus();
      });
      cell.addEventListener('keydown', function (ev) {
        if (ev.key === 'Backspace' && !cell.value && idx > 0) {
          cells[idx - 1].value = ''; cells[idx - 1].focus(); ev.preventDefault();
        } else if (ev.key === 'ArrowLeft' && idx > 0) {
          cells[idx - 1].focus(); ev.preventDefault();
        } else if (ev.key === 'ArrowRight' && idx < cells.length - 1) {
          cells[idx + 1].focus(); ev.preventDefault();
        } else if (ev.key === 'Enter') {
          pcGateLoginOrFetch(); ev.preventDefault();
        }
      });
      cell.addEventListener('paste', function (ev) {
        var txt = (ev.clipboardData || window.clipboardData).getData('text') || '';
        var clean = txt.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        if (!clean) return;
        ev.preventDefault();
        cells.forEach(function (c, i) { c.value = clean[i] || ''; });
        var next = cells[Math.min(clean.length, cells.length - 1)];
        if (next) next.focus();
      });
      cell.addEventListener('focus', function () { try { cell.select(); } catch (e) { /* ignore */ } });
    });
  }

  function renderPcGate() {
    var box = $('pcGateBody'); if (!box) return;
    var html = '';
    function errHtml() { return pcGate.error ? '<div class="msg err">' + esc(pcGate.error) + '</div>' : ''; }
    if (pcGate.done) {
      var ok = pcGate.done === 'confirmed';
      html = '<div class="pcGate-done">' +
        '<div class="pcGate-big">' + (ok ? '✅' : '❌') + '</div>' +
        '<h3>' + (ok ? 'Вход на компьютер подтверждён' : 'Вход отклонён') + '</h3>' +
        '<p class="pcGate-text">' + (ok ? 'Вернитесь к компьютеру — вход выполнится автоматически.' : 'Если это были не вы — смените пароль от аккаунта.') + '</p>' +
        '<button type="button" class="primary" id="pcGateDone">Готово</button>' +
        '</div>';
    } else if (pcGateNeedLogin()) {
      var codeField = pcGate.token ? '' :
        '<div class="pcGate-field"><span>Код с экрана компьютера — 6 символов</span>' + pcCodeFieldHtml() + '</div>';
      html = '<p class="pcGate-text">' + (pcGate.token ? 'Подтвердите вход на компьютер. Войдите как сотрудник — после входа запрос откроется автоматически.' : 'Введите код с экрана компьютера и войдите как сотрудник.') + '</p>' +
        codeField +
        '<label class="pcGate-field"><span>Логин сотрудника</span><input id="pcGateLogin" type="text" autocomplete="username" placeholder="email или телефон" value=""' + (pcGate.busy ? ' disabled' : '') + '></label>' +
        '<label class="pcGate-field"><span>Пароль</span><span class="pass-wrap"><input id="pcGatePass" type="password" autocomplete="current-password" placeholder="пароль" value=""' + (pcGate.busy ? ' disabled' : '') + '><button type="button" class="pass-eye" data-pass-toggle="pcGatePass" title="Показать пароль" aria-label="Показать пароль" aria-pressed="false">' + passEyeSvg(false) + '</button></span></label>' +
        '<div class="captcha-row mobile-captcha"><div id="pcGateCaptchaBox" class="captcha-box" aria-label="Код с картинки"></div><input id="pcGateCaptcha" type="text" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Код с картинки"' + (pcGate.busy ? ' disabled' : '') + '><button type="button" class="btn tiny ghost" id="pcGateCaptchaRefresh" title="Другая картинка" aria-label="Другая картинка">↻</button></div>' +
        errHtml() +
        '<button type="button" class="primary" id="pcGateLoginBtn"' + (pcGate.busy ? ' disabled' : '') + '>' + (pcGate.busy ? 'Проверяем…' : 'Войти и подтвердить') + '</button>';
    } else if (!pcGate.info) {
      if (pcGate.token) {
        html = '<p class="pcGate-text">Проверяем запрос входа…</p>' + errHtml();
      } else {
        html = '<p class="pcGate-text">Введите 6 символов с экрана компьютера.</p>' +
          '<div class="pcGate-field"><span>Код с экрана компьютера — 6 символов</span>' + pcCodeFieldHtml() + '</div>' +
          errHtml() +
          '<button type="button" class="primary" id="pcGateLoginBtn"' + (pcGate.busy ? ' disabled' : '') + '>' + (pcGate.busy ? 'Проверяем…' : 'Проверить код') + '</button>';
      }
    } else {
      var info = pcGate.info;
      html = '<div class="pcGate-account"><span>Аккаунт</span><b>' + esc(info.account || 'Сотрудник') + '</b></div>' +
        '<div class="pcGate-row"><span>Устройство</span><span>' + esc(info.ip || '—') + '</span></div>' +
        '<div class="pcGate-row"><span>Браузер</span><span>' + esc(info.ua || '—') + '</span></div>' +
        '<div class="guard-bar" id="pcGateProgress" role="progressbar" aria-label="Время на вход"><div class="guard-bar-fill"></div></div>' +
        (pcGate.error
          ? errHtml() + '<button type="button" class="ghost" id="pcGateDone">Закрыть</button>'
          : '<p class="pcGate-text">Вход на компьютер выполняется автоматически…</p>');
    }
    box.innerHTML = html;
    var lb = $('pcGateLoginBtn'); if (lb) lb.addEventListener('click', pcGateLoginOrFetch);
    var db = $('pcGateDone'); if (db) db.addEventListener('click', closePcGate);
    bindPcCodeCells();
    if (pcGateNeedLogin() && !pcGate.busy) loadCaptchaInto('gate');
    var pcr = $('pcGateCaptchaRefresh'); if (pcr) pcr.addEventListener('click', function () { loadCaptchaInto('gate'); });
    ['pcGatePass', 'pcGateLogin'].forEach(function (id) {
      var el = $(id); if (el) el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') pcGateLoginOrFetch(); });
    });
    if (!pcGate.done && pcGate.info && pcGate.info.expiresAt && pcGate.info.status === 'pending') startPcTick();
    else stopPcTick();
  }


  /* ---------------- сканер QR входа на ПК ---------------- */
  function qrExtractPayload(text) {
    var s = String(text || '').trim();
    var m = s.match(/[?&]pcLogin=([a-f0-9]{32})/i)
      || s.match(/[?&]login=([a-f0-9]{32})/i)
      || s.match(/start=login_([a-f0-9]{32})/i)
      || s.match(/login[_-]([a-f0-9]{32})/i);
    if (m) return { token: m[1].toLowerCase(), code: '' };
    if (/^[a-f0-9]{32}$/i.test(s)) return { token: s.toLowerCase(), code: '' };
    var c = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^[A-Z0-9]{6}$/.test(c)) return { token: '', code: c };
    return null;
  }

  function stopQrCamera() {
    qrScanning = false;
    if (qrScanTimer) { clearTimeout(qrScanTimer); qrScanTimer = null; }
    if (qrStream) { try { qrStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } qrStream = null; }
    var v = $('qrVideo');
    if (v) { try { v.pause(); } catch (e) { /* ignore */ } try { v.srcObject = null; } catch (e) { /* ignore */ } }
  }

  function closeQrScan() {
    stopQrCamera();
    var el = $('qrScan'); if (el) el.classList.add('hidden');
  }

  async function openQrScan() {
    closePcGate();
    closeQrScan();
    var el = $('qrScan'); if (el) el.classList.remove('hidden');
    var hint = $('qrScanHint');
    if (hint) hint.textContent = 'Наведите камеру на QR-код входа на компьютере';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.jsQR) {
      if (hint) hint.textContent = 'Сканер недоступен в этом браузере. Вернитесь и введите код вручную.';
      return;
    }
    try {
      qrStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      var v = $('qrVideo');
      if (v) {
        v.srcObject = qrStream;
        try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e2) { /* пробуем сканировать */ }
      }
      qrScanning = true;
      qrScanLoop();
    } catch (e) {
      stopQrCamera();
      if (hint) hint.textContent = 'Камера недоступна: ' + ((e && e.message) || e) + '. Вернитесь и введите код вручную.';
    }
  }

  function qrScanLoop() {
    if (!qrScanning) return;
    var v = $('qrVideo'), c = $('qrScanCanvas');
    if (!v || !c || !v.videoWidth || !v.videoHeight) { qrScanTimer = setTimeout(qrScanLoop, 250); return; }
    c.width = v.videoWidth; c.height = v.videoHeight;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, c.width, c.height);
    var img = ctx.getImageData(0, 0, c.width, c.height);
    var code = null;
    try { if (window.jsQR) code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' }); } catch (e) { code = null; }
    if (code && code.data) {
      var payload = qrExtractPayload(code.data);
      if (payload && (payload.token || payload.code)) {
        closeQrScan();
        openPcGate(payload);
        return;
      }
      var hint = $('qrScanHint');
      if (hint) hint.textContent = 'Это не QR входа на ПК. Наведите камеру на QR-код с экрана компьютера.';
    }
    qrScanTimer = setTimeout(qrScanLoop, 220);
  }

  /* ---------------- загрузка данных ---------------- */
  async function loadClient() {
    var d = await api('/api/portal/data', { kind: 'client' });
    var info = d.client || {};
    state.client = Object.assign({}, d, { name: info.name || 'Клиент', person: info.person || '', email: info.email || '', phone: info.phone || '' });
    state.mode = 'client';
    return state.client;
  }
  async function loadEmployee() {
    var d = await api('/api/mobile/employee/overview', { kind: 'employee' });
    state.emp = d; state.mode = 'employee';
    return d;
  }
  async function adoptMobileToken() {
    if (!state.empToken) return;
    try {
      var r = await fetch('/api/mobile/session/adopt', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-token': state.empToken }, body: '{}' });
      var d = await r.json().catch(function () { return {}; });
      if (d && d.ok && d.token) {
        state.empToken = d.token;
        try { localStorage.setItem(EMP_KEY, d.token); } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
  }
  async function loadPushStatus() {
    if (!state.mode) return;
    try { var d = await api('/api/mobile/push/status', { kind: state.mode === 'client' ? 'client' : 'employee' }); state.pushSubscribed = !!(d && d.subscribed); } catch (e) { /* ignore */ }
  }
  async function loadNotifications() {
    if (!state.mode) return;
    try {
      var d = await api('/api/mobile/notifications', { kind: state.mode === 'client' ? 'client' : 'employee' });
      state.notifications = d.notifications || []; state.unread = d.unread || 0;
      await loadPushStatus();
    } catch (e) { /* ignore */ }
  }
  async function refreshCurrent() {
    try {
      if (state.mode === 'client') await loadClient(); else if (state.mode === 'employee') await loadEmployee();
      await loadNotifications();
      render();
    } catch (e) { toast(e.message); }
  }

  /* ---------------- вход ---------------- */
  var COUNTRIES = [
    ['+7', '🇷🇺 +7'], ['+375', '🇧🇾 +375'], ['+380', '🇺🇦 +380'], ['+374', '🇦🇲 +374'], ['+995', '🇬🇪 +995'], ['+994', '🇦🇿 +994'], ['+998', '🇺🇿 +998'], ['+996', '🇰🇬 +996'], ['+992', '🇹🇯 +992'], ['+373', '🇲🇩 +373'],
    ['+371', '🇱🇻 +371'], ['+370', '🇱🇹 +370'], ['+372', '🇪🇪 +372'], ['+48', '🇵🇱 +48'], ['+420', '🇨🇿 +420'], ['+36', '🇭🇺 +36'], ['+40', '🇷🇴 +40'], ['+359', '🇧🇬 +359'], ['+381', '🇷🇸 +381'], ['+357', '🇨🇾 +357'],
    ['+49', '🇩🇪 +49'], ['+33', '🇫🇷 +33'], ['+34', '🇪🇸 +34'], ['+39', '🇮🇹 +39'], ['+44', '🇬🇧 +44'], ['+1', '🇺🇸 +1'], ['+90', '🇹🇷 +90'], ['+971', '🇦🇪 +971'], ['+972', '🇮🇱 +972'], ['+86', '🇨🇳 +86'],
    ['+81', '🇯🇵 +81'], ['+82', '🇰🇷 +82'], ['+91', '🇮🇳 +91']
  ];
  function initCountries() {
    var sel = $('clCountry'); if (!sel) return;
    sel.innerHTML = COUNTRIES.map(function (c) { return '<option value="' + c[0] + '">' + c[1] + '</option>'; }).join('');
    var saved = '';
    try { saved = localStorage.getItem('airoom.mobile.country') || ''; } catch (e) { /* ignore */ }
    if (saved && COUNTRIES.some(function (c) { return c[0] === saved; })) sel.value = saved;
    sel.addEventListener('change', function () { try { localStorage.setItem('airoom.mobile.country', sel.value); } catch (e) { /* ignore */ } });
  }
  function clientIdent() {
    var raw = String((($('clEmail') || {}).value) || '').trim();
    if (!raw || raw.indexOf('@') >= 0) return raw;
    var sel = $('clCountry');
    var code = String((sel && sel.value) || '+7').replace(/\D/g, '');
    var digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    if (raw.charAt(0) === '+') return '+' + digits;
    if (code === '7') {
      if (digits.length === 11 && digits.charAt(0) === '8') digits = '7' + digits.slice(1);
      else if (digits.length === 10) digits = '7' + digits;
    } else {
      digits = digits.replace(/^0+/, '');
    }
    if (digits.indexOf(code) === 0) return '+' + digits;
    return '+' + code + digits;
  }
  async function sendClientCode() {
    var email = clientIdent();
    var isEm = email.indexOf('@') >= 0;
    if (!email || (isEm ? !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) : !/^\+\d{10,15}$/.test(email))) { setMsg('loginMsg', 'Введите email или телефон (с кодом страны), указанные в заказе', 'err'); return; }
    setMsg('loginMsg', 'Отправляем код…', 'info');
    var captcha = (($('clCaptcha') || {}).value || '').trim();
    if (!captcha) { setMsg('loginMsg', 'Введите код с картинки', 'err'); return; }
    try {
      var d = await fetch('/api/portal/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, captchaId: captchaState.clientId, captcha: captcha }) }).then(function (r) { return r.json().catch(function () { return {}; }); });
      loadCaptchaInto('client');
      if (!d.ok) { setMsg('loginMsg', d.error || 'Клиент с таким email/телефоном не найден', 'err'); return; }
      $('clCodeWrap').classList.remove('hidden');
      state.demoCode = d.demoCode || '';
      if (d.demoCode) {
        setMsg('loginMsg', 'Письмо не отправлено (почта не настроена). Код для входа: ' + d.demoCode, 'info');
        $('clCode').value = d.demoCode;
      } else setMsg('loginMsg', d.note || 'Код отправлен. Введите его ниже.', 'ok');
    } catch (e) { setMsg('loginMsg', 'Нет связи с сервером', 'err'); }
  }
  async function verifyClient() {
    var email = clientIdent();
    var code = (($('clCode') || {}).value || '').trim();
    if (!code) { setMsg('loginMsg', 'Введите код из письма', 'err'); return; }
    setMsg('loginMsg', 'Проверяем код…', 'info');
    try {
      var d = await fetch('/api/portal/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, code: code }) }).then(function (r) { return r.json().catch(function () { return {}; }); });
      if (!d.ok || !d.token) { setMsg('loginMsg', d.error || 'Неверный код', 'err'); return; }
      state.clientToken = d.token; state.empToken = ''; try { localStorage.setItem(CLIENT_KEY, d.token); localStorage.removeItem(EMP_KEY); } catch (e) { /* ignore */ }
      await loadClient(); await loadNotifications(); showApp('client'); render(); startPoll();
      if (new URLSearchParams(location.search).get('tab') === 'notifications') { state.tab = 'notifications'; render(); markRead(); }
    } catch (e) { setMsg('loginMsg', e.message || 'Ошибка входа', 'err'); }
  }
  async function loginEmployee() {
    var login = (($('empLogin') || {}).value || '').trim(), pass = ($('empPass') || {}).value || '';
    if (!login || !pass) { setMsg('loginMsg', 'Введите логин и пароль', 'err'); return; }
    setMsg('loginMsg', 'Входим…', 'info');
    try {
      var r = await fetch('/api/mobile/employee/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: login, pass: pass }) });
      var d = await r.json().catch(function () { return {}; });
      if (!r.ok || !d.token) { setMsg('loginMsg', d.error || 'Неверный логин или пароль', 'err'); return; }
      state.empToken = d.token; state.clientToken = ''; try { localStorage.setItem(EMP_KEY, d.token); localStorage.removeItem(CLIENT_KEY); } catch (e) { /* ignore */ }
      await loadEmployee(); await loadNotifications(); showApp('employee'); render(); startPoll();
      if (new URLSearchParams(location.search).get('tab') === 'notifications') { state.tab = 'notifications'; render(); markRead(); }
    } catch (e) { setMsg('loginMsg', e.message || 'Ошибка входа', 'err'); }
  }

  /* ---------------- Web Push ---------------- */
  function urlB64ToU8(base64) {
    var pad = '='.repeat((4 - base64.length % 4) % 4);
    var b = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(b), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function standalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
  async function enablePush() {
    if (state.pushBusy) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { toast('Push-уведомления не поддерживаются этим браузером'); return; }
    if (!standalone()) { toast('На iPhone добавьте страницу на экран «Домой» и откройте приложение с иконки — тогда включится push'); }
    state.pushBusy = true;
    try {
      var perm = Notification.permission;
      if (perm !== 'granted') perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Разрешение на уведомления не выдано'); state.pushBusy = false; render(); return; }
      var reg = await navigator.serviceWorker.register('/guard-sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      var keyRes = await fetch('/api/mobile/push/key').then(function (r) { return r.json(); });
      if (!keyRes.publicKey) throw new Error('Сервер не выдал ключ уведомлений');
      var sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToU8(keyRes.publicKey) });
      await api('/api/mobile/push/subscribe', { method: 'POST', kind: state.mode === 'client' ? 'client' : 'employee', body: { subscription: sub.toJSON ? sub.toJSON() : sub } });
      state.pushSubscribed = true; toast('Уведомления включены');
    } catch (e) { toast('Не удалось включить уведомления: ' + (e.message || e)); }
    state.pushBusy = false; render();
  }
  async function testPush() {
    try {
      var d = await api('/api/mobile/push/test', { method: 'POST', kind: state.mode === 'client' ? 'client' : 'employee', body: {} });
      if (d && d.ok) toast('Тестовое уведомление отправлено — проверьте экран телефона');
      else toast((d && d.error) || 'Не удалось отправить тестовое уведомление');
    } catch (e) { toast('Ошибка: ' + (e.message || e)); }
  }
  async function markRead(id) {
    try {
      await api('/api/mobile/notifications/read', { kind: state.mode === 'client' ? 'client' : 'employee', body: id ? { id: id } : {} });
      state.notifications.forEach(function (n) { if (!id || n.id === id) n.read = true; });
      state.unread = state.notifications.filter(function (n) { return !n.read; }).length;
      renderNav();
    } catch (e) { /* ignore */ }
  }
  function pushBox() {
    var unsupported = !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window);
    if (unsupported) return '<div class="pushBox">Push-уведомления не поддерживаются этим браузером. Уведомления о статусах приходят в Telegram (если он привязан) и видны во вкладке «Уведомления».</div>';
    if (!standalone()) return '<div class="pushBox">Чтобы получать уведомления на iPhone, добавьте приложение на экран «Домой» (Safari → Поделиться → На экран «Домой»), откройте его с иконки и включите уведомления. Также статусы приходят в Telegram.<button type="button" class="ghost tiny" id="pushBtn">Включить уведомления</button></div>';
    if (state.pushSubscribed) return '<div class="pushBox">✅ Уведомления включены на этом устройстве. При смене статуса заказа приложение пришлёт push.<button type="button" class="ghost tiny" id="pushTestBtn" style="margin-top:7px">Проверить уведомление</button></div>';
    return '<div class="pushBox">Уведомления о смене статуса заказа приходят на этот телефон, даже когда приложение закрыто.<button type="button" class="primary tiny" id="pushBtn"' + (state.pushBusy ? ' disabled' : '') + '>' + (state.pushBusy ? 'Подключаем…' : 'Включить уведомления') + '</button><button type="button" class="ghost tiny" id="pushTestBtn" style="margin-left:6px">Проверить уведомление</button></div>';
  }

  /* ---------------- отрисовка ---------------- */
  function stageBadge(stage) { var s = stage || 'new'; return '<span class="badge st-' + esc(s) + '">' + esc(STAGES[s] || s) + '</span>'; }
  function stepsHtml(stage) {
    var idx = STEPS.indexOf(stage); if (stage === 'lost') return '<div class="steps"><i class="on" style="background:#d96f8b"></i><i></i><i></i><i></i><i></i><i></i></div>';
    if (idx < 0) idx = 0;
    var h = '<div class="steps">';
    for (var i = 0; i < STEPS.length; i++) h += '<i class="' + (i < idx ? 'on' : (i === idx ? 'cur' : '')) + '"></i>';
    return h + '</div>';
  }
  function itemsHtml(items) {
    if (!items || !items.length) return '';
    return '<div class="items">' + items.map(function (it) { return esc(it.name || '') + ' — ' + (Number(it.qty) || 0) + ' × ' + money(it.price); }).join('<br>') + '</div>';
  }
  function notifHtml() {
    var html = pushBox();
    if (!state.notifications.length) return html + '<div class="empty">Уведомлений пока нет. Когда статус заказа изменится, здесь появится сообщение.</div>';
    html += state.notifications.map(function (n) {
      return '<div class="order" style="' + (n.read ? 'opacity:.72' : 'border-color:rgba(134,176,106,.45)') + '"><div class="num">' + esc(fmt(n.ts)) + (n.read ? '' : ' · новое') + '</div><div class="title">' + esc(n.title || 'Уведомление') + '</div><div class="meta">' + esc(n.text || '') + '</div>' + (n.stage ? '<div style="margin-top:6px">' + stageBadge(n.stage) + '</div>' : '') + '</div>';
    }).join('');
    return html;
  }
  function renderClientBody() {
    var c = state.client; if (!c) return;
    var html = '';
    if (state.tab === 'orders') {
      var deals = (c.deals || []).slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
      if (!deals.length) html = '<div class="empty">Заказов пока нет. Как только менеджер оформит заказ, он появится здесь.</div>';
      deals.forEach(function (d) {
        html += '<div class="card"><div class="num" style="font-size:11px;color:var(--dim)">' + esc(d.number || '') + ' · ' + esc(fmt(d.updatedAt || d.createdAt)) + '</div>' +
          '<div class="title" style="font-size:14px;font-weight:600;margin:4px 0 6px">' + esc(d.title || 'Заказ') + '</div>' +
          '<div>' + stageBadge(d.stage) + '</div>' + stepsHtml(d.stage) +
          '<div class="amt" style="font-size:14px;font-weight:700;margin-top:8px">' + money(d.amount) + '</div>' +
          itemsHtml(d.items) + (d.dueDate ? '<div class="meta" style="font-size:11.5px;color:var(--dim);margin-top:6px">Срок: ' + esc(d.dueDate) + '</div>' : '') + '</div>';
      });
    } else if (state.tab === 'docs') {
      var docs = (c.docs || []).slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
      if (!docs.length) html = '<div class="empty">Документов пока нет.</div>';
      docs.forEach(function (d) {
        html += '<div class="card"><div class="title" style="font-size:13.5px;font-weight:600">' + esc(d.label || 'Документ') + ' ' + esc(d.number || '') + '</div>' +
          '<div class="meta" style="font-size:11.5px;color:var(--dim);margin-top:4px">' + esc(d.date || '') + (d.total ? ' · ' + money(d.total) : '') + (d.dealTitle ? ' · ' + esc(d.dealTitle) : '') + '</div>' +
          '<button type="button" class="badge doc-open" data-doc="' + esc(d.id) + '" data-doc-title="' + esc((d.label || 'Документ') + ' ' + (d.number || '')) + '" style="margin-top:8px;display:inline-block;cursor:pointer;font:inherit;font-size:10.5px;font-weight:400">Открыть документ</button></div>';
      });
    } else if (state.tab === 'messages') {
      var msgs = c.messages || [];
      if (!msgs.length) html += '<div class="empty">Сообщений пока нет. Напишите менеджеру — ответ появится здесь.</div>';
      msgs.forEach(function (m) {
        html += '<div class="msgBubble' + (m.direction === 'out' ? ' out' : '') + '"><div class="m">' + esc(m.from || '') + ' · ' + esc(fmt(m.ts)) + '</div>' + esc(m.text || '') + '</div>';
      });
      html += '<div class="card" style="margin-top:10px"><textarea id="clMsgText" placeholder="Сообщение менеджеру…"></textarea><button type="button" class="primary" id="clMsgSend">Отправить</button></div>';
    } else if (state.tab === 'notifications') {
      html = notifHtml();
    }
    $('clientBody').innerHTML = html;
    bindClientBody();
  }
  function openDoc(id, title) {
    var o = $('docOverlay'), f = $('docFrame'); if (!o || !f) return;
    var base = '/api/portal/doc/view?id=' + encodeURIComponent(id) + '&token=' + encodeURIComponent(state.clientToken);
    var t = $('docTitle'); if (t) t.textContent = title || 'Документ';
    var nt = $('docNewTab'); if (nt) nt.href = base;
    f.src = base + '&embed=1';
    o.classList.remove('hidden');
  }
  function closeDoc() {
    var o = $('docOverlay'), f = $('docFrame');
    if (f) f.src = 'about:blank';
    if (o) o.classList.add('hidden');
  }
  function bindClientBody() {
    var pb = $('pushBtn'); if (pb) pb.addEventListener('click', enablePush);
    var pt = $('pushTestBtn'); if (pt) pt.addEventListener('click', testPush);
    document.querySelectorAll('[data-doc]').forEach(function (b) { b.addEventListener('click', function () { openDoc(b.getAttribute('data-doc'), b.getAttribute('data-doc-title')); }); });
    var send = $('clMsgSend'); if (send) send.addEventListener('click', async function () {
      var ta = $('clMsgText'); var txt = ta ? ta.value.trim() : ''; if (!txt) { toast('Напишите сообщение'); return; }
      send.disabled = true;
      try { await api('/api/portal/message', { kind: 'client', body: { text: txt } }); toast('Сообщение отправлено'); await loadClient(); render(); }
      catch (e) { send.disabled = false; toast(e.message); }
    });
  }
  async function loadPcSession() {
    if (!state.empToken) return;
    state.pcSessionLoading = true;
    try {
      var d = await api('/api/mobile/pc/session', { kind: 'employee' });
      state.pcSession = d && d.ok ? d : { ok: false, active: false };
      state.pcSessionError = '';
    } catch (e) {
      state.pcSession = { active: false };
      state.pcSessionError = (e && e.message) || 'Не удалось проверить сессию на ПК';
    }
    state.pcSessionLoading = false;
  }

  function renderPcTab() {
    if (state.pcSessionLoading) return '<div class="card"><div class="empty">Проверяем сессию на ПК…</div></div>';
    var s = state.pcSession;
    var html = '<div class="card"><h2>Сессия на компьютере</h2>';
    if (s && s.active) {
      html += '<p class="hint">Сейчас выполнен вход на ПК. Закройте сессию, если компьютер больше не используется или это были не вы.</p>' +
        '<div class="pcSessRow"><span>Устройство</span><b>' + esc((s.session && s.session.ip) || '—') + '</b></div>' +
        '<div class="pcSessRow"><span>Браузер</span><b>' + esc((s.session && s.session.ua) || '—') + '</b></div>' +
        '<div class="pcSessRow"><span>Вход</span><b>' + esc(fmt(s.session && s.session.at)) + '</b></div>' +
        '<button type="button" class="primary" id="pcSessionClose"' + (state.pcSessionBusy ? ' disabled' : '') + '>' + (state.pcSessionBusy ? 'Закрываем…' : 'Закрыть сессию на ПК') + '</button>';
    } else {
      html += '<p class="hint">Активной сессии на ПК нет.</p>';
    }
    if (state.pcSessionError) html += '<div class="msg err">' + esc(state.pcSessionError) + '</div>';
    html += '<button type="button" class="ghost" id="pcSessionRefresh">Обновить</button></div>';
    html += '<div class="card"><h2>Вход на ПК</h2><p class="hint">Отсканируйте QR-код с экрана компьютера или введите код — вход на ПК выполнится сразу.</p>' +
      '<button type="button" class="primary" id="pcScanOpenTab">📷 Сканировать QR с экрана ПК</button>' +
      '<button type="button" class="ghost" id="pcTabLogin">💻 Ввести код вручную</button></div>';
    return html;
  }

  function renderEmployeeBody() {
    var e = state.emp; if (!e) return;
    var html = '';
    if (state.tab === 'orders') {
      var deals = e.deals || [];
      if (!deals.length) html = '<div class="empty">Заказов пока нет. Назначьте чат/уровень клиента на сотрудника в настройках распределения.</div>';
      deals.forEach(function (d) {
        var opts = (e.stages || []).map(function (s) { return '<option value="' + esc(s.key) + '"' + ((d.stage || 'new') === s.key ? ' selected' : '') + '>' + esc(s.label) + '</option>'; }).join('');
        html += '<div class="card"><div class="num" style="font-size:11px;color:var(--dim)">' + esc(d.number || '') + ' · ' + esc(fmt(d.updatedAt)) + '</div>' +
          '<div class="title" style="font-size:14px;font-weight:600;margin:4px 0 6px">' + esc(d.title || 'Заказ') + '</div>' +
          '<div style="font-size:12px;color:var(--dim);margin-bottom:5px">Клиент: <b style="color:#eaf4ee">' + esc(d.clientName || '—') + '</b>' + (d.clientPhone ? ' · ' + esc(d.clientPhone) : '') + '</div>' +
          '<div>' + stageBadge(d.stage) + '</div>' +
          '<div class="amt" style="font-size:14px;font-weight:700;margin-top:6px">' + money(d.amount) + '</div>' + itemsHtml(d.items) +
          '<div style="margin-top:9px"><label class="hint">Статус заказа' + (d.canChangeStage ? ' (клиент получит уведомление)' : ' (только просмотр)') + '</label><select data-emp-stage="' + esc(d.id) + '"' + (d.canChangeStage ? '' : ' disabled') + '>' + opts + '</select></div>' +
          (d.assigneeName ? '<div class="meta" style="font-size:11px;color:var(--dim);margin-top:5px">Ответственный: ' + esc(d.assigneeName) + '</div>' : '') + '</div>';
      });
    } else if (state.tab === 'chats') {
      if (state.activeChat) {
        var chat = (e.chats || []).find(function (c) { return c.key === state.activeChat; });
        var msgs = (e.inbox || []).filter(function (m) { return (m.chatKey || ((m.channel || 'email') + ':' + String(m.address || m.clientId || '').toLowerCase())) === state.activeChat; }).slice().reverse();
        html += '<div class="chatHead"><button type="button" class="ghost tiny" id="chatBack">← Назад</button><div><b>' + esc(chat ? chat.title : 'Чат') + '</b><div class="hint">' + esc(chat ? (chat.channel + ' · ' + (chat.levelName || '') + (chat.assigneeName ? ' · ' + chat.assigneeName : '')) : '') + '</div></div></div>';
        if (!msgs.length) html += '<div class="empty">Сообщений пока нет.</div>';
        msgs.forEach(function (m) { html += '<div class="msgBubble' + (m.direction === 'out' ? ' out' : '') + '"><div class="m">' + (m.direction === 'out' ? 'Вы' : esc(m.from || 'Клиент')) + ' · ' + esc(fmt(m.ts)) + '</div>' + esc(m.text || '') + '</div>'; });
        if (msgs.length) {
          html += '<div class="card" style="margin-top:10px"><textarea id="empReplyText" placeholder="Ответ клиенту…"></textarea><button type="button" class="primary" id="empReplySend">Отправить ответ</button></div>';
        }
      } else {
        var chats = e.chats || [];
        if (!chats.length) html = '<div class="empty">Чатов пока нет. Назначьте чат на сотрудника в настройках распределения — он появится здесь.</div>';
        chats.forEach(function (c) {
          html += '<div class="card chatRow" data-chat="' + esc(c.key) + '"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(c.title || c.address || 'Чат') + '</b>' + (c.unread ? '<span class="badge" style="border-color:rgba(255,123,143,.5);color:#ffc2cc">новых: ' + c.unread + '</span>' : '') + '</div>' +
            '<div class="hint" style="margin-top:3px">' + esc(c.channel || '') + (c.levelName ? ' · ' + esc(c.levelName) : '') + (c.assigneeName ? ' · ' + esc(c.assigneeName) : '') + '</div>' +
            '<div class="meta" style="font-size:11.5px;color:var(--dim);margin-top:5px">' + esc(c.lastText || '') + '</div></div>';
        });
      }
    } else if (state.tab === 'notifications') {
      html = notifHtml();
    } else if (state.tab === 'pc') {
      html = renderPcTab();
    }
    $('employeeBody').innerHTML = html;
    bindEmployeeBody();
  }
  function bindEmployeeBody() {
    var pb = $('pushBtn'); if (pb) pb.addEventListener('click', enablePush);
    var pt = $('pushTestBtn'); if (pt) pt.addEventListener('click', testPush);
    var body = $('employeeBody');
    body.querySelectorAll('[data-emp-stage]').forEach(function (sel) {
      sel.addEventListener('change', async function () {
        var id = sel.getAttribute('data-emp-stage'); var oldVal = (state.emp.deals.find(function (x) { return x.id === id; }) || {}).stage;
        sel.disabled = true;
        try {
          await api('/api/mobile/employee/deal-stage', { kind: 'employee', body: { dealId: id, stage: sel.value } });
          toast('Статус изменён — клиент получит уведомление');
          await loadEmployee(); await loadNotifications(); render();
        } catch (e) { sel.value = oldVal || 'new'; sel.disabled = false; toast(e.message); }
      });
    });
    var pcs = $('pcSessionClose');
    if (pcs) pcs.addEventListener('click', async function () {
      if (state.pcSessionBusy) return;
      state.pcSessionBusy = true; render();
      try {
        await api('/api/mobile/pc/session/close', { kind: 'employee', body: {} });
        state.pcSession = { active: false };
        state.pcSessionBusy = false;
        toast('Сессия на ПК закрыта');
        await loadPcSession();
        render();
      } catch (e) {
        state.pcSessionBusy = false; render();
        toast((e && e.message) || 'Не удалось закрыть сессию');
      }
    });
    var pcr = $('pcSessionRefresh');
    if (pcr) pcr.addEventListener('click', async function () {
      state.pcSessionLoading = true; render();
      await loadPcSession();
      render();
    });
    var pcl = $('pcTabLogin');
    if (pcl) pcl.addEventListener('click', function () { openPcGate({}); });
    var pcsn = $('pcScanOpenTab');
    if (pcsn) pcsn.addEventListener('click', openQrScan);
    body.querySelectorAll('[data-chat]').forEach(function (row) {
      row.addEventListener('click', function () { state.activeChat = row.getAttribute('data-chat'); render(); });
    });
    var back = $('chatBack'); if (back) back.addEventListener('click', function () { state.activeChat = ''; render(); });
    var send = $('empReplySend'); if (send) send.addEventListener('click', async function () {
      var ta = $('empReplyText'); var txt = ta ? ta.value.trim() : ''; if (!txt) { toast('Напишите ответ'); return; }
      var chatMsgs = (state.emp.inbox || []).filter(function (m) { return (m.chatKey || '') === state.activeChat; });
      var target = chatMsgs.find(function (m) { return m.direction !== 'out'; }) || chatMsgs[0];
      if (!target) { toast('В чате нет сообщений для ответа'); return; }
      send.disabled = true;
      try {
        await api('/api/inbox/reply', { kind: 'employee', body: { id: target.id, text: txt } });
        toast('Ответ отправлен'); await loadEmployee(); await loadNotifications(); render();
      } catch (e) { send.disabled = false; toast(e.message); }
    });
  }
  function renderNav() {
    var nav = $('navInner'); if (!nav) return;
    var items;
    if (state.mode === 'client') items = [['orders', '📦', 'Заказы'], ['docs', '📄', 'Документы'], ['messages', '💬', 'Сообщения'], ['notifications', '🔔', 'Уведомления']];
    else items = [['orders', '📦', 'Заказы'], ['chats', '💬', 'Чаты'], ['notifications', '🔔', 'Уведомления'], ['pc', '💻', 'ПК']];
    nav.innerHTML = items.map(function (it) {
      var badge = it[0] === 'notifications' && state.unread ? '<span class="dot"></span>' : '';
      return '<button type="button" data-nav="' + it[0] + '" class="' + (state.tab === it[0] ? 'active' : '') + '"><span class="ico">' + it[1] + '</span><span>' + it[2] + badge + '</span></button>';
    }).join('');
    nav.querySelectorAll('[data-nav]').forEach(function (b) {
      b.addEventListener('click', async function () {
        state.tab = b.getAttribute('data-nav');
        if (state.tab !== 'chats') state.activeChat = '';
        if (state.tab === 'pc') state.pcSessionLoading = true;
        render();
        try {
          if (state.mode === 'client') { await loadClient(); await loadNotifications(); }
          else if (state.mode === 'employee') { await loadEmployee(); await loadNotifications(); }
          if (state.tab === 'notifications') await markRead();
          if (state.tab === 'pc') await loadPcSession();
        } catch (e) { if (state.tab === 'pc') state.pcSessionLoading = false; }
        render();
      });
    });
  }
  function render() {
    if (!state.mode) return;
    showApp('client'); renderClientBody(); renderNav();
  }

  /* ---------------- init ---------------- */
  function bind() {
    $('clSendCode').addEventListener('click', sendClientCode);
    $('clVerify').addEventListener('click', verifyClient);
    $('logoutBtn').addEventListener('click', logout);
    var ccr = $('clCaptchaRefresh'); if (ccr) ccr.addEventListener('click', function () { loadCaptchaInto('client'); });
    document.querySelectorAll('#mobileAuthTabs [data-mtab]').forEach(function (b) {
      b.addEventListener('click', function () { setMobileTab(b.getAttribute('data-mtab')); });
    });
    var pquick = $('pcQuickBtn');
    if (pquick) pquick.addEventListener('click', function () { openPcGate({}); });
    var pgo = $('pcGateOpen'); if (pgo) pgo.addEventListener('click', function () { openPcGate({}); });
    var pgs = $('pcScanOpen'); if (pgs) pgs.addEventListener('click', openQrScan);
    var pgt = $('pcGateTop'); if (pgt) pgt.addEventListener('click', function () { openPcGate({}); });
    var pgc = $('pcGateClose'); if (pgc) pgc.addEventListener('click', closePcGate);
    var qsc = $('qrScanClose'); if (qsc) qsc.addEventListener('click', closeQrScan);
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-pass-toggle]') : null;
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      var input = document.getElementById(btn.getAttribute('data-pass-toggle'));
      if (!input) return;
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = passEyeSvg(show);
      btn.classList.toggle('on', show);
      btn.title = show ? 'Скрыть пароль' : 'Показать пароль';
      btn.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    });
    var dc = $('docClose'); if (dc) dc.addEventListener('click', closeDoc);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDoc(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) closeQrScan(); });
    window.addEventListener('pagehide', function () { closeQrScan(); });
    initCountries();
  }
  async function init() {
    bind(); setLoginMode('client');
    try {
      if ('serviceWorker' in navigator && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) navigator.serviceWorker.register('/guard-sw.js', { scope: '/' }).catch(function () {});
    } catch (e) { /* ignore */ }
    try { state.clientToken = localStorage.getItem(CLIENT_KEY) || ''; state.empToken = localStorage.getItem(EMP_KEY) || ''; } catch (e) { /* ignore */ }
    try {
      if (state.clientToken) {
        try { await loadClient(); await loadNotifications(); showApp('client'); render(); startPoll(); }
        catch (e) { state.clientToken = ''; try { localStorage.removeItem(CLIENT_KEY); } catch (e2) {} }
      }
      // Токен сотрудника (если остался) используется только для подтверждения входа на ПК.
      // Мобильный офис сотруднику недоступен — всегда показываем клиентский вход.
      if (!state.mode) showLogin();
      if (new URLSearchParams(location.search).get('tab') === 'notifications' && state.mode) { state.tab = 'notifications'; render(); markRead(); }
      // QR входа на ПК: /mobile.html?pcLogin=<token> — подтверждение открывается прямо в этом окне.
      var qs = new URLSearchParams(location.search);
      var pcLogin = qs.get('pcLogin') || '';
      var pcCode = qs.get('pcCode') || '';
      if (pcLogin || pcCode) {
        setMobileTab('guard');
        openPcGate({ token: pcLogin, code: pcCode });
        try {
          qs.delete('pcLogin'); qs.delete('pcCode');
          var clean = qs.toString();
          history.replaceState(null, '', location.pathname + (clean ? '?' + clean : '') + (location.hash || ''));
        } catch (e2) { /* ignore */ }
      }
    } catch (e) { showLogin(); }
  }
  init();
})();
