// 独立性能与连续换点检查。保留选敌、射击与实际步战物理，关闭扣血以隔离复活和击杀波动。
import assert from 'node:assert/strict';
import {BotSimulation} from '../server/game/botSim.js';
import {Hardpoint} from '../server/game/hardpoint.js';
import {HARDPOINT} from '../js/config/hardpoint.js';
import {hardpointMaps} from '../js/config/objectiveZones.js';
import {MAPS_DB} from '../js/config/maps.js';

let seed=1729;
const rand=Math.random;
Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
try{
 for(const id of hardpointMaps){
  const times=[],map=MAPS_DB[id];
  let shots=0,rounds=0,early=0;
  for(const [route] of map.hardpointRoutes.entries()){
   const sim=new BotSimulation(),players=new Map();
   for(let i=0;i<10;i++)players.set('p'+i,{id:'p'+i,team:i<5?'blue':'red',alive:true,isBot:true,hp:100,
     participant:true,invincible:false,spectator:false,invulnUntil:1200,rollUntil:0,difficulty:i%2?'normal':'veteran'});
   sim.initForMatch(id,players);
   const game=new Hardpoint({...map,hardpointRoutes:[map.hardpointRoutes[route]]},HARDPOINT,()=>0);
   const counts=Array.from({length:5},()=>({blue:0,red:0}));
   game.start(players.values());
   const cb={onShoot(){shots++},onHit(){},onBlast(){}};
   for(let ms=33;ms<=300000;ms+=33){
    const start=performance.now();
    cb.objective=game.view();cb.allies=game.squadRows();
    sim.step(.033,'playing',players,'hardpoint',cb);
    times.push(performance.now()-start);
    let advance=0;
    for(const task of sim.hot.tasks.values())if(task.role==='advance'){
      advance++;
      assert.equal(task.goal.zone.id,cb.objective.next);
    }
    assert(advance<=4);
    if(advance)early++;
    game.advance(ms,players.values());
    for(const team of ['blue','red'])if(game.counts[team])counts[game.period][team]++;
   }
   for(const row of counts){
    assert(row.blue&&row.red,JSON.stringify({id,route,counts}));rounds++;
   }
  }
  assert(shots&&early,JSON.stringify({id,shots,early}));
  times.sort((a,b)=>a-b);
  const p95=times[Math.floor(times.length*.95)];
  console.log(id,{rounds,shots,early,frames:times.length,meanMs:times.reduce((a,b)=>a+b,0)/times.length,p95Ms:p95});
  assert(p95<33);
 }
}finally{Math.random=rand}
