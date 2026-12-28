import {verifyCourse} from '../server/services/vehicleRules.js';
import {record} from '../js/vehicles/drillLog.js';
let log=[];
import assert from 'node:assert/strict';
import {Battle,clean,nearby} from '../js/vehicles/simulation.js';
import {vehicles,arms} from '../js/config/vehicles.js';
let s,p;
function act(n,u={}){
 const input=clean(u);s.inputs.set('me',input);
 for(let j=0;j<n;j++){if(s.course)record(log,input);s.step()}
}
function begin(i){log=[];s=new Battle('drill',i);p=s.people.me;act(1,{use:true})}
function check(k){
 const c=s.course;
 assert(k?c.step===k:c.done,JSON.stringify([c,p.x,p.y,p.car,s.cars.map(v=>[v.type,v.x,v.y,v.hp]),s.shots.map(b=>[b.type,b.x,b.y,b.guide])]));
}
function drive(x){for(let i=0;i<600&&p.x<x;i++)act(1,{d:true});act(28)}
function board(type){
 for(let i=0;i<300&&nearby(s,p)?.type!==type;i++)act(1,{d:true});
 act(1,{use:true});
}
begin(0);drive(594);check(3);act(55,{fire:true,x:750,y:675});act(46,{alt:true,x:810,y:702});check(4);
act(1,{use:true});board('jeep');drive(s.course.line+8);check(6);act(1,{use:true});board('apc');
act(60,{fire:true,x:s.cars.at(-1).x,y:360});check();
assert.ok(await verifyCourse(0,log));assert.ok(s.course.hits>=3&&s.course.hits<=s.course.rounds);
begin(1);act(107,{w:true});act(25);check(2);drive(613);check(3);
act(93,{fire:true,x:1040,y:255});act(75,{alt:true,x:1110,y:699});check(4);
drive(1220);act(1,{use:true});check(5);act(225);board('hawk');act(110,{w:true});drive(1755);act(1,{use:true});check();
assert.ok(await verifyCourse(1,log));
begin(2);act(220,{fire:true,x:465,y:438});check(3);act(1,{use:true});check();
assert.ok(await verifyCourse(2,log));
begin(3);drive(830);act(390);check();
assert.ok(await verifyCourse(3,log));assert.equal(s.course.rounds,0);
begin(2);act(220,{fire:true,x:465,y:438});act(250);assert.ok(s.course.failed);assert.equal(await verifyCourse(2,log),false);
begin(4);act(1,{slot:'key3'});check(2);
for(let i=0;i<300&&s.course.step===2;i++)act(1,{fire:i===0,alt:true,x:s.cars[0].x,y:s.cars[0].y});
check(3);act(Math.ceil((p.depots[0]-s.time)*60));act(1,{slot:'key4'});
for(let i=0;i<330&&s.course.step===4;i++)act(1,{fire:i===136,x:s.cars[1].x,y:s.cars[1].y});
check(5);act(1,{use:true});check(6);act(116);act(60,{flare:true});check();
assert.ok(await verifyCourse(4,log));
s=new Battle('runway');p=s.add('me','甲','blue');const buddy=s.add('mate','乙','blue');
const v=s.cars.find(c=>c.type==='hawk');s.board(p,v);s.board(buddy,v);assert.deepEqual(v.crew.slice(0,2),['me','mate']);
act(1,{seat:true});assert.equal(v.crew[2],'me');
s.damage(v,9999,{type:'shell',team:'red',owner:'red'});assert(!p.hp&&!buddy.hp);
act(60*(v.respawn+1));assert.equal(s.cars[v.id].hp,vehicles.hawk.hp);
p.ammo.beam=1;act(1,{slot:'beam',fire:true,alt:true,x:1150,y:260});assert.equal(s.shots[0].guide,'beam');
act(1);assert.equal(s.shots[0].guide,'');act(1,{alt:true});assert.equal(s.shots[0].guide,'');
console.log('PASS 五科训练、座位、摧毁与刷新、驾束中断');
// 遮挡后永久失锁，保留原有速度方向。
s=new Battle('runway');p=s.add('me','甲','blue');
const t=s.cars.find(v=>v.team==='red');
const missile=s.launch(p,'seeker',2120,690,0,1,t.id);
s.step();assert.equal(missile.guide,'');
s.walls[0].hp=0;s.step();assert.equal(missile.guide,'');
const parked=s.cars[0];parked.x+=200;parked.idle=49;s.step();
assert.equal(parked.hp,0);assert.equal(parked.tick,parked.respawn);

const {trainingSkins,skinId}=await import('../js/config/vehicleSkins.js');
for(const records of [undefined,[],[true,true,false,true,true],{1:true,4:true}]){
 assert.equal(skinId('tank','laureate',trainingSkins(records)),'stock');
}
for(const type of Object.keys(vehicles)){
 assert.equal(skinId(type,'laureate',trainingSkins({0:true,1:true,2:true,3:true,4:true})),'laureate');
}
console.log('PASS 五科首通涂装授权及未通过回退');
