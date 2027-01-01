import { NETWORK_CONFIG } from '../config/networkConfig.js';

const UID_KEY = 'ma_player_uid';
const NICKNAME_KEY = 'ma_player_nickname';
const TOKEN_KEY = 'ma_auth_token_v1';
const ACCOUNT_KEY = 'ma_auth_account_v1';
export const API_BASE = NETWORK_CONFIG.endpoints.apiBase;

function getOrCreateGuestUid() {
  let uid = localStorage.getItem(UID_KEY);
  if (!uid || uid.startsWith('acc_')) {
    uid = 'guest_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(UID_KEY, uid);
  }
  return uid;
}

export function getSavedNickname() {
  const acc = getSavedAccount();
  return acc?.nickname || localStorage.getItem(NICKNAME_KEY) || '';
}

export function setSavedNickname(name) {
  const clean = (name || '').trim().slice(0, 12);
  localStorage.setItem(NICKNAME_KEY, clean);
  const acc = getSavedAccount();
  if (acc) {
    acc.nickname = clean;
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc));
  }
}

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function getSavedAccount() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
  } catch {
    return null;
  }
}

export function getAuthHeaders() {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function registerAccount(username, password, nickname) {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, nickname })
  });
  const data = await res.json();
  if (data?.ok && data.token) {
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(data.account));
    localStorage.setItem(UID_KEY, data.account.uid);
    setSavedNickname(data.account.nickname);
  }
  return data;
}

export async function loginWithAccount(username, password) {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await res.json();
  if (data?.ok && data.token) {
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(data.account));
    localStorage.setItem(UID_KEY, data.account.uid);
    setSavedNickname(data.account.nickname);
  }
  return data;
}

export function logoutAccount() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
}

// 统一获取当前玩家身份：优先正式账号 -> 外部平台（预留） -> 游客
export async function getUserIdentity(fallbackName = '战术兵') {
  const token = getAuthToken();
  const acc = getSavedAccount();
  if (token && acc?.uid) {
    return {
      uid: acc.uid,
      username: acc.username || '',
      provider: 'account',
      name: acc.nickname || getSavedNickname() || fallbackName,
      token
    };
  }

  // [预留接口] 未来接入 Bilibili Toy / 外部平台登录时放这里
  return {
    uid: getOrCreateGuestUid(),
    provider: 'guest',
    name: getSavedNickname() || fallbackName,
    token: ''
  };
}
// Replaced by the Toy adapter only in the Toy build.
export function chooseToyIdentity(){}
