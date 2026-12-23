/* AI-Офис 3D — виджет чата для сайта.
   Подключение: <script src="http://<адрес-сервера>:8787/chat-widget.js" data-token="<токен виджета>"></script>
   Токен и готовый код — в приложении: Входящие → Подключения → «Виджет чата на сайт». */
(function () {
  'use strict';
  var script = document.currentScript || (function () { var s = document.getElementsByTagName('script'); return s[s.length - 1]; })();
  var origin = '';
  try { origin = new URL(script.src, location.href).origin; } catch (e) { origin = ''; }
  var token = (script && script.getAttribute('data-token')) || '';
  if (!origin || !token) return;
  if (window.__aiOfficeWidgetLoaded) return;
  window.__aiOfficeWidgetLoaded = true;

  var vid = '';
  try { vid = localStorage.getItem('airoom.widget.vid') || ''; } catch (e) { vid = ''; }
  if (!vid) { vid = 'v' + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('airoom.widget.vid', vid); } catch (e) {} }
  var name = '';
  try { name = localStorage.getItem('airoom.widget.name') || ''; } catch (e) { name = ''; }
  var open = false, msgs = [], timer = null, lastCount = 0;

  var css = document.createElement('style');
  css.textContent = [
    '#aiow-btn{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:58px;height:58px;border-radius:50%;border:1px solid rgba(255,255,255,.7);cursor:pointer;background:linear-gradient(180deg,#e4f4ff 0%,#b5dcff 45%,#86c2ff 100%);color:#061321;font-size:26px;box-shadow:0 4px 10px rgba(0,0,0,.25),0 14px 34px rgba(88,158,255,.38),inset 0 1px 0 rgba(255,255,255,.85);transition:transform .2s cubic-bezier(.16,1,.3,1)}',
    '#aiow-btn:hover{transform:translateY(-2px) scale(1.03)}',
    '#aiow-panel{position:fixed;right:20px;bottom:90px;z-index:2147483000;width:340px;max-width:calc(100vw - 24px);height:460px;max-height:calc(100vh - 110px);background:linear-gradient(155deg,rgba(22,43,69,.96),rgba(7,18,33,.96));border:1px solid rgba(221,240,255,.22);border-radius:22px;box-shadow:0 2px 4px rgba(0,0,0,.2),0 28px 80px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.3);display:none;flex-direction:column;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:#f2f8ff;backdrop-filter:blur(24px) saturate(140%);-webkit-backdrop-filter:blur(24px) saturate(140%)}',
    '#aiow-panel.on{display:flex}',
    '.aiow-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid rgba(221,240,255,.12);font-weight:650;font-size:13.5px;background:transparent}',
    '.aiow-head small{display:block;font-weight:400;color:rgba(213,231,255,.64);font-size:10.5px;margin-top:2px}',
    '.aiow-x{background:none;border:none;color:rgba(213,231,255,.65);font-size:18px;cursor:pointer;line-height:1}',
    '.aiow-body{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:7px;background:transparent}',
    '.aiow-msg{max-width:82%;padding:9px 12px;border-radius:16px;font-size:12.5px;line-height:1.45;white-space:pre-wrap}',
    '.aiow-msg.in{align-self:flex-start;background:rgba(255,255,255,.065);border:1px solid rgba(221,240,255,.12)}',
    '.aiow-msg.out{align-self:flex-end;background:rgba(155,210,255,.2);border:1px solid rgba(155,210,255,.42)}',
    '.aiow-foot{padding:10px 12px 12px;border-top:1px solid rgba(221,240,255,.1);display:flex;gap:6px;background:transparent}',
    '.aiow-foot input{flex:1;min-width:0;background:rgba(5,15,29,.45);border:1px solid rgba(221,240,255,.18);border-radius:999px;color:#f2f8ff;font:inherit;font-size:12.5px;padding:9px 12px;outline:none}',
    '.aiow-foot input:focus{border-color:rgba(166,216,255,.8);box-shadow:0 0 0 3px rgba(155,210,255,.18)}',
    '.aiow-send{background:linear-gradient(180deg,#e4f4ff,#86c2ff);color:#061321;border:1px solid rgba(255,255,255,.6);border-radius:999px;padding:0 14px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}',
    '.aiow-hint{font-size:10.5px;color:rgba(213,231,255,.6);padding:0 16px 8px;background:transparent}'
  ].join('');
  document.head.appendChild(css);

  var btn = document.createElement('button'); btn.id = 'aiow-btn'; btn.type = 'button'; btn.setAttribute('aria-label', 'Открыть чат'); btn.textContent = '💬';
  var panel = document.createElement('div'); panel.id = 'aiow-panel';
  panel.innerHTML = '<div class="aiow-head"><div>Чат с компанией<small>Обычно отвечаем быстро</small></div><button type="button" class="aiow-x" aria-label="Закрыть">✕</button></div>' +
    '<div class="aiow-body" id="aiow-body"></div>' +
    '<div class="aiow-hint" id="aiow-hint">Напишите сообщение — менеджер ответит здесь.</div>' +
    '<div class="aiow-foot"><input id="aiow-input" type="text" placeholder="Ваше сообщение…" autocomplete="off"><button type="button" class="aiow-send" id="aiow-send">→</button></div>';
  document.body.appendChild(btn); document.body.appendChild(panel);
  var body = panel.querySelector('#aiow-body'), input = panel.querySelector('#aiow-input'), hint = panel.querySelector('#aiow-hint');

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function render() {
    var html = '';
    if (!msgs.length) html = '<div class="aiow-msg in">Здравствуйте! Напишите ваш вопрос — мы ответим здесь.</div>';
    msgs.forEach(function (m) {
      var cls = m.direction === 'out' ? 'out' : 'in';
      html += '<div class="aiow-msg ' + cls + '">' + esc(m.text || '') + '</div>';
    });
    body.innerHTML = html; body.scrollTop = body.scrollHeight;
  }
  function poll() {
    if (!open) return;
    fetch(origin + '/api/widget/poll?token=' + encodeURIComponent(token) + '&vid=' + encodeURIComponent(vid))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && Array.isArray(d.messages)) {
          if (d.messages.length !== lastCount) { msgs = d.messages; lastCount = d.messages.length; render(); }
        }
      }).catch(function () {});
  }
  function send() {
    var txt = input.value.trim(); if (!txt) return;
    if (!name) { name = window.prompt('Как к вам обращаться?', 'Посетитель') || 'Посетитель'; try { localStorage.setItem('airoom.widget.name', name); } catch (e) {} }
    input.value = '';
    msgs.push({ direction: 'in', text: txt }); render();
    fetch(origin + '/api/widget/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token, vid: vid, name: name, text: txt }) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.error) hint.textContent = 'Ошибка: ' + d.error; else { hint.textContent = 'Сообщение отправлено менеджеру.'; poll(); } })
      .catch(function () { hint.textContent = 'Нет связи с сервером. Попробуйте позже.'; });
  }
  btn.addEventListener('click', function () {
    open = !open; panel.classList.toggle('on', open);
    if (open) { msgs = []; lastCount = 0; render(); poll(); if (timer) clearInterval(timer); timer = setInterval(poll, 3000); input.focus(); }
    else if (timer) { clearInterval(timer); timer = null; }
  });
  panel.querySelector('.aiow-x').addEventListener('click', function () { open = false; panel.classList.remove('on'); if (timer) { clearInterval(timer); timer = null; } });
  panel.querySelector('#aiow-send').addEventListener('click', send);
  input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') send(); });
})();
