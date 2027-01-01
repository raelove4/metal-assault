import {closeHolds} from './sessions.js';
import {eligibility} from '../../js/shared/matchEligibility.js';
import {isMelee} from '../../js/config/melee.js';
import {earned} from '../../js/shared/forfeit.js';
import {randomUUID} from 'node:crypto';
import {PROGRESSION_CONFIG as rules} from '../../js/config/progressionConfig.js';

import {WEAPONS_DB} from '../../js/config/weapons.js';
import {vehicleReport} from '../../js/shared/vehicleCareer.js';

import {wasPaid} from '../../js/shared/rewards.js';
import {loadProfile,rememberGame,markSettled,pendingGames} from './db.js';
import {syncAccountProfile} from './auth.js';
import {matchPeriod} from './worldTime.js';

function price(r){
  const {xp,credits}=rules.settlement;
  return {...r,xpGained:xp[r.result]+r.kills*xp.kill+r.assists*xp.assist+r.headshots*xp.headshot+(r.hot?.xp??0),
    creditsGained:credits[r.result]+r.kills*credits.kill+r.assists*credits.assist};
}
export function startGame(room){
  const id='srv_'+randomUUID();
  room.matchId=id;
  for(const c of room.clients)c.receiptId=id;
  room.period=matchPeriod(id);
  room.participants=new Map();
  room.reconnects=new Map();
  room.departures=new Map();
  room.resultsClosed=false;
  if(room.batch){
    for(const seat of room.batch.seats)if(!seat.guest&&!seat.forfeit)room.participants.set(seat.sid,seat.uid);
    return;
  }
  for(const client of room.clients){
    const who=client.auth?.identity;
    if(who&&!who.guest)room.participants.set(client.sessionId,who.uid);
  }
}
export function creditSource(meta,id,head,blast){
  const stats=meta.summary??={headshots:0,throwKills:0,blastKills:0,meleeKills:0,weaponStats:{}};
  if(head)stats.headshots++;
  if(blast)stats.blastKills++;
  if(isMelee(id))stats.meleeKills++;
  if(['grenade','fire','claymore','antiTank'].includes(id))stats.throwKills++;
  if(Object.hasOwn(WEAPONS_DB,id)){
    const row=stats.weaponStats[id]??={kills:0,headshots:0};
    row.kills++;if(head)row.headshots++;
  }
}
// 离场立即冻结单人快照。持久化任务独立，账号去重仍以原 matchId 为准。
export function recordExit(room,sid,consented){
  if(room.resultsClosed||!room.participants?.has(sid))return;
  const result=consented?'quit':'disconnect';
  const uid=room.participants.get(sid);
  room.departures.set(uid,result);
  const doc=finalGame(room,'draw',sid);
  room.participants.delete(sid);
  if(!doc)return;
  doc._id+='_'+sid;
  const job=settleGame(doc);
  job.catch(warn);
  return job;
}
export function finalGame(room,winner,only){
  if(!room.participants?.size)return;
  const game=room.game,s=room.state,score=game?.score??{blue:s.blueScore,red:s.redScore};
  const endedAt=Date.now(),players=[];
  const custom=room.custom||s?.isPrivate;
  const queueType=custom?'custom':room.botMatch||room.batch?.ai?'bot':'match';
  const hp=room.hardpoint;
  const final=room.finalResult??(hp?.game&&only?{contributions:hp.board(true),objective:{
    elapsedMs:hp.game.at,overtimeMs:Math.max(0,hp.game.at-hp.game.regulation),queueType},reason:'离场时表现'}:null);
  for(const [sid,uid] of room.participants){
    if(only&&sid!==only)continue;
    const p=game?game.people[sid]:s.players.get(sid);
    if(!p||p.isBot||p.bot)continue; // 已离场按原规则不发收益，预留重连期间仍在场
    const meta=game?null:room.getMeta(sid);
    const stats=game?p.stats:meta.summary??{};
    const kills=game?p.score:p.kills,botKills=(game?stats.botKills:meta.botKills)||0;
    const hot=!game&&s?.modeId==='hardpoint'&&final?.contributions?.find(r=>r.id===sid);
    const record=price({id:room.matchId,period:room.period,playedAt:endedAt,queueType,reconnects:room.reconnects?.get(sid)||0,
      mode:game?(game.map.only?'纯载具':'联合战场'):s.modeId,mapId:game?game.id:s.resolvedMapId,
      result:winner==='draw'?'draw':winner===p.team?'win':'loss',team:p.team,
      scoreBlue:score.blue,scoreRed:score.red,kills,botKills,humanKills:kills-botKills,
      deaths:p.deaths||0,assists:p.assists||0,headshots:stats.headshots||0,
      blastKills:stats.blastKills||0,meleeKills:stats.meleeKills||0,throwKills:stats.throwKills||0,
      gunStats:structuredClone(stats.weaponStats||{}),
      // 待结算文档只冻结实际产生击杀的授权枪，重启补发不重新推断。
      ...(hot?{hot:{...hot,...final.objective,reason:final.reason}}:{}),
      ...(!game&&['arms_race','hardpoint'].includes(s.modeId)?{careerGuns:Object.keys(stats.weaponStats||{})
        .filter(id=>meta.careerGuns?.has(id))}:{}),
      seconds:hot?Math.floor(final.objective.elapsedMs/1000):Math.max(0,Math.floor(game?game.time:(endedAt-room.period.startedAt)/1000)),
      ...(game?{vehicles:vehicleReport(stats),enemyVehicles:stats.enemyVehicles||0}:{})});
    const absent=room.batch?.seats.some(seat=>seat.sid===sid&&seat.online===false);
    if(!only&&(absent||meta?.pendingSeat))continue;
    const hold=room.holds?.get(sid);
    if(!only&&hold?.played===false)continue; // 仅倒计时出现、从未在线进入战斗
    const idle=(room.idleMs?.get(sid)||0)+(hold?endedAt-hold.lostAt:0);
    if(idle>0)record.seconds=Math.max(0,record.seconds-Math.floor(idle/1000));
    const exit=room.departures?.get(uid)??(meta?.exited?'disconnect':null);
    if(exit){record.result=exit;record.offline=true}
    const a=eligibility(record);
    if(!a.rank){record.xpGained=0;if(record.hot)record.hot.xp=0}
    if(!a.coins)record.creditsGained=0;
    if(a.stats&&room.forfeit&&record.result==='win'){
      record.forfeit=true;Object.assign(record,earned(record));
    }
    if(!a.history)continue;
    players.push({uid,record});
  }
  if(players.length)return {_id:room.matchId,endedAt,winner,players,pending:players.map(p=>p.uid)};
}
async function pay(uid,r){
  for(let i=0;i<8;i++){
    const p=await loadProfile(uid);
    if(!p)throw Error('PROFILE_NOT_FOUND');
    if(wasPaid(p,'match:'+r.id))return;
    // 仅内部落盘的开局时间可用于重启后的周期恢复。
    const record={...r,period:matchPeriod(r.id,r.period.startedAt)};
    try{
      await syncAccountProfile(uid,{revision:p.revision??0,records:[record]});
      return;
    }catch(e){if(e.status!==409)throw e}
  }
  throw Error('PROFILE_BUSY');
}
const retry=new Map(),running=new Map();
async function processGame(doc){
  const saved=await rememberGame(doc);
  retry.delete(doc._id);
  const attempts=await Promise.allSettled(saved.players.filter(p=>saved.pending.includes(p.uid)).map(async({uid,record})=>{
    await pay(uid,record);
    await markSettled(saved._id,uid);
  }));
  const failure=attempts.find(x=>x.status==='rejected');
  if(failure)throw failure.reason;
}
export function settleGame(doc){
  if(!doc)return Promise.resolve();
  if(running.has(doc._id))return running.get(doc._id);
  retry.set(doc._id,doc);
  const job=processGame(doc).finally(()=>running.delete(doc._id));
  running.set(doc._id,job);
  return job;
}
function warn(e){console.error('[结算待重试]',e.message)}
export function finishGame(room,winner){
  if(room.resultsClosed)return;
  room.resultsClosed=true;
  const doc=finalGame(room,winner);
  closeHolds(room);
  if(doc)settleGame(doc).catch(warn);
}
let scanning=false;
export async function recoverGames(){
  if(scanning)return;
  scanning=true;
  try{
    for(const game of [...retry.values()])await settleGame(game).catch(warn);
    for(const game of await pendingGames())await settleGame(game).catch(warn);
  }finally{scanning=false}
}
export function startRecovery(){
  const run=()=>recoverGames().catch(warn);
  run();setInterval(run,15000).unref();
}
