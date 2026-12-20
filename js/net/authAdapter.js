const UID_KEY = 'ma_player_uid';
const NICKNAME_KEY = 'ma_player_nickname';

function getOrCreateGuestUid() {
  let uid = localStorage.getItem(UID_KEY);
  if (!uid) {
    uid = 'guest_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(UID_KEY, uid);
  }
  return uid;
}

export function getSavedNickname() {
  return localStorage.getItem(NICKNAME_KEY) || '';
}

export function setSavedNickname(name) {
  localStorage.setItem(NICKNAME_KEY, (name || '').trim().slice(0, 12));
}

// 统一获取当前玩家身份（未来接入 B站 Toy / Supabase 只需改这里）
export async function getUserIdentity(fallbackName = '战术兵') {
  // [预留接口] Bilibili Toy 账号接入示例：
  // if (window.BiliToySDK?.getUserInfo) {
  //   const u = await window.BiliToySDK.getUserInfo();
  //   return { uid: `bili_${u.openId}`, provider: 'bilibili', name: u.nickname, token: u.token };
  // }

  return {
    uid: getOrCreateGuestUid(),
    provider: 'guest',
    name: getSavedNickname() || fallbackName,
    token: ''
  };
}