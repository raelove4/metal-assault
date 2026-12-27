import assert from 'node:assert/strict';
import {Battle,atDepot,clean} from '../js/vehicles/simulation.js';
import {vehicles as V,ground} from '../js/config/vehicles.js';
for(const id of ['runway','bridge','armor']){
 const s=new Battle(id);
 for(const v of s.cars){
  const d=V[v.type];
  assert.ok(!s.blocked(v.x,v.y,d.w/2,d.h/2),id+v.type);
  assert.ok(Math.abs(ground(s.map,v.x)-v.y-d.h/2)<.01);
  if(d.air)assert.ok(!s.map.decks.some(a=>a.x<v.x+d.w/2&&a.x+a.w>v.x-d.w/2),id+v.type+' 起飞净空');
 }
 for(const a of s.map.caches){
  assert.ok(atDepot(s.map,{x:a.x,y:a.y-23}));
  assert.ok(!atDepot(s.map,{x:a.x,y:a.y-100}));
  const d=s.map.decks.find(d=>d.y===a.y&&d.x<a.x&&a.x<d.x+d.w);
  const p=s.add('me','登梯','blue');p.x=d.ladder;
  s.inputs.set(p.id,clean({w:true}));
  for(let i=0;i<105;i++)s.step();
  assert.ok(Math.abs(p.y+23-d.y)<5,id+' 梯子');
  s.remove(p.id);
 }
 const barrel=s.walls.find(a=>a.kind==='fuel');
 const x=barrel.x+19,y=barrel.y+28;
 assert.ok(s.blocked(x,y));
 const other={...barrel,x:barrel.x+49};
 s.walls.push(other);
 s.impact({type:'rifle',dmg:50,x,y,team:'blue',owner:'tester'},barrel);
 assert.ok(!s.blocked(x,y)&&!other.hp);
 assert.equal(s.events.filter(e=>e.kind==='break'&&e.value==='fuel').length,2);
 assert.equal(s.events.filter(e=>e.kind==='boom'&&e.value===154).length,2);
 assert.ok(new Battle(id).walls.find(a=>a.kind==='fuel').hp);
}
console.log('PASS 三图出生点、起飞、爬梯、补给与连爆清理');
