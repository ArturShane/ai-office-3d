(function () {
      const params = new URLSearchParams(location.search);
      const token = params.get('t') || '';
      const phoneParam = params.get('p') || '';
      const stage = document.getElementById('stage');
      const statusEl = document.getElementById('status');
      const titleEl = document.getElementById('title');
      const subtitleEl = document.getElementById('subtitle');

      let faceIdSupported = false;
      let current = { phone: '', name: '', sessionToken: '' };

      function setStatus(text, cls) {
        statusEl.textContent = text || '';
        statusEl.className = 'status' + (cls ? ' ' + cls : '');
      }

      function normalizePhone(v) {
        let d = String(v || '').replace(/\D/g, '');
        if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
        if (d.length === 10) d = '7' + d;
        return d;
      }

      function prettyPhone(d) {
        const s = String(d || '');
        if (s.length !== 11) return '+' + s;
        return '+7 ' + s.slice(1, 4) + ' ' + s.slice(4, 7) + '-' + s.slice(7, 9) + '-' + s.slice(9, 11);
      }

      function base64url(bytes) {
        let s = '';
        bytes.forEach(function (b) { s += String.fromCharCode(b); });
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      }
      function fromBase64url(str) {
        const s = atob(String(str).replace(/-/g, '+').replace(/_/g, '/'));
        const out = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
        return out;
      }
      function randomBytes(n) {
        const a = new Uint8Array(n);
        crypto.getRandomValues(a);
        return a;
      }

      function savedIdentity() {
        try {
          const pu = JSON.parse(localStorage.getItem('airoom.phoneUser') || 'null');
          if (pu && pu.phone) return { phone: pu.phone, name: pu.name || 'Пользователь телефона', sessionToken: pu.token || '' };
          const s = JSON.parse(localStorage.getItem('airoom.session') || 'null');
          if (s && (s.phone || s.token)) {
            return { phone: s.phone || '', name: s.name || s.email || 'Пользователь телефона', sessionToken: s.token || '' };
          }
        } catch (e) { /* нет доступа */ }
        return null;
      }

      function rememberPhone(phone, name, token) {
        try { localStorage.setItem('airoom.phoneUser', JSON.stringify({ phone: phone, name: name || '', token: token || '' })); } catch (e) {}
      }

      function done() {
        stage.innerHTML = '<div class="code">✓</div>';
        titleEl.textContent = 'Вход подтверждён';
        subtitleEl.textContent = 'Вернитесь к компьютеру — офис уже открывается.';
        setStatus('Готово', 'ok');
      }

      async function confirmQr(phone, sessionToken) {
        setStatus('Подтверждаем…');
        try {
          const r = await fetch('/api/qr/confirm', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: token, phone: phone, sessionToken: sessionToken || '' })
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) { setStatus(d.error || 'Не удалось подтвердить', 'err'); return; }
          const u = d.user || {};
          rememberPhone(u.phone || phone, u.name || '', d.sessionToken || d.token || '');
          done();
        } catch (e) { setStatus('Сервер недоступен', 'err'); }
      }

      // ---------------------------------------------------- Face ID / Touch ID
      async function checkBiometrics() {
        try {
          if (!window.PublicKeyCredential || !navigator.credentials) return false;
          if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
          return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        } catch (e) { return false; }
      }

      async function runFaceId() {
        const challenge = randomBytes(32);
        const savedId = (function () { try { return localStorage.getItem('airoom.passkeyId'); } catch (e) { return null; } })();
        if (savedId) {
          await navigator.credentials.get({
            publicKey: {
              challenge: challenge,
              timeout: 60000,
              userVerification: 'required',
              allowCredentials: [{ id: fromBase64url(savedId), type: 'public-key', transports: ['internal'] }]
            }
          });
          return;
        }
        const userId = randomBytes(16);
        const label = current.phone ? prettyPhone(current.phone) : 'AI-офис 3D';
        const cred = await navigator.credentials.create({
          publicKey: {
            challenge: challenge,
            rp: { id: location.hostname, name: 'AI-офис 3D' },
            user: { id: userId, name: label, displayName: current.name || label },
            pubKeyCredParams: [
              { type: 'public-key', alg: -7 },
              { type: 'public-key', alg: -257 }
            ],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              userVerification: 'required',
              residentKey: 'preferred'
            },
            timeout: 60000,
            attestation: 'none'
          }
        });
        if (cred && cred.id) {
          try { localStorage.setItem('airoom.passkeyId', cred.id); } catch (e) {}
        }
      }

      async function confirmWithFaceId(phone, sessionToken) {
        if (!faceIdSupported) { confirmQr(phone, sessionToken); return; }
        setStatus('Подтвердите с Face ID…');
        try {
          await runFaceId();
        } catch (e) {
          if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) {
            setStatus('Face ID отменён — можно подтвердить без него', 'err');
          } else {
            setStatus('Face ID недоступен на этом устройстве — подтвердите без него', 'err');
            faceIdSupported = false;
          }
          return;
        }
        await confirmQr(phone, sessionToken);
      }

      // ---------------------------------------------------- экраны
      function faceIdButton(phone, sessionToken) {
        return '<button class="faceid" id="faceid"><span class="fi">🔒</span> Подтвердить с Face ID</button>' +
          '<button class="ghost" id="fallback">Подтвердить без Face ID</button>';
      }

      function wireFaceId(phone, sessionToken) {
        const face = document.getElementById('faceid');
        if (face) face.addEventListener('click', function () { confirmWithFaceId(phone, sessionToken); });
        const fb = document.getElementById('fallback');
        if (fb) fb.addEventListener('click', function () { confirmQr(phone, sessionToken); });
      }

      function showPhoneForm(prefill) {
        stage.innerHTML = '<label for="phone">Номер телефона</label>' +
          '<input id="phone" type="tel" inputmode="tel" placeholder="+7 999 123-45-67" value="' + (prefill || '') + '">' +
          '<div class="hint" style="margin:8px 0 0">' +
          (faceIdSupported ? 'Шаг 1 из 2: номер телефона. Дальше — Face ID.' : 'Введите номер и подтвердите вход.') +
          '</div>' +
          '<button id="confirm" class="' + (faceIdSupported ? 'faceid' : '') + '">' +
          (faceIdSupported ? '<span class="fi">🔒</span> Продолжить с Face ID' : 'Подтвердить вход') + '</button>';
        document.getElementById('confirm').addEventListener('click', function () {
          const phone = normalizePhone(document.getElementById('phone').value);
          if (!/^7\d{10}$/.test(phone)) { setStatus('Введите номер телефона', 'err'); return; }
          current.phone = phone;
          if (faceIdSupported) confirmWithFaceId(phone, '');
          else confirmQr(phone, '');
        });
      }

      function showConfirm(phone, sessionToken) {
        current.phone = phone;
        stage.innerHTML = '<div class="who">' +
          '<div class="avatar">👤</div>' +
          '<div class="name">' + (current.name || 'Пользователь телефона') + '</div>' +
          (phone ? '<div class="phone">' + prettyPhone(phone) + '</div>' : '') +
          '</div>' +
          (faceIdSupported
            ? '<div class="badge">Face ID готов к подтверждению</div>' + faceIdButton(phone, sessionToken)
            : '<button id="fallback">Подтвердить вход</button>');
        if (faceIdSupported) wireFaceId(phone, sessionToken);
        else document.getElementById('fallback').addEventListener('click', function () { confirmQr(phone, sessionToken); });
      }

      function showSaved(id) {
        current = { phone: id.phone || '', name: id.name || '', sessionToken: id.sessionToken || '' };
        showConfirm(current.phone, current.sessionToken);
        const other = document.createElement('button');
        other.className = 'ghost';
        other.textContent = 'Войти другим номером';
        other.addEventListener('click', function () { setStatus(''); current = { phone: '', name: '', sessionToken: '' }; showPhoneForm(''); });
        stage.appendChild(other);
      }

      // ---------------------------------------------------- старт
      (async function () {
        faceIdSupported = await checkBiometrics();
        if (token) {
          subtitleEl.textContent = 'Проверяем QR-код…';
          stage.innerHTML = '<div class="muted" style="text-align:center;padding:10px 0">Проверяем QR-код…</div>';
          let qrState = '';
          try {
            const r = await fetch('/api/qr/status?token=' + encodeURIComponent(token));
            const d = await r.json().catch(() => ({}));
            qrState = d.status || '';
          } catch (e) { qrState = ''; }
          if (qrState === 'confirmed') {
            titleEl.textContent = 'Этот QR уже использован';
            subtitleEl.textContent = 'Вход по этому коду уже подтверждён. На компьютере откройте новый QR и отсканируйте его заново.';
            stage.innerHTML = '';
            setStatus('');
            return;
          }
          if (qrState === 'expired') {
            titleEl.textContent = 'QR-код устарел';
            subtitleEl.textContent = 'Код действует 5 минут. На компьютере нажмите «Обновить QR-код» и отсканируйте новый.';
            stage.innerHTML = '';
            setStatus('');
            return;
          }
          const id = savedIdentity();
          if (id) showSaved(id);
          else showPhoneForm('');
          subtitleEl.textContent = faceIdSupported
            ? 'Отсканировали QR — подтвердите вход с Face ID на этом телефоне.'
            : 'Отсканировали QR — подтвердите вход на этом телефоне.';
        } else if (phoneParam) {
          titleEl.textContent = 'Код из push-уведомления';
          stage.innerHTML = '<label for="code">Код из push-уведомления</label>' +
            '<input id="code" inputmode="numeric" maxlength="4" placeholder="0000" value="">' +
            '<button id="confirm">Подтвердить код</button>';
          document.getElementById('confirm').addEventListener('click', async function () {
            const code = (document.getElementById('code').value || '').trim();
            if (!/^\d{4}$/.test(code)) { setStatus('Введите 4 цифры', 'err'); return; }
            setStatus('Проверяем код…');
            try {
              const r = await fetch('/api/phone/confirm', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: phoneParam, code: code })
              });
              const d = await r.json().catch(function () { return {}; });
              if (!r.ok) { setStatus(d.error || 'Неверный код', 'err'); return; }
              rememberPhone(normalizePhone(phoneParam), (d.user && d.user.name) || '');
              done();
            } catch (e) { setStatus('Сервер недоступен', 'err'); }
          });
        } else {
          titleEl.textContent = 'Откройте QR-код на компьютере';
          subtitleEl.textContent = 'Наведите камеру телефона на свежий QR-код на странице входа — откроется эта страница.';
          stage.innerHTML = '<p style="margin:0 0 6px">Похоже, этот QR ведёт не на страницу подтверждения, а на главную страницу сайта. ' +
            'Так бывает у старого QR-кода (из презентации или скриншота).</p>' +
            '<button id="goHome">Открыть страницу входа</button>';
          document.getElementById('goHome').addEventListener('click', function () { location.href = '/'; });
        }
      })();
    })();
