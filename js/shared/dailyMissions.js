import {DAILY,DAILY_POOL} from '../config/dailyMissions.js';
import {PROGRESSION_CONFIG as rules} from '../config/progressionConfig.js';

const vehicle=t=>t.group==='vehicle';
const newId=()=>globalThis.crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint32Array(4))).join('_');
function make(t){
 return {...t,id:t.type+'_'+newId(),desc:t.desc.replace('{target}',t.target),progress:0,activity:DAILY.activity};
}
function choose(list,removing){
 const room=list.filter(vehicle).length<DAILY.vehicleLimit&&!vehicle(removing||{});
 const options=DAILY_POOL.filter(t=>t.weight>0&&(room||!vehicle(t))&&!list.some(x=>x.type===t.type));
 const fixed=options.find(t=>t.group==='fixed');
 if(fixed&&!removing)return fixed;
 let roll=Math.random()*options.reduce((sum,x)=>sum+x.weight,0);
 return options.find(t=>(roll-=t.weight)<0)??options.at(-1);
}
export function initialMissions(keep=[]){
 const list=keep.slice();
 while(list.length<rules.missionSlots){
  const item=choose(list);
  if(!item)break;
  list.push(make(item));
 }
 return list;
}
export function remaining(p){
 return Math.max(0,DAILY.rerolls-(p.missionDay?.used||0));
}
export function reroll(p,id){
 const i=p.missions.findIndex(m=>m.id===id),m=p.missions[i];
 if(!p.missionDay||!m||m.progress>=m.target||m.claimed||!remaining(p))return false;
 const t=choose(p.missions,m);
 if(!t)return false;
 p.missions[i]=make(t);
 p.missionDay.used++;
 return true;
}
// 一次仅保留上一期任务，晚到的战报不转入新一期。
export function refreshDay(p,clock){
 const old=p.missionDay;
 if(old?.key===clock.dailyKey)return false;
 if(old?.key>clock.dailyKey)return false;
 const last=old?{key:old.key,until:old.until,missions:p.missions,botMatches:old.botMatches||0}:null;
 p.missions=initialMissions(old?[]:p.missions||[]);
 p.missionDay={schema:1,key:clock.dailyKey,until:clock.nextDailyReset,used:0,botMatches:0,previous:last};
 return true;
}
export function boardFor(p,key){
 if(!key||key===p.missionDay?.key)return p.missions;
 return p.missionDay?.previous?.key===key?p.missionDay.previous.missions:[];
}
export function excludedMatch(r){
 return !!(r.custom||r.isCustomRoom||r.isPrivateRoom||r.isPractice||r.training||r.tutorial||
  ['practice','training','tutorial','custom','drill'].includes(r.mode)||
  ['range_practice','drill'].includes(r.mapId));
}
export function eligible(r){
 return DAILY.modes.includes(r.mode)&&Object.hasOwn(DAILY.queues,r.queueType)&&DAILY.queues[r.queueType]>0
  &&(DAILY.countQuit||!r.quit)&&(DAILY.countIdle||!r.idle)
  &&(!DAILY.minSeconds||Number.isFinite(r.seconds)&&r.seconds>=DAILY.minSeconds)
  &&!excludedMatch(r);
}
export function advanceDaily(p,r,key){
 if(!eligible(r))return 0;
 const board=boardFor(p,key);
 if(!board.length)return 0;
 const day=board===p.missions?p.missionDay:p.missionDay.previous;
 if(day&&r.queueType==='bot'){
  const n=day.botMatches||0;
  if(DAILY.maxBotMatches!=null&&n>=DAILY.maxBotMatches)return 0;
  day.botMatches=n+1;
 }
 const factor=DAILY.queues[r.queueType];
 const v=DAILY.vehicles.includes(r.mode);
 const rows=v?r.vehicles||{}:{};
 const total=k=>Object.values(rows).reduce((sum,x)=>sum+(x[k]||0),0);
 const values={first:1,matches:1,throwKills:r.throwKills,kills:DAILY.humanKillsOnly?(r.humanKills||0):r.kills,assists:r.assists,headshots:r.headshots,
  blast:r.blastKills,melee:r.meleeKills,wins:r.result==='win'?1:0,
  vehicleMatches:v?1:0,vehicleKills:total('kills'),vehicleDamage:total('damage')+total('armorDamage'),
  airKills:(rows.hawk?.kills||0)+(rows.apache?.kills||0),destroyed:v?(r.enemyVehicles??total('destroyed')):0,healing:total('healing')};
 let count=0;
 for(const m of board){
  if(m.claimed||m.progress>=m.target)continue;
  const points=values[m.type]||0;
  if(!Number.isFinite(points)||points<=0)continue;
  const earned=points*factor+(m.fraction||0);
  m.progress=Math.min(m.target,m.progress+Math.floor(earned));
  if(earned%1)m.fraction=earned%1;else delete m.fraction;
  if(m.progress===m.target)count++;
 }
 return count;
}
