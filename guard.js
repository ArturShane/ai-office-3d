/* AI-Офис 3D — Telegram Mini App: подтверждение входа (Steam Guard-стиль) с Face ID / Touch ID */
(function () {
  'use strict';
  var tg = (window.Telegram && window.Telegram.WebApp) || null;
  if (tg) { try { tg.ready(); tg.expand(); } catch (e) { /* ignore */ } }
  var q = new URLSearchParams(location.search || '');
  var token = q.get('g') || q.get('token') || '';
  if (!token && tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) {
    var sp = String(tg.initDataUnsafe.start_param || '');
    token = sp.indexOf('login_') === 0 ? sp.slice(6) : sp;
  }
  var initData = (tg && tg.initData) || '';
  var bm = (tg && tg.BiometricManager) || null;
  var bioReady = false, bioGranted = false, bioType = '', bioInited = false;
  var busy = false;

  function $(id) { return document.getElementById(id); }
  function setStatus(text, cls) {
    var el = $('status'); if (!el) return;
    el.textContent = text || '';
    el.className = 'status' + (text ? ' ' + (cls || 'info') : '');
  }
  function showClose() {
    var c = $('closeBtn'); if (!c) return;
    c.classList.remove('hidden');
    c.addEventListener('click', function () { try { if (tg) tg.close(); } catch (e) { window.close(); } });
  }
  function bioLabel() {
    if (bioType === 'face') return 'Face ID';
    if (bioType === 'finger') return 'Touch ID / отпечаток';
    return 'биометрия';
  }
  function updateBioHint() {
    var el = $('bioHint'); if (!el) return;
    if (!tg) { el.textContent = 'Откройте эту страницу через Telegram-бота @бота'; return; }
    if (!bm) { el.textContent = 'Подтверждение кнопкой (Face ID недоступен в этой версии Telegram)'; return; }
    if (bioInited && bioReady) {
      if (bioGranted) el.textContent = '🔐 Подтверждение защищено: ' + bioLabel();
      else el.textContent = '🔐 ' + bioLabel() + ' доступен — нажмите «Подтвердить вход», Telegram запросит подтверждение';
    } else if (bioInited) {
      el.textContent = 'Face ID/Touch ID не настроен в Telegram — подтвердите кнопкой. Включить: Настройки Telegram → Конфиденциальность → Код-пароль и Face ID.';
    } else {
      el.textContent = 'Проверяем Face ID…';
    }
  }
  function initBio() {
    if (!bm) { updateBioHint(); return; }
    try {
      bm.init(function () {
        bioInited = true;
        bioReady = !!bm.isBiometricAvailable;
        bioType = bm.biometricType || '';
        if (bioReady) {
          if (bm.isAccessGranted) { bioGranted = true; updateBioHint(); }
          else {
            try {
              bm.requestAccess('Подтверждение входа в AI-Офис 3D', function (granted) {
                bioGranted = !!granted; updateBioHint();
              });
            } catch (e) { updateBioHint(); }
          }
        } else updateBioHint();
      });
    } catch (e) { bioInited = true; updateBioHint(); }
  }
  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function finish(ok, text) {
    busy = true;
    var okBtn = $('okBtn'), noBtn = $('noBtn'), main = $('main');
    if (okBtn) okBtn.disabled = true;
    if (noBtn) noBtn.disabled = true;
    if (main) main.classList.add('hidden');
    setStatus(text, ok ? 'ok' : 'err');
    showClose();
  }
  function send(action) {
    if (busy) return;
    busy = true;
    var okBtn = $('okBtn'), noBtn = $('noBtn');
    if (okBtn) okBtn.disabled = true;
    if (noBtn) noBtn.disabled = true;
    setStatus(action === 'ok' ? 'Отправляем подтверждение…' : 'Отменяем вход…', 'info');
    post('/api/guard/mini/confirm', { initData: initData, token: token, action: action }).then(function (d) {
      if (d && d.ok) {
        if (d.status === 'confirmed' || action === 'ok') finish(true, '✅ Вход подтверждён. Вернитесь на компьютер — вход выполнится автоматически.');
        else finish(true, '❌ Вход отклонён. Если это были не вы — смените пароль.');
      } else {
        busy = false;
        if (okBtn) okBtn.disabled = false;
        if (noBtn) noBtn.disabled = false;
        setStatus((d && d.error) || 'Не удалось отправить подтверждение', 'err');
      }
    }).catch(function () { busy = false; if (okBtn) okBtn.disabled = false; if (noBtn) noBtn.disabled = false; setStatus('Нет связи с сервером. Попробуйте ещё раз.', 'err'); });
  }
  function confirmClick() {
    if (busy) return;
    if (bm && bioInited && bioReady && bm.isBiometricAvailable && bm.isAccessGranted) {
      try {
        bm.authenticate('Подтверждение входа в AI-Офис 3D', function (ok) {
          if (ok) send('ok');
          else setStatus('Face ID / Touch ID не пройден — попробуйте ещё раз', 'err');
        });
        return;
      } catch (e) { /* fallback */ }
    }
    send('ok');
  }
  function start() {
    if (!token) { $('loading').classList.add('hidden'); setStatus('Нет кода входа. Откройте Guard кнопкой в боте @бота или отсканируйте QR-код заново.', 'err'); return; }
    if (!tg || !initData) { $('loading').classList.add('hidden'); setStatus('Откройте эту страницу через Telegram-бота @бота (кнопка «Открыть Guard»).', 'err'); showClose(); return; }
    post('/api/guard/mini/info', { initData: initData, token: token }).then(function (d) {
      $('loading').classList.add('hidden');
      if (!d || !d.ok) { setStatus((d && d.error) || 'Не удалось проверить запрос', 'err'); showClose(); return; }
      $('account').textContent = d.account || '—';
      $('device').textContent = (d.ip || '—') + (d.ua ? ' · ' + d.ua : '');
      $('main').classList.remove('hidden');
      $('okBtn').addEventListener('click', confirmClick);
      $('noBtn').addEventListener('click', function () { send('no'); });
      initBio();
    }).catch(function () { $('loading').classList.add('hidden'); setStatus('Нет связи с сервером. Закройте Guard и попробуйте снова.', 'err'); showClose(); });
  }
  start();
})();
