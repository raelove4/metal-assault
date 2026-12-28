import assert from 'node:assert/strict';
import {Battle,clean} from '../js/vehicles/simulation.js';
import {vehicles as V,ground,rules} from '../js/config/vehicles.js';
import {contacts,advance,slew,wheelTravel} from '../js/vehicles/physics.js';

function setup(type='tank',x=250){
 const s=new Battle('runway');
 s.cars=[];
 const p=s.add('pilot','驾驶','blue');
 const v=s.spawn({x,y:ground(s.map,x)-V[type].h/2,type,team:'blue',respawn:12});
 s.board(p,v);
 function act(n,input){
  s.inputs.set(p.id,clean({x:x+1000,y:674,...input}));
  while(n-->0)s.step();
 }
 return {s,p,v,act};
}
for(const type of ['tank','jeep','apc','medic']){
 const {s,v,act}=setup(type);
 act(1,{d:true});assert(v.vx>0&&v.vx<V[type].speed*.5);
 act(70,{d:true});const full=v.vx;
 act(4,{});const roll=v.vx;assert(roll>0);
 v.vx=full;act(4,{brake:true,d:true});assert(v.vx<roll);
 act(60,{a:true});assert(v.vx<0&&-v.vx<full);
 const hill=setup(type,1620);
 let uphill=false,downhill=false,travel=0;
 for(let i=0;i<370;i++){
  const before=hill.v.y;hill.act(1,{d:true});
  const t=hill.v;
  assert(Math.abs(t.y-before)<3);assert.equal(t.vy,0);
  uphill||=t.tilt<-.2;downhill||=t.tilt>.2;
  travel=Math.max(travel,Math.abs(wheelTravel(t,28)));
 }
 assert(uphill&&downhill&&travel>0&&travel<=4,type);
}
{
 const {s,p,v,act}=setup();
 act(1,{fire:true,x:10});assert(v.turning&&!s.shots.length);
 act(42,{fire:true,x:10});assert(!v.turning&&s.shots[0].vx<0);
 const other=s.spawn({type:'jeep',team:'red',x:367,y:702,respawn:12});
 v.vx=112;contacts(s);assert(other.x>367&&other.vx>0&&v.vx>0);
 assert(other.x-v.x>=118-.001);
 assert.equal(other.vy,0);
 const wall=s.walls[0];v.x=wall.x-65;other.x=wall.x+wall.w+52;
 act(120,{d:true});assert(v.x<=wall.x-66+.001);
}
{
 const {s,p,v,act}=setup();
 const friend=s.add('mate','友','blue'),enemy=s.add('foe','敌','red');
 for(const person of [friend,enemy]){person.x=321;person.immune=0}
 v.vx=116;act(1,{d:true});assert.equal(friend.hp,100);
 assert.equal(enemy.hp,0);assert.equal(p.score,1);
}
{
 const {s,v,act}=setup('gun');
 act(120,{d:true});assert.equal(v.x,250);
}
for(const type of ['apache','hawk']){
 const {s,v,p,act}=setup(type,832); // 机翼覆盖旧测试点，改用停机坪;
 act(260,{w:true});assert.equal(v.y,rules.ceiling);
 act(30,{d:true,s:true});assert(v.vx>0&&v.vy>0&&v.tilt>0);
 act(25,{brake:true});assert.equal(v.vx,0);assert.equal(v.vy,0);
 const y=v.y;act(30,{});assert.equal(y,v.y);
 act(1,{use:true});assert(p.chute);
 act(30,{});assert.equal(p.canopy,1);
 for(let i=0;i<380&&!p.grounded;i++)act(1,{});
 assert(p.grounded&&p.landing>0&&!p.chute);
 const deck=setup(type,575);deck.act(190,{w:true});
 assert(deck.v.y>=494+17+V[type].h/2);
}
console.log('PASS 加速、倒车、急刹、悬挂、转向限速、推挤、墙体、碾压、悬停及空降');

const {artillery}=await import('../js/vehicles/simulation.js');
const {arms,gunSocket}=await import('../js/config/vehicles.js');
const gun={type:'gun',x:1700,y:700},origin=gunSocket(gun);
for(const dx of [-360,360,1450]){
 const x=gun.x+dx,y=245,a=artillery(gun,x,y),r=arms.howitzer.speed*a.power*a.time;
 assert(a.valid);
 assert(Math.abs(gun.x+origin.x+r*Math.cos(a.angle)-x)<.001);
 assert(Math.abs(gun.y+origin.y+r*Math.sin(a.angle)+arms.howitzer.gravity*a.time**2/2-y)<.001);
}
const sim=new Battle('runway'),pilot=sim.add('p','P','blue');
sim.cars=[];sim.walls=[];
sim.map={...sim.map,decks:[{x:202,y:275,w:60,h:60}]};
const fire=type=>sim.launch(pilot,type,200,300,0);
assert.equal(sim.projectile(fire('mg')),false);
const shell=fire('howitzer');
assert.equal(shell.life,arms.howitzer.lifetime);
assert.equal(sim.projectile(shell),true);
sim.walls=[{x:220,y:275,w:18,h:60,hp:300}];
assert.equal(sim.projectile(shell),false);
sim.walls=[];
const expiring=fire('howitzer');
expiring.age=expiring.life-.001;
assert.equal(sim.projectile(expiring),false);
assert(Math.abs(expiring.x-201.07)<.001);
console.log('PASS 榴弹双向准星、跨平台、撞墙、寿命与末帧截断');
