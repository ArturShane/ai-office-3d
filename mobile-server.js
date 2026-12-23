/* AI-Офис 3D — мобильное приложение: уведомления о статусах заказов, Web Push, клиентский и сотруднический режимы */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let webpush = null;
try { webpush = require('web-push'); } catch (e) { webpush = null; }

const STAGES = [
  { key: 'new', label: 'Новый лид' },
  { key: 'negotiation', label: 'Согласование' },
  { key: 'quote', label: 'КП отправлено' },
  { key: 'contract', label: 'Договор / оплата' },
  { key: 'shipment', label: 'Отгрузка' },
  { key: 'done', label: 'Закрыта' },
  { key: 'lost', label: 'Отказ' }
];
const STAGE_LABEL = {};
STAGES.forEach(function (s) { STAGE_LABEL[s.key] = s.label; });
function stageLabel(k) { return STAGE_LABEL[String(k || 'new')] || String(k || 'new'); }
function newId(prefix) { return prefix + '_' + crypto.randomBytes(6).toString('hex'); }

module.exports = function createMobile(deps) {
  const ROOT = deps.ROOT;
  const FILE = path.join(ROOT, 'mobile.json');
  const state = { vapid: { publicKey: '', privateKey: '' }, subscriptions: [], notifications: [], pushLog: [] };

  function load() {
    try {
      const raw = (deps.readJson ? deps.readJson(FILE, {}) : JSON.parse(fs.readFileSync(FILE, 'utf8') || '{}')) || {};
      if (raw.vapid && raw.vapid.publicKey && raw.vapid.privateKey) state.vapid = { publicKey: raw.vapid.publicKey, privateKey: raw.vapid.privateKey };
      if (Array.isArray(raw.subscriptions)) state.subscriptions = raw.subscriptions.filter(function (s) { return s && s.endpoint && s.keys && s.keys.p256dh && s.keys.auth; });
      if (Array.isArray(raw.notifications)) state.notifications = raw.notifications;
      if (Array.isArray(raw.pushLog)) state.pushLog = raw.pushLog;
    } catch (e) { /* первый запуск */ }
    if ((!state.vapid.publicKey || !state.vapid.privateKey) && webpush) {
      try { const k = webpush.generateVAPIDKeys(); state.vapid = { publicKey: k.publicKey, privateKey: k.privateKey }; save(); } catch (e) { /* ignore */ }
    }
  }
  function save() { try { if (deps.writeJson) deps.writeJson(FILE, state); else fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8'); } catch (e) { /* ignore */ } }
  function addNotification(rec) {
    const n = Object.assign({ id: newId('nt'), ts: Date.now(), read: false }, rec);
    state.notifications.unshift(n);
    if (state.notifications.length > 800) state.notifications = state.notifications.slice(0, 800);
    save();
    return n;
  }
  function vapidSubject() {
    const us = deps.getUsers() || [];
    const owner = us.find(function (u) { return u.role === 'owner' && u.email; }) || us.find(function (u) { return u.email; });
    return 'mailto:' + ((owner && owner.email) || 'admin@example.com');
  }
  async function sendPush(subs, payload) {
    const results = [];
    if (!webpush || !state.vapid.publicKey || !subs || !subs.length) return results;
    try { webpush.setVapidDetails(vapidSubject(), state.vapid.publicKey, state.vapid.privateKey); } catch (e) { return results; }
    const body = JSON.stringify(payload);
    for (const s of subs) {
      try {
        const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: 3600 });
        const res = { id: s.id, audience: s.audience, ok: true, status: (r && r.statusCode) || 201 };
        results.push(res);
        state.pushLog.push(Object.assign({ ts: Date.now() }, res));
      } catch (e) {
        const code = e && (e.statusCode || (e.body && e.statusCode));
        const res = { id: s.id, audience: s.audience, ok: false, status: code || 0, error: String((e && (e.body || e.message)) || e).slice(0, 220) };
        results.push(res);
        state.pushLog.push(Object.assign({ ts: Date.now() }, res));
        if (code === 404 || code === 410) {
          state.subscriptions = state.subscriptions.filter(function (x) { return x.endpoint !== s.endpoint; });
          save();
        }
      }
      if (state.pushLog.length > 40) state.pushLog = state.pushLog.slice(-40);
    }
    save();
    return results;
  }
  function guardChatsForUser(userKey) {
    const chats = (deps.getIntegr().guard && deps.getIntegr().guard.chats) || {};
    return Object.keys(chats).filter(function (cid) { const c = chats[cid]; return c && c.user === userKey; }).map(function (cid) { return cid; });
  }

  async function notifyDealStage(deal, prevStage) {
    if (!deal) return null;
    const stage = deal.stage || 'new';
    const oldLabel = prevStage ? stageLabel(prevStage) : '';
    const newLabel = stageLabel(stage);
    const num = deal.number || '';
    const client = deal.clientId ? deps.findClient(deal.clientId) : null;
    const clientText = prevStage
      ? ('Заказ ' + num + ' «' + (deal.title || '') + '»: статус изменён — ' + oldLabel + ' → ' + newLabel)
      : ('Заказ ' + num + ' «' + (deal.title || '') + '» создан. Статус: ' + newLabel);
    let targetKeys = [];
    if (client) {
      addNotification({ audience: 'client', clientId: client.id, dealId: deal.id, dealNumber: num, title: 'Статус заказа ' + num, text: clientText, stage: stage, oldStage: prevStage || '' });
      const subs = state.subscriptions.filter(function (s) { return s.audience === 'client' && s.clientId === client.id; });
      await sendPush(subs, { title: 'AI-Офис · заказ ' + num, body: clientText, tag: 'deal-' + deal.id, url: '/mobile.html?tab=notifications' });
      if (client.telegramId) {
        try {
          const base = deps.publicUrl ? deps.publicUrl() : '';
          await deps.tgSend(client.telegramId, '📦 ' + clientText + (base ? '\nОтследить заказ: ' + base + '/mobile.html' : ''));
        } catch (e) { /* ignore */ }
      }
    }
    const targetSet = {};
    if (client) {
      const r = deps.routing().resolveMessage({ channel: 'telegram', address: client.telegramId || '', clientId: client.id });
      if (r && r.assignee) targetSet[r.assignee] = 1;
    }
    if (!Object.keys(targetSet).length) (deps.getUsers() || []).forEach(function (u) { if (deps.isStaff(u)) targetSet[deps.ownerKey(u)] = 1; });
    targetKeys = Object.keys(targetSet);
    const empText = (client ? ('Клиент ' + client.name + ': ') : '') + 'заказ ' + num + (prevStage ? (' — ' + oldLabel + ' → ' + newLabel) : (' создан — ' + newLabel));
    for (const tk of targetKeys) {
      addNotification({ audience: 'employee', userKey: tk, dealId: deal.id, dealNumber: num, title: 'Заказ ' + num, text: empText, stage: stage, oldStage: prevStage || '' });
      const subs = state.subscriptions.filter(function (s) { return s.audience === 'employee' && s.userKey === tk; });
      await sendPush(subs, { title: 'AI-Офис · заказ ' + num, body: empText, tag: 'deal-' + deal.id, url: '/mobile.html?tab=notifications' });
      for (const cid of guardChatsForUser(tk)) { try { await deps.tgSend(cid, '🔔 ' + empText); } catch (e) { /* ignore */ } }
    }
    return { client: !!client, targets: targetKeys, text: clientText };
  }

  function auth(req, url) {
    const c = deps.portalClient ? deps.portalClient(req, url) : null;
    if (c) return { type: 'client', client: c };
    const u = deps.userAuth ? deps.userAuth(req) : null;
    if (u) return { type: 'employee', user: u };
    return null;
  }
  function notificationsFor(a) {
    if (a.type === 'client') return state.notifications.filter(function (n) { return n.audience === 'client' && n.clientId === a.client.id; });
    const k = deps.ownerKey(a.user);
    return state.notifications.filter(function (n) { return n.audience === 'employee' && n.userKey === k; });
  }
  function buildOverview(me) {
    const staff = deps.isStaff(me);
    const meKey = deps.ownerKey(me);
    const crm = deps.getCrm();
    const assigneeForClient = function (c) {
      if (!c) return '';
      const r = deps.routing().resolveMessage({ channel: 'telegram', address: c.telegramId || '', clientId: c.id });
      return (r && r.assignee) || '';
    };
    const deals = (crm.deals || []).slice().sort(function (a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); })
      .filter(function (d) {
        if (staff) return true;
        const c = d.clientId ? deps.findClient(d.clientId) : null;
        return !!c && assigneeForClient(c) === meKey;
      })
      .map(function (d) {
        const c = d.clientId ? deps.findClient(d.clientId) : null;
        return {
          id: d.id, number: d.number || '', title: d.title || 'Заказ', stage: d.stage || 'new', stageLabel: stageLabel(d.stage),
          amount: Number(d.amount) || 0, dueDate: d.dueDate || '', items: d.items || [], note: d.note || '',
          clientId: d.clientId || '', clientName: c ? c.name : '', clientPhone: c ? (c.phone || '') : '',
          assignee: c ? assigneeForClient(c) : '', assigneeName: c ? (deps.routing().resolveMessage({ channel: 'telegram', address: c.telegramId || '', clientId: c.id }).assigneeName || '') : '',
          canChangeStage: staff || (c && assigneeForClient(c) === meKey), updatedAt: d.updatedAt || d.createdAt || 0, createdAt: d.createdAt || 0
        };
      });
    const inboxAll = (deps.getInbox() || []).slice().reverse().map(function (m) { return deps.routing().enrich(m); });
    const inbox = staff ? inboxAll : inboxAll.filter(function (m) { return m.assignee === meKey; });
    const map = {};
    inbox.forEach(function (m) {
      const key = m.chatKey || ((m.channel || 'email') + ':' + String(m.address || m.clientId || '').toLowerCase());
      if (!map[key]) map[key] = { key: key, channel: m.channel || 'email', address: String(m.address || ''), title: '', clientId: m.clientId || '', level: m.level, levelName: m.levelName, levelColor: m.levelColor, assignee: m.assignee, assigneeName: m.assigneeName, lastText: String(m.text || '').slice(0, 160), lastTs: 0, count: 0, unread: 0 };
      const row = map[key];
      row.count += 1;
      if (m.status === 'new' && m.direction !== 'out') row.unread += 1;
      if ((m.ts || 0) >= row.lastTs) { row.lastTs = m.ts || 0; row.lastText = String(m.text || '').slice(0, 160); row.clientId = m.clientId || row.clientId; row.level = m.level || row.level; row.levelName = m.levelName || row.levelName; }
      if (!row.title) row.title = (m.clientId && (deps.findClient(m.clientId) || {}).name) || m.from || m.address || 'Чат';
    });
    Object.keys(map).forEach(function (k) {
      const c = map[k].clientId ? deps.findClient(map[k].clientId) : null;
      if (c) map[k].title = c.name || map[k].title;
    });
    const chats = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return (b.lastTs || 0) - (a.lastTs || 0); });
    return { ok: true, me: { name: me.name || me.email || me.phone || 'Сотрудник', role: me.role || 'user', key: meKey }, staff: staff, canManage: staff, stages: STAGES, deals: deals, inbox: inbox.slice(0, 600), chats: chats.slice(0, 100) };
  }

  async function handleApi(req, res, url, p) {
    if (p.indexOf('/api/mobile/') !== 0) return false;
    const json = deps.sendJson;
    if (p === '/api/mobile/push/key' && req.method === 'GET') { json(res, 200, { ok: true, publicKey: state.vapid.publicKey || '' }); return true; }

    if (p === '/api/mobile/push/status' && req.method === 'GET') {
      const a = auth(req, url);
      if (!a) { json(res, 401, { error: 'Нужен вход' }); return true; }
      const mine = a.type === 'client'
        ? state.subscriptions.filter(function (s) { return s.audience === 'client' && s.clientId === a.client.id; })
        : state.subscriptions.filter(function (s) { return s.audience === 'employee' && s.userKey === deps.ownerKey(a.user); });
      json(res, 200, { ok: true, subscribed: mine.length > 0, count: mine.length, last: state.pushLog.slice(-1) });
      return true;
    }
    if (p === '/api/mobile/push/test' && req.method === 'POST') {
      const a = auth(req, url);
      if (!a) { json(res, 401, { error: 'Нужен вход' }); return true; }
      const mine = a.type === 'client'
        ? state.subscriptions.filter(function (s) { return s.audience === 'client' && s.clientId === a.client.id; })
        : state.subscriptions.filter(function (s) { return s.audience === 'employee' && s.userKey === deps.ownerKey(a.user); });
      if (!mine.length) { json(res, 200, { ok: false, error: 'Уведомления ещё не включены на этом устройстве. Нажмите «Включить уведомления» и разрешите их.' }); return true; }
      const results = await sendPush(mine, { title: 'AI-Офис · проверка уведомлений', body: 'Push работает — уведомления о статусах заказов будут приходить сюда.', tag: 'test', url: '/mobile.html?tab=notifications' });
      const okCount = results.filter(function (r) { return r.ok; }).length;
      json(res, 200, { ok: okCount > 0, sent: okCount, total: mine.length, results: results });
      return true;
    }
    if (p === '/api/mobile/push/subscribe' && req.method === 'POST') {
      const a = auth(req, url);
      if (!a) { json(res, 401, { error: 'Нужен вход' }); return true; }
      let body = {}; try { body = JSON.parse((await deps.readBody(req)) || '{}'); } catch (e) { body = {}; }
      const sub = body.subscription || body;
      if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) { json(res, 400, { error: 'Некорректная подписка' }); return true; }
      const rec = { id: newId('ps'), audience: a.type === 'client' ? 'client' : 'employee', clientId: a.type === 'client' ? a.client.id : '', userKey: a.type === 'employee' ? deps.ownerKey(a.user) : '', endpoint: String(sub.endpoint).slice(0, 1200), keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }, ua: String(req.headers['user-agent'] || '').slice(0, 160), createdAt: Date.now() };
      state.subscriptions = state.subscriptions.filter(function (s) { return !(s.endpoint === rec.endpoint && s.audience === rec.audience && s.clientId === rec.clientId && s.userKey === rec.userKey); });
      state.subscriptions.push(rec);
      if (state.subscriptions.length > 300) state.subscriptions = state.subscriptions.slice(-300);
      save();
      json(res, 200, { ok: true, id: rec.id, audience: rec.audience });
      return true;
    }
    if (p === '/api/mobile/push/unsubscribe' && req.method === 'POST') {
      const a = auth(req, url);
      if (!a) { json(res, 401, { error: 'Нужен вход' }); return true; }
      let body = {}; try { body = JSON.parse((await deps.readBody(req)) || '{}'); } catch (e) { body = {}; }
      const endpoint = String(body.endpoint || '');
      state.subscriptions = state.subscriptions.filter(function (s) {
        const mine = (a.type === 'client') ? (s.audience === 'client' && s.clientId === a.client.id) : (s.audience === 'employee' && s.userKey === deps.ownerKey(a.user));
        return !(mine && (!endpoint || s.endpoint === endpoint));
      });
      save();
      json(res, 200, { ok: true });
      return true;
    }
    if (p === '/api/mobile/notifications' && req.method === 'GET') {
      const a = auth(req, url);
      if (!a) { json(res, 401, { error: 'Нужен вход' }); return true; }
      const list = notificationsFor(a);
      json(res, 200, { ok: true, unread: list.filter(function (n) { return !n.read; }).length, notifications: list.slice(0, 150) });
      return true;
    }
    if (p === '/api/mobile/notifications/read' && req.method === 'POST') {
      const a = auth(req, url);
      if (!a) { json(res, 401, { error: 'Нужен вход' }); return true; }
      let body = {}; try { body = JSON.parse((await deps.readBody(req)) || '{}'); } catch (e) { body = {}; }
      const targetId = String(body.id || '');
      notificationsFor(a).forEach(function (n) { if (!targetId || n.id === targetId) n.read = true; });
      save();
      json(res, 200, { ok: true });
      return true;
    }
    // Подтверждение входа на ПК прямо в мобильном приложении.
    // Принимаем токен из QR (mobile.html?pcLogin=...) либо 6-значный код с экрана ПК.
    function findPcTicket(body) {
      const tickets = deps.guardTickets || new Map();
      const token = String(body.token || '').trim();
      if (token) { const t = tickets.get(token); if (t) return t; }
      const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length === 6) {
        for (const t of tickets.values()) {
          if (t && t.status === 'pending' && t.exp > Date.now() && String(t.approveCode || '') === code) return t;
        }
      }
      return null;
    }
    if (p === '/api/mobile/session/adopt' && req.method === 'POST') {
      const u = deps.userAuth ? deps.userAuth(req) : null;
      if (!u) { json(res, 401, { error: 'Нужен вход сотрудника' }); return true; }
      const tok = deps.adoptMobileToken ? deps.adoptMobileToken(u, String(req.headers['x-auth-token'] || '')) : '';
      if (!tok) { json(res, 200, { ok: false, error: 'Не удалось обновить сессию' }); return true; }
      json(res, 200, { ok: true, token: tok });
      return true;
    }
    // Активная сессия на ПК: посмотреть из телефона и закрыть её.
    if (p === '/api/mobile/pc/session' && req.method === 'GET') {
      const u = deps.userAuth ? deps.userAuth(req) : null;
      if (!u) { json(res, 401, { error: 'Нужен вход сотрудника' }); return true; }
      const s = u.pcSession || null;
      const active = !!(u.token && s);
      json(res, 200, {
        ok: true, active: active, account: u.name || u.email || 'Сотрудник',
        session: active ? { at: s.at || u.tokenAt || 0, ip: s.ip || '—', ua: String(s.ua || '').slice(0, 160) } : null
      });
      return true;
    }
    if (p === '/api/mobile/pc/session/close' && req.method === 'POST') {
      if (deps.rateLimit && !deps.rateLimit('pcclose:' + deps.clientIp(req), 40, 10 * 60 * 1000)) { json(res, 429, { error: 'Слишком много запросов' }); return true; }
      const u = deps.userAuth ? deps.userAuth(req) : null;
      if (!u) { json(res, 401, { error: 'Нужен вход сотрудника' }); return true; }
      const had = deps.closePcSession ? deps.closePcSession(u) : false;
      json(res, 200, { ok: true, closed: !!had, active: false });
      return true;
    }
    if (p === '/api/mobile/pc/info' && req.method === 'POST') {
      if (deps.rateLimit && !deps.rateLimit('pcinfo:' + deps.clientIp(req), 80, 10 * 60 * 1000)) { json(res, 429, { error: 'Слишком много запросов' }); return true; }
      const u = deps.pcConfirmAuth ? deps.pcConfirmAuth(req) : null;
      if (!u) { json(res, 401, { error: 'Войдите как сотрудник, чтобы подтвердить вход на ПК' }); return true; }
      let body = {}; try { body = JSON.parse((await deps.readBody(req)) || '{}'); } catch (e) { body = {}; }
      const t = findPcTicket(body);
      if (!t) { json(res, 200, { ok: false, error: 'Запрос входа устарел или код неверный. Обновите QR-код или код на компьютере.' }); return true; }
      if (t.exp < Date.now()) { json(res, 200, { ok: false, error: 'Запрос входа устарел — обновите QR-код на компьютере.' }); return true; }
      if (t.status !== 'pending') { json(res, 200, { ok: true, status: t.status, already: true, account: u.name || u.email || 'Сотрудник' }); return true; }
      json(res, 200, { ok: true, status: 'pending', account: u.name || u.email || 'Сотрудник', email: u.email || '', ip: t.ip || '—', ua: String(t.ua || '').slice(0, 140), expiresAt: t.exp });
      return true;
    }
    if (p === '/api/mobile/pc/confirm' && req.method === 'POST') {
      if (deps.rateLimit && !deps.rateLimit('pcconf:' + deps.clientIp(req), 80, 10 * 60 * 1000)) { json(res, 429, { error: 'Слишком много запросов' }); return true; }
      const u = deps.pcConfirmAuth ? deps.pcConfirmAuth(req) : null;
      if (!u) { json(res, 401, { error: 'Войдите как сотрудник, чтобы подтвердить вход на ПК' }); return true; }
      let body = {}; try { body = JSON.parse((await deps.readBody(req)) || '{}'); } catch (e) { body = {}; }
      const t = findPcTicket(body);
      if (!t || t.exp < Date.now()) { json(res, 200, { ok: false, error: 'Запрос входа устарел. Обновите QR-код на компьютере.' }); return true; }
      if (t.status !== 'pending') { json(res, 200, { ok: true, status: t.status, note: t.status === 'confirmed' ? 'Вход уже подтверждён' : 'Вход уже отклонён' }); return true; }
      const action = String(body.action || 'ok');
      if (action === 'ok') {
        t.status = 'confirmed'; t.user = deps.ownerKey(u); t.confirmedAt = Date.now(); t.approvedBy = u.name || u.email || '';
        // Confirm-токен одноразовый: после подтверждения его нужно получить заново.
        u.pcConfirmToken = '';
        u.pcConfirmAt = 0;
        if (deps.saveUsers) { try { deps.saveUsers(); } catch (e) { /* ignore */ } }
        json(res, 200, { ok: true, status: 'confirmed', account: u.name || u.email || '' });
      } else {
        t.status = 'rejected'; t.rejectedAt = Date.now();
        json(res, 200, { ok: true, status: 'rejected' });
      }
      return true;
    }
    if (p === '/api/mobile/employee/login' && req.method === 'POST') {
      if (deps.rateLimit && !deps.rateLimit('memplogin:' + deps.clientIp(req), 20, 10 * 60 * 1000)) { json(res, 429, { error: 'Слишком много попыток входа, подождите 10 минут' }); return true; }
      let body = {}; try { body = JSON.parse((await deps.readBody(req)) || '{}'); } catch (e) { body = {}; }
      if (deps.verifyCaptcha && !deps.verifyCaptcha(body.captchaId, body.captcha)) { json(res, 400, { error: 'Неверный код с картинки. Обновите картинку и попробуйте снова.', code: 'captcha' }); return true; }
      const r = deps.employeeLogin ? deps.employeeLogin(body.login, body.pass) : { ok: false, error: 'Вход сотрудника временно недоступен' };
      if (!r || !r.ok) { json(res, 401, { error: (r && r.error) || 'Неверный логин или пароль' }); return true; }
      json(res, 200, { ok: true, user: r.user, token: r.token });
      return true;
    }
    // Мобильный доступ — только для клиентов. Вход сотрудника в мобильный офис отключён;
    // логин сотрудника используется только для подтверждения входа на ПК (pc/info, pc/confirm).
    if (p === '/api/mobile/employee/overview' && req.method === 'GET') {
      json(res, 403, { error: 'Мобильный доступ сотрудника отключён. Доступно только подтверждение входа на компьютер.' });
      return true;
    }
    if (p === '/api/mobile/employee/deal-stage' && req.method === 'POST') {
      json(res, 403, { error: 'Мобильный доступ сотрудника отключён. Доступно только подтверждение входа на компьютер.' });
      return true;
    }
    json(res, 404, { error: 'Неизвестный метод' });
    return true;
  }

  load();
  return {
    state: state,
    handleApi: handleApi,
    notifyDealStage: notifyDealStage,
    stageLabel: stageLabel,
    publicKey: function () { return state.vapid.publicKey || ''; }
  };
};
