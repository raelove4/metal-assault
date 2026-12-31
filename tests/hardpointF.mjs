import assert from 'node:assert/strict';
import test from 'node:test';
import {BotSimulation} from '../server/game/botSim.js';
import {HotBots} from '../server/game/hotBots.js';
import {Hardpoint} from '../server/game/hardpoint.js';
import {network,station} from '../server/game/hotNavigation.js';
import {insideZone} from '../js/shared/objectiveZones.js';
import {MAPS_DB} from '../js/config/maps.js';
import {hardpointMaps} from '../js/config/objectiveZones.js';
import {decideBot} from '../js/shared/botAI.js';
const port=MAPS_DB.port_s;
const view=(opts={})=>({phase:'playing',current:'A',next:null,period:0,elapsedMs:0,
 remainingMs:300000,pointLeftMs:60000,scores:{blue:0,red:0},control:'neutral',...opts});
const unit=(id='b',inside=false,isBot=true)=>({id,team:'blue',x:1200,y:544,hp:100,alive:true,isBot,inside});
const squad=()=>Array.from({length:5},(_,i)=>unit('b'+i,i<2));
const plan=(v,allies=squad())=>{
 const orders=new HotBots(port);orders.update(v,allies);return [...orders.tasks.values()];
};
const count=(plan,role)=>plan.filter(t=>t.role===role).length;

for(const id of hardpointMaps)test(id+' 双侧出生及全部有向换点，三种武器速度，两种步长序列',()=>{
 const map=MAPS_DB[id],nav=network(map);
 assert.equal(network(map),nav);
 const starts=[];
 for(const team of ['blue','red'])for(const s of map.spawns[team])starts.push({...s,team});
 for(const z of nav.zones.values()){
  const p=z.parts[0],cx=p.x+p.w/2;
  const y=Math.min(...z.parts.filter(p=>p.spans.some(s=>cx>=s.left&&cx<s.end)).map(p=>p.bottom));
  starts.push({x:cx-13,y:y-46,id:z.id,team:'blue'});
 }
 let paths=0,max=0;
 for(const start of starts)for(const zone of nav.zones.values()){
  if(start.id===zone.id)continue;
  for(const speed of [.85,.97,1.1232])for(const steps of [[33],[27,33,38,41,31]]){
   const sim=new BotSimulation(),p={...unit(),team:start.team},players=new Map([[p.id,p]]);
   sim.initForMatch(id,players);
   const b=sim.bots.get(p.id),v=view({current:zone.id});
   b.x=p.x=start.x;b.y=p.y=start.y;b.weapon={...b.weapon,moveMult:speed};
   let held=0;
   for(let i=0;i<600&&held<20;i++){
    const inside=insideZone(zone,p),ms=steps[i%steps.length];
    held=inside?held+1:0;v.control=inside?p.team:'neutral';
    const x=p.x,y=p.y;
    sim.step(ms/1000,'playing',players,'hardpoint',{objective:v,allies:[{...p,inside}]});
    assert(Math.abs(x-p.x)<15&&Math.abs(y-p.y)<45,'不得瞬移');
    v.elapsedMs+=ms;
   }
   assert.equal(held,20,JSON.stringify({start,speed,steps,zone:zone.id}));
   paths++;max=Math.max(max,v.elapsedMs);
  }
 }
 assert.equal(paths,216);console.log(id,paths,'条，最慢连续达标耗时 ms',max);
});

test('当前点分工、站位分散、真人守点与断线补位',()=>{
 const orders=new HotBots(port),v=view({control:'blue'}),a=squad();
 orders.update(v,a);
 const tasks=()=>[...orders.tasks.values()];
 assert.equal(count(tasks(),'guard'),2);assert.equal(count(tasks(),'screen'),3);
 assert.equal(new Set(tasks().map(t=>t.goal.x)).size,5);
 a[0].isBot=false;orders.update(v,a);
 assert.equal(count(tasks(),'guard'),1);
 assert(Math.abs(tasks().find(t=>t.role==='guard').goal.x-1200)>25);
 a[1].isBot=false;orders.update(v,a);assert.equal(count(tasks(),'guard'),0);
 orders.update(v,a.slice(2));assert.equal(count(tasks(),'guard'),2);
 orders.update(view({control:'red'}),a.slice(2));
 assert.equal(count(tasks(),'attack'),1);assert.equal(count(tasks(),'support'),2);
});
test('预告窗口、达标风险、人员不足、紧咬比分与僵持末段',()=>{
 const v=view({control:'blue',pointLeftMs:7000});
 assert.equal(count(plan(v),'advance'),0);
 v.next='C';assert.equal(count(plan(v),'advance'),1);
 v.scores.blue=25;assert.equal(count(plan(v),'advance'),2);
 v.scores.red=145;assert.equal(count(plan(v),'advance'),0);
 v.scores={blue:5,red:7};v.control='contested';
 assert.equal(count(plan(v),'advance'),0);
 v.pointLeftMs=2600;const a=squad();a[2].inside=true;
 assert.equal(count(plan(v,a),'advance'),1);
 assert.equal(count(plan(v,a.slice(0,2)),'advance'),0);
 v.control='blue';assert.equal(count(plan(v,a.slice(0,1)),'advance'),0);
});
test('加时保留最后争夺者，领先清点、同分抢控、不转场',()=>{
 const v=view({phase:'overtime',control:'contested',next:'B',scores:{blue:2,red:3}});
 const a=squad();a[1].inside=false;
 for(const [n,role] of [[2,'contest'],[4,'clear'],[3,'capture']]){
  v.scores.blue=n;
  const tasks=plan(v,a);
  assert(tasks.every(t=>t.role===role&&t.goal.zone.id==='A'));
  assert(tasks[0].pin);
 }
 const orders=new HotBots(port);orders.update(v,a);
 const b={...a[0],x:1100,cx:1113,h:46,stance:'stand',onGround:true};
 const input=orders.move(b,.033,[]);
 assert(!input.jump&&!input.moveX&&!input.down);
});
test('仅按有效友军重判，断线、保护、旁观、死亡与翻滚不能顶替争夺者',()=>{
 const g=new Hardpoint(port,undefined,()=>0);
 const p={...unit('p',true,false),stance:'stand',participant:true,connected:true,spectator:false,
  invincible:false,invulnUntil:0,rollUntil:0};
 const rows=[{}, {connected:false},{spectator:true},{alive:false},{invulnUntil:1200},{rollUntil:400}].map((v,i)=>({...p,...v,id:String(i)}));
 g.start(rows);assert.deepEqual(g.squadRows().filter(a=>a.inside).map(a=>a.id),['0']);
 g.advance(1200);assert.equal(g.squadRows().filter(a=>a.inside).length,3);
});
test('只读公开信息，隐藏路线与敌方调动不改变己方分工',()=>{
 const map={...port,get hardpointRoutes(){throw Error('隐藏路线')}};
 const h=new HotBots(map),a=squad();
 h.update(view(),a);
 const old=[...h.tasks.values()];
 h.update(view({elapsedMs:33}),[...a,{...unit('enemy',true),team:'red',x:300}]);
 for(const t of old)assert.equal(h.tasks.get('b'+t.slot),t);
 assert(old.every(t=>t.goal.zone.id==='A'));
});
test('隔墙、烟雾中不射击、不追击，清点只优先可见点内目标',()=>{
 const sim=new BotSimulation(),p=unit();
 sim.initForMatch('port_s',new Map([[p.id,p]]));
 const b=sim.bots.get('b');Object.assign(b,{alive:true,x:800,y:544,hp:100,difficulty:'veteran',aiTargetSeed:0});
 const enemy={id:'r',team:'red',alive:true,x:900,cx:913,cy:b.cy};
 const inPoint={...enemy,id:'in',x:1100,cx:1113,cy:b.cy-60};
 const ctx={matchState:'playing',currentModeId:'hardpoint',fighters:[enemy,inPoint],objectiveMove:{moveX:-1},
  clearTarget:f=>f===inPoint};
 const clear=(x,y,a,d)=>({x:x+d*Math.cos(a),y:y+d*Math.sin(a)});
 const aim=cast=>decideBot(b,.033,ctx,port,cast);
 assert(aim(clear).aimAngle<-.12);
 let input=aim((x,y)=>({x,y}));
 assert(!input.shoot&&input.moveX===-1&&!b.aiGoal);
 ctx.fields=[{x:880,y:b.cy,r:60,kind:'smoke'}];assert(!aim(clear).shoot);
});
test('多入口缓存、受阻撤回与改道，重生清理旧导航',()=>{
 const sim=new BotSimulation(),p=unit();
 sim.initForMatch('port_s',new Map([[p.id,p]]));
 const b=sim.bots.get(p.id);Object.assign(b,{x:1187,y:544,onGround:true});
 const h=new HotBots(port),z=h.nav.zones.get('C');
 assert.equal(station(h.nav,z,0),station(h.nav,z,0));
 h.update(view({current:'C'}),[p]);
 h.move(b,.033,sim.solids);const first=b.hotMotion.edge;
 assert.equal(first.type,'up');
 for(let i=0;i<46;i++)h.move(b,.033,sim.solids);
 assert(b.hotMotion.avoid>0);assert.notEqual(b.hotMotion.edge?.x,first.x);
 assert.equal(b.hotMotion.edge?.type,'up');
 sim.respawnBot('b',new Map([['b',p]]));assert.equal(b.hotMotion,null);
});
