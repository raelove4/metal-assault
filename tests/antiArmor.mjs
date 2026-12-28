import assert from 'node:assert/strict';
import {normalizeLauncher,launcherStats,required} from '../js/config/antiArmor.js';
import {Battle,clean} from '../js/vehicles/simulation.js';
assert.deepEqual(normalizeLauncher({type:'beam',mod:'pack'}),{type:'beam',mod:'stock'});
assert.equal(normalizeLauncher({type:'constructor'}).type,'rpg');
assert.equal(required({type:'seeker',mod:'pack'},{weaponKills:{seeker:4}}).length,0);
assert.equal(required({type:'beam'},{}).length,0);
const s=new Battle('runway'),p=s.add('me','甲','blue',{launcher:{type:'seeker',mod:'optic'}}),v=s.cars[1];
assert.equal(p.ammo.seeker,0);s.input(p,clean({slot:'key4'}));assert.equal(p.ammo.seeker,3);
v.x=960;
s.inputs.set('me',clean({slot:'seeker',x:v.x,y:v.y}));
for(let i=0;i<49;i++)s.step();
assert.equal(p.lock,1);
s.inputs.get('me').fire=true;s.step();assert.equal(p.ammo.seeker,2);
s.walls.push({x:600,y:550,w:40,h:180,hp:300});
s.step();assert.equal(s.shots[0].guide,'');assert.ok(s.events.some(e=>e.kind==='lost'&&e.value==='视线受阻'));
function damage(x,y){
 const before=v.hp;
 s.damage(v,25,{x:v.x+x,y:v.y+y,team:'blue',owner:'me',type:'shell'});
 return before-v.hp;
}
const front=damage(-65,0),side=damage(0,-30),rear=damage(65,0);
assert.ok(front<side&&side<rear);
const b=s.add('b','乙','blue',{launcher:{type:'beam',mod:'brace'}});
assert.equal(b.ammo.beam,0);s.input(b,clean({slot:'key3'}));assert.equal(b.ammo.beam,3);assert.equal(b.tuned.slow,.62);
assert.equal(launcherStats({type:'beam',mod:'servo'}).turn,2.85);
for(const target of [v,s.cars.find(t=>t.type==='apache'&&t.team==='red')]){
 target.shield=2;
 const shot=s.launch(p,'seeker',target.x-250,target.y,0,1,target.id);
 s.projectile(shot);assert.equal(shot.guide,'');
 assert.ok(s.events.some(e=>e.value===(target===v?'烟幕干扰':'热诱弹干扰')));
 target.shield=0;
}
console.log('PASS 反载具配装、锁定、遮挡、装甲方向与干扰');
