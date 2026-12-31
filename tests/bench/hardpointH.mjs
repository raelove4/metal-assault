// 直接使用比赛房、物理、伤害、复活、保护和终局。独立进程内以虚拟时钟驱动，不替代网络验收。
import assert from 'node:assert/strict';
import {MatchRoom} from '../../server/rooms/MatchRoom.js';
import {GAME_MODES} from '../../js/config/modes.js';
import {MAPS_DB} from '../../js/config/maps.js';
import {hardpointMaps} from '../../js/config/objectiveZones.js';
import {NETWORK_CONFIG} from '../../js/config/networkConfig.js';
import {HARDPOINT} from '../../js/config/hardpoint.js';
import {performance as real} from 'node:perf_hooks';
import {mock} from 'node:test';
let ms=0,seed;
const now=()=>Number(process.hrtime.bigint())/1e6;
const step=NETWORK_CONFIG.sync.simulationIntervalMs;
const time=Date.now();
mock.method(Date,'now',()=>time+ms);
mock.method(real,'now',()=>ms);
mock.method(Math,'random',()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32));
function play(mapId,route,pair,reverse){
 ms=0;seed=1729+pair*7919+route*101;
 const timers=[],frames=[],room=Object.create(MatchRoom.prototype);
 let finals=0,kills=0,respawns=0,shots=0;
 Object.assign(room,{clients:[],clock:{setInterval:fn=>({fn,clear(){}}),
   setTimeout(fn,delay){timers.push({fn,at:ms+delay})}},
   setState(s){this.state=s},setPatchRate(){},setSimulationInterval(fn){room.tick=fn},
   broadcastPatch(){},lock(){},onMessage(){},broadcast(k,d){
     if(k==='match_ended')finals++;
     if(k==='kill')kills++;
     if(k==='shoots_batch')shots+=d.length;
   }});
 room.onCreate({modeId:'hardpoint',mapId,isPrivate:true});
 for(let i=0;i<5;i++)for(const team of reverse?['red','blue']:['blue','red'])
   room.spawnBot(team,pair%2?'veteran':'normal');
 const map=MAPS_DB[mapId],routes=map.hardpointRoutes;
 try{map.hardpointRoutes=[routes[route]];room.startMatch()}finally{map.hardpointRoutes=routes}
 room.beginPlay();
 const g=room.hardpoint.game;
 let first=null,firstMs=null,last=null,leader=null,atLimit=null,neutral=0,period=-1;
 const seen=[];
 const interval=g.credit.interval.bind(g.credit);
 let exactControl=0,exactContest=0;
 g.credit.interval=(game,inside,dt)=>{
   interval(game,inside,dt);
   if(!dt)return;
   if(game.control==='neutral')neutral+=dt;
   else if(game.control==='contested')exactContest+=dt;
   else{
     exactControl+=dt;first??=game.control;firstMs??=game.at;
     if(game.at>=game.regulation-game.rotation)last??=game.control;
   }
 };
 while(g.active){
   if(period!==g.period){period=g.period;seen.push(g.current)}
   const start=now();
   ms+=step;
   while(timers[0]?.at<=ms){timers.shift().fn();respawns++}
   room.tick(step);
   frames.push(now()-start);

   if(g.at>=g.regulation&&atLimit===null)atLimit=leader||'draw';
   leader=g.leader;
   assert(ms<=(HARDPOINT.timeLimitSec+HARDPOINT.overtime.limitSec)*1000+step);
 }
 const {winner,code,elapsedMs,overtimeMs}=g.result;
 const control=g.time.blue+g.time.red,contest=elapsedMs-neutral-control;
 assert.equal(control,exactControl);assert.equal(contest,exactContest);
 assert.equal(finals,1);assert(shots&&respawns&&kills&&first&&contest>=0);
 assert.deepEqual(seen,Array.from({length:seen.length},(_,i)=>routes[route].sequence[i%routes[route].sequence.length]));
 assert.equal(room.finalResult.contributions.length,10);
 for(const team of ['blue','red'])assert.equal(g.scores[team],Math.floor(g.time[team]/1000));
 for(const r of room.finalResult.contributions){
   assert(r.controlMs+r.contestMs<=elapsedMs&&r.xp<=40);
 }
 frames.sort((a,b)=>a-b);
 return {mapId,route,pair,reverse,first,firstMs,last,atLimit,winner,code,elapsedMs,overtimeMs,neutral,control,contest,
   ...g.scores,kills,respawns,shots,frames:frames.length,p95:frames[Math.floor(.95*frames.length)],mean:frames.reduce((a,b)=>a+b)/frames.length};
}
try{
 assert(GAME_MODES.hardpoint.enabled);
 for(const id of hardpointMaps.filter(x=>!process.argv[2]||x===process.argv[2]))
  for(let n=0;n<MAPS_DB[id].hardpointRoutes.length;n++)
   for(let i=0;i<Number(process.argv[3]||2);i++)for(const reverse of [false,true])
     console.log(JSON.stringify(play(id,n,i,reverse)));
}finally{mock.restoreAll()}
