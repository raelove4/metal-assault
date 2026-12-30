// 根目录 node tests/bench/armsBalance.mjs；虚拟计时，不改生产规则。
import assert from 'node:assert/strict';
import {GAME_MODES,getMapPool} from '../../js/config/modes.js';
import {ARMS_RACE} from '../../js/config/armsRace.js';
import {MatchRoom} from '../../server/rooms/MatchRoom.js';
const real=Date.now,rand=Math.random,mode=GAME_MODES.arms_race;
if(process.argv.includes('--compare-55'))mode.targetKills=55; // 仅本测试进程
let now=real(),seed=601;
Date.now=()=>now;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
function run(mapId,difficulty){
 const jobs=new Set(),r=Object.create(MatchRoom.prototype);
 let step,tick,picks=0,changes=0,draws=0;
 const top=new Set(),stats=new Map(),hits=ARMS_RACE.stages.map(()=>0);
 function schedule(fn,ms,loop=false){
  const j={fn,ms,loop,at:now+ms,clear(){jobs.delete(j)}};
  jobs.add(j);return j;
 }
 Object.assign(r,{clients:[],setState(s){this.state=s},lock(){},setPatchRate(){},onMessage(){},
  broadcast(){},broadcastPatch(){},clock:{setInterval:(f,t)=>schedule(f,t,true),setTimeout:schedule},
  setSimulationInterval(f,t){tick=f;step=t}});
 r.onCreate({modeId:mode.id,mapId,isPrivate:true});
 for(const team of ['blue','red'])for(let i=0;i<mode.teamSize;i++)r.spawnBot(team,difficulty);
 r.startMatch();
 assert.equal(r.weaponPoints.points.length,2);
 const take=r.weaponPoints.take.bind(r.weaponPoints);
 r.weaponPoints.take=(...args)=>{const v=take(...args);if(v?.id)picks++;return v};
 const start=now;
 while(!r.finalResult&&now-start<(mode.timeLimitSec+12)*1000){
  now+=step;
  for(const j of jobs)if(j.at<=now){
   if(j.loop)j.at+=j.ms;else jobs.delete(j);
   j.fn();
  }
  if(r.state.matchState!=='playing')continue;
  for(const [id,p] of r.arms.players){
   const prev=stats.get(id),stage=r.arms.effective(p);
   assert(stage>=p.assignedStage&&stage<=r.arms.maxStage&&typeof p.pending==='boolean');
   if(prev){
    assert(stage>=prev.stage);
    if(prev.life===p.life)assert.equal(prev.weapon,p.weapon);
    if(prev.weapon!==p.weapon){draws++;if(prev.weapon.id!==p.weapon.id)changes++}
   }
   if(p.assignedStage===r.arms.maxStage)top.add(id);
   stats.set(id,{life:p.life,stage,weapon:p.weapon});
  }
  tick(step);
 }
 assert(r.finalResult&&stats.size===10&&r.arms.players.size===0);
 for(const s of stats.values())for(let i=0;i<=s.stage-ARMS_RACE.initialStage;i++)hits[i]++;
 const {blueScore:b,redScore:rScore,matchTimeLeft:left}=r.state;
 assert(left===0||Math.max(b,rScore)>=mode.targetKills);
 console.log(JSON.stringify({mapId,difficulty,seconds:+(mode.timeLimitSec-left).toFixed(1),b,rScore,draws,changes,picks,hits,equipped:top.size}));
}
let sample=601;
try{
 for(const difficulty of ['normal','veteran'])for(const map of getMapPool(mode)){seed=sample++;run(map,difficulty);}
}finally{Date.now=real;Math.random=rand}
