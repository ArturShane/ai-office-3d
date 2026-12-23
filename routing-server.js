/* AI-Офис 3D — распределение чатов, уровни клиентов (Клиент/VIP/Партнёр/Сотрудник), автоповышение статуса и коды сотрудников */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_LEVELS = [
  { id: 'client', name: 'Клиент', color: '#86b06a' },
  { id: 'vip', name: 'VIP', color: '#ffd27a' },
  { id: 'partner', name: 'Партнёр', color: '#b58cff' },
  { id: 'employee', name: 'Сотрудник', color: '#4dd0e1' }
];
const DEFAULT_KEYWORDS = ['партнерств', 'партнёрств', 'сотрудничеств', 'дилер', 'дистрибьют', 'франшиз', 'совместн'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_CODE_ATTEMPTS = 5;
const CODE_LOCK_MS = 10 * 60 * 1000;

function chatKeyOf(m) {
  const channel = String((m && m.channel) || 'email');
  const addr = String((m && (m.address || m.clientId)) || '').trim().toLowerCase();
  return channel + ':' + addr;
}
function normCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function safeEqualHex(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8'), y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function cleanLevels(list) {
  const out = [];
  const seen = {};
  (Array.isArray(list) ? list : []).forEach(function (l) {
    if (!l) return;
    let id = String(l.id || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{2,30}$/.test(id)) id = 'lv_' + Math.random().toString(36).slice(2, 8);
    if (seen[id]) return;
    seen[id] = 1;
    const name = String(l.name || '').trim().slice(0, 40) || 'Уровень';
    const color = /^#[0-9a-f]{3,8}$/i.test(String(l.color || '')) ? l.color : '#86b06a';
    out.push({ id: id, name: name, color: color });
  });
  if (!out.length) out.push.apply(out, DEFAULT_LEVELS.map(function (x) { return Object.assign({}, x); }));
  return out.slice(0, 30);
}
function genEmployeeCode() {
  const bytes = crypto.randomBytes(12);
  let raw = '';
  for (let i = 0; i < 12; i++) raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return 'EMP-' + raw.slice(0, 4) + '-' + raw.slice(4, 8) + '-' + raw.slice(8, 12);
}

module.exports = function createRouting(deps) {
  const ROOT = deps.ROOT;
  const getCrm = deps.getCrm;
  const getInbox = deps.getInbox;
  const getUsers = deps.getUsers;
  const ownerKey = deps.ownerKey;
  const isStaff = deps.isStaff;
  const sendJson = deps.sendJson;
  const readBody = deps.readBody;
  const saveCrm = deps.saveCrm;
  const saveInbox = deps.saveInbox;
  const getBotUsername = deps.getBotUsername || function () { return ''; };
  const FILE = path.join(ROOT, 'routing.json');
  const state = {
    levels: DEFAULT_LEVELS.map(function (x) { return Object.assign({}, x); }),
    levelAssignees: {}, chatAssignees: {}, defaultUser: '', autoAssign: true,
    purchaseThreshold: 100000, purchaseLevel: 'vip',
    partnerAuto: true, partnerKeywords: DEFAULT_KEYWORDS.slice()
  };
  const failMap = new Map();
  let clientsMigrated = 0;
  let stateDirty = false;

  function levelById(id) { return state.levels.find(function (l) { return l.id === id; }) || null; }
  function levelName(id) { const l = levelById(id); return l ? l.name : (id ? id : ''); }
  function levelColor(id) { const l = levelById(id); return l ? l.color : '#86b06a'; }
  function validLevelId(id) { return !!levelById(String(id || '')); }
  function usersList() {
    return (getUsers() || []).map(function (u) {
      return { key: ownerKey(u), name: u.name || u.email || u.phone || 'Пользователь', role: u.role || 'user', email: u.email || '', phone: u.phone || '' };
    }).filter(function (x) { return !!x.key; });
  }
  function userByKey(key) {
    if (!key) return null;
    return (getUsers() || []).find(function (u) { return ownerKey(u) === key; }) || null;
  }
  function userName(key) { const u = userByKey(key); return u ? (u.name || u.email || u.phone || key) : ''; }

  function load() {
    try {
      const raw = (deps.readJson ? deps.readJson(FILE, {}) : JSON.parse(fs.readFileSync(FILE, 'utf8') || '{}')) || {};
      let levels = cleanLevels(raw.levels && raw.levels.length ? raw.levels : DEFAULT_LEVELS);
      // v67: уровень «Новый» убран; добавлен «Сотрудник»
      const before = JSON.stringify(levels);
      levels = levels.filter(function (l) { return l.id !== 'new'; });
      if (!levels.some(function (l) { return l.id === 'client'; })) levels.unshift({ id: 'client', name: 'Клиент', color: '#86b06a' });
      if (!levels.some(function (l) { return l.id === 'employee'; })) levels.push({ id: 'employee', name: 'Сотрудник', color: '#4dd0e1' });
      if (JSON.stringify(levels) !== before) stateDirty = true;
      state.levels = levels;
      state.levelAssignees = raw.levelAssignees && typeof raw.levelAssignees === 'object' ? raw.levelAssignees : {};
      if (state.levelAssignees.new) { delete state.levelAssignees.new; stateDirty = true; }
      state.chatAssignees = raw.chatAssignees && typeof raw.chatAssignees === 'object' ? raw.chatAssignees : {};
      state.defaultUser = String(raw.defaultUser || '');
      state.autoAssign = raw.autoAssign !== false;
      state.purchaseThreshold = raw.purchaseThreshold !== undefined ? Math.max(0, Math.round(Number(raw.purchaseThreshold) || 0)) : 100000;
      state.purchaseLevel = validLevelId(raw.purchaseLevel) ? raw.purchaseLevel : (levelById('vip') ? 'vip' : state.levels[0].id);
      state.partnerAuto = raw.partnerAuto !== false;
      state.partnerKeywords = Array.isArray(raw.partnerKeywords) && raw.partnerKeywords.length
        ? raw.partnerKeywords.map(function (x) { return String(x || '').toLowerCase().trim(); }).filter(Boolean).slice(0, 50)
        : DEFAULT_KEYWORDS.slice();
    } catch (e) { /* первый запуск */ }
  }
  function save() {
    try { if (deps.writeJson) deps.writeJson(FILE, state); else fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8'); } catch (e) { /* ignore */ }
  }

  function migrateClients() {
    const crm = getCrm();
    (crm.clients || []).forEach(function (c) {
      if (c.level === 'new' || !c.level || !validLevelId(c.level)) {
        let lv = 'client';
        if (/vip/i.test(String(c.tags || ''))) lv = 'vip';
        else if (/партн/i.test(String(c.tags || ''))) lv = 'partner';
        c.level = validLevelId(lv) ? lv : (levelById('client') ? 'client' : state.levels[0].id);
        if (/нов|new|лид|lead/i.test(String(c.tags || ''))) c.level = levelById('client') ? 'client' : state.levels[0].id;
        clientsMigrated += 1;
      }
      if (c.level === 'employee' && !c.employeeCodeHash) { c.level = levelById('client') ? 'client' : state.levels[0].id; clientsMigrated += 1; }
    });
  }

  function clientForMsg(m) {
    if (!m) return null;
    const crm = getCrm();
    if (m.clientId) { const c = (crm.clients || []).find(function (x) { return x.id === m.clientId; }); if (c) return c; }
    const addr = String(m.address || '').trim();
    if (!addr) return null;
    if (m.channel === 'telegram') return (crm.clients || []).find(function (c) { return String(c.telegramId || '') === addr || String(c.telegramUserId || '') === addr; }) || null;
    if (m.channel === 'email' || m.channel === 'portal') return (crm.clients || []).find(function (c) { return String(c.email || '').toLowerCase() === addr.toLowerCase(); }) || null;
    return null;
  }
  function messageLevel(m) {
    const c = clientForMsg(m);
    if (!c) return '';
    if (c.level && levelById(c.level)) return c.level;
    if (/vip/i.test(String(c.tags || ''))) return 'vip';
    return levelById('client') ? 'client' : (state.levels[0] ? state.levels[0].id : '');
  }
  function resolveMessage(m) {
    const key = chatKeyOf(m);
    const level = messageLevel(m);
    let assignee = '', source = '';
    if (state.chatAssignees[key]) { assignee = state.chatAssignees[key]; source = 'chat'; }
    else if (state.autoAssign !== false && level && state.levelAssignees[level]) { assignee = state.levelAssignees[level]; source = 'level'; }
    else if (state.defaultUser) { assignee = state.defaultUser; source = 'default'; }
    return { assignee: assignee, assigneeName: userName(assignee), level: level, levelName: levelName(level), levelColor: levelColor(level), routeSource: source, chatKey: key };
  }
  function enrich(m) { return Object.assign({}, m, resolveMessage(m)); }

  function dealAmount(d) {
    if (Number(d.amount) > 0) return Number(d.amount) || 0;
    return (d.items || []).reduce(function (s, it) { return s + (Number(it.qty) || 0) * (Number(it.price) || 0); }, 0);
  }
  function totalPurchases(clientId) {
    return (getCrm().deals || []).reduce(function (s, d) {
      if (!d || d.clientId !== clientId || d.stage === 'lost') return s;
      return s + dealAmount(d);
    }, 0);
  }
  function purchaseTarget() {
    if (!state.purchaseThreshold || state.purchaseThreshold <= 0) return null;
    const target = state.purchaseLevel;
    if (!validLevelId(target) || target === 'client' || target === 'employee') return null;
    return target;
  }
  function maybeUpgradeByPurchase(c) {
    if (!c) return false;
    if (c.level !== 'client') return false;
    const target = purchaseTarget();
    if (!target) return false;
    const total = totalPurchases(c.id);
    if (total < state.purchaseThreshold) return false;
    c.level = target;
    c.levelSource = 'purchase';
    c.levelReason = 'Сумма покупок ' + total.toLocaleString('ru-RU') + ' ₽ ≥ ' + Number(state.purchaseThreshold).toLocaleString('ru-RU') + ' ₽';
    c.levelUpdatedAt = Date.now();
    c.updatedAt = Date.now();
    return true;
  }
  function recalcPurchases() {
    let n = 0;
    (getCrm().clients || []).forEach(function (c) { if (maybeUpgradeByPurchase(c)) n += 1; });
    return n;
  }
  function applyPurchaseUpgrade(clientId) {
    if (!clientId) return null;
    const c = (getCrm().clients || []).find(function (x) { return x.id === clientId; });
    return maybeUpgradeByPurchase(c) ? c : null;
  }

  // входящее сообщение: разговор о партнёрстве → уровень «Партнёр»
  function autoProcessMessage(m) {
    if (!m || m.direction === 'out') return null;
    const c = clientForMsg(m);
    if (!c) return null;
    if (!m.clientId) m.clientId = c.id;
    if (!state.partnerAuto) return null;
    if (c.level === 'employee') return null;
    const text = String(m.text || '').toLowerCase();
    const kw = state.partnerKeywords.find(function (k) { return k && text.indexOf(k) >= 0; });
    if (!kw) return null;
    if (c.level !== 'partner') {
      c.level = 'partner';
      c.levelSource = 'partner_chat';
      c.levelReason = 'В чате упомянуто партнёрство: «' + kw + '»';
      c.levelUpdatedAt = Date.now();
      c.updatedAt = Date.now();
      saveCrm();
      return { partner: true, client: c, keyword: kw };
    }
    return { partner: true, client: c, keyword: kw };
  }

  /* ---------------- коды сотрудников ---------------- */
  function generateEmployeeCode(clientId, name) {
    const crm = getCrm();
    let c = clientId ? (crm.clients || []).find(function (x) { return x.id === clientId; }) : null;
    if (!c) {
      const nm = String(name || '').trim().slice(0, 160);
      if (!nm) return { ok: false, error: 'Укажите клиента или имя сотрудника' };
      c = { id: 'cl_' + crypto.randomBytes(5).toString('hex'), name: nm, level: 'client', levelSource: 'manual', tags: 'сотрудник', createdAt: Date.now(), updatedAt: Date.now() };
      crm.clients.push(c);
    }
    const code = genEmployeeCode();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(normCode(code), salt, 32).toString('hex');
    c.employeeCodeId = crypto.randomBytes(6).toString('hex');
    c.employeeCodeSalt = salt;
    c.employeeCodeHash = hash;
    c.employeeCodeCreatedAt = Date.now();
    c.employeeCodeUsedAt = 0;
    c.employeeVerified = false;
    c.employeeVerifiedAt = 0;
    c.employeeVerifiedChatId = '';
    c.employeeVerifiedUsername = '';
    c.updatedAt = Date.now();
    saveCrm();
    return { ok: true, code: code, clientId: c.id, clientName: c.name, employeeCodeId: c.employeeCodeId };
  }
  function listEmployees() {
    return (getCrm().clients || []).filter(function (c) { return !!c.employeeCodeHash || c.level === 'employee'; }).map(function (c) {
      return {
        clientId: c.id, name: c.name, level: c.level, levelName: levelName(c.level),
        codePending: !!(c.employeeCodeHash && !c.employeeCodeUsedAt),
        codeUsed: !!c.employeeCodeUsedAt,
        verified: !!c.employeeVerified,
        codeCreatedAt: c.employeeCodeCreatedAt || 0,
        verifiedAt: c.employeeVerifiedAt || 0,
        telegramId: c.telegramId || '',
        telegramUsername: c.telegramUsername || ''
      };
    }).sort(function (a, b) { return (b.verifiedAt || b.codeCreatedAt || 0) - (a.verifiedAt || a.codeCreatedAt || 0); });
  }
  function verifyEmployeeCode(rawCode, chatId, from) {
    const key = String(chatId || '');
    const now = Date.now();
    let f = failMap.get(key);
    if (f && f.until && f.until > now) return { ok: false, error: 'Слишком много неверных попыток. Попробуйте через 10 минут.' };
    if (f && f.until && f.until <= now) { failMap.delete(key); f = null; }
    const norm = normCode(rawCode);
    let matched = null;
    if (/^EMP[A-Z0-9]{12}$/.test(norm)) {
      (getCrm().clients || []).forEach(function (c) {
        if (!c.employeeCodeHash || !c.employeeCodeSalt || c.employeeCodeUsedAt) return;
        try {
          const h = crypto.scryptSync(norm, c.employeeCodeSalt, 32).toString('hex');
          if (safeEqualHex(h, c.employeeCodeHash)) matched = c;
        } catch (e) { /* ignore */ }
      });
    }
    if (!matched) {
      if (!f) f = { count: 0, until: 0 };
      f.count += 1;
      if (f.count >= MAX_CODE_ATTEMPTS) f.until = now + CODE_LOCK_MS;
      failMap.set(key, f);
      return { ok: false, error: f.until ? 'Слишком много неверных попыток. Попробуйте через 10 минут.' : 'Код сотрудника не найден или уже использован' };
    }
    const other = (getCrm().clients || []).find(function (x) { return x.id !== matched.id && String(x.telegramId || '') === String(chatId); });
    if (other) return { ok: false, error: 'Этот Telegram уже привязан к другому клиенту (' + other.name + '). Обратитесь к администратору.' };
    if (matched.telegramId && String(matched.telegramId) !== String(chatId)) return { ok: false, error: 'Клиент уже привязан к другому Telegram. Попросите администратора создать новый код.' };
    matched.telegramId = String(chatId);
    matched.telegramUserId = String((from && from.id) || chatId);
    matched.telegramUsername = String((from && from.username) || matched.telegramUsername || '');
    matched.tgAuthorized = true;
    if (!matched.source) matched.source = 'employee';
    matched.level = 'employee';
    matched.levelSource = 'employee';
    matched.levelReason = 'Подтверждён личный код в Telegram';
    matched.levelUpdatedAt = now;
    matched.employeeVerified = true;
    matched.employeeVerifiedAt = now;
    matched.employeeVerifiedChatId = String(chatId);
    matched.employeeVerifiedUsername = String((from && from.username) || '');
    matched.employeeCodeUsedAt = now;
    matched.updatedAt = now;
    saveCrm();
    let inboxChanged = false;
    (getInbox() || []).forEach(function (m) { if (m.channel === 'telegram' && String(m.address) === String(chatId) && m.clientId !== matched.id) { m.clientId = matched.id; inboxChanged = true; } });
    if (inboxChanged) saveInbox();
    failMap.delete(key);
    return { ok: true, client: matched };
  }

  function buildChats() {
    const map = {};
    const inbox = getInbox() || [];
    inbox.forEach(function (m) {
      const key = chatKeyOf(m);
      if (!key || key === 'email:') return;
      if (!map[key]) map[key] = { key: key, channel: m.channel || 'email', address: String(m.address || ''), title: '', count: 0, lastTs: 0, lastText: '' };
      const row = map[key];
      row.count += 1;
      if ((m.ts || 0) >= row.lastTs) { row.lastTs = m.ts || 0; row.lastText = String(m.text || '').slice(0, 120); }
      const c = clientForMsg(m);
      if (c && c.name) row.title = c.name;
      else if (!row.title) row.title = m.from || m.address || 'Чат';
      if (c) row.clientId = c.id;
      if (m.clientId) row.clientId = m.clientId;
    });
    (getCrm().clients || []).forEach(function (c) {
      if (!c.telegramId) return;
      const key = 'telegram:' + String(c.telegramId).trim().toLowerCase();
      if (!map[key]) map[key] = { key: key, channel: 'telegram', address: String(c.telegramId), title: c.name || 'Клиент', count: 0, lastTs: 0, lastText: '' };
      map[key].title = c.name || map[key].title;
      map[key].clientId = c.id;
    });
    return Object.keys(map).map(function (k) {
      const row = map[k];
      const r = resolveMessage({ channel: row.channel, address: row.address, clientId: row.clientId || '' });
      row.level = r.level; row.levelName = r.levelName; row.levelColor = r.levelColor;
      row.assignee = r.assignee; row.assigneeName = r.assigneeName; row.routeSource = r.routeSource;
      row.explicitAssignee = state.chatAssignees[k] || '';
      return row;
    }).sort(function (a, b) { return (b.lastTs || 0) - (a.lastTs || 0); });
  }

  function publicRouting(me) {
    const staff = isStaff(me);
    return {
      levels: state.levels,
      levelAssignees: staff ? state.levelAssignees : {},
      chatAssignees: staff ? state.chatAssignees : {},
      defaultUser: staff ? state.defaultUser : '',
      autoAssign: state.autoAssign,
      purchaseThreshold: staff ? state.purchaseThreshold : 0,
      purchaseLevel: staff ? state.purchaseLevel : '',
      partnerAuto: state.partnerAuto,
      partnerKeywords: staff ? state.partnerKeywords : [],
      canEdit: staff,
      me: ownerKey(me),
      users: staff ? usersList() : [],
      chats: staff ? buildChats() : []
    };
  }

  async function handleApi(req, res, url, p, me) {
    // ---- коды сотрудников
    if (p === '/api/employees' || p === '/api/employees/code') {
      if (!isStaff(me)) { sendJson(res, 403, { error: 'Доступно только владельцу и администратору' }); return true; }
      if (p === '/api/employees' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, employees: listEmployees(), botUsername: getBotUsername() });
        return true;
      }
      if (p === '/api/employees/code' && req.method === 'POST') {
        let b = {}; try { b = JSON.parse((await readBody(req)) || '{}'); } catch (e) { b = {}; }
        const r = generateEmployeeCode(String(b.clientId || ''), String(b.name || ''));
        if (!r.ok) { sendJson(res, 400, { ok: false, error: r.error }); return true; }
        sendJson(res, 200, { ok: true, code: r.code, clientId: r.clientId, clientName: r.clientName, employeeCodeId: r.employeeCodeId, botUsername: getBotUsername() });
        return true;
      }
      sendJson(res, 405, { error: 'Метод не поддерживается' });
      return true;
    }
    if (p !== '/api/routing') return false;
    if (req.method === 'GET') {
      sendJson(res, 200, Object.assign({ ok: true }, publicRouting(me)));
      return true;
    }
    if (req.method !== 'POST') { sendJson(res, 405, { error: 'Только GET или POST' }); return true; }
    if (!isStaff(me)) { sendJson(res, 403, { error: 'Настраивать распределение могут только владелец и администратор' }); return true; }
    let body = {}; try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) { body = {}; }
    const keys = usersList().map(function (u) { return u.key; });
    const okUser = function (v) { return keys.indexOf(String(v || '')) >= 0 ? String(v) : ''; };
    let levels = cleanLevels(body.levels && body.levels.length ? body.levels : state.levels);
    levels = levels.filter(function (l) { return l.id !== 'new'; });
    if (!levels.some(function (l) { return l.id === 'client'; })) levels.unshift({ id: 'client', name: 'Клиент', color: '#86b06a' });
    if (!levels.some(function (l) { return l.id === 'employee'; })) levels.push({ id: 'employee', name: 'Сотрудник', color: '#4dd0e1' });
    const levelIds = levels.map(function (l) { return l.id; });
    const la = {};
    levelIds.forEach(function (id) {
      const v = okUser(body.levelAssignees && body.levelAssignees[id]);
      if (v) la[id] = v;
    });
    const ca = {};
    if (body.chatAssignees && typeof body.chatAssignees === 'object') {
      Object.keys(body.chatAssignees).slice(0, 500).forEach(function (k) {
        if (!/^[a-z]+:.+/.test(k) || k.length > 220) return;
        const v = okUser(body.chatAssignees[k]);
        if (v) ca[k] = v;
      });
    }
    state.levels = levels;
    state.levelAssignees = la;
    state.chatAssignees = ca;
    state.defaultUser = okUser(body.defaultUser);
    state.autoAssign = body.autoAssign !== false;
    state.purchaseThreshold = body.purchaseThreshold !== undefined ? Math.max(0, Math.round(Number(body.purchaseThreshold) || 0)) : state.purchaseThreshold;
    state.purchaseLevel = (body.purchaseLevel && levelById(body.purchaseLevel) && body.purchaseLevel !== 'client' && body.purchaseLevel !== 'employee') ? body.purchaseLevel : (levelById('vip') ? 'vip' : state.levels[0].id);
    state.partnerAuto = body.partnerAuto !== undefined ? body.partnerAuto !== false : state.partnerAuto;
    if (body.partnerKeywords !== undefined) {
      const arr = Array.isArray(body.partnerKeywords) ? body.partnerKeywords : String(body.partnerKeywords || '').split(/[,;\n]+/);
      const clean = arr.map(function (x) { return String(x || '').toLowerCase().trim().slice(0, 40); }).filter(Boolean).slice(0, 50);
      state.partnerKeywords = clean.length ? clean : DEFAULT_KEYWORDS.slice();
    }
    recalcPurchases();
    save();
    saveCrm();
    sendJson(res, 200, Object.assign({ ok: true }, publicRouting(me)));
    return true;
  }

  load();
  migrateClients();
  const upgraded = recalcPurchases();
  if (stateDirty || clientsMigrated || upgraded) save();

  return {
    state: state,
    migrated: function () { return clientsMigrated + upgraded + (stateDirty ? 1 : 0); },
    save: save,
    resolveMessage: resolveMessage,
    enrich: enrich,
    clientForMsg: clientForMsg,
    messageLevel: messageLevel,
    levelName: levelName,
    validLevelId: validLevelId,
    defaultLevel: function () { return levelById('client') ? 'client' : (state.levels[0] ? state.levels[0].id : 'client'); },
    autoProcessMessage: autoProcessMessage,
    applyPurchaseUpgrade: applyPurchaseUpgrade,
    recalcPurchases: recalcPurchases,
    totalPurchases: totalPurchases,
    generateEmployeeCode: generateEmployeeCode,
    verifyEmployeeCode: verifyEmployeeCode,
    listEmployees: listEmployees,
    handleApi: handleApi,
    publicRouting: publicRouting
  };
};
