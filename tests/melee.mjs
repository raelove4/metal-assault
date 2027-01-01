// 用可控时钟验证真实 MatchRoom 消息、消耗、冷却、重连快照和重复操作。
import assert from 'node:assert/strict';
import {MatchRoom} from '../server/rooms/MatchRoom.js';
import {PROTOCOL} from '../js/shared/version.js';
const original=Date.now;
let now=100000;
Date.now=()=>now;
function scene(kit={},account=false){
  const r=Object.create(MatchRoom.prototype),events={},out=[],messages=[];
  Object.assign(r,{clients:[],setState(s){this.state=s},setPatchRate(){},onMessage(k,h){events[k]=h},
    clock:{setInterval(){return {clear(){}}},setTimeout(){}},setSimulationInterval(cb){this.tick=cb},
    broadcast(k,d){out.push([k,d])},broadcastPatch(){}});
  r.onCreate({modeId:'tdm',mapId:'port_s'});
  const cl={sessionId:'one',send(k,d){messages.push([k,structuredClone(d)])}};
  r.onJoin(cl,{},r.onAuth(cl,{protocol:PROTOCOL}));r.clients.push(cl);
  r.state.matchState='playing';r.state.resolvedMapId='port_s';
  r.botSim.step=()=>{};
  const p=r.state.players.get('one'),m=r.getMeta(p.id);
  const send=(type,d={})=>events[type](cl,d);
  if(account)Object.assign(m,{allowedGuns:new Set(['m4a1','lmg','deagle','knife','hammer']),levels:{m4a1:1}});
  if(kit.primaryId==='m870')m.allowedGuns=new Set(['m4a1','m870','deagle','knife','hammer']);
  send('set_loadout',kit);
  const c=m.combat;
  const tick=ms=>{now+=ms;r.tick(20)};
  let id=0;
  function fire(weaponId=p.activeWeaponId){
    send('shoot',{x:p.x,y:p.y,angle:0,weaponId,launchId:++id});return id;
  }
  return {r,p,m,c,send,tick,fire,out,messages,events};
}
import test,{after} from 'node:test';
import {Battle,clean} from '../js/vehicles/simulation.js';
import {meleeWeapons} from '../js/config/melee.js';
import {swing,advanceSwing,sweep} from '../js/shared/melee.js';
import {gunProgress,skinCatalog} from '../js/config/gunData.js';
after(()=>Date.now=original);
test('五种武器的时序、攻击范围、遮挡和成长隔离',()=>{
 for(const w of Object.values(meleeWeapons)){
  const s=swing(w,0);let hits=0;
  function check(_,inside){
   assert(inside(w.meleeRange,0));assert(!inside(w.meleeRange+1,0));assert(!inside(-1,0));
   const run=walls=>sweep(0,0,walls,inside,[{cx:40,cy:0}],v=>v,()=>hits++);
   assert(!run([{x:10,y:-10,w:5,h:20}]));return run([]);
  }
  advanceSwing(s,w.windup/2,check);assert.equal(hits,w.windup?0:1);
  advanceSwing(s,w.windup/2+w.active+.01,check);advanceSwing(s,1,check);
  assert.equal(hits,1);
  const g=gunProgress({weaponStats:{[w.id]:{kills:80,wins:50}}},w.id);
  assert.equal(g.kills,80);assert.equal(g.xp,0);assert.deepEqual(Object.keys(skinCatalog(w.id)),['stock']);
 }
});
test('房间校验配装、切换、前摇、挥击序号和冷却',()=>{
 assert.equal(scene({meleeId:'axe'},true).p.meleeId,'knife');
 const {p,r,c,tick,fire,send}=scene({meleeId:'hammer'},true);
 Object.assign(p,{team:'blue',x:500,y:100,motionFlags:1});
 const t=Object.assign(new p.constructor(),{id:'enemy',team:'red',alive:true,x:540,y:100,hp:100});
 r.state.players.set(t.id,t);
 const hits=[];r.applyDamage=(...a)=>hits.push([a[2],a[8]]);
 const ammo=c.ammo[0];
 fire('axe');assert(!p.swingSeq);
 send('switch_weapon',{slot:3});assert.equal(p.activeWeaponId,'hammer');
 fire('hammer');assert(!p.swingSeq);
 tick(400);p.motionFlags=1;t.x=p.x+40;t.y=p.y;
 fire('hammer');assert.equal(p.swingSeq,1);
 tick(220);assert.equal(hits.length,0);tick(65);tick(20);
 assert.deepEqual(hits,[[96,'hammer']]);
 tick(550);send('switch_weapon',{slot:0});p.motionFlags=1;fire('hammer');assert.equal(p.swingSeq,1);
 tick(300);p.motionFlags=1;fire('hammer');assert.equal(p.swingSeq,2);
 assert.equal(c.slot,0);assert.equal(c.ammo[0],ammo);
});
test('步载联合数字键 6 持锤延迟命中，无子弹或重复伤害',()=>{
 const s=new Battle('runway'),p=s.add('p','甲','blue',{meleeId:'hammer'}),r=s.add('r','乙','red');
 p.x=320;r.x=365;r.immune=0;
 const act=o=>s.input(p,clean({...o,x:365,y:705}));
 act({slot:'key6'});assert.equal(p.slot,'melee');
 for(let i=0;i<25;i++)act({});
 act({fire:true});assert.equal(r.hp,100);assert.equal(p.meleeId,'hammer');
 for(let i=0;i<18;i++)act({});
 const hp=r.hp;assert(hp<100);
 for(let i=0;i<8;i++)act({fire:true});
 assert.equal(r.hp,hp);assert(!s.shots.length);assert(!Object.keys(p).includes('swing'));
});
