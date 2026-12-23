/* AI-Офис 3D — PWA Guard: привязка iPhone (PWA), WebAuthn (Face ID / Touch ID), подтверждение входа по QR */
'use strict';
const crypto = require('crypto');

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }
function fromB64url(str) { return Buffer.from(String(str || ''), 'base64url'); }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest(); }
function sha256hex(str) { return crypto.createHash('sha256').update(String(str || '')).digest('hex'); }
function safeEqualHex(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8'), y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ---------------- минимальный CBOR-декодер (для attestationObject и COSE-ключа) ---------------- */
function cborDecode(buf, offset) {
  offset = offset || 0;
  if (offset >= buf.length) throw new Error('CBOR: конец данных');
  const ib = buf[offset++];
  const major = ib >> 5;
  const ai = ib & 31;
  if (major === 7) {
    if (ai === 20) return { value: false, offset: offset };
    if (ai === 21) return { value: true, offset: offset };
    if (ai === 22 || ai === 23) return { value: null, offset: offset };
    if (ai === 26) { return { value: buf.readFloatBE(offset), offset: offset + 4 }; }
    if (ai === 27) { return { value: buf.readDoubleBE(offset), offset: offset + 8 }; }
    return { value: null, offset: offset };
  }
  let len;
  if (ai < 24) len = ai;
  else if (ai === 24) len = buf[offset++];
  else if (ai === 25) { len = buf.readUInt16BE(offset); offset += 2; }
  else if (ai === 26) { len = buf.readUInt32BE(offset); offset += 4; }
  else if (ai === 27) { len = Number(buf.readBigUInt64BE(offset)); offset += 8; }
  else throw new Error('CBOR: не поддерживаемая длина');
  if (major === 0) return { value: len, offset: offset };
  if (major === 1) return { value: -1 - len, offset: offset };
  if (major === 2) { if (offset + len > buf.length) throw new Error('CBOR: bytes'); return { value: buf.subarray(offset, offset + len), offset: offset + len }; }
  if (major === 3) { if (offset + len > buf.length) throw new Error('CBOR: text'); return { value: buf.subarray(offset, offset + len).toString('utf8'), offset: offset + len }; }
  if (major === 4) {
    const arr = [];
    for (let i = 0; i < len; i++) { const r = cborDecode(buf, offset); arr.push(r.value); offset = r.offset; }
    return { value: arr, offset: offset };
  }
  if (major === 5) {
    const obj = {};
    for (let i = 0; i < len; i++) {
      const k = cborDecode(buf, offset); offset = k.offset;
      const v = cborDecode(buf, offset); offset = v.offset;
      obj[String(k.value)] = v.value;
    }
    return { value: obj, offset: offset };
  }
  if (major === 6) { const inner = cborDecode(buf, offset); return { value: inner.value, offset: inner.offset }; }
  throw new Error('CBOR: неизвестный тип ' + major);
}

module.exports = function createPwaGuard(deps) {
  const json = deps.sendJson;
  const users = deps.users;
  const getIntegr = deps.getIntegr;
  const saveIntegr = deps.saveIntegr;
  const guardTickets = deps.guardTickets;
  const ownerKey = deps.ownerKey;
  const readBody = deps.readBody;
  const clientIp = deps.clientIp;
  const rateLimit = deps.rateLimit;
  const isTunnelRequest = deps.isTunnelRequest;

  const pairCodes = new Map();   // code -> { user, name, exp, used, deviceId, deviceName }
  const regChallenges = new Map(); // deviceId -> { challenge, exp }
  const authChallenges = new Map(); // deviceId -> { challenge, exp, token }

  function integr() { return getIntegr(); }
  function pubBase() {
    const g = integr().guard || {};
    return String(g.publicUrl || process.env.GUARD_PUBLIC_URL || '').replace(/\/+$/, '');
  }
  function rpInfo() {
    const pub = pubBase();
    if (!/^https:\/\//i.test(pub)) return null;
    try { const u = new URL(pub); return { base: pub, rpId: u.hostname, origin: u.origin }; } catch (e) { return null; }
  }
  function devices() {
    const g = integr().guard || {};
    if (!g.pwaDevices || typeof g.pwaDevices !== 'object') g.pwaDevices = {};
    return g.pwaDevices;
  }
  function findDevice(id) { return devices()[String(id || '')] || null; }
  function verifyDevice(id, token) {
    const d = findDevice(id);
    if (!d || !token) return null;
    if (!safeEqualHex(d.tokenHash, sha256hex(token))) return null;
    d.lastSeen = Date.now();
    return d;
  }
  async function body(req) { try { return JSON.parse((await readBody(req)) || '{}'); } catch (e) { return {}; } }
  function cleanMaps() {
    const now = Date.now();
    for (const [k, v] of pairCodes) if (v.exp < now - 60000) pairCodes.delete(k);
    for (const [k, v] of regChallenges) if (v.exp < now) regChallenges.delete(k);
    for (const [k, v] of authChallenges) if (v.exp < now) authChallenges.delete(k);
  }

  function parseAuthData(authData) {
    if (!Buffer.isBuffer(authData) || authData.length < 37) throw new Error('authData слишком короткий');
    const rpIdHash = authData.subarray(0, 32);
    const flags = authData[32];
    const signCount = authData.readUInt32BE(33);
    const out = { rpIdHash: rpIdHash, flags: flags, signCount: signCount, userPresent: !!(flags & 0x01), userVerified: !!(flags & 0x04), hasAttested: !!(flags & 0x40) };
    if (out.hasAttested) {
      let off = 37;
      if (authData.length < off + 18) throw new Error('authData: нет данных ключа');
      out.aaguid = authData.subarray(off, off + 16); off += 16;
      const credLen = authData.readUInt16BE(off); off += 2;
      if (credLen < 16 || authData.length < off + credLen) throw new Error('authData: неверная длина ключа');
      out.credentialId = authData.subarray(off, off + credLen); off += credLen;
      const cose = cborDecode(authData, off).value;
      if (!cose || cose[1] !== 2 || cose[3] !== -7 || cose[-1] !== 1) throw new Error('Поддерживается только ключ ES256 (P-256)');
      if (!Buffer.isBuffer(cose[-2]) || !Buffer.isBuffer(cose[-3])) throw new Error('COSE: нет координат ключа');
      out.publicKeyJwk = { kty: 'EC', crv: 'P-256', x: b64url(cose[-2]), y: b64url(cose[-3]), ext: true };
    }
    return out;
  }

  async function verifyRegistration(device, cred, rp) {
    if (!cred || !cred.id || !cred.response || !cred.response.clientDataJSON || !cred.response.attestationObject) throw new Error('Неполные данные ключа');
    const clientBuf = fromB64url(cred.response.clientDataJSON);
    let cd; try { cd = JSON.parse(clientBuf.toString('utf8')); } catch (e) { throw new Error('clientDataJSON не JSON'); }
    if (cd.type !== 'webauthn.create') throw new Error('Неверный тип регистрации');
    const ch = regChallenges.get(String(device.id));
    if (!ch || ch.exp < Date.now()) throw new Error('Запрос регистрации устарел — попробуйте снова');
    if (String(cd.challenge) !== ch.challenge) throw new Error('Неверный challenge регистрации');
    if (String(cd.origin || '').replace(/\/+$/, '') !== rp.origin) throw new Error('Origin не совпадает');
    const att = cborDecode(fromB64url(cred.response.attestationObject)).value;
    if (!att || !Buffer.isBuffer(att.authData)) throw new Error('Нет authData в attestationObject');
    const ad = parseAuthData(att.authData);
    if (!ad.rpIdHash.equals(sha256(rp.rpId))) throw new Error('RP ID не совпадает');
    if (!ad.userPresent || !ad.userVerified) throw new Error('Нужно подтверждение Face ID / Touch ID (UV)');
    if (!ad.hasAttested || !ad.publicKeyJwk || !ad.credentialId) throw new Error('Нет привязанного ключа');
    device.webAuthn = {
      credentialId: b64url(ad.credentialId),
      publicKeyJwk: ad.publicKeyJwk,
      counter: ad.signCount || 0,
      transports: Array.isArray(cred.transports) ? cred.transports : (cred.response && cred.response.transports) || [],
      createdAt: Date.now()
    };
    regChallenges.delete(String(device.id));
    return device.webAuthn;
  }

  async function verifyAssertion(device, assertion, expectedToken, rp) {
    if (!assertion || !assertion.response) throw new Error('Нет данных Face ID / Touch ID');
    const store = device.webAuthn;
    if (!store) throw new Error('Face ID ещё не настроен на этом устройстве');
    const ch = authChallenges.get(String(device.id));
    if (!ch || ch.exp < Date.now()) throw new Error('Запрос подтверждения устарел — попробуйте снова');
    if (ch.token !== expectedToken) throw new Error('Запрос относится к другому входу');
    const clientBuf = fromB64url(assertion.response.clientDataJSON);
    let cd; try { cd = JSON.parse(clientBuf.toString('utf8')); } catch (e) { throw new Error('clientDataJSON не JSON'); }
    if (cd.type !== 'webauthn.get') throw new Error('Неверный тип подтверждения');
    if (String(cd.challenge) !== ch.challenge) throw new Error('Неверный challenge подтверждения');
    if (String(cd.origin || '').replace(/\/+$/, '') !== rp.origin) throw new Error('Origin не совпадает');
    const authData = fromB64url(assertion.response.authenticatorData);
    const ad = parseAuthData(authData);
    if (!ad.rpIdHash.equals(sha256(rp.rpId))) throw new Error('RP ID не совпадает');
    if (!ad.userPresent || !ad.userVerified) throw new Error('Нужно подтверждение Face ID / Touch ID');
    const credId = String(assertion.id || assertion.rawId || '');
    const credIdNorm = b64url(fromB64url(credId));
    if (credIdNorm !== store.credentialId) throw new Error('Ключ не совпадает с привязанным');
    const sig = fromB64url(assertion.response.signature);
    const pub = crypto.createPublicKey({ key: store.publicKeyJwk, format: 'jwk' });
    const signed = Buffer.concat([authData, sha256(clientBuf)]);
    const ok = crypto.verify('sha256', signed, { key: pub }, sig); // WebAuthn ES256: подпись в DER
    if (!ok) throw new Error('Подпись Face ID / Touch ID не прошла проверку');
    if (ad.signCount > 0 && ad.signCount <= (store.counter || 0)) throw new Error('Счётчик ключа не увеличился');
    if (ad.signCount) store.counter = ad.signCount;
    authChallenges.delete(String(device.id));
    await Promise.resolve();
    return true;
  }

  /* ---------------- публичные маршруты (доступны через HTTPS-туннель) ---------------- */
  async function handlePublic(req, res, url, p) {
    if (p.indexOf('/api/guard/pwa/') !== 0) return false;

    // 1) привязка нового устройства по коду с компьютера
    if (p === '/api/guard/pwa/pair' && req.method === 'POST') {
      if (!rateLimit('pwapair:' + clientIp(req), 30, 10 * 60 * 1000)) { json(res, 429, { ok: false, error: 'Слишком много попыток' }); return true; }
      const b = await body(req);
      const code = String(b.code || '').trim().toUpperCase();
      const rec = pairCodes.get(code);
      if (!rec || rec.exp < Date.now()) { json(res, 200, { ok: false, error: 'Код подключения устарел. Получите новый QR в профиле на компьютере.' }); return true; }
      if (rec.used) { json(res, 200, { ok: false, error: 'Код подключения уже использован. Получите новый QR на компьютере.' }); return true; }
      const rp = rpInfo();
      if (!rp) { json(res, 200, { ok: false, error: 'Публичный HTTPS ещё не настроен на компьютере' }); return true; }
      const g = integr();
      if (!g.guard) g.guard = { chats: {} };
      if (!g.guard.pwaDevices) g.guard.pwaDevices = {};
      const deviceId = crypto.randomBytes(8).toString('hex');
      const deviceToken = crypto.randomBytes(24).toString('base64url');
      const name = String(b.name || 'iPhone').trim().slice(0, 60) || 'iPhone';
      const device = { id: deviceId, user: rec.user, userLabel: rec.name || rec.user, name: name, createdAt: Date.now(), lastSeen: Date.now(), tokenHash: sha256hex(deviceToken), webAuthn: null };
      g.guard.pwaDevices[deviceId] = device;
      saveIntegr();
      rec.used = true; rec.deviceId = deviceId; rec.deviceName = name;
      json(res, 200, { ok: true, deviceId: deviceId, deviceToken: deviceToken, account: device.userLabel, name: name, publicUrl: rp.base });
      return true;
    }

    // 2) информация о запросе входа
    if (p === '/api/guard/pwa/info' && req.method === 'POST') {
      if (!rateLimit('pwainfo:' + clientIp(req), 120, 10 * 60 * 1000)) { json(res, 429, { ok: false, error: 'Слишком много запросов' }); return true; }
      const b = await body(req);
      const device = verifyDevice(b.deviceId, b.deviceToken);
      if (!device) { json(res, 200, { ok: false, error: 'Устройство не подключено. Отсканируйте QR подключения из профиля на компьютере.' }); return true; }
      const t = guardTickets.get(String(b.token || ''));
      if (!t || t.status !== 'pending' || t.exp < Date.now()) { json(res, 200, { ok: false, error: 'QR-код устарел или уже использован. Обновите QR-код на компьютере.' }); return true; }
      saveIntegr();
      json(res, 200, { ok: true, account: device.userLabel || device.user, ip: t.ip || '—', ua: String(t.ua || '').slice(0, 140), expiresAt: t.exp, deviceName: device.name, hasPasskey: !!device.webAuthn });
      return true;
    }

    // 3) подтверждение / отмена входа
    if (p === '/api/guard/pwa/confirm' && req.method === 'POST') {
      if (!rateLimit('pwaconf:' + clientIp(req), 120, 10 * 60 * 1000)) { json(res, 429, { ok: false, error: 'Слишком много запросов' }); return true; }
      const b = await body(req);
      const device = verifyDevice(b.deviceId, b.deviceToken);
      if (!device) { json(res, 200, { ok: false, error: 'Устройство не подключено' }); return true; }
      const token = String(b.token || '');
      const t = guardTickets.get(token);
      if (!t || t.exp < Date.now()) { json(res, 200, { ok: false, error: 'QR-код устарел — обновите его на компьютере' }); return true; }
      if (t.status !== 'pending') { json(res, 200, { ok: true, status: t.status, note: t.status === 'confirmed' ? 'Вход уже подтверждён' : 'Вход уже отклонён' }); return true; }
      const action = String(b.action || 'ok');
      if (action === 'ok') {
        const rp = rpInfo();
        if (!rp) { json(res, 200, { ok: false, error: 'Публичный HTTPS не настроен' }); return true; }
        if (device.webAuthn) {
          try { await verifyAssertion(device, b.assertion, token, rp); }
          catch (e) { json(res, 200, { ok: false, error: (e && e.message) || 'Не удалось проверить Face ID / Touch ID', needAssertion: true }); return true; }
        }
        t.status = 'confirmed'; t.user = device.user; t.confirmedAt = Date.now(); saveIntegr();
        json(res, 200, { ok: true, status: 'confirmed' });
      } else {
        t.status = 'rejected'; t.rejectedAt = Date.now();
        json(res, 200, { ok: true, status: 'rejected' });
      }
      return true;
    }

    // 4) регистрация WebAuthn-ключа (Face ID / Touch ID)
    if (p === '/api/guard/pwa/webauthn/register-options' && req.method === 'POST') {
      const b = await body(req);
      const device = verifyDevice(b.deviceId, b.deviceToken);
      if (!device) { json(res, 200, { ok: false, error: 'Устройство не подключено' }); return true; }
      const rp = rpInfo();
      if (!rp) { json(res, 200, { ok: false, error: 'Публичный HTTPS не настроен' }); return true; }
      const challenge = crypto.randomBytes(32).toString('base64url');
      regChallenges.set(String(device.id), { challenge: challenge, exp: Date.now() + 5 * 60 * 1000 });
      json(res, 200, {
        ok: true,
        options: {
          challenge: challenge,
          rp: { name: 'AI-Офис 3D', id: rp.rpId },
          user: { id: b64url(Buffer.from('ai-office-guard:' + device.id)), name: device.userLabel || device.user, displayName: device.userLabel || device.user },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          timeout: 60000,
          attestation: 'none',
          authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', requireResidentKey: false, userVerification: 'required' },
          excludeCredentials: []
        }
      });
      return true;
    }
    if (p === '/api/guard/pwa/webauthn/register' && req.method === 'POST') {
      const b = await body(req);
      const device = verifyDevice(b.deviceId, b.deviceToken);
      if (!device) { json(res, 200, { ok: false, error: 'Устройство не подключено' }); return true; }
      const rp = rpInfo();
      if (!rp) { json(res, 200, { ok: false, error: 'Публичный HTTPS не настроен' }); return true; }
      try {
        await verifyRegistration(device, b.credential, rp);
        saveIntegr();
        json(res, 200, { ok: true, hasPasskey: true });
      } catch (e) { json(res, 200, { ok: false, error: (e && e.message) || 'Не удалось сохранить Face ID / Touch ID' }); }
      return true;
    }

    // 5) параметры подтверждения WebAuthn
    if (p === '/api/guard/pwa/webauthn/assert-options' && req.method === 'POST') {
      const b = await body(req);
      const device = verifyDevice(b.deviceId, b.deviceToken);
      if (!device) { json(res, 200, { ok: false, error: 'Устройство не подключено' }); return true; }
      if (!device.webAuthn) { json(res, 200, { ok: false, error: 'Face ID ещё не настроен на устройстве', noPasskey: true }); return true; }
      const rp = rpInfo();
      if (!rp) { json(res, 200, { ok: false, error: 'Публичный HTTPS не настроен' }); return true; }
      const token = String(b.token || '');
      const challenge = crypto.randomBytes(32).toString('base64url');
      authChallenges.set(String(device.id), { challenge: challenge, exp: Date.now() + 5 * 60 * 1000, token: token });
      json(res, 200, {
        ok: true,
        options: {
          challenge: challenge,
          timeout: 60000,
          rpId: rp.rpId,
          allowCredentials: [{ type: 'public-key', id: device.webAuthn.credentialId, transports: ['internal'] }],
          userVerification: 'required'
        }
      });
      return true;
    }

    return false;
  }

  /* ---------------- локальные маршруты (только с этого компьютера, после входа) ---------------- */
  async function handleAuth(req, res, url, p, me) {
    if (p.indexOf('/api/guard/pwa/') !== 0) return false;
    cleanMaps();
    if (isTunnelRequest(req)) {
      // локальные PWA-маршруты через публичный туннель недоступны
      json(res, 403, { error: 'Доступно только с компьютера' });
      return true;
    }
    if (!me) return false;

    if (p === '/api/guard/pwa/pair-code' && req.method === 'POST') {
      const rp = rpInfo();
      if (!rp) { json(res, 400, { error: 'Сначала включите публичный HTTPS-туннель (Tailscale Funnel), чтобы iPhone мог открыть приложение.' }); return true; }
      const code = crypto.randomBytes(4).toString('hex').toUpperCase();
      const rec = { user: ownerKey(me), name: me.name || me.email || me.phone || '', exp: Date.now() + 10 * 60 * 1000, used: false };
      pairCodes.set(code, rec);
      json(res, 200, { ok: true, code: code, url: rp.base + '/pwa.html?pair=' + code, expiresAt: rec.exp, publicUrl: rp.base });
      return true;
    }
    if (p === '/api/guard/pwa/pair-status' && req.method === 'GET') {
      const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
      const rec = pairCodes.get(code);
      json(res, 200, { paired: !!(rec && rec.used), expired: !rec || rec.exp < Date.now(), deviceName: (rec && rec.deviceName) || '', account: (rec && rec.name) || '' });
      return true;
    }
    if (p === '/api/guard/pwa/devices' && req.method === 'GET') {
      const meKey = ownerKey(me);
      const list = Object.keys(devices()).map(function (id) {
        const d = devices()[id];
        return d && d.user === meKey ? { id: d.id, name: d.name, userLabel: d.userLabel, createdAt: d.createdAt, lastSeen: d.lastSeen, hasPasskey: !!d.webAuthn } : null;
      }).filter(Boolean);
      json(res, 200, { ok: true, devices: list });
      return true;
    }
    if (p === '/api/guard/pwa/forget' && req.method === 'POST') {
      const b = await body(req);
      const d = devices()[String(b.deviceId || '')];
      if (d && d.user === ownerKey(me)) { delete devices()[String(b.deviceId || '')]; saveIntegr(); json(res, 200, { ok: true }); }
      else json(res, 200, { ok: false, error: 'Устройство не найдено' });
      return true;
    }
    return false;
  }

  return { handlePublic: handlePublic, handleAuth: handleAuth };
};
