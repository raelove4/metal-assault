import {randomUUID} from 'node:crypto';
import {PROGRESSION_CONFIG as rules} from '../../js/config/progressionConfig.js';
import {GAME_MODES,isMatchMode} from '../../js/config/modes.js';
import {WEAPONS_DB} from '../../js/config/weapons.js';
import {vehicleReport} from '../../js/shared/vehicleCareer.js';
import {excludedMatch} from '../../js/shared/dailyMissions.js';
import {wasPaid} from '../../js/shared/rewards.js';
import {loadProfile,rememberGame,markSettled,pendingGames} from './db.js';
import {syncAccountProfile} from './auth.js';
import {matchPeriod} from './worldTime.js';

function requireValid(ok){
  if(!ok)throw Object.assign(Error('战报来源或内容无效'),{status:400});
}
function price(r){
  const {xp,credits}=rules.settlement;
  return {...r,xpGained:xp[r.result]+r.kills*xp.kill+r.assists*xp.assist+r.headshots*xp.headshot,
    creditsGained:credits[r.result]+r.kills*credits.kill+r.assists*credits.assist};
}
// 过渡期本机人机只能进入 bot 分桶，不能指定正式比赛编号、周期、累计值或收益。
export function botRecord(r){
  requireValid(r&&typeof r.mode==='string'&&!excludedMatch(r)&&r.queueType==='bot'&&r.humanKills===0&&r.botKills===r.kills&&
    typeof r.id==='string'&&/^bot_[a-zA-Z0-9_-]{8,80}$/.test(r.id)&&['win','loss','draw'].includes(r.result));
  const vehicle=['纯载具','联合战场'].includes(r.mode);
  requireValid(vehicle?(r.mode==='纯载具'?r.mapId==='armor':['bridge','runway'].includes(r.mapId)):
    Object.hasOwn(GAME_MODES,r.mode)&&isMatchMode(GAME_MODES[r.mode])&&GAME_MODES[r.mode].mapPool.includes(r.mapId));
  const {id,mode,mapId,result,kills,deaths,assists,headshots,throwKills,blastKills,meleeKills,
    scoreBlue,scoreRed,seconds,gunStats}=r;
  requireValid([kills,deaths,assists,headshots,seconds,scoreBlue,scoreRed].every(n=>Number.isSafeInteger(n)&&n>=0));
  return price({id,mode,mapId,result,kills,deaths,assists,headshots,throwKills,blastKills,meleeKills,
    scoreBlue,scoreRed,seconds,gunStats,humanKills:0,botKills:kills,queueType:'bot',
    ...(vehicle?{vehicles:r.vehicles,enemyVehicles:r.enemyVehicles}:{})});
}
export function startGame(room){
  const id='srv_'+randomUUID();
  room.matchId=id;
  room.period=matchPeriod(id);
  room.participants=new Map();
  if(room.custom||room.state?.isPrivate)return;
  for(const client of room.clients){
    const who=client.auth?.identity;
    if(who&&!who.guest)room.participants.set(client.sessionId,who.uid);
  }
}
export function creditSource(meta,id,head,blast){
  const stats=meta.summary??={headshots:0,throwKills:0,blastKills:0,meleeKills:0,weaponStats:{}};
  if(head)stats.headshots++;
  if(blast)stats.blastKills++;
  if(id==='knife')stats.meleeKills++;
  if(['grenade','fire','claymore','antiTank'].includes(id))stats.throwKills++;
  if(Object.hasOwn(WEAPONS_DB,id)){
    const row=stats.weaponStats[id]??={kills:0,headshots:0};
    row.kills++;if(head)row.headshots++;
  }
}
export function finalGame(room,winner){
  if(!room.participants?.size||room.custom||room.state?.isPrivate)return;
  const game=room.game,s=room.state,score=game?.score??{blue:s.blueScore,red:s.redScore};
  const endedAt=Date.now(),players=[];
  for(const [sid,uid] of room.participants){
    const p=game?game.people[sid]:s.players.get(sid);
    if(!p||p.isBot||p.bot)continue; // 已离场按原规则不发收益，预留重连期间仍在场
    const meta=game?null:room.getMeta(sid);
    const stats=game?p.stats:meta.summary??{};
    const kills=game?p.score:p.kills,botKills=(game?stats.botKills:meta.botKills)||0;
    const record=price({id:room.matchId,period:room.period,playedAt:endedAt,queueType:'match',
      mode:game?(game.map.only?'纯载具':'联合战场'):s.modeId,mapId:game?game.id:s.resolvedMapId,
      result:winner==='draw'?'draw':winner===p.team?'win':'loss',team:p.team,
      scoreBlue:score.blue,scoreRed:score.red,kills,botKills,humanKills:kills-botKills,
      deaths:p.deaths||0,assists:p.assists||0,headshots:stats.headshots||0,
      blastKills:stats.blastKills||0,meleeKills:stats.meleeKills||0,throwKills:stats.throwKills||0,
      gunStats:structuredClone(stats.weaponStats||{}),
      seconds:Math.max(0,Math.floor(game?game.time:(endedAt-room.period.startedAt)/1000)),
      ...(game?{vehicles:vehicleReport(stats),enemyVehicles:stats.enemyVehicles||0}:{})});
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
  const doc=finalGame(room,winner);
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
