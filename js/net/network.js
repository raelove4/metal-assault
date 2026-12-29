import {castCode} from '../shared/gadgetPose.js';
import {PROTOCOL,REJOIN_SECONDS} from '../shared/version.js';
import { GAME_MODES, MATCHMAKING } from '../config/modes.js';
import * as Colyseus from 'https://esm.sh/colyseus.js@0.15';
import { NETWORK_CONFIG, resolveMatchEndpoint } from '../config/networkConfig.js';
import {packAvatar} from '../shared/roomLook.js';
import { equippedLook, ownerKey } from '../core/localLook.js';
import { API_BASE,getUserIdentity } from './authAdapter.js';
import { getCurrentAccount,roomToken,matching } from '../core/authClient.js';
import { getProfile } from '../core/progression.js';


function roomCredentials(user){
  const trusted=resolveMatchEndpoint(window.location)===API_BASE&&!new URLSearchParams(window.location.search).has('server');
  const accountToken=trusted?roomToken():'';
  return accountToken?{provider:'account',uid:user.uid,accountToken}:{provider:'guest'};
}
function getJoinVisuals(user) {
  const acc = getCurrentAccount();
  const prof = getProfile();
  const appearance=equippedLook(ownerKey(user.provider==='account'?user:null),getProfile());
  return {
    protocol:PROTOCOL,appearance,
    ...roomCredentials(user),
    avatarId: packAvatar(acc?.avatarId || prof?.avatarId || 'vanguard',appearance,prof?.equippedVisor),
    avatarUrl: acc ? (acc.avatarUrl || '') : (prof?.avatarUrl || '')
  };
}

export { getSavedNickname, setSavedNickname } from './authAdapter.js';

let client = null;
export let currentRoom = null;
let isConnecting = false;
let pendingLeave = null;

function getClient() {
  if (!client) client = new Colyseus.Client(resolveMatchEndpoint(window.location));
  return client;
}


let recovery=null;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function status(message){
  const el=globalThis.document?.getElementById?.('room-status');
  if(el){el.textContent=message;el.hidden=!message}
}
export function reconnecting(){return !!recovery}
async function restoreRoom(previous,code){
  const attempt=recovery={};
  const deadline=Date.now()+REJOIN_SECONDS*1000;
  status('连接中断，正在返回原对局…');
  window.dispatchEvent(new CustomEvent('clear-game-input'));
  for(const wait of [250,500,900,1400,1700,1800]){
    await delay(wait);
    if(recovery!==attempt)return;
    if(Date.now()>=deadline)break;
    let next;
    try{
      const pending=getClient().reconnect(previous.reconnectionToken);
      next=await Promise.race([pending,delay(deadline-Date.now())]);
      if(!next){pending.then(r=>r.leave()).catch(()=>{});break}
      if(recovery!==attempt){next.leave();return}
      if(next.sessionId!==previous.sessionId||next.roomId!==previous.roomId)throw Error('ROOM_CHANGED');
      const ready=new Promise(resolve=>{
        const check=st=>{if(st?.players?.has(next.sessionId))resolve(true)};
        next.onStateChange(check);check(next.state);
      });
      if(!await Promise.race([ready,delay(2000)])||next.connection?.isOpen===false)throw Error('NO_SNAPSHOT');
      if(recovery!==attempt){next.leave();return}
      if(!previous.resumeMatch(next))throw Error('STALE_ROOM');
      adoptRoom(next);
      recovery=null;status('');
      window.dispatchEvent(new CustomEvent('clear-game-input'));
      return;
    }catch{
      if(next){next.leave();break}
    }
  }
  if(recovery!==attempt)return;
  recovery=null;status('');
  lost(previous,code);
}
function lost(room,code){
  window.dispatchEvent(new CustomEvent('ma:room-disconnected',{detail:{room,code}}));
}
function adoptRoom(room){
  room.accountBound=!!getCurrentAccount()&&resolveMatchEndpoint(window.location)===API_BASE&&!new URLSearchParams(window.location.search).has('server');
  currentRoom=room;
  room.onLeave?.(code=>{
    if(currentRoom!==room)return;
    currentRoom=null;
    if(room.resumeMatch&&room.reconnectionToken&&[1001,1005,1006,1011,1012,1013].includes(code)
      &&room.canResume())return void restoreRoom(room,code);
    lost(room,code);
  });
  return room;
}

async function withConnectLock(task) {
  if (isConnecting) throw new Error('正在连接房间，请稍候...');
  isConnecting = true;
  matching(true);
  try {
    return await task();
  } finally {
    isConnecting = false;
    matching(false);
  }
}

export async function quickMatch(modeId, mapId, fillBots = MATCHMAKING.defaultFillBots, fallbackName = '战术兵') {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const visuals = getJoinVisuals(user);
    return adoptRoom(await getClient().joinOrCreate('match', {
      modeId, mapId, isPrivate: false, fillBots: GAME_MODES[modeId]?.teamSize === 1 ? false : !!fillBots,
      name: user.name,
      ...visuals
    }));
  });
}

export async function createPrivateRoom(modeId, mapId, password = '', fallbackName = '房主') {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const visuals = getJoinVisuals(user);
    return adoptRoom(await getClient().create('match', {
      modeId, mapId, isPrivate: true, password: password.trim(),
      name: user.name,
      ...visuals
    }));
  });
}

export async function joinRoomById(roomId, fallbackName = '挑战者', password = '') {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const visuals = getJoinVisuals(user);
    try {
      return adoptRoom(await getClient().joinById(roomId.trim(), {
        name: user.name, password,
        ...visuals
      }));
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

export async function leaveRoom() {
  recovery=null;status('');
  // 返回大厅后立即匹配时，等待上次关闭完成，且不会对旧房间重复调用 leave。
  if (pendingLeave) await pendingLeave;
  const leavingRoom = currentRoom;
  currentRoom = null; // 在等待关闭前解除绑定，防止旧 onLeave 清空后续房间
  if (leavingRoom && leavingRoom.connection?.isOpen !== false) {
    const closing = Promise.resolve().then(() => leavingRoom.leave());
    pendingLeave = closing;
    try { await closing; }
    finally { if (pendingLeave === closing) pendingLeave = null; }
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
export function sendPlayerSync(p) {
  if (!currentRoom || !p) return;
  currentRoom.send('sync', {
    x: Math.round(p.x),
    y: Math.round(p.y),
    vx: Math.round(p.vx),
    vy: Math.round(p.vy),
    aimAngle: Number(p.aimAngle.toFixed(NETWORK_CONFIG.sync.anglePrecision)),
    stance: p.stance,
    // 仅供远端动画。最低位用于区分旧协议，不参与实际无敌和射击判断。
    castPose:castCode(p),
    motionFlags: 1 | (p.onLadder?2:0) | (p.onGround===false?4:0) |
      (p.rollTimer>0?(p.rollDir<0?24:8):0) | (p.reloadTimer>0?32:0) |
      (p.weapon?.silentRadar?64:0) | (p.meleeSlashTimer>0?128:0),
    weaponIdx: p.weaponIdx,
    primaryId: p.weapons[0]?.id || 'm4a1',
    activeWeaponId: p.weapon?.id || p.weapons[0]?.id || 'm4a1',
    visualParts: p.weapon?.visualParts || 0,
    hasLaser: !!(p.weapon && !p.weapon.isMelee && p.weapon.hasLaser)
  });
}

export function sendPing(t, lastPing = 0) {
  if (currentRoom) currentRoom.send('ping', { t, lastPing });
}

export function sendHealEvent(hpAdd = 0, apAdd = 0, maxHp = 100, maxAp = 50) {
  if (currentRoom) {
    currentRoom.send('heal', { hpAdd, apAdd, maxHp, maxAp });
  }
}

export function sendHitEvent(
  targetId,
  dmg,
  weaponName,
  isHeadshot = false,
  botId = null,
  apDmgMult = 1.0,
  isBlast = false,
  headshotMult = null,
  weaponId = null
) {
  if (!currentRoom) return;
  currentRoom.send('hit', {
    targetId,
    dmg,
    weapon: weaponName,
    weaponId,
    isHeadshot,
    botId,
    apDmgMult,
    isBlast,
    headshotMult 
  });
}

export function sendShootEvent(payload) { if (currentRoom) currentRoom.send('shoot', payload); }
export function sendGrenadeEvent(payload) { if (currentRoom) currentRoom.send('grenade', payload); }
export function sendDoorToggle(doorIdx, isOpen) { if (currentRoom) currentRoom.send('door_toggle', { doorIdx, isOpen }); }
export function sendRollEvent() {
  if (currentRoom) currentRoom.send('roll');
}
export function sendBarrelBoomEvent(idx, x, y) {
  if (currentRoom) currentRoom.send('barrel_boom', { idx, x: Math.round(x), y: Math.round(y) });
}
export function sendSupplyTakenEvent() {
  if (currentRoom) currentRoom.send('supply_taken');
}

export function sendBlastEvent(launchId, x, y) {
  if (currentRoom) currentRoom.send('blast', { launchId, x, y });
}
