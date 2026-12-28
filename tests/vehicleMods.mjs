import assert from 'node:assert/strict';
import {vehicles as V,arms} from '../js/config/vehicles.js';
import {spec,normalize,stock,measures,slots,options,replace} from '../js/config/vehicleMods.js';
import {Battle,clean} from '../js/vehicles/simulation.js';
import {capture} from '../js/vehicles/snapshot.js';
import {drawArmor} from '../js/vehicles/armor.js';
import {advance} from '../js/vehicles/physics.js';
const noop=()=>{};
function model(type,fit){
 const coords=[];
 const c={beginPath:noop,moveTo:noop,lineTo:(x,y)=>coords.push(x,y),closePath:noop,fill:noop,save:noop,restore:noop,translate:noop,rotate:noop,scale:noop};
 drawArmor(c,{x:0,y:0,type,team:'blue',skin:'tundra',fit,tilt:0,aim:0});
 assert.ok(coords.every(Number.isFinite));return coords;
}
for(const type of Object.keys(V)){
 const base=model(type,stock),rows=measures({type});
 for(const bad of [null,3,'00001 ',{},[],{speed:999},'0a000','222222'])assert.equal(normalize(type,bad),stock);
 slots(type).forEach((slot,i)=>{
  if(!slot)return;
  assert.equal(options(type,i).length,3);
  for(const n of [1,2]){
   const fit=replace(stock,i,n);
   assert.notDeepEqual(model(type,fit),base);
   const diff=measures({type,fit}).map((r,j)=>(r[1]-rows[j][1])*r[3]);
   assert.ok(diff.some(x=>x>0)&&diff.some(x=>x<0),type+fit);
  }
 });
}
assert.equal(normalize('gun','11111'),'10100');
const s=new Battle('runway'),a=s.add('a','甲','blue'),b=s.add('b','乙','blue'),tank=s.cars[0];
s.setMods(a,{tank:'12121',medic:'20000'});s.setMods(b,{tank:'21212'});
s.board(a,tank);s.board(b,tank);
assert.equal(tank.fit,'12121');assert.equal(capture(s).people.a.modsByCar,undefined);
const d=spec(tank);
s.input(a,clean({flare:true}));assert.equal(tank.shield,3);
s.input(b,clean({x:1100,y:677,fire:true}));
const shot=s.shots[0];
assert.equal(shot.payload,arms.shell.dmg*1.18);assert.equal(tank.cd[0],d.weapons[0].cd);
s.input(b,clean({x:1100,y:677,alt:true}));
assert.equal(s.shots[1].payload,arms.mg.dmg*.81);
tank.hp=313;s.leave(a,true);assert.equal(tank.fit,'21212');
assert.equal(tank.hp,313);assert.equal(tank.cd[0],d.weapons[0].cd);
assert.equal(shot.payload,d.weapons[0].dmg);
const other=s.cars[1];shot.x=other.x;shot.y=other.y;
s.impact(shot,other);assert.ok(Math.abs(other.hp-(780-shot.payload*2.25*(1-.88*.13)))<1e-6);
const m=s.cars[10];s.board(a,m);b.hp=55;s.leave(b,true);b.x=m.x-190;b.y=m.y;
s.finishMove(m);assert.ok(b.hp>55);assert.equal(m.tick,3.8);
m.drive=1;for(let j=0;j<60;j++)advance(s,m,1/60);
assert.ok(m.vx>0);
const lesson=new Battle('drill',0);lesson.setMods(lesson.people.me,{tank:'12121'});lesson.board(lesson.people.me,lesson.cars[0]);
assert.equal(lesson.cars[0].fit,stock);
console.log('PASS 车型挂点、试装增减、外观板件、参数过滤、炮手、换座、在途弹、支援与训练隔离');
