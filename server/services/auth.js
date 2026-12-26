import { normalizeLook, presets, options } from '../../js/render/assets/wardrobe.js';
import crypto from 'crypto';
import { MongoClient } from 'mongodb';
import { loadProfile, saveProfile } from './db.js';
import { PROGRESSION_CONFIG as RULES, DEFAULT_UNLOCKED_WEAPONS } from '../../js/config/progressionConfig.js';

const DB_PROVIDER = process.env.DB_PROVIDER || 'memory';
const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB = process.env.MONGODB_DB || 'metal_assault';

const memoryAccounts = new Map();
const memoryTokens = new Map();

let clientPromise = null;
let accountsCol = null;

async function getAccountsCollection() {
  if (accountsCol) return accountsCol;
  if (!MONGODB_URI) throw new Error('未配置环境变量 MONGODB_URI');
  if (!clientPromise) {
    clientPromise = new MongoClient(MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000
    }).connect();
  }
  const client = await clientPromise;
  const db = client.db(MONGODB_DB);
  accountsCol = db.collection('accounts');
  await accountsCol.createIndex({ username: 1 }, { unique: true });
  await accountsCol.createIndex({ uid: 1 }, { unique: true });
  await accountsCol.createIndex({ token: 1 }, { sparse: true });
  return accountsCol;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createToken() {
  return crypto.randomBytes(32).toString('hex');
}

export async function ensureAuthIndexes() {
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    await getAccountsCollection();
  }
}

function sanitizeAvatarUrl(rawUrl, fallback = '') {
  if (typeof rawUrl !== 'string') return fallback;
  const v = rawUrl.trim();
  if (!v) return '';
  if (/^https:\/\//i.test(v) && v.length <= 2048) return v;
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(v) && v.length <= 350000) return v;
  return fallback;
}

function sanitizeAccount(acc) {
  return {
    uid: acc.uid,
    username: acc.username,
    appearance: acc.appearance ? normalizeLook(acc.appearance) : null,
    nickname: acc.nickname,
    avatarId: acc.avatarId || 'vanguard',
    avatarUrl: acc.avatarUrl || '',
    externalProviders: acc.externalProviders || { bilibili: { openId: null, boundAt: null } }
  };
}

export async function registerAccount({ username, password, nickname }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanNick = String(nickname || '').trim().slice(0, 12) || cleanUser;
  if (cleanUser.length < 3 || String(password || '').length < 6) {
    return { ok: false, error: '账号至少 3 位，密码至少 6 位' };
  }

  const uid = `acc_${crypto.randomBytes(8).toString('hex')}`;
  const token = createToken();
  const now = Date.now();

  const defaultProfile = {
    uid,
    ...RULES.starting,
    totalKills: 0,
    totalDeaths: 0,
    totalAssists: 0,
    totalWins: 0,
    totalMatches: 0,
    unlockedWeapons: [...DEFAULT_UNLOCKED_WEAPONS],
    weaponKills: {},
    weaponStats: {},
    unlockedTracers: ['default'],
    unlockedVisors: ['default'],
    equippedTracer: 'default',
    equippedVisor: 'default',
    missions: [],
    presets: null,
    matchHistory: []
  };

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    const exists = await col.findOne({ username: cleanUser });
    if (exists) return { ok: false, error: '该账号已被注册' };

    const accountDoc = {
      uid,
      username: cleanUser,
      passwordHash: hashPassword(password),
      nickname: cleanNick,
      avatarId: 'vanguard',
      avatarUrl: '',
      token,
      externalProviders: { bilibili: { openId: null, boundAt: null } },
      createdAt: now,
      lastLoginAt: now
    };
    await col.insertOne(accountDoc);
    await saveProfile(uid, defaultProfile);
    return { ok: true, token, account: sanitizeAccount(accountDoc), profile: defaultProfile };
  }

  if (memoryAccounts.has(cleanUser)) return { ok: false, error: '该账号已被注册' };
  const accountDoc = {
    uid,
    username: cleanUser,
    passwordHash: hashPassword(password),
    nickname: cleanNick,
    avatarId: 'vanguard',
    avatarUrl: '',
    token,
    externalProviders: { bilibili: { openId: null, boundAt: null } },
    createdAt: now,
    lastLoginAt: now
  };
  memoryAccounts.set(cleanUser, accountDoc);
  memoryTokens.set(token, uid);
  await saveProfile(uid, defaultProfile);
  return { ok: true, token, account: sanitizeAccount(accountDoc), profile: defaultProfile };
}

export async function loginAccount({ username, password }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const token = createToken();

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    const acc = await col.findOne({ username: cleanUser });
    if (!acc || !verifyPassword(password, acc.passwordHash)) {
      return { ok: false, error: '账号或密码错误' };
    }
    await col.updateOne({ uid: acc.uid }, { $set: { token, lastLoginAt: Date.now() } });
    acc.token = token;
    const profile = await loadProfile(acc.uid);
    return { ok: true, token, account: sanitizeAccount(acc), profile };
  }

  const acc = memoryAccounts.get(cleanUser);
  if (!acc || !verifyPassword(password, acc.passwordHash)) {
    return { ok: false, error: '账号或密码错误' };
  }
  if (acc.token) memoryTokens.delete(acc.token);
  acc.token = token;
  memoryTokens.set(token, acc.uid);
  const profile = await loadProfile(acc.uid);
  return { ok: true, token, account: sanitizeAccount(acc), profile };
}

export async function getSessionByToken(token) {
  if (!token) return null;
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    const acc = await col.findOne({ token }, { projection: { passwordHash: 0 } });
    if (!acc) return null;
    const profile = await loadProfile(acc.uid);
    return { account: sanitizeAccount(acc), profile };
  }
  const uid = memoryTokens.get(token);
  if (!uid) return null;
  const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
  if (!acc) return null;
  const profile = await loadProfile(uid);
  return { account: sanitizeAccount(acc), profile };
}

// 独立于战绩同步，避免旧客户端及结算请求覆盖衣柜。
export async function updateAccountAppearance(uid, input) {
  if (!input || typeof input.preset !== 'string' || !Object.hasOwn(presets, input.preset) ||
      Object.entries(options).some(([slot, [, ...ids]]) => !ids.includes(input[slot]))) {
    return { ok: false, error: '外观数据不完整或部件无效' };
  }
  const appearance = normalizeLook(input);
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    const result = await col.updateOne({ uid }, { $set: { appearance } });
    if (!result.matchedCount) return { ok: false, error: '账号不存在' };
  } else {
    const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
    if (!acc) return { ok: false, error: '账号不存在' };
    acc.appearance = appearance;
  }
  return { ok: true, appearance };
}

export async function updateAccountNickname(uid, nickname) {
  const cleanNick = String(nickname || '').trim().slice(0, 12);
  if (!cleanNick) return null;
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    await col.updateOne({ uid }, { $set: { nickname: cleanNick } });
  } else {
    const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
    if (acc) acc.nickname = cleanNick;
  }
  return cleanNick;
}

export async function updateAccountAvatar(uid, { avatarId, avatarUrl } = {}) {
  const update = {};
  if (typeof avatarId === 'string' && avatarId.trim()) {
    update.avatarId = avatarId.trim().slice(0, 32);
  }
  if (typeof avatarUrl === 'string') {
    const cleaned = sanitizeAvatarUrl(avatarUrl, null);
    if (cleaned === null) return { ok: false, error: '头像格式或大小不符合要求' };
    update.avatarUrl = cleaned;
  }

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    await col.updateOne({ uid }, { $set: update });
    const acc = await col.findOne({ uid }, { projection: { passwordHash: 0 } });
    return acc ? { ok: true, account: sanitizeAccount(acc) } : { ok: false, error: '账号不存在' };
  }

  const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
  if (!acc) return { ok: false, error: '账号不存在' };
  Object.assign(acc, update);
  return { ok: true, account: sanitizeAccount(acc) };
}

// 分模式计数原本只留在浏览器。合并已知桶/字段，旧客户端未提交时不覆盖云端。
function mergeModeStats(previous, incoming) {
  const result = {};
  for (const mode of ['match', 'bot', 'pve']) {
    const bucket = { ...(previous?.[mode] || {}) };
    for (const key of ['matches', 'wins', 'losses', 'draws', 'kills', 'deaths', 'assists', 'headshots']) {
      const n = incoming?.[mode]?.[key];
      if (Number.isSafeInteger(n) && n >= 0) bucket[key] = n;
    }
    result[mode] = bucket;
  }
  return result;
}

export async function syncAccountProfile(uid, payload = {}) {
  const existing = (await loadProfile(uid)) || {};
  const merged = {
    ...existing,
    level: payload.level ?? existing.level ?? RULES.starting.level,
    xp: payload.xp ?? existing.xp ?? RULES.starting.xp,
    credits: payload.credits ?? existing.credits ?? RULES.starting.credits,
    totalKills: payload.totalKills ?? existing.totalKills ?? 0,
    totalDeaths: payload.totalDeaths ?? existing.totalDeaths ?? 0,
    totalAssists: payload.totalAssists ?? existing.totalAssists ?? 0,
    totalWins: payload.totalWins ?? existing.totalWins ?? 0,
    totalMatches: payload.totalMatches ?? existing.totalMatches ?? 0,
    unlockedWeapons: Array.isArray(payload.unlockedWeapons)
      ? payload.unlockedWeapons
      : (existing.unlockedWeapons || [...DEFAULT_UNLOCKED_WEAPONS]),
    ...(payload.statsByMode && typeof payload.statsByMode === 'object' && !Array.isArray(payload.statsByMode)
      ? { statsByMode: mergeModeStats(existing.statsByMode, payload.statsByMode) } : {}),
    weaponStats: payload.weaponStats && typeof payload.weaponStats === 'object' && !Array.isArray(payload.weaponStats)
      ? payload.weaponStats
      : (existing.weaponStats || {}),
    weaponKills: payload.weaponKills && typeof payload.weaponKills === 'object'
      ? payload.weaponKills
      : (existing.weaponKills || {}),
    unlockedTracers: Array.isArray(payload.unlockedTracers)
      ? payload.unlockedTracers
      : (existing.unlockedTracers || ['default']),
    unlockedVisors: Array.isArray(payload.unlockedVisors)
      ? payload.unlockedVisors
      : (existing.unlockedVisors || ['default']),
    equippedTracer: payload.equippedTracer ?? existing.equippedTracer ?? 'default',
    equippedVisor: payload.equippedVisor ?? existing.equippedVisor ?? 'default',
    missions: Array.isArray(payload.missions) ? payload.missions : (existing.missions || []),
    presets: Array.isArray(payload.presets) ? payload.presets : (existing.presets || null),
    matchHistory: Array.isArray(existing.matchHistory) ? existing.matchHistory : []
  };
  await saveProfile(uid, merged);
  return merged;
}

export async function appendMatchRecord(uid, record = {}) {
  const existing = (await loadProfile(uid)) || {};
  const entry = {
    id: `m_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    mode: String(record.mode || 'tdm'),
    mapId: String(record.mapId || 'unknown'),
    result: ['win', 'loss', 'draw'].includes(record.result) ? record.result : 'draw',
    kills: Math.max(0, Number(record.kills || 0)),
    deaths: Math.max(0, Number(record.deaths || 0)),
    assists: Math.max(0, Number(record.assists || 0)),
    scoreBlue: Math.max(0, Number(record.scoreBlue || 0)),
    scoreRed: Math.max(0, Number(record.scoreRed || 0)),
    xpGained: Number(record.xpGained || 0),
    creditsGained: Number(record.creditsGained || 0),
    playedAt: Date.now()
  };

  const history = [entry, ...(Array.isArray(existing.matchHistory) ? existing.matchHistory : [])].slice(0, RULES.matchHistoryLimit);
  const updated = {
    ...existing,
    matchHistory: history
  };
  await saveProfile(uid, updated);
  return { entry, profile: updated };
}