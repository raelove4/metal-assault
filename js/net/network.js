import * as Colyseus from 'https://esm.sh/colyseus.js@0.15';
import { getSavedNickname, setSavedNickname, getUserIdentity } from './authAdapter.js';
import { getCurrentAccount } from '../core/authClient.js';
import { getProfile } from '../core/progression.js';

const PROD_SERVER_URL = 'https://api.metalassault.online';

function resolveServerUrl() {
  const paramUrl = new URLSearchParams(window.location.search).get('server');
  if (paramUrl) return paramUrl;

  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return 'ws://localhost:2567';
  }
  return PROD_SERVER_URL;
}

function getActiveAvatarPayload() {
  const acc = getCurrentAccount();
  const prof = getProfile();
  return {
    avatarId: acc?.avatarId || prof?.avatarId || 'vanguard',
    avatarUrl: acc ? (acc.avatarUrl || '') : (prof?.avatarUrl || '')
  };
}

export { getSavedNickname, setSavedNickname };

let client = null;
export let currentRoom = null;
let isConnecting = false;

function getClient() {
  if (!client) client = new Colyseus.Client(resolveServerUrl());
  return client;
}


async function withConnectLock(task) {
  if (isConnecting) throw new Error('正在连接房间，请稍候...');
  isConnecting = true;
  try {
    return await task();
  } finally {
    isConnecting = false;
  }
}

export async function quickMatch(modeId, mapId, fillBots = true, fallbackName = '战术兵') {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const avatar = getActiveAvatarPayload();
    currentRoom = await getClient().joinOrCreate('match', {
      modeId, mapId, isPrivate: false, fillBots: !!fillBots,
      uid: user.uid, provider: user.provider, name: user.name,
      ...avatar
    });
    return currentRoom;
  });
}

export async function createPrivateRoom(modeId, mapId, password = '', fallbackName = '房主') {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const avatar = getActiveAvatarPayload();
    currentRoom = await getClient().create('match', {
      modeId, mapId, isPrivate: true, password: password.trim(),
      uid: user.uid, provider: user.provider, name: user.name,
      ...avatar
    });
    return currentRoom;
  });
}

export async function joinRoomById(roomId, fallbackName = '挑战者', password = '') {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const avatar = getActiveAvatarPayload();
    try {
      currentRoom = await getClient().joinById(roomId.trim(), {
        uid: user.uid, provider: user.provider, name: user.name, password,
        ...avatar
      });
      return currentRoom;
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes('PASSWORD_REQUIRED') || msg.includes('WRONG_PASSWORD')) {
        const tip = msg.includes('WRONG_PASSWORD') ? '密码错误，请重新输入房间密码：' : '该房间已设密码，请输入密码：';
        const inputPwd = window.prompt(tip);
        if (inputPwd === null) throw new Error('已取消加入');
        isConnecting = false;
        return joinRoomById(roomId, fallbackName, inputPwd);
      }
      throw err;
    }
  });
}

export async function quickMatch(modeId, mapId, fillBots = true, fallbackName = '战术兵') {
  await leaveRoom();
  const user = await getUserIdentity(fallbackName);
  const avatar = getActiveAvatarPayload();
  currentRoom = await getClient().joinOrCreate('match', {
    modeId, mapId, isPrivate: false, fillBots: !!fillBots,
    uid: user.uid, provider: user.provider, name: user.name,
    ...avatar
  });
  return currentRoom;
}

export async function createPrivateRoom(modeId, mapId, password = '', fallbackName = '房主') {
  await leaveRoom();
  const user = await getUserIdentity(fallbackName);
  const avatar = getActiveAvatarPayload();
  currentRoom = await getClient().create('match', {
    modeId, mapId, isPrivate: true, password: password.trim(),
    uid: user.uid, provider: user.provider, name: user.name,
    ...avatar
  });
  return currentRoom;
}

export async function joinRoomById(roomId, fallbackName = '挑战者', password = '') {
  await leaveRoom();
  const user = await getUserIdentity(fallbackName);
  const avatar = getActiveAvatarPayload();
  try {
    currentRoom = await getClient().joinById(roomId.trim(), {
      uid: user.uid, provider: user.provider, name: user.name, password,
      ...avatar
    });
    return currentRoom;
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes('PASSWORD_REQUIRED') || msg.includes('WRONG_PASSWORD')) {
      const tip = msg.includes('WRONG_PASSWORD') ? '密码错误，请重新输入房间密码：' : '该房间已设密码，请输入密码：';
      const inputPwd = window.prompt(tip);
      if (inputPwd === null) throw new Error('已取消加入');
      return joinRoomById(roomId, fallbackName, inputPwd);
    }
    throw err;
  }
}

export async function leaveRoom() {
  if (currentRoom) {
    await currentRoom.leave();
    currentRoom = null;
  }
}

export function getRoomInviteLink(roomId) {
  return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
}

export function inviteFriendStub(roomId) {
  alert(`好友系统接口已预留。\n当前房号：${roomId}\n请先使用「复制房间链接」发送给好友加入。`);
}

// 房间管理指令
export function sendUpdatePassword(password) { if (currentRoom) currentRoom.send('update_password', { password }); }
export function sendAddBot(team, difficulty = 'normal') { if (currentRoom) currentRoom.send('add_bot', { team, difficulty }); }
export function sendRemoveBot(botId) { if (currentRoom) currentRoom.send('remove_bot', { botId }); }
export function sendSetBotDiff(botId, difficulty) { if (currentRoom) currentRoom.send('set_bot_diff', { botId, difficulty }); }
export function sendSwitchTeam() { if (currentRoom) currentRoom.send('switch_team'); }
export function sendStartPrivate() { if (currentRoom) currentRoom.send('start_private'); }

// 战斗与高频互动同步指令
export function sendPlayerSync(player) {
  if (!currentRoom || !player) return;
  currentRoom.send('sync', {
    x: Math.round(player.x), y: Math.round(player.y),
    vx: Math.round(player.vx), vy: Math.round(player.vy),
    aimAngle: Number(player.aimAngle.toFixed(3)),
    stance: player.stance, weaponIdx: player.weaponIdx,
    primaryId: player.weapons[0]?.id || 'm4a1'
  });
}

export function sendBotSync(bot) {
  if (!currentRoom || !bot) return;
  currentRoom.send('bot_sync', {
    id: bot.id,
    x: Math.round(bot.x), y: Math.round(bot.y),
    vx: Math.round(bot.vx), vy: Math.round(bot.vy),
    aimAngle: Number(bot.aimAngle.toFixed(3)),
    stance: bot.stance, weaponIdx: bot.weaponIdx,
    primaryId: bot.weapons[0]?.id || 'm4a1'
  });
}

export function sendPing(t, lastPing = 0) {
  if (currentRoom) currentRoom.send('ping', { t, lastPing });
}

export function sendShootEvent(payload) { if (currentRoom) currentRoom.send('shoot', payload); }
export function sendGrenadeEvent(payload) { if (currentRoom) currentRoom.send('grenade', payload); }
export function sendDoorToggle(doorIdx, isOpen) { if (currentRoom) currentRoom.send('door_toggle', { doorIdx, isOpen }); }
export function sendHitEvent(targetId, dmg, weapon, isHeadshot, attackerId = null) {
  if (currentRoom) currentRoom.send('hit', { targetId, dmg, weapon, isHeadshot, attackerId });
}