import {recoveryPolicy as timing} from '../../js/shared/recovery.js';
import {publicRanks} from "./db.js";
import {randomUUID} from 'node:crypto';
import {legacyRooms} from './legacy.js';
import colyseus from 'colyseus';
import {presence,current,connected,updateWaiting} from './sessions.js';
import {listFriends} from './friends.js';

const groups=new Map(), invitations=new Map(), launches=new Map(), limits=new Map();
import {GAME_MODES,isMatchMode} from '../../js/config/modes.js';
const modes=[...(isMatchMode(GAME_MODES.hardpoint)?['hardpoint']:[]),'tdm','elimination','arms_race','bridge','runway','armor'];
function check(ok,message='队伍已变化，请刷新'){
 if(!ok)throw Object.assign(Error(message),{friendError:true,status:409});
}
// 成员变动切换记录范围，队长或地图变动不清空小队记录。
export function chatParty(uid){
 const g=groups.get(uid);
 return g&&(g.chat??=randomUUID());
}
export const groupFor=uid=>groups.get(uid);
export const queueEvents={};
function reset(g){
 g.version=randomUUID();
 for(const m of g.members)m.ready=false;
 queueEvents.changed?.(g);
}
function disband(g){
 const former=g.members;
 for(const m of former)groups.delete(m.uid);
 g.members=[];delete g.chat;
 queueEvents.disband?.(former);
}
// 仅结算本场绑定的小队。断线预留席位、仅有大厅心跳均不算重连成功。
export function settleSquads(room){
 const parties=room.battleParties;
 if(!parties)return;
 room.battleParties=null;
 const online=new Set(room.clients.filter(c=>connected(room,c)).map(c=>c.auth.identity.uid));
 for(const g of parties){
  if(g.battle!==room)continue;
  delete g.battle;
  const dissolve=g.disbandAfter===room||!online.has(g.members[0]?.uid);
  delete g.disbandAfter;
  if(dissolve)disband(g);
  else for(const m of g.members.slice(1))if(!online.has(m.uid))drop(g,m.uid);
 }
}
export function leaveBattleSquad(room,client,abandoned){
 const uid=client.auth?.identity?.uid,g=groups.get(uid);
 if(!g||g.battle!==room||!abandoned)return;
 if(g.members[0]?.uid!==uid)drop(g,uid);
 else g.disbandAfter=room;
}
export function expireFollowers(room){
 const g=room.waitingParty;
 if(!g||room.matchId)return;
 for(const uid of room.followers){
  if(groups.get(uid)===g)drop(g,uid);
  queueEvents.notify?.(uid,'等待房间集合超时，已离队');
 }
 room.followers.clear();updateWaiting(room);
}
export function leaveWaitingSquad(room,client,consented){
 const g=room.waitingParty,uid=client.auth?.identity?.uid;
 if(!g||groups.get(uid)!==g||client.waitingParty!==g)return;
 if(uid!==g.members[0].uid){
  if(consented||client.departing)drop(g,uid);
  return;
 }
 room.clearGathering?.();
 room.waitingParty=null;
 room.followers.clear();updateWaiting(room);
 for(const c of [...room.clients])if(c!==client&&c.waitingParty===g){c.following=true;c.leave(4021)}
 for(const seat of room.holds.values())if(seat.client.waitingParty===g){
  seat.client.following=true;seat.pending.reject(false);
  queueEvents.notify?.(seat.player.uid,'跟随队伍离开房间');
 }
}
function drop(g,uid){
 if(groups.get(uid)!==g)return;
 const removed=g.members.find(m=>m.uid===uid);
 groups.delete(uid);delete g.chat;
 g.members=g.members.filter(m=>m.uid!==uid);
 reset(g);queueEvents.changed?.(g,removed);
}
function ticket(uid){
 const t=invitations.get(uid);
 if(t&&t.until>Date.now()&&t.g.members[0]?.uid===t.from&&!t.g.run&&!groups.has(uid))return t;
 invitations.delete(uid);
}
export const partyBadge=uid=>Number(!!ticket(uid));
function view(uid){
 const t=ticket(uid),g=groups.get(uid);
 if(!g)return t?{invite:{id:t.id,from:t.from,name:t.g.members[0].name}}:{};
 const {version,mode,members,run}=g;
 const launch=run&&!run.complete&&run.room&&!run.joined.has(uid)?{id:run.room.roomId,key:run.id,mode}:null;
 return {version,mode,members:members.map(m=>({...m,phase:presence(m.uid)})),launch,matching:!!run};
}
// 只把同模式、尚无散人的房间提供给第二支队伍。
const waiting=new Set();
function sides(room){return [room.squad,room.squad?.rival].filter(Boolean)}
export function assembling(room){return sides(room).some(r=>!r.complete||r.closed)}
function finish(run){
 clearTimeout(run.timer);waiting.delete(run);
 if(run.g.run===run){run.g.run=null;reset(run.g)}
}
function cancel(run){
 if(run.g.run!==run)return;
 const room=run.room;
 if(!room){finish(run);return}
 const runs=sides(room);
 for(const r of runs){r.closed=true;finish(r)}
 room.autoDispose=true;
 for(const c of [...room.clients])if(runs.some(r=>r.joined.has(c.auth?.identity?.uid)))c.leave(4015);
 if(!room.clients.length)room.disconnect();
}
export function reserve(room,key){
 const run=launches.get(key);
 if(!run)return;
 launches.delete(key);
 room.autoDispose=false;room.squad=run;run.room=room;room.setPrivate(true);
 waiting.add(run);
}
export function admit(room,auth,key){
 const uid=auth.identity.uid;
 if(!assembling(room)){
  if(key||groups.get(uid)?.run)throw Error('队伍匹配状态已变化');
  return false;
 }
 const run=sides(room).find(r=>r.id===key);
 if(!run||run.closed||groups.get(uid)!==run.g||run.joined.has(uid))throw Error('正在集合队员');
 return run===room.squad?'blue':'red';
}
export function arrived(room,uid){
 const run=groups.get(uid)?.run;
 if(!run||run.room!==room)return;
 run.joined.add(uid);
 if(run.joined.size===run.g.members.length){
  run.complete=true;clearTimeout(run.timer);
  if(!assembling(room)){room.autoDispose=true;room.setPrivate(false)}
 }
}
export function departed(room,client){
 const run=sides(room).find(r=>r.joined.delete(client.auth?.identity?.uid));
 if(!run)return;
 cancel(run);
 if(sides(room).every(r=>!r.joined.size))room.squad=null;
}
export function deployed(room){
 for(const run of sides(room))finish(run);
 room.squad=null;
 const parties=new Set();
 if(room.batch)for(const s of room.batch.seats){
  const g=groups.get(s.uid);
  if(g)parties.add(g);
 }
 room.clearGathering?.();
 if(room.waitingParty){parties.add(room.waitingParty);room.waitingParty=null}
 room.battleParties=parties;
 for(const g of parties)g.battle=room;
}
setInterval(()=>{
 for(const id of invitations.keys())ticket(id);
 for(const [id,t] of limits)if(Date.now()-t.start>60000)limits.delete(id);
 for(const [id,g] of groups){
  const m=g.members.find(x=>x.uid===id);
  if(g.battle||queueEvents.locked?.(id)||presence(id)!=='OFFLINE')delete m.since;
  else if(Date.now()-(m.since??=Date.now())>timing.lobbyOffline*1000){
   if(g.run)cancel(g.run);
   drop(g,id);
  }
 }
},timing.sweep*1000).unref();

export async function party(session,b){
 const {uid,nickname:name}=session.account;
 const guard=()=>check(current(uid,session.version),'登录已失效');
 guard();
 if(!b)return view(uid);
 const now=Date.now();
 let limit=limits.get(uid);
 if(!limit||now-limit.start>=60000)limits.set(uid,limit={start:now,n:0});
 check(++limit.n<=40,'组队操作过于频繁');
 const {action,target,version,mode}=b;
 if(['mode','ready','start'].includes(action))check(legacyRooms,'请从大厅开始匹配');
 const level=action==="create"||action==="join"?(await publicRanks([uid])).get(uid)??1:1;
 guard();
 const g=groups.get(uid),member={uid,name,level,ready:false};
 check(presence(uid)==='LOBBY','请返回大厅组队');
 if(!g)check(!queueEvents.busy?.(uid),'请先取消匹配');
 if(action==='create'){
  check(!g);const next={mode:'tdm',members:[member]};reset(next);groups.set(uid,next);queueEvents.changed?.(next);
  invitations.delete(uid);
 }else if(action==='join'||action==='decline'){
  const t=ticket(uid);
  check(t&&t.id===version,'邀请已失效');
  if(action==='join'){
   const friends=await listFriends(session);
   guard();
   check(!t.g.battle&&!queueEvents.busy?.(t.from)&&!queueEvents.busy?.(uid)&&ticket(uid)===t&&presence(uid)==='LOBBY'&&t.g.members.length<5&&friends.some(x=>x.uid===t.from&&x.state==='friend'&&x.presence==='LOBBY'),'邀请已失效或队伍已满');
   delete t.g.chat;t.g.members.push(member);groups.set(uid,t.g);reset(t.g);
  }
  invitations.delete(uid);
 }else{
  check(g&&version===g.version&&!g.run&&!g.battle&&!queueEvents.locked?.(uid));
  const leader=g.members[0].uid===uid;
  if(queueEvents.busy?.(uid))check(['leave','kick','disband'].includes(action),'匹配中无法修改队伍');
  const other=g.members.find(m=>m.uid===target&&target!==uid);
  if(action==='leave')drop(g,uid);
  else if(action==='ready'){
   check(!leader);g.members.find(m=>m.uid===uid).ready=b.ready===true;
  }else{
   check(leader,'仅队长可操作');
   if(action==='invite'){
    const friends=await listFriends(session);
    guard();
    check(groups.get(uid)===g&&g.version===version&&!g.run&&g.members.length<5&&presence(uid)==='LOBBY');
    check(friends.some(x=>x.uid===target&&x.state==='friend'&&x.presence==='LOBBY')&&!groups.has(target)&&!ticket(target),'好友不在大厅、已有队伍或有待处理邀请');
    invitations.set(target,{id:randomUUID(),g,from:uid,until:now+60000});
   }else if(action==='mode'){
    check(modes.includes(mode));g.mode=mode;reset(g);
   }else if(action==='kick'||action==='transfer'){
    check(other);
    if(action==='kick'){drop(g,target);queueEvents.notify?.(target,'你已被移出队伍。')}
    else{g.members=[other,...g.members.filter(m=>m!==other)];reset(g);queueEvents.notify?.(target,'你已变为队伍队长。')}
   }else if(action==='disband'){
    disband(g);
   }else if(action==='start'){
    check(g.members.length>=2&&g.members.every(m=>(m.uid===uid||m.ready)&&presence(m.uid)==='LOBBY'),'至少两人且所有队员在大厅准备后才能匹配');
    const run=g.run={id:randomUUID(),g,joined:new Set()};
    reset(g);launches.set(run.id,run);
    run.timer=setTimeout(()=>cancel(run),timing.assembly*1000);
    const car=['bridge','runway','armor'].includes(g.mode);
    try{
     const opponent=[...waiting].find(r=>r.g.mode===g.mode&&r.room.clients.length===r.joined.size);
     if(opponent){
      waiting.delete(opponent);
      opponent.rival=run;
      run.room=opponent.room;
      run.room.setPrivate(true);
     }else await colyseus.matchMaker.createRoom(car?'combined':'match',{assembly:run.id,fillBots:true,
      ...(car?{arena:g.mode}:{modeId:g.mode,mapId:'random',isPrivate:false})});
     check(run.room&&!run.closed);
    }catch(e){cancel(run);throw e}finally{launches.delete(run.id)}
   }else check(false);
  }
 }
 return view(uid);
}
