import {reclaim,wireExit} from '../shared/recovery.js';
import {state} from '../state.js';
import {PROTOCOL,REJOIN_SECONDS} from '../shared/version.js';
import { GAME_MODES, MATCHMAKING } from '../config/modes.js';
import * as Colyseus from 'https://esm.sh/colyseus.js@0.15';
import { NETWORK_CONFIG, resolveMatchEndpoint } from '../config/networkConfig.js';
import {packAvatar} from '../shared/roomLook.js';
import { equippedLook, ownerKey } from '../core/localLook.js';
import { API_BASE,getUserIdentity } from './authAdapter.js';
import { getCurrentAccount,roomToken,matching,readSettlement,isGuestSession } from '../core/authClient.js';
import { getProfile,settleMatch } from '../core/progression.js';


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
    protocol:PROTOCOL,appearance,meleeId:state.presets?.[state.activePresetIdx]?.meleeId,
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
  for(const wait of [250,500,900,1400,1700,1800,1600,1400,450]){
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
      if(next.state.protocol!==PROTOCOL||next.state.modeId!==previous.state.modeId||!previous.resumeMatch(next))throw Error('STALE_ROOM');
      next.receiptId=previous.receiptId;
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
  if(!previous.accountBound)leaveReceipt(previous,'disconnect');
  lost(previous,code);
}
function leaveReceipt(room,exit){
  const id=room.receiptId;
  if(!id||room.state?.matchState==='ended'||room.receivedResult)return;
  if(room.accountBound)readSettlement(id,()=>{},false);
  else if(state.isOnline&&state.player&&isGuestSession())settleMatch({matchId:id,exit},state.player);
}
function lost(room,code){
  window.dispatchEvent(new CustomEvent('ma:room-disconnected',{detail:{room,code}}));
}
function adoptRoom(room){
  wireExit(room);
  room.accountBound=!!getCurrentAccount()&&resolveMatchEndpoint(window.location)===API_BASE&&!new URLSearchParams(window.location.search).has('server');
  currentRoom=room;
  window.dispatchEvent(new CustomEvent('ma:radio',{detail:{room,phase:()=>{
    if(currentRoom!==room||room.state?.matchState==='ended')return '';
    return room.state?.matchState==='waiting'?'room':'team';
  }}}));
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

export async function botMatch(modeId,mapId,difficulty){
  return withConnectLock(async()=>{
    await leaveRoom();
    const user=await getUserIdentity('战士');
    const visuals=getJoinVisuals(user);
    if(!visuals.accountToken)throw Error('正式人机需要登录并连接账号服务器');
    return adoptRoom(await getClient().create('match_bot',{modeId,mapId,difficulty,name:user.name,...visuals}));
  });
}

export function connectDispatch(token){
  const trusted=resolveMatchEndpoint(window.location)===API_BASE&&!new URLSearchParams(window.location.search).has('server');
  return getClient().create('dispatch',{protocol:PROTOCOL,accountToken:trusted?token:''});
}
export async function joinLocked(plan){
 return withConnectLock(async()=>{
  await leaveRoom();
  const user=await getUserIdentity('战士');
  const room=plan.rejoin?await reclaim(getClient(),plan):await getClient().joinById(plan.room,{...getJoinVisuals(user),name:user.name,seatKey:plan.key});
  room.sessionId=plan.sid;room.plan=plan;
  return adoptRoom(room);
 });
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

export async function createPrivateRoom(modeId, mapId, password = '', fallbackName = '房主', teamSize) {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const visuals = getJoinVisuals(user);
    return adoptRoom(await getClient().create('match', {
      modeId, mapId, isPrivate: true, ...(modeId==='hardpoint'?{teamSize}:{}), password: password.trim(),
      name: user.name,
      ...visuals
    }));
  });
}

export async function joinRoomById(roomId, fallbackName = '挑战者', password = '',visit) {
  return withConnectLock(async () => {
    await leaveRoom();
    const user = await getUserIdentity(fallbackName);
    const visuals = getJoinVisuals(user);
    try {
      return adoptRoom(await getClient().joinById(roomId.trim(), {
        name: user.name, password,visit,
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
    if(leavingRoom.abandoned)leaveReceipt(leavingRoom,'quit');
    pendingLeave = closing;
    try { await closing; }
    finally { if (pendingLeave === closing) pendingLeave = null; }
  }
}

export function getRoomInviteLink(roomId) {
  return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
}

// 房间管理指令
export function sendUpdatePassword(password) { if (currentRoom) currentRoom.send('update_password', { password }); }
export function sendAddBot(team, difficulty = 'normal') { if (currentRoom) currentRoom.send('add_bot', { team, difficulty }); }
export function sendRemoveBot(botId) { if (currentRoom) currentRoom.send('remove_bot', { botId }); }
export function sendSetBotDiff(botId, difficulty) { if (currentRoom) currentRoom.send('set_bot_diff', { botId, difficulty }); }
export function sendSwitchTeam() { if (currentRoom) currentRoom.send('switch_team'); }
export function sendStartPrivate() { if (currentRoom) currentRoom.send('start_private'); }

// 战斗与高频互动同步指令
export function sendPlayerSync(p,input={}){
  if(!currentRoom||!p)return;
  p.inputSeq=(p.inputSeq||0)+1;
  currentRoom.send('sync',{epoch:currentRoom.armsEpoch,seq:p.inputSeq,moveX:input.moveX||0,up:!!input.up,down:!!input.down,
    jump:!!input.jump,scope:!!input.scope,prone:p.stance==='prone',
    angle:Number((input.aimAngle??p.aimAngle).toFixed(NETWORK_CONFIG.sync.anglePrecision))});
}

export function sendPing(t, lastPing = 0) {
  if (currentRoom) currentRoom.send('ping', { t, lastPing });
}

// 只接受覆盖了最近一次本地预测操作的状态，避免较早的回包覆盖后续扣弹。
export function combatAction(type,data={}){
  if(!currentRoom||currentRoom.state?.modeId==='arms_race'&&!currentRoom.armsEpoch)return;
  currentRoom.combatSeq=(currentRoom.combatSeq||0)+1;
  currentRoom.send(type,{...data,epoch:currentRoom.armsEpoch,seq:currentRoom.combatSeq});
}

export function sendShootEvent({launchId,weaponId,angle}){combatAction('shoot',{launchId,weaponId,angle})}
export function sendGrenadeEvent(payload){combatAction('grenade',payload)}
export function sendRollEvent(dir){combatAction('roll',{dir})}
export function sendSupplyTakenEvent(idx){combatAction('supply_taken',{idx})}
