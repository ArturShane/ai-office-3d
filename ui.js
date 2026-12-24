/* Интерфейс AI-офиса: вход, тарифы, офисы, команда, чаты.
   Работает поверх window.AIRoom из app.js.
   Чат идёт через локальный server.js → DeepSeek; без сервера — демо-шаблоны. */
(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  // ------------------------------------------------------------------ storage
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватный режим */ }
    },
    del(key) {
      try { localStorage.removeItem(key); } catch (e) { /* приватный режим */ }
    }
  };

  function toast(text) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // --------------------------------------------------------------------- auth
  const USERS_KEY = 'airoom.users';
  const SESSION_KEY = 'airoom.session';
  const GUEST_PLAN_KEY = 'airoom.guestplan';

  const users = () => store.get(USERS_KEY, []);
  const saveUsers = list => store.set(USERS_KEY, list);
  let session = store.get(SESSION_KEY, null);
  let sessionWatchTimer = null;
  const PASS_EYE_OPEN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 12s3.6-6.5 10.2-6.5S22.2 12 22.2 12s-3.6 6.5-10.2 6.5S1.8 12 1.8 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  const PASS_EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 12s3.6-6.5 10.2-6.5S22.2 12 22.2 12s-3.6 6.5-10.2 6.5S1.8 12 1.8 12Z"/><circle cx="12" cy="12" r="2.8"/><path d="M3.5 3.5l17 17"/></svg>';
  const TG_LINK_ICON = '<svg class="tg-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#229ED9"/><path fill="#fff" d="M18.6 6.2 3.9 11.9c-.8.3-.8 1.4 0 1.7l3.9 1.3 1.5 4.6c.2.6 1 .8 1.4.3l2.1-2.6 3.7 2.7c.6.4 1.5.1 1.7-.6l2.2-11.5c.2-.9-.7-1.6-1.5-1.2z"/></svg>';

  // ------------------------------------------------------------------ визиты
  const VISITOR_KEY = 'airoom.vid';
  function readCookie(name) {
    try {
      const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  }
  function visitorId() {
    let v = readCookie('airoom_vid');
    if (!v) {
      try {
        v = localStorage.getItem(VISITOR_KEY) || '';
        if (!v) {
          v = 'v_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
          localStorage.setItem(VISITOR_KEY, v);
        }
      } catch (e) { v = ''; }
    }
    return v;
  }
  // отметка входа: для аккаунта — по токену (uid на сервере), для гостя — по visitor id
  async function reportVisit() {
    try {
      const u = currentUser();
      const headers = { 'Content-Type': 'application/json' };
      if (u && u.token) headers['x-auth-token'] = u.token;
      await fetch('/api/visit', {
        method: 'POST', headers,
        body: JSON.stringify({ vid: visitorId(), path: location.pathname })
      });
    } catch (e) { /* не критично */ }
  }

  function currentUser() {
    if (!session) return null;
    if (session.guest) return { email: 'guest@local', name: 'Гость', plan: 'scale', guest: true };
    if (session.token) {
      return {
        email: session.email,
        name: session.name || session.email,
        role: session.role || 'user',
        limits: session.limits || null,
        plan: session.plan || 'scale',
        trialEndsAt: Number(session.trialEndsAt) || 0,
        token: session.token
      };
    }
    return users().find(u => u.email === session.email) || null;
  }

  let serverRole = null;

  function isStaff() {
    const u = currentUser();
    const role = serverRole || (u && u.role);
    return role === 'owner' || role === 'admin';
  }

  function bytesToHex(bytes) {
    return Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function pbkdf2(text, saltBytes, iterations) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(text), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: iterations, hash: 'SHA-256' }, key, 256);
    return bytesToHex(bits);
  }

  async function hashPassword(text) {
    try {
      if (window.crypto && crypto.subtle) {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const hash = await pbkdf2(text, salt, 150000);
        return 'pbkdf2$150000$' + bytesToHex(salt) + '$' + hash;
      }
    } catch (e) { /* нет WebCrypto */ }
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    return 'fnv:' + h.toString(16);
  }

  async function verifyPassword(text, stored) {
    if (!stored) return false;
    if (stored.indexOf('pbkdf2$') === 0) {
      const p = stored.split('$');
      if (p.length !== 4) return false;
      try {
        const salt = new Uint8Array(p[2].match(/.{2}/g).map(h => parseInt(h, 16)));
        const hash = await pbkdf2(text, salt, Number(p[1]) || 150000);
        return hash === p[3];
      } catch (e) { return false; }
    }
    // старые локальные хеши: sha256('airoom|'+pass) или fnv
    try {
      if (window.crypto && crypto.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('airoom|' + text));
        if (bytesToHex(buf) === stored) return 'legacy';
      }
    } catch (e) { /* ignore */ }
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    return ('fnv:' + h.toString(16)) === stored ? 'legacy' : false;
  }

  let authMode = 'login';
  let authTab = 'login';
  let qrToken = null;
  let qrPollSecret = '';
  let qrPoll = null;
  let qrDemo = false;
  let qrGuardData = null;
  let qrGuardMode = 'auto';
  let qrExpireTimer = null;
  let qrExpiresAt = 0;
  let tgCodeExpireTimer = null;
  let phoneState = { phone: '', code: '', token: null, demo: false, poll: null };

  function normalizePhone(value) {
    let d = String(value || '').replace(/\D/g, '');
    if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
    if (d.length === 10) d = '7' + d;
    return d;
  }

  function phonePretty(d) {
    const s = String(d || '');
    if (s.length !== 11) return '+' + s;
    return '+7 ' + s.slice(1, 4) + ' ' + s.slice(4, 7) + '-' + s.slice(7, 9) + '-' + s.slice(9, 11);
  }

  function setAuthError(text) {
    const el = $('#auth-err');
    if (el) el.textContent = text || '';
  }

  function setPhoneStatus(text) {
    const el = $('#phone-status');
    if (el) el.textContent = text || '';
  }

  function setAuthMode(mode) {
    authMode = mode;
    $$('[data-only="register"]').forEach(el => { el.hidden = mode !== 'register'; });
    $('#auth-submit').textContent = mode === 'register' ? 'Создать аккаунт' : 'Войти';
    $('#f-pass').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    const st = $('#auth-switch-text');
    if (st) st.textContent = mode === 'register' ? 'Уже есть аккаунт?' : 'Нет аккаунта?';
    const sb = $('#auth-switch-btn');
    if (sb) sb.textContent = mode === 'register' ? 'Войти' : 'Регистрация';
    setAuthError('');
  }

  function setAuthTab(tab) {
    authTab = tab;
    $$('.auth-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.auth-panel').forEach(p => { p.hidden = p.dataset.panel !== tab; });
    setAuthError('');
    if (tab !== 'qr') stopQrPoll();
    stopJoinQrTimers();
    if (tab === 'qr') startQrLogin();
    if (tab === 'phone') setPhoneStatus('');
    if (tab === 'login') setTimeout(() => { const f = $('#f-login'); if (f) f.focus(); }, 40);
  }

  function restartGuardBar(el, ms) {
    if (!el) return;
    const fill = el.querySelector('.guard-bar-fill');
    if (!fill) return;
    fill.style.setProperty('--bar-ms', Math.max(50, Math.round(ms)) + 'ms');
    fill.style.animation = 'none';
    void fill.offsetWidth;
    fill.style.animation = '';
    el.classList.remove('expired');
  }

  function stopQrExpire() {
    if (qrExpireTimer) { clearTimeout(qrExpireTimer); qrExpireTimer = null; }
  }

  // QR и буквенный код живут 45 секунд; при истечении автоматически запускаем новый вход.
  function startQrExpire(expiresAt) {
    stopQrExpire();
    qrExpiresAt = Number(expiresAt) || 0;
    const el = $('#qr-progress');
    if (el) el.hidden = !qrExpiresAt;
    if (!qrExpiresAt) return;
    const ms = Math.max(600, qrExpiresAt - Date.now() + 150);
    if (el) restartGuardBar(el, ms);
    qrExpireTimer = setTimeout(function () {
      qrExpireTimer = null;
      try { startQrLogin(); } catch (e) { /* ignore */ }
    }, ms);
  }

  function stopTgCodeTimer() {
    const el = $('#tg-code-progress');
    if (el) el.hidden = true;
    if (tgCodeExpireTimer) { clearTimeout(tgCodeExpireTimer); tgCodeExpireTimer = null; }
  }

  function startTgCodeTimer(expiresAt) {
    stopTgCodeTimer();
    const el = $('#tg-code-progress');
    if (!el) return;
    const end = Number(expiresAt) || (Date.now() + 10 * 60 * 1000);
    const ms = Math.max(500, end - Date.now());
    el.hidden = false;
    restartGuardBar(el, ms);
    tgCodeExpireTimer = setTimeout(function () {
      tgCodeExpireTimer = null;
      el.classList.add('expired');
      setTgCodeStatus('Время ввода кода истекло — запросите новый код', 'err');
    }, ms);
  }

  function stopQrPoll() {
    if (qrPoll) { clearInterval(qrPoll); qrPoll = null; }
    stopQrExpire();
  }

  function stopPhonePoll() {
    if (phoneState.poll) { clearInterval(phoneState.poll); phoneState.poll = null; }
  }

  function applyServerSession(data) {
    if (!data || !data.token || !data.user) return;
    const u = data.user;
    const ident = u.email || ('phone:' + (u.phone || ''));
    session = { email: ident, name: u.name, role: u.role, token: data.token, phone: u.phone || '', limits: u.limits || null, plan: u.plan || 'beta', trialEndsAt: Number(u.trialEndsAt) || 0 };
    store.set(SESSION_KEY, session);
    if (u.plan) {
      store.set('airoom.plan.' + ident, u.plan);
      try {
        const list = users();
        const target = list.find(x => x.email === ident);
        if (target) { target.plan = u.plan; if (u.role) target.role = u.role; saveUsers(list); }
        else { list.push({ email: ident, name: u.name, role: u.role, plan: u.plan, pass: null }); saveUsers(list); }
      } catch (e) { /* локальная база */ }
    }
    stopQrPoll();
    stopPhonePoll();
    toast('С возвращением!');
    try { enterApp(); } catch (err) {
      console.error('enterApp', err);
      try { toast('Ошибка интерфейса: ' + (err && err.message ? err.message : err)); } catch (e2) {}
    }
  }

  // ------------------------------------------------------------- QR-код
  function renderQr(text) {
    const box = $('#qr-box');
    if (!box) return;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      box.innerHTML = qr.createImgTag(6, 10);
    } catch (e) {
      box.innerHTML = '<div class="qr-placeholder">Не удалось построить QR-код</div>';
    }
  }

  function codeFieldCells(id) {
    const box = document.getElementById(id);
    return box ? Array.prototype.slice.call(box.querySelectorAll('.code-cell')) : [];
  }

  function readCodeField(id) {
    return codeFieldCells(id).map(function (c) { return c.value || ''; }).join('').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function clearCodeField(id) {
    codeFieldCells(id).forEach(function (c) { c.value = ''; });
  }

  function bindCodeField(id, onEnter) {
    const cells = codeFieldCells(id);
    if (!cells.length) return;
    cells.forEach(function (cell, idx) {
      cell.addEventListener('input', function () {
        const clean = String(cell.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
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
        } else if (ev.key === 'Enter' && onEnter) {
          onEnter(); ev.preventDefault();
        }
      });
      cell.addEventListener('paste', function (ev) {
        const txt = (ev.clipboardData || window.clipboardData).getData('text') || '';
        const clean = txt.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, cells.length);
        if (!clean) return;
        ev.preventDefault();
        cells.forEach(function (c, i) { c.value = clean[i] || ''; });
        const next = cells[Math.min(clean.length, cells.length - 1)];
        if (next) next.focus();
      });
      cell.addEventListener('focus', function () { try { cell.select(); } catch (e) { /* ignore */ } });
    });
  }

  function renderGuardQr() {
    const box = $('#qr-box'), st = $('#qr-status'), linkEl = $('#qr-link');
    const appBtn = $('#qr-mode-app'), tgBtn = $('#qr-mode-tg');
    const approveBox = $('#qr-approve-code'), approveVal = $('#qr-approve-value');
    if (!box || !qrGuardData) return;
    const hasApp = !!qrGuardData.mobileUrl;
    let mode = 'tg';
    if (qrGuardMode === 'tg') mode = 'tg';
    else if (hasApp) mode = 'app';
    const url = mode === 'app' ? qrGuardData.mobileUrl : qrGuardData.url;
    renderQr(url);
    if (appBtn) {
      appBtn.classList.toggle('active', mode === 'app');
      appBtn.disabled = !hasApp;
    }
    if (tgBtn) tgBtn.classList.toggle('active', mode === 'tg');
    if (approveBox && approveVal) {
      approveBox.hidden = !qrGuardData.approveCode;
      approveVal.textContent = qrGuardData.approveCode || '—';
    }
    if (linkEl) {
      if (mode === 'app') {
        linkEl.hidden = true;
        linkEl.innerHTML = '';
      } else {
        linkEl.hidden = false;
        linkEl.innerHTML = '<a class="tg-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener">' + TG_LINK_ICON + 'Открыть Telegram и подтвердить</a>';
      }
    }
    if (st) st.textContent = '';
  }

  async function startQrLogin() {
    stopQrPoll();
    const box = $('#qr-box'), st = $('#qr-status'), demoBtn = $('#qr-demo-confirm'), linkEl = $('#qr-link');
    if (!box) return;
    box.innerHTML = '<div class="qr-placeholder">Готовим QR-код…</div>';
    if (st) st.textContent = '';
    if (linkEl) linkEl.textContent = '';
    const approveBox = $('#qr-approve-code');
    if (approveBox) approveBox.hidden = true;
    const expireBox = $('#qr-progress');
    if (expireBox) expireBox.hidden = true;
    if (demoBtn) demoBtn.hidden = true;
    qrToken = null; qrPollSecret = ''; qrGuardData = null;
    let token = null;
    try {
      const resp = await fetch('/api/guard/start', { method: 'POST' });
      if (resp.ok) { const data = await resp.json(); token = data.token; qrToken = token; qrGuardData = data; }
    } catch (e) { /* сервер недоступен */ }
    if (!token || !qrGuardData || !qrGuardData.url) {
      box.innerHTML = '<div class="qr-placeholder">Сервер недоступен — обновите страницу</div>';
      if (st) st.textContent = 'Не удалось получить QR-код';
      return;
    }
    renderGuardQr();
    startQrExpire(qrGuardData.expiresAt);
    qrPoll = setInterval(async () => {
      try {
        const r = await fetch('/api/guard/status?token=' + encodeURIComponent(token));
        const d = await r.json();
        if (token !== qrToken) return;
        if (d.status === 'confirmed' && d.user && d.token) { stopQrPoll(); applyServerSession({ user: d.user, token: d.token }); }
        else if (d.status === 'expired') { stopQrPoll(); startQrLogin(); }
        else if (d.status === 'trial_expired') { stopQrPoll(); if (st) st.textContent = d.error || 'Пробный период 3 дня закончился — вход закрыт'; }
        else if (d.status === 'twofa_required') { stopQrPoll(); if (st) st.textContent = d.error || 'Для аккаунта включена 2FA — войдите по паролю и коду 2FA'; }
        else if (d.status === 'rejected') { stopQrPoll(); if (st) st.textContent = 'Вход отклонён — нажмите «Обновить QR-код»'; }
      } catch (e) { /* сеть */ }
    }, 1600);
  }

  function setTgCodeStatus(text, cls) {
    const el = $('#tg-code-status');
    if (el) { el.textContent = text || ''; el.className = 'auth-hint' + (text && cls ? ' ' + cls : ''); }
  }

  async function sendTgLoginCode() {
    const loginEl = $('#tg-code-login');
    const login = String((loginEl && loginEl.value) || '').trim();
    if (!login) { setTgCodeStatus('Укажите email или телефон аккаунта', 'err'); if (loginEl) loginEl.focus(); return; }
    setTgCodeStatus('Отправляем код в Telegram…', 'info');
    try {
      const r = await fetch('/api/guard/code/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: login }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok) { setTgCodeStatus(d.note || 'Код отправлен в Telegram. Введите его ниже.', 'ok'); startTgCodeTimer(d.expiresAt); clearCodeField('tg-code-field'); const cells = codeFieldCells('tg-code-field'); if (cells.length) cells[0].focus(); }
      else setTgCodeStatus(d.error || 'Не удалось отправить код в Telegram', 'err');
    } catch (e) { setTgCodeStatus('Нет связи с сервером', 'err'); }
  }

  async function verifyTgLoginCode() {
    const loginEl = $('#tg-code-login');
    const login = String((loginEl && loginEl.value) || '').trim();
    const code = readCodeField('tg-code-field');
    if (!login) { setTgCodeStatus('Укажите email или телефон аккаунта', 'err'); return; }
    if (!/^[A-Z0-9]{6}$/.test(code)) { setTgCodeStatus('Введите 6 символов: заглавные буквы и цифры', 'err'); return; }
    setTgCodeStatus('Проверяем код…', 'info');
    try {
      const r = await fetch('/api/guard/code/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: login, code: code }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok && d.user && d.token) { stopTgCodeTimer(); stopQrPoll(); setTgCodeStatus('Код верный — входим…', 'ok'); applyServerSession({ user: d.user, token: d.token }); }
      else setTgCodeStatus(d.error || 'Неверный код', 'err');
    } catch (e) { setTgCodeStatus('Нет связи с сервером', 'err'); }
  }

  function demoPhoneLogin(phone) {
    const p = normalizePhone(phone || '79990000001');
    const email = p + '@phone.local';
    const list = users();
    let u = list.find(x => x.email === email || normalizePhone(x.phone) === p);
    if (!u) {
      u = { email, phone: p, name: 'Гость ' + p.slice(-4), pass: null, plan: 'free', createdAt: Date.now() };
      list.push(u);
      saveUsers(list);
    }
    session = { email, name: u.name, phone: p };
    store.set(SESSION_KEY, session);
    stopQrPoll();
    stopPhonePoll();
    toast('Вход по телефону (демо)');
    enterApp();
  }

  // ------------------------------------------------------------- телефон + push
  function showPushCard(code, phone) {
    const card = $('#push-card');
    if (card) card.hidden = false;
    const c = $('#push-code');
    if (c) c.textContent = code;
    const openBtn = $('#push-open');
    if (openBtn) openBtn.dataset.phone = phone;
    setPhoneStatus('Push-уведомление отправлено. Подтвердите вход.');
  }

  async function startPhoneLogin() {
    const phone = normalizePhone($('#f-phone').value);
    if (!/^7\d{10}$/.test(phone)) {
      setPhoneStatus('Введите номер в формате +7 XXX XXX-XX-XX');
      return;
    }
    const card = $('#push-card');
    if (card) card.hidden = true;
    setPhoneStatus('Отправляем push-уведомление…');
    phoneState = { phone: phone, code: '', token: null, demo: false, poll: null };
    let data = null;
    try {
      const r = await fetch('/api/phone/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone })
      });
      if (r.ok) data = await r.json();
      else {
        const err = await r.json().catch(() => ({}));
        if (err.error) { setPhoneStatus(err.error); return; }
      }
    } catch (e) { /* сервер недоступен */ }

    if (!data) {
      phoneState.demo = true;
      phoneState.code = '4821';
      showPushCard('4821', phone);
      setPhoneStatus('Демо-режим: сервер недоступен, код показан в «телефоне» на экране.');
      return;
    }
    phoneState.token = data.token;
    if (data.demoCode) {
      phoneState.code = data.demoCode;
      showPushCard(data.demoCode, phone);
      setPhoneStatus('Push отправлен (демо: код показан на экране).');
    } else {
      setPhoneStatus('Push отправлен. Подтвердите вход на телефоне.');
    }
    phoneState.poll = setInterval(async () => {
      try {
        const r = await fetch('/api/phone/status?phone=' + encodeURIComponent(phone));
        const d = await r.json();
        if (d.status === 'confirmed') applyServerSession(d);
      } catch (e) { /* сеть */ }
    }, 1600);
  }

  async function confirmPhonePush() {
    if (phoneState.demo || !phoneState.token) {
      demoPhoneLogin(phoneState.phone);
      return;
    }
    try {
      const r = await fetch('/api/phone/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneState.phone, code: phoneState.code })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setPhoneStatus(d.error || 'Не удалось подтвердить вход'); return; }
      applyServerSession(d);
    } catch (e) {
      setPhoneStatus('Сервер недоступен — войдите по логину и паролю');
    }
  }

  // ------------------------------------------------------------- логин и пароль
  let authCaptchaId = '';
  let login2faChallenge = '';
  async function loadAuthCaptcha() {
    try {
      const r = await fetch('/api/captcha/new');
      const d = await r.json().catch(function () { return {}; });
      if (!d.ok || !d.svg) return;
      authCaptchaId = d.id || '';
      const box = document.getElementById('captcha-box');
      if (box) box.innerHTML = d.svg;
      const inp = document.getElementById('f-captcha');
      if (inp) inp.value = '';
    } catch (e) { /* сеть */ }
  }
  async function confirmLogin2fa() {
    const inp = document.getElementById('login-2fa-code');
    const code = String((inp && inp.value) || '').trim();
    if (!code) { setAuthError('Введите код 2FA'); if (inp) inp.focus(); return; }
    if (!login2faChallenge) { setAuthError('Запрос 2FA истёк — войдите заново'); return; }
    try {
      const r = await fetch('/api/login/2fa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challenge: login2faChallenge, code: code }) });
      const d = await r.json().catch(function () { return {}; });
      if (!r.ok || !d.token) { setAuthError(d.error || 'Неверный код 2FA'); return; }
      const tfa = document.getElementById('login-2fa'); if (tfa) tfa.hidden = true;
      login2faChallenge = '';
      applyServerSession(d);
    } catch (e) { setAuthError('Нет связи с сервером'); }
  }
  async function submitAuth(e) {
    if (e) e.preventDefault();
    const loginRaw = ($('#f-login').value || '').trim();
    const pass = $('#f-pass').value || '';
    const name = ($('#f-name').value || '').trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(loginRaw);
    const phone = normalizePhone(loginRaw);
    const isPhone = /^7\d{10}$/.test(phone);

    if (!isEmail && !isPhone) return setAuthError('Укажите email или телефон');
    if (pass.length < 8) return setAuthError('Пароль должен быть не короче 8 символов');

    const consent = document.getElementById('f-consent');
    if (authMode === 'register' && consent && !consent.checked) {
      return setAuthError('Подтвердите согласие с офертой и политикой конфиденциальности');
    }
    const inviteCode = ((($('#f-invite') || {}).value) || '').trim().toUpperCase();
    const captchaAnswer = ((($('#f-captcha') || {}).value) || '').trim();

    if (authMode === 'register') {
      try {
        const resp = await fetch('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(isEmail
            ? { email: loginRaw.toLowerCase(), pass: pass, name: name, invite: inviteCode, captchaId: authCaptchaId, captcha: captchaAnswer }
            : { phone: phone, pass: pass, name: name, invite: inviteCode, captchaId: authCaptchaId, captcha: captchaAnswer })
        });
        const data = await resp.json().catch(() => ({}));
        loadAuthCaptcha();
        if (resp.ok && data.verifyRequired) {
          try { setAuthMode('login'); } catch (e) { /* ignore */ }
          setAuthError(data.message || 'Подтвердите email по ссылке из письма, затем войдите.');
          if (data.verifyUrl) { try { window.open(data.verifyUrl, '_blank'); } catch (e) { /* ignore */ } }
          return;
        }
        if (resp.ok) {
          applyServerSession(data);
          if (data.verifyUrl) {
            toast('Подтвердите email — открыли ссылку в новой вкладке');
            try { window.open(data.verifyUrl, '_blank'); } catch (e) { /* всплывающие окна */ }
          } else if (data.user && data.user.email && data.user.emailVerified === false) {
            toast('Проверьте почту и подтвердите email по ссылке из письма');
          }
          return;
        }
        if (resp.status !== 404 && resp.status !== 0) return setAuthError(data.error || 'Не удалось зарегистрироваться');
      } catch (err) { /* локальный режим */ }

      return setAuthError('Не удалось зарегистрироваться. Проверьте, что сервер запущен.');
    }

    try {
      const resp = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: loginRaw, pass: pass, captchaId: authCaptchaId, captcha: captchaAnswer })
      });
      const data = await resp.json().catch(() => ({}));
      loadAuthCaptcha();
      if (resp.ok && data && data.twofa) {
        login2faChallenge = data.challenge || '';
        const tfa = document.getElementById('login-2fa');
        if (tfa) tfa.hidden = false;
        const codeInp = document.getElementById('login-2fa-code');
        if (codeInp) { codeInp.value = ''; codeInp.focus(); }
        setAuthError('');
        return;
      }
      if (resp.ok) { applyServerSession(data); return; }
      if (resp.status !== 404 && resp.status !== 0) return setAuthError(data.error || 'Неверный логин или пароль');
    } catch (err) { /* локальный режим */ }

    const list = users();
    const existing = isEmail
      ? list.find(u => u.email === loginRaw.toLowerCase())
      : list.find(u => normalizePhone(u.phone) === phone);
    if (!existing) return setAuthError('Аккаунт не найден — перейдите к регистрации');
    if (!existing.pass) return setAuthError('Для этого аккаунта пароль не задан — войдите по телефону или QR');
    const passCheck = await verifyPassword(pass, existing.pass);
    if (!passCheck) return setAuthError('Неверный пароль');
    if (passCheck === 'legacy') { existing.pass = await hashPassword(pass); saveUsers(list); }
    session = { email: existing.email || ('phone:' + phone), name: existing.name, phone: existing.phone || '' };
    store.set(SESSION_KEY, session);
    enterApp();
  }

  function guestLogin() {
    stopJoinQrTimers();
    session = { guest: true };
    store.set(SESSION_KEY, session);
    enterApp();
  }

  // ------------------------------------------------- гостевой QR (конференция)
  let joinQrToken = '';
  let joinFailed = false;
  let joinQrExpiryTimer = null;
  let joinQrTick = null;
  let joinQrExpires = 0;

  function stopJoinQrTimers() {
    if (joinQrExpiryTimer) { clearTimeout(joinQrExpiryTimer); joinQrExpiryTimer = null; }
    if (joinQrTick) { clearInterval(joinQrTick); joinQrTick = null; }
  }

  function renderJoinQr(text) {
    const box = document.getElementById('join-qr-box');
    if (!box) return;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      box.innerHTML = qr.createImgTag(5, 8);
    } catch (e) {
      box.innerHTML = '<div class="qr-placeholder">Не удалось построить QR-код</div>';
    }
  }

  function joinQrCountdown() {
    const el = document.getElementById('join-qr-timer');
    if (!el) return;
    if (joinQrToken === 'offline') { el.textContent = 'Демо-ссылка (сервер не запущен)'; el.classList.remove('expired'); return; }
    const left = Math.max(0, Math.round((joinQrExpires - Date.now()) / 1000));
    if (left <= 0) {
      el.textContent = 'QR-код истёк — нажмите «Обновить QR-код»';
      el.classList.add('expired');
      return;
    }
    const m = Math.floor(left / 60), s = left % 60;
    el.textContent = 'Действует ещё ' + m + ':' + String(s).padStart(2, '0');
    el.classList.remove('expired');
  }

  function isLocalPageHost() {
    const host = String(location.hostname || '');
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  }

  async function startJoinQr() {
    stopJoinQrTimers();
    const box = document.getElementById('join-qr-box');
    const timer = document.getElementById('join-qr-timer');
    const link = document.getElementById('join-qr-link');
    if (!box) return;
    if (!isLocalPageHost()) {
      box.innerHTML = '<div class="qr-placeholder">QR-код показывает ведущий.<br>Попросите открыть «Гости» на его компьютере.</div>';
      if (timer) { timer.textContent = ''; timer.classList.remove('expired'); }
      if (link) link.textContent = '';
      return;
    }
    box.innerHTML = '<div class="qr-placeholder">Готовим QR…</div>';
    if (timer) { timer.textContent = '—'; timer.classList.remove('expired'); }
    let data = null;
    try {
      const r = await fetch('/api/join/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old: joinQrToken || undefined, ttl: 15 * 60 * 1000 })
      });
      if (r.ok) data = await r.json();
    } catch (e) { /* офлайн */ }
    if (!data || !data.token) {
      joinQrToken = 'offline';
      joinQrExpires = Date.now() + 15 * 60 * 1000;
      const u = location.origin + location.pathname + '?join=offline';
      renderJoinQr(u);
      if (link) link.textContent = 'Ссылка: ' + u + ' · сервер не запущен, гостевой вход по ссылке';
      if (timer) timer.textContent = 'Демо-ссылка (сервер не запущен)';
      return;
    }
    joinQrToken = data.token;
    joinQrExpires = data.expiresAt;
    const host = location.hostname || '';
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    const picked = qrPickUrl(data, isLocal);
    renderJoinQr(picked.url);
    if (link) link.textContent = 'Ссылка: ' + picked.url + picked.note;
    updateQrModeButtons();
    joinQrTick = setInterval(joinQrCountdown, 1000);
    joinQrCountdown();
    joinQrExpiryTimer = setTimeout(function () {
      stopJoinQrTimers();
      const b2 = document.getElementById('join-qr-box');
      if (b2) b2.innerHTML = '<div class="qr-placeholder">QR-код истёк.<br>Нажмите «Обновить QR-код»</div>';
      joinQrCountdown();
    }, Math.max(1000, data.ttl));
  }

  // переход по гостевой ссылке из QR: ?join=<token>
  async function tryJoinFromUrl() {
    let token = '';
    try { token = new URLSearchParams(location.search).get('join') || ''; } catch (e) { token = ''; }
    if (!token) return false;
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
    let ok = false;
    if (token === 'offline') ok = isLocalPageHost();
    else {
      try {
        const r = await fetch('/api/join/check?token=' + encodeURIComponent(token));
        if (r.ok) { const d = await r.json(); ok = !!d.ok; }
      } catch (e) { ok = false; }
    }
    if (!ok) {
      joinFailed = true;
      try { setAuthTab('login'); setAuthError('Срок действия QR-кода истёк. Попросите ведущего показать новый QR-код.'); } catch (e) {}
      return false;
    }
    joinFailed = false;
    session = { guest: true };
    store.set(SESSION_KEY, session);
    try { enterApp(); } catch (e) { console.error(e); }
    setTimeout(function () { try { toast('Вы подключились как гость — добро пожаловать в AI-офис 3D'); } catch (e) {} }, 700);
    return true;
  }

  function stopSessionWatch() {
    if (sessionWatchTimer) { clearInterval(sessionWatchTimer); sessionWatchTimer = null; }
  }

  async function checkSessionAlive() {
    if (!session || !session.token || session.guest) return;
    try {
      const r = await fetch('/api/me', { headers: { 'x-auth-token': session.token } });
      if (r.status === 401 || r.status === 403) {
        stopSessionWatch();
        try { toast('Сессия на ПК закрыта — войдите снова'); } catch (e) { /* ignore */ }
        logout();
      }
    } catch (e) { /* сеть */ }
  }

  function startSessionWatch() {
    stopSessionWatch();
    if (!session || !session.token || session.guest) return;
    sessionWatchTimer = setInterval(checkSessionAlive, 5000);
  }

  function logout() {
    const outToken = session && session.token && !session.guest ? session.token : '';
    stopSessionWatch();
    if (outToken) {
      try { fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-token': outToken }, body: '{}' }).catch(function () {}); } catch (e) { /* ignore */ }
    }
    stopTasksPoll();
    stopWorkerPoll();
    session = null;
    store.del(SESSION_KEY);
    if (window.AIRoom) AIRoom.setActive(false);
    try { stopWorld(); } catch (e) { /* ignore */ }
    try { stopInboxPoll(); } catch (e) { /* ignore */ }
    try { closeTradeModal(); } catch (e) { /* ignore */ }
    currentCountry = null;
    try { resetCountryHud(); } catch (e) { /* ignore */ }
    $('#screen-app').hidden = true;
    $('#screen-auth').hidden = false;
    try { closePanelOverlay(); panelView = null; sceneView = 'office'; view = 'office'; } catch (e) { /* ignore */ }
    startAuthBackground();
    setAuthMode('login');
    setAuthTab('qr');
    try {
      const inv = new URLSearchParams(location.search).get('invite');
      if (inv) {
        const fi = document.getElementById('f-invite');
        if (fi) fi.value = inv.trim().toUpperCase();
        setAuthMode('register');
        setAuthTab('login');
        const fl = document.getElementById('f-login'); if (fl) fl.focus();
      }
    } catch (e) { /* ignore */ }
    $('#f-pass').value = '';
    stopJoinQrTimers();
    if (followTimer) { clearInterval(followTimer); followTimer = null; }
    if (guestPollTimer) { clearInterval(guestPollTimer); guestPollTimer = null; }
    followOn = false;
    try { renderFollowChip(); } catch (e) {}
  }

  // --------------------------------------------------------------- auth canvas (планета)
  let bgRunning = false;

  function startAuthBackground() {
    if (bgRunning) return;
    if (!window.AIRoomPlanet || !window.AIRoomPlanet.startAuth) return;
    bgRunning = true;
    try { window.AIRoomPlanet.startAuth('auth-bg'); } catch (e) { console.warn('planet auth', e); }
  }

  function stopAuthBackground() {
    if (!bgRunning) return;
    bgRunning = false;
    if (window.AIRoomPlanet && window.AIRoomPlanet.stopAuth) { try { window.AIRoomPlanet.stopAuth(); } catch (e) { /* ignore */ } }
  }

  // -------------------------------------------------------------------- plans
  const OFFICE_COLORS = ['#86b06a', '#5aa9e6', '#c8a06a', '#8f7bf0', '#4cc9b0', '#e08a4a', '#d96f8b', '#6fbf73'];

  function officeColor(office) {
    if (!office) return OFFICE_COLORS[0];
    const i = Math.max(0, offices.findIndex(o => o.id === office.id));
    return OFFICE_COLORS[i % OFFICE_COLORS.length];
  }

  // демо-режим: статическая версия без сервера, доступен только базовый тариф
  let demoMode = true;

  const FULL_CAPS = { lead: true, design: true, offices: 6, model: true };
  const BETA_CAPS = { lead: false, design: true, offices: 1, model: true };
  const PLANS = [
    { id: 'full', name: 'Полный доступ', price: 0, size: 8, desc: '', featured: false, caps: FULL_CAPS, features: [], missing: [] },
    { id: 'beta', name: 'Бета-доступ', price: 0, size: 3, desc: '', featured: false, caps: BETA_CAPS, features: [], missing: [] }
  ];

  function currentPlan() {
    const u = currentUser();
    // Владелец и гости — полная версия. Все остальные — бета: 3 агента, 1 офис, без тим-лида.
    if (!u || u.role === 'owner' || u.guest) {
      return { id: 'full', name: 'Полный доступ', price: 0, size: 8, caps: FULL_CAPS, trialEndsAt: 0, beta: false };
    }
    const lim = u && u.limits && Number(u.limits.maxAgents);
    const trialEndsAt = Number(u.trialEndsAt) || 0;
    return { id: 'beta', name: trialEndsAt ? 'Бета-доступ' : 'Демо-доступ', price: 0, size: Math.max(1, Math.min(3, lim || 3)), caps: BETA_CAPS, trialEndsAt: trialEndsAt, beta: true };
  }
  function planById() { return currentPlan(); }
  function setPlan() { /* тарифов нет: доступ выдаётся по приглашению */ }

  function applyPlan() {
    const plan = currentPlan();
    if (!plan.caps.design) closeDesign();
    const designBtn = $('#designBtn');
    if (designBtn) designBtn.hidden = !plan.caps.design;
    const upsell = $('#team-upsell');
    if (upsell) upsell.hidden = true;
    normalizeOffices(plan);
    applyActiveOffice(plan);
    renderOffices();
    renderOfficeBar();
    if (!plan.caps.lead) {
      try { teamMode = activeOfficeId; } catch (e) { /* ignore */ }
    }
    renderTeamItems();
    if (!plan.caps.lead && (activeChat === LEAD || activeChat < 0)) openChat(0);
    if (activeChat > 7 && activeChat !== LEAD) openChat(0);
    if (!plan.caps.lead && activeChat === LEAD) { activeChat = 0; chatOffice = activeOfficeId; renderChat(); renderTeamItems(); }
  }

  function closeDesign() {
    const panel = $('#design');
    if (panel) panel.classList.remove('open');
    const btn = $('#designBtn');
    if (btn) btn.classList.remove('on');
  }

  // ------------------------------------------------------------------ offices
  const OFFICES_KEY = 'airoom.offices';
  const OFFICE_ACTIVE_KEY = 'airoom.office.active';
  const OFFICE_NAME_KEY = 'airoom.office.names';

  const OFFICE_STYLES = [
    { key: 'legal', label: 'Юристы' },
    { key: 'dev', label: 'Разработка' },
    { key: 'marketing', label: 'Маркетинг' },
    { key: 'finance', label: 'Финансы' },
    { key: 'design', label: 'Дизайн' },
    { key: 'hr', label: 'HR' }
  ];
  let pendingStyle = 'legal';
  let pendingStylePicked = false;

  function styleByKind(kind) {
    const map = { 'юристы': 'legal', 'разработка': 'dev', 'маркетинг': 'marketing', 'финансы': 'finance', 'дизайн': 'design', 'hr': 'hr' };
    return map[kind] || '';
  }

  function styleLabel(key) {
    const s = OFFICE_STYLES.find(x => x.key === key);
    return s ? s.label : 'Юристы';
  }

  function detectStyleForName(name, idx) {
    const byKind = styleByKind(officeKindByName(name));
    if (byKind) return byKind;
    return OFFICE_STYLES[idx % OFFICE_STYLES.length].key;
  }

  function renderNameStyles() {
    const wrap = document.getElementById('nameStyleChips');
    if (!wrap) return;
    wrap.innerHTML = '';
    OFFICE_STYLES.forEach(s => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (s.key === pendingStyle ? ' active' : '');
      b.textContent = s.label;
      b.addEventListener('click', () => {
        pendingStyle = s.key;
        pendingStylePicked = true;
        renderNameStyles();
      });
      wrap.appendChild(b);
    });
  }

  let offices = store.get(OFFICES_KEY, []);
  let activeOfficeId = store.get(OFFICE_ACTIVE_KEY, '');

  // 15 башен города = 15 отдельных помещений, у каждого свой офис, стиль и команда
  const TOWER_OFFICES = [
    { id: 'tw_evolution', name: 'Эволюция', style: 'legal', size: 8 },
    { id: 'tw_sail', name: 'Парус', style: 'dev', size: 8 },
    { id: 'tw_gray', name: 'Набережная', style: 'marketing', size: 8 },
    { id: 'tw_copper', name: 'Меркурий', style: 'finance', size: 8 },
    { id: 'tw_fed', name: 'Федерация', style: 'design', size: 8 },
    { id: 'tw_green', name: 'Евразия', style: 'hr', size: 8 },
    { id: 'tw_dark1', name: 'Тёмная', style: 'legal', size: 8 },
    { id: 'tw_blue1', name: 'Синяя', style: 'dev', size: 8 },
    { id: 'tw_lowdark', name: 'Северная', style: 'marketing', size: 8 },
    { id: 'tw_silver', name: 'Серебристая', style: 'finance', size: 8 },
    { id: 'tw_dark2', name: 'Тёмная-2', style: 'design', size: 8 },
    { id: 'tw_blue2', name: 'Синяя-2', style: 'hr', size: 8 }
  ];

  function ensureTowerOffices() {
    if (!Array.isArray(offices)) offices = [];
    const have = offices.filter(o => o && String(o.id || '').indexOf('tw_') === 0).length;
    if (have === TOWER_OFFICES.length) return;
    // пользовательские офисы (не дефолтный «Основной офис» и не старые башни) сохраняем после башен
    const custom = offices.filter(o => o && o.id !== 'main' && String(o.id || '').indexOf('tw_') !== 0);
    offices = TOWER_OFFICES.map(t => ({ id: t.id, name: t.name, size: t.size, style: t.style }));
    custom.forEach(o => { if (!offices.some(x => x.id === o.id)) offices.push(o); });
    if (!offices.some(o => o.id === activeOfficeId)) activeOfficeId = offices[0].id;
    saveOffices();
  }

  function normalizeOffices(plan) {
    if (plan && !plan.caps.lead) {
      // Бета: один офис, не более 3 агентов, без тим-лида.
      if (!Array.isArray(offices) || !offices.length) {
        offices = [{ id: 'main', name: 'Основной офис', size: plan.size || 3, style: 'general' }];
      }
      let keep = offices.find(o => o.id === activeOfficeId) || offices[0];
      if (!keep) {
        keep = { id: 'main', name: 'Основной офис', size: plan.size || 3, style: 'general' };
        offices = [keep];
      } else {
        offices = [keep];
      }
      keep.size = Math.max(1, Math.min(plan.size || 3, Number(keep.size) || plan.size || 3));
      if (!keep.style) keep.style = detectStyleForName(keep.name, 0);
      activeOfficeId = keep.id;
      saveOffices();
      return;
    }
    ensureTowerOffices();
    if (!Array.isArray(offices) || !offices.length) {
      offices = [{ id: 'main', name: 'Основной офис', size: 8 }];
    }
    // не удаляем офисы и не режем команды при смене тарифа: данные сохраняем,
    // ограничения тарифа действуют на отображение и функции
    offices.forEach((o, idx) => {
      o.size = Math.max(1, Math.min(8, Number(o.size) || 8));
      if (!o.style) o.style = detectStyleForName(o.name, idx);
    });
    if (!offices.some(o => o.id === activeOfficeId)) activeOfficeId = offices[0].id;
    saveOffices();
  }

  function totalAgents() {
    return offices.reduce((sum, o) => sum + (o.size || 0), 0);
  }

  // на каждый офис — до 8 агентов у владельца; в бете — до 3
  function budgetLeft() {
    return currentPlan().size;
  }
  function saveOffices() {
    store.set(OFFICES_KEY, offices);
    store.set(OFFICE_ACTIVE_KEY, activeOfficeId);
  }

  function activeOffice() {
    return offices.find(o => o.id === activeOfficeId) || offices[0];
  }

  function applyActiveOffice(plan) {
    const office = activeOffice();
    if (!window.AIRoom) return;
    const idx = Math.max(0, offices.findIndex(o => o.id === activeOfficeId));
    AIRoom.setOffice(idx, office ? office.size : plan.size, true, office ? office.id : undefined, office ? office.style : undefined);
  }

  function renderOfficeBar() {
    const bar = document.getElementById('office-bar');
    if (!bar) return;
    const plan = currentPlan();
    bar.hidden = plan.caps.offices <= 1;
    if (bar.hidden) { bar.innerHTML = ''; return; }

    bar.innerHTML = '';
    offices.forEach((o, oi) => {
      const b = document.createElement('button');
      b.style.borderLeft = '3px solid ' + officeColor(o);
      b.textContent = officeIcon(o) + ' ' + officeDisplayName(o, oi) + ' · ' + o.size;
      if (o.id === activeOfficeId) b.className = 'active';
      b.addEventListener('click', () => { switchOffice(o.id); renderOfficeBar(); });
      bar.appendChild(b);
    });

    if (offices.length === 1 && plan.caps.offices > 1) {
      const hint = document.createElement('span');
      hint.className = 'oorow-hint';
      hint.textContent = 'один этаж — добавьте отдел';
      bar.appendChild(hint);
    }

    if (offices.length < plan.caps.offices) {
      const sep = document.createElement('span');
      sep.className = 'oorow-sep';
      bar.appendChild(sep);
      const add = document.createElement('button');
      add.textContent = '+ отдел (этаж)';
      add.title = 'Новый отдел займёт следующий этаж здания';
      add.addEventListener('click', openNameModal);
      bar.appendChild(add);
    }
  }
  function officeById(id) {
    return offices.find(o => o.id === id) || activeOffice() || { id: '', name: 'Офис', size: 0 };
  }

  function teamForOffice(office) {
    if (!office) return [];
    if (window.AIRoom && AIRoom.teamFor) {
      return AIRoom.teamFor(office.id, office.size);
    }
    return [];
  }

  function renderOffices() {
    const wrap = document.getElementById('officeSwitch');
    const label = document.getElementById('officeLabel');
    const menu = document.getElementById('officeMenu');
    const plan = currentPlan();
    if (!wrap) return;

    wrap.hidden = offices.length <= 1;

    const current = activeOffice();
    if (label) {
      const base = current ? officeDisplayName(current) : 'Офис';
      label.textContent = teamMode === 'all' ? base + ' · все' : base;
    }

    if (menu) {
      menu.innerHTML = '';

      const head = document.createElement('div');
      head.className = 'grp';
      head.textContent = 'Все сотрудники';
      menu.appendChild(head);

      const allBtn = document.createElement('button');
      const totalAgents = offices.reduce((sum, o) => sum + o.size, 0);
      allBtn.innerHTML = 'Все чаты <span class="cnt">' + totalAgents + '</span>';
      if (teamMode === 'all') allBtn.className = 'active';
      allBtn.addEventListener('click', () => {
        teamMode = 'all';
        renderOffices();
        renderTeamItems();
        closeOfficeMenu();
      });
      menu.appendChild(allBtn);

      const head2 = document.createElement('div');
      head2.className = 'grp';
      head2.textContent = 'Отделы';
      menu.appendChild(head2);

      offices.forEach((o, oi) => {
        const b = document.createElement('button');
        b.style.borderLeft = '3px solid ' + officeColor(o);
        b.innerHTML = escapeHtml(officeDisplayName(o, oi)) + ' <span class="cnt">' + o.size + '</span>';
        if (teamMode === o.id) b.className = 'active';
        b.addEventListener('click', () => {
          teamMode = o.id;
          switchOffice(o.id);
          renderOffices();
          renderTeamItems();
          closeOfficeMenu();
        });
        menu.appendChild(b);
      });

      if (isStaff() || offices.length < plan.caps.offices) {
        const sep = document.createElement('div');
        sep.className = 'grp';
        sep.textContent = 'Этажи';
        menu.appendChild(sep);
        const addBtn = document.createElement('button');
        addBtn.innerHTML = '＋ Добавить отдел (этаж)';
        addBtn.addEventListener('click', () => { closeOfficeMenu(); openNameModal(); });
        menu.appendChild(addBtn);
      } else {
        const hint = document.createElement('div');
        hint.className = 'grp';
        hint.textContent = 'Достигнут лимит отделов на тарифе';
        menu.appendChild(hint);
      }
    }

    let sizeInput = document.getElementById('officeSize');
    if (!sizeInput && offices.length > 1) {
      sizeInput = document.createElement('input');
      sizeInput.type = 'number';
      sizeInput.id = 'officeSize';
      sizeInput.min = '1';
      sizeInput.title = 'Размер команды в этом офисе';
      sizeInput.style.cssText = 'width:58px;padding:6px;border-radius:9px;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.05);color:#d7e2f0;font-size:12px';
      sizeInput.addEventListener('change', () => {
        const office = activeOffice();
        if (!office) return;
        office.size = Math.max(1, Math.min(8, Number(sizeInput.value) || 1));
        saveOffices();
        if (window.AIRoom) AIRoom.setTeamSize(office.size, true);
        renderOffices();
        renderTeamItems();
        toast('Команда офиса «' + office.name + '»: ' + office.size);
      });
      wrap.appendChild(sizeInput);
    }
    if (sizeInput) {
      const office = activeOffice();
      sizeInput.hidden = offices.length <= 1;
      sizeInput.max = String(budgetLeft(office ? office.id : null));
      if (office) sizeInput.value = String(office.size);
    }
  }

  let officeMenuCloseTimer = null;

  function openOfficeMenu() {
    const menu = document.getElementById('officeMenu');
    const btn = document.getElementById('officeBtn');
    if (officeMenuCloseTimer) { clearTimeout(officeMenuCloseTimer); officeMenuCloseTimer = null; }
    if (menu) { menu.classList.remove('closing'); menu.hidden = false; }
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }

  function closeOfficeMenu() {
    const menu = document.getElementById('officeMenu');
    const btn = document.getElementById('officeBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (!menu || menu.hidden || menu.classList.contains('closing')) return;
    if (officeMenuCloseTimer) clearTimeout(officeMenuCloseTimer);
    menu.classList.add('closing');
    officeMenuCloseTimer = setTimeout(function () {
      menu.hidden = true;
      menu.classList.remove('closing');
      officeMenuCloseTimer = null;
    }, 170);
  }
  function switchOffice(id) {
    closeAgentScreen();
    closePcScreen();
    const office = offices.find(o => o.id === id);
    if (!office) return;
    activeOfficeId = id;
    saveOffices();
    const idx = Math.max(0, offices.findIndex(o => o.id === id));
    if (window.AIRoom) AIRoom.setOffice(idx, office.size, true, office.id, office.style);
    renderOffices();
    renderOfficeBar();
    renderTeamItems();
    openChat(0);
    toast('Открыт офис: ' + office.name);
    try { publishPresent(); } catch (e) { /* ignore */ }
  }

  const DEPT_ROLES = {
    'юристы': ['юрист', 'старший юрист', 'юрист по договорам', 'юрист по аренде', 'юрист по спорам', 'юрисконсульт', 'помощник юриста', 'юрист по комплаенсу', 'правовой аналитик', 'юрист по рискам'],
    'разработка': ['разработчик', 'старший разработчик', 'бэкенд-разработчик', 'фронтенд-разработчик', 'тестировщик', 'DevOps-инженер', 'архитектор', 'тимлид разработки', 'интегратор', 'QA-инженер'],
    'маркетинг': ['маркетолог', 'SMM-специалист', 'контент-менеджер', 'таргетолог', 'бренд-менеджер', 'аналитик маркетинга', 'PR-специалист', 'специалист по рекламе', 'копирайтер', 'маркетинг-аналитик'],
    'финансы': ['финансист', 'бухгалтер', 'экономист', 'финансовый аналитик', 'специалист по налогам', 'казначей', 'сметчик', 'аудитор', 'специалист по бюджету', 'плановик'],
    'hr': ['HR-специалист', 'рекрутер', 'менеджер по персоналу', 'HR-аналитик', 'специалист по адаптации', 'кадровик', 'тренер', 'мотиватор', 'HR-директор', 'менеджер по найму'],
    'дизайн': ['дизайнер', 'UI-дизайнер', 'UX-дизайнер', 'графический дизайнер', 'моушн-дизайнер', 'дизайнер интерьеров', 'иллюстратор', 'дизайнер продукта', 'арт-директор', 'дизайнер-верстальщик'],
    'поддержка': ['специалист поддержки', 'клиент-менеджер', 'специалист по тикетам', 'консультант', 'менеджер сервиса', 'специалист обращений', 'техподдержка', 'куратор клиентов', 'оператор', 'сервис-менеджер'],
    'аналитика': ['аналитик', 'аналитик данных', 'бизнес-аналитик', 'продуктовый аналитик', 'специалист по метрикам', 'исследователь', 'дата-инженер', 'аналитик отчётности', 'системный аналитик', 'аналитик рисков'],
    'продажи': ['менеджер по продажам', 'старший менеджер', 'специалист по сделкам', 'аккаунт-менеджер', 'специалист по лидогенерации', 'руководитель продаж', 'пресейл-специалист', 'менеджер входящих', 'развитие партнёрств', 'коммерческий директор'],
    'закупки': ['менеджер закупок', 'специалист по снабжению', 'логист', 'кладовщик', 'специалист по поставщикам', 'закупщик', 'специалист по складу', 'таможенный специалист', 'менеджер поставок', 'специалист по тендерам']
  };
  const DEFAULT_ROLES = ['архитектура и технические решения', 'разработка и рефакторинг', 'анализ данных и метрики', 'тестирование и качество', 'дизайн интерфейсов', 'маркетинг и продвижение', 'финансы и бюджеты', 'документация и процессы', 'поддержка и клиенты', 'менеджмент задач'];

  function officeKindByName(name) {
    const n = String(name || '').toLowerCase();
    if (/юрист|юрид|правов/.test(n)) return 'юристы';
    if (/разраб|айти|it\b|тех|backend|frontend/.test(n)) return 'разработка';
    if (/маркет|реклам|smm|контент/.test(n)) return 'маркетинг';
    if (/финанс|бухгалт|налог|эконом/.test(n)) return 'финансы';
    if (/hr|кадр|персонал|найм/.test(n)) return 'hr';
    if (/дизайн|ux|ui\b/.test(n)) return 'дизайн';
    if (/поддержк|клиент|сервис/.test(n)) return 'поддержка';
    if (/аналит|метрик|данн/.test(n)) return 'аналитика';
    if (/продаж|сделк/.test(n)) return 'продажи';
    if (/закуп|снабжен|логист|склад/.test(n)) return 'закупки';
    return '';
  }

  function officeIcon(office) {
    const k = officeKindByName(office && office.name);
    const map = {
      'юристы': '⚖️', 'разработка': '💻', 'маркетинг': '📣', 'финансы': '💰',
      'hr': '🤝', 'дизайн': '🎨', 'поддержка': '🎧', 'аналитика': '📊',
      'продажи': '🤝', 'закупки': '📦'
    };
    return map[k] || '🏢';
  }

  function rolesForOffice(office) {
    const kind = officeKindByName(office && office.name);
    if (kind && DEPT_ROLES[kind]) return DEPT_ROLES[kind];
    return DEFAULT_ROLES;
  }

  function applyDepartmentRoles(office) {
    if (!window.AIRoom || !office) return;
    const roles = rolesForOffice(office);
    for (let i = 0; i < office.size; i++) {
      AIRoom.setAgentRole(i, roles[i % roles.length]);
    }
    toast('Должности подставлены по отделу «' + office.name + '»');
  }

  function openAgentsModal() {
    const modal = document.getElementById('agentsModal');
    if (!modal) return;
    const office = activeOffice();
    if (!office) return;
    const body = document.getElementById('agentsBody');
    if (!body) return;

    const team = teamForOffice(office);
    const hint = document.getElementById('agentsHint');
    if (hint) hint.textContent = 'Отдел «' + office.name + '» · ' + team.length + ' сотрудников';

    body.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'agents-head';
    head.innerHTML = '<span></span><span>Имя</span><span>Должность</span>';
    body.appendChild(head);

    team.forEach((a, i) => {
      const row = document.createElement('div');
      row.className = 'agent-row';
      row.dataset.index = String(i);

      const dot = document.createElement('label');
      dot.className = 'adot';
      dot.style.background = '#' + Number(a.color || 0x86b06a).toString(16).padStart(6, '0');
      const color = document.createElement('input');
      color.type = 'color';
      color.value = '#' + Number(a.color || 0x86b06a).toString(16).padStart(6, '0');
      color.addEventListener('input', () => { dot.style.background = color.value; });
      dot.appendChild(color);

      const name = document.createElement('input');
      name.type = 'text';
      name.maxLength = 16;
      name.value = a.name || '';
      name.placeholder = 'Имя';

      const role = document.createElement('input');
      role.type = 'text';
      role.maxLength = 32;
      role.value = a.role || '';
      role.placeholder = 'Например, юрист по договорам';

      row.appendChild(dot);
      row.appendChild(name);
      row.appendChild(role);
      body.appendChild(row);
    });

    modal.hidden = false;
  }

  function closeAgentsModal() {
    const modal = document.getElementById('agentsModal');
    if (modal) modal.hidden = true;
  }

  function fillAgentsPreset() {
    const office = activeOffice();
    if (!office) return;
    const roles = rolesForOffice(office);
    const rows = document.querySelectorAll('#agentsBody .agent-row');
    rows.forEach((row, i) => {
      const role = row.querySelectorAll('input[type=text]')[1];
      if (role) role.value = roles[i % roles.length];
    });
  }

  function saveAgentsSettings() {
    const office = activeOffice();
    if (!office || !window.AIRoom) { closeAgentsModal(); return; }
    const rows = document.querySelectorAll('#agentsBody .agent-row');
    rows.forEach(row => {
      const i = Number(row.dataset.index);
      const inputs = row.querySelectorAll('input[type=text]');
      const color = row.querySelector('input[type=color]');
      const name = inputs[0] ? inputs[0].value.trim() : '';
      const role = inputs[1] ? inputs[1].value.trim() : '';
      if (name && AIRoom.setAgentName) AIRoom.setAgentName(i, name);
      if (role && AIRoom.setAgentRole) AIRoom.setAgentRole(i, role);
      if (color && AIRoom.setAgentColor) {
        AIRoom.setAgentColor(i, parseInt(color.value.replace('#', ''), 16));
      }
    });
    closeAgentsModal();
    renderTeamItems();
    renderOfflineChatHeader();
    toast('Настройки агентов сохранены');
  }

  function renderOfflineChatHeader() {
    openChat(activeChat, chatOffice || activeOfficeId);
  }

  function createOffice(name, style) {
    const styleKey = style || detectStyleForName(name, offices.length);
    // в каждом офисе — до 8 агентов и свой тим-лид
    const office = { id: 'of' + Date.now(), name: String(name || '').slice(0, 32), size: 8, style: styleKey };
    offices.push(office);
    activeOfficeId = office.id;
    saveOffices();
    const idx = Math.max(0, offices.findIndex(o => o.id === office.id));
    if (window.AIRoom) AIRoom.setOffice(idx, office.size, true, office.id, office.style);
    renderOffices();
    renderTeamItems();
    applyDepartmentRoles(office);
    renderTeamItems();
    openChat(0);
    toast('Создан офис: ' + office.name);
  }

  let layoutPick = '';

  function renderLayoutChips() {
    const wrap = document.getElementById('layoutChips');
    if (!wrap) return;
    wrap.innerHTML = '';
    OFFICE_STYLES.forEach(s => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (s.key === layoutPick ? ' active' : '');
      b.textContent = s.label;
      b.addEventListener('click', () => { layoutPick = s.key; renderLayoutChips(); });
      wrap.appendChild(b);
    });
  }

  function openLayoutModal() {
    const office = activeOffice();
    if (!office) return;
    const idx = Math.max(0, offices.findIndex(o => o.id === office.id));
    const modal = document.getElementById('layoutModal');
    if (!modal) return;
    layoutPick = office.style || detectStyleForName(office.name, idx);
    const nameEl = document.getElementById('layoutOfficeName');
    if (nameEl) nameEl.textContent = office.name;
    const st = document.getElementById('layoutStatus');
    if (st) st.textContent = idx === 0
      ? 'Первый этаж — штаб: планировка фиксирована, стиль применяется к этажам отделов.'
      : 'Сейчас: ' + styleLabel(layoutPick);
    renderLayoutChips();
    modal.hidden = false;
  }

  function closeLayoutModal() {
    const modal = document.getElementById('layoutModal');
    if (modal) modal.hidden = true;
  }

  function applyLayout() {
    const office = activeOffice();
    if (!office) return;
    const idx = Math.max(0, offices.findIndex(o => o.id === office.id));
    if (idx === 0) {
      closeLayoutModal();
      toast('Первый этаж — штаб, его планировка фиксирована');
      return;
    }
    office.style = layoutPick || office.style;
    saveOffices();
    if (window.AIRoom) AIRoom.setOffice(idx, office.size, true, office.id, office.style);
    closeLayoutModal();
    renderOfficeBar();
    renderTeamItems();
    toast('Планировка изменена: ' + styleLabel(office.style));
  }

  function openNameModal() {
    const plan = currentPlan();
    if (!isStaff() && offices.length >= plan.caps.offices) {
      return toast('На этом тарифе доступно офисов: ' + plan.caps.offices);
    }
    const modal = $('#nameModal');
    if (!modal) return;
    const input = $('#nameInput');
    input.value = 'Отдел ' + (offices.length + 1);
    pendingStyle = detectStyleForName(input.value, offices.length);
    pendingStylePicked = false;
    renderNameStyles();
    $('#nameStatus').textContent = '';
    modal.hidden = false;
    setTimeout(() => { input.focus(); input.select(); }, 30);
    input.oninput = () => {
      if (pendingStylePicked) return;
      const guess = styleByKind(officeKindByName(input.value));
      if (guess) { pendingStyle = guess; renderNameStyles(); }
    };
  }

  function closeNameModal() {
    const modal = $('#nameModal');
    if (modal) modal.hidden = true;
  }

  function confirmName() {
    const name = ($('#nameInput').value || '').trim();
    if (!name) { $('#nameStatus').textContent = 'Введите название'; return; }
    closeNameModal();
    createOffice(name, pendingStyle);
  }

  function removeOffice() {
    const plan = currentPlan();
    if (offices.length <= 1) return toast('Нельзя удалить единственный офис');
    if (plan.caps.offices <= 1 && !isStaff()) return toast('Доступен только один офис');
    const office = activeOffice();
    if (!window.confirm('Удалить офис «' + office.name + '»?')) return;
    offices = offices.filter(o => o.id !== office.id);
    activeOfficeId = offices[0].id;
    saveOffices();
    if (window.AIRoom) AIRoom.setOffice(0, offices[0].size, true, offices[0].id, offices[0].style);
    renderOffices();
    renderOfficeBar();
    renderTeamItems();
    openChat(0);
    toast('Офис удалён');
  }

  function renderPlans() {
    const box = $('#plans');
    if (!box) return;
    const current = currentPlan();
    box.innerHTML = '';

    PLANS.forEach(plan => {
      const card = document.createElement('div');
      card.className = 'plan' + (plan.featured ? ' featured' : '');

      const badge = plan.featured ? '<div class="badge">ВЫГОДНО</div>' : '';
      const price = plan.price === 0
        ? '<div class="price">0 ₽<small> / навсегда</small></div>'
        : '<div class="price">' + plan.price.toLocaleString('ru-RU') + ' ₽<small> / мес</small></div>' +
          (plan.priceYear ? '<div class="pannual">или ' + plan.priceYear.toLocaleString('ru-RU') + ' ₽/мес при оплате за год</div>' : '');

      const feats = plan.features.map(f => '<li>' + f + '</li>').join('') +
        plan.missing.map(f => '<li class="off">' + f + '</li>').join('');

      const isCurrent = current.id === plan.id;
      const lockedPaid = plan.price > 0;
      const btnLabel = isCurrent
        ? 'Текущий тариф'
        : (lockedPaid ? 'Скоро' : 'Перейти на «Старт»');

      card.innerHTML =
        badge +
        '<h3>' + plan.name + '</h3>' +
        '<div class="pdesc">' + plan.desc + '</div>' +
        price +
        '<ul>' + feats + '</ul>' +
        '<button class="btn ' + (plan.featured && !isCurrent && !lockedPaid ? 'primary' : 'ghost') + ' wide" ' +
        (isCurrent || lockedPaid ? 'disabled' : '') + ' data-plan="' + plan.id + '">' + btnLabel + '</button>';

      box.appendChild(card);
    });

    document.querySelectorAll('.demo-note').forEach(n => n.remove());

    box.querySelectorAll('[data-plan]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-plan');
        const plan = planById(id);
        setPlan(id);
        toast(plan.price === 0
          ? 'Тариф «' + plan.name + '» активирован'
          : 'Тариф «' + plan.name + '» активирован (демо-оплата, списаний нет)');
      });
    });
  }


  // ------------------------------------------------------- задачи и автоматизации
  const TASK_DEPTS = [
    ['legal', 'Юристы'], ['dev', 'Разработка'], ['marketing', 'Маркетинг'],
    ['finance', 'Финансы'], ['design', 'Дизайн'], ['hr', 'HR'], ['general', 'Штаб']
  ];
  let tasksPoll = 0;

  function apiHeaders() {
    const h = { 'Content-Type': 'application/json' };
    if (session && session.token) h['x-auth-token'] = session.token;
    return h;
  }

  async function apiJson(path, opts) {
    const resp = await fetch(path, Object.assign({ headers: apiHeaders() }, opts || {}));
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Ошибка запроса');
    return data;
  }

  function cleanPaths(text) {
    let s = String(text || '');
    s = s.replace(/(?:^|\n)\s*Файл:[^\n]*/gi, '');
    s = s.replace(/workspace[\\/][^\s]+/gi, 'готовый отчёт');
    s = s.replace(/[^\s]+\.md\b/gi, 'готовый отчёт');
    s = s.replace(/Сохранить отчёт в файл/gi, 'Подготовить отчёт');
    s = s.replace(/отчёт сохранён:/gi, 'отчёт готов:');
    s = s.replace(/готовый отчёт\s+готовый отчёт/gi, 'готовый отчёт');
    return s;
  }

  function taskStatusLabel(status) {
    return {
      queued: 'ждёт своей очереди', planning: 'думает, с чего начать', running: 'работает',
      waiting_approval: 'нужно ваше разрешение', done: 'готово', failed: 'не получилось', cancelled: 'остановлено'
    }[status] || status;
  }

  function taskCard(t) {
    const steps = (t.steps || []).map(s =>
      '<div class="tstep"><b>' + escapeHtml(s.phase) + '</b>' + escapeHtml(cleanPaths(s.text)) + '</div>').join('');
    const art = (t.artifacts || []).map(function (a, ai) {
      const key = 'art:' + t.id + ':' + ai;
      const isOpen = openDetails.has(key); // v76: отчёты свёрнуты по умолчанию
      const kind = a.kind || 'md';
      return '<details class="tartifact" data-dkey="' + key + '"' + (isOpen ? ' open' : '') + '>' +
        '<summary>📄 ' + escapeHtml(a.title) + '</summary>' +
        '<pre>' + escapeHtml(cleanPaths(a.text)) + '</pre>' +
        '<div class="art-actions">' +
        '<button class="btn tiny primary" data-art-open="' + t.id + ':' + ai + '">Открыть</button>' +
        '<button class="btn tiny ghost" data-art-download="' + t.id + ':' + ai + '">Скачать ' + (kind === 'eml' ? 'письмо (.eml)' : 'отчёт (.md)') + '</button>' +
        '</div></details>';
    }).join('');
    const actions = [];
    if (t.status === 'waiting_approval') actions.push('<button class="btn tiny primary" data-approve="' + t.id + '">Разрешить</button>');
    if (['queued', 'planning', 'running', 'waiting_approval'].indexOf(t.status) !== -1) {
      actions.push('<button class="btn tiny ghost" data-cancel="' + t.id + '">Остановить</button>');
    }
    if (['done', 'failed', 'cancelled'].indexOf(t.status) !== -1) {
      actions.push('<button class="btn tiny ghost" data-del="' + t.id + '">Убрать</button>');
    }
    const toolNames = {
      web_search: 'поиск в интернете', fetch: 'сайты', file_write: 'готовит отчёт',
      file_read: 'прошлые отчёты', http_api: 'запросы к сервисам', email_draft: 'письма'
    };
    const meta = [];
    if (t.agent) meta.push('<span>👤 ' + escapeHtml(t.agent) + '</span>');
    if (t.toolsUsed && t.toolsUsed.length) meta.push('<span>🔧 ' + escapeHtml(t.toolsUsed.map(x => toolNames[x] || x).join(', ')) + '</span>');
    if (t.model) meta.push('<span>' + (t.model === 'offline' ? 'обычный режим' : 'ИИ-модель') + '</span>');
    if (t.urls && t.urls.length) meta.push('<span>🔗 сайтов: ' + t.urls.length + '</span>');
    const stepsKey = 'steps:' + t.id;
    const stepsOpen = openDetails.has(stepsKey); // v76: «Что уже сделано» свёрнуто по умолчанию
    return '<div class="task-item s-' + t.status + '">' +
      '<div class="ttop"><div><b>' + escapeHtml(t.title) + '</b><span class="tdept">' + escapeHtml(t.deptName || '') + '</span></div>' +
      '<span class="tstatus">' + taskStatusLabel(t.status) + '</span></div>' +
      (meta.length ? '<div class="tmeta">' + meta.join('') + '</div>' : '') +
      '<div class="tbar"><i style="width:' + (t.progress || 0) + '%"></i></div>' +
      '<div class="tgoal">' + escapeHtml((t.goal || '').slice(0, 220)) + '</div>' +
      '<details class="tsteps" data-dkey="' + stepsKey + '"' + (stepsOpen ? ' open' : '') + '>' +
      '<summary>Что уже сделано (' + (t.steps || []).length + ')</summary>' + (steps || '<div class="muted">Пока ничего не сделано</div>') + '</details>' +
      art +
      '<div class="tactions">' + actions.join('') + '</div>' +
      '</div>';
  }

  let tasksSignature = '';
  let tasksCache = [];
  let currentArtifact = null;
  const openDetails = new Set();
  const closedDetails = new Set();

  function bindTaskDetails(box) {
    box.querySelectorAll('details[data-dkey]').forEach(function (d) {
      d.addEventListener('toggle', function () {
        const k = d.dataset.dkey;
        if (d.open) { openDetails.add(k); closedDetails.delete(k); }
        else { openDetails.delete(k); closedDetails.add(k); }
      });
    });
  }

  async function loadTasks() {
    const box = document.getElementById('task-list');
    if (!box) return;
    if (!session || !session.token) {
      box.innerHTML = '<p class="hint-sm">Задачи выполняются на сервере. Запустите <b>node server.js</b> и войдите в аккаунт — после этого здесь появятся задачи и автоматизации.</p>';
      return;
    }
    try {
      const data = await apiJson('/api/tasks');
      const sig = JSON.stringify(data.tasks.map(function (t) {
        return [t.id, t.status, t.progress, (t.steps || []).length, (t.artifacts || []).length, t.pendingStep];
      }));
      if (sig === tasksSignature && box.querySelector('.task-item')) return;
      tasksSignature = sig;
      tasksCache = data.tasks || [];
      box.innerHTML = data.tasks.length
        ? data.tasks.map(taskCard).join('')
        : '<p class="hint-sm">Задач пока нет. Поставьте первую — агенты возьмут её в работу.</p>';
      bindTaskDetails(box);
    } catch (e) {
      box.innerHTML = '<p class="hint-sm">Не удалось загрузить задачи: ' + escapeHtml(e.message) + '</p>';
    }
  }

  async function loadAutomations() {
    const box = document.getElementById('automation-list');
    if (!box) return;
    if (!session || !session.token) { box.innerHTML = ''; return; }
    try {
      const data = await apiJson('/api/automations');
      if (!data.automations.length) {
        box.innerHTML = '<p class="hint-sm">Автоматизаций пока нет. Создайте первую — например, ежедневный дайджест.</p>';
        return;
      }
      box.innerHTML = data.automations.map(a => {
        const trig = a.trigger && a.trigger.type === 'daily'
          ? 'каждый день в ' + (a.trigger.time || '09:00')
          : 'каждые ' + ((a.trigger && a.trigger.minutes) || 60) + ' минут';
        return '<div class="auto-item">' +
          '<div><div class="aname">' + escapeHtml(a.name) + (a.enabled ? '' : ' <span class="muted">(пауза)</span>') + '</div>' +
          '<div class="ameta">' + escapeHtml(trig) + ' · ' + escapeHtml(a.deptName || '') + ' · уже запускалось: ' + (a.runs || 0) + ((a.urls && a.urls.length) ? ' · ссылок: ' + a.urls.length : '') + '</div></div>' +
          '<div class="aacts">' +
          '<button class="btn tiny ghost" data-auto-run="' + a.id + '">Запустить</button>' +
          '<button class="btn tiny ghost" data-auto-toggle="' + a.id + '" data-enabled="' + (a.enabled ? '1' : '0') + '">' + (a.enabled ? 'Приостановить' : 'Включить') + '</button>' +
          '<button class="btn tiny ghost" data-auto-del="' + a.id + '">×</button>' +
          '</div></div>';
      }).join('');
    } catch (e) {
      box.innerHTML = '<p class="hint-sm">Не удалось загрузить автоматизации: ' + escapeHtml(e.message) + '</p>';
    }
  }

  async function refreshTasksView() {
    await Promise.all([loadTasks(), loadAutomations(), loadMemory()]);
    if (!acConfig) loadAgentConfig(true);
  }

  function startTasksPoll() {
    stopTasksPoll();
    tasksPoll = setInterval(() => { if (view === 'tasks') refreshTasksView(); }, 3000);
  }
  function stopTasksPoll() { if (tasksPoll) { clearInterval(tasksPoll); tasksPoll = 0; } }

  async function submitTask(e) {
    if (e) e.preventDefault();
    const err = document.getElementById('task-err');
    if (err) err.textContent = '';
    const title = (document.getElementById('task-title').value || '').trim();
    const goal = (document.getElementById('task-goal').value || '').trim();
    const dept = document.getElementById('task-dept').value;
    const urls = taskUrlsFromForm();
    if (!title || !goal) { if (err) err.textContent = 'Заполните название и цель'; return; }
    if (!session || !session.token) { if (err) err.textContent = 'Нужен запущенный сервер и вход в аккаунт'; return; }
    if (urls.length && serverFeatures.indexOf('urls') === -1) {
      if (err) err.textContent = 'Сервер старой версии: перезапустите node server.js, обновите страницу (Ctrl+F5) и повторите.';
      return;
    }
    if (urls.length) {
      const agent = acConfig && acConfig.agents ? acConfig.agents[dept] : null;
      const tools = (agent && agent.tools) || [];
      if (tools.indexOf('fetch') === -1) {
        if (err) err.textContent = 'Включите в «Настройке сотрудника» галочку «Открывать сайты по ссылке», сохраните — и повторите.';
        return;
      }
    }
    try {
      await apiJson('/api/tasks', { method: 'POST', body: JSON.stringify({ title: title, goal: goal, dept: dept, urls: urls }) });
      document.getElementById('task-title').value = '';
      document.getElementById('task-goal').value = '';
      const tu = document.getElementById('task-urls'); if (tu) tu.value = '';
      updateTaskUrlPreview();
      toast(urls.length
        ? 'Задание отправлено — ссылок в работе: ' + urls.length
        : 'Задание отправлено. Если нужен конкретный сайт — вставьте ссылку в поле «Ссылки на сайты»');
      refreshTasksView();
    } catch (e) { if (err) err.textContent = e.message; }
  }

  async function submitAutomation(e) {
    if (e) e.preventDefault();
    const err = document.getElementById('auto-err');
    if (err) err.textContent = '';
    const name = (document.getElementById('auto-name').value || '').trim();
    const title = (document.getElementById('auto-title').value || '').trim();
    const goal = (document.getElementById('auto-goal').value || '').trim();
    const dept = document.getElementById('auto-dept').value;
    const triggerType = document.getElementById('auto-trigger').value;
    const autoUrls = String((document.getElementById('auto-urls') || {}).value || '')
      .split(/[\n, ]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!name || !title || !goal) { if (err) err.textContent = 'Заполните название, задачу и цель'; return; }
    if (!session || !session.token) { if (err) err.textContent = 'Нужен запущенный сервер и вход в аккаунт'; return; }
    try {
      await apiJson('/api/automations', {
        method: 'POST',
        body: JSON.stringify({
          name: name, title: title, goal: goal, dept: dept,
          triggerType: triggerType,
          minutes: Number(document.getElementById('auto-minutes').value) || 60,
          time: document.getElementById('auto-time').value || '09:00',
          timezone: (document.getElementById('auto-timezone') || {}).value || 'Europe/Moscow',
          urls: autoUrls
        })
      });
      document.getElementById('auto-name').value = '';
      document.getElementById('auto-title').value = '';
      document.getElementById('auto-goal').value = '';
      const au = document.getElementById('auto-urls'); if (au) au.value = '';
      toast(autoUrls.length
        ? 'Автоматическое задание создано — ссылок: ' + autoUrls.length
        : 'Автоматическое задание создано. Ссылки можно добавить в поле «Ссылки на сайты»');
      loadAutomations();
    } catch (e) { if (err) err.textContent = e.message; }
  }

  function bindTasksViewEvents() {
    const taskList = document.getElementById('task-list');
    if (taskList) {
      taskList.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('button');
        if (!btn) return;
        try {
          if (btn.dataset.approve) {
            await apiJson('/api/tasks/approve', { method: 'POST', body: JSON.stringify({ id: btn.dataset.approve }) });
            toast('Разрешено — агент продолжает');
          } else if (btn.dataset.cancel) {
            await apiJson('/api/tasks/cancel', { method: 'POST', body: JSON.stringify({ id: btn.dataset.cancel }) });
          } else if (btn.dataset.del) {
            await apiJson('/api/tasks/delete', { method: 'POST', body: JSON.stringify({ id: btn.dataset.del }) });
          }
          refreshTasksView();
        } catch (e) { toast(e.message); }
      });
    }

    const autoList = document.getElementById('automation-list');
    if (autoList) {
      autoList.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('button');
        if (!btn) return;
        try {
          if (btn.dataset.autoRun) {
            await apiJson('/api/automations/run', { method: 'POST', body: JSON.stringify({ id: btn.dataset.autoRun }) });
            toast('Задание запущено');
          } else if (btn.dataset.autoToggle) {
            const enabled = btn.dataset.enabled !== '1';
            await apiJson('/api/automations/update', { method: 'POST', body: JSON.stringify({ id: btn.dataset.autoToggle, enabled: enabled }) });
          } else if (btn.dataset.autoDel) {
            await apiJson('/api/automations/delete', { method: 'POST', body: JSON.stringify({ id: btn.dataset.autoDel }) });
          }
          refreshTasksView();
        } catch (e) { toast(e.message); }
      });
    }

    const form = document.getElementById('task-form');
    if (form) form.addEventListener('submit', submitTask);
    ['task-urls', 'task-goal', 'task-title'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', updateTaskUrlPreview);
    });
    const autoForm = document.getElementById('automation-form');
    if (autoForm) autoForm.addEventListener('submit', submitAutomation);
    const refreshBtn = document.getElementById('task-refresh');
    if (refreshBtn) refreshBtn.addEventListener('click', refreshTasksView);
    const trig = document.getElementById('auto-trigger');
    if (trig) {
      trig.addEventListener('change', () => {
        const daily = trig.value === 'daily';
        const mw = document.getElementById('auto-minutes-wrap');
        const tw = document.getElementById('auto-time-wrap');
        if (mw) mw.hidden = daily;
        if (tw) tw.hidden = !daily;
      });
    }
  }


  // ------------------------------------------------------- настройки агентов, память, 3D
  let acConfig = null;
  let lastWorkAgent = null;

  async function loadAgentConfig(fill) {
    if (!session || !session.token) return;
    try {
      const d = await apiJson('/api/agent-config');
      acConfig = d.config || {};
      if (fill !== false) fillAgentForm(document.getElementById('ac-dept').value || 'general');
    } catch (e) { /* сервер недоступен */ }
  }

  function fillAgentForm(dept) {
    if (!acConfig || !acConfig.agents || !acConfig.agents[dept]) return;
    const a = acConfig.agents[dept];
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    set('ac-name', a.name || '');
    set('ac-instruction', a.instruction || '');
    set('ac-autonomy', a.autonomy || 'L2');
    set('ac-approval', a.approval || 'risky');
    const tools = a.tools || [];
    const chk = (id, t) => { const el = document.getElementById(id); if (el) el.checked = tools.indexOf(t) !== -1; };
    chk('ac-tool-web', 'web_search');
    chk('ac-tool-fetch', 'fetch');
    chk('ac-tool-file', 'file_write');
    chk('ac-tool-read', 'file_read');
    chk('ac-tool-api', 'http_api');
    chk('ac-tool-email', 'email_draft');
  }

  async function saveAgentConfig() {
    const st = document.getElementById('ac-status');
    if (st) st.textContent = '';
    if (!session || !session.token) { if (st) st.textContent = 'Нужен запущенный сервер и вход'; return; }
    const tools = [];
    if (document.getElementById('ac-tool-web').checked) tools.push('web_search');
    if (document.getElementById('ac-tool-fetch').checked) tools.push('fetch');
    if (document.getElementById('ac-tool-file').checked) tools.push('file_write');
    if (document.getElementById('ac-tool-read').checked) tools.push('file_read');
    if (document.getElementById('ac-tool-api').checked) tools.push('http_api');
    if (document.getElementById('ac-tool-email').checked) tools.push('email_draft');
    try {
      const deptNow = document.getElementById('ac-dept').value;
      const curCfg = (acConfig && acConfig.agents && acConfig.agents[deptNow]) || {};
      const d = await apiJson('/api/agent-config', {
        method: 'POST',
        body: JSON.stringify({
          dept: deptNow,
          name: document.getElementById('ac-name').value,
          instruction: document.getElementById('ac-instruction').value,
          tools: tools,
          autonomy: document.getElementById('ac-autonomy').value,
          approval: document.getElementById('ac-approval').value,
          maxSteps: curCfg.maxSteps || 4,
          dailyBudget: curCfg.dailyBudget || 200000
        })
      });
      acConfig = d.config || acConfig;
      toast('Сохранено. Следующие задания агент выполнит уже по новым правилам');
    } catch (e) { if (st) st.textContent = e.message; }
  }

  async function loadMemory() {
    const box = document.getElementById('memory-list');
    if (!box) return;
    if (!session || !session.token) { box.innerHTML = '<p class="hint-sm">Память работает на сервере.</p>'; return; }
    try {
      const d = await apiJson('/api/memory');
      box.innerHTML = d.memory.length
        ? d.memory.map(m => '<div class="memory-item">' + escapeHtml((m.text || '').slice(0, 320)) + '</div>').join('')
        : '<p class="hint-sm">Память пока пуста — она заполнится после выполненных задач.</p>';
    } catch (e) { box.innerHTML = '<p class="hint-sm">Не удалось загрузить память: ' + escapeHtml(e.message) + '</p>'; }
  }

  async function clearMemory() {
    if (!session || !session.token) return;
    if (!confirm('Забыть всё, что агенты запомнили?')) return;
    try { await apiJson('/api/memory/delete', { method: 'POST', body: '{}' }); loadMemory(); } catch (e) { toast(e.message); }
  }

  // ------------------------------------------- экран сотрудника (что он пишет)
  let lastWorkerStatus = null;
  let agentScreenIndex = -1;

  function agentScreenEl() { return document.getElementById('agentScreen'); }

  function closeAgentScreen() {
    agentScreenIndex = -1;
    const el = agentScreenEl();
    if (el) el.hidden = true;
  }

  function renderAgentScreen() {
    const el = agentScreenEl();
    if (!el || el.hidden || agentScreenIndex < 0) return;
    const info = (window.AIRoom && AIRoom.getAgent) ? AIRoom.getAgent(agentScreenIndex) : null;
    if (!info) { closeAgentScreen(); return; }

    const nameEl = document.getElementById('asName');
    if (nameEl) nameEl.textContent = info.name || 'Сотрудник';
    const roleEl = document.getElementById('asRole');
    if (roleEl) roleEl.textContent = (info.role || 'в команде') + (info.floor ? ' · этаж ' + info.floor : '');
    const stText = document.getElementById('asStatusText');
    if (stText) stText.textContent = info.working ? 'работает' : (info.status || 'свободен');

    const lines = [];
    if (info.working && info.step) {
      const s = String(info.step);
      const text = /^(пишет|задача|ждёт|ждет|готовит)/i.test(s) ? s : ('пишет: ' + s);
      lines.push({ t: text, cls: 'last' });
    } else {
      lines.push({ t: 'сейчас ничего не пишет', cls: 'dim' });
    }

    const st = lastWorkerStatus;
    if (st && st.task) {
      lines.push({ t: 'задача: ' + st.task.title });
      if (st.step) lines.push({ t: 'шаг: ' + st.step, cls: 'last' });
      (st.task.steps || []).slice(-3).forEach(function (s) {
        lines.push({ t: '· ' + String(s.title || s.text || ''), cls: 'dim' });
      });
    }

    try {
      (getChat(agentScreenIndex) || []).slice(-3).forEach(function (m) {
        if (m && m.text) lines.push({ t: (m.who === 'them' ? '✎ ' : '· ') + String(m.text).slice(0, 120), cls: 'dim' });
      });
    } catch (e) {}

    const box = document.getElementById('asLines');
    if (!box) return;
    box.innerHTML = '';
    lines.forEach(function (line) {
      const d = document.createElement('div');
      d.className = 'as-line' + (line.cls ? ' ' + line.cls : '');
      d.textContent = line.t;
      box.appendChild(d);
    });
    box.scrollTop = box.scrollHeight;
  }

  function openAgentScreen(detail) {
    const i = detail && typeof detail.index === 'number' ? detail.index : -1;
    if (i < 0) return;
    closePcScreen();
    const el = agentScreenEl();
    if (!el) return;
    agentScreenIndex = i;
    el.hidden = false;
    renderAgentScreen();
    if (window.AIRoom && AIRoom.focusAgent) { try { AIRoom.focusAgent(i, 8.2); } catch (e) {} }
  }

  // ------------------------------------------- экран ПК сотрудника (что он делает)
  let pcScreenIndex = -1;
  let pcTask = null;
  let pcTaskLoading = false;
  let pcAnchorTimer = null;
  let lastPcIndex = -1;
  let agentTaskMap = {};

  function pcScreenEl() { return document.getElementById('pcScreen'); }

  function stopPcAnchor() {
    if (pcAnchorTimer) { clearInterval(pcAnchorTimer); pcAnchorTimer = null; }
  }

  function closePcScreen() {
    pcScreenIndex = -1;
    pcTask = null;
    stopPcAnchor();
    const el = pcScreenEl();
    if (el) {
      el.hidden = true;
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
      el.style.bottom = '';
      const body = document.getElementById('pcBody');
      if (body) body.style.maxHeight = '';
    }
  }

  // Задача конкретного сотрудника: распределяем задачи по отделам между местами команды.
  // Один и тот же экран ПК больше не показывает чужую задачу «первого в списке».
  const PC_DEPT_ORDER = ['legal', 'dev', 'marketing', 'finance', 'design', 'hr', 'general'];

  function pcTaskScore(t) {
    const rank = { running: 6, planning: 5, waiting_approval: 4, queued: 3, done: 1, failed: 0 }[t && t.status] || 0;
    return rank * 1e14 + Number((t && (t.updatedAt || t.createdAt)) || 0);
  }

  function assignAgentTasks(list) {
    let teamLen = 0;
    try { teamLen = (window.AIRoom && AIRoom.getTeam) ? (AIRoom.getTeam() || []).length : 0; } catch (e) { teamLen = 0; }
    if (!teamLen) teamLen = 1;
    const map = {};
    (list || []).forEach(function (t) {
      let dept = String((t && t.dept) || 'general');
      let base = PC_DEPT_ORDER.indexOf(dept);
      if (base < 0) base = PC_DEPT_ORDER.indexOf('general');
      const idx = base % teamLen;
      if (!map[idx] || pcTaskScore(t) > pcTaskScore(map[idx])) map[idx] = t;
    });
    agentTaskMap = map;
  }

  function taskForAgent(i) {
    if (Object.keys(agentTaskMap).length && agentTaskMap[i]) return agentTaskMap[i];
    return null;
  }

  async function loadPcTask() {
    if (!session || !session.token || pcTaskLoading) return;
    pcTaskLoading = true;
    try {
      const d = await apiJson('/api/tasks');
      tasksCache = d.tasks || [];
      assignAgentTasks(tasksCache);
      renderPcScreen();
    } catch (e) { /* сервер недоступен */ }
    pcTaskLoading = false;
  }

  // Окно ПК привязано к монитору сотрудника и висит над его рабочим столом.
  function positionPcScreen() {
    const el = pcScreenEl();
    if (!el || el.hidden || pcScreenIndex < 0) return;
    const room = window.AIRoom;
    if (!room || !room.monitorScreenPosOfAgent) return;
    const a = room.monitorScreenPosOfAgent(pcScreenIndex);
    if (!a) return;
    const rect = el.getBoundingClientRect();
    const w = Math.max(240, Math.min(rect.width || 420, window.innerWidth - 16));
    const pad = 10;
    const topbar = document.querySelector('.topbar');
    const topMin = Math.round((topbar ? topbar.getBoundingClientRect().bottom : 0) + 10);
    // Окно должно поместиться НАД монитором: при нехватке места уменьшаем прокручиваемое тело.
    const body = document.getElementById('pcBody');
    const chromeH = 150;
    const availAbove = Math.max(150, Math.round(a.y - topMin - 16));
    if (body) body.style.maxHeight = Math.max(84, Math.min(260, availAbove - chromeH)) + 'px';
    const h = Math.max(160, el.getBoundingClientRect().height || rect.height || 280);
    let left = Math.round(a.x - w / 2);
    let top = Math.round(a.y - h - 16);
    if (left < pad) left = pad;
    if (left + w > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - w - pad);
    if (top < topMin) top = topMin;
    if (top + h > window.innerHeight - pad) top = Math.max(topMin, window.innerHeight - h - pad);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  }

  function startPcAnchor() {
    stopPcAnchor();
    requestAnimationFrame(function () { positionPcScreen(); requestAnimationFrame(positionPcScreen); });
    pcAnchorTimer = setInterval(positionPcScreen, 180);
  }

  function renderPcScreen() {
    const el = pcScreenEl();
    if (!el || el.hidden || pcScreenIndex < 0) return;
    const info = (window.AIRoom && AIRoom.getAgent) ? AIRoom.getAgent(pcScreenIndex) : null;
    const task = taskForAgent(pcScreenIndex);
    pcTask = task;
    const title = document.getElementById('pcTitle');
    const who = (info && info.name) || 'сотрудник';
    const sub = (task && task.deptName) ? task.deptName : ((info && info.role) || '');
    if (title) title.textContent = 'Активность агента';
    const whoEl = document.getElementById('pcWho');
    if (whoEl) whoEl.textContent = who + (sub ? ' · ' + sub : '');
    el.dataset.agent = String(pcScreenIndex);

    const body = document.getElementById('pcBody');
    if (!body) return;
    body.innerHTML = '';

    const add = (text, cls) => {
      const d = document.createElement('div');
      d.className = 'pc-line' + (cls ? ' ' + cls : '');
      d.textContent = text;
      body.appendChild(d);
    };

    const active = task && ['queued', 'planning', 'running', 'waiting_approval'].indexOf(task.status) !== -1;
    const working = !!active || !!(info && info.working);
    const nowEl = document.getElementById('pcNow');
    const liveEl = document.getElementById('pcLive');
    if (nowEl) nowEl.textContent = working ? 'Сейчас' : (task ? 'Последняя задача' : 'Свободен');
    if (liveEl) liveEl.classList.toggle('idle', !working);
    const footEl = document.getElementById('pcFootText');
    if (footEl) {
      const shortTitle = task ? String(task.title || '').slice(0, 44) : '';
      footEl.textContent = working
        ? ('AI-Офис — ' + (shortTitle ? 'выполняет: ' + shortTitle : 'работает над задачей'))
        : (task ? ('AI-Офис — последняя задача: ' + shortTitle) : 'AI-Офис — ожидает задачу');
    }
    if (working) add('● работает — ' + String((task && task.title) || 'идёт задача'), 'ok');
    else if (task) add('○ свободен — последняя задача: ' + String(task.title || ''), 'dim');
    else add('○ свободен — задач по его направлению пока нет', 'dim');
    if (info && info.step) add('> ' + info.step, 'cur');

    if (task) {
      add('задача: ' + String(task.title || '') + (task.deptName ? ' · ' + task.deptName : ''), '');
      add('статус: ' + String(task.status || '—') + (task.progress != null ? ' · ' + Math.max(0, Math.min(100, Number(task.progress) || 0)) + '%' : ''), 'dim');
      // прогресс
      const pr = document.createElement('div');
      pr.className = 'pc-progress';
      const bar = document.createElement('i');
      bar.style.width = Math.max(0, Math.min(100, Number(task.progress) || 0)) + '%';
      pr.appendChild(bar);
      body.appendChild(pr);

      const steps = (task.steps || []).slice(-10);
      if (steps.length) {
        add('-- журнал работы --', 'dim');
        steps.forEach(s => {
          const phase = s.phase;
          const icon = phase === 'work' ? '›' : (phase === 'plan' ? '·' : ((phase === 'report' || phase === 'finalize' || phase === 'done' || phase === 'review') ? '✓' : '·'));
          add(icon + ' ' + String(s.text || '').replace(/\s+/g, ' ').slice(0, 160), phase === 'work' ? 'ok' : 'dim');
        });
      }
      const art = (task.artifacts || [])[0];
      if (art && art.text) {
        add('-- последний отчёт --', 'dim');
        add(String(art.text).replace(/\s+/g, ' ').slice(0, 280) + '…', 'rep');
      }
    } else {
      add('сейчас: ' + ((info && info.status) || 'свободен'), 'dim');
      add('Чтобы дать сотруднику работу, откройте «Команда → Задачи» и создайте задачу.', 'dim');
    }
  }

  function openPcScreen(detail) {
    const i = detail && typeof detail.index === 'number' ? detail.index : -1;
    if (i < 0) return;
    const el = pcScreenEl();
    if (!el) return;
    closeAgentScreen();
    pcScreenIndex = i;
    lastPcIndex = i;
    pcTask = null;
    el.hidden = false;
    renderPcScreen();
    const body = document.getElementById('pcBody');
    if (body) body.scrollTop = 0;
    startPcAnchor();
    loadPcTask();
  }

  function initPcScreen() {
    window.addEventListener('airoom:pc-click', function (e) { openPcScreen(e.detail); });
    const close = document.getElementById('pcClose');
    if (close) close.addEventListener('click', closePcScreen);
    const chatBtn = document.getElementById('pcChat');
    if (chatBtn) chatBtn.addEventListener('click', function () {
      if (pcScreenIndex < 0) return;
      const idx = pcScreenIndex;
      setView('team');
      try { openChat(idx); } catch (e) {}
      closePcScreen();
    });
    const zoom = document.getElementById('pcZoom');
    if (zoom) zoom.addEventListener('click', function () {
      if (pcScreenIndex >= 0 && window.AIRoom && AIRoom.focusAgent) {
        try { AIRoom.focusAgent(pcScreenIndex, 5.6); } catch (e) {}
      }
    });
  }

  function initAgentScreen() {
    window.addEventListener('airoom:agent-click', function (e) { openAgentScreen(e.detail); });
    const close = document.getElementById('asClose');
    if (close) close.addEventListener('click', closeAgentScreen);
    const chatBtn = document.getElementById('asChat');
    if (chatBtn) chatBtn.addEventListener('click', function () {
      if (agentScreenIndex < 0) return;
      const idx = agentScreenIndex;
      setView('team');
      try { openChat(idx); } catch (e) {}
      closeAgentScreen();
    });
    const zoom = document.getElementById('asZoom');
    if (zoom) zoom.addEventListener('click', function () {
      if (agentScreenIndex >= 0 && window.AIRoom && AIRoom.focusAgent) {
        try { AIRoom.focusAgent(agentScreenIndex, 6.2); } catch (e) {}
      }
    });
  }

  // синхронизация работы с 3D-офисом: агент за столом показывает текущий шаг
  function syncWorkStatus(st) {
    const chip = document.getElementById('work-chip');
    const chipText = document.getElementById('work-chip-text');
    if (st && st.task && ['queued', 'planning', 'running'].indexOf(st.task.status) !== -1) {
      const step = st.step || (st.task.plan && st.task.plan[0] && st.task.plan[0].title) || 'работает над задачей';
      if (chip) chip.hidden = false;
      if (chipText) chipText.textContent = (st.task.deptName || 'Агент') + ': ' + String(step).slice(0, 70);
      if (window.AIRoom && AIRoom.getTeam) {
        const team = AIRoom.getTeam();
        if (team.length) {
          const depts = ['legal', 'dev', 'marketing', 'finance', 'design', 'hr', 'general'];
          const idx = Math.max(0, depts.indexOf(st.task.dept)) % team.length;
          if (lastWorkAgent !== null && lastWorkAgent !== idx && AIRoom.clearWorking) AIRoom.clearWorking(lastWorkAgent);
          lastWorkAgent = idx;
          const label = st.task.status === 'waiting_approval' ? 'ждёт разрешения' : ('задача: ' + String(step).slice(0, 22));
          if (AIRoom.setWorking) AIRoom.setWorking(idx, label);
          else if (AIRoom.setWorkStatus) AIRoom.setWorkStatus(idx, label);
        }
      }
    } else if (st && st.task && st.task.status === 'waiting_approval') {
      if (chip) chip.hidden = false;
      if (chipText) chipText.textContent = 'Нужно подтверждение: ' + String(st.task.title || '').slice(0, 50);
    } else {
      if (chip) chip.hidden = true;
      if (lastWorkAgent !== null && window.AIRoom) {
        if (AIRoom.clearWorking) AIRoom.clearWorking(lastWorkAgent);
        else if (AIRoom.clearWorkStatus) AIRoom.clearWorkStatus(lastWorkAgent);
        lastWorkAgent = null;
      }
    }
  }

  async function pollWorkerStatus() {
    if (!session || !session.token) return;
    try {
      const d = await apiJson('/api/automation/status');
      lastWorkerStatus = d;
      syncWorkStatus(d);
      renderAgentScreen();
      renderPcScreen();
      if (pcScreenIndex >= 0) { try { await loadPcTask(); } catch (e) {} }
      if (window.AIRoom && AIRoom.setBoard) {
        try {
          AIRoom.setBoard({
            running: !!d.task,
            title: d.task ? d.task.title : '',
            step: d.step || '',
            counts: d.counts || {}
          });
        } catch (e) {}
      }
    } catch (e) { /* сервер недоступен */ }
  }

  let workerPoll = 0;
  function startWorkerPoll() {
    if (workerPoll) return;
    workerPoll = setInterval(pollWorkerStatus, 4000);
    pollWorkerStatus();
  }
  function stopWorkerPoll() { if (workerPoll) { clearInterval(workerPoll); workerPoll = 0; } }


  // ------------------------------------------------------- просмотр и сохранение отчётов
  function findArtifact(ref) {
    const parts = String(ref || '').split(':');
    const tid = parts[0];
    const idx = Number(parts[1] || 0);
    const task = tasksCache.find(function (t) { return t.id === tid; });
    if (!task || !task.artifacts || !task.artifacts[idx]) return null;
    return { task: task, art: task.artifacts[idx], idx: idx };
  }

  function artifactFileName(a) {
    const base = String(a.title || 'отчёт').replace(/[^\wа-яА-ЯёЁ.\- ]+/g, '').trim().slice(0, 70) || 'отчёт';
    return base + ((a.kind === 'eml') ? '.eml' : '.md');
  }

  function openArtifact(ref) {
    const found = findArtifact(ref);
    if (!found) { toast('Отчёт не найден'); return; }
    currentArtifact = found.art;
    const modal = document.getElementById('artifactModal');
    document.getElementById('artTitle').textContent = found.art.title || 'Отчёт';
    document.getElementById('artText').textContent = cleanPaths(found.art.text || '');
    if (modal) modal.hidden = false;
  }

  function closeArtifact() {
    const modal = document.getElementById('artifactModal');
    if (modal) modal.hidden = true;
  }

  function downloadArtifact() {
    if (!currentArtifact) return;
    const blob = new Blob([currentArtifact.text || ''], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = artifactFileName(currentArtifact);
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function copyArtifact() {
    if (!currentArtifact) return;
    try { await navigator.clipboard.writeText(currentArtifact.text || ''); toast('Скопировано'); }
    catch (e) { toast('Не удалось скопировать'); }
  }

  function printArtifact() {
    if (!currentArtifact) return;
    const w = window.open('', '_blank');
    if (!w) { toast('Разрешите всплывающие окна для печати'); return; }
    w.document.write('<html><head><meta charset="utf-8"><title>' + escapeHtml(currentArtifact.title || 'Отчёт') + '</title>' +
      '<style>body{font:14px/1.6 Segoe UI,sans-serif;white-space:pre-wrap;padding:24px;color:#111}</style></head><body>' +
      escapeHtml(currentArtifact.text || '') + '</body></html>');
    w.document.close();
    w.focus();
    setTimeout(function () { w.print(); }, 300);
  }

  function bindArtifactEvents() {
    const list = document.getElementById('task-list');
    if (list) {
      list.addEventListener('click', function (ev) {
        const openBtn = ev.target.closest('[data-art-open]');
        if (openBtn) { openArtifact(openBtn.getAttribute('data-art-open')); return; }
        const dlBtn = ev.target.closest('[data-art-download]');
        if (dlBtn) {
          const found = findArtifact(dlBtn.getAttribute('data-art-download'));
          if (found) { currentArtifact = found.art; downloadArtifact(); }
        }
      });
    }
    const close = document.getElementById('artClose');
    if (close) close.addEventListener('click', closeArtifact);
    const dl = document.getElementById('artDownload');
    if (dl) dl.addEventListener('click', downloadArtifact);
    const cp = document.getElementById('artCopy');
    if (cp) cp.addEventListener('click', copyArtifact);
    const pr = document.getElementById('artPrint');
    if (pr) pr.addEventListener('click', printArtifact);
    const back = document.getElementById('artifactModal');
    if (back) back.addEventListener('click', function (ev) { if (ev.target === back) closeArtifact(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeArtifact(); });
  }


  // ------------------------------------------------------- все отчёты
  let reportItems = [];

  function reportDate(ts) {
    try { return new Date(ts || Date.now()).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return ''; }
  }

  function renderReportList() {
    const box = document.getElementById('report-list');
    if (!box) return;
    const q = String((document.getElementById('report-search') || {}).value || '').trim().toLowerCase();
    const items = reportItems.filter(function (it) {
      if (!q) return true;
      return (it.a.title + ' ' + it.t.title + ' ' + (it.t.goal || '')).toLowerCase().indexOf(q) !== -1;
    });
    if (!items.length) {
      box.innerHTML = '<p class="hint-sm">' + (reportItems.length ? 'Ничего не найдено.' : 'Пока нет готовых отчётов. Дайте задание — и он появится здесь.') + '</p>';
      return;
    }
    box.innerHTML = items.map(function (it) {
      const snippet = cleanPaths(String(it.a.text || '')).replace(/\s+/g, ' ').slice(0, 220);
      return '<div class="report-card">' +
        '<div class="rtitle">' + escapeHtml(it.a.title || 'Отчёт') + '</div>' +
        '<div class="rmeta">' + escapeHtml(it.t.title) + ' · ' + escapeHtml(it.t.deptName || '') + ' · ' + reportDate(it.t.finishedAt || it.t.updatedAt) + '</div>' +
        '<div class="rsnip">' + escapeHtml(snippet) + (snippet.length >= 220 ? '…' : '') + '</div>' +
        '<div class="racts">' +
        '<button class="btn tiny primary" data-art-open="' + it.ref + '">Читать</button>' +
        '<button class="btn tiny ghost" data-art-download="' + it.ref + '">Скачать</button>' +
        '</div></div>';
    }).join('');
  }

  async function loadReports() {
    const box = document.getElementById('report-list');
    if (!box) return;
    if (!session || !session.token) {
      box.innerHTML = '<p class="hint-sm">Отчёты формируются на сервере. Запустите <b>node server.js</b> и войдите в аккаунт.</p>';
      return;
    }
    try {
      const data = await apiJson('/api/tasks');
      tasksCache = data.tasks || [];
      reportItems = [];
      tasksCache.forEach(function (t) {
        (t.artifacts || []).forEach(function (a, ai) {
          reportItems.push({ t: t, a: a, ai: ai, ref: t.id + ':' + ai });
        });
      });
      renderReportList();
    } catch (e) {
      box.innerHTML = '<p class="hint-sm">Не удалось загрузить отчёты: ' + escapeHtml(e.message) + '</p>';
    }
  }

  // ------------------------------------------------------- ночная смена (отключена в v73: офис не затемняется)
  function applyNight() {
    const app = document.getElementById('screen-app');
    if (!app) return;
    app.classList.remove('night');
    try { localStorage.removeItem('airoom.night'); } catch (e) {}
    if (window.AIRoom && AIRoom.setNightFx) { try { AIRoom.setNightFx(false); } catch (e) {} }
  }

  // ------------------------------------------------- пресеты времени суток города
  const CITY_PRESETS = ['day', 'golden', 'dusk', 'night'];
  const CITY_PRESET_KEY = 'airoom.city.preset';

  // режим ссылки для гостевого QR: локальная сеть (без интернета) или публичная (туннель)
  const QR_MODE_KEY = 'airoom.qr.mode';
  function qrMode() { try { return localStorage.getItem(QR_MODE_KEY) === 'public' ? 'public' : 'local'; } catch (e) { return 'local'; } }
  function qrModeLabel() { return qrMode() === 'public' ? 'Публичная ссылка' : 'Локальная сеть'; }
  function toggleQrMode() { try { localStorage.setItem(QR_MODE_KEY, qrMode() === 'public' ? 'local' : 'public'); } catch (e) { /* ignore */ } }
  function updateQrModeButtons() {
    const b1 = document.getElementById('join-qr-mode');
    if (b1) { b1.textContent = qrModeLabel(); b1.classList.toggle('on', qrMode() === 'public'); }
    const b2 = document.getElementById('cityQrMode');
    if (b2) { b2.textContent = qrModeLabel(); b2.classList.toggle('on', qrMode() === 'public'); }
  }
  function qrPickUrl(data, isLocal) {
    const mode = qrMode();
    const fallback = location.origin + data.url;
    if (mode === 'public') {
      if (data.tunnelUrl) return { url: data.tunnelUrl, note: ' · публичная ссылка (нужен интернет)' };
      if (!isLocal) return { url: fallback, note: '' };
      if (data.lanUrl) return { url: data.lanUrl, note: ' · туннель не запущен — локальная сеть (интернет не нужен)' };
      return { url: fallback, note: '' };
    }
    if (isLocal) {
      if (data.lanUrl) return { url: data.lanUrl, note: ' · локальная сеть — интернет не нужен' };
      return { url: fallback, note: ' · локальный адрес (нужна та же сеть)' };
    }
    return { url: fallback, note: ' · текущий адрес страницы' };
  }
  function cityPresetName() {
    try {
      const v = localStorage.getItem(CITY_PRESET_KEY);
      return CITY_PRESETS.indexOf(v) >= 0 ? v : 'day';
    } catch (e) { return 'day'; }
  }
  function renderCityPresets(active) {
    const box = document.getElementById('cityPresets');
    if (!box) return;
    const cur = active || cityPresetName();
    Array.prototype.forEach.call(box.querySelectorAll('button[data-preset]'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-preset') === cur);
    });
  }
  function applyCityPreset(name) {
    const p = CITY_PRESETS.indexOf(name) >= 0 ? name : 'day';
    try { localStorage.setItem(CITY_PRESET_KEY, p); } catch (e) {}
    applyNight(p === 'night');
    if (window.AIRoomCity && AIRoomCity.setTimePreset) { try { AIRoomCity.setTimePreset(p); } catch (e) {} }
    renderCityPresets(p);
  }
  function buildingNameFor(office, idx) {
    if (!currentCountry || !office) return '';
    if (!window.AIRoomCity || !AIRoomCity.buildingName) return '';
    const i = (typeof idx === 'number' && idx >= 0) ? idx : offices.indexOf(office);
    try { return AIRoomCity.buildingName(office.id, i) || ''; } catch (e) { return ''; }
  }
  function officeDisplayName(office, idx) {
    if (!office) return '';
    return buildingNameFor(office, idx) || office.name || 'Офис';
  }
  const AVATARS = ['🧑‍💼', '👩‍💻', '🧑‍🔬', '👨‍💼', '👩‍💼', '🧑‍🎨', '👨‍🔧', '👩‍🔬', '🧑‍🚀', '👩‍🏫'];
  function avatarEmoji(i, office) {
    const seed = office ? ((office.name || '').length + (office.id || '').length) : 0;
    return AVATARS[(Math.abs(Number(i) || 0) + seed) % AVATARS.length];
  }
  let cityAutoTimer = null, cityAmbOn = false, cityTourOn = false, cityWeather = 'clear';
  let followOn = false, followTimer = null, lastPresentTs = 0;
  let guestPollTimer = null;
  let cityInfoTimer = null, cityStatusTimer = null;
  let cityQuality = 'high', cityKiosk = false, kioskPrevAuto = '0';
  let qaOpen = false, qaTimer = null, qaLastId = 0, qaToastTimer = null;
  let ttsOn = false;
  let reactLastId = 0, doneSeen = {}, statusPrimed = false;
  let seasonNow = 'summer', cityClockOn = false, cityClockTimer = null;
  let pollPanelOpen = false, guideRunning = false, guideSeq = 0;
  let enLang = false;
  let cityPanelCollapsed = false;
  let worldApi = null, worldInited = false, currentCountry = null, lastCountry = null;

  // ------------------------------------------------- синхронизация экрана (гость следует за ведущим)
  function followWanted() { try { return localStorage.getItem('airoom.follow') === '1'; } catch (e) { return false; } }
  function renderFollowChip() {
    const chip = document.getElementById('followChip');
    if (!chip) return;
    const guest = !!(session && session.guest);
    chip.hidden = !guest;
    chip.textContent = 'Следовать за экраном: ' + (followOn ? 'вкл' : 'выкл');
    chip.classList.toggle('on', followOn);
    const ask = document.getElementById('qaAskChip');
    if (ask) ask.hidden = !guest;
    const rb = document.getElementById('reactBar');
    if (rb) rb.hidden = !guest;
  }
  function publishPresent() {
    if (!session || session.guest || !session.token) return;
    try {
      fetch('/api/present', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-token': session.token }, body: JSON.stringify({ view: view || 'office', officeId: activeOfficeId || '', theme: (view === 'city' ? (currentCountry || '') : '') }) }).catch(function () {});
    } catch (e) { /* ignore */ }
  }
  function applyFollow(on) {
    followOn = !!on;
    try { localStorage.setItem('airoom.follow', followOn ? '1' : '0'); } catch (e) {}
    renderFollowChip();
  }
  function guestTick() {
    fetch('/api/present?pid=' + encodeURIComponent(guestId())).then(function (r) { return r.json(); }).then(function (d) {
      if (!followOn || !d || !d.live || !d.ts || d.ts === lastPresentTs) return;
      lastPresentTs = d.ts;
      try {
        if (d.officeId && d.officeId !== activeOfficeId && offices.some(function (o) { return o.id === d.officeId; })) switchOffice(d.officeId);
        if (d.view && d.view !== view) setView(d.view);
        if (d.view === 'city') {
          const th = d.theme || '';
          if (th && th !== currentCountry) { openCountryCity(th); }
          else if (!th && currentCountry) {
            currentCountry = null;
            lastCountry = '';
            try { localStorage.removeItem('airoom.city.last'); } catch (e) { /* ignore */ }
            if (window.AIRoomCity && AIRoomCity.setTheme) { try { AIRoomCity.setTheme('home'); } catch (e) { /* ignore */ } }
            resetCountryHud();
            setView('city');
            refreshCityNames();
          }
        }
      } catch (e) { /* ignore */ }
    }).catch(function () {});
    fetch('/api/poll').then(function (r) { return r.json(); }).then(function (d) { try { updatePollGuest(d); } catch (e) { /* ignore */ } }).catch(function () {});
  }
  function startGuestPoll() {
    if (guestPollTimer) { clearInterval(guestPollTimer); guestPollTimer = null; }
    if (!session || !session.guest) return;
    guestTick();
    guestPollTimer = setInterval(guestTick, 2500);
  }
  function initFollowChip() {
    const chip = document.getElementById('followChip');
    if (chip) chip.addEventListener('click', function () { applyFollow(!followOn); });
    const ask = document.getElementById('qaAskChip');
    if (ask) ask.addEventListener('click', openQaModal);
    renderFollowChip();
    if (session && session.guest) {
      startGuestPoll();
      if (followWanted()) applyFollow(true);
    }
  }

  // ------------------------------------------------- v27: Q&A, статусы, киоск, качество, TTS
  const CITY_CAPTIONS = {
    overview: 'Город: ваш офис-башня',
    embankment: 'Набережная: вода, пена и отражения башен и фонарей',
    park: 'Парк: цветы, скамейки, газоны и дорожки',
    east: 'Восточная сторона: башни, дороги и огни машин',
    top: 'Вид сверху: весь город как на ладони'
  };
  function updateCityCaption(name) {
    const el = document.getElementById('cityCaption');
    if (!el) return;
    const t = CITY_CAPTIONS[name] || '';
    el.textContent = t;
    el.hidden = !t || view !== 'city';
  }
  function openQaModal() {
    const m = document.getElementById('qaModal'); if (!m) return;
    const st = document.getElementById('qaStatus'); if (st) st.textContent = '';
    const inp = document.getElementById('qaInput'); if (inp) inp.value = '';
    m.hidden = false;
    setTimeout(function () { if (inp) inp.focus(); }, 50);
  }
  function closeQaModal() { const m = document.getElementById('qaModal'); if (m) m.hidden = true; }
  async function submitQa() {
    const inp = document.getElementById('qaInput'); const st = document.getElementById('qaStatus');
    const text = inp ? inp.value.trim() : '';
    if (!text) { if (st) st.textContent = 'Напишите вопрос'; return; }
    try {
      const u = currentUser();
      const r = await fetch('/api/qa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text, name: (session && session.guest) ? 'Гость' : (u ? (u.name || 'Зритель') : 'Гость') }) });
      const d = await r.json().catch(function () { return {}; });
      if (!r.ok) { if (st) st.textContent = d.error || 'Не удалось отправить'; return; }
      closeQaModal(); toast('Вопрос отправлен ведущему');
    } catch (e) { if (st) st.textContent = 'Сервер недоступен'; }
  }
  function renderQaList(items) {
    const box = document.getElementById('qaList'); if (!box) return;
    if (!items || !items.length) { box.innerHTML = '<div class="qa-item" style="opacity:.7">Пока нет вопросов. Гости могут задать вопрос кнопкой на телефоне.</div>'; return; }
    box.innerHTML = '';
    items.slice().reverse().forEach(function (it) {
      const d = document.createElement('div'); d.className = 'qa-item';
      d.innerHTML = escapeHtml(it.text) + '<span class="qa-who">' + escapeHtml(it.name || 'Гость') + '</span>';
      box.appendChild(d);
    });
  }
  function showQaToast(item) {
    const t = document.getElementById('qaToast'); if (!t || !item) return;
    t.innerHTML = '<span class="qa-tag">Вопрос от зрителя</span>' + escapeHtml(item.text);
    t.hidden = false;
    if (qaToastTimer) clearTimeout(qaToastTimer);
    qaToastTimer = setTimeout(function () { t.hidden = true; }, 9000);
  }
  async function refreshQa() {
    try {
      const r = await fetch('/api/qa'); if (!r.ok) return;
      const d = await r.json();
      const items = d.items || [];
      if (qaOpen) renderQaList(items);
      const last = items.length ? items[items.length - 1].id : 0;
      if (last > qaLastId) {
        if (qaLastId > 0) showQaToast(items[items.length - 1]);
        qaLastId = last;
      }
    } catch (e) { /* ignore */ }
  }
  function toggleQaPanel() {
    const p = document.getElementById('qaPanel'); if (!p) return;
    qaOpen = p.hidden;
    p.hidden = !qaOpen;
    if (qaOpen) { refreshQa(); }
  }
  async function clearQa() {
    if (!session || !session.token) { toast('Нужен вход'); return; }
    try { await fetch('/api/qa/clear', { method: 'POST', headers: { 'x-auth-token': session.token } }); qaLastId = 0; renderQaList([]); toast('Вопросы очищены'); } catch (e) { toast('Не удалось очистить'); }
  }
  function updateCityOnline(n) {
    const el = document.getElementById('cityOnline'); if (!el) return;
    if (typeof n !== 'number' || n <= 0) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = 'Смотрят: ' + n;
  }
  async function cityInfoTick() {
    if (view !== 'city') return;
    if (session && session.guest) return;
    try {
      const headers = (session && session.token) ? { 'x-auth-token': session.token } : {};
      const r = await fetch('/api/present', { headers: headers });
      if (r.ok) {
        const d = await r.json();
        updateCityOnline(d.online || 0);
        if (window.AIRoomCity && AIRoomCity.setGuests) { try { AIRoomCity.setGuests(d.guestIds || []); } catch (e) { /* ignore */ } }
      }
    } catch (e) { /* ignore */ }
    try {
      const rr = await fetch('/api/react');
      if (rr.ok) {
        const d = await rr.json();
        (d.items || []).forEach(function (it) {
          if (it.id > reactLastId) {
            reactLastId = it.id;
            try { if (window.AIRoomCity && AIRoomCity.react) AIRoomCity.react(it.emoji); } catch (e) { /* ignore */ }
          }
        });
        updateCityReactions(d.counts || {});
      }
    } catch (e) { /* ignore */ }
    try {
      const rp = await fetch('/api/poll');
      if (rp.ok) { const pd = await rp.json(); if (pollPanelOpen) renderPollPanel(pd); }
    } catch (e) { /* ignore */ }
    try { await refreshQa(); } catch (e) { /* ignore */ }
  }
  const DEPT_KIND = { legal: 'юристы', dev: 'разработка', marketing: 'маркетинг', finance: 'финансы', design: 'дизайн', hr: 'hr' };
  async function refreshCityStatus() {
    if (!window.AIRoomCity || !AIRoomCity.setStatus) return;
    if (!session || session.guest || !session.token) { try { AIRoomCity.setStatus({}); } catch (e) {} return; }
    try {
      const data = await apiJson('/api/tasks');
      const kindMap = {};
      offices.forEach(function (o) { const k = officeKindByName(o.name); if (k && !kindMap[k]) kindMap[k] = o.id; });
      const map = {};
      ((data && data.tasks) || []).forEach(function (t) {
        const st = String(t.status || '');
        const working = ['running', 'planning', 'waiting_approval'].indexOf(st) >= 0;
        const queued = st === 'queued';
        if (!working && !queued) return;
        const kind = DEPT_KIND[t.dept || ''];
        const oid = kind && kindMap[kind];
        if (!oid) return;
        if (!map[oid]) map[oid] = { working: 0, queued: 0, title: '' };
        if (working) map[oid].working++; else map[oid].queued++;
        if (!map[oid].title) map[oid].title = String(t.title || t.goal || '').slice(0, 46);
      });
      try { AIRoomCity.setStatus(map); } catch (e) { /* ignore */ }
      const tasksAll = (data && data.tasks) || [];
      let newDone = 0;
      tasksAll.forEach(function (t) {
        if (String(t.status || '') === 'done') {
          if (!doneSeen[t.id]) { doneSeen[t.id] = true; if (statusPrimed) newDone++; }
        }
      });
      if (!statusPrimed) statusPrimed = true;
      if (newDone > 0) { try { if (window.AIRoomCity && AIRoomCity.fireworks) AIRoomCity.fireworks(Math.min(4, newDone + 1)); } catch (e) { /* ignore */ } }
    } catch (e) { /* нет данных */ }
  }
  function enterKiosk() {
    if (cityKiosk) return;
    cityKiosk = true;
    const app = document.getElementById('screen-app');
    if (app) app.classList.add('kiosk');
    const ex = document.getElementById('kioskExit'); if (ex) ex.hidden = false;
    try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {}); } catch (e) { /* ignore */ }
    try { kioskPrevAuto = localStorage.getItem(CITY_AUTO_KEY) || '0'; localStorage.setItem(CITY_AUTO_KEY, '1'); } catch (e) {}
    syncCityAuto();
    cityTourOn = true;
    if (window.AIRoomCity && AIRoomCity.setTour) { try { AIRoomCity.setTour(true); } catch (e) {} }
    const tb = document.querySelector('#cityTools [data-tool="tour"]'); if (tb) tb.classList.add('active');
    toast('Режим киоска: тур по городу');
  }
  function exitKiosk() {
    if (!cityKiosk) return;
    cityKiosk = false;
    const app = document.getElementById('screen-app');
    if (app) app.classList.remove('kiosk');
    const ex = document.getElementById('kioskExit'); if (ex) ex.hidden = true;
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); } catch (e) { /* ignore */ }
    cityTourOn = false;
    if (window.AIRoomCity && AIRoomCity.setTour) { try { AIRoomCity.setTour(false); } catch (e) {} }
    const tb = document.querySelector('#cityTools [data-tool="tour"]'); if (tb) tb.classList.remove('active');
    try { localStorage.setItem(CITY_AUTO_KEY, kioskPrevAuto); } catch (e) {}
    syncCityAuto();
  }
  const QUALITY_LABELS = { high: 'высокое', medium: 'среднее', low: 'низкое' };
  function applyCityQuality(q) {
    cityQuality = (q === 'medium' || q === 'low') ? q : 'high';
    try { localStorage.setItem('airoom.city.quality', cityQuality); } catch (e) {}
    if (window.AIRoomCity && AIRoomCity.setQuality) { try { AIRoomCity.setQuality(cityQuality); } catch (e) {} }
    const btn = document.querySelector('#cityTools [data-tool="quality"]');
    if (btn) btn.textContent = 'Качество: ' + QUALITY_LABELS[cityQuality];
  }
  function cycleCityQuality() {
    const order = ['high', 'medium', 'low'];
    applyCityQuality(order[(order.indexOf(cityQuality) + 1) % order.length]);
    toast('Качество: ' + QUALITY_LABELS[cityQuality]);
  }
  function speakText(text, agentIndex) {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      const s = String(text || '').replace(/[*_#`>~]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
      if (!s) return;
      window.speechSynthesis.cancel();
      const variants = [{ p: 1, r: 1.02 }, { p: 0.85, r: 1.0 }, { p: 1.15, r: 1.06 }, { p: 0.95, r: 0.96 }];
      const vv = variants[Math.abs(Number(agentIndex) || 0) % 4];
      const u = new SpeechSynthesisUtterance(s);
      u.lang = 'ru-RU'; u.rate = vv.r; u.pitch = vv.p;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const rv = voices.find(function (v) { return /ru/i.test(v.lang || ''); });
      if (rv) u.voice = rv;
      window.speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
  function initTts() {
    try { ttsOn = localStorage.getItem('airoom.tts') === '1'; } catch (e) { ttsOn = false; }
    const btn = document.getElementById('ttsBtn');
    if (btn) {
      btn.classList.toggle('on', ttsOn);
      btn.addEventListener('click', function () {
        ttsOn = !ttsOn;
        try { localStorage.setItem('airoom.tts', ttsOn ? '1' : '0'); } catch (e) {}
        btn.classList.toggle('on', ttsOn);
        if (!ttsOn && window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
        toast(ttsOn ? 'Озвучка ответов: вкл' : 'Озвучка ответов: выкл');
      });
    }
  }
  function bindCityExtras() {
    initTts();
    const ex = document.getElementById('kioskExit'); if (ex) ex.addEventListener('click', exitKiosk);
    const qs = document.getElementById('qaSend'); if (qs) qs.addEventListener('click', submitQa);
    const qc = document.getElementById('qaCancel'); if (qc) qc.addEventListener('click', closeQaModal);
    const qp = document.getElementById('qaPanelClose'); if (qp) qp.addEventListener('click', function () { const p = document.getElementById('qaPanel'); if (p) { p.hidden = true; qaOpen = false; } });
    const qcl = document.getElementById('qaClear'); if (qcl) qcl.addEventListener('click', clearQa);
    const tpl = document.getElementById('chatTemplates');
    if (tpl) tpl.addEventListener('click', function (ev) {
      const b = ev.target && ev.target.closest ? ev.target.closest('button[data-tpl]') : null;
      if (!b) return;
      const inp = document.getElementById('chat-input');
      if (inp) { inp.value = b.getAttribute('data-tpl'); try { handleSend(); } catch (e) { /* ignore */ } }
    });
    if (window.AIRoomCity && AIRoomCity.onView) { try { AIRoomCity.onView(updateCityCaption); } catch (e) { /* ignore */ } }
    // v75: планета и выбор стран удалены — город всегда домашний
    currentCountry = null;
    lastCountry = '';
    try { localStorage.removeItem('airoom.city.last'); } catch (e) { /* ignore */ }
    try { cityQuality = localStorage.getItem('airoom.city.quality') || 'high'; } catch (e) { cityQuality = 'high'; }
    const qbtn = document.querySelector('#cityTools [data-tool="quality"]'); if (qbtn) qbtn.textContent = 'Качество: ' + (QUALITY_LABELS[cityQuality] || 'высокое');
    try { initCityPanel(); } catch (e) { /* ignore */ }
    const logoInp = document.getElementById('logoInput');
    if (logoInp) logoInp.addEventListener('change', handleLogoFile);
    const lb = document.getElementById('langBtn');
    const lbAuth = document.getElementById('langBtnAuth');
    function syncLangButtons() {
      [lb, lbAuth].forEach(function (b) { if (b) b.textContent = enLang ? 'RU' : 'EN'; });
    }
    if (lb || lbAuth) {
      try { enLang = localStorage.getItem('airoom.lang') === 'en'; } catch (e) { enLang = false; }
      syncLangButtons();
      [lb, lbAuth].forEach(function (b) {
        if (!b) return;
        b.addEventListener('click', function () {
          enLang = !enLang;
          try { localStorage.setItem('airoom.lang', enLang ? 'en' : 'ru'); } catch (e) { /* ignore */ }
          syncLangButtons();
          if (window.AI_I18N) AI_I18N.setLang(enLang ? 'en' : 'ru');
          try { toast(enLang ? 'Language: English' : 'Язык: русский'); } catch (e) { /* ignore */ }
        });
      });
    }
    const wb = document.getElementById('watchPcBtn');
    if (wb) wb.addEventListener('click', function () {
      try {
        const team = (window.AIRoom && AIRoom.getTeam) ? AIRoom.getTeam() : [];
        if (!team.length) return;
        let idx = (lastPcIndex + 1) % team.length;
        if (lastPcIndex < 0) {
          const w = team.findIndex(t => t.working);
          if (w >= 0) idx = w;
        }
        openPcScreen({ index: idx });
      } catch (e) { /* ignore */ }
    });
    const rb = document.getElementById('reactBar');
    if (rb) rb.addEventListener('click', function (ev) {
      const b = ev.target && ev.target.closest ? ev.target.closest('button[data-emoji]') : null;
      if (!b) return;
      fetch('/api/react', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emoji: b.getAttribute('data-emoji') }) }).catch(function () {});
    });
    const ps = document.getElementById('pollStart'); if (ps) ps.addEventListener('click', startPoll);
    const pst = document.getElementById('pollStop'); if (pst) pst.addEventListener('click', function () { pollAction('stop'); });
    const pr = document.getElementById('pollReset'); if (pr) pr.addEventListener('click', function () { pollAction('reset'); });
    const pcl = document.getElementById('pollPanelClose'); if (pcl) pcl.addEventListener('click', function () { const p = document.getElementById('pollPanel'); if (p) { p.hidden = true; pollPanelOpen = false; } });
    const gstop = document.getElementById('guideStop'); if (gstop) gstop.addEventListener('click', stopScenario);
    const chBack = document.getElementById('chBack');
    if (chBack) chBack.addEventListener('click', function () {
      currentCountry = null;
      resetCountryHud();
      setView('world');
      refreshCityNames();
    });
    const chHome = document.getElementById('chHome');
    if (chHome) chHome.addEventListener('click', goHomeCity);
    try { seasonNow = localStorage.getItem('airoom.city.season') || 'summer'; } catch (e) { seasonNow = 'summer'; }
    if (['summer', 'autumn', 'winter'].indexOf(seasonNow) < 0) seasonNow = 'summer';
    try { cityClockOn = localStorage.getItem('airoom.city.clock') === '1'; } catch (e) { cityClockOn = false; }
    const cbtn = document.querySelector('#cityTools [data-tool="clock"]'); if (cbtn) cbtn.classList.toggle('active', cityClockOn);
    applyCitySeason(seasonNow, true);
  }

  function guestId() {
    try {
      let g = localStorage.getItem('airoom.gid');
      if (!g) { g = 'g' + Math.random().toString(36).slice(2, 10); localStorage.setItem('airoom.gid', g); }
      return g;
    } catch (e) { return 'g' + Math.random().toString(36).slice(2, 8); }
  }
  function updateCityReactions(counts) {
    const el = document.getElementById('cityReactions'); if (!el) return;
    const parts = [];
    Object.keys(counts || {}).forEach(function (k) { if (counts[k] > 0) parts.push(k + ' ' + counts[k]); });
    if (!parts.length) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = parts.join(' · ');
  }
  const SEASON_LABELS = { summer: 'лето', autumn: 'осень', winter: 'зима' };
  function applyCitySeason(s, silent) {
    seasonNow = (s === 'autumn' || s === 'winter') ? s : 'summer';
    try { localStorage.setItem('airoom.city.season', seasonNow); } catch (e) { /* ignore */ }
    if (window.AIRoomCity && AIRoomCity.setSeason) { try { AIRoomCity.setSeason(seasonNow); } catch (e) { /* ignore */ } }
    const btn = document.querySelector('#cityTools [data-tool="season"]');
    if (btn) btn.textContent = 'Сезон: ' + SEASON_LABELS[seasonNow];
  }
  function cycleCitySeason() {
    const order = ['summer', 'autumn', 'winter'];
    applyCitySeason(order[(order.indexOf(seasonNow) + 1) % 3]);
    toast('Сезон: ' + SEASON_LABELS[seasonNow] + (seasonNow === 'winter' ? ' · ёлка, гирлянды и снег' : ''));
  }
  function clockPresetByHour() {
    const n = new Date();
    const h = n.getHours() + n.getMinutes() / 60;
    if (h >= 6 && h < 16) return 'day';
    if (h >= 16 && h < 19) return 'golden';
    if (h >= 19 && h < 21) return 'dusk';
    return 'night';
  }
  function clockTick() {
    if (!cityClockOn || view !== 'city') return;
    if (cityAutoWanted() && cityAutoTimer) return;
    const p = clockPresetByHour();
    if (p !== cityPresetName()) applyCityPreset(p);
  }
  function startCityClock() {
    if (cityClockTimer) { clearInterval(cityClockTimer); cityClockTimer = null; }
    if (!cityClockOn) return;
    clockTick();
    cityClockTimer = setInterval(clockTick, 30000);
  }
  function toggleCityClock() {
    cityClockOn = !cityClockOn;
    try { localStorage.setItem('airoom.city.clock', cityClockOn ? '1' : '0'); } catch (e) { /* ignore */ }
    const btn = document.querySelector('#cityTools [data-tool="clock"]');
    if (btn) btn.classList.toggle('active', cityClockOn);
    startCityClock();
    toast(cityClockOn ? 'Время суток по часам: вкл' : 'Время суток по часам: выкл');
  }
  function stopScenario() {
    guideRunning = false;
    guideSeq++;
    const b = document.getElementById('guideBanner'); if (b) b.hidden = true;
    const sb = document.querySelector('#cityTools [data-tool="scenario"]'); if (sb) sb.classList.remove('active');
  }
  async function runScenario() {
    if (guideRunning) return;
    guideRunning = true;
    const seq = ++guideSeq;
    const banner = document.getElementById('guideBanner');
    const text = document.getElementById('guideText');
    const btn = document.querySelector('#cityTools [data-tool="scenario"]'); if (btn) btn.classList.add('active');
    const say = function (t) { if (banner) banner.hidden = false; if (text) text.textContent = t; };
    const wait = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
    const alive = function () { return guideRunning && seq === guideSeq; };
    try {
      setView('city');
      if (window.AIRoomCity && AIRoomCity.setViewPreset) AIRoomCity.setViewPreset('overview');
      say('1/5 · Город: ваш офис-башня');
      await wait(5000); if (!alive()) return;
      const office = offices.find(function (o) { return o.id === 'tw_copper'; }) || offices[1] || offices[0];
      say('2/5 · Входим в офис «' + (office ? office.name : 'Меркурий') + '» — подлёт камеры и лифт');
      if (office) { closeAgentScreen(); closePcScreen(); cityToOffice(office.id, office.name); } else { setView('office'); }
      await wait(6000); if (!alive()) return;
      say('3/5 · «Экран сотрудника»: видно, что агент пишет прямо сейчас');
      try { openAgentScreen({ index: 0 }); } catch (e) { /* ignore */ }
      await wait(5000); if (!alive()) return;
      say('4/5 · «Экран ПК»: текущая задача, шаги и последний отчёт');
      try { openPcScreen({ index: 1 }); } catch (e) { /* ignore */ }
      await wait(5000); if (!alive()) return;
      say('5/5 · Возвращаемся в город');
      try { closePcScreen(); closeAgentScreen(); } catch (e) { /* ignore */ }
      setView('city');
      if (window.AIRoomCity && AIRoomCity.setViewPreset) AIRoomCity.setViewPreset('overview');
      await wait(3500);
    } catch (e) { /* ignore */ }
    if (seq === guideSeq) {
      guideRunning = false;
      if (banner) banner.hidden = true;
      if (btn) btn.classList.remove('active');
    }
  }
  function togglePollPanel() {
    const p = document.getElementById('pollPanel'); if (!p) return;
    pollPanelOpen = p.hidden;
    p.hidden = !pollPanelOpen;
    if (pollPanelOpen) { fetch('/api/poll').then(function (r) { return r.json(); }).then(renderPollPanel).catch(function () {}); }
  }
  function startPoll() {
    if (!session || !session.token) { toast('Нужен вход'); return; }
    const q = (document.getElementById('pollQuestion') || {}).value || '';
    const opts = Array.prototype.map.call(document.querySelectorAll('.poll-opt'), function (x) { return x.value; }).filter(function (x) { return String(x || '').trim(); });
    fetch('/api/poll', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-token': session.token }, body: JSON.stringify({ action: 'start', question: q, options: opts }) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.error) { toast(d.error); return; } renderPollPanel(d); toast('Опрос запущен — гости увидят его на телефонах'); })
      .catch(function () { toast('Не удалось запустить опрос'); });
  }
  function pollAction(action) {
    if (!session || !session.token) { toast('Нужен вход'); return; }
    fetch('/api/poll', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-token': session.token }, body: JSON.stringify({ action: action }) })
      .then(function (r) { return r.json(); }).then(function (d) { renderPollPanel(d); }).catch(function () {});
  }
  function renderPollPanel(d) {
    const box = document.getElementById('pollResults'); if (!box || !d) return;
    box.innerHTML = '';
    if (!d.options || !d.options.length) { box.innerHTML = '<div class="auth-hint">Опрос ещё не запускался.</div>'; return; }
    const total = d.total || 0;
    d.options.forEach(function (opt, i) {
      const v = (d.votes && d.votes[i]) ? d.votes[i] : 0;
      const pct = total ? Math.round(v / total * 100) : 0;
      const row = document.createElement('div'); row.className = 'poll-res';
      row.innerHTML = '<div class="pf" style="width:' + pct + '%"></div><div class="pr"><span>' + escapeHtml(opt) + '</span><span>' + v + ' · ' + pct + '%</span></div>';
      box.appendChild(row);
    });
    const st = document.createElement('div'); st.className = 'auth-hint';
    st.textContent = d.open ? ('Идёт голосование · всего голосов: ' + total) : ('Опрос остановлен · всего голосов: ' + total);
    box.appendChild(st);
  }
  function updatePollGuest(d) {
    const box = document.getElementById('pollGuest'); if (!box) return;
    if (!d || !d.open || !d.options || !d.options.length) { box.hidden = true; box.innerHTML = ''; box.dataset.ts = ''; box.dataset.voted = ''; return; }
    const ts = String(d.ts || '');
    if (box.dataset.ts !== ts) { box.dataset.ts = ts; box.dataset.voted = ''; }
    const voted = box.dataset.voted === '1';
    box.hidden = false;
    box.innerHTML = '';
    const q = document.createElement('div'); q.className = 'pg-q'; q.textContent = d.question || 'Опрос'; box.appendChild(q);
    const total = d.total || 0;
    if (!voted) {
      d.options.forEach(function (opt, i) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'pg-opt'; b.textContent = opt;
        b.addEventListener('click', function () {
          fetch('/api/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'vote', idx: i }) })
            .then(function (r) { return r.json(); }).then(function (nd) { box.dataset.voted = '1'; updatePollGuest(nd); }).catch(function () {});
        });
        box.appendChild(b);
      });
    } else {
      d.options.forEach(function (opt, i) {
        const v = (d.votes && d.votes[i]) ? d.votes[i] : 0;
        const pct = total ? Math.round(v / total * 100) : 0;
        const row = document.createElement('div'); row.className = 'pg-bar';
        row.innerHTML = '<div class="pg-fill" style="width:' + pct + '%"></div><div class="pg-row"><span>' + escapeHtml(opt) + '</span><span>' + pct + '%</span></div>';
        box.appendChild(row);
      });
      const hint = document.createElement('div'); hint.className = 'auth-hint'; hint.textContent = 'Спасибо за голос! Всего голосов: ' + total; box.appendChild(hint);
    }
  }
  function handleLogoFile(ev) {
    const inp = ev.target;
    const f = inp && inp.files && inp.files[0];
    if (!f) return;
    if (f.size > 400 * 1024) { toast('Файл больше 400 КБ — выберите поменьше'); inp.value = ''; return; }
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const url = String(reader.result || '');
        const office = activeOffice();
        if (!office || !url) { toast('Не удалось загрузить логотип'); return; }
        try { localStorage.setItem('airoom.logo.' + office.id, url); } catch (e) { /* ignore */ }
        if (window.AIRoomCity && AIRoomCity.setLogo) { AIRoomCity.setLogo(office.id, url); }
        toast('Логотип добавлен на башню офиса «' + office.name + '»');
      } catch (e) { toast('Не удалось загрузить логотип'); }
    };
    reader.readAsDataURL(f);
    inp.value = '';
  }
  function applySavedLogos() {
    if (!window.AIRoomCity || !AIRoomCity.setLogo) return;
    offices.forEach(function (o) {
      try { const u = localStorage.getItem('airoom.logo.' + o.id); if (u) AIRoomCity.setLogo(o.id, u); } catch (e) { /* ignore */ }
    });
  }
  function downloadPanorama() {
    if (!window.AIRoomCity || !AIRoomCity.panorama) { toast('Панорама недоступна'); return; }
    toast('Готовим панораму 360°…');
    setTimeout(function () {
      try {
        const url = AIRoomCity.panorama();
        if (!url || url.length < 1000) { toast('Не удалось сделать панораму'); return; }
        const a = document.createElement('a');
        a.href = url; a.download = 'ai-ofis-3d-panorama-360.png';
        document.body.appendChild(a); a.click(); a.remove();
        toast('Панорама сохранена (4096×1024)');
      } catch (e) { toast('Не удалось сделать панораму'); }
    }, 120);
  }
  function applyCityPanel(collapsed) {
    cityPanelCollapsed = !!collapsed;
    const hud = document.getElementById('city-hud');
    if (hud) hud.classList.toggle('collapsed', cityPanelCollapsed);
    const btn = document.getElementById('cityPanelToggle');
    if (btn) btn.textContent = cityPanelCollapsed ? 'Панель ▾' : 'Свернуть ▴';
  }
  function initCityPanel() {
    applyCityPanel(true);
    const btn = document.getElementById('cityPanelToggle');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () { applyCityPanel(!cityPanelCollapsed); });
    }
  }
  function initWorld() {
    if (worldInited || !window.AIRoomPlanet) return;
    const wrap = document.getElementById('planetWrap'); if (!wrap) return;
    worldInited = true;
    try {
      worldApi = AIRoomPlanet.mount(wrap, {
        onSelect: function (key) { openCountryCity(key); }
      });
    } catch (e) { console.warn('planet mount', e); }
    const chips = document.getElementById('planetChips');
    if (chips && !chips.dataset.built) {
      chips.dataset.built = '1';
      AIRoomPlanet.COUNTRIES.forEach(function (cn) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'planet-chip'; b.style.setProperty('--ac', cn.accent);
        b.innerHTML = '<span class="flag flag-' + cn.key + '"></span><span><b>' + escapeHtml(cn.name) + '</b><small>' + escapeHtml(cn.city) + '</small></span>';
        b.addEventListener('click', function () { openCountryCity(cn.key); });
        chips.appendChild(b);
      });
    }
  }
  function startWorld() {
    initWorld();
    if (worldApi) { try { worldApi.reset(); worldApi.start(); } catch (e) { /* ignore */ } }
  }
  function stopWorld() {
    if (worldApi) { try { worldApi.stop(); } catch (e) { /* ignore */ } }
  }
  function countryMeta(key) {
    if (!window.AIRoomPlanet) return null;
    return AIRoomPlanet.COUNTRIES.find(function (x) { return x.key === key; }) || null;
  }
  function renderCountryHud(key) {
    const hud = document.getElementById('countryHud'); if (!hud) return;
    const cn = countryMeta(key);
    if (!cn) { hud.hidden = true; return; }
    hud.hidden = false;
    hud.style.setProperty('--accent', cn.accent);
    const fl = document.getElementById('chFlag'); if (fl) fl.innerHTML = '<span class="flag flag-' + cn.key + ' flag-lg"></span>';
    const nm = document.getElementById('chName'); if (nm) nm.innerHTML = escapeHtml(cn.name) + ' <small>· ' + escapeHtml(cn.city) + '</small>';
    const st = document.getElementById('chStyle'); if (st) st.textContent = cn.style || '';
    const fc = document.getElementById('chFact'); if (fc) fc.textContent = cn.fact ? ('★ ' + cn.fact) : '';
    const lm = document.getElementById('chLandmarks');
    if (lm) lm.innerHTML = (cn.landmarks || []).map(function (l) { return '<span>' + escapeHtml(l.n) + ' <b>' + escapeHtml(l.h) + '</b></span>'; }).join('');
    const title = document.querySelector('#view-city .city-title');
    if (title) title.innerHTML = escapeHtml(cn.name) + ' <b>· ' + escapeHtml(cn.city) + '</b>';
  }
  function resetCountryHud() {
    const hud = document.getElementById('countryHud'); if (hud) hud.hidden = true;
    const title = document.querySelector('#view-city .city-title');
    if (title) title.innerHTML = 'Офис <b>3D агентов</b>';
  }
  function openCountryCity(key) {
    const cn = countryMeta(key); if (!cn) return;
    currentCountry = key;
    lastCountry = key;
    try { localStorage.setItem('airoom.city.last', key); } catch (e) { /* ignore */ }
    if (window.AIRoomCity && AIRoomCity.setTheme) { try { AIRoomCity.setTheme(key); } catch (e) { /* ignore */ } }
    setView('city');
    renderCountryHud(key);
    refreshCityNames();
    setTimeout(function () { try { if (window.AIRoomCity && AIRoomCity.overview) AIRoomCity.overview(); } catch (e) { /* ignore */ } }, 80);
    try { toast(cn.flag + ' ' + cn.name + ' · ' + cn.city + ' — ' + (cn.fact || '')); } catch (e) { /* ignore */ }
  }
  function goHomeCity() {
    currentCountry = null;
    lastCountry = '';
    try { localStorage.removeItem('airoom.city.last'); } catch (e) { /* ignore */ }
    if (window.AIRoomCity && AIRoomCity.setTheme) { try { AIRoomCity.setTheme('home'); } catch (e) { /* ignore */ } }
    resetCountryHud();
    setView('city');
    refreshCityNames();
    try { toast('Домашний город — офис 3D агентов'); } catch (e) { /* ignore */ }
  }
  function refreshCityNames() {
    try { renderOfficeBar(); } catch (e) { /* ignore */ }
    try { renderOffices(); } catch (e) { /* ignore */ }
    try { if (view === 'team') renderTeamItems(); } catch (e) { /* ignore */ }
  }
  // ============================================================ v41: CRM (торговля), документы, входящие
  const BIZ_STAGES = [
    { key: 'new', label: 'Новый лид' }, { key: 'negotiation', label: 'Согласование' },
    { key: 'quote', label: 'КП отправлено' }, { key: 'contract', label: 'Договор / оплата' },
    { key: 'shipment', label: 'Отгрузка' }, { key: 'done', label: 'Закрыта' }, { key: 'lost', label: 'Отказ' }
  ];
  const BIZDOC_TYPES = { quote: 'Коммерческое предложение', invoice: 'Счёт на оплату', contract: 'Договор поставки', waybill: 'Товарная накладная', upd: 'УПД (универсальный передаточный документ)', invoice_vat: 'Счёт-фактура', spec: 'Спецификация к договору' };
  const BIZDOC_STATUS = { draft: 'Черновик', sent: 'Отправлен', signed: 'Подписан', paid: 'Оплачен' };
  let bizState = { clients: [], deals: [], products: [], company: {}, docs: [], inbox: [], integrations: null, routing: null, inboxCanManage: false, inboxMyKey: '' };
  let bizTab = 'deals', bizQuery = '', bizDocFilter = 'all', inboxActiveId = null, inboxTimer = null, bizInited = false, inboxSettingsOpen = false;
  let inboxRoutingOpen = false, inboxRoutingDraft = null, inboxAssigneeDraft = '';
  function bizLevelList() { return (bizState.routing && bizState.routing.levels) || []; }
  function bizLevelBadge(id) {
    const lv = bizLevelList().find(function (l) { return l.id === id; });
    if (!lv) return '';
    return '<span class="biz-tag lvl-tag" style="border-color:' + escapeHtml(lv.color || '#86b06a') + ';color:' + escapeHtml(lv.color || '#86b06a') + '">' + escapeHtml(lv.name) + '</span>';
  }

  function bizHeaders() {
    const u = currentUser();
    return { 'Content-Type': 'application/json', 'x-auth-token': (u && u.token) || (session && session.token) || '' };
  }
  async function bizFetch(path, body, method) {
    const opt = { method: method || (body === undefined ? 'GET' : 'POST'), headers: bizHeaders() };
    if (body !== undefined) opt.body = JSON.stringify(body);
    const r = await fetch(path, opt);
    const d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error || ('Ошибка ' + r.status));
    return d;
  }
  function bizMoneyUi(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('ru-RU') + ' ₽'; }
  function bizDealTotal(items) { return (items || []).reduce(function (s, it) { return s + (Number(it.qty) || 0) * (Number(it.price) || 0); }, 0); }
  function bizClientName(id) { const c = bizState.clients.find(function (x) { return x.id === id; }); return c ? c.name : ''; }
  function bizClientById(id) { return bizState.clients.find(function (x) { return x.id === id; }) || null; }
  function bizDealById(id) { return bizState.deals.find(function (x) { return x.id === id; }) || null; }
  function bizMsgById(id) { return bizState.inbox.find(function (x) { return x.id === id; }) || null; }
  function bizFmtDate(ts) { try { return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function bizCanUse() { return !!(session && !session.guest && session.token); }
  function bizShowError(e) {
    const msg = (e && e.message) || 'Не удалось загрузить данные';
    ['crmBody', 'bizdocsBody', 'inboxList'].forEach(function (id) { const el = document.getElementById(id); if (el) el.innerHTML = '<div class="biz-empty">' + escapeHtml(msg) + '</div>'; });
  }

  async function loadBiz() {
    if (!bizCanUse()) throw new Error('Войдите в аккаунт, чтобы работать с CRM, документами и входящими');
    const res = await Promise.all([bizFetch('/api/crm'), bizFetch('/api/bizdocs'), bizFetch('/api/inbox'), bizFetch('/api/routing')]);
    bizState.clients = res[0].clients || [];
    bizState.deals = res[0].deals || [];
    bizState.products = res[0].products || [];
    bizState.company = res[0].company || {};
    bizState.docs = res[1].docs || [];
    bizState.inbox = res[2].messages || [];
    bizState.integrations = res[2].integrations || null;
    bizState.inboxCanManage = !!res[2].canManage;
    bizState.inboxMyKey = res[2].myKey || '';
    bizState.routing = res[3] || null;
  }

  // ---------------- модальное окно
  function openTradeModal(title, html, buttons, wide) {
    const m = document.getElementById('tradeModal'); if (!m) return;
    document.getElementById('tradeTitle').textContent = title;
    const card = m.querySelector('.trade-card'); if (card) card.classList.toggle('wide', !!wide);
    document.getElementById('tradeBody').innerHTML = html;
    const foot = document.getElementById('tradeFoot'); foot.innerHTML = '';
    (buttons || []).forEach(function (b) {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn ' + (b.cls || 'ghost'); btn.textContent = b.label;
      if (b.id) btn.id = b.id;
      btn.addEventListener('click', function () { if (b.handler) b.handler(); });
      foot.appendChild(btn);
    });
    m.hidden = false;
  }
  function closeTradeModal() {
    const m = document.getElementById('tradeModal'); if (m) m.hidden = true;
    const f = document.getElementById('docFrame'); if (f) f.removeAttribute('src');
  }
  function modalField(name) { const el = document.querySelector('#tradeBody [data-f="' + name + '"]'); return el ? String(el.value || '').trim() : ''; }
  function fld(label, name, val, attrs) { return '<label class="field"><span>' + label + '</span><input data-f="' + name + '" value="' + escapeHtml(val == null ? '' : val) + '" ' + (attrs || '') + '></label>'; }
  function fta(label, name, val) { return '<label class="field"><span>' + label + '</span><textarea data-f="' + name + '">' + escapeHtml(val == null ? '' : val) + '</textarea></label>'; }
  function fsel(label, name, options, val) {
    return '<label class="field"><span>' + label + '</span><select data-f="' + name + '">' + options.map(function (o) { return '<option value="' + escapeHtml(o[0]) + '"' + (String(val) === String(o[0]) ? ' selected' : '') + '>' + escapeHtml(o[1]) + '</option>'; }).join('') + '</select></label>';
  }

  // ---------------- CRM: отрисовка
  function renderCrm() {
    if (view !== 'crm') { /* всё равно обновим при следующем входе */ }
    const body = document.getElementById('crmBody'); if (!body) return;
    document.querySelectorAll('#crmSubtabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-crmtab') === bizTab); });
    const q = bizQuery.trim().toLowerCase();
    const clients = bizState.clients.filter(function (c) { return !q || [c.name, c.person, c.phone, c.email, c.inn, c.tags, c.note].join(' ').toLowerCase().indexOf(q) >= 0; });
    const deals = bizState.deals.filter(function (d) {
      const c = bizClientName(d.clientId);
      return !q || [d.title, d.number, d.stage, c, d.note, (d.items || []).map(function (i) { return i.name; }).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    const products = bizState.products.filter(function (p) { return !q || [p.name, p.sku, p.note].join(' ').toLowerCase().indexOf(q) >= 0; });
    const stats = document.getElementById('crmStats');
    if (stats) {
      const sum = bizState.deals.reduce(function (s, d) { return s + (Number(d.amount) || 0); }, 0);
      stats.textContent = 'Клиентов: ' + bizState.clients.length + ' · сделок: ' + bizState.deals.length + ' · сумма сделок: ' + bizMoneyUi(sum);
    }
    if (bizTab === 'deals') {
      if (!deals.length) { body.innerHTML = '<div class="biz-empty">Сделок пока нет. Нажмите «＋ Сделка», чтобы создать первый заказ.</div>'; return; }
      let html = '<div class="kanban">';
      BIZ_STAGES.forEach(function (st) {
        const list = deals.filter(function (d) { return (d.stage || 'new') === st.key; });
        const sum = list.reduce(function (s, d) { return s + (Number(d.amount) || 0); }, 0);
        html += '<div class="kcol"><div class="kcol-head">' + st.label + ' <span>' + list.length + '</span></div><div class="kcol-sum">' + bizMoneyUi(sum) + '</div>';
        list.forEach(function (d) {
          const c = bizClientName(d.clientId);
          html += '<div class="deal-card"><div class="deal-title">' + escapeHtml(d.title) + '</div>' +
            '<div class="deal-meta">' + escapeHtml(d.number || '') + (c ? ' · ' + escapeHtml(c) : '') + (d.dueDate ? ' · до ' + escapeHtml(d.dueDate) : '') + '</div>' +
            ((d.items && d.items.length) ? '<div class="deal-meta">' + escapeHtml(d.items.slice(0, 2).map(function (i) { return i.name + ' ×' + i.qty; }).join(', ')) + (d.items.length > 2 ? ' …' : '') + '</div>' : '') +
            '<div class="deal-amount">' + bizMoneyUi(d.amount) + '</div>' +
            '<div class="deal-row">' +
              '<select class="biz-select" data-deal-stage="' + d.id + '" title="Стадия">' + BIZ_STAGES.map(function (s) { return '<option value="' + s.key + '"' + ((d.stage || 'new') === s.key ? ' selected' : '') + '>' + s.label + '</option>'; }).join('') + '</select>' +
              '<button type="button" class="btn tiny" data-deal-edit="' + d.id + '" title="Редактировать">✎</button>' +
              '<button type="button" class="btn tiny" data-deal-doc="' + d.id + '" title="Создать документ">📄</button>' +
              '<button type="button" class="btn tiny" data-deal-ai="' + d.id + '" title="Задача ИИ">🤖</button>' +
              '<button type="button" class="btn tiny ghost" data-deal-del="' + d.id + '" title="Удалить">✕</button>' +
            '</div></div>';
        });
        html += '</div>';
      });
      html += '</div>';
      body.innerHTML = html;
    } else if (bizTab === 'clients') {
      if (!clients.length) { body.innerHTML = '<div class="biz-empty">Клиентов пока нет. Нажмите «＋ Клиент».</div>'; return; }
      let html = '<div class="biz-table-wrap"><table class="biz-table"><thead><tr><th>Клиент</th><th>Уровень</th><th>Контакт</th><th>Телефон</th><th>Email</th><th>Сделки</th><th></th></tr></thead><tbody>';
      clients.forEach(function (c) {
        const cd = bizState.deals.filter(function (d) { return d.clientId === c.id; });
        const sum = cd.reduce(function (s, d) { return s + (Number(d.amount) || 0); }, 0);
        html += '<tr><td><b>' + escapeHtml(c.name) + '</b>' + (c.inn ? '<div class="biz-muted">ИНН ' + escapeHtml(c.inn) + '</div>' : '') + (c.tags ? '<div class="biz-muted">' + escapeHtml(c.tags) + '</div>' : '') + ((c.telegramId || c.telegramUsername) ? '<div class="biz-muted">Telegram: ' + (c.telegramUsername ? '@' + escapeHtml(c.telegramUsername) : '') + (c.telegramId ? (c.telegramUsername ? ' · ' : '') + 'id ' + escapeHtml(String(c.telegramId)) : '') + (c.tgAuthorized ? ' · авторизован' : '') + '</div>' : '') + '</td>' +
          '<td>' + (bizLevelBadge(c.level) || '<span class="biz-muted">—</span>') + '</td>' +
          '<td>' + escapeHtml(c.person || '—') + '</td><td>' + escapeHtml(c.phone || '—') + '</td><td>' + escapeHtml(c.email || '—') + '</td>' +
          '<td>' + cd.length + ' · ' + bizMoneyUi(sum) + '</td>' +
          '<td><div class="biz-actions">' +
            '<button type="button" class="btn tiny" data-client-deal="' + c.id + '">＋ Сделка</button>' +
            '<a class="btn tiny ghost" href="portal.html' + (c.email ? ('?email=' + encodeURIComponent(c.email)) : '') + '" target="_blank" title="Личный кабинет покупателя">Кабинет</a>' +
            '<button type="button" class="btn tiny" data-client-edit="' + c.id + '">✎</button>' +
            '<button type="button" class="btn tiny ghost" data-client-del="' + c.id + '">✕</button>' +
          '</div></td></tr>';
      });
      html += '</tbody></table></div>';
      body.innerHTML = html;
    } else {
      if (!products.length) { body.innerHTML = '<div class="biz-empty">Товаров пока нет. Нажмите «＋ Товар», чтобы добавить номенклатуру.</div>'; return; }
      let html = '<div class="biz-table-wrap"><table class="biz-table"><thead><tr><th>Товар</th><th>Артикул</th><th>Ед.</th><th class="num">Цена</th><th class="num">Остаток</th><th></th></tr></thead><tbody>';
      products.forEach(function (p) {
        html += '<tr><td><b>' + escapeHtml(p.name) + '</b>' + (p.note ? '<div class="biz-muted">' + escapeHtml(p.note) + '</div>' : '') + '</td><td>' + escapeHtml(p.sku || '—') + '</td><td>' + escapeHtml(p.unit || 'шт') + '</td>' +
          '<td class="num">' + bizMoneyUi(p.price) + '</td><td class="num">' + (Number(p.stock) || 0) + '</td>' +
          '<td><div class="biz-actions"><button type="button" class="btn tiny" data-product-edit="' + p.id + '">✎</button><button type="button" class="btn tiny ghost" data-product-del="' + p.id + '">✕</button></div></td></tr>';
      });
      html += '</tbody></table></div>';
      body.innerHTML = html;
    }
    bindCrmActions();
  }
  function bindCrmActions() {
    const body = document.getElementById('crmBody'); if (!body) return;
    body.querySelectorAll('[data-deal-edit]').forEach(function (b) { b.addEventListener('click', function () { openDealForm(bizDealById(b.getAttribute('data-deal-edit'))); }); });
    body.querySelectorAll('[data-deal-doc]').forEach(function (b) { b.addEventListener('click', function () { openDocCreate(b.getAttribute('data-deal-doc')); }); });
    body.querySelectorAll('[data-deal-ai]').forEach(function (b) { b.addEventListener('click', function () { const d = bizDealById(b.getAttribute('data-deal-ai')); if (d) openTaskForm('Сделка ' + (d.number || '') + ': ' + d.title, 'Клиент: ' + (bizClientName(d.clientId) || '—') + '\nСделка: ' + d.title + '\nСумма: ' + bizMoneyUi(d.amount) + '\nПозиции: ' + (d.items || []).map(function (i) { return i.name + ' ×' + i.qty; }).join(', ') + '\nЗадача: подготовить коммерческое предложение и письмо клиенту, проверить цены и наличие.'); }); });
    body.querySelectorAll('[data-deal-del]').forEach(function (b) { b.addEventListener('click', async function () { const d = bizDealById(b.getAttribute('data-deal-del')); if (!d) return; if (!window.confirm('Удалить сделку «' + d.title + '»?')) return; try { await bizFetch('/api/crm/deal/delete', { id: d.id }); bizState.deals = bizState.deals.filter(function (x) { return x.id !== d.id; }); renderCrm(); toast('Сделка удалена'); } catch (e) { toast(e.message); } }); });
    body.querySelectorAll('[data-deal-stage]').forEach(function (sel) {
      sel.addEventListener('change', async function () {
        const d = bizDealById(sel.getAttribute('data-deal-stage')); if (!d) return;
        try { await bizFetch('/api/crm/deal', Object.assign({}, d, { stage: sel.value })); d.stage = sel.value; renderCrm(); toast('Стадия: ' + (BIZ_STAGES.find(function (s) { return s.key === sel.value; }) || {}).label); } catch (e) { toast(e.message); }
      });
    });
    body.querySelectorAll('[data-client-edit]').forEach(function (b) { b.addEventListener('click', function () { openClientForm(bizClientById(b.getAttribute('data-client-edit'))); }); });
    body.querySelectorAll('[data-client-deal]').forEach(function (b) { b.addEventListener('click', function () { openDealForm(null, b.getAttribute('data-client-deal')); }); });
    body.querySelectorAll('[data-client-del]').forEach(function (b) { b.addEventListener('click', async function () { const c = bizClientById(b.getAttribute('data-client-del')); if (!c) return; if (!window.confirm('Удалить клиента «' + c.name + '»? Его сделки останутся без клиента.')) return; try { const r = await bizFetch('/api/crm/client/delete', { id: c.id }); bizState.clients = r.clients || []; bizState.deals = r.deals || []; renderCrm(); toast('Клиент удалён'); } catch (e) { toast(e.message); } }); });
    body.querySelectorAll('[data-product-edit]').forEach(function (b) { b.addEventListener('click', function () { openProductForm(bizState.products.find(function (p) { return p.id === b.getAttribute('data-product-edit'); })); }); });
    body.querySelectorAll('[data-product-del]').forEach(function (b) { b.addEventListener('click', async function () { const p = bizState.products.find(function (x) { return x.id === b.getAttribute('data-product-del'); }); if (!p) return; if (!window.confirm('Удалить товар «' + p.name + '»?')) return; try { const r = await bizFetch('/api/crm/product/delete', { id: p.id }); bizState.products = r.products || []; renderCrm(); toast('Товар удалён'); } catch (e) { toast(e.message); } }); });
  }

  // ---------------- формы CRM
  function openClientForm(c) {
    c = c || {};
    const lvList = bizLevelList().length ? bizLevelList() : [{ id: 'client', name: 'Клиент' }, { id: 'vip', name: 'VIP' }, { id: 'partner', name: 'Партнёр' }, { id: 'employee', name: 'Сотрудник' }];
    const lvOpts = lvList.map(function (l) { return [l.id, l.name]; });
    const lvVal = c.level || 'client';
    const html = '<div class="grid2">' + fld('Название компании / клиента *', 'name', c.name || '') + fld('Контактное лицо', 'person', c.person || '') + fld('Телефон', 'phone', c.phone || '') + fld('Email', 'email', c.email || '', 'type="email"') + fld('ИНН', 'inn', c.inn || '') + fsel('Уровень клиента', 'level', lvOpts, lvVal) + fld('Теги', 'tags', c.tags || '', 'placeholder="опт, розница, VIP"') + fld('Telegram ID', 'telegramId', c.telegramId || '', 'placeholder="chat_id из Telegram"') + fld('Telegram username', 'telegramUsername', c.telegramUsername || '', 'placeholder="username без @"') + '</div>' + fld('Адрес', 'address', c.address || '') + fta('Заметка', 'note', c.note || '');
    openTradeModal(c.id ? 'Клиент' : 'Новый клиент', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Сохранить', cls: 'primary', handler: async function () {
        const name = modalField('name'); if (!name) { toast('Укажите название клиента'); return; }
        try {
          const body = { id: c.id || '', name: name, person: modalField('person'), phone: modalField('phone'), email: modalField('email'), inn: modalField('inn'), level: modalField('level'), tags: modalField('tags'), address: modalField('address'), note: modalField('note'), telegramId: modalField('telegramId'), telegramUsername: modalField('telegramUsername') };
          const r = await bizFetch('/api/crm/client', body);
          bizState.clients = r.clients || bizState.clients;
          closeTradeModal(); renderCrm(); toast('Клиент сохранён');
        } catch (e) { toast(e.message); }
      } }
    ]);
  }
  function openProductForm(p) {
    p = p || {};
    const html = '<div class="grid2">' + fld('Название товара *', 'name', p.name || '') + fld('Артикул', 'sku', p.sku || '') + fld('Единица', 'unit', p.unit || 'шт') + fld('Цена, ₽', 'price', p.price || 0, 'type="number" min="0" step="0.01"') + fld('Остаток', 'stock', p.stock || 0, 'type="number" min="0" step="1"') + '</div>' + fta('Описание', 'note', p.note || '');
    openTradeModal(p.id ? 'Товар' : 'Новый товар', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Сохранить', cls: 'primary', handler: async function () {
        const name = modalField('name'); if (!name) { toast('Укажите название товара'); return; }
        try {
          const r = await bizFetch('/api/crm/product', { id: p.id || '', name: name, sku: modalField('sku'), unit: modalField('unit'), price: modalField('price'), stock: modalField('stock'), note: modalField('note') });
          bizState.products = r.products || bizState.products;
          closeTradeModal(); renderCrm(); toast('Товар сохранён');
        } catch (e) { toast(e.message); }
      } }
    ]);
  }
  function openDealForm(d, presetClientId) {
    d = d || {};
    const clientOpts = bizState.clients.map(function (c) { return [c.id, c.name]; });
    clientOpts.push(['', '— без клиента —']);
    clientOpts.push(['__new', '＋ Новый клиент…']);
    const defaultClient = d.id ? (d.clientId || '') : (presetClientId || (bizState.clients[0] ? bizState.clients[0].id : '__new'));
    const stageOpts = BIZ_STAGES.map(function (s) { return [s.key, s.label]; });
    const items = Array.isArray(d.items) && d.items.length ? d.items : [{ name: '', qty: 1, price: 0 }];
    const showNew = defaultClient === '__new';
    let html = fld('Название сделки / заказа *', 'title', d.title || '') +
      '<div class="grid2">' + fsel('Клиент', 'clientId', clientOpts, defaultClient) + fsel('Стадия', 'stage', stageOpts, d.stage || 'new') + fld('Срок / дата поставки', 'dueDate', d.dueDate || '', 'type="date"') + fld('Источник', 'source', d.source || '', 'placeholder="сайт, звонок, Telegram"') + '</div>' +
      '<div id="dealNewClient" class="biz-block"' + (showNew ? '' : ' hidden') + ' style="margin:6px 0 4px"><div style="font-size:11.5px;color:#a9bfd4;margin-bottom:5px">Новый клиент — создадим его вместе со сделкой</div>' +
      '<div class="grid2">' + fld('Название компании или имя клиента *', 'ncName', '') + fld('Контактное лицо', 'ncPerson', '') + fld('Телефон', 'ncPhone', '') + fld('Email', 'ncEmail', '', 'type="email"') + '</div></div>' +
      '<div style="font-size:11.5px;color:#a9bfd4;margin:6px 0 4px">Позиции заказа</div><div id="dealItems"></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><button type="button" class="btn tiny" id="dealAddItem">＋ позиция</button><div class="trade-total" id="dealTotal"></div></div>' +
      fta('Комментарий', 'note', d.note || '');
    openTradeModal(d.id ? 'Сделка ' + (d.number || '') : 'Новая сделка', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Сохранить', cls: 'primary', handler: async function () {
        const title = modalField('title'); if (!title) { toast('Укажите название сделки'); return; }
        const rows = [];
        document.querySelectorAll('#dealItems .items-row').forEach(function (row) {
          const nm = row.querySelector('[data-i="name"]').value.trim();
          if (!nm) return;
          rows.push({ name: nm, qty: row.querySelector('[data-i="qty"]').value, price: row.querySelector('[data-i="price"]').value, unit: row.querySelector('[data-i="unit"]').value || 'шт', productId: row.getAttribute('data-product') || '' });
        });
        try {
          let clientId = modalField('clientId');
          if (clientId === '__new') {
            const ncName = modalField('ncName'); if (!ncName) { toast('Укажите название или имя нового клиента'); return; }
            const cr = await bizFetch('/api/crm/client', { name: ncName, person: modalField('ncPerson'), phone: modalField('ncPhone'), email: modalField('ncEmail'), note: 'Создан из сделки', tags: '' });
            bizState.clients = cr.clients || bizState.clients;
            clientId = (cr.client && cr.client.id) || (bizState.clients.find(function (c) { return c.name === ncName; }) || {}).id || '';
          }
          const body = { id: d.id || '', title: title, clientId: clientId, stage: modalField('stage'), dueDate: modalField('dueDate'), source: modalField('source'), items: rows, note: modalField('note') };
          const r = await bizFetch('/api/crm/deal', body);
          if (d.id) { const i = bizState.deals.findIndex(function (x) { return x.id === d.id; }); if (i >= 0) bizState.deals[i] = r.deal; else bizState.deals.push(r.deal); }
          else bizState.deals.push(r.deal);
          closeTradeModal(); renderCrm(); toast('Сделка сохранена: ' + bizMoneyUi(r.deal.amount));
        } catch (e) { toast(e.message); }
      } }
    ]);
    const sel = document.querySelector('#tradeBody [data-f="clientId"]');
    const nc = document.getElementById('dealNewClient');
    if (sel && nc) sel.addEventListener('change', function () {
      nc.hidden = sel.value !== '__new';
      if (sel.value === '__new') { const f = document.querySelector('#tradeBody [data-f="ncName"]'); if (f) f.focus(); }
    });
    const wrap = document.getElementById('dealItems');
    const prodOpts = '<datalist id="bizProductsList">' + bizState.products.map(function (p) { return '<option value="' + escapeHtml(p.name) + '" data-price="' + escapeHtml(p.price) + '" data-unit="' + escapeHtml(p.unit || 'шт') + '"></option>'; }).join('') + '</datalist>';
    function recalc() {
      const rows = document.querySelectorAll('#dealItems .items-row'); let total = 0;
      rows.forEach(function (row) {
        const q = Number(row.querySelector('[data-i="qty"]').value) || 0;
        const pr = Number(row.querySelector('[data-i="price"]').value) || 0;
        const s = q * pr; total += s;
        const el = row.querySelector('.deal-row-sum'); if (el) el.textContent = bizMoneyUi(s);
      });
      const t = document.getElementById('dealTotal'); if (t) t.textContent = 'Итого: ' + bizMoneyUi(total);
    }
    function addRow(it) {
      it = it || { name: '', qty: 1, price: 0, unit: 'шт' };
      const div = document.createElement('div'); div.className = 'items-row';
      div.setAttribute('data-product', it.productId || '');
      div.innerHTML = '<input class="biz-input" data-i="name" list="bizProductsList" placeholder="Название товара" value="' + escapeHtml(it.name || '') + '">' +
        '<input class="biz-input" data-i="qty" type="number" min="0" step="1" value="' + escapeHtml(it.qty == null ? 1 : it.qty) + '" title="Количество">' +
        '<input class="biz-input" data-i="price" type="number" min="0" step="0.01" value="' + escapeHtml(it.price == null ? 0 : it.price) + '" title="Цена">' +
        '<input class="biz-input" data-i="unit" value="' + escapeHtml(it.unit || 'шт') + '" title="Единица">' +
        '<button type="button" class="del-item" title="Убрать">×</button>';
      div.querySelector('.del-item').addEventListener('click', function () { div.remove(); recalc(); });
      div.querySelectorAll('input').forEach(function (inp) { inp.addEventListener('input', recalc); });
      div.querySelector('[data-i="name"]').addEventListener('change', function () {
        const nm = this.value.trim().toLowerCase();
        const p = bizState.products.find(function (x) { return String(x.name || '').toLowerCase() === nm; });
        if (p) {
          div.setAttribute('data-product', p.id);
          div.querySelector('[data-i="price"]').value = p.price;
          div.querySelector('[data-i="unit"]').value = p.unit || 'шт';
          recalc();
        }
      });
      wrap.appendChild(div); recalc();
    }
    if (wrap) {
      wrap.insertAdjacentHTML('beforeend', prodOpts);
      items.forEach(addRow);
      const add = document.getElementById('dealAddItem'); if (add) add.addEventListener('click', function () { addRow(); });
    }
  }

  function openTaskForm(title, goal) {
    const depts = (typeof TASK_DEPTS !== 'undefined' && Array.isArray(TASK_DEPTS)) ? TASK_DEPTS : [['general', 'Штаб'], ['marketing', 'Маркетинг']];
    const opts = depts.map(function (x) { return [x[0], x[1]]; });
    const html = fld('Название задачи *', 'title', title || '') + fta('Цель и что нужно сделать *', 'goal', goal || '') + fsel('Отдел-исполнитель', 'dept', opts, 'marketing');
    openTradeModal('Задача для ИИ-отдела', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Создать задачу', cls: 'primary', handler: async function () {
        const t = modalField('title'), g = modalField('goal'); if (!t || !g) { toast('Нужны название и цель'); return; }
        try {
          await bizFetch('/api/tasks', { title: t, goal: g, dept: modalField('dept') });
          closeTradeModal(); toast('Задача создана и передана в отдел — следите за выполнением во вкладке «Задачи»');
          setView('tasks');
        } catch (e) { toast(e.message); }
      } }
    ]);
  }

  // ---------------- документы
  function renderDocs() {
    const box = document.getElementById('bizdocsBody'); if (!box) return;
    const types = [['all', 'Все документы']].concat(Object.keys(BIZDOC_TYPES).map(function (k) { return [k, BIZDOC_TYPES[k]]; }));
    const list = bizState.docs.filter(function (d) { return bizDocFilter === 'all' || d.type === bizDocFilter; });
    let html = '<div class="biz-toolbar"><select class="biz-select" id="docFilter">' + types.map(function (t) { return '<option value="' + t[0] + '"' + (bizDocFilter === t[0] ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select><span class="biz-hint">Всего документов: ' + bizState.docs.length + ' · реквизиты: ' + escapeHtml(bizState.company.name || 'не заполнены') + '</span></div>';
    if (!list.length) { box.innerHTML = html + '<div class="biz-empty">Документов пока нет. Нажмите «＋ Создать документ» — КП, счёт, договор или накладная соберутся из сделки автоматически.</div>'; bindDocActions(); return; }
    html += '<div class="biz-table-wrap"><table class="biz-table"><thead><tr><th>Документ</th><th>Клиент</th><th>Сделка</th><th class="num">Сумма</th><th>Статус</th><th></th></tr></thead><tbody>';
    list.forEach(function (d) {
      html += '<tr><td><b>' + escapeHtml(d.label || '') + ' № ' + escapeHtml(d.number || '') + '</b><div class="biz-muted">от ' + escapeHtml(d.date || '') + '</div></td>' +
        '<td>' + escapeHtml(d.clientName || '—') + '</td><td>' + escapeHtml(d.dealTitle || '—') + '</td>' +
        '<td class="num">' + bizMoneyUi(d.total) + '</td>' +
        '<td><select class="biz-select" data-doc-status="' + d.id + '">' + Object.keys(BIZDOC_STATUS).map(function (k) { return '<option value="' + k + '"' + ((d.status || 'draft') === k ? ' selected' : '') + '>' + BIZDOC_STATUS[k] + '</option>'; }).join('') + '</select></td>' +
        '<td><div class="biz-actions">' +
          '<button type="button" class="btn tiny" data-doc-open="' + d.id + '">Открыть</button>' +
          '<button type="button" class="btn tiny" data-doc-send="' + d.id + '">✉</button>' +
          '<button type="button" class="btn tiny ghost" data-doc-del="' + d.id + '">✕</button>' +
        '</div></td></tr>';
    });
    html += '</tbody></table></div>';
    box.innerHTML = html;
    bindDocActions();
  }
  function bindDocActions() {
    const box = document.getElementById('bizdocsBody'); if (!box) return;
    const flt = document.getElementById('docFilter'); if (flt) flt.addEventListener('change', function () { bizDocFilter = flt.value; renderDocs(); });
    box.querySelectorAll('[data-doc-open]').forEach(function (b) { b.addEventListener('click', function () { openDocPreview(b.getAttribute('data-doc-open')); }); });
    box.querySelectorAll('[data-doc-send]').forEach(function (b) { b.addEventListener('click', async function () { try { const r = await bizFetch('/api/bizdocs/send', { id: b.getAttribute('data-doc-send') }); toast(r.note || 'Готово'); const d2 = await bizFetch('/api/bizdocs'); bizState.docs = d2.docs || []; renderDocs(); } catch (e) { toast(e.message); } }); });
    box.querySelectorAll('[data-doc-del]').forEach(function (b) { b.addEventListener('click', async function () { if (!window.confirm('Удалить документ?')) return; try { await bizFetch('/api/bizdocs/delete', { id: b.getAttribute('data-doc-del') }); bizState.docs = bizState.docs.filter(function (x) { return x.id !== b.getAttribute('data-doc-del'); }); renderDocs(); toast('Документ удалён'); } catch (e) { toast(e.message); } }); });
    box.querySelectorAll('[data-doc-status]').forEach(function (sel) { sel.addEventListener('change', async function () { try { await bizFetch('/api/bizdocs/update', { id: sel.getAttribute('data-doc-status'), status: sel.value }); const d = bizState.docs.find(function (x) { return x.id === sel.getAttribute('data-doc-status'); }); if (d) d.status = sel.value; toast('Статус документа обновлён'); } catch (e) { toast(e.message); } }); });
  }
  function openDocCreate(presetDealId) {
    const typeOpts = Object.keys(BIZDOC_TYPES).map(function (k) { return [k, BIZDOC_TYPES[k]]; });
    const dealOpts = [['', '— без сделки —']].concat(bizState.deals.map(function (d) { return [d.id, (d.number ? d.number + ' · ' : '') + d.title + ' — ' + (bizClientName(d.clientId) || 'без клиента')]; }));
    const clientOpts = [['', '— выбрать клиента —']].concat(bizState.clients.map(function (c) { return [c.id, c.name]; }));
    const html = fsel('Тип документа', 'type', typeOpts, 'quote') + fsel('Сделка (откуда взять товары и суммы)', 'dealId', dealOpts, presetDealId || '') + fsel('Клиент (если без сделки)', 'clientId', clientOpts, '') + '<div class="biz-hint">Документ соберётся из реквизитов компании, клиента и позиций сделки. После создания можно открыть, распечатать, скачать и отправить клиенту.</div>';
    openTradeModal('Новый документ', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Сформировать', cls: 'primary', handler: async function () {
        try {
          const r = await bizFetch('/api/bizdocs/generate', { type: modalField('type'), dealId: modalField('dealId'), clientId: modalField('clientId') });
          closeTradeModal(); toast('Документ ' + r.doc.number + ' сформирован');
          const d2 = await bizFetch('/api/bizdocs'); bizState.docs = d2.docs || [];
          if (view === 'bizdocs') renderDocs(); else if (view === 'crm') renderCrm();
          openDocPreview(r.doc.id);
        } catch (e) { toast(e.message); }
      } }
    ]);
  }
  async function openDocPreview(id) {
    try {
      const r = await bizFetch('/api/bizdocs/get?id=' + encodeURIComponent(id));
      const doc = r.doc || {};
      const url = URL.createObjectURL(new Blob([doc.html || ''], { type: 'text/html' }));
      const html = '<iframe id="docFrame" class="doc-frame" title="Документ"></iframe><div class="biz-hint" style="margin-top:6px">Документ ' + escapeHtml(doc.number || '') + ' от ' + escapeHtml(doc.date || '') + '</div>';
      openTradeModal((BIZDOC_TYPES[doc.type] || 'Документ') + ' ' + (doc.number || ''), html, [
        { label: 'Скачать HTML', cls: 'ghost', handler: function () { const a = document.createElement('a'); a.href = url; a.download = 'doc-' + (doc.number || 'doc') + '.html'; document.body.appendChild(a); a.click(); a.remove(); } },
        { label: 'Печать / PDF', cls: 'ghost', handler: function () { const w = window.open(url, '_blank'); if (w) { setTimeout(function () { try { w.focus(); w.print(); } catch (e) { /* ignore */ } }, 500); } } },
        { label: '✍ Подписать', cls: 'ghost', handler: function () { openSignModal(doc.id); } },
        { label: 'ЭДО', cls: 'ghost', handler: async function () { try { const r2 = await bizFetch('/api/bizdocs/edo', { id: doc.id }); toast(r2.note || 'Готово'); const d3 = await bizFetch('/api/bizdocs'); bizState.docs = d3.docs || []; if (view === 'bizdocs') renderDocs(); } catch (e) { toast(e.message); } } },
        { label: 'Отправить клиенту', cls: 'primary', id: 'docSendBtn', handler: async function () { try { const res = await bizFetch('/api/bizdocs/send', { id: doc.id }); toast(res.note || 'Готово'); const d2 = await bizFetch('/api/bizdocs'); bizState.docs = d2.docs || []; if (view === 'bizdocs') renderDocs(); } catch (e) { toast(e.message); } } },
        { label: 'Закрыть', cls: 'ghost', handler: closeTradeModal }
      ], true);
      const f = document.getElementById('docFrame'); if (f) f.src = url;
    } catch (e) { toast(e.message); }
  }
  function openSignModal(id) {
    const html = fld('Кто подписывает (ФИО / должность)', 'signer', (bizState.company && bizState.company.director) || (currentUser() && currentUser().name) || 'Руководитель') + '<div class="biz-hint">В документ добавляется отметка о подписании простой электронной подписью (ФИО, дата, код), статус становится «Подписан».</div>';
    openTradeModal('Подписать документ', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Подписать', cls: 'primary', handler: async function () {
        try {
          const r = await bizFetch('/api/bizdocs/sign', { id: id, signer: modalField('signer') });
          const d2 = await bizFetch('/api/bizdocs'); bizState.docs = d2.docs || [];
          if (view === 'bizdocs') renderDocs();
          closeTradeModal(); toast(r.note || 'Документ подписан');
          openDocPreview(id);
        } catch (e) { toast(e.message); }
      } }
    ]);
  }
  function csvEsc(v) { const s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function downloadText(name, text, mime) {
    const blob = new Blob(['\uFEFF' + text], { type: mime || 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function exportCsv(kind) {
    let rows = [];
    if (kind === 'clients') { rows.push(['Название', 'Контакт', 'Телефон', 'Email', 'ИНН', 'Адрес', 'Теги', 'Заметка'].map(csvEsc).join(';')); bizState.clients.forEach(function (c) { rows.push([c.name, c.person, c.phone, c.email, c.inn, c.address, c.tags, c.note].map(csvEsc).join(';')); }); downloadText('clients.csv', rows.join('\r\n')); }
    else if (kind === 'products') { rows.push(['Название', 'Артикул', 'Ед', 'Цена', 'Остаток', 'Описание'].map(csvEsc).join(';')); bizState.products.forEach(function (p) { rows.push([p.name, p.sku, p.unit, p.price, p.stock, p.note].map(csvEsc).join(';')); }); downloadText('products.csv', rows.join('\r\n')); }
    else if (kind === 'deals') { rows.push(['Номер', 'Название', 'Клиент', 'Стадия', 'Сумма', 'Товары', 'Срок'].map(csvEsc).join(';')); bizState.deals.forEach(function (d) { rows.push([d.number, d.title, bizClientName(d.clientId), (BIZ_STAGES.find(function (s) { return s.key === d.stage; }) || {}).label || d.stage, d.amount, (d.items || []).map(function (i) { return i.name + ' x' + i.qty; }).join(', '), d.dueDate].map(csvEsc).join(';')); }); downloadText('deals.csv', rows.join('\r\n')); }
    else if (kind === 'json') { downloadText('ai-office-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify({ exportedAt: new Date().toISOString(), clients: bizState.clients, products: bizState.products, deals: bizState.deals, company: bizState.company }, null, 2), 'application/json;charset=utf-8'); }
    toast('Файл сохранён');
  }
  function openImportExport() {
    const html =
      '<div class="biz-block"><b>Загрузить из таблицы (Excel / CSV)</b>' +
      '<div class="biz-hint">В Excel нажмите «Файл → Сохранить как → CSV» и выберите файл. Или вставьте данные из таблицы в поле ниже — программа сама поймёт колонки.</div>' +
      '<div class="row"><label class="biz-hint" for="impKind">Что загружаем:</label><select class="biz-select" id="impKind"><option value="clients">Клиенты</option><option value="products">Товары</option><option value="company">Реквизиты моей компании</option></select><input type="file" id="impFile" accept=".csv,.txt,text/csv" class="biz-input" style="flex:0 1 230px"></div>' +
      '<textarea class="biz-textarea" id="impCsvText" placeholder="Можно вставить данные из Excel сюда…" style="margin-top:6px;min-height:70px"></textarea>' +
      '<div class="row"><button type="button" class="btn primary" id="impCsvBtn">Загрузить данные</button><span class="biz-hint">Колонки: Название; Контакт; Телефон; Email; ИНН … — программа найдёт их сама.</span></div></div>' +
      '<div class="biz-block"><b>Скачать мои данные</b><div class="biz-hint">Резервная копия или выгрузка для Excel.</div><div class="row"><button type="button" class="btn tiny" data-exp="clients">Клиенты (CSV)</button><button type="button" class="btn tiny" data-exp="products">Товары (CSV)</button><button type="button" class="btn tiny" data-exp="deals">Сделки (CSV)</button><button type="button" class="btn tiny" data-exp="json">Резервная копия (JSON)</button></div></div>' +
      '<details class="biz-adv"><summary>Для специалиста: Битрикс24, amoCRM и 1С</summary>' +
      '<div class="biz-block"><b>Битрикс24</b><div class="biz-hint">CRM → Настройки → Интеграции → Входящий вебхук (права: CRM) → скопируйте URL вида https://портал/rest/1/код/.</div><div class="row"><input type="text" class="biz-input" id="impBitrixUrl" placeholder="https://портал.bitrix24.ru/rest/1/xxxx/"><button type="button" class="btn tiny primary" id="impBitrixBtn">Импортировать контакты и сделки</button></div></div>' +
      '<div class="biz-block"><b>amoCRM</b><div class="biz-hint">amoCRM → Настройки → Интеграции → API → создать интеграцию → «Долгосрочный токен» (права: контакты, сделки).</div><div class="row"><input type="text" class="biz-input" id="impAmoSub" placeholder="поддомен (mycompany)" style="flex:0 1 220px"><input type="text" class="biz-input" id="impAmoToken" placeholder="долгосрочный токен"><button type="button" class="btn tiny primary" id="impAmoBtn">Импортировать контакты и сделки</button></div></div>' +
      '<div class="biz-block"><b>1С (OData / CSV-выгрузка)</b><div class="biz-hint">URL OData и логин/пароль — или CSV-выгрузка из 1С (реквизиты или номенклатура).</div><div class="row"><select class="biz-select" id="imp1cMode"><option value="company">Реквизиты компании</option><option value="products">Товары (номенклатура)</option></select><input type="text" class="biz-input" id="imp1cUrl" placeholder="URL OData 1С"><input type="text" class="biz-input" id="imp1cLogin" placeholder="Логин" style="flex:0 1 140px"><input type="password" class="biz-input" id="imp1cPass" placeholder="Пароль" style="flex:0 1 140px"><button type="button" class="btn tiny primary" id="imp1cBtn">Импортировать из 1С</button></div><div class="row" style="margin-top:6px"><input type="file" id="imp1cFile" accept=".csv,.txt" class="biz-input" style="flex:0 1 260px"><button type="button" class="btn tiny" id="imp1cCsvBtn">Импортировать CSV из 1С</button></div></div>' +
      '</details>';
    openTradeModal('Импорт и экспорт данных', html, [{ label: 'Готово', cls: 'primary', handler: function () { closeTradeModal(); loadBiz().then(renderCrm).catch(bizShowError); } }], true);
    const body = document.getElementById('tradeBody');
    const f = body.querySelector('#impFile');
    if (f) f.addEventListener('change', function () { const file = f.files && f.files[0]; if (!file) return; const rd = new FileReader(); rd.onload = function () { const ta = body.querySelector('#impCsvText'); if (ta) ta.value = String(rd.result || ''); }; rd.readAsText(file); });
    const f1 = body.querySelector('#imp1cFile');
    if (f1) f1.addEventListener('change', function () { const file = f1.files && f1.files[0]; if (!file) return; const rd = new FileReader(); rd.onload = function () { f1.dataset.csv = String(rd.result || ''); toast('Файл 1С загружен — нажмите «Импортировать CSV из 1С»'); }; rd.readAsText(file); });
    body.querySelectorAll('[data-exp]').forEach(function (b) { b.addEventListener('click', function () { exportCsv(b.getAttribute('data-exp')); }); });
    const csvBtn = body.querySelector('#impCsvBtn');
    if (csvBtn) csvBtn.addEventListener('click', async function () {
      const kind = body.querySelector('#impKind').value; const csv = body.querySelector('#impCsvText').value; if (!csv.trim()) { toast('Выберите файл или вставьте данные из таблицы'); return; }
      try { const r = await bizFetch('/api/import/csv', { kind: kind, csv: csv }); toast(r.note || 'Импорт выполнен'); await loadBiz(); renderCrm(); } catch (e) { toast(e.message); }
    });
    const bBtn = body.querySelector('#impBitrixBtn');
    if (bBtn) bBtn.addEventListener('click', async function () { const url = body.querySelector('#impBitrixUrl').value.trim(); if (!url) { toast('Укажите URL вебхука'); return; } toast('Импортирую из Битрикс24…'); try { const r = await bizFetch('/api/import/bitrix', { url: url }); toast(r.note || 'Готово'); await loadBiz(); renderCrm(); } catch (e) { toast(e.message); } });
    const aBtn = body.querySelector('#impAmoBtn');
    if (aBtn) aBtn.addEventListener('click', async function () { const sub = body.querySelector('#impAmoSub').value.trim(), token = body.querySelector('#impAmoToken').value.trim(); if (!sub || !token) { toast('Укажите поддомен и токен'); return; } toast('Импортирую из amoCRM…'); try { const r = await bizFetch('/api/import/amocrm', { subdomain: sub, token: token }); toast(r.note || 'Готово'); await loadBiz(); renderCrm(); } catch (e) { toast(e.message); } });
    const c1Btn = body.querySelector('#imp1cBtn');
    if (c1Btn) c1Btn.addEventListener('click', async function () { const payload = { mode: body.querySelector('#imp1cMode').value, url: body.querySelector('#imp1cUrl').value.trim(), login: body.querySelector('#imp1cLogin').value.trim(), password: body.querySelector('#imp1cPass').value }; if (!payload.url) { toast('Укажите URL OData 1С'); return; } toast('Запрашиваю 1С…'); try { const r = await bizFetch('/api/import/1c', payload); toast(r.note || 'Готово'); await loadBiz(); renderCrm(); } catch (e) { toast(e.message); } });
    const c1Csv = body.querySelector('#imp1cCsvBtn');
    if (c1Csv) c1Csv.addEventListener('click', async function () { const fileEl = body.querySelector('#imp1cFile'); const csv = (fileEl && fileEl.dataset.csv) || ''; if (!csv) { toast('Выберите CSV-файл'); return; } try { const r = await bizFetch('/api/import/1c', { mode: body.querySelector('#imp1cMode').value, csv: csv }); toast(r.note || 'Готово'); await loadBiz(); renderCrm(); } catch (e) { toast(e.message); } });
  }
  function openCompanyForm() {
    const c = bizState.company || {};
    const html = '<div class="grid2">' + fld('Название компании', 'name', c.name || '') + fld('ИНН', 'inn', c.inn || '') + fld('КПП', 'kpp', c.kpp || '') + fld('ОГРН / ОГРНИП', 'ogrn', c.ogrn || '') + fld('Директор (ФИО)', 'director', c.director || '') + fld('Основание', 'baseDoc', c.baseDoc || 'Устав') + '</div>' +
      fld('Юридический адрес', 'address', c.address || '') + '<div class="grid2">' + fld('Телефон', 'phone', c.phone || '') + fld('Email', 'email', c.email || '') + '</div>' +
      fld('Банк', 'bank', c.bank || '') + '<div class="grid2">' + fld('БИК', 'bik', c.bik || '') + fld('Расчётный счёт', 'account', c.account || '') + '</div>';
    openTradeModal('Реквизиты компании', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Сохранить', cls: 'primary', handler: async function () {
        try {
          const body = {}; ['name', 'inn', 'kpp', 'ogrn', 'director', 'baseDoc', 'address', 'phone', 'email', 'bank', 'bik', 'account'].forEach(function (k) { body[k] = modalField(k); });
          const r = await bizFetch('/api/company', body);
          bizState.company = r.company || bizState.company;
          closeTradeModal(); toast('Реквизиты сохранены');
          if (view === 'bizdocs') renderDocs();
        } catch (e) { toast(e.message); }
      } }
    ]);
  }

  // ---------------- входящие
  function stopInboxPoll() { if (inboxTimer) { clearInterval(inboxTimer); inboxTimer = null; } }
  function startInboxPoll() {
    stopInboxPoll();
    inboxTimer = setInterval(async function () {
      if (view !== 'inbox' || !bizCanUse()) return;
      try {
        const d = await bizFetch('/api/inbox');
        bizState.inbox = d.messages || [];
        bizState.integrations = d.integrations || bizState.integrations;
        renderInboxList();
      } catch (e) { /* ignore */ }
    }, 8000);
  }
  function renderInbox() {
    try { populateInboxControls(); } catch (e) { /* ignore */ }
    renderInboxList();
    renderInboxDetail();
    if (inboxSettingsOpen) renderInboxSettings();
    if (inboxRoutingOpen) renderInboxRouting();
  }
  function populateInboxControls() {
    const staff = !!bizState.inboxCanManage;
    ['inboxSettingsBtn', 'inboxRoutingBtn', 'inboxNewMsg'].forEach(function (id) { const el = document.getElementById(id); if (el) el.hidden = !staff; });
    const f = document.getElementById('inboxAssigneeFilter');
    if (f) {
      f.hidden = !staff;
      if (!staff) { inboxAssigneeDraft = ''; inboxSettingsOpen = false; inboxRoutingOpen = false; }
      else {
        const users = (bizState.routing && bizState.routing.users) || [];
        const cur = inboxAssigneeDraft;
        f.innerHTML = '<option value="">Все ответственные</option><option value="__me__">Мои чаты</option>' + users.map(function (u) { return '<option value="' + escapeHtml(u.key) + '">' + escapeHtml(u.name) + '</option>'; }).join('');
        f.value = cur;
        if (f.value !== cur) { inboxAssigneeDraft = ''; f.value = ''; }
      }
    }
    const rb = document.getElementById('inboxRoutingBtn');
    if (rb) rb.classList.toggle('primary', !!inboxRoutingOpen);
  }
  function inboxRoutingCollect() {
    const d = inboxRoutingDraft; if (!d) return;
    const rows = document.querySelectorAll('[data-rt-level-row]');
    rows.forEach(function (row) {
      const id = row.getAttribute('data-rt-level-row');
      const lv = (d.levels || []).find(function (l) { return l.id === id; }); if (!lv) return;
      const nm = row.querySelector('[data-rt-level-name]'); if (nm) lv.name = String(nm.value || '').trim().slice(0, 40) || lv.name;
      const col = row.querySelector('[data-rt-level-color]'); if (col) lv.color = col.value || lv.color;
      const us = row.querySelector('[data-rt-level-user]'); d.levelAssignees = d.levelAssignees || {}; if (us) { if (us.value) d.levelAssignees[id] = us.value; else delete d.levelAssignees[id]; }
    });
    const def = document.getElementById('rtDefault'); if (def) d.defaultUser = def.value || '';
    const auto = document.getElementById('rtAuto'); if (auto) d.autoAssign = !!auto.checked;
    const th = document.getElementById('rtThreshold'); if (th) d.purchaseThreshold = Math.max(0, Math.round(Number(th.value) || 0));
    const pl = document.getElementById('rtPurchaseLevel'); if (pl) d.purchaseLevel = pl.value || d.purchaseLevel;
    const pa = document.getElementById('rtPartnerAuto'); if (pa) d.partnerAuto = !!pa.checked;
    const pk = document.getElementById('rtPartnerKeywords'); if (pk) d.partnerKeywords = String(pk.value || '').split(/[,;\n]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    d.chatAssignees = d.chatAssignees || {};
    document.querySelectorAll('[data-rt-chat]').forEach(function (sel) {
      const key = sel.getAttribute('data-rt-chat');
      if (sel.value) d.chatAssignees[key] = sel.value; else delete d.chatAssignees[key];
    });
  }
  function renderInboxRouting() {
    const box = document.getElementById('inboxDistribution'); if (!box) return;
    box.hidden = !inboxRoutingOpen;
    if (!inboxRoutingOpen) return;
    const can = !!(bizState.routing && bizState.routing.canEdit);
    if (!bizState.routing) { box.innerHTML = '<div class="biz-empty">Загружаем настройки распределения…</div>'; return; }
    if (!inboxRoutingDraft) inboxRoutingDraft = JSON.parse(JSON.stringify(bizState.routing));
    const d = inboxRoutingDraft;
    const users = d.users || [];
    const userOpts = function (val) {
      return '<option value="">— не назначен —</option>' + users.map(function (u) { return '<option value="' + escapeHtml(u.key) + '"' + (String(val || '') === String(u.key) ? ' selected' : '') + '>' + escapeHtml(u.name) + (u.role === 'owner' ? ' (владелец)' : (u.role === 'admin' ? ' (админ)' : '')) + '</option>'; }).join('');
    };
    const levels = d.levels || [];
    let levelsHtml = '';
    levels.forEach(function (l) {
      const del = /^lv_/.test(l.id) ? '<button type="button" class="btn tiny ghost" data-rt-del="' + escapeHtml(l.id) + '" title="Удалить уровень">✕</button>' : '';
      levelsHtml += '<div class="row" data-rt-level-row="' + escapeHtml(l.id) + '" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
        '<input type="color" data-rt-level-color value="' + escapeHtml(l.color || '#86b06a') + '" style="width:38px;height:34px;padding:2px;border-radius:8px;background:transparent;border:1px solid rgba(255,255,255,.12)" title="Цвет уровня">' +
        '<input type="text" class="biz-input" data-rt-level-name value="' + escapeHtml(l.name || '') + '" placeholder="Название уровня" style="max-width:170px">' +
        '<span class="biz-hint">ответственный:</span><select class="biz-select" data-rt-level-user style="max-width:220px">' + userOpts(d.levelAssignees && d.levelAssignees[l.id]) + '</select>' + del + '</div>';
    });
    let chatsHtml = '';
    (d.chats || []).forEach(function (c) {
      const eff = c.assigneeName ? ('сейчас: ' + escapeHtml(c.assigneeName) + (c.routeSource === 'level' ? ' (по уровню)' : (c.routeSource === 'chat' ? ' (закреплён)' : (c.routeSource === 'default' ? ' (по умолчанию)' : '')))) : 'сейчас: не назначен';
      chatsHtml += '<div class="row" data-rt-chat-row="' + escapeHtml(c.key) + '" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' +
        '<div style="flex:1 1 210px;min-width:170px"><b>' + escapeHtml(c.title || c.address || 'Чат') + '</b><div class="biz-hint">' + escapeHtml(c.channel || '') + (c.address ? ' · ' + escapeHtml(c.address) : '') + (c.count ? ' · сообщений: ' + c.count : '') + '</div><div class="biz-hint">' + eff + '</div></div>' +
        '<span>' + (c.levelName ? bizLevelBadge(c.level) : '<span class="biz-hint">уровень не задан</span>') + '</span>' +
        '<select class="biz-select" data-rt-chat="' + escapeHtml(c.key) + '" style="max-width:230px">' + userOpts(c.explicitAssignee) + '</select></div>';
    });
    if (!chatsHtml) chatsHtml = '<div class="biz-hint">Чатов пока нет. Как только клиент напишет в Telegram/на почту — чат появится здесь, и его можно будет закрепить за пользователем.</div>';
    const clientsOpts = (bizState.clients || []).map(function (c) { return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + (c.level === 'employee' ? ' (сотрудник)' : '') + '</option>'; }).join('');
    box.innerHTML =
      '<div class="conn-head"><h3>Распределение чатов</h3><div class="biz-hint">Каждый чат можно закрепить за конкретным пользователем. Если чат не закреплён — используется ответственный по уровню клиента (VIP, Клиент и т.д.), затем ответственный по умолчанию. Обычный пользователь видит во «Входящих» только чаты, назначенные на него.</div></div>' +
      '<div class="conn-card"><div class="conn-title"><b>Уровни клиентов</b></div>' +
        (can ? levelsHtml + '<button type="button" class="btn tiny" id="rtAddLevel" style="margin-top:6px">＋ Добавить уровень</button>' : levelsHtml) +
        '<div class="row" style="margin-top:10px"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rtAuto"' + (d.autoAssign !== false ? ' checked' : '') + (can ? '' : ' disabled') + '> Автоматически назначать новые чаты по уровню клиента</label></div>' +
        '<div class="row" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="biz-hint">Ответственный по умолчанию (если уровень не задан):</span><select class="biz-select" id="rtDefault" style="max-width:240px"' + (can ? '' : ' disabled') + '>' + userOpts(d.defaultUser) + '</select></div>' +
        '<div class="row" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="biz-hint">Сумма покупок для повышения статуса, ₽:</span><input class="biz-input" id="rtThreshold" type="number" min="0" step="1000" value="' + Number(d.purchaseThreshold || 0) + '" style="max-width:150px"' + (can ? '' : ' disabled') + '><span class="biz-hint">→ уровень</span><select class="biz-select" id="rtPurchaseLevel" style="max-width:190px"' + (can ? '' : ' disabled') + '>' + levels.filter(function (l) { return l.id !== 'client' && l.id !== 'employee'; }).map(function (l) { return '<option value="' + escapeHtml(l.id) + '"' + (String(d.purchaseLevel || 'vip') === l.id ? ' selected' : '') + '>' + escapeHtml(l.name) + '</option>'; }).join('') + '</select></div>' +
        '<div class="row"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rtPartnerAuto"' + (d.partnerAuto !== false ? ' checked' : '') + (can ? '' : ' disabled') + '> Переводить клиента в «Партнёры», если в чате зашла речь о партнёрстве</label><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px"><span class="biz-hint">слова-триггеры (через запятую):</span><input class="biz-input" id="rtPartnerKeywords" value="' + escapeHtml((d.partnerKeywords || []).join(', ')) + '" placeholder="партнерств, сотрудничеств, дилер, дистрибьют..." style="flex:1 1 260px"' + (can ? '' : ' disabled') + '></div></div>' +
      '</div>' +
      '<div class="conn-card"><div class="conn-title"><b>Чаты и ответственные</b></div>' + chatsHtml + '</div>' +
      (can ? '<button type="button" class="btn primary" id="rtSave">Сохранить распределение</button>' : '<div class="biz-hint">Изменять распределение могут только владелец и администратор.</div>') +
      '<div class="conn-card" id="empCard" style="margin-top:12px"><div class="conn-title"><b>Сотрудники — личные коды подтверждения</b></div>' +
        '<div class="biz-hint">Код генерируется случайным (60 бит), показывается один раз и хранится в базе только как scrypt-хеш. Сотрудник отправляет боту команду <b>/employee КОД</b> или открывает ссылку — после этого его профиль получает статус «Сотрудник» и привязывается к этому Telegram.</div>' +
        '<div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
          '<select class="biz-select" id="empClient" style="max-width:270px"><option value="">— новый сотрудник (ввести имя) —</option>' + clientsOpts + '</select>' +
          '<input class="biz-input" id="empName" placeholder="Имя нового сотрудника" style="max-width:210px">' +
          '<button type="button" class="btn tiny primary" id="empGen">Создать код</button>' +
        '</div>' +
        '<div class="biz-hint hidden" id="empCodeBox" style="margin-top:8px"></div>' +
        '<div id="empList" class="biz-hint" style="margin-top:8px">Загружаем сотрудников…</div>' +
      '</div>';
    if (!can) return;
    const add = document.getElementById('rtAddLevel');
    if (add) add.addEventListener('click', function () { inboxRoutingCollect(); d.levels = d.levels || []; d.levels.push({ id: 'lv_' + Math.random().toString(36).slice(2, 8), name: 'Новый уровень', color: '#86b06a' }); renderInboxRouting(); });
    box.querySelectorAll('[data-rt-del]').forEach(function (b) { b.addEventListener('click', function () { inboxRoutingCollect(); const id = b.getAttribute('data-rt-del'); d.levels = (d.levels || []).filter(function (l) { return l.id !== id; }); if (d.levelAssignees) delete d.levelAssignees[id]; renderInboxRouting(); }); });
    const save = document.getElementById('rtSave');
    if (save) save.addEventListener('click', async function () {
      inboxRoutingCollect();
      try {
        const r = await bizFetch('/api/routing', { levels: d.levels, levelAssignees: d.levelAssignees || {}, chatAssignees: d.chatAssignees || {}, defaultUser: d.defaultUser || '', autoAssign: d.autoAssign !== false, purchaseThreshold: d.purchaseThreshold || 0, purchaseLevel: d.purchaseLevel || 'vip', partnerAuto: d.partnerAuto !== false, partnerKeywords: d.partnerKeywords || [] });
        bizState.routing = r; inboxRoutingDraft = null;
        toast('Распределение сохранено');
        await loadBiz().catch(function () {});
        renderInboxList(); renderInboxDetail(); renderCrm(); renderInboxRouting(); populateInboxControls();
      } catch (e) { toast(e.message); }
    });
    function showEmpCode(dd, name) {
      const box2 = document.getElementById('empCodeBox'); if (!box2) return;
      box2.classList.remove('hidden');
      const bot = dd.botUsername || '';
      const link = 'https://t.me/' + bot + '?start=employee_' + encodeURIComponent(dd.code);
      box2.innerHTML = 'Код для <b>' + escapeHtml(name || dd.clientName || 'сотрудника') + '</b>: <b class="emp-code" style="font-size:15px;letter-spacing:.06em">' + escapeHtml(dd.code) + '</b> — показывается один раз.<br>' +
        'Сотрудник отправляет боту @' + escapeHtml(bot) + ' команду <b>/employee ' + escapeHtml(dd.code) + '</b> или открывает <a href="' + escapeHtml(link) + '" target="_blank" rel="noopener">эту ссылку</a>.<br>' +
        '<button type="button" class="btn tiny ghost" id="empCopy" style="margin-top:4px">Скопировать код</button>';
      const cp = document.getElementById('empCopy'); if (cp) cp.addEventListener('click', function () { try { navigator.clipboard.writeText(dd.code); toast('Код скопирован'); } catch (e) { toast(dd.code); } });
    }
    async function loadEmployees() {
      const box2 = document.getElementById('empList'); if (!box2) return;
      try {
        const r = await bizFetch('/api/employees');
        const list = r.employees || [];
        if (!list.length) { box2.innerHTML = '<div class="biz-hint">Сотрудников с кодами пока нет. Создайте код выше.</div>'; return; }
        let html = '<div class="biz-table-wrap"><table class="biz-table"><thead><tr><th>Сотрудник</th><th>Статус</th><th>Telegram</th><th>Код создан</th><th></th></tr></thead><tbody>';
        list.forEach(function (e) {
          const st = e.verified ? '<span class="biz-tag" style="color:#c9edb8;border-color:rgba(134,176,106,.5)">✅ Сотрудник подтверждён</span>' : (e.codePending ? '<span class="biz-tag">⏳ код ожидает подтверждения</span>' : '<span class="biz-tag">код использован</span>');
          html += '<tr><td><b>' + escapeHtml(e.name) + '</b></td><td>' + st + '</td><td>' + (e.telegramUsername ? '@' + escapeHtml(e.telegramUsername) : (e.telegramId ? 'id ' + escapeHtml(String(e.telegramId)) : '—')) + '</td><td>' + (e.codeCreatedAt ? bizFmtDate(e.codeCreatedAt) : '—') + '</td>' +
            '<td><button type="button" class="btn tiny ghost" data-emp-new="' + escapeHtml(e.clientId) + '">Новый код</button></td></tr>';
        });
        html += '</tbody></table></div>';
        box2.innerHTML = html;
        box2.querySelectorAll('[data-emp-new]').forEach(function (b) { b.addEventListener('click', function () { empGenerate(b.getAttribute('data-emp-new'), ''); }); });
      } catch (e) { box2.innerHTML = '<div class="biz-hint">Не удалось загрузить сотрудников: ' + escapeHtml(e.message) + '</div>'; }
    }
    async function empGenerate(clientId, name) {
      try {
        const r = await bizFetch('/api/employees/code', { clientId: clientId || '', name: name || '' });
        if (!r || !r.ok) throw new Error((r && r.error) || 'Ошибка');
        showEmpCode(r, r.clientName);
        const crm2 = await bizFetch('/api/crm').catch(function () { return null; });
        if (crm2) { bizState.clients = crm2.clients || bizState.clients; bizState.deals = crm2.deals || bizState.deals; bizState.products = crm2.products || bizState.products; }
        const sel = document.getElementById('empClient'); if (sel) { const cur = sel.value; sel.innerHTML = '<option value="">— новый сотрудник (ввести имя) —</option>' + (bizState.clients || []).map(function (c) { return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + (c.level === 'employee' ? ' (сотрудник)' : '') + '</option>'; }).join(''); sel.value = r.clientId || cur; }
        loadEmployees();
        renderInboxRouting(); // обновит список чатов/клиентов, код останется в empCodeBox
        showEmpCode(r, r.clientName);
      } catch (e) { toast(e.message); }
    }
    const empGen = document.getElementById('empGen');
    if (empGen) empGen.addEventListener('click', function () { const sel = document.getElementById('empClient'); const nm = document.getElementById('empName'); empGenerate(sel ? sel.value : '', nm ? nm.value : ''); });
    loadEmployees();
  }
  function renderInboxList() {
    const list = document.getElementById('inboxList'); if (!list) return;
    const staff = !!bizState.inboxCanManage;
    let msgs = bizState.inbox.slice();
    if (staff && inboxAssigneeDraft) {
      const my = (bizState.routing && bizState.routing.me) || bizState.inboxMyKey;
      const target = inboxAssigneeDraft === '__me__' ? my : inboxAssigneeDraft;
      msgs = msgs.filter(function (m) { return m.assignee === target; });
    }
    const cnt = document.getElementById('inboxCount'); if (cnt) cnt.textContent = String(msgs.filter(function (m) { return m.status === 'new'; }).length || 0);
    if (!msgs.length) { list.innerHTML = '<div class="biz-empty">' + (inboxAssigneeDraft && staff ? 'Нет чатов у выбранного ответственного.' : 'Сообщений пока нет. Подключите Telegram-бота или добавьте письмо вручную / через вебхук.') + '</div>'; return; }
    let html = '';
    msgs.forEach(function (m) {
      const active = m.id === inboxActiveId;
      const ch = m.channel === 'telegram' ? 'Telegram' : (m.channel === 'email' ? 'Email' : (m.channel === 'vk' ? 'VK' : (m.channel === 'whatsapp' ? 'WhatsApp' : (m.channel === 'web' ? 'Сайт' : (m.channel === 'portal' ? 'Кабинет' : 'Внутр.')))));
      const chCls = (m.channel === 'telegram' || m.channel === 'vk') ? 'tg' : ((m.channel === 'email' || m.channel === 'whatsapp') ? 'email' : '');
      const c = bizClientName(m.clientId);
      const assigneeTag = m.assigneeName ? '<span class="biz-tag" title="Ответственный">👤 ' + escapeHtml(m.assigneeName) + '</span>' : '<span class="biz-tag" title="Ответственный">👤 не назначен</span>';
      html += '<button type="button" class="inbox-item' + (active ? ' active' : '') + '" data-msg="' + m.id + '">' +
        '<div class="ii-top"><span class="ii-from">' + (m.direction === 'out' ? '→ ' : '') + escapeHtml(m.from || 'Клиент') + '</span><span>' + bizFmtDate(m.ts) + '</span></div>' +
        '<div class="ii-subj">' + escapeHtml(m.subject || '(без темы)') + '</div>' +
        '<div class="ii-text">' + escapeHtml(String(m.text || '').slice(0, 120)) + '</div>' +
        '<div class="ii-badges"><span class="ch-badge ' + chCls + '">' + ch + '</span><span class="st-badge ' + (m.status || 'new') + '">' + (m.status === 'in_work' ? 'в работе' : (m.status === 'done' ? 'выполнено' : 'новое')) + '</span>' + (c ? '<span class="biz-tag">' + escapeHtml(c) + '</span>' : '') + (m.levelName ? bizLevelBadge(m.level) : '') + assigneeTag + '</div></button>';
    });
    list.innerHTML = html;
    list.querySelectorAll('[data-msg]').forEach(function (b) { b.addEventListener('click', function () { inboxActiveId = b.getAttribute('data-msg'); renderInboxList(); renderInboxDetail(); }); });
  }
  function renderInboxDetail() {
    const box = document.getElementById('inboxDetail'); if (!box) return;
    const m = inboxActiveId ? bizMsgById(inboxActiveId) : null;
    if (!m) { box.innerHTML = '<div class="biz-empty">Выберите сообщение слева</div>'; return; }
    const clientOpts = [['', '— не привязан —']].concat(bizState.clients.map(function (c) { return [c.id, c.name]; }));
    const dealOpts = [['', '— не привязана —']].concat(bizState.deals.map(function (d) { return [d.id, (d.number ? d.number + ' · ' : '') + d.title]; }));
    const ch = m.channel === 'telegram' ? 'Telegram' : (m.channel === 'email' ? 'Email' : (m.channel === 'vk' ? 'VK' : (m.channel === 'whatsapp' ? 'WhatsApp' : (m.channel === 'web' ? 'Сайт' : (m.channel === 'portal' ? 'Личный кабинет' : 'Внутреннее')))));
    let html = '<h3>' + escapeHtml(m.subject || '(без темы)') + '</h3>' +
      '<div class="id-meta">' + (m.direction === 'out' ? 'Исходящее' : 'Входящее') + ' · ' + ch + ' · <b>' + escapeHtml(m.from || 'Клиент') + '</b>' + (m.address ? ' · ' + escapeHtml(m.address) : '') + ' · ' + bizFmtDate(m.ts) + '</div>' +
      '<div class="biz-hint" style="margin:4px 0 8px">Уровень: ' + (m.levelName ? bizLevelBadge(m.level) : '—') + ' · Ответственный: ' + (m.assigneeName ? '<b>' + escapeHtml(m.assigneeName) + '</b>' : 'не назначен') + (m.routeSource === 'level' ? ' (по уровню клиента)' : (m.routeSource === 'chat' ? ' (закреплён за чатом)' : (m.routeSource === 'default' ? ' (по умолчанию)' : ''))) + '</div>' +
      '<div class="inbox-text">' + escapeHtml(m.text || '') + '</div>' +
      '<div class="inbox-link-row"><label>Клиент</label><select class="biz-select" id="msgClient">' + clientOpts.map(function (o) { return '<option value="' + escapeHtml(o[0]) + '"' + ((m.clientId || '') === o[0] ? ' selected' : '') + '>' + escapeHtml(o[1]) + '</option>'; }).join('') + '</select>' +
      '<label>Сделка</label><select class="biz-select" id="msgDeal">' + dealOpts.map(function (o) { return '<option value="' + escapeHtml(o[0]) + '"' + ((m.dealId || '') === o[0] ? ' selected' : '') + '>' + escapeHtml(o[1]) + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="btn tiny" id="msgDealNew">＋ Сделка</button>' +
      '<button type="button" class="btn tiny" id="msgAi">🤖 Задача ИИ</button>' +
      '<button type="button" class="btn tiny ghost" id="msgDel">✕</button></div>' +
      '<div class="biz-toolbar" style="margin-bottom:6px">' +
        '<button type="button" class="btn tiny ' + (m.status === 'new' ? 'primary' : 'ghost') + '" data-msg-status="new">Новое</button>' +
        '<button type="button" class="btn tiny ' + (m.status === 'in_work' ? 'primary' : 'ghost') + '" data-msg-status="in_work">В работе</button>' +
        '<button type="button" class="btn tiny ' + (m.status === 'done' ? 'primary' : 'ghost') + '" data-msg-status="done">Выполнено</button>' +
      '</div>' +
      '<div class="inbox-reply"><label class="biz-hint">Ответ' + (m.channel === 'telegram' ? ' (уйдёт в Telegram)' : (m.channel === 'email' ? ' (уйдёт на email через Resend или сохранится черновиком)' : (m.channel === 'vk' ? ' (уйдёт в VK)' : (m.channel === 'whatsapp' ? ' (уйдёт в WhatsApp)' : ' (появится в чате/кабинете клиента)')))) + '</label>' +
      '<textarea class="biz-textarea" id="inboxReplyText" placeholder="Текст ответа клиенту…"></textarea>' +
      '<button type="button" class="btn tiny primary" id="inboxReplyBtn">Отправить ответ</button></div>';
    box.innerHTML = html;
    const selC = document.getElementById('msgClient'); const selD = document.getElementById('msgDeal');
    async function updateMsg(patch) { try { const r = await bizFetch('/api/inbox/update', Object.assign({ id: m.id }, patch)); Object.assign(m, r.message || patch); renderInboxList(); } catch (e) { toast(e.message); } }
    if (selC) selC.addEventListener('change', function () { m.clientId = selC.value; updateMsg({ clientId: selC.value }); });
    if (selD) selD.addEventListener('change', function () { m.dealId = selD.value; updateMsg({ dealId: selD.value }); });
    box.querySelectorAll('[data-msg-status]').forEach(function (b) { b.addEventListener('click', function () { m.status = b.getAttribute('data-msg-status'); updateMsg({ status: m.status }).then(function () { renderInboxDetail(); }); }); });
    const del = document.getElementById('msgDel'); if (del) del.addEventListener('click', async function () { if (!window.confirm('Удалить сообщение?')) return; try { await bizFetch('/api/inbox/delete', { id: m.id }); bizState.inbox = bizState.inbox.filter(function (x) { return x.id !== m.id; }); inboxActiveId = null; renderInbox(); } catch (e) { toast(e.message); } });
    const newDeal = document.getElementById('msgDealNew'); if (newDeal) newDeal.addEventListener('click', async function () {
      try {
        let clientId = m.clientId;
        if (!clientId) {
          const body = { name: m.from || 'Клиент из входящих', email: (m.address && m.address.indexOf('@') > 0) ? m.address : '', phone: (m.address && m.address.indexOf('@') < 0 && m.channel === 'telegram') ? ('tg:' + m.address) : '', note: 'Создан из входящего: ' + (m.subject || '') };
          const cr = await bizFetch('/api/crm/client', body); bizState.clients = cr.clients || bizState.clients; clientId = cr.client ? cr.client.id : '';
        }
        const dr = await bizFetch('/api/crm/deal', { title: m.subject ? ('Заказ: ' + m.subject) : ('Заказ от ' + (m.from || 'клиента')), clientId: clientId, stage: 'new', note: String(m.text || '').slice(0, 800), source: m.channel || 'inbox', items: [] });
        bizState.deals.push(dr.deal);
        m.clientId = clientId; m.dealId = dr.deal.id;
        await bizFetch('/api/inbox/update', { id: m.id, clientId: clientId, dealId: dr.deal.id, status: 'in_work' }); m.status = 'in_work';
        renderInboxList(); renderInboxDetail(); toast('Сделка ' + dr.deal.number + ' создана — можно добавить товары во вкладке CRM');
      } catch (e) { toast(e.message); }
    });
    const ai = document.getElementById('msgAi'); if (ai) ai.addEventListener('click', function () { const chLabel = m.channel === 'telegram' ? 'Telegram' : (m.channel === 'email' ? 'email' : (m.channel === 'vk' ? 'VK' : (m.channel === 'whatsapp' ? 'WhatsApp' : (m.channel === 'portal' ? 'личный кабинет' : 'чат на сайте')))); openTaskForm('Ответить клиенту: ' + (m.from || 'клиент'), 'ID сообщения: ' + m.id + '\nКанал: ' + m.channel + ' (' + chLabel + ')\nКлиент: ' + (m.from || '') + ' (' + (m.address || '') + ')\nТема: ' + (m.subject || '') + '\nСообщение: ' + String(m.text || '').slice(0, 2000) + '\n\nЗадача: ответить клиенту в этом же канале (' + chLabel + '), используя инструмент inbox_reply с ID сообщения и текстом ответа. Не создавай письмо email_draft.'); });
    const replyBtn = document.getElementById('inboxReplyBtn'); if (replyBtn) replyBtn.addEventListener('click', async function () {
      const ta = document.getElementById('inboxReplyText'); const txt = ta ? ta.value.trim() : ''; if (!txt) { toast('Напишите текст ответа'); return; }
      try { const r = await bizFetch('/api/inbox/reply', { id: m.id, text: txt }); toast(r.note || 'Ответ отправлен'); m.status = 'in_work'; const d2 = await bizFetch('/api/inbox'); bizState.inbox = d2.messages || []; renderInboxList(); renderInboxDetail(); } catch (e) { toast(e.message); }
    });
  }
  function renderInboxSettings() {
    const box = document.getElementById('inboxSettings'); if (!box) return;
    box.hidden = !inboxSettingsOpen;
    if (!inboxSettingsOpen) return;
    const ig = bizState.integrations || {};
    const tg = ig.telegram || {}; const vk = ig.vk || {}; const wa = ig.whatsapp || {}; const edo = ig.edo || {};
    const webhook = location.origin + '/api/inbox/ingest?token=' + (ig.inboxToken || '');
    const widgetCode = '<script src="' + location.origin + '/chat-widget.js" data-token="' + (ig.widgetToken || '') + '"><\/script>';
    const portalLink = location.origin + '/portal.html';
    const tgOn = !!(tg.enabled && tg.hasToken);
    box.innerHTML =
      '<div class="conn-head"><h3>Подключения</h3><div class="biz-hint">Выберите, откуда клиенты будут вам писать. Все сообщения попадают в одно окно «Входящие».</div></div>' +
      '<div class="conn-card"><div class="conn-title"><span class="conn-ico">✈️</span><b>Telegram-бот</b>' + (tgOn ? '<span class="st-badge done">работает' + (tg.username ? ' · @' + escapeHtml(tg.username) : '') + '</span>' : '<span class="st-badge">не подключён</span>') + '</div>' +
      (tgOn
        ? '<div class="biz-hint">Клиенты пишут боту' + (tg.username ? ' <b>@' + escapeHtml(tg.username) + '</b>' : '') + ' в Telegram — сообщения появляются во «Входящих». Ответьте здесь — клиент получит ответ в Telegram.</div>' +
          (tg.lastError ? '<div class="conn-warn">⚠ ' + escapeHtml(tg.lastError) + '</div>' : '') +
          (tg.username ? '<div class="tg-link-row"><a class="tg-link" href="https://t.me/' + encodeURIComponent(tg.username) + '" target="_blank" rel="noopener">' + TG_LINK_ICON + 'Открыть Telegram-бота</a></div>' : '') +
          '<div class="row"><button type="button" class="btn tiny" id="inbTgTest">Проверить связь</button><button type="button" class="btn tiny ghost" id="inbTgOff">Отключить</button></div>'
        : '<div class="biz-hint">Клиенты смогут писать вам в Telegram. Сообщения появятся здесь, ответы уйдут им в мессенджер.</div>' +
          '<ol class="conn-steps"><li>В Telegram откройте <b>@BotFather</b> и отправьте <code>/newbot</code>.</li><li>Придумайте имя бота и скопируйте <b>токен</b> (строка вида 123456:ABC…).</li><li>Вставьте токен сюда и нажмите «Включить бота».</li></ol>' +
          '<div class="row"><input type="password" class="biz-input" id="inbTgToken" placeholder="Вставьте токен бота сюда"><button type="button" class="btn primary" id="inbTgSave">Включить бота</button></div>') +
      '</div>' +
      '<div class="conn-card"><div class="conn-title"><span class="conn-ico">💬</span><b>Чат на вашем сайте</b><span class="st-badge done">готов</span></div>' +
      '<div class="biz-hint">На сайте появится кнопка чата. Посетитель пишет — сообщение приходит сюда, ваш ответ появляется у него в чате.</div>' +
      '<div class="row"><button type="button" class="btn tiny primary" id="inbCopyWidget">Скопировать код для сайта</button><a class="btn tiny ghost" href="widget-demo.html" target="_blank">Посмотреть пример</a></div>' +
      '<div class="biz-hint">Передайте код веб-мастеру или вставьте в конец сайта перед <code>&lt;/body&gt;</code>:<br><code class="conn-code">' + escapeHtml(widgetCode) + '</code></div></div>' +
      '<div class="conn-card"><div class="conn-title"><span class="conn-ico">✉️</span><b>Письма от клиентов</b><span class="st-badge' + (ig.emailReady ? ' done' : '') + '">' + (ig.emailReady ? 'отправка работает' : 'отправка — черновик') + '</span></div>' +
      '<div class="biz-hint">Входящие письма можно пересылать сюда автоматически. Скопируйте адрес и попросите администратора или веб-мастера настроить пересылку писем на него (подойдут также Zapier, Make, n8n).</div>' +
      '<div class="row"><button type="button" class="btn tiny" id="inbCopyHook">Скопировать адрес для писем</button></div></div>' +
      '<div class="conn-card"><div class="conn-title"><span class="conn-ico">👤</span><b>Личный кабинет покупателя</b><span class="st-badge done">готов</span></div>' +
      '<div class="biz-hint">Клиент входит по своему email и коду, видит заказы, документы и пишет вам. Сообщения из кабинета приходят во «Входящие».</div>' +
      '<div class="row"><a class="btn tiny primary" href="portal.html" target="_blank">Открыть кабинет</a><button type="button" class="btn tiny" id="inbCopyPortal">Скопировать ссылку на кабинет</button></div></div>' +
      '<div class="conn-card"><div class="conn-title"><span class="conn-ico">🤖</span><b>ИИ-автоответы на входящие</b>' + ((ig.autoReply && ig.autoReply.enabled) ? '<span class="st-badge done">включены</span>' : '<span class="st-badge">выключены</span>') + '</div>' +
      '<div class="biz-hint">Агент сам определяет, откуда сообщение — Telegram, почта, ВКонтакте, WhatsApp, чат на сайте или личный кабинет — и отвечает в тот же канал. Без подключённой модели ответ будет вежливым шаблоном; с моделью — по смыслу сообщения.</div>' +
      '<label style="display:flex;gap:6px;align-items:center;font-size:12px;margin:7px 0"><input type="checkbox" id="arOn"' + ((ig.autoReply && ig.autoReply.enabled) ? ' checked' : '') + '> отвечать автоматически на новые входящие сообщения</label>' +
      '<label style="display:flex;gap:6px;align-items:center;font-size:12px;margin:7px 0"><input type="checkbox" id="arAuto"' + ((ig.autoReply && ig.autoReply.autoApprove) ? ' checked' : '') + '> отправлять сразу, без подтверждения «Разрешить»</label>' +
      '<div class="row"><button type="button" class="btn tiny primary" id="arSave">Сохранить автоответы</button></div>' +
      '<div class="biz-hint">Автоответы создают задачу в «Задачах» и отвечают через inbox_reply в тот же канал. Без галочки «отправлять сразу» задача ждёт вашего «Разрешить» в «Задачах». Письма уходят через Resend (без ключа сохраняются черновиком).</div></div>' +
      '<details class="biz-adv"><summary>Для специалиста: ВКонтакте, WhatsApp, ЭДО и почтовый вебхук</summary>' +
      '<div class="biz-hint" style="margin-bottom:8px">Эти подключения нужны, если вы уже пользуетесь ВКонтакте, WhatsApp Business или ЭДО. Обычно их настраивает администратор или интегратор.</div>' +
      '<div class="row"><b>ВКонтакте (сообщество)</b> ' + (vk.enabled && vk.hasToken ? '<span class="st-badge done">подключён' + (vk.groupId ? ' · группа ' + escapeHtml(vk.groupId) : '') + '</span>' : '<span class="st-badge">не подключён</span>') + '</div>' +
      '<div class="row"><input type="password" class="biz-input" id="inbVkToken" placeholder="' + (vk.hasToken ? 'Ключ сообщества сохранён — вставьте новый для замены' : 'Ключ доступа сообщества (права: сообщения)') + '"><input type="text" class="biz-input" id="inbVkGroup" placeholder="ID сообщества (число)" value="' + escapeHtml(vk.groupId || '') + '" style="flex:0 1 170px;min-width:120px"><label style="display:flex;gap:5px;align-items:center;font-size:11.5px"><input type="checkbox" id="inbVkOn"' + (vk.enabled ? ' checked' : '') + '> включить</label><button type="button" class="btn tiny primary" id="inbVkSave">Сохранить</button></div>' +
      '<div class="biz-hint">Сообщество ВК → Управление → Дополнительные настройки → Работа с API → ключ доступа. Сервер сам забирает входящие через Long Poll; ответы уходят в VK.</div>' +
      '<hr class="biz-sep">' +
      '<div class="row"><b>WhatsApp (Cloud API)</b> ' + (wa.enabled && wa.hasToken ? '<span class="st-badge done">подключён</span>' : '<span class="st-badge">не подключён</span>') + '</div>' +
      '<div class="row"><input type="password" class="biz-input" id="inbWaToken" placeholder="' + (wa.hasToken ? 'Токен Meta сохранён' : 'Постоянный токен Meta (WhatsApp)') + '"><input type="text" class="biz-input" id="inbWaPhone" placeholder="Phone number ID" value="' + escapeHtml(wa.phoneId || '') + '" style="flex:0 1 180px;min-width:130px"><input type="text" class="biz-input" id="inbWaVerify" placeholder="Verify token (для вебхука)" value="' + escapeHtml(wa.verifyToken || '') + '" style="flex:0 1 180px;min-width:130px"><label style="display:flex;gap:5px;align-items:center;font-size:11.5px"><input type="checkbox" id="inbWaOn"' + (wa.enabled ? ' checked' : '') + '> включить</label><button type="button" class="btn tiny primary" id="inbWaSave">Сохранить</button></div>' +
      '<div class="biz-hint">В Meta for Developers создайте приложение WhatsApp, укажите вебхук <code>' + escapeHtml(location.origin + '/api/inbox/whatsapp') + '</code> и тот же Verify token.</div>' +
      '<hr class="biz-sep">' +
      '<div class="row"><b>ЭДО (Диадок / СБИС / шлюз)</b> ' + (edo.url ? '<span class="st-badge done">URL задан</span>' : '<span class="st-badge">не настроен</span>') + '</div>' +
      '<div class="row"><input type="text" class="biz-input" id="inbEdoUrl" placeholder="URL приёмника ЭДО (вебхук)" value="' + escapeHtml(edo.url || '') + '"><input type="password" class="biz-input" id="inbEdoToken" placeholder="' + (edo.hasToken ? 'Токен сохранён' : 'Токен (Bearer), если нужен') + '" style="flex:0 1 220px"><input type="text" class="biz-input" id="inbEdoName" placeholder="Название (напр. Диадок)" value="' + escapeHtml(edo.name || '') + '" style="flex:0 1 150px;min-width:110px"><button type="button" class="btn tiny primary" id="inbEdoSave">Сохранить</button></div>' +
      '<div class="biz-hint">Кнопка «ЭДО» в документе отправляет его POST-запросом (JSON) на этот URL.</div>' +
      '<hr class="biz-sep">' +
      '<div class="row"><b>Почтовый вебхук</b><code>' + escapeHtml(webhook) + '</code><button type="button" class="btn tiny" id="inbCopyHook2">Копировать</button></div>' +
      '<div class="biz-hint">POST JSON <code>{"from":"…","subject":"…","text":"…","address":"email@клиента"}</code> на этот адрес.</div>' +
      '</details>';
    const sv = function (id, fn) { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    const copy = function (text, msg) { try { navigator.clipboard.writeText(text); toast(msg); } catch (e) { toast('Скопируйте вручную'); } };
    const save = async function (body, msg) { try { const r = await bizFetch('/api/inbox/settings', body); bizState.integrations = r.integrations || bizState.integrations; toast(msg); renderInboxSettings(); } catch (e) { toast(e.message); } };
    sv('inbTgSave', async function () {
      const tok = ((document.getElementById('inbTgToken') || {}).value || '').trim();
      if (!tok) { toast('Вставьте токен бота из Telegram'); return; }
      try {
        const r = await bizFetch('/api/inbox/settings', { telegramToken: tok, telegramEnabled: true });
        bizState.integrations = r.integrations || bizState.integrations;
        const chk = r.telegramCheck || {};
        if (chk.ok) toast('Бот включён' + (chk.username ? ': @' + chk.username : '') + ' — напишите ему в Telegram для проверки');
        else toast('Бот сохранён, но связи с Telegram нет: ' + (chk.error || 'проверьте токен и VPN'));
        renderInboxSettings();
      } catch (e) { toast(e.message); }
    });
    sv('arSave', async function () {
      const body = { autoReplyEnabled: !!((document.getElementById('arOn') || {}).checked), autoReplyAutoApprove: !!((document.getElementById('arAuto') || {}).checked) };
      try {
        const r = await bizFetch('/api/inbox/settings', body);
        bizState.integrations = r.integrations || bizState.integrations;
        toast(body.autoReplyEnabled ? ('ИИ-автоответы включены' + (body.autoReplyAutoApprove ? ' — отвечает сразу' : ' — с подтверждением «Разрешить»')) : 'ИИ-автоответы выключены');
        renderInboxSettings();
      } catch (e) { toast(e.message); }
    });
    sv('inbTgTest', async function () {
      try {
        const r = await bizFetch('/api/inbox/telegram/test', {});
        bizState.integrations = r.integrations || bizState.integrations;
        toast(r.ok ? ('Связь с Telegram есть' + (r.username ? ': @' + r.username : '')) : ('Нет связи: ' + (r.error || 'ошибка')));
        renderInboxSettings();
      } catch (e) { toast(e.message); }
    });
    sv('inbTgOff', function () { save({ telegramEnabled: false }, 'Telegram-бот отключён'); });
    sv('inbVkSave', function () { const tok = (document.getElementById('inbVkToken') || {}).value || ''; const body = { vkEnabled: !!((document.getElementById('inbVkOn') || {}).checked), vkGroupId: ((document.getElementById('inbVkGroup') || {}).value || '').trim() }; if (tok.trim()) body.vkToken = tok.trim(); save(body, 'VK: сохранено'); });
    sv('inbWaSave', function () { const tok = (document.getElementById('inbWaToken') || {}).value || ''; const body = { waEnabled: !!((document.getElementById('inbWaOn') || {}).checked), waPhoneId: ((document.getElementById('inbWaPhone') || {}).value || '').trim(), waVerifyToken: ((document.getElementById('inbWaVerify') || {}).value || '').trim() }; if (tok.trim()) body.waToken = tok.trim(); save(body, 'WhatsApp: сохранено'); });
    sv('inbEdoSave', function () { const tok = (document.getElementById('inbEdoToken') || {}).value || ''; const body = { edoUrl: ((document.getElementById('inbEdoUrl') || {}).value || '').trim(), edoName: ((document.getElementById('inbEdoName') || {}).value || '').trim() }; if (tok.trim()) body.edoToken = tok.trim(); save(body, 'ЭДО: сохранено'); });
    sv('inbCopyHook', function () { copy(webhook, 'Адрес для пересылки писем скопирован'); });
    sv('inbCopyHook2', function () { copy(webhook, 'Адрес скопирован'); });
    sv('inbCopyWidget', function () { copy(widgetCode, 'Код для сайта скопирован — передайте веб-мастеру'); });
    sv('inbCopyPortal', function () { copy(portalLink, 'Ссылка на личный кабинет скопирована'); });
  }
  function openInboxManualForm() {
    const html = fsel('Канал', 'channel', [['email', 'Email'], ['telegram', 'Telegram'], ['web', 'Сайт / форма'], ['internal', 'Внутреннее']], 'email') +
      fsel('Направление', 'direction', [['in', 'Входящее (от клиента)'], ['out', 'Исходящее (от компании)']], 'in') +
      '<div class="grid2">' + fld('От кого', 'from', '') + fld('Email / chat_id', 'address', '') + '</div>' + fld('Тема', 'subject', '') + fta('Текст сообщения', 'text', '');
    openTradeModal('Добавить сообщение', html, [
      { label: 'Отмена', cls: 'ghost', handler: closeTradeModal },
      { label: 'Добавить', cls: 'primary', handler: async function () {
        try {
          const r = await bizFetch('/api/inbox/manual', { channel: modalField('channel'), direction: modalField('direction'), from: modalField('from'), address: modalField('address'), subject: modalField('subject'), text: modalField('text') });
          closeTradeModal(); const d2 = await bizFetch('/api/inbox'); bizState.inbox = d2.messages || []; inboxActiveId = r.message ? r.message.id : inboxActiveId; renderInbox(); toast('Сообщение добавлено');
        } catch (e) { toast(e.message); }
      } }
    ]);
  }

  // ---------------- привязки и загрузка
  function initBiz() {
    if (bizInited) return; bizInited = true;
    const on = function (id, ev, fn) { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    const m = document.getElementById('tradeModal');
    if (m) m.addEventListener('click', function (ev) { if (ev.target === m) closeTradeModal(); });
    on('tradeClose', 'click', closeTradeModal);
    on('crmNewClient', 'click', function () { openClientForm(null); });
    on('crmNewDeal', 'click', function () { openDealForm(null); });
    on('crmNewProduct', 'click', function () { openProductForm(null); });
    on('crmRefresh', 'click', function () { loadBiz().then(renderCrm).catch(bizShowError); });
    on('crmImport', 'click', openImportExport);
    on('crmSearch', 'input', function (ev) { bizQuery = ev.target.value || ''; renderCrm(); });
    const st = document.getElementById('crmSubtabs');
    if (st) st.addEventListener('click', function (ev) { const b = ev.target && ev.target.closest ? ev.target.closest('button[data-crmtab]') : null; if (!b) return; bizTab = b.getAttribute('data-crmtab'); bizQuery = ''; const q = document.getElementById('crmSearch'); if (q) q.value = ''; renderCrm(); const body = document.getElementById('crmBody'); if (body) { body.classList.remove('ui-swap-in'); void body.offsetWidth; body.classList.add('ui-swap-in'); setTimeout(function () { body.classList.remove('ui-swap-in'); }, 300); } });
    on('docNew', 'click', function () { openDocCreate(''); });
    on('docCompany', 'click', openCompanyForm);
    on('docRefresh', 'click', function () { loadBiz().then(renderDocs).catch(bizShowError); });
    on('inboxNewMsg', 'click', openInboxManualForm);
    on('inboxRefresh', 'click', function () { loadBiz().then(renderInbox).catch(bizShowError); });
    on('inboxSettingsBtn', 'click', function () { inboxSettingsOpen = !inboxSettingsOpen; if (inboxSettingsOpen) { loadBiz().then(function () { renderInboxSettings(); }).catch(bizShowError); } else renderInboxSettings(); });
    on('inboxRoutingBtn', 'click', function () { inboxRoutingOpen = !inboxRoutingOpen; if (inboxRoutingOpen) { inboxRoutingDraft = null; loadBiz().then(function () { renderInboxRouting(); }).catch(bizShowError); } else renderInboxRouting(); populateInboxControls(); });
    on('inboxAssigneeFilter', 'change', function () { inboxAssigneeDraft = this.value || ''; renderInboxList(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { const mm = document.getElementById('tradeModal'); if (mm && !mm.hidden) closeTradeModal(); } });
  }


  // ------------------------------------------------------------------ первый вход: всплывающие подсказки
  let tourSteps = [];
  let tourIndex = 0;
  let tourKey = '';
  let tourActive = false;

  function tourFindTarget(sel) {
    if (!sel) return null;
    let el = null;
    try { el = document.querySelector(sel); } catch (e) { el = null; }
    if (!el) return null;
    const cs = window.getComputedStyle ? getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return null;
    if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
    return el;
  }

  function tourPlace() {
    const card = document.getElementById('tourCard');
    const spot = document.getElementById('tourSpot');
    if (!card || !spot || !tourSteps[tourIndex]) return;
    const step = tourSteps[tourIndex];
    const target = step.sel ? tourFindTarget(step.sel) : null;
    const vw = window.innerWidth, vh = window.innerHeight;
    if (target) {
      const r = target.getBoundingClientRect();
      const pad = 8;
      spot.hidden = false;
      spot.style.left = Math.max(2, r.left - pad) + 'px';
      spot.style.top = Math.max(2, r.top - pad) + 'px';
      spot.style.width = Math.min(vw - 4, r.width + pad * 2) + 'px';
      spot.style.height = Math.min(vh - 4, r.height + pad * 2) + 'px';
      const cw = card.offsetWidth || 360;
      const ch = card.offsetHeight || 190;
      let left = Math.min(vw - cw - 12, Math.max(12, r.left + r.width / 2 - cw / 2));
      let top = r.bottom + 18;
      if (top + ch > vh - 12) top = r.top - ch - 18;
      if (top < 12) top = Math.min(vh - ch - 12, Math.max(12, r.bottom + 18));
      card.style.left = left + 'px';
      card.style.top = top + 'px';
    } else {
      spot.hidden = true;
      const cw = card.offsetWidth || 360;
      const ch = card.offsetHeight || 190;
      card.style.left = Math.max(12, (vw - cw) / 2) + 'px';
      card.style.top = Math.max(12, (vh - ch) / 2) + 'px';
    }
  }

  function tourRender() {
    const step = tourSteps[tourIndex];
    if (!step) return;
    const stepEl = document.getElementById('tourStep');
    const titleEl = document.getElementById('tourTitle');
    const textEl = document.getElementById('tourText');
    const nextEl = document.getElementById('tourNext');
    const prevEl = document.getElementById('tourPrev');
    if (stepEl) stepEl.textContent = 'Шаг ' + (tourIndex + 1) + ' из ' + tourSteps.length;
    if (titleEl) titleEl.textContent = step.title || '';
    if (textEl) textEl.textContent = step.text || '';
    if (nextEl) nextEl.textContent = tourIndex >= tourSteps.length - 1 ? 'Понятно' : 'Далее';
    if (prevEl) prevEl.hidden = tourIndex === 0;
    tourPlace();
    requestAnimationFrame(tourPlace);
  }

  function tourFinish() {
    tourActive = false;
    const root = document.getElementById('tour');
    if (root) root.hidden = true;
    try { if (tourKey) localStorage.setItem(tourKey, '1'); } catch (e) { /* ignore */ }
    document.removeEventListener('keydown', tourOnKey, true);
    window.removeEventListener('resize', tourOnResize);
  }

  function tourGo(delta) {
    if (!tourActive) return;
    const next = tourIndex + delta;
    if (next < 0) return;
    if (next >= tourSteps.length) { tourFinish(); return; }
    tourIndex = next;
    tourRender();
  }

  function tourOnKey(ev) {
    if (!tourActive) return;
    if (ev.key === 'Escape') { ev.preventDefault(); tourFinish(); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); tourGo(1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); tourGo(-1); }
  }

  function tourOnResize() { if (tourActive) tourPlace(); }

  function startTour(steps) {
    if (!Array.isArray(steps) || !steps.length) return;
    const root = document.getElementById('tour');
    if (!root) return;
    tourSteps = steps;
    tourIndex = 0;
    tourActive = true;
    root.hidden = false;
    document.addEventListener('keydown', tourOnKey, true);
    window.addEventListener('resize', tourOnResize);
    const close = document.getElementById('tourClose'); if (close && !close.dataset.bound) { close.dataset.bound = '1'; close.addEventListener('click', tourFinish); }
    const skip = document.getElementById('tourSkip'); if (skip && !skip.dataset.bound) { skip.dataset.bound = '1'; skip.addEventListener('click', tourFinish); }
    const next = document.getElementById('tourNext'); if (next && !next.dataset.bound) { next.dataset.bound = '1'; next.addEventListener('click', function () { tourGo(1); }); }
    const prev = document.getElementById('tourPrev'); if (prev && !prev.dataset.bound) { prev.dataset.bound = '1'; prev.addEventListener('click', function () { tourGo(-1); }); }
    tourRender();
  }

  function initOnboarding() {
    const old = document.getElementById('onboardModal');
    if (old) old.hidden = true;
    if (!session || session.guest) return;
    const u = currentUser();
    if (!u) return;
    tourKey = 'airoom.tour.v2.' + (u.email || u.phone || 'user');
    try { if (localStorage.getItem(tourKey) === '1') return; } catch (e) { /* ignore */ }
    const plan = currentPlan();
    const steps = [
      { sel: '#panel', title: 'Это ваш AI-офис', text: 'Слева — команда: агенты, их активность и чаты. Нажмите на сотрудника или на его компьютер, чтобы открыть чат или посмотреть, чем он занят.' },
      { sel: '.tabs-menu .menu-group[data-group="team"] .menu-main', title: 'Команда и задачи', text: 'В меню «Команда» — сотрудники, задачи и отчёты. Опишите задачу — агенты выполнят её по шагам.' },
      { sel: '.tabs-menu .menu-group[data-group="sales"] .menu-main', title: 'Продажи и клиенты', text: plan.beta ? 'CRM, входящие и документы. В демо-версии база чистая — здесь будут только ваши клиенты, заказы и сообщения.' : 'CRM, входящие сообщения и документы. Все обращения клиентов из Telegram, чата на сайте и почты попадают сюда.' },
      { sel: '#controls', title: 'Управление офисом', text: 'Переключайте комнаты, ставьте паузу, включайте подписи и меняйте дизайн. Нажмите на экран компьютера в 3D — откроется окно агента.' },
      { sel: '.tabs-menu .menu-group[data-group="account"] .menu-main', title: 'Кабинет, Telegram и обратная связь', text: 'В профиле — Telegram Guard, размер команды, а также «Обратная связь»: напишите, что ещё хотелось бы видеть в проекте.' },
      { sel: '', title: plan.beta ? (plan.trialEndsAt ? 'Пробный доступ — 3 дня' : 'Демо-доступ') : 'Полный доступ владельца', text: plan.beta ? (plan.trialEndsAt ? 'Вам доступны до 3 агентов, один офис, Telegram Guard и все основные функции. Через 3 дня после регистрации пробный доступ закроется.' : 'Вам доступны до 3 агентов, один офис, Telegram Guard и все основные функции.') : 'У вас полная версия: 8 агентов, все офисы, тим-лид, Telegram Guard и админ-панель в «Кабинет → Админ».' }
    ];
    tourSteps = steps;
    setTimeout(function () { try { if (!document.getElementById('tour').hidden) return; startTour(steps); } catch (e) { /* ignore */ } }, 900);
  }

  const CITY_WEATHER_KEY = 'airoom.city.weather';
  const CITY_AUTO_KEY = 'airoom.city.auto';

  function cityAutoWanted() { try { return localStorage.getItem(CITY_AUTO_KEY) === '1'; } catch (e) { return false; } }
  function syncCityAuto() {
    if (cityAutoTimer) { clearInterval(cityAutoTimer); cityAutoTimer = null; }
    const btn = document.querySelector('#cityTools [data-tool="auto"]');
    const on = cityAutoWanted();
    if (btn) btn.classList.toggle('active', on);
    if (on && view === 'city') {
      const order = ['day', 'golden', 'dusk', 'night'];
      cityAutoTimer = setInterval(function () {
        const cur = cityPresetName();
        const next = order[(order.indexOf(cur) + 1) % order.length];
        applyCityPreset(next);
      }, 16000);
    }
  }
  function cityWeatherName() { return 'clear'; }
  function applyCityWeather() {
    // v73: погода отключена — всегда ясно
    cityWeather = 'clear';
    try { localStorage.removeItem(CITY_WEATHER_KEY); } catch (e) {}
    if (window.AIRoomCity && AIRoomCity.setWeather) { try { AIRoomCity.setWeather('clear'); } catch (e) {} }
  }
  function hideCityHover() {
    const card = document.getElementById('cityHover');
    if (card) card.hidden = true;
  }
  function initCityTools() {
    const tools = document.getElementById('cityTools');
    if (tools) {
      tools.addEventListener('click', function (ev) {
        const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
        if (!b) return;
        const tool = b.getAttribute('data-tool');
        const viewName = b.getAttribute('data-view');
        if (viewName) {
          if (cityTourOn) { cityTourOn = false; const tb = tools.querySelector('[data-tool="tour"]'); if (tb) tb.classList.remove('active'); if (window.AIRoomCity && AIRoomCity.setTour) AIRoomCity.setTour(false); }
          if (window.AIRoomCity && AIRoomCity.setViewPreset) { try { AIRoomCity.setViewPreset(viewName); } catch (e) {} }
          Array.prototype.forEach.call(tools.querySelectorAll('button[data-view]'), function (x) { x.classList.toggle('active', x === b); });
          return;
        }
        if (tool === 'logo') { const li = document.getElementById('logoInput'); if (li) li.click(); return; }
        if (tool === 'pano') { downloadPanorama(); return; }
        if (tool === 'fireworks') { if (window.AIRoomCity && AIRoomCity.fireworks) { try { AIRoomCity.fireworks(4); } catch (e) { /* ignore */ } } toast('Салют!'); return; }
        if (tool === 'season') { cycleCitySeason(); return; }
        if (tool === 'clock') { toggleCityClock(); return; }
        if (tool === 'scenario') { if (guideRunning) stopScenario(); else runScenario(); return; }
        if (tool === 'poll') { togglePollPanel(); return; }
        if (tool === 'quality') { cycleCityQuality(); return; }
        if (tool === 'kiosk') { enterKiosk(); return; }
        if (tool === 'questions') { toggleQaPanel(); return; }
        if (tool === 'tour') {
          cityTourOn = !cityTourOn;
          b.classList.toggle('active', cityTourOn);
          if (window.AIRoomCity && AIRoomCity.setTour) { try { AIRoomCity.setTour(cityTourOn); } catch (e) {} }
          Array.prototype.forEach.call(tools.querySelectorAll('button[data-view]'), function (x) { x.classList.toggle('active', false); });
          return;
        }
        if (tool === 'auto') {
          try { localStorage.setItem(CITY_AUTO_KEY, cityAutoWanted() ? '0' : '1'); } catch (e) {}
          syncCityAuto();
          toast(cityAutoWanted() ? 'Авто-смена времени суток: вкл' : 'Авто-смена: выкл');
          return;
        }
        if (tool === 'sound') {
          cityAmbOn = !cityAmbOn;
          let ok = false;
          if (window.AIRoomCity && AIRoomCity.setAmbient) { try { ok = AIRoomCity.setAmbient(cityAmbOn); } catch (e) { ok = false; } }
          if (cityAmbOn && !ok) { cityAmbOn = false; toast('Звук недоступен в этом браузере'); }
          b.classList.toggle('active', cityAmbOn);
          return;
        }
        if (tool === 'shot') {
          try {
            const url = window.AIRoomCity && AIRoomCity.snapshot ? AIRoomCity.snapshot() : '';
            if (!url) { toast('Не удалось сделать снимок'); return; }
            const a = document.createElement('a');
            a.href = url; a.download = 'ai-ofis-3d-gorod.png';
            document.body.appendChild(a); a.click(); a.remove();
            toast('Снимок сохранён');
          } catch (e) { toast('Не удалось сделать снимок'); }
          return;
        }
        if (tool === 'video') {
          if (!window.AIRoomCity || !AIRoomCity.exportVideo) { toast('Видео недоступно'); return; }
          toast('Запись видео 8 секунд — не переключайте вкладку');
          b.classList.add('active');
          AIRoomCity.exportVideo(8000).then(function (blob) {
            b.classList.remove('active');
            if (!blob || blob.size < 2000) { toast('Видео не записалось в этом браузере — откройте в Chrome/Edge на обычном экране'); return; }
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'ai-ofis-3d-gorod.webm';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 6000);
            toast('Видео сохранено (webm)');
          }).catch(function () { b.classList.remove('active'); toast('Видео недоступно в этом браузере'); });
          return;
        }
      });
    }
    if (window.AIRoomCity && AIRoomCity.onHover) {
      AIRoomCity.onHover(function (id) {
        const card = document.getElementById('cityHover');
        if (!card) return;
        if (!id) { card.hidden = true; return; }
        const o = offices.find(function (x) { return x.id === id; });
        if (!o) { card.hidden = true; return; }
        const bn = buildingNameFor(o);
        card.innerHTML = '<b>' + escapeHtml(bn || o.name) + '</b><span>' + (o.size || 0) + ' агентов · ' + (bn ? 'офис «' + escapeHtml(o.name) + '» · ' : '') + 'нажмите, чтобы войти</span>';
        card.hidden = false;
      });
    }
    try { bindCityExtras(); } catch (e) { console.warn('city extras', e); }
    renderCityPresets();
    applyCityWeather();
    syncCityAuto();
  }

  function initCityPresets() {
    const box = document.getElementById('cityPresets');
    if (box) {
      box.addEventListener('click', function (ev) {
        const b = ev.target && ev.target.closest ? ev.target.closest('button[data-preset]') : null;
        if (b) applyCityPreset(b.getAttribute('data-preset'));
      });
    }
    try { initCityTools(); } catch (e) { console.warn('city tools', e); }
  }
  function initPixel() {
    // Пиксельный режим убран из панели: принудительно выключаем его для всех,
    // в том числе если он был сохранён в localStorage раньше.
    try { localStorage.removeItem('airoom.pixel'); } catch (e) {}
    if (window.AIRoom && AIRoom.setPixelMode) {
      try { AIRoom.setPixelMode(false); } catch (e) {}
    }
  }

  function initNight() {
    applyNight();
    try { initCityPresets(); } catch (e) {}
  }
  // ------------------------------------------------------------- model client
  const MODEL_KEY = 'airoom.model';
  function normalizeModelCfg(raw) {
    const cfg = raw && typeof raw === 'object' ? raw : {};
    if (cfg.provider) return {
      provider: cfg.provider, key: cfg.key || '', model: cfg.model || '',
      baseUrl: cfg.baseUrl || '', folder: cfg.folder || '', secondaryKey: cfg.secondaryKey || ''
    };
    return { provider: 'deepseek', key: cfg.key || '', model: cfg.model || 'deepseek-chat', baseUrl: '', folder: '', secondaryKey: '' };
  }
  let modelCfg = normalizeModelCfg(store.get(MODEL_KEY, {}));
  let serverOk = false;
  let serverHasEnvKey = false;
  let serverFeatures = [];
  let serverVersion = '';

  function updateModelDot() {
    const dot = $('#modelDot');
    if (!dot) return;
    dot.className = 'mdot' + (serverOk && (serverHasEnvKey || modelCfg.key) ? ' ok' : (serverOk ? '' : ' err'));
    dot.title = !serverOk
      ? 'Сервер не запущен: node server.js'
      : (serverHasEnvKey || modelCfg.key ? 'Модель подключена' : 'Нужен API-ключ');
  }

  async function probeServer() {
    try {
      const r = await fetch('/api/status', { cache: 'no-store' });
      if (!r.ok) throw new Error('status ' + r.status);
      const j = await r.json();
      serverOk = true;
      serverHasEnvKey = Boolean(j.hasEnvKey);
      serverFeatures = Array.isArray(j.features) ? j.features : [];
      serverVersion = String(j.version || '');
    } catch (e) {
      serverOk = false;
      serverHasEnvKey = false;
      serverFeatures = [];
      serverVersion = '';
    }
    updateServerFeaturesLine();
    demoMode = !serverOk;
    document.body.classList.toggle('demo-mode', demoMode);
    updateModelDot();
    try {
      if (typeof applyPlan === 'function') applyPlan();
    } catch (e) { /* интерфейс ещё не готов */ }
    return serverOk;
  }

  function updateServerFeaturesLine() {
    const el = document.getElementById('server-features');
    if (!el) return;
    if (!serverOk) { el.textContent = 'Сервер не запущен — задачи и автоматизации не работают.'; el.className = 'hint-sm err'; return; }
    const hasUrls = serverFeatures.indexOf('urls') !== -1;
    const isFresh = hasUrls && !!serverVersion;
    el.textContent = isFresh
      ? 'Сервер обновлён (сборка ' + serverVersion + '): ссылки на сайты, повторные попытки и автоматизации доступны.'
      : (hasUrls
        ? 'Сервер старой сборки — закройте все окна node server.js и запустите заново, иначе исправления не применятся.'
        : 'Сервер старой версии — закройте окно node server.js и запустите заново.');
    el.className = 'hint-sm' + (isFresh ? '' : ' err');
  }

  function extractUrlsFromText(text) {
    const out = [];
    const re = /https?:\/\/[^\s<>"']+/gi;
    let m;
    while ((m = re.exec(String(text || ''))) && out.length < 6) out.push(m[0]);
    return out;
  }

  function taskUrlsFromForm() {
    const typed = String((document.getElementById('task-urls') || {}).value || '')
      .split(/[\n, ]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    const fromText = extractUrlsFromText(
      (document.getElementById('task-title') || {}).value + ' ' +
      (document.getElementById('task-goal') || {}).value
    );
    const all = typed.concat(fromText);
    return all.filter(function (u, i) { return all.indexOf(u) === i; });
  }

  function updateTaskUrlPreview() {
    const el = document.getElementById('task-urls-preview');
    if (!el) return;
    const urls = taskUrlsFromForm();
    el.textContent = urls.length
      ? 'Будет прочитано: ' + urls.join(', ')
      : 'Ссылки не добавлены — агент попробует поиск в интернете.';
  }

  async function callModel({ messages, system, jsonMode, temperature }) {
    if (!serverOk) await probeServer();
    if (!serverOk) throw new Error('Сервер не запущен. Запустите node server.js и откройте http://127.0.0.1:8787');

    const headers = { 'Content-Type': 'application/json' };
    if (modelCfg.key) headers['Authorization'] = 'Bearer ' + modelCfg.key;
    const cu = currentUser();
    if (cu && cu.token) headers['x-auth-token'] = cu.token;

    const r = await fetch('/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        messages,
        system: system || '',
        jsonMode: Boolean(jsonMode),
        temperature: typeof temperature === 'number' ? temperature : 0.7,
        model: modelCfg.model,
        provider: modelCfg.provider,
        baseUrl: modelCfg.baseUrl,
        folder: modelCfg.folder,
        secondaryKey: modelCfg.secondaryKey
      })
    });

    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Ошибка запроса: ' + r.status);
    return j.text;
  }

  function modelReady() {
    return serverOk && (serverHasEnvKey || Boolean(modelCfg.key));
  }

  function modelHistory(index, limit) {
    const hist = getChat(index).filter(m => m.who === 'me' || m.who === 'them').slice(-limit);
    return hist.map(m => ({ role: m.who === 'me' ? 'user' : 'assistant', content: m.text }));
  }

  function extractJson(text) {
    const cleaned = String(text).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ профиль
  const PROFILE_KEY = () => 'airoom.profile.' + ((currentUser() && currentUser().email) || 'guest');

  let profile = { name: '', role: '', color: '#86b06a' };

  function loadProfile() {
    const saved = store.get(PROFILE_KEY(), null);
    profile = Object.assign({ name: '', role: '', color: '#86b06a' }, saved || {});
    const u = currentUser();
    if (u && !u.guest && u.name) profile.name = profile.name || u.name;
  }

  function saveProfile() {
    store.set(PROFILE_KEY(), profile);
  }

  function initials(name) {
    const n = String(name || 'Г').trim();
    const parts = n.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return n.slice(0, 1).toUpperCase();
  }

  const AVATAR_COLORS = ['#86b06a', '#c8a06a', '#5aa9e6', '#4cc9b0', '#8f7bf0', '#b06ac8', '#d96f8b', '#e08a4a', '#e05a5a', '#f0c060', '#6fbf73', '#7f8f9a'];

  function syncSwatches() {
    const box = document.getElementById('p-swatches');
    if (!box) return;
    const value = String(profile.color || '#86b06a').toLowerCase();
    box.querySelectorAll('.sw[data-col]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-col').toLowerCase() === value);
    });
    const custom = box.querySelector('.sw-custom');
    if (custom) custom.classList.toggle('active', AVATAR_COLORS.every(col => col !== value));
  }

  function selectColor(col) {
    const inp = document.getElementById('p-color');
    if (inp) inp.value = col;
    profile.color = col;
    const av = document.getElementById('p-avatar');
    if (av) av.style.background = col;
    syncSwatches();
  }

  function buildSwatches() {
    const box = document.getElementById('p-swatches');
    if (!box || box.querySelector('.sw')) return;
    AVATAR_COLORS.forEach(col => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sw';
      b.style.background = col;
      b.setAttribute('data-col', col);
      b.title = col;
      b.addEventListener('click', () => selectColor(col));
      box.appendChild(b);
    });
    const label = document.createElement('label');
    label.className = 'sw sw-custom';
    label.title = 'Свой цвет';
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.id = 'p-color';
    inp.value = profile.color || '#86b06a';
    inp.addEventListener('input', () => selectColor(inp.value));
    label.appendChild(inp);
    box.appendChild(label);
    syncSwatches();
  }
  function applyProfile() {
    const av = $('#p-avatar');
    if (av) {
      av.textContent = initials(profile.name || (currentUser() && currentUser().name) || 'Г');
      av.style.background = profile.color || '#86b06a';
    }
    const nv = $('#p-name-view');
    const mv = $('#p-mail-view');
    const u = currentUser();
    if (nv) nv.textContent = profile.name || (u && u.name) || 'Гость';
    if (mv) mv.textContent = u ? (u.email || u.phone || '—') : '—';

    const nm = $('#p-name');
    const rl = $('#p-role');
    const cl = $('#p-color');
    if (nm) nm.value = profile.name || '';
    if (rl) rl.value = profile.role || '';
    if (cl) cl.value = profile.color || '#86b06a';
    syncSwatches();

    const pb = $('#p-plan');
    if (pb) pb.textContent = currentPlan().name + ' · ' + currentPlan().size;
  }

  async function render2faStatus() {
    const st = document.getElementById('tfa-state');
    const setupBtn = document.getElementById('tfa-setup');
    const disBtn = document.getElementById('tfa-disable');
    if (!st) return;
    try {
      const r = await fetch('/api/2fa/status', { headers: guardAuthHeaders() });
      const d = await r.json().catch(function () { return {}; });
      if (!r.ok) { st.textContent = d.error || 'Не удалось проверить 2FA'; return; }
      if (d.enabled) {
        st.textContent = '✅ 2FA включена. Резервных кодов осталось: ' + (d.recoveryLeft || 0) + '.';
        if (setupBtn) setupBtn.hidden = true;
        if (disBtn) disBtn.hidden = false;
      } else {
        st.textContent = '2FA выключена. Включите, чтобы защитить вход по паролю.';
        if (setupBtn) setupBtn.hidden = false;
        if (disBtn) disBtn.hidden = true;
      }
    } catch (e) { st.textContent = 'Не удалось проверить 2FA'; }
  }
  function bind2fa() {
    const setupBtn = document.getElementById('tfa-setup');
    if (setupBtn && !setupBtn.dataset.bound) {
      setupBtn.dataset.bound = '1';
      setupBtn.addEventListener('click', async function () {
        try {
          const r = await fetch('/api/2fa/setup', { method: 'POST', headers: guardAuthHeaders(), body: '{}' });
          const d = await r.json().catch(function () { return {}; });
          if (!r.ok || !d.secret) throw new Error(d.error || 'Не удалось начать настройку 2FA');
          const html = '<div style="text-align:center">' +
            '<div id="tfaQr" style="display:inline-block;background:#fff;padding:8px;border-radius:12px;margin-bottom:8px"><div class="qr-placeholder">Готовим QR…</div></div>' +
            '<div class="biz-hint">Отсканируйте QR в Google Authenticator / Aegis / 1Password. Или введите секрет вручную:<br><b style="word-break:break-all">' + escapeHtml(d.secret) + '</b></div>' +
            '<input id="tfaCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="6 цифр из приложения" style="width:100%;height:42px;margin:10px 0 8px;padding:0 12px;border-radius:11px;border:1px solid rgba(166,216,255,.28);background:rgba(255,255,255,.05);color:#eaf5ff;font:inherit;font-size:15px;text-align:center;letter-spacing:.16em;outline:none">' +
            '<button type="button" class="btn primary" id="tfaEnableBtn" style="width:100%">Включить 2FA</button>' +
            '<div class="biz-hint" id="tfaSetupMsg" style="margin-top:8px"></div></div>';
          openTradeModal('Двухфакторная защита (2FA)', html, [{ label: 'Закрыть', cls: 'ghost', handler: closeTradeModal }], false);
          try { const qr = qrcode(0, 'M'); qr.addData(d.otpauth); qr.make(); const box = document.getElementById('tfaQr'); if (box) box.innerHTML = qr.createImgTag(5, 8); } catch (e) { /* ignore */ }
          const en = document.getElementById('tfaEnableBtn');
          if (en) en.addEventListener('click', async function () {
            const inp = document.getElementById('tfaCode');
            const msg = document.getElementById('tfaSetupMsg');
            const code = String((inp && inp.value) || '').trim();
            if (!code) { if (msg) msg.textContent = 'Введите 6-значный код'; return; }
            en.disabled = true;
            try {
              const rr = await fetch('/api/2fa/enable', { method: 'POST', headers: guardAuthHeaders(), body: JSON.stringify({ code: code }) });
              const dd = await rr.json().catch(function () { return {}; });
              if (!rr.ok || !dd.ok) { en.disabled = false; if (msg) msg.textContent = dd.error || 'Неверный код'; return; }
              const codes = Array.isArray(dd.recoveryCodes) ? dd.recoveryCodes : [];
              openTradeModal('2FA включена', '<div class="biz-hint">Сохраните резервные коды — каждый можно использовать один раз:</div><div style="margin-top:8px;font-family:ui-monospace,Consolas,monospace;font-size:14px;line-height:1.8;letter-spacing:.06em;text-align:center">' + codes.map(escapeHtml).join('<br>') + '</div>', [{ label: 'Понятно', cls: 'primary', handler: closeTradeModal }], false);
              render2faStatus();
              toast('2FA включена');
            } catch (e) { en.disabled = false; if (msg) msg.textContent = 'Нет связи с сервером'; }
          });
        } catch (e) { toast(e.message); }
      });
    }
    const disBtn = document.getElementById('tfa-disable');
    if (disBtn && !disBtn.dataset.bound) {
      disBtn.dataset.bound = '1';
      disBtn.addEventListener('click', async function () {
        const code = window.prompt('Введите 6-значный код 2FA или резервный код, чтобы отключить защиту:');
        if (!code) return;
        try {
          const r = await fetch('/api/2fa/disable', { method: 'POST', headers: guardAuthHeaders(), body: JSON.stringify({ code: code }) });
          const d = await r.json().catch(function () { return {}; });
          if (!r.ok || !d.ok) { toast(d.error || 'Неверный код'); return; }
          toast('2FA отключена');
          render2faStatus();
        } catch (e) { toast('Нет связи с сервером'); }
      });
    }
  }

  let guardPairTimer = null;
  let pwaPairTimer = null;
  let guardAutoTimer = null;
  let guardAutoCode = '';
  function guardAuthHeaders() {
    const u = currentUser();
    const headers = { 'Content-Type': 'application/json' };
    if (u && u.token) headers['x-auth-token'] = u.token;
    return headers;
  }
  function stopGuardAutoPoll() {
    if (guardAutoTimer) { clearInterval(guardAutoTimer); guardAutoTimer = null; }
    guardAutoCode = '';
  }
  async function armGuardAutoLink() {
    try {
      const r = await fetch('/api/guard/pair', { method: 'POST', headers: guardAuthHeaders(), body: '{}' });
      const data = await r.json().catch(function () { return {}; });
      if (!r.ok || !data.url) return;
      const a = document.getElementById('guard-tg-link');
      if (a) a.href = data.url;
      guardAutoCode = data.code || '';
      if (guardAutoTimer) { clearInterval(guardAutoTimer); guardAutoTimer = null; }
      if (!guardAutoCode) return;
      guardAutoTimer = setInterval(async function () {
        try {
          const rr = await fetch('/api/guard/pair-status?code=' + encodeURIComponent(guardAutoCode));
          const dd = await rr.json().catch(function () { return {}; });
          if (dd.paired) {
            stopGuardAutoPoll();
            toast('Telegram Guard подключён автоматически');
            renderGuardInfo();
          } else if (dd.expired) {
            stopGuardAutoPoll();
            armGuardAutoLink();
          }
        } catch (e) { /* сеть */ }
      }, 2200);
    } catch (e) { /* сеть */ }
  }
  async function renderGuardInfo() {
    const btn = document.getElementById('guard-pair');
    const st = document.getElementById('guard-state');
    if (btn && !btn.dataset.bound) { btn.dataset.bound = '1'; btn.addEventListener('click', openGuardPair); }
    if (!st) return;
    try {
      const headers = guardAuthHeaders();
      const r = await fetch('/api/guard/info', { headers: headers });
      if (!r.ok) { st.textContent = 'Войдите, чтобы подключить Telegram Guard'; return; }
      const d = await r.json();
      const a = document.getElementById('guard-tg-link');
      if (a && d.botUsername) a.href = 'https://t.me/' + encodeURIComponent(d.botUsername);
      if (d.paired) {
        stopGuardAutoPoll();
        st.textContent = '✅ Подключён: ' + (d.chats || []).map(function (c) { return (c.username ? '@' + c.username : 'chat ' + c.chatId) + (c.tgName ? ' (' + c.tgName + ')' : ''); }).join(', ');
      } else {
        st.textContent = 'Не подключён. Нажмите «Открыть Telegram-бота» — привязка произойдёт автоматически после Start.';
        if (!guardAutoCode) armGuardAutoLink();
      }
      const pub = (d.publicUrl || '').replace(/\/+$/, '');
      const mobileUrlEl = document.getElementById('guard-mobile-url');
      if (mobileUrlEl) mobileUrlEl.textContent = (pub || location.origin.replace(/\/+$/, '')) + '/mobile.html';
    } catch (e) { st.textContent = 'Не удалось проверить подключение'; }
  }
  async function openPwaPair() {
    try {
      const u = currentUser();
      const headers = { 'Content-Type': 'application/json' };
      if (u && u.token) headers['x-auth-token'] = u.token;
      const r = await fetch('/api/guard/pwa/pair-code', { method: 'POST', headers: headers, body: '{}' });
      const data = await r.json().catch(function () { return {}; });
      if (!r.ok || !data.ok) throw new Error(data.error || 'Ошибка');
      const html = '<div style="text-align:center">' +
        '<div id="guardPwaQr" style="display:inline-block;background:#fff;padding:8px;border-radius:12px;margin-bottom:8px"><div class="qr-placeholder">Готовим QR…</div></div>' +
        '<div class="biz-hint" style="margin-bottom:4px">Откройте на iPhone в <b>Safari</b>: <a href="' + escapeHtml(data.url) + '" target="_blank" rel="noopener">' + escapeHtml(data.url) + '</a><br>или внутри установленного приложения нажмите «Сканировать QR подключения».</div>' +
        '<div class="biz-hint">Код для ручного ввода: <b>' + escapeHtml(data.code) + '</b> · действует 10 минут.</div>' +
        '<div class="biz-hint" id="guardPwaPairState">Ожидаю подключения iPhone…</div></div>';
      openTradeModal('Подключить iPhone (PWA Guard)', html, [{ label: 'Закрыть', cls: 'ghost', handler: function () { if (pwaPairTimer) { clearInterval(pwaPairTimer); pwaPairTimer = null; } closeTradeModal(); } }], false);
      try { const qr = qrcode(0, 'M'); qr.addData(data.url); qr.make(); const box = document.getElementById('guardPwaQr'); if (box) box.innerHTML = qr.createImgTag(6, 10); } catch (e) { /* ignore */ }
      if (pwaPairTimer) clearInterval(pwaPairTimer);
      pwaPairTimer = setInterval(async function () {
        try {
          const rr = await fetch('/api/guard/pwa/pair-status?code=' + encodeURIComponent(data.code), { headers: headers });
          const dd = await rr.json();
          if (dd.paired) {
            clearInterval(pwaPairTimer); pwaPairTimer = null;
            const el = document.getElementById('guardPwaPairState'); if (el) el.innerHTML = '✅ iPhone подключён: <b>' + escapeHtml(dd.deviceName || 'iPhone') + '</b>. Настраивайте Face ID в приложении.';
            toast('iPhone PWA подключён');
            renderGuardInfo();
          } else if (dd.expired) {
            clearInterval(pwaPairTimer); pwaPairTimer = null;
            const el = document.getElementById('guardPwaPairState'); if (el) el.textContent = 'Код устарел — закройте окно и нажмите «Подключить iPhone» ещё раз.';
          }
        } catch (e) { /* ignore */ }
      }, 1700);
    } catch (e) { toast(e.message); }
  }
  async function openGuardPair() {
    try {
      const u = currentUser();
      const headers = { 'Content-Type': 'application/json' };
      if (u && u.token) headers['x-auth-token'] = u.token;
      const r = await fetch('/api/guard/pair', { method: 'POST', headers: headers, body: '{}' });
      const data = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(data.error || 'Ошибка');
      const html = '<div style="text-align:center">' +
        '<div id="guardQr" style="display:inline-block;background:#fff;padding:8px;border-radius:12px;margin-bottom:8px"><div class="qr-placeholder">Готовим QR…</div></div>' +
        '<div class="biz-hint" style="margin-bottom:4px"><a href="' + escapeHtml(data.url) + '" target="_blank" rel="noopener">Открыть Telegram</a> или отсканируйте QR камерой телефона. Ссылка действует 10 минут.</div>' +
        '<div class="biz-hint" id="guardPairState">Ожидаю подтверждения в Telegram…</div></div>';
      openTradeModal('Подключить Telegram Guard', html, [{ label: 'Закрыть', cls: 'ghost', handler: function () { if (guardPairTimer) { clearInterval(guardPairTimer); guardPairTimer = null; } closeTradeModal(); } }], false);
      try { const qr = qrcode(0, 'M'); qr.addData(data.url); qr.make(); const box = document.getElementById('guardQr'); if (box) box.innerHTML = qr.createImgTag(6, 10); } catch (e) { /* ignore */ }
      if (guardPairTimer) clearInterval(guardPairTimer);
      guardPairTimer = setInterval(async function () {
        try {
          const rr = await fetch('/api/guard/pair-status?code=' + encodeURIComponent(data.code));
          const dd = await rr.json();
          if (dd.paired) {
            clearInterval(guardPairTimer); guardPairTimer = null;
            const el = document.getElementById('guardPairState'); if (el) el.textContent = '✅ Telegram Guard подключён!';
            toast('Telegram Guard подключён — теперь можно входить по QR');
            renderGuardInfo();
          } else if (dd.expired) {
            clearInterval(guardPairTimer); guardPairTimer = null;
            const el = document.getElementById('guardPairState'); if (el) el.textContent = 'Ссылка устарела — закройте окно и нажмите «Подключить Telegram Guard» ещё раз.';
          }
        } catch (e) { /* ignore */ }
      }, 1700);
    } catch (e) { toast(e.message); }
  }

  function renderProfile() {
    applyProfile();
    try { bindFeedbackForm(); } catch (e) { /* ignore */ }
    try { bind2fa(); render2faStatus(); } catch (e) { /* ignore */ }
    try { renderGuardInfo(); } catch (e) { /* ignore */ }

    const pickBtn = document.getElementById('p-office-btn');
    const pickLabel = document.getElementById('p-office-label');
    const pickMenu = document.getElementById('p-office-menu');
    if (pickBtn && pickMenu) {
      const cur = activeOffice();
      if (pickLabel) {
        pickLabel.innerHTML = cur
          ? '<i class="oo-dot" style="background:' + officeColor(cur) + '"></i>' + escapeHtml(officeDisplayName(cur))
          : 'Офис не выбран';
      }
      pickBtn.disabled = currentPlan().caps.offices <= 1;

      pickMenu.innerHTML = '';
      offices.forEach((o, oi) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.innerHTML = '<i class="oo-dot" style="background:' + officeColor(o) + '"></i>' +
          escapeHtml(officeDisplayName(o, oi)) + ' <span class="cnt">' + o.size + '</span>';
        if (o.id === activeOfficeId) item.className = 'active';
        item.addEventListener('click', () => {
          switchOffice(o.id);
          pickMenu.hidden = true;
          renderProfile();
          renderOffices();
        });
        pickMenu.appendChild(item);
      });
    }

    const size = $('#p-size');
    if (size) {
      const office = activeOffice();
      size.value = String(office ? office.size : currentPlan().size);
      size.max = String(budgetLeft(office ? office.id : null));
      size.disabled = !currentPlan().caps.lead;
    }

    const hint = $('#p-office-hint');
    const plan = currentPlan();
    if (hint) {
      hint.textContent = plan.beta
        ? (plan.trialEndsAt
          ? 'Бета-версия: 1 офис, до 3 агентов, без тим-лида. Доступ до ' + new Date(plan.trialEndsAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '.'
          : 'Демо-версия: 1 офис, до 3 агентов, без тим-лида.')
        : 'Офисы и отделы сохраняются в вашем аккаунте (до ' + plan.caps.offices + ').';
    }

    const usedAgents = offices.reduce((sum, o) => sum + o.size, 0);
    const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    setText('pp-plan', plan.name);
    setText('pp-price', plan.price === 0
      ? (plan.beta ? 'бесплатно · бета' : 'бесплатно')
      : plan.price.toLocaleString('ru-RU') + ' ₽ / мес' +
        (plan.priceYear ? ' · год: ' + plan.priceYear.toLocaleString('ru-RU') + ' ₽/мес' : ''));
    setText('pp-agents', usedAgents + ' / ' + plan.size);
    setText('pp-offices', offices.length + ' / ' + plan.caps.offices);
    setText('pp-lead', plan.caps.lead ? 'да' : 'нет');
    setText('pp-design', plan.caps.design ? 'да' : 'нет');
    const fill = document.getElementById('pp-bar-fill');
    if (fill) fill.style.width = Math.min(100, Math.round(usedAgents / plan.size * 100)) + '%';
    const roleName = (currentUser() && currentUser().role === 'owner') ? 'владелец' : (currentUser() && currentUser().role === 'admin' ? 'админ' : 'пользователь');
    setText('pp-note', 'Роль: ' + roleName + '. ' + (plan.beta && plan.trialEndsAt ? 'Пробный доступ до ' + new Date(plan.trialEndsAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '. ' : (plan.beta ? 'Демо-доступ. Агенты распределены по офисам.' : 'Агенты распределены по офисам; лимит общий на тариф.')));

    const roleLine = document.getElementById('p-role-line');
    if (roleLine) {
      const u3 = currentUser();
      const roleName = !u3 ? '—' : (u3.role === 'owner' ? 'владелец' : u3.role === 'admin' ? 'админ' : (u3.guest ? 'гость' : 'пользователь'));
      roleLine.textContent = 'Роль: ' + roleName + ' · ' + (u3 ? u3.email : '—');
    }

    const ah = document.getElementById('p-admin-hint');
    if (ah) {
      const u2 = currentUser();
      if (u2 && u2.role === 'owner') ah.textContent = 'Вы владелец: админ-панель доступна только вам. Другие могут попасть в неё лишь после того, как вы назначите их администраторами.';
      else if (u2 && u2.role === 'admin') ah.textContent = 'Вы назначенный администратор: админ-панель доступна для просмотра; менять роли, лимиты и приглашения может только владелец.';
      else if (!serverOk) ah.textContent = 'Админка и база пользователей работают только при запущенном node server.js.';
      else ah.textContent = 'Админ-панель закрыта: она доступна только владельцу и назначенным им администраторам.';
    }

    const ms = $('#p-model-state');
    if (ms) {
      if (!serverOk) ms.textContent = 'Сервер не запущен — работает демо-режим на шаблонах. Запустите node server.js.';
      else if (serverHasEnvKey || modelCfg.key) ms.textContent = 'Подключено: ' + (modelCfg.model || 'deepseek-chat') + '. Ключ найден ' + (serverHasEnvKey ? 'на сервере' : 'в браузере') + '.';
      else ms.textContent = 'Сервер работает, но ключ не задан.';
    }
  }

  // -------------------------------------------------------------------- админ
  function fmtDate(ts) {
    if (!ts) return '—';
    try { return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return '—'; }
  }

  function adminHeaders() {
    const u = currentUser();
    return { 'Content-Type': 'application/json', 'x-auth-token': (u && u.token) || '' };
  }

  async function apiUsers() {
    const r = await fetch('/api/users', { headers: adminHeaders() });
    if (!r.ok) throw new Error('Нет доступа к списку пользователей — войдите заново');
    return (await r.json()).users;
  }

  async function renderAdmin() {
    const tab = $('#adminTab');
    if (tab) tab.hidden = !isStaff();
    if (!isStaff()) return;

    const me = currentUser();
    const isOwner = me.role === 'owner';
    const roleEl = $('#adm-role');
    if (roleEl) roleEl.textContent = isOwner ? 'владелец' : 'админ';
    const meEl = $('#adm-me');
    if (meEl) meEl.textContent = me.email + ' · ' + (me.name || '');
    const invCard = document.getElementById('adm-invites-card');
    if (invCard) invCard.hidden = !isOwner;
    if (isOwner) {
      bindAdminInvites();
      renderAdminInvites();
    } else {
      const invList = document.getElementById('inv-list');
      if (invList) invList.innerHTML = '';
    }
    const fbBtn = document.getElementById('adm-fb-refresh');
    if (fbBtn && !fbBtn.dataset.bound) {
      fbBtn.dataset.bound = '1';
      fbBtn.addEventListener('click', function () { renderFeedbackAdmin(); });
    }
    try { renderFeedbackAdmin(); } catch (e) { /* ignore */ }

    const box = $('#adm-users');
    if (!box) return;
    box.innerHTML = '<div class="adm-row meta">Загрузка…</div>';

    let list = [];
    try {
      list = await apiUsers();
    } catch (e) {
      box.innerHTML = '<div class="adm-row meta">' + escapeHtml(e.message) + '. Запустите node server.js.</div>';
      return;
    }

    const count = $('#adm-count');
    if (count) count.textContent = String(list.length);

    box.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'adm-row head';
    head.innerHTML = '<span>Пользователь</span><span>Имя</span><span>Роль</span><span>Агентов на офис</span><span></span>';
    box.appendChild(head);

    list.forEach(u => {
      const row = document.createElement('div');
      row.className = 'adm-row';

      const mail = document.createElement('span');
      mail.className = 'mail';
      mail.textContent = u.email || u.phone || '—';
      mail.title = (u.email || u.phone || '—') + ' · ' + (u.country || '—') + ' · ' + fmtDate(u.lastSeen) + ' · ' + fmtDate(u.createdAt);

      const nameEl = document.createElement('span');
      nameEl.className = 'meta';
      nameEl.textContent = (u.name || '—') + ' · ' + (u.country || '—');

      const roleSel = document.createElement('select');
      ['owner', 'admin', 'user'].forEach(r => {
        const o = document.createElement('option');
        o.value = r;
        o.textContent = r === 'owner' ? 'владелец' : r === 'admin' ? 'админ' : 'польз.';
        if (u.role === r) o.selected = true;
        roleSel.appendChild(o);
      });
      const rowMax = u.role === 'owner' ? 8 : 3;
      roleSel.disabled = !isOwner;

      const limits = document.createElement('div');
      limits.className = 'stepper';
      limits.title = u.role === 'owner' ? 'Лимит агентов в каждом офисе (1–8)' : 'Бета: до 3 агентов, без тим-лида';

      const minus = document.createElement('button');
      minus.type = 'button';
      minus.className = 'step-btn';
      minus.textContent = '−';
      minus.disabled = !isOwner;

      const maxAg = document.createElement('input');
      maxAg.type = 'text';
      maxAg.inputMode = 'numeric';
      maxAg.className = 'step-val';
      maxAg.disabled = !isOwner;
      maxAg.value = String(Math.max(1, Math.min(rowMax, Number(u.limits && u.limits.maxAgents) || rowMax)));

      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'step-btn';
      plus.textContent = '+';
      plus.disabled = !isOwner;

      const clamp = () => {
        const n = Math.max(1, Math.min(rowMax, Number(maxAg.value) || rowMax));
        maxAg.value = String(n);
        return n;
      };
      minus.addEventListener('click', () => { maxAg.value = String(Math.max(1, (Number(maxAg.value) || rowMax) - 1)); });
      plus.addEventListener('click', () => { maxAg.value = String(Math.min(rowMax, (Number(maxAg.value) || rowMax) + 1)); });
      maxAg.addEventListener('blur', clamp);

      limits.appendChild(minus);
      limits.appendChild(maxAg);
      limits.appendChild(plus);

      const acts = document.createElement('div');
      acts.className = 'acts';

      const save = document.createElement('button');
      save.textContent = 'ok';
      save.hidden = !isOwner;
      save.addEventListener('click', async () => {
        try {
          const r = await fetch('/api/users/update', {
            method: 'POST',
            headers: adminHeaders(),
            body: JSON.stringify({
              email: u.email,
              role: roleSel.value,
              limits: { maxAgents: Math.max(1, Math.min(rowMax, Number(maxAg.value) || rowMax)), canDesign: true, canOffices: u.role === 'owner' }
            })
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || 'Ошибка');
          toast('Сохранено: ' + u.email);
          renderAdmin();
        } catch (e) { toast(e.message); }
      });

      const del = document.createElement('button');
      del.textContent = '×';
      del.title = 'Удалить пользователя';
      del.disabled = u.role === 'owner';
      del.hidden = !isOwner;
      del.addEventListener('click', async () => {
        const delLabel = u.email || u.phone || u.name || 'пользователя';
        if (!window.confirm('Удалить ' + delLabel + '?')) return;
        try {
          const r = await fetch('/api/users/delete', {
            method: 'POST',
            headers: adminHeaders(),
            body: JSON.stringify({ uid: u.uid, email: u.email, phone: u.phone })
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || 'Ошибка');
          renderAdmin();
        } catch (e) { toast(e.message); }
      });

      acts.appendChild(save);
      acts.appendChild(del);

      row.appendChild(mail);
      row.appendChild(nameEl);
      row.appendChild(roleSel);
      row.appendChild(limits);
      row.appendChild(acts);
      box.appendChild(row);
    });

    const note = document.createElement('div');
    note.className = 'adm-row meta';
    note.style.marginTop = '6px';
    note.textContent = isOwner
      ? 'Админ-панель закрыта: доступ только у владельца и назначенных им администраторов. Бета — до 3 агентов, без тим-лида; полная версия только у владельца.'
      : 'Только владелец может менять роли, лимиты, удалять пользователей и создавать приглашения.';
    box.appendChild(note);

    renderAnalytics();
  }

  function updateAdminTabNotice(n) {
    const t = document.getElementById('adminTab');
    const me = currentUser();
    if (t && me && me.role === 'owner') t.textContent = n > 0 ? 'Админ (' + n + ')' : 'Админ';
  }

  function bindFeedbackForm() {
    const btn = document.getElementById('fb-send');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', async function () {
      const ta = document.getElementById('fb-text');
      const st = document.getElementById('fb-status');
      const text = ((ta && ta.value) || '').trim();
      if (text.length < 2) { if (st) st.textContent = 'Напишите, что хотелось бы добавить'; if (ta) ta.focus(); return; }
      const u = currentUser();
      btn.disabled = true;
      if (st) st.textContent = 'Отправляем…';
      try {
        const r = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-auth-token': (u && u.token) || '' },
          body: JSON.stringify({ text: text, page: 'profile' })
        });
        const d = await r.json().catch(function () { return {}; });
        if (!r.ok) throw new Error(d.error || 'Не удалось отправить');
        if (ta) ta.value = '';
        if (st) st.textContent = '✅ Спасибо! Сообщение отправлено владельцу.';
        toast('Спасибо за обратную связь!');
      } catch (e) {
        if (st) st.textContent = (e && e.message) || 'Не удалось отправить';
      } finally {
        btn.disabled = false;
      }
    });
  }

  async function renderFeedbackAdmin() {
    const card = document.getElementById('adm-feedback-card');
    const me = currentUser();
    const owner = !!(me && me.role === 'owner');
    if (card) card.style.display = owner ? '' : 'none';
    if (!owner) return;
    const box = document.getElementById('adm-feedback');
    if (!box) return;
    box.innerHTML = '<div class="hint-sm">Загрузка…</div>';
    try {
      const r = await fetch('/api/feedback', { headers: adminHeaders() });
      const d = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(d.error || 'Ошибка');
      const items = Array.isArray(d.items) ? d.items : [];
      const cnt = document.getElementById('adm-fb-count');
      if (cnt) cnt.textContent = items.length ? '· ' + items.length : '';
      if (!items.length) {
        box.innerHTML = '<div class="hint-sm">Сообщений пока нет. Когда пользователь оставит пожелание, оно появится здесь.</div>';
      } else {
        box.innerHTML = items.map(function (it) {
          const who = (it.name || 'Пользователь') + (it.email ? ' · ' + it.email : '');
          return '<div class="fb-item"><div class="fb-meta">' + escapeHtml(who) + ' · ' + escapeHtml(fmtDate(it.ts)) + '</div><p class="fb-body">' + escapeHtml(it.text || '') + '</p></div>';
        }).join('');
      }
      if (Number(d.unread) > 0) {
        try { await fetch('/api/feedback/read', { method: 'POST', headers: adminHeaders(), body: '{}' }); } catch (e) { /* ignore */ }
      }
      updateAdminTabNotice(0);
    } catch (e) {
      box.innerHTML = '<div class="hint-sm">' + escapeHtml(e.message) + '</div>';
    }
  }

  async function renderAdminInvites() {
    const box = document.getElementById('inv-list');
    if (!box) return;
    let list = [];
    try {
      const r = await fetch('/api/invites', { headers: adminHeaders() });
      const d = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(d.error || 'Ошибка');
      list = d.invites || [];
    } catch (e) {
      box.innerHTML = '<div class="hint-sm">' + escapeHtml(e.message) + '</div>';
      return;
    }
    if (!list.length) {
      box.innerHTML = '<div class="hint-sm">Приглашений пока нет. Нажмите «Создать приглашение» — появится ссылка, которую можно отправить человеку.</div>';
      return;
    }
    box.innerHTML = '';
    list.forEach(function (inv) {
      const expired = inv.expiresAt && inv.expiresAt < Date.now();
      const active = !inv.usedBy && !expired;
      const link = location.origin + '/?invite=' + inv.code;
      const row = document.createElement('div');
      row.className = 'inv-row';
      const status = inv.usedBy ? ('использовано: ' + inv.usedBy) : (expired ? 'срок истёк' : 'активно');
      row.innerHTML = '<div class="inv-main"><b>' + escapeHtml(inv.code) + '</b> ' + (inv.note ? '<span class="biz-hint">' + escapeHtml(inv.note) + '</span>' : '') +
        '<div class="biz-hint">' + escapeHtml(status) + (inv.expiresAt ? ' · до ' + new Date(inv.expiresAt).toLocaleDateString('ru-RU') : '') +
        (inv.role === 'admin' ? ' · администратор' : '') + ' · бета: до 3 агентов, без тим-лида</div></div>';
      const btns = document.createElement('div');
      btns.className = 'row';
      if (active) {
        const copy = document.createElement('button');
        copy.type = 'button'; copy.className = 'btn tiny'; copy.textContent = 'Скопировать ссылку';
        copy.addEventListener('click', function () {
          try { navigator.clipboard.writeText(link); toast('Ссылка-приглашение скопирована'); }
          catch (e) { toast(link); }
        });
        const open = document.createElement('a');
        open.className = 'btn tiny ghost'; open.href = link; open.target = '_blank'; open.textContent = 'Открыть';
        btns.appendChild(copy); btns.appendChild(open);
      }
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn tiny ghost'; del.textContent = '✕'; del.title = 'Удалить приглашение';
      del.addEventListener('click', async function () {
        try {
          const r = await fetch('/api/invites/delete', { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ code: inv.code }) });
          if (!r.ok) throw new Error('Ошибка');
          renderAdminInvites(); toast('Приглашение удалено');
        } catch (e) { toast(e.message); }
      });
      btns.appendChild(del);
      row.appendChild(btns);
      box.appendChild(row);
    });
  }
  function bindAdminInvites() {
    const me0 = currentUser();
    if (!me0 || me0.role !== 'owner') return;
    const btn = document.getElementById('inv-create');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', async function () {
      const note = (((document.getElementById('inv-note') || {}).value) || '').trim();
      const role = (((document.getElementById('inv-role') || {}).value) || 'user');
      const maxAg = Math.max(1, Math.min(3, Number(((document.getElementById('inv-agents') || {}).value) || 3)));
      try {
        const r = await fetch('/api/invites', { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ note: note, role: role, maxAgents: maxAg }) });
        const d = await r.json().catch(function () { return {}; });
        if (!r.ok) throw new Error(d.error || 'Ошибка');
        toast('Приглашение создано — ссылка появилась ниже');
        renderAdminInvites();
      } catch (e) { toast(e.message); }
    });
  }

  function ringSvg(percent, color, size) {
    const s = size || 92;
    const r = (s - 12) / 2;
    const c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(100, percent));
    const dash = (c * p) / 100;
    return '<svg class="ring" width="' + s + '" height="' + s + '" viewBox="0 0 ' + s + ' ' + s + '">' +
      '<circle cx="' + (s / 2) + '" cy="' + (s / 2) + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="8"/>' +
      '<circle cx="' + (s / 2) + '" cy="' + (s / 2) + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="8" ' +
      'stroke-linecap="round" stroke-dasharray="' + dash + ' ' + c + '" transform="rotate(-90 ' + (s / 2) + ' ' + (s / 2) + ')"/>' +
      '</svg>';
  }

  function ringCard(percent, color, big, label, sub) {
    const d = document.createElement('div');
    d.className = 'ring-card';
    d.innerHTML = '<div class="ring-wrap">' + ringSvg(percent, color) +
      '<div class="ring-center"><b>' + big + '</b></div></div>' +
      '<div class="ring-label">' + label + '</div>' +
      (sub ? '<div class="ring-sub">' + sub + '</div>' : '');
    return d;
  }

  function barRow(label, count, percent, color) {
    const d = document.createElement('div');
    d.className = 'bar-row';
    d.innerHTML =
      '<span class="bar-name">' + escapeHtml(label) + '</span>' +
      '<span class="bar-track"><i style="width:' + Math.max(2, percent) + '%;background:' + color + '"></i></span>' +
      '<span class="bar-val">' + count + '</span>';
    return d;
  }

  let statsPeriod = 7;

  async function renderAnalytics() {
    const stats = document.getElementById('adm-stats');
    const countries = document.getElementById('adm-countries');
    const recent = document.getElementById('adm-recent');
    if (!stats) return;
    if (recent) recent.remove();

    const upd = document.getElementById('adm-updated');
    if (upd) upd.textContent = 'Обновляется автоматически каждые 10 секунд';

    let data = null;
    try {
      const r = await fetch('/api/analytics', { headers: adminHeaders() });
      if (r.ok) data = await r.json();
    } catch (e) { /* сервер недоступен */ }

    if (!data) {
      stats.innerHTML = '<div class="hint-sm">Сервер недоступен — статистики нет.</div>';
      if (countries) countries.innerHTML = '';
      return;
    }

    const totalVisits = Number(data.total) || 0;
    const unique = Number(data.unique) || 0;
    const registered = Number(data.registered) || 0;
    const todayVisits = Number(data.today) || 0;
    const todayUnique = Number(data.uniqueToday) || 0;
    const maxKpi = Math.max(totalVisits, unique, registered, todayVisits, 1);

    stats.innerHTML = '';
    stats.appendChild(ringCard(
      Math.round((totalVisits / maxKpi) * 100), '#86b06a',
      String(totalVisits), 'Входов всего', 'без повторов за день'
    ));
    stats.appendChild(ringCard(
      Math.round((unique / maxKpi) * 100), '#5aa9e6',
      String(unique), 'Уникальных пользователей', 'по их ID'
    ));
    stats.appendChild(ringCard(
      Math.round((todayVisits / maxKpi) * 100), '#c8a06a',
      String(todayVisits), 'Входов сегодня', 'уникальных: ' + todayUnique
    ));
    stats.appendChild(ringCard(
      Math.round((registered / maxKpi) * 100), '#8f7bf0',
      String(registered), 'Пользователей', 'в базе'
    ));

    if (countries) {
      countries.innerHTML = '';

      // ---- статистика входов по дням за выбранный период
      const periodBox = document.createElement('div');
      periodBox.className = 'ring-block';
      const pHead = document.createElement('div');
      pHead.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap';
      const pTitle = document.createElement('div');
      pTitle.className = 'hint-sm';
      pTitle.textContent = 'Входы по дням';
      pHead.appendChild(pTitle);
      const pBtns = document.createElement('div');
      pBtns.style.cssText = 'display:flex;gap:4px';
      [7, 30, 90].forEach(function (n) {
        const b = document.createElement('button');
        b.className = 'btn tiny';
        b.textContent = n + ' дн.';
        if (n === statsPeriod) b.style.cssText = 'border-color: var(--accent); color: var(--accent)';
        b.addEventListener('click', function () { statsPeriod = n; renderAnalytics(); });
        pBtns.appendChild(b);
      });
      pHead.appendChild(pBtns);
      periodBox.appendChild(pHead);
      const pWrap = document.createElement('div');
      pWrap.className = 'bars';
      pWrap.innerHTML = '<div class="hint-sm">Загружаю…</div>';
      periodBox.appendChild(pWrap);
      countries.appendChild(periodBox);
      (async function () {
        try {
          const r2 = await fetch('/api/visit-stats?days=' + statsPeriod, { headers: adminHeaders() });
          if (!r2.ok) throw new Error('no');
          const st = await r2.json();
          pWrap.innerHTML = '';
          const list = st.days || [];
          const maxV = Math.max.apply(null, list.map(function (d) { return d.visits; }).concat([1]));
          list.forEach(function (d) {
            const parts = String(d.day).split('-');
            const label = parts.length === 3 ? (parts[2] + '.' + parts[1]) : d.day;
            const row = barRow(label + ' · уник. ' + d.users, d.visits, Math.round((d.visits / maxV) * 100), '#86b06a');
            if (!d.visits) row.style.opacity = '0.45';
            pWrap.appendChild(row);
          });
          if (!list.length) pWrap.innerHTML = '<div class="hint-sm">Пока нет данных</div>';
          pTitle.textContent = 'Входы по дням · всего ' + (st.total || 0) + ' · уник. ' + (st.unique || 0);
        } catch (e) {
          pWrap.innerHTML = '<div class="hint-sm">Не удалось загрузить статистику</div>';
        }
      })();



      const countryBox = document.createElement('div');
      countryBox.className = 'ring-block';
      const cTitle = document.createElement('div');
      cTitle.className = 'hint-sm';
      cTitle.textContent = 'Страны';
      countryBox.appendChild(cTitle);

      const cWrap = document.createElement('div');
      cWrap.className = 'bars';
      const cEntries = Object.entries(data.countries || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
      const cTotal = cEntries.reduce((a, [, n]) => a + n, 0) || 1;
      cEntries.forEach(([country, count]) => {
        cWrap.appendChild(barRow(
          country && country !== '—' ? country : 'неизвестно',
          count, Math.round((count / cTotal) * 100), '#c8a06a'
        ));
      });
      if (!cEntries.length) {
        const empty = document.createElement('div');
        empty.className = 'hint-sm';
        empty.textContent = 'Пока нет данных';
        cWrap.appendChild(empty);
      }
      countryBox.appendChild(cWrap);
      countries.appendChild(countryBox);
    }
  }

  // ------------------------------------------------------------------- router
  let view = 'office';

  // ---------------- v45: панели открываются во всплывающем окне поверх сцены
  const PANEL_VIEW_NAMES = { team: 1, tasks: 1, reports: 1, crm: 1, inbox: 1, bizdocs: 1, profile: 1, admin: 1, docs: 1 };
  let sceneView = 'office';
  let panelView = null;

  function setPanelTop() {
    const tb = document.querySelector('#screen-app .topbar');
    if (tb) document.documentElement.style.setProperty('--panel-top', Math.round(tb.getBoundingClientRect().bottom + 8) + 'px');
  }
  function closePanelOverlay() {
    if (!panelView) return;
    const pe = document.getElementById('view-' + panelView);
    if (pe) pe.classList.remove('active', 'view-in', 'view-out');
    const bd = document.getElementById('panelBackdrop'); if (bd) bd.hidden = true;
    const pc = document.getElementById('panelClose'); if (pc) pc.hidden = true;
    document.body.classList.remove('panel-open');
    try { stopTasksPoll(); } catch (e) { /* ignore */ }
    try { stopInboxPoll(); } catch (e) { /* ignore */ }
    panelView = null;
  }
  function closePanel() {
    if (!panelView) return;
    const scene = sceneView || 'office';
    closePanelOverlay();
    view = scene;
    $$('.tabs button').forEach(b => b.classList.toggle('active', b.getAttribute('data-view') === scene));
    syncMenuGroups();
    try { publishPresent(); } catch (e) { /* ignore */ }
  }
  function openPanel(name) {
    closeMenus();
    panelView = name;
    view = name;
    setPanelTop();
    const scene = sceneView || 'office';
    $$('.view').forEach(v => { if (!v.classList.contains('panel-view')) v.classList.remove('active', 'view-out', 'view-in'); });
    const sceneEl = document.getElementById('view-' + scene);
    if (sceneEl) { sceneEl.classList.add('active'); sceneEl.classList.remove('view-out', 'view-in'); }
    $$('.view.panel-view').forEach(v => { if (v.id !== 'view-' + name) v.classList.remove('active', 'view-in', 'view-out'); });
    const nextEl = document.getElementById('view-' + name);
    if (nextEl) {
      nextEl.classList.remove('view-out', 'view-in');
      nextEl.classList.add('panel-view', 'active');
    }
    const bd = document.getElementById('panelBackdrop'); if (bd) bd.hidden = false;
    const pc = document.getElementById('panelClose'); if (pc) pc.hidden = false;
    document.body.classList.add('panel-open');
    $$('.tabs button').forEach(b => b.classList.toggle('active', b.getAttribute('data-view') === name));
    syncMenuGroups();
    try { closeAgentScreen(); closePcScreen(); } catch (e) { /* ignore */ }
    const ob = document.getElementById('onboardModal'); if (ob && !ob.hidden) ob.hidden = true;
    if (name === 'team') renderTeamItems();
    if (name === 'profile') renderProfile();
    if (name === 'tasks') { refreshTasksView(); startTasksPoll(); } else { stopTasksPoll(); }
    if (name === 'reports') loadReports();
    if (name === 'admin') renderAdmin();
    if (name === 'crm') { loadBiz().then(renderCrm).catch(bizShowError); }
    if (name === 'bizdocs') { loadBiz().then(renderDocs).catch(bizShowError); }
    if (name === 'inbox') { loadBiz().then(renderInbox).catch(bizShowError); startInboxPoll(); } else { stopInboxPoll(); }
    try { publishPresent(); } catch (e) { /* ignore */ }
  }
  function syncMenuGroups() {
    $$('.tabs .menu-group').forEach(function (g) {
      g.classList.toggle('has-active', !!g.querySelector('button.active'));
    });
  }
  function closeMenus() { $$('.tabs .menu-group.open').forEach(function (g) { g.classList.remove('open'); }); }
  function initMenuGroups() {
    const nav = document.querySelector('.tabs');
    if (nav) {
      nav.addEventListener('click', function (ev) {
        const main = ev.target && ev.target.closest ? ev.target.closest('.menu-main') : null;
        if (main) {
          const g = main.closest('.menu-group');
          const touch = window.matchMedia && window.matchMedia('(hover: none)').matches;
          if (touch) {
            ev.preventDefault(); ev.stopPropagation();
            if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
            const was = g.classList.contains('open');
            closeMenus();
            if (!was) g.classList.add('open');
            return;
          }
          closeMenus();
          return;
        }
        if (ev.target && ev.target.closest && ev.target.closest('.menu-drop button')) closeMenus();
      }, true);
    }
    document.addEventListener('click', function (ev) {
      if (!ev.target || !ev.target.closest || !ev.target.closest('.tabs .menu-group')) closeMenus();
    });
    syncMenuGroups();
  }

  function initPanels() {
    const bd = document.getElementById('panelBackdrop'); if (bd) bd.addEventListener('click', closePanel);
    const pc = document.getElementById('panelClose'); if (pc) pc.addEventListener('click', closePanel);
    window.addEventListener('resize', function () { if (panelView) setPanelTop(); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && panelView) {
        const tm = document.getElementById('tradeModal'); if (tm && !tm.hidden) return;
        closePanel();
      }
    });
  }

  function setView(name) {
    if (name === 'world') name = 'office'; // v75: планета удалена
    if ((name === 'crm' || name === 'inbox' || name === 'bizdocs') && session && session.guest) name = 'office';
    if (PANEL_VIEW_NAMES[name]) { openPanel(name); return; }
    if (panelView) {
      const wasScene = sceneView || 'office';
      closePanelOverlay();
      if (name === wasScene) {
        view = name;
        $$('.tabs button').forEach(b => b.classList.toggle('active', b.getAttribute('data-view') === name));
        syncMenuGroups();
        try { publishPresent(); } catch (e) { /* ignore */ }
        return;
      }
    }
    closeMenus();
    sceneView = name;
    const prevName = view;
    const prevEl = document.getElementById('view-' + prevName);
    const nextEl = document.getElementById('view-' + name);
    const changed = prevName !== name;
    view = name;
    $$('.tabs button').forEach(b => b.classList.toggle('active', b.getAttribute('data-view') === name));
    syncMenuGroups();
    // плавная смена видов: старый вид уезжает вверх и гаснет, новый поднимается и проявляется
    if (changed) {
      if (prevEl && prevEl !== nextEl) {
        prevEl.classList.remove('view-in');
        prevEl.classList.add('view-out');
        clearTimeout(prevEl._vt);
        prevEl._vt = setTimeout(() => {
          prevEl.classList.remove('active', 'view-out');
        }, 210);
      }
      $$('.view').forEach(v => {
        if (v === nextEl || v === prevEl) return;
        clearTimeout(v._vt);
        v.classList.remove('active', 'view-out', 'view-in');
      });
      if (nextEl) {
        clearTimeout(nextEl._vt);
        nextEl.classList.remove('view-out');
        nextEl.classList.add('active');
        nextEl.classList.remove('view-in');
        void nextEl.offsetWidth; // перезапуск анимации
        nextEl.classList.add('view-in');
      }
    } else if (nextEl && !nextEl.classList.contains('active')) {
      nextEl.classList.add('active');
    }

    if (window.AIRoom) AIRoom.setActive(name === 'office');
    if (name === 'office' && window.AIRoom) setTimeout(() => AIRoom.resize(), 40);
    if (name === 'city') { if (!currentCountry) resetCountryHud(); startCity(); } else stopCity();
    if (name === 'world') { try { startWorld(); } catch (e) { /* ignore */ } } else { try { stopWorld(); } catch (e) { /* ignore */ } }
    if (name !== 'city') { const ch = document.getElementById('countryHud'); if (ch) ch.hidden = true; }
    if (name !== 'office') { closeAgentScreen(); closePcScreen(); }
    if (name === 'team') renderTeamItems();
    if (name === 'profile') renderProfile();
    if (name === 'tasks') { refreshTasksView(); startTasksPoll(); } else { stopTasksPoll(); }
    if (name === 'reports') loadReports();
    if (name === 'admin') renderAdmin();
    if (name !== 'office' && name !== 'city') { const ob = document.getElementById('onboardModal'); if (ob && !ob.hidden) ob.hidden = true; }
    if (name === 'crm') { loadBiz().then(renderCrm).catch(bizShowError); }
    if (name === 'bizdocs') { loadBiz().then(renderDocs).catch(bizShowError); }
    if (name === 'inbox') { loadBiz().then(renderInbox).catch(bizShowError); startInboxPoll(); } else { stopInboxPoll(); }
    try { publishPresent(); } catch (e) { /* ignore */ }
  }

// ------------------------------------------------ город ИИ-агентов (макро-уровень)
  let cityStarted = false;
  let cityLeaving = false;

  // город → офис: подлёт к зданию, затемнение, смена вида, прилёт камеры в офис
  function cityToOffice(id, toastName) {
    if (cityLeaving) return;
    cityLeaving = true;
    let finished = false;
    const finish = function () {
      if (finished) return;
      finished = true;
      const fade = document.getElementById('viewFade');
      const go = function () {
        switchOffice(id);
        setView('office');
        if (window.AIRoom && AIRoom.arriveFromCity) { try { AIRoom.arriveFromCity(); } catch (e) {} }
        setTimeout(function () {
          if (fade) fade.classList.remove('on');
          cityLeaving = false;
        }, 130);
        if (toastName) toast('Открыт офис: ' + toastName);
        setTimeout(function () { try { toast('Нажмите на сотрудника или на его компьютер — увидите, чем он занят'); } catch (e) { /* ignore */ } }, 1700);
      };
      if (fade) {
        fade.classList.add('on');
        setTimeout(go, 320);
      } else {
        go();
      }
    };
    if (window.AIRoomCity && AIRoomCity.flyTo) {
      AIRoomCity.flyTo(id, finish);
      // страховка, если подлёт не завершился
      setTimeout(function () { if (!finished) finish(); }, 1600);
    } else {
      finish();
    }
  }

  function cityItems() {
    return offices.map(function (o) {
      return {
        id: o.id,
        name: o.name || 'Офис',
        size: o.size || 0,
        color: officeColor(o),
        icon: officeIcon(o),
        kind: officeKindByName(o.name)
      };
    });
  }

  function startCity() {
    if (!window.AIRoomCity) { toast('Город недоступен — обновите страницу'); return; }
    if (!currentCountry && AIRoomCity.setTheme) { try { AIRoomCity.setTheme('home'); } catch (e) { /* ignore */ } }
    AIRoomCity.onPick(function (id) {
      const o = offices.find(x => x.id === id);
      cityToOffice(id, o ? o.name : '');
    });
    AIRoomCity.setData(cityItems());
    const nightOn = document.getElementById('screen-app').classList.contains('night');
    AIRoomCity.setNight(nightOn);
    const savedPreset = cityPresetName();
    const preset = nightOn ? 'night' : (savedPreset === 'night' ? 'day' : savedPreset);
    if (AIRoomCity.setTimePreset) { try { AIRoomCity.setTimePreset(preset); } catch (e) {} }
    renderCityPresets(preset);
    applyCityWeather();
    AIRoomCity.setActive(true);
    cityStarted = true;
    syncCityAuto();
    try { applyCityPanel(true); } catch (e) { /* ignore */ }
    updateCityCaption('overview');
    applyCityQuality(cityQuality);
    refreshCityStatus();
    if (cityStatusTimer) clearInterval(cityStatusTimer);
    cityStatusTimer = setInterval(refreshCityStatus, 6000);
    if (cityInfoTimer) clearInterval(cityInfoTimer);
    cityInfoTimer = setInterval(cityInfoTick, 4000);
    cityInfoTick();
    applyCitySeason(seasonNow, true);
    startCityClock();
    applySavedLogos();
  }

  function stopCity() {
    if (cityStarted && window.AIRoomCity) { AIRoomCity.setActive(false); cityStarted = false; }
    cityLeaving = false;
    if (cityAutoTimer) { clearInterval(cityAutoTimer); cityAutoTimer = null; }
    if (cityAmbOn && window.AIRoomCity && AIRoomCity.setAmbient) { try { AIRoomCity.setAmbient(false); } catch (e) {} cityAmbOn = false; const sb = document.querySelector('#cityTools [data-tool="sound"]'); if (sb) sb.classList.remove('active'); }
    if (cityTourOn) { cityTourOn = false; if (window.AIRoomCity && AIRoomCity.setTour) { try { AIRoomCity.setTour(false); } catch (e) {} } const tb = document.querySelector('#cityTools [data-tool="tour"]'); if (tb) tb.classList.remove('active'); }
    hideCityHover();
    if (cityStatusTimer) { clearInterval(cityStatusTimer); cityStatusTimer = null; }
    if (cityInfoTimer) { clearInterval(cityInfoTimer); cityInfoTimer = null; }
    const cap = document.getElementById('cityCaption'); if (cap) cap.hidden = true;
    const qp = document.getElementById('qaPanel'); if (qp) { qp.hidden = true; qaOpen = false; }
    const qt = document.getElementById('qaToast'); if (qt) qt.hidden = true;
    if (cityKiosk) exitKiosk();
    if (cityClockTimer) { clearInterval(cityClockTimer); cityClockTimer = null; }
    if (guideRunning) stopScenario();
    const pg = document.getElementById('pollGuest'); if (pg) { pg.hidden = true; pg.innerHTML = ''; }
  }

  // ------------------------------------------------------------- team and chat
  const chats = new Map();
  let activeChat = -1;

  const LEAD = -1;
  const LEAD_NAME = 'Тим-лид';

  let teamMode = 'all';
  let chatOffice = '';

  function chatKey(i, officeId) {
    if (i === LEAD) return 'lead-' + (officeId || chatOffice || activeOfficeId);
    return 'agent-' + (officeId || chatOffice || activeOfficeId) + '-' + i;
  }

  function getChat(i) {
    const k = chatKey(i);
    if (!chats.has(k)) chats.set(k, []);
    return chats.get(k);
  }

  function teamAgents() {
    if (!window.AIRoom) return [];
    return AIRoom.getTeam();
  }

  function renderTeamItems() {
    const box = document.getElementById('team-items');
    if (!box) return;
    box.innerHTML = '';

    const plan = currentPlan();
    const groups = teamMode === 'all'
      ? offices.slice()
      : offices.filter(o => o.id === teamMode);

    groups.forEach(office => {
      const oidx = offices.indexOf(office);
      const dname = officeDisplayName(office, oidx);
      const head = document.createElement('div');
      head.className = 'team-group';
      head.style.borderLeftColor = officeColor(office);
      head.textContent = plan.caps.lead
        ? dname + ' · ' + office.size + ' + лид'
        : dname + ' · ' + office.size + ' ' + (office.size === 1 ? 'агент' : 'агента');
      if (dname !== office.name) head.title = 'Офис: ' + office.name;
      box.appendChild(head);

      // свой тим-лид у каждого офиса — только в полной версии
      if (plan.caps.lead) {
        const lead = document.createElement('button');
        const leadActive = activeChat === LEAD && (chatOffice === office.id || (office.id === activeOfficeId && !chatOffice));
        lead.className = 'titem lead' + (leadActive ? ' active' : '');
        const leadBadge = unreadOf(LEAD, office.id);
        lead.innerHTML = '<span class="av">🧭</span>' +
          '<span><span class="tname">Тим-лид</span><span class="trole">' + escapeHtml(dname) + '</span></span>' +
          (leadBadge ? '<span class="unread">' + leadBadge + '</span>' : '');
        lead.onclick = () => openChat(LEAD, office.id);
        box.appendChild(lead);
      }

      const team = teamForOffice(office);
      const live = (office.id === activeOfficeId) ? teamAgents() : [];

      team.forEach((a, i) => {
        const btn = document.createElement('button');
        const isActive = activeChat === i && (chatOffice === office.id || (office.id === activeOfficeId && !chatOffice));
        btn.className = 'titem' + (isActive ? ' active' : '');
        const badge = unreadOf(i, office.id);
        const status = live[i] && live[i].status ? live[i].status : a.role;
        btn.innerHTML = '<span class="av">' + avatarEmoji(i, office) + '</span>' +
          '<span><span class="tname">' + escapeHtml(a.name) + '</span>' +
          '<span class="trole">' + escapeHtml(status || '') + '</span></span>' +
          (badge ? '<span class="unread">' + badge + '</span>' : '');
        btn.onclick = () => openChat(i, office.id);
        box.appendChild(btn);
      });
    });
  }

  function openChat(i, officeId) {
    // у каждого офиса своё помещение и свой тим-лид (в бете тим-лида нет)
    if (i === LEAD && !currentPlan().caps.lead) i = 0;
    const targetOffice = officeId || activeOfficeId;
    chatOffice = targetOffice;
    activeChat = i;

    const office = officeById(chatOffice);
    const list = teamForOffice(office);
    const title = $('#chat-title');
    const sub = $('#chat-sub');

    const odept = officeDisplayName(office);
    if (i === LEAD) {
      title.textContent = '🧭 ' + LEAD_NAME + ' · ' + odept;
      sub.textContent = 'ставит задачи и распределяет работу';
    } else {
      const a = list[i];
      title.textContent = a ? (avatarEmoji(i, office) + ' ' + a.name) : 'Агент';
      sub.textContent = a ? ((a.role || '') + ' · ' + odept) : odept;
    }

    clearUnread(i, chatOffice);

    if (getChat(i).length === 0) {
      if (i === LEAD) {
        getChat(i).push({ who: 'them', text: 'На связи. Опишите задачу — передам её сотрудникам отдела «' + odept + '», ответ придёт в личном чате исполнителя.' });
      } else if (list[i]) {
        getChat(i).push({ who: 'them', text: 'Привет. Я ' + list[i].name + ' — ' + (list[i].role || 'в команде') + '. Чем помочь?' });
      }
    }

    renderChat();
    renderTeamItems();
  }

  function renderChat() {
    const log = $('#chat-log');
    if (!log) return;
    log.innerHTML = '';
    getChat(activeChat).forEach(m => {
      if (m.who === 'sys') {
        const d = document.createElement('div');
        d.className = 'msg sys';
        d.textContent = m.text;
        log.appendChild(d);
        return;
      }
      const d = document.createElement('div');
      d.className = 'msg ' + (m.who === 'me' ? 'me' : 'them');
      if (m.who !== 'me' && m.name) {
        const who = document.createElement('span');
        who.className = 'who';
        who.textContent = m.name;
        d.appendChild(who);
      }
      if (m.voice) {
        const wrap = document.createElement('div');
        wrap.className = 'voice-msg';
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.src = m.voice;
        wrap.appendChild(audio);
        d.appendChild(wrap);
      } else {
        d.appendChild(document.createTextNode(m.text));
      }
      log.appendChild(d);
    });
    log.scrollTop = log.scrollHeight;
  }

  function addMessage(i, who, text, name, officeId, voice) {
    const key = chatKey(i, officeId);
    if (!chats.has(key)) chats.set(key, []);
    chats.get(key).push({ who, text, name, voice: voice || null });

    const msgOffice = officeId || chatOffice || activeOfficeId;
    if (who === 'them' && text) {
      try { if (window.AIRoomCity && AIRoomCity.pingOffice) AIRoomCity.pingOffice(msgOffice, text); } catch (e) { /* ignore */ }
      try { if (ttsOn) speakText(text, i); } catch (e) { /* ignore */ }
    }
    const viewing = (i === activeChat) && (msgOffice === chatOffice);
    if (viewing) renderChat();
    else if (who === 'them') bumpUnread(i, msgOffice);
  }

  function typing(i) {
    const log = $('#chat-log');
    if (i !== activeChat || !log) return null;
    const d = document.createElement('div');
    d.className = 'typing';
    d.innerHTML = 'печатает<i>.</i><i>.</i><i>.</i>';
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }

  function replyLater(i, text, delay) {
    const box = typing(i);
    setTimeout(() => {
      if (box && box.parentNode) box.parentNode.removeChild(box);
      addMessage(i, 'them', text);
    }, delay);
  }

  function shortTask(text) {
    const clean = String(text).replace(/\s+/g, ' ').trim();
    return clean.length > 26 ? clean.slice(0, 26) + '…' : clean;
  }

  // ------------------------------------------------------------ модель: ответы
  function leadSystemPrompt(agents) {
    const roster = agents.map((a, i) => i + ' — ' + a.name + ' (' + (a.role || 'специалист') + ')').join('; ');
    return 'Ты — тим-лид команды ИИ-агентов в офисе. Тебя зовут Тим-лид.\n' +
      'Команда: ' + roster + '.\n' +
      'Пользователь ставит задачу. Разложи её на 2-4 шага и распредели по агентам, чьи роли подходят лучше всего.\n' +
      'Отвечай по-русски, кратко и по делу, без таблиц и markdown.\n' +
      'Верни строго JSON: {"reply": "текст для пользователя с планом, 2-4 предложения", "tasks": [{"agent": 0, "task": "короткая формулировка до 40 символов"}]}';
  }

  const HUMAN_STYLE =
    'Ты живой человек в небольшой команде, а не бот и не ассистент. Пиши так, как пишут в мессенджере коллеге: ' +
    'разговорно, простыми фразами, можно начинать со «Слушай», «Смотри», «Ок». ' +
    'Запрещено: «Конечно!», «Как я могу помочь», «Как ИИ», канцелярит, нумерованные списки, повтор вопроса пользователя, ' +
    'фразы вроде «надеюсь, это поможет». Не представляйся, если не спросили. ' +
    'Отвечай по-русски, 2-4 живых предложения, от первого лица, с конкретикой, а не общими словами.';

  function agentSystemPrompt(agent) {
    return 'Ты — ' + agent.name + ', ' + (agent.role || 'специалист') + '.\n' + HUMAN_STYLE + '\n' +
      'Если задача не твоя — скажи, к кому её передать. Если не хватает данных — задай один живой уточняющий вопрос.';
  }

  // --------------------------------------------------- маршрутизация по отделам
  const DEPT_RULES = [
    { kind: 'юристы', words: /(юрист|юрид|правов|договор|аренд|оферт|соглашени|суд|иск|закон|лиценз|legal|комплаенс|претенз|риск|nda)/i },
    { kind: 'разработка', words: /(разработ|код|программ|баг|фич|api|сервер|деплой|архитектур|backend|frontend|devops|релиз|интеграц|верстк)/i },
    { kind: 'маркетинг', words: /(маркет|реклам|продвиж|бренд|смм|smm|контент|кампани|трафик|воронк)/i },
    { kind: 'финансы', words: /(финанс|бюджет|налог|бухгалт|деньг|инвест|прибыл|выручк|смет|зарплат)/i },
    { kind: 'hr', words: /(найм|ваканс|рекрут|персонал|сотрудник|онбординг|увольн|hr)/i },
    { kind: 'дизайн', words: /(дизайн|макет|интерфейс|ui|ux|логотип)/i },
    { kind: 'поддержка', words: /(поддержк|клиент|тикет|жалоб|обращени|сервис)/i },
    { kind: 'аналитика', words: /(аналитик|метрик|данн|исследован|отчет|отчёт|дашборд)/i },
    { kind: 'продажи', words: /(продаж|сделк|воронк продаж|лидоген|b2b)/i },
    { kind: 'закупки', words: /(закуп|поставщ|снабжен|склад|логистик)/i },
    { kind: 'it', words: /(айти|техподдержк|системн|инфраструктур|сервер)/i }
  ];

  const DEPT_HINTS = {
    'юристы': 'правовые вопросы, договоры, риски и комплаенс',
    'разработка': 'разработка, архитектура, баги и релизы',
    'маркетинг': 'маркетинг, реклама, продвижение и контент',
    'продажи': 'продажи и работа со сделками',
    'закупки': 'закупки, поставщики и логистика',
    'it': 'ИТ-инфраструктура и техподдержка',
    'финансы': 'финансы, бюджеты, налоги и отчётность',
    'hr': 'найм, персонал и онбординг',
    'дизайн': 'интерфейсы, макеты и визуал',
    'поддержка': 'клиентские обращения и поддержка',
    'аналитика': 'данные, метрики и исследования',
    'общий': 'общие вопросы компании'
  };

  function officeKind(name) {
    const n = String(name || '').toLowerCase();
    for (const r of DEPT_RULES) if (r.words.test(n)) return r.kind;
    return 'общий';
  }

  function activeOfficeIndex() {
    return Math.max(0, offices.findIndex(o => o.id === activeOfficeId));
  }

  function detectDepartment(text) {
    const t = String(text || '').toLowerCase();
    let best = null;

    offices.forEach((o, index) => {
      const name = String(o.name || '').toLowerCase().replace(/^отдел\s+/, '').trim();
      const kind = officeKind(o.name);
      let score = 0;

      if (name.length > 2 && t.indexOf(name) !== -1) score += 5;

      if (kind !== 'общий') {
        const rule = DEPT_RULES.find(r => r.kind === kind);
        if (rule && rule.words.test(t)) score += 3;

        // слова из профиля отдела в тексте вопроса
        if (rule) {
          const words = rule.words.source.replace(/[()|\\]/g, '').split('|');
          for (const w of words) {
            if (w.length > 3 && t.indexOf(w) !== -1) { score += 1; break; }
          }
        }
      }

      if (!best || score > best.score) best = { index, office: o, kind, score };
    });

    if (best && best.score >= 2 && best.office && best.office.size > 0) return best;
    if (offices.length === 1) return { index: 0, office: offices[0], kind: officeKind(offices[0].name), score: 1 };
    return null;
  }

  function deptSystemPrompt(dept) {
    const hint = DEPT_HINTS[dept.kind] || DEPT_HINTS['общий'];
    return 'Ты — сотрудник отдела «' + dept.office.name + '». Профиль отдела: ' + hint + '.\n' + HUMAN_STYLE + '\n' +
      'Ответь по существу, как коллега из этого отдела. Не пересказывай вопрос. ' +
      'Если вопрос не ваш — одной фразой скажи, кому его передать.';
  }

  function deptFallbackReply(dept, text) {
    const hint = DEPT_HINTS[dept.kind] || 'общие вопросы';
    return 'Взяли в работу — это как раз наша зона: ' + hint + '. ' +
      'Нужно немного времени, чтобы свериться с деталями. Скиньте, если есть документы или цифры по вопросу, так пойдёт быстрее.';
  }

  async function routeToDepartment(text, dept, agents) {
    addMessage(LEAD, 'sys', '→ Отдел «' + dept.office.name + '»: вопрос передан (' + (DEPT_HINTS[dept.kind] || 'профиль отдела') + ')');

    if (dept.index === activeOfficeIndex() && window.AIRoom) {
      const label = 'вопрос: ' + shortTask(text).slice(0, 24);
      AIRoom.assignTask(0, label, 25 + Math.random() * 20);
    }

    const box = typing(LEAD);
    try {
      const raw = await callModel({
        system: deptSystemPrompt(dept),
        messages: modelHistory(LEAD, 8),
        temperature: 0.6
      });
      if (box && box.parentNode) box.parentNode.removeChild(box);
      addMessage(LEAD, 'them', String(raw).trim(), 'Отдел «' + dept.office.name + '»');
    } catch (e) {
      if (box && box.parentNode) box.parentNode.removeChild(box);
      addMessage(LEAD, 'them', deptFallbackReply(dept, text), 'Отдел «' + dept.office.name + '»');
      if (e && e.message) addMessage(LEAD, 'sys', 'Модель недоступна: ' + e.message + '. Ответ по шаблону.');
    }
  }

  const unread = new Map();

  function unreadOf(i, officeId) { return unread.get(chatKey(i, officeId)) || 0; }

  function clearUnread(i, officeId) {
    if (unread.delete(chatKey(i, officeId))) renderTeamItems();
  }

  function bumpUnread(i, officeId) {
    const key = chatKey(i, officeId);
    unread.set(key, (unread.get(key) || 0) + 1);
    renderTeamItems();
  }

  function pickAgentIndex(team, kind) {
    const map = {
      'юристы': 0, 'разработка': 1, 'аналитика': 2, 'финансы': 2,
      'маркетинг': 5, 'дизайн': 6, 'hr': 8, 'поддержка': 9, 'общий': 0,
      'продажи': 5, 'закупки': 2, 'it': 1
    };
    const idx = map[kind];
    if (typeof idx === 'number' && idx >= 0 && idx < team.length) return idx;
    return 0;
  }

  async function leadTurn(text) {
    // тим-лид офиса передаёт задачу сотруднику своего отдела
    const officeId = chatOffice || activeOfficeId;
    if (officeId !== activeOfficeId) {
      switchOffice(officeId);
      await new Promise(r => setTimeout(r, 150));
    }

    const team = teamAgents();
    if (!team.length) {
      replyLater(LEAD, 'В этом офисе пока нет сотрудников — добавьте их.', 400);
      return;
    }

    const idx = pickAgentIndex(team, 'общий');
    const agent = team[idx] || { name: 'специалист', role: 'специалист' };
    const office = offices.find(o => o.id === activeOfficeId) || { name: 'офис' };

    replyLater(LEAD, 'Передал задачу в отдел «' + office.name + '» — взяла ' + agent.name + ' (' + agent.role + '). Ответ придёт в личном чате.', 450);

    setTimeout(() => runDelegated(idx, agent, office.name, text, activeOfficeId), 1400);
  }

  async function runDelegated(idx, agent, officeName, text, officeId) {
    const system = 'Ты — ' + agent.name + ', ' + agent.role + ' в отделе «' + officeName + '».\n' + HUMAN_STYLE + '\n' +
      'Тим-лид передал тебе задачу, ты уже в курсе контекста. Отвечай как человек, который взял работу и говорит по делу. ' +
      'Если не хватает данных — задай один живой уточняющий вопрос.';

    let answer = '';
    try {
      answer = await callModel({
        system: system,
        messages: [{ role: 'user', content: text }],
        temperature: 0.6
      });
    } catch (e) {
      answer = offlineReply({ name: agent.name, role: agent.role }, text);
    }

    addMessage(idx, 'them', String(answer).trim(), agent.name, officeId);

    if (activeChat !== idx) {
      toast(agent.name + ' прислал ответ — откройте его в личном чате');
    }
    addMessage(LEAD, 'sys', '← ' + agent.name + ': ответ готов, он в личном чате');
  }
  function leadFallback(text) {
    const agents = teamAgents();
    const short = shortTask(text);
    const items = agents.map((a, i) => ({ agent: i, label: (a.role || 'задача') + ': ' + short }));

    const roster = agents.map(a => a.name + ' — ' + (a.role || 'задача')).join(', ');
    replyLater(LEAD, 'Принял. Задача на «' + short + '». Разложил по людям: ' + roster +
      '. Каждый вернётся с результатом в своём чате — глянь, когда будет готово.', 700);

    items.forEach((p, idx) => {
      setTimeout(() => {
        if (!window.AIRoom) return;
        AIRoom.assignTask(p.agent, p.label, 30 + Math.random() * 25);
        addMessage(p.agent, 'them', 'Взял в работу: ' + p.label + '. Отпишусь, когда будет результат.', agents[p.agent].name);
        addMessage(LEAD, 'sys', '→ ' + agents[p.agent].name + ': ' + p.label);
      }, 1200 + idx * 700);
    });
  }

  async function agentTurn(i, text) {
    const agents = teamAgents();
    const agent = agents[i];
    if (!agent) return;
    const box = typing(i);

    try {
      const raw = await callModel({
        system: agentSystemPrompt(agent),
        messages: modelHistory(i, 10),
        temperature: 0.7
      });
      if (box && box.parentNode) box.parentNode.removeChild(box);
      addMessage(i, 'them', String(raw).trim(), agent.name);
    } catch (e) {
      if (box && box.parentNode) box.parentNode.removeChild(box);
      if (!demoMode) addMessage(i, 'sys', 'Не удалось получить ответ модели: ' + e.message + '. Отвечаю по существу, из локальных знаний.');
      agentFallback(i, text);
    }
  }

  const ROLE_SKILLS = {
    'архитектура': 'спроектировать схему, разложить задачу на модули и оценить риски',
    'разработка': 'разобрать код, починить баг и довести до релиза',
    'анализ': 'собрать метрики, проверить данные и посчитать эффект',
    'тестирование': 'проверить сценарии, найти слабые места и описать баги',
    'дизайн': 'собрать макеты, привести интерфейс к одному стилю',
    'маркетинг': 'спланировать продвижение и посчитать стоимость лида',
    'финансы': 'посчитать бюджет, смету и риски по деньгам',
    'документация': 'описать процессы и собрать инструкции',
    'менеджмент': 'разложить задачу на шаги и распределить людей',
    'юрист': 'проверить документы, оценить риски и подготовить правовую позицию',
    'продаж': 'найти клиента, провести сделку и закрыть возражения',
    'поддержк': 'разобрать обращение, решить проблему и вернуть клиента в строй',
    'рекрут': 'найти кандидата, провести собеседование и вывести на оффер',
    'hr': 'выстроить найм, адаптацию и работу с командой',
    'тест': 'проверить сценарии, найти слабые места и описать баги',
    'devops': 'настроить серверы, деплой и мониторинг',
    'qa': 'проверить качество и не пропустить баг в релиз',
    'закуп': 'найти поставщика, сверить условия и закрыть поставку',
    'логист': 'выстроить маршрут и сроки поставки'
  };

  function roleSkill(role) {
    const r = String(role || '').toLowerCase();
    for (const key of Object.keys(ROLE_SKILLS)) {
      if (r.indexOf(key) !== -1) return ROLE_SKILLS[key];
    }
    return 'разобраться в задаче и довести её до результата';
  }

  function pickVariant(list) {
    return list[(Math.random() * list.length) | 0];
  }

  function offlineReply(agent, text) {
    const raw = String(text || '').trim();
    const t = raw.toLowerCase();
    const role = (agent && agent.role) || 'специалист';
    const name = (agent && agent.name) || 'сотрудник';
    const words = raw.split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
    const isQuestion = /\?\s*$/.test(raw);

    if (/^(привет|здравствуй|здравствуйте|добрый (день|вечер)|хай|hello|hi|ку)\b/.test(t) ||
        /как (меня )?слышно|проверка связи|тест(ирую)?/.test(t)) {
      return pickVariant([
        'Привет! Слышу тебя хорошо — и голосовое читается чётко. Что нужно сделать?',
        'Привет. Я на связи, всё слышно. Опиши задачу — возьмусь.',
        'Здравствуй! Слышимость отличная. С чего начнём?'
      ]);
    }

    if (/что (ты )?умеешь|что можете|твои (задачи|функции)|чем (ты )?занимаешься|помощь|help/.test(t)) {
      return 'Я ' + name + ', ' + role + '. Могу ' + roleSkill(role) + '. ' +
        'Дай вводные — распишу шаги и скажу, что понадобится с твоей стороны.';
    }

    if (/спасибо|благодар|спс\b|thanks/.test(t)) {
      return pickVariant([
        'Не за что. Если что-то ещё — пиши, я рядом.',
        'Пожалуйста! Обращайся, если понадобится.'
      ]);
    }

    if (/тариф|цена|стоимост|сколько стоит|подписк|оплат/.test(t)) {
      return 'Доступ к сервису — по приглашению администратора. Публичных тарифов нет, условия доступа обсуждаются индивидуально.';
    }

    if (isQuestion) {
      return pickVariant([
        'По «' + words + '» отвечу точнее, если уточнишь два момента: что уже есть и какой результат нужен. Тогда сразу предложу рабочий вариант.',
        'Чтобы не гадать: важнее скорость или надёжность? От этого зависит, какой путь предложу по «' + words + '».',
        'По «' + words + '» вижу пару вариантов. Скажи, какие есть ограничения — по срокам или бюджету, — и я соберу план.'
      ]);
    }

    return pickVariant([
      'Понял по «' + words + '». Смотрю в эту сторону: ' + roleSkill(role) + '. Уточню детали и вернусь с конкретикой.',
      'Взял в работу: ' + words + '. Первым делом проверю вводные, потом соберу решение. Если есть материалы — скинь.',
      'Принял. По этой задаче начну с базовой проверки, дальше дам конкретные шаги. Нужна от тебя фактура — что уже сделано.'
    ]);
  }

  function agentFallback(i, text) {
    const agents = teamAgents();
    const a = agents[i];
    const answer = offlineReply(a, text);
    replyLater(i, answer, 600 + Math.random() * 500);
  }

  let mediaRec = null;
  let recChunks = [];
  let recStart = 0;
  let recStopTimer = null;
  let recTick = null;
  let recRecognizer = null;
  let recTranscript = '';
  let recPending = false;

  function micSupported() {
    return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function speechOnlySupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  function setMicState(on) {
    const btn = document.getElementById('chat-mic');
    if (!btn) return;
    btn.classList.remove('asking');
    btn.classList.toggle('rec', on);
    btn.title = on ? 'Остановить запись' : 'Голосовое сообщение';
  }

  function setMicAsking(on) {
    const btn = document.getElementById('chat-mic');
    if (!btn) return;
    btn.classList.toggle('asking', on);
    if (on) btn.title = 'Запрашиваю доступ к микрофону…';
  }

  function sendVoiceAsText(text) {
    const value = String(text || '').trim();
    if (!value) return false;
    if (activeChat === LEAD) leadTurn(value);
    else agentTurn(activeChat, value);
    return true;
  }

  function startSpeechOnly() {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) { toast('Браузер не умеет записывать звук. Напишите текстом.'); return; }
    recRecognizer = new Rec();
    recRecognizer.lang = 'ru-RU';
    recRecognizer.interimResults = false;
    recRecognizer.maxAlternatives = 1;
    recRecognizer.onresult = ev => {
      let text = '';
      try { text = ev.results[0][0].transcript || ''; } catch (e) { text = ''; }
      if (text) sendVoiceAsText(text);
    };
    recRecognizer.onerror = ev => {
      setMicState(false);
      toast(ev && ev.error === 'not-allowed'
        ? 'Разрешите доступ к микрофону в настройках браузера'
        : 'Не удалось распознать речь');
    };
    recRecognizer.onend = () => setMicState(false);
    try { recRecognizer.start(); setMicState(true); toast('Говорите — текст появится в чате'); }
    catch (e) { setMicState(false); toast('Не удалось включить микрофон'); }
  }

  async function toggleVoice() {
    if (mediaRec && mediaRec.state === 'recording') {
      try { mediaRec.stop(); } catch (e) { setMicState(false); }
      return;
    }
    if (recPending) { toast('Подождите, запрашиваю доступ к микрофону'); return; }
    if (!micSupported()) {
      if (speechOnlySupported()) { startSpeechOnly(); return; }
      toast('Браузер не поддерживает микрофон. Напишите текстом.');
      return;
    }

    recPending = true;
    setMicAsking(true);
    toast('Запрашиваю доступ к микрофону — подтвердите запрос в браузере');
    const askTimer = setTimeout(() => {
      if (recPending) {
        recPending = false;
        setMicAsking(false);
        toast('Браузер не дал доступ к микрофону. Разрешите его в настройках сайта (значок замка в адресной строке).');
      }
    }, 9000);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      clearTimeout(askTimer);
      recChunks = [];
      recTranscript = '';
      recStart = Date.now();
      mediaRec = new MediaRecorder(stream);

      mediaRec.ondataavailable = ev => { if (ev.data && ev.data.size) recChunks.push(ev.data); };

      mediaRec.onstop = () => {
        recPending = false;
        stream.getTracks().forEach(t => t.stop());
        setMicState(false);
        clearTimeout(recStopTimer);
        clearInterval(recTick);
        if (recRecognizer) { try { recRecognizer.stop(); } catch (e) {} }

        const seconds = Math.max(1, Math.round((Date.now() - recStart) / 1000));
        if (!recChunks.length) {
          const text = (recTranscript || '').trim();
          if (text) { sendVoiceAsText(text); toast('Записал только текст'); }
          else toast('Не удалось записать звук — попробуйте ещё раз');
          return;
        }
        const blob = new Blob(recChunks, { type: recChunks[0].type || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        addMessage(activeChat, 'me', '', undefined, undefined, url);

        setTimeout(() => {
          const text = (recTranscript || '').trim();
          if (text) {
            if (activeChat === LEAD) leadTurn(text);
            else agentTurn(activeChat, text);
          } else if (activeChat === LEAD) {
            addMessage(LEAD, 'them', 'Голосовое получил. Расшифровки нет — браузер не поддерживает распознавание речи. Напишите текстом, так разберусь быстрее.', 'Тим-лид');
          } else {
            addMessage(activeChat, 'them', 'Голосовое получил, но расшифровать не смог — браузер не поддерживает распознавание. Напишите текстом, пожалуйста.', 'Агент', chatOffice);
          }
        }, 300);
      };

      mediaRec.start();
      recPending = false;
      setMicAsking(false);

      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (Rec) {
        recRecognizer = new Rec();
        recRecognizer.lang = 'ru-RU';
        recRecognizer.interimResults = false;
        recRecognizer.maxAlternatives = 1;
        recRecognizer.onresult = ev => {
          try { recTranscript = ev.results[0][0].transcript || ''; } catch (e) { recTranscript = ''; }
        };
        recRecognizer.onerror = () => {};
        try { recRecognizer.start(); } catch (e) {}
      }

      setMicState(true);
      recTick = setInterval(() => {
        const btn = document.getElementById('chat-mic');
        if (!btn) return;
        const s = Math.round((Date.now() - recStart) / 1000);
        btn.title = 'Идёт запись: ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' — нажмите, чтобы отправить';
      }, 1000);
      toast('Идёт запись — нажмите микрофон ещё раз, чтобы отправить');
      recStopTimer = setTimeout(() => { if (mediaRec && mediaRec.state === 'recording') mediaRec.stop(); }, 60000);
    } catch (e) {
      recPending = false;
      setMicAsking(false);
      setMicState(false);
      clearInterval(recTick);
      const name = (e && e.name) || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        toast('Доступ к микрофону запрещён. Разрешите его в настройках браузера для этого сайта.');
      } else if (name === 'NotFoundError') {
        toast('Микрофон не найден на устройстве.');
      } else {
        toast('Не удалось включить микрофон. Проверьте разрешения.');
      }
    }
  }

  function handleSend(e) {
    if (e) e.preventDefault();
    const input = $('#chat-input');
    const text = (input.value || '').trim();
    if (!text) return;
    input.value = '';

    addMessage(activeChat, 'me', text);

    if (activeChat === LEAD) leadTurn(text);
    else agentTurn(activeChat, text);
  }

  // ----------------------------------------------------------------- settings
  const MODEL_PROVIDERS = {
    deepseek: {
      label: 'DeepSeek', keyLabel: 'API-ключ DeepSeek', placeholder: 'sk-...',
      models: ['deepseek-chat', 'deepseek-reasoner'],
      hint: 'Ключ из platform.deepseek.com. Ключ сохраняется на вашем сервере и используется для чатов и фоновых задач.'
    },
    openai: {
      label: 'ChatGPT (OpenAI)', keyLabel: 'API-ключ OpenAI', placeholder: 'sk-...',
      models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'o4-mini'],
      hint: 'Ключ из platform.openai.com. Модели: gpt-4o-mini (быстрая и дешёвая), gpt-4o (умнее).'
    },
    anthropic: {
      label: 'Claude (Anthropic)', keyLabel: 'API-ключ Anthropic', placeholder: 'sk-ant-...',
      models: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest', 'claude-3-opus-latest'],
      hint: 'Ключ из console.anthropic.com. Sonnet — баланс, Haiku — дешевле, Opus — сильнее.'
    },
    yandex: {
      label: 'Алиса AI / YandexGPT', keyLabel: 'API-ключ Yandex Cloud', placeholder: 'AQVN...',
      models: ['yandexgpt-lite', 'yandexgpt', 'glm-5.4/latest'], folder: true,
      hint: 'Ключ — в AI Studio (aistudio.yandex.ru) или консоли Yandex Cloud: «Создать API-ключ». Нужны Folder ID каталога и привязанный платёжный аккаунт. YandexGPT: yandexgpt-lite / yandexgpt. Партнёрские модели (GLM 5.4 и др.): впишите ID из каталога, например glm-5.4/latest.'
    },
    gigachat: {
      label: 'GigaChat (Сбер)', keyLabel: 'Ключ авторизации GigaChat (Base64)', placeholder: 'Base64 client_id:client_secret',
      models: ['GigaChat', 'GigaChat-Pro'],
      hint: 'Вставьте Authorization Key из кабинета GigaChat (кнопка «Получить ключ»). Это Base64-строка Client ID:Client Secret. Модели: GigaChat, GigaChat-Pro.'
    },
    custom: {
      label: 'Другой OpenAI-совместимый', keyLabel: 'API-ключ', placeholder: 'ключ провайдера',
      models: ['gpt-4o-mini'], base: true,
      hint: 'Подойдёт любой сервис с OpenAI-совместимым API: укажите Base URL (…/v1), модель и ключ.'
    }
  };

  function applyProviderUI(keepModel) {
    const prov = MODEL_PROVIDERS[modelCfg.provider] || MODEL_PROVIDERS.deepseek;
    const keyLabel = $('#m-key-label');
    if (keyLabel) keyLabel.textContent = prov.keyLabel;
    const keyInput = $('#m-key');
    if (keyInput) keyInput.placeholder = prov.placeholder;
    const baseWrap = $('#m-base-wrap');
    if (baseWrap) baseWrap.hidden = !prov.base;
    const folderWrap = $('#m-folder-wrap');
    if (folderWrap) folderWrap.hidden = !prov.folder;
    const key2Wrap = $('#m-key2-wrap');
    if (key2Wrap) key2Wrap.hidden = !prov.key2;
    const hint = $('#m-hint');
    if (hint) hint.textContent = prov.hint || '';
    const modelInput = $('#m-model');
    if (modelInput) {
      modelInput.placeholder = prov.models[0] || '';
      if (!keepModel || prov.models.indexOf(modelInput.value) === -1) modelInput.value = prov.models[0] || '';
    }
  }

  function openModelModal() {
    const modal = $('#modelModal');
    if (!modal) return;
    const sel = $('#m-provider');
    if (sel) sel.value = modelCfg.provider || 'deepseek';
    const chips = document.querySelectorAll('#m-provider-chips .prov-chip');
    chips.forEach(function (ch) { ch.classList.toggle('active', ch.dataset.prov === (modelCfg.provider || 'deepseek')); });
    $('#m-key').value = modelCfg.key || '';
    $('#m-base').value = modelCfg.baseUrl || '';
    $('#m-folder').value = modelCfg.folder || '';
    $('#m-key2').value = modelCfg.secondaryKey || '';
    const m = $('#m-model');
    if (m) m.value = modelCfg.model || '';
    applyProviderUI(true);
    const st = $('#m-status');
    st.className = 'status';
    st.textContent = !serverOk
      ? 'Сервер не запущен. Выполните: node server.js и откройте http://127.0.0.1:8787'
      : 'Выберите провайдера, вставьте ключ и нажмите «Сохранить и проверить».';
    modal.hidden = false;
  }

  function closeModelModal() {
    const modal = $('#modelModal');
    if (modal) modal.hidden = true;
  }

  async function saveModel() {
    const prov = $('#m-provider').value || 'deepseek';
    modelCfg = normalizeModelCfg({
      provider: prov,
      key: ($('#m-key').value || '').trim(),
      model: ($('#m-model').value || '').trim() || (MODEL_PROVIDERS[prov] || {}).models[0] || '',
      baseUrl: ($('#m-base').value || '').trim(),
      folder: ($('#m-folder').value || '').trim(),
      secondaryKey: ($('#m-key2').value || '').trim()
    });
    store.set(MODEL_KEY, modelCfg);

    const st = $('#m-status');
    st.className = 'status';
    st.textContent = 'Проверяю подключение…';

    const ok = await probeServer();
    if (!ok) {
      st.className = 'status err';
      st.textContent = 'Сервер не отвечает. Запустите node server.js в папке проекта.';
      return;
    }

    try {
      const r = await fetch('/api/model-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(modelCfg)
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || 'Проверка не прошла');
      st.className = 'status ok';
      st.textContent = 'Модель ответила: ' + String(d.text || '').trim().slice(0, 80) + ' (' + d.provider + ' · ' + d.model + ')';
      if (session && session.token) {
        try {
          await fetch('/api/model-key', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-auth-token': session.token },
            body: JSON.stringify(modelCfg)
          });
          st.textContent += ' · сохранено для фоновых задач';
        } catch (e) { /* не критично */ }
      }
      updateModelDot();
      toast('Модель подключена');
    } catch (e) {
      st.className = 'status err';
      st.textContent = 'Не удалось: ' + e.message;
      updateModelDot();
    }
  }

  // --------------------------------------------------------------- application
  function enterApp() {
    stopAuthBackground();
    $('#screen-auth').hidden = true;
    $('#screen-app').hidden = false;

    const u = currentUser();
    $('#user-label').textContent = u ? (u.name || u.email || u.phone) : 'гость';
    $('#user-label').title = u ? (u.email || u.phone || '') : '';

    offices = store.get(OFFICES_KEY, offices);
    activeOfficeId = store.get(OFFICE_ACTIVE_KEY, activeOfficeId);

    loadProfile();
    applyProfile();
    applyPlan();
    const at = document.getElementById('adminTab');
    if (at) at.hidden = !isStaff();
    $$('.tabs button.needs-auth').forEach(function (b) { b.hidden = !!(session && session.guest); });
    $$('.tabs .menu-group.needs-auth').forEach(function (g) { g.hidden = !!(session && session.guest); });
    if (session && session.guest) {
      $$('.tabs .menu-group[data-group="team"], .tabs .menu-group[data-group="account"]').forEach(function (g) { g.hidden = true; });
    }
    reportVisit();
    startSessionWatch();

    // сервер — источник истины: сверяем токен и права
    (async () => {
      const u2 = currentUser();
      if (!u2 || !u2.token) return;
      try {
        const me = await fetch('/api/me', { headers: { 'x-auth-token': u2.token } });
        if (me.status === 401 || me.status === 403) {
          // токен устарел — просим войти заново
          session = null;
          store.del(SESSION_KEY);
          $('#screen-app').hidden = true;
          $('#screen-auth').hidden = false;
          startAuthBackground();
          setAuthTab('login');
          setAuthMode('login');
          setAuthError('Сессия устарела. Войдите заново — аккаунт владельца уже есть в базе.');
          return;
        }
        const info = await me.json().catch(() => null);
        if (info && info.user) {
          serverRole = info.user.role;
          session.role = info.user.role;
          session.limits = info.user.limits || session.limits;
          session.plan = info.user.plan || session.plan;
          session.trialEndsAt = Number(info.user.trialEndsAt) || 0;
          if (info.user.plan) {
            store.set('airoom.plan.' + session.email, info.user.plan);
            try {
              const list = users();
              const target = list.find(x => x.email === session.email);
              if (target) { target.plan = info.user.plan; saveUsers(list); }
            } catch (e) { /* ignore */ }
          }
          store.set(SESSION_KEY, session);
          const t2 = document.getElementById('adminTab');
          if (t2) t2.hidden = !(info.user.role === 'owner' || info.user.role === 'admin');
          try { applyPlan(); } catch (e) { /* ignore */ }
          if (info.user.role === 'owner') {
            const unread = Number(info.user.feedbackUnread) || 0;
            updateAdminTabNotice(unread);
            if (unread > 0 && !window.__fbNoticeShown) {
              window.__fbNoticeShown = 1;
              try { toast('Новая обратная связь: ' + unread + ' — откройте «Кабинет → Админ → Обратная связь»'); } catch (e) { /* ignore */ }
            }
          }
        }
      } catch (e) { /* сервер недоступен */ }
    })();
    renderOfficeBar();
    const startView = 'office'; // v75: планета удалена
    setView(startView);
    try { initFollowChip(); } catch (e) { console.warn('follow', e); }
    try { initOnboarding(); } catch (e) { console.warn('onboard', e); }
    openChat(currentPlan().caps.lead ? LEAD : 0);
    probeServer();
    startWorkerPoll();

    if (window.AIRoom) {
      const off = startView === 'office';
      AIRoom.setActive(off);
      if (off) setTimeout(() => AIRoom.resize(), 60);
    }
  }

  // ------------------------------------------------------------------ wiring
  // Плавное раскрытие/сворачивание любых <details> (юридические документы, «Как это работает», бизнес-подсказки).
  function initSmoothDetails() {
    if (window.__smoothDetailsBound) return;
    window.__smoothDetailsBound = true;
    document.addEventListener('click', function (ev) {
      const summary = ev.target && ev.target.closest ? ev.target.closest('details > summary') : null;
      if (!summary) return;
      const d = summary.parentElement;
      if (!d || d.tagName !== 'DETAILS') return;
      if (d.dataset.smoothBusy) { ev.preventDefault(); return; }
      if (!d.open) return;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      ev.preventDefault();
      const startH = d.getBoundingClientRect().height;
      const sumH = summary.getBoundingClientRect().height;
      d.style.height = startH + 'px';
      d.style.overflow = 'hidden';
      d.style.transition = 'height 0.22s cubic-bezier(0.2, 0.8, 0.25, 1), opacity 0.18s ease';
      void d.offsetHeight;
      d.style.height = sumH + 'px';
      d.dataset.smoothBusy = '1';
      setTimeout(function () {
        d.open = false;
        d.style.height = '';
        d.style.overflow = '';
        d.style.transition = '';
        delete d.dataset.smoothBusy;
      }, 230);
    }, true);
  }

  function bindPassToggles() {
    document.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-pass-toggle]') : null;
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      const input = document.getElementById(btn.getAttribute('data-pass-toggle'));
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? PASS_EYE_OFF : PASS_EYE_OPEN;
      btn.classList.toggle('on', show);
      btn.title = show ? 'Скрыть пароль' : 'Показать пароль';
      btn.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    });
  }

  function applyPanelCollapsed(collapsed) {
    const panel = document.getElementById('panel');
    if (panel) panel.classList.toggle('collapsed', !!collapsed);
    const h1 = panel ? panel.querySelector('h1') : null;
    if (h1) h1.title = collapsed ? 'Развернуть панель' : 'Свернуть панель';
  }

  function initPanelCollapse() {
    const panel = document.getElementById('panel');
    if (!panel) return;
    let collapsed = false;
    try { collapsed = localStorage.getItem('airoom.panelCollapsed') === '1'; } catch (e) { /* ignore */ }
    applyPanelCollapsed(collapsed);
    if (panel.dataset.collapseBound) return;
    panel.dataset.collapseBound = '1';
    function setCollapsed(v) {
      collapsed = !!v;
      applyPanelCollapsed(collapsed);
      try { localStorage.setItem('airoom.panelCollapsed', collapsed ? '1' : '0'); } catch (e) { /* ignore */ }
    }
    const h1 = panel.querySelector('h1');
    if (h1 && !h1.dataset.panelBound) {
      h1.dataset.panelBound = '1';
      h1.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        setCollapsed(!collapsed);
      });
    }
    panel.addEventListener('click', function (ev) {
      if (!panel.classList.contains('collapsed')) return;
      const t = ev.target;
      if (t && t.closest && t.closest('a,button,input,select,textarea')) return;
      setCollapsed(false);
    });
  }

  function init() {
    bindPassToggles();
    try { initSmoothDetails(); } catch (e) { /* ignore */ }
    try { initPanelCollapse(); } catch (e) { /* ignore */ }
    try {
      const capRefresh = document.getElementById('captcha-refresh');
      if (capRefresh && !capRefresh.dataset.bound) { capRefresh.dataset.bound = '1'; capRefresh.addEventListener('click', loadAuthCaptcha); }
      const tfaBtn = document.getElementById('login-2fa-btn');
      if (tfaBtn && !tfaBtn.dataset.bound) { tfaBtn.dataset.bound = '1'; tfaBtn.addEventListener('click', confirmLogin2fa); }
      const tfaCancel = document.getElementById('login-2fa-cancel');
      if (tfaCancel && !tfaCancel.dataset.bound) { tfaCancel.dataset.bound = '1'; tfaCancel.addEventListener('click', function () { login2faChallenge = ''; const t = document.getElementById('login-2fa'); if (t) t.hidden = true; setAuthError(''); loadAuthCaptcha(); }); }
      const tfaCode = document.getElementById('login-2fa-code');
      if (tfaCode && !tfaCode.dataset.bound) { tfaCode.dataset.bound = '1'; tfaCode.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); confirmLogin2fa(); } }); }
      loadAuthCaptcha();
    } catch (e) { /* ignore */ }
    setAuthMode('login');
    setAuthTab('login');

    $$('.auth-tabs button').forEach(b => b.addEventListener('click', () => setAuthTab(b.dataset.tab)));
    $('#auth-form').addEventListener('submit', submitAuth);
    $('#auth-guest').addEventListener('click', guestLogin);
    const jr = document.getElementById('join-qr-refresh');
    const jm = document.getElementById('join-qr-mode');
    const ge = document.getElementById('guest-enter-btn');
    if (jr) { jr.hidden = !localPage; jr.addEventListener('click', startJoinQr); }
    if (jm) { jm.hidden = !localPage; jm.addEventListener('click', function () { toggleQrMode(); startJoinQr(); }); }
    if (ge) { ge.hidden = !localPage; ge.addEventListener('click', guestLogin); }

    const switchBtn = $('#auth-switch-btn');
    if (switchBtn) switchBtn.addEventListener('click', () => setAuthMode(authMode === 'register' ? 'login' : 'register'));
    try {
      const inv = (new URLSearchParams(location.search)).get('invite');
      if (inv) {
        const fi = document.getElementById('f-invite');
        if (fi) fi.value = inv.trim().toUpperCase();
        setAuthMode('register');
        const fl = document.getElementById('f-login'); if (fl) fl.focus();
      }
    } catch (e) { /* ignore */ }
    const qrRefresh = $('#qr-refresh');
    if (qrRefresh) qrRefresh.addEventListener('click', startQrLogin);
    const qrApp = $('#qr-mode-app');
    const qrTg = $('#qr-mode-tg');
    if (qrApp) qrApp.addEventListener('click', function () { qrGuardMode = 'app'; renderGuardQr(); });
    if (qrTg) qrTg.addEventListener('click', function () { qrGuardMode = 'tg'; renderGuardQr(); });
    const tgCodeToggle = $('#tg-code-toggle');
    if (tgCodeToggle) tgCodeToggle.addEventListener('click', function () {
      const f = $('#tg-code-form');
      if (!f) return;
      f.hidden = !f.hidden;
      tgCodeToggle.textContent = f.hidden ? 'Войти по коду из Telegram' : 'Скрыть вход по коду';
      if (f.hidden) stopTgCodeTimer();
      if (!f.hidden) { const l = $('#tg-code-login'); if (l) l.focus(); }
    });
    const tgCodeSend = $('#tg-code-send');
    if (tgCodeSend) tgCodeSend.addEventListener('click', sendTgLoginCode);
    const tgCodeVerify = $('#tg-code-verify');
    if (tgCodeVerify) tgCodeVerify.addEventListener('click', verifyTgLoginCode);
    bindCodeField('tg-code-field', verifyTgLoginCode);
    const qrDemoBtn = $('#qr-demo-confirm');
    if (qrDemoBtn) qrDemoBtn.addEventListener('click', () => demoPhoneLogin('79990000001'));
    const phoneSend = $('#phone-send');
    if (phoneSend) phoneSend.addEventListener('click', startPhoneLogin);
    const pushConfirm = $('#push-confirm');
    if (pushConfirm) pushConfirm.addEventListener('click', confirmPhonePush);
    const pushOpen = $('#push-open');
    if (pushOpen) pushOpen.addEventListener('click', () => {
      const p = pushOpen.dataset.phone || phoneState.phone;
      if (phoneState.demo) { toast('Демо-режим: телефонная страница доступна только с сервером'); return; }
      window.open(location.origin + '/phone.html?p=' + encodeURIComponent(p), '_blank');
    });
    $('#logout').addEventListener('click', logout);
    try { bindTasksViewEvents(); } catch (e) { console.warn('tasks ui', e); }
    try { initNight(); } catch (e) { console.warn('night', e); }
    try { initPixel(); } catch (e) { console.warn('pixel', e); }
    try { initAgentScreen(); } catch (e) { console.warn('agentScreen', e); }
    try { initPcScreen(); } catch (e) { console.warn('pcScreen', e); }
    try { bindArtifactEvents(); } catch (e) { console.warn('artifacts', e); }
    try { updateTaskUrlPreview(); } catch (e) {}
    const repList = document.getElementById('report-list');
    if (repList) {
      repList.addEventListener('click', function (ev) {
        const openBtn = ev.target.closest('[data-art-open]');
        if (openBtn) { openArtifact(openBtn.getAttribute('data-art-open')); return; }
        const dlBtn = ev.target.closest('[data-art-download]');
        if (dlBtn) {
          const found = findArtifact(dlBtn.getAttribute('data-art-download'));
          if (found) { currentArtifact = found.art; downloadArtifact(); }
        }
      });
    }
    const repSearch = document.getElementById('report-search');
    if (repSearch) repSearch.addEventListener('input', renderReportList);
    const acSave = document.getElementById('ac-save');
    if (acSave) acSave.addEventListener('click', saveAgentConfig);
    const acDept = document.getElementById('ac-dept');
    if (acDept) acDept.addEventListener('change', () => fillAgentForm(acDept.value));
    const fetchTest = document.getElementById('ac-fetch-test');
    if (fetchTest) fetchTest.addEventListener('click', async function () {
      const st = document.getElementById('ac-fetch-status');
      const inp = document.getElementById('ac-fetch-url');
      const u = String((inp || {}).value || '').trim();
      if (!u) { if (st) st.textContent = 'Вставьте ссылку, например https://3doffice.eu/ru/'; return; }
      if (st) st.textContent = 'Открываю страницу…';
      if (!session || !session.token) { if (st) st.textContent = 'Нужен запущенный сервер и вход'; return; }
      try {
        const d = await apiJson('/api/fetch-test?url=' + encodeURIComponent(u));
        if (st) {
          st.textContent = d.ok
            ? 'Страница открылась: ' + d.chars + ' символов за ' + Math.round((d.ms || 0) / 1000) + ' с — ' + (d.preview || '').slice(0, 80) + '…'
            : 'Не открылась: ' + (d.error || 'ошибка');
          st.className = 'hint-sm' + (d.ok ? '' : ' err');
        }
      } catch (e) { if (st) { st.textContent = 'Ошибка: ' + e.message; st.className = 'hint-sm err'; } }
    });

    const searchTest = document.getElementById('ac-search-test');
    if (searchTest) searchTest.addEventListener('click', async function () {
      const st = document.getElementById('ac-search-status');
      if (st) st.textContent = 'Проверяю поиск…';
      if (!session || !session.token) { if (st) st.textContent = 'Нужен запущенный сервер и вход'; return; }
      try {
        const d = await apiJson('/api/search-test?q=' + encodeURIComponent('3D офис ИИ агенты конкуренты'));
        if (st) {
          st.textContent = d.ok
            ? 'Поиск работает' + (d.provider === 'tavily' ? ' (Tavily)' : '') + ': найдено ' + d.count + ' результатов'
            : 'Поиск не работает: ' + (d.error || 'нет результатов') +
              (/fetch failed|HTTP 403|HTTP 429/i.test(d.error || '') ? ' · сеть сервера не пропускает поиск — вставьте ссылки в задании' : '');
          st.className = 'hint-sm' + (d.ok ? '' : ' err');
        }
      } catch (e) { if (st) st.textContent = 'Ошибка: ' + e.message; }
    });
    const memClear = document.getElementById('memory-clear');
    if (memClear) memClear.addEventListener('click', clearMemory);
    const memRefresh = document.getElementById('memory-refresh');
    if (memRefresh) memRefresh.addEventListener('click', loadMemory);
    const chip = document.getElementById('work-chip');
    if (chip) chip.addEventListener('click', () => setView('tasks'));
    $('#chat-form').addEventListener('submit', handleSend);
    const micBtn = document.getElementById('chat-mic');
    if (micBtn) micBtn.addEventListener('click', toggleVoice);

    $$('.tabs button').forEach(b => b.addEventListener('click', () => {
      const v = b.getAttribute('data-view');
      if (v === 'city') {
        const lk = lastCountry || '';
        const cn = lk ? countryMeta(lk) : null;
        if (cn) {
          currentCountry = lk;
          if (window.AIRoomCity && AIRoomCity.setTheme) { try { AIRoomCity.setTheme(lk); } catch (e) { /* ignore */ } }
          setView('city');
          renderCountryHud(lk);
          refreshCityNames();
        } else {
          currentCountry = null;
          if (window.AIRoomCity && AIRoomCity.setTheme) { try { AIRoomCity.setTheme('home'); } catch (e) { /* ignore */ } }
          resetCountryHud();
          setView('city');
          refreshCityNames();
        }
        return;
      }
      setView(v);
    }));

    const upsellGo = $('#upsellGo');
    if (upsellGo) upsellGo.addEventListener('click', () => setView('pricing'));

    const agentsBtn = document.getElementById('agentsBtn');
    if (agentsBtn) agentsBtn.addEventListener('click', openAgentsModal);
    const agentsSave = document.getElementById('agentsSave');
    if (agentsSave) agentsSave.addEventListener('click', saveAgentsSettings);
    const agentsCancel = document.getElementById('agentsCancel');
    if (agentsCancel) agentsCancel.addEventListener('click', closeAgentsModal);
    const agentsPreset = document.getElementById('agentsPreset');
    if (agentsPreset) agentsPreset.addEventListener('click', fillAgentsPreset);
    const agentsModalEl = document.getElementById('agentsModal');
    if (agentsModalEl) agentsModalEl.addEventListener('click', ev => { if (ev.target === agentsModalEl) closeAgentsModal(); });

    const mProv = $('#m-provider');
    if (mProv) mProv.addEventListener('change', () => { modelCfg.provider = mProv.value; applyProviderUI(false); });
    document.querySelectorAll('#m-provider-chips .prov-chip').forEach(function (ch) {
      ch.addEventListener('click', function () {
        const prov = ch.dataset.prov;
        modelCfg.provider = prov;
        if (mProv) mProv.value = prov;
        document.querySelectorAll('#m-provider-chips .prov-chip').forEach(function (c) { c.classList.toggle('active', c === ch); });
        applyProviderUI(false);
      });
    });
    const modelBtn = $('#modelBtn');
    if (modelBtn) modelBtn.addEventListener('click', openModelModal);
    const mCancel = $('#m-cancel');
    if (mCancel) mCancel.addEventListener('click', closeModelModal);
    const mSave = $('#m-save');
    if (mSave) mSave.addEventListener('click', saveModel);
    const modal = $('#modelModal');
    if (modal) modal.addEventListener('click', e => { if (e.target === modal) closeModelModal(); });

    const officeBtn = document.getElementById('officeBtn');
    if (officeBtn) {
      officeBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const menu = document.getElementById('officeMenu');
        if (!menu) return;
        if (menu.hidden || menu.classList.contains('closing')) openOfficeMenu(); else closeOfficeMenu();
      });
    }
    document.addEventListener('click', (ev) => {
      const menu = document.getElementById('officeMenu');
      if (!menu || menu.hidden) return;
      if (!menu.contains(ev.target) && ev.target !== officeBtn) closeOfficeMenu();
    });

    const layoutBtn = $('#layoutBtn');
    if (layoutBtn) layoutBtn.addEventListener('click', openLayoutModal);
    const layoutCancel = $('#layoutCancel');
    if (layoutCancel) layoutCancel.addEventListener('click', closeLayoutModal);
    const layoutApply = $('#layoutApply');
    if (layoutApply) layoutApply.addEventListener('click', applyLayout);
    const layoutModal = $('#layoutModal');
    if (layoutModal) layoutModal.addEventListener('click', ev => { if (ev.target === layoutModal) closeLayoutModal(); });

    const officeAdd = $('#officeAdd');
    if (officeAdd) officeAdd.addEventListener('click', openNameModal);
    const nameOk = $('#nameOk');
    if (nameOk) nameOk.addEventListener('click', confirmName);
    const nameCancel = $('#nameCancel');
    if (nameCancel) nameCancel.addEventListener('click', closeNameModal);
    const nameInput = $('#nameInput');
    if (nameInput) nameInput.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); confirmName(); } });
    const nameModal = $('#nameModal');
    if (nameModal) nameModal.addEventListener('click', ev => { if (ev.target === nameModal) closeNameModal(); });
    const officeDel = $('#officeDel');
    if (officeDel) officeDel.addEventListener('click', removeOffice);

    // ---- профиль
    buildSwatches();
    const pSave = $('#p-save');
    if (pSave) pSave.addEventListener('click', () => {
      profile.name = ($('#p-name').value || '').trim().slice(0, 32);
      profile.role = ($('#p-role').value || '').trim().slice(0, 40);
      profile.color = $('#p-color').value || '#86b06a';
      saveProfile();

      const u = currentUser();
      if (u && !u.guest && profile.name) {
        const list = users();
        const target = list.find(x => x.email === u.email);
        if (target) { target.name = profile.name; saveUsers(list); }
        $('#user-label').textContent = profile.name;
      }
      applyProfile();
      toast('Профиль сохранён');
    });

    const pOfficeBtn = document.getElementById('p-office-btn');
    if (pOfficeBtn) {
      pOfficeBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const menu = document.getElementById('p-office-menu');
        if (menu) menu.hidden = !menu.hidden;
      });
    }
    document.addEventListener('click', (ev) => {
      const menu = document.getElementById('p-office-menu');
      if (!menu || menu.hidden) return;
      if (!menu.contains(ev.target) && ev.target.id !== 'p-office-btn') menu.hidden = true;
    });

    const pSize = $('#p-size');
    if (pSize) {
      const applySize = () => {
        const office = activeOffice();
        if (!office) return;
        const max = Math.max(1, budgetLeft(office.id));
        const next = Math.max(1, Math.min(max, Number(pSize.value) || 1));
        pSize.value = String(next);
        office.size = next;
        saveOffices();
        normalizeOffices(currentPlan());
        if (window.AIRoom) AIRoom.setTeamSize(office.size, true);
        renderOffices();
        renderTeamItems();
        renderProfile();
        toast('Команда офиса «' + office.name + '»: ' + office.size);
      };
      pSize.addEventListener('change', applySize);
      pSize.addEventListener('blur', applySize);
      const minus = document.getElementById('p-size-minus');
      const plus = document.getElementById('p-size-plus');
      if (minus) minus.addEventListener('click', () => {
        pSize.value = String(Math.max(1, (Number(pSize.value) || 1) - 1));
        applySize();
      });
      if (plus) plus.addEventListener('click', () => {
        pSize.value = String((Number(pSize.value) || 1) + 1);
        applySize();
      });
    }

    const pModel = $('#p-model');
    if (pModel) pModel.addEventListener('click', openModelModal);
    const pReset = $('#p-reset');
    if (pReset) pReset.addEventListener('click', () => {
      store.del('airoom.theme');
      store.del(OFFICES_KEY);
      store.del(OFFICE_ACTIVE_KEY);
      offices = [];
      activeOfficeId = '';
      applyPlan();
      renderProfile();
      toast('Оформление и офисы сброшены');
    });
    const pLogout = $('#p-logout');
    if (pLogout) pLogout.addEventListener('click', logout);

    const userLabel = $('#user-label');
    if (userLabel) {
      userLabel.style.cursor = 'pointer';
      userLabel.addEventListener('click', () => setView('profile'));
    }
    // синхронизация нижней панели комнат
    let lastOfficeCount = -1;
    setInterval(() => {
      if (offices.length !== lastOfficeCount) {
        lastOfficeCount = offices.length;
        renderOfficeBar();
      }
      const adm = document.getElementById('adminTab');
      if (adm) adm.hidden = !isStaff();
    }, 800);

    // статусы агентов в списке команды
    setInterval(() => {
      if (view !== 'team') return;
      const groups = teamMode === 'all' ? offices.slice() : offices.filter(o => o.id === teamMode);
      const flat = [];
      groups.forEach(office => {
        const team = teamForOffice(office);
        const live = (office.id === activeOfficeId) ? teamAgents() : [];
        team.forEach((a, i) => flat.push({ a, live: live[i] }));
      });
      const items = $$('#team-items .titem:not(.lead)');
      items.forEach((el, idx) => {
        const it = flat[idx];
        if (!it) return;
        const role = el.querySelector('.trole');
        if (role) role.textContent = (it.live && it.live.status) || it.a.role || '';
      });
    }, 1500);

    (async () => {
      if (await tryJoinFromUrl()) return;
      const online = await probeServer();
      const staleLocal = session && !session.guest && !session.token;

      if (online && staleLocal) {
        session = null;
        store.del(SESSION_KEY);
        $('#screen-app').hidden = true;
        $('#screen-auth').hidden = false;
        startAuthBackground();
        setAuthTab('login');
        setAuthMode('register');
        setAuthError('Сервер запущен. Зарегистрируйтесь или войдите: первый аккаунт станет владельцем и получит админку.');
        return;
      }

      if (session) enterApp();
      else {
        startAuthBackground();
        if (joinFailed) {
          joinFailed = false;
        } else {
          try {
            if (!new URLSearchParams(location.search).get('invite')) setAuthTab(isLocalPageHost() ? 'qr' : 'login');
          } catch (e) { /* ignore */ }
        }
      }
    })();

    try { initMenuGroups(); } catch (e) { console.warn('menus init', e); }
    try { initPanels(); } catch (e) { console.warn('panels init', e); }
    try { initBiz(); } catch (e) { console.warn('biz init', e); }
    try {
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      }
    } catch (e) { /* ignore */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();




































































