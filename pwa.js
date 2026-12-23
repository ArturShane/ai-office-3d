/* AI-Офис Guard — PWA: привязка iPhone, сканер QR, подтверждение входа с Face ID / Touch ID (WebAuthn) */
(function () {
  'use strict';
  var LS_KEY = 'ai-office-pwa-device-v1';
  var device = null;
  var pendingToken = '';
  var pendingLinkToken = '';
  var stream = null, scanTimer = null, scanning = false, scanMode = 'login';
  var busy = false;

  function $(id) { return document.getElementById(id); }
  function show(id, on) { var el = $(id); if (el) el.classList.toggle('hidden', !on); }
  function setStatus(id, text, cls) { var el = $(id); if (!el) return; el.textContent = text || ''; el.className = 'status' + (text ? ' ' + (cls || 'info') : ''); }
  function b64urlToBuf(s) {
    s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  function bufToB64url(buf) {
    var bytes = new Uint8Array(buf), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function api(path, body) {
    return fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function saveDevice() { try { if (device) localStorage.setItem(LS_KEY, JSON.stringify(device)); else localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ } }
  function loadDevice() { try { device = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { device = null; } }
  function isStandalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
  function deviceLabel() {
    var ua = navigator.userAgent || '';
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua)) return 'iPad';
    return 'iPhone / PWA';
  }
  function extractLoginToken(text) {
    text = String(text || '').trim();
    var m = text.match(/[?&](?:login|token|g)=([a-f0-9]{32})/i)
      || text.match(/login[_-]([a-f0-9]{32})/i)
      || text.match(/start=login_([a-f0-9]{32})/i);
    if (m) return m[1].toLowerCase();
    if (/^[a-f0-9]{32}$/i.test(text)) return text.toLowerCase();
    return '';
  }
  function extractPairCode(text) {
    text = String(text || '').trim();
    var m = text.match(/[?&]pair=([A-Za-f0-9]{4,32})/i) || text.match(/pair[_-]([A-Za-f0-9]{4,32})/i);
    if (m) return m[1].toUpperCase();
    if (/^[A-F0-9]{8}$/i.test(text)) return text.toUpperCase();
    return '';
  }

  /* ---------------- экраны ---------------- */
  function render() {
    show('installTip', !isStandalone());
    if (!device) {
      show('pairScreen', true); show('mainScreen', false); show('confirmScreen', false);
      return;
    }
    show('pairScreen', false); show('confirmScreen', false);
    if (!pendingToken) {
      show('mainScreen', true);
      $('mainAccount').textContent = device.account || '—';
      $('mainDevice').textContent = (device.name || deviceLabel()) + ' · подключено ' + (device.pairedAt ? new Date(device.pairedAt).toLocaleDateString('ru-RU') : '');
      $('mainBio').textContent = device.hasPasskey ? '✅ Face ID / Touch ID (WebAuthn)' : 'Кнопка подтверждения (Face ID не настроен)';
      $('setupBioBtn').classList.toggle('hidden', !!device.hasPasskey);
    } else {
      show('mainScreen', false); show('confirmScreen', true);
    }
  }

  /* ---------------- привязка ---------------- */
  async function pairWithCode(code) {
    code = String(code || '').trim().toUpperCase();
    if (!/^[A-F0-9]{8}$/.test(code)) { setStatus('pairStatus', 'Неверный код подключения', 'err'); return; }
    busy = true;
    setStatus('pairStatus', 'Подключаем устройство…', 'info');
    try {
      var d = await api('/api/guard/pwa/pair', { code: code, name: deviceLabel() });
      if (!d || !d.ok) { setStatus('pairStatus', (d && d.error) || 'Не удалось подключить устройство', 'err'); busy = false; return; }
      device = { id: d.deviceId, token: d.deviceToken, account: d.account || '', name: d.name || deviceLabel(), hasPasskey: false, pairedAt: Date.now() };
      saveDevice();
      busy = false;
      pendingToken = '';
      setStatus('pairStatus', '', '');
      render();
      try { if (navigator.credentials && window.PublicKeyCredential) { setStatus('mainStatus', 'Настройте Face ID / Touch ID для подтверждения входа', 'info'); } } catch (e) { /* ignore */ }
      render();
      var autoLink = pendingLinkToken;
      pendingLinkToken = '';
      if (autoLink) { openLogin(autoLink); return; }
    } catch (e) { busy = false; setStatus('pairStatus', 'Нет связи с сервером. Попробуйте ещё раз.', 'err'); }
  }

  /* ---------------- WebAuthn ---------------- */
  async function registerPasskey() {
    if (!device) return;
    if (busy) return;
    if (!navigator.credentials || !window.PublicKeyCredential) { setStatus('mainStatus', 'WebAuthn не поддерживается этим браузером — подтверждение кнопкой.', 'err'); return; }
    busy = true;
    setStatus('mainStatus', 'Запрашиваем Face ID / Touch ID…', 'info');
    try {
      var r = await api('/api/guard/pwa/webauthn/register-options', { deviceId: device.id, deviceToken: device.token });
      if (!r || !r.ok) throw new Error((r && r.error) || 'Не удалось подготовить Face ID');
      var o = r.options;
      o.challenge = b64urlToBuf(o.challenge);
      o.user.id = b64urlToBuf(o.user.id);
      if (o.excludeCredentials) o.excludeCredentials = o.excludeCredentials.map(function (c) { c.id = b64urlToBuf(c.id); return c; });
      var cred = await navigator.credentials.create({ publicKey: o });
      if (!cred) throw new Error('Face ID / Touch ID не настроен');
      var transports = [];
      try { if (cred.response.getTransports) transports = cred.response.getTransports(); } catch (e) { /* ignore */ }
      var reg = await api('/api/guard/pwa/webauthn/register', {
        deviceId: device.id, deviceToken: device.token,
        credential: {
          id: cred.id, rawId: bufToB64url(cred.rawId), type: cred.type, transports: transports,
          response: { clientDataJSON: bufToB64url(cred.response.clientDataJSON), attestationObject: bufToB64url(cred.response.attestationObject) }
        }
      });
      if (!reg || !reg.ok) throw new Error((reg && reg.error) || 'Не удалось сохранить Face ID');
      device.hasPasskey = true; saveDevice();
      busy = false;
      setStatus('mainStatus', '✅ Face ID / Touch ID настроен — теперь подтверждение входа защищено.', 'ok');
      render();
    } catch (e) {
      busy = false;
      var msg = (e && e.message) || 'Не удалось настроить Face ID';
      if (e && e.name === 'NotAllowedError') msg = 'Face ID / Touch ID отменён или недоступен. Можно подтверждать кнопкой.';
      setStatus('mainStatus', msg, 'err');
    }
  }
  async function getAssertion(token) {
    var r = await api('/api/guard/pwa/webauthn/assert-options', { deviceId: device.id, deviceToken: device.token, token: token });
    if (!r || !r.ok) throw new Error((r && r.error) || 'Не удалось запросить Face ID');
    var o = r.options;
    o.challenge = b64urlToBuf(o.challenge);
    if (o.allowCredentials) o.allowCredentials = o.allowCredentials.map(function (c) { c.id = b64urlToBuf(c.id); return c; });
    var cred = await navigator.credentials.get({ publicKey: o });
    if (!cred) throw new Error('Face ID / Touch ID не пройден');
    return {
      id: cred.id, rawId: bufToB64url(cred.rawId), type: cred.type,
      response: {
        clientDataJSON: bufToB64url(cred.response.clientDataJSON),
        authenticatorData: bufToB64url(cred.response.authenticatorData),
        signature: bufToB64url(cred.response.signature),
        userHandle: cred.response.userHandle ? bufToB64url(cred.response.userHandle) : null
      }
    };
  }

  /* ---------------- вход ---------------- */
  async function openLogin(token) {
    token = String(token || '').toLowerCase();
    if (!/^[a-f0-9]{32}$/.test(token)) { setStatus('mainStatus', 'Не удалось распознать код входа', 'err'); return; }
    busy = true;
    setStatus('mainStatus', 'Проверяем запрос входа…', 'info');
    try {
      var d = await api('/api/guard/pwa/info', { deviceId: device.id, deviceToken: device.token, token: token });
      busy = false;
      if (!d || !d.ok) { setStatus('mainStatus', (d && d.error) || 'QR-код устарел — обновите его на компьютере', 'err'); return; }
      pendingToken = token;
      device.account = d.account || device.account || '';
      device.hasPasskey = !!d.hasPasskey;
      saveDevice();
      $('confAccount').textContent = d.account || '—';
      $('confDevice').textContent = (d.ip || '—') + (d.ua ? ' · ' + d.ua : '');
      $('confBio').textContent = device.hasPasskey ? 'Face ID / Touch ID (WebAuthn)' : 'Кнопка подтверждения (Face ID не настроен)';
      $('confirmBtn').textContent = device.hasPasskey ? 'Подтвердить с Face ID' : 'Подтвердить вход';
      $('confirmBtn').disabled = false; $('rejectBtn').disabled = false;
      $('confirmBtn').classList.remove('hidden'); $('rejectBtn').classList.remove('hidden');
      show('confirmDoneBtn', false);
      setStatus('confirmStatus', '', '');
      render();
      show('confirmScreen', true);
    } catch (e) { busy = false; setStatus('mainStatus', 'Нет связи с сервером. Попробуйте ещё раз.', 'err'); }
  }
  async function confirmLogin() {
    if (busy || !pendingToken || !device) return;
    busy = true;
    $('confirmBtn').disabled = true; $('rejectBtn').disabled = true;
    try {
      var assertion = null;
      if (device.hasPasskey) {
        setStatus('confirmStatus', 'Подтвердите с Face ID / Touch ID…', 'info');
        try { assertion = await getAssertion(pendingToken); }
        catch (e) {
          busy = false; $('confirmBtn').disabled = false; $('rejectBtn').disabled = false;
          var msg = (e && e.message) || 'Face ID / Touch ID не пройден';
          if (e && e.name === 'NotAllowedError') msg = 'Face ID / Touch ID отменён — попробуйте ещё раз';
          setStatus('confirmStatus', msg, 'err');
          return;
        }
      }
      setStatus('confirmStatus', 'Отправляем подтверждение…', 'info');
      var d = await api('/api/guard/pwa/confirm', { deviceId: device.id, deviceToken: device.token, token: pendingToken, action: 'ok', assertion: assertion });
      busy = false;
      if (!d || !d.ok) {
        $('confirmBtn').disabled = false; $('rejectBtn').disabled = false;
        setStatus('confirmStatus', (d && d.error) || 'Не удалось подтвердить вход', 'err');
        return;
      }
      $('confirmBtn').classList.add('hidden'); $('rejectBtn').classList.add('hidden');
      show('confirmDoneBtn', true);
      setStatus('confirmStatus', '✅ Вход подтверждён. Вернитесь на компьютер — вход выполнится автоматически.', 'ok');
      pendingToken = '';
    } catch (e) {
      busy = false; $('confirmBtn').disabled = false; $('rejectBtn').disabled = false;
      setStatus('confirmStatus', 'Нет связи с сервером. Попробуйте ещё раз.', 'err');
    }
  }
  async function rejectLogin() {
    if (busy || !pendingToken || !device) return;
    busy = true;
    $('confirmBtn').disabled = true; $('rejectBtn').disabled = true;
    try {
      var d = await api('/api/guard/pwa/confirm', { deviceId: device.id, deviceToken: device.token, token: pendingToken, action: 'no' });
      busy = false;
      $('confirmBtn').classList.add('hidden'); $('rejectBtn').classList.add('hidden');
      show('confirmDoneBtn', true);
      setStatus('confirmStatus', (d && d.ok) ? '❌ Вход отклонён. Если это были не вы — смените пароль.' : ((d && d.error) || 'Не удалось отменить вход'), (d && d.ok) ? 'ok' : 'err');
      pendingToken = '';
    } catch (e) { busy = false; setStatus('confirmStatus', 'Нет связи с сервером', 'err'); }
  }
  function finishConfirm() {
    pendingToken = ''; render();
    setStatus('mainStatus', '', '');
  }

  /* ---------------- сканер QR ---------------- */
  function showScanner(mode) {
    scanMode = mode;
    $('scanLabel').innerHTML = mode === 'pair' ? 'Наведите камеру на <b>QR подключения</b> с компьютера' : 'Наведите камеру на <b>QR входа</b> с экрана компьютера';
    show('scanner', true);
    startCamera();
  }
  function closeScanner() {
    scanning = false;
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
    if (stream) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } stream = null; }
    show('scanner', false);
  }
  async function startCamera() {
    scanning = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      var v = $('scanVideo');
      v.srcObject = stream;
      await v.play();
      scanLoop();
    } catch (e) {
      closeScanner();
      setStatus(scanMode === 'pair' ? 'pairStatus' : 'mainStatus', 'Камера недоступна: ' + ((e && e.message) || e) + '. Введите код вручную.', 'err');
    }
  }
  function scanLoop() {
    if (!scanning) return;
    var v = $('scanVideo'), c = $('scanCanvas');
    if (!v || !v.videoWidth || !v.videoHeight) { scanTimer = setTimeout(scanLoop, 250); return; }
    c.width = v.videoWidth; c.height = v.videoHeight;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, c.width, c.height);
    var img = ctx.getImageData(0, 0, c.width, c.height);
    var code = null;
    try { if (window.jsQR) code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' }); } catch (e) { code = null; }
    if (code && code.data) {
      var data = String(code.data || '');
      if (scanMode === 'pair') {
        var pc = extractPairCode(data);
        if (pc) { closeScanner(); pairWithCode(pc); return; }
        setStatus('pairStatus', 'Это не QR подключения — откройте «Подключить iPhone» на компьютере', 'err');
      } else {
        var lt = extractLoginToken(data);
        if (lt) { closeScanner(); openLogin(lt); return; }
        setStatus('mainStatus', 'Это не QR входа — обновите QR на компьютере', 'err');
      }
    }
    scanTimer = setTimeout(scanLoop, 220);
  }

  /* ---------------- обработчики ---------------- */
  function bind() {
    $('scanPairBtn').addEventListener('click', function () { showScanner('pair'); });
    $('scanLoginBtn').addEventListener('click', function () { showScanner('login'); });
    $('scanClose').addEventListener('click', closeScanner);
    $('pairCodeBtn').addEventListener('click', function () { pairWithCode($('pairCodeInput').value); });
    $('setupBioBtn').addEventListener('click', registerPasskey);
    $('confirmBtn').addEventListener('click', confirmLogin);
    $('rejectBtn').addEventListener('click', rejectLogin);
    $('confirmDoneBtn').addEventListener('click', finishConfirm);
    $('loginTokenBtn').addEventListener('click', function () {
      var raw = $('loginTokenInput').value || '';
      var lt = extractLoginToken(raw);
      if (!lt) { setStatus('mainStatus', 'Не удалось найти код входа в ссылке или тексте', 'err'); return; }
      $('loginTokenInput').value = '';
      openLogin(lt);
    });
    $('forgetBtn').addEventListener('click', function () {
      if (!device) return;
      var id = device.id, tok = device.token;
      api('/api/guard/pwa/forget', { deviceId: id }).catch(function () {});
      device = null; pendingToken = ''; saveDevice(); setStatus('pairStatus', '', ''); render();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (scanning) closeScanner(); }
    });
    window.addEventListener('pagehide', function () { if (scanning) closeScanner(); });
  }

  async function init() {
    loadDevice();
    bind();
    try {
      if ('serviceWorker' in navigator && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {
        navigator.serviceWorker.register('/guard-sw.js', { scope: '/' }).catch(function () {});
      }
    } catch (e) { /* ignore */ }
    var q = new URLSearchParams(location.search || '');
    var pair = q.get('pair');
    var linkRaw = q.get('login') || q.get('token') || q.get('g') || '';
    var linkToken = linkRaw ? extractLoginToken(linkRaw) : '';
    if (!device) {
      if (pair) { render(); await pairWithCode(pair); }
      else render();
      if (linkToken) {
        pendingLinkToken = linkToken;
        setStatus('pairStatus', 'Сначала подключите приложение к компьютеру: Профиль → «Подключить iPhone (PWA Guard)». После подключения вход откроется автоматически.', 'info');
      }
    } else {
      render();
      if (device.hasPasskey === undefined) device.hasPasskey = false;
      if (linkToken) openLogin(linkToken);
    }
    // обновить информацию об устройстве (если сервер доступен)
    if (device) {
      api('/api/guard/pwa/info', { deviceId: device.id, deviceToken: device.token, token: 'ping' }).then(function (d) {
        // info вернёт ошибку про QR — это нормально; важна только связь
      }).catch(function () {});
    }
  }
  init();
})();
