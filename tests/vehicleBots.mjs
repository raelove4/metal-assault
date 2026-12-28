import assert from 'node:assert/strict';
import test from 'node:test';
import {Battle,clean,nearby} from '../js/vehicles/simulation.js';
import {gunnerOf} from '../js/vehicles/tactics.js';
import {capture} from '../js/vehicles/snapshot.js';

const bot=(s,id='ai')=>s.add(id,id,'blue',{},true);
function run(s,n){for(let i=0;i<n;i++)s.step()}

test('接管、授权与真人炮手优先',()=>{
 const s=new Battle('runway'),v=s.cars[0],a=bot(s),p=s.add('p','甲','blue');
 s.board(a,v);
 s.input(p,clean({use:true}));
 assert.deepEqual(v.crew,['p','ai']);
 assert.equal(gunnerOf(v,s.people),'p');
 s.input(p,clean({gadget:true}));
 const f=capture(s);
 assert.equal(gunnerOf(f.cars[0],f.people),'ai');
 s.input(p,clean({gadget:true}));
 assert.equal(gunnerOf(v,s.people),'p');
 const q=s.add('q','乙','blue');
 assert.equal(nearby(s,q),v);
 s.board(q,v);
 assert.equal(a.car,-1);
 assert.deepEqual(v.crew,['p','q']);
 assert.equal(gunnerOf(v,s.people),'q');
 s.board(a,v);
 assert.deepEqual(v.crew,['p','q']);
});
test('黑鹰保留舱门火力，真人可替换 Bot',()=>{
 const s=new Battle('runway'),v=s.cars[8],a=bot(s),p=s.add('p','甲','blue');
 s.board(p,v);a.x=v.x;s.bot(a);
 assert.equal(gunnerOf(v,s.people),a.id);
 s.board(s.add('q','乙','blue'),v);
 assert.deepEqual(v.crew.slice(0,3),['p','q','ai']);
});
test('机场脱离机翼并穿过塔台区',()=>{
 const s=new Battle('runway'),v=s.cars[6];s.board(bot(s),v);
 run(s,360);assert.ok(v.x>1650&&v.y<300);
});
test('救护车停驻治疗真人',()=>{
 const s=new Battle('runway'),v=s.cars[10],a=bot(s),p=s.add('p','甲','blue');
 s.board(a,v);p.hp=40;p.x=v.x-122;run(s,60);
 assert.ok(v.active&&p.hp>48);assert.equal(a.job,'停驻补给');
});
test('步兵反甲、坦克装填利用掩体、告警干扰和跳车',()=>{
 const s=new Battle('runway'),v=s.cars[0],a=bot(s),enemy=s.cars[1];
 enemy.x=530;s.board(s.add('e','敌','red'),enemy);
 assert.equal(a.ammo.rpg,0);
 a.avoidUntil=2;assert.equal(s.bot(a).slot,'key3');
 s.input(a,s.bot(a));assert.equal(s.bot(a).slot,'beam');
 s.board(a,v);v.x=a.x=2150;enemy.x=2800;v.cd[0]=1;
 assert.ok(s.bot(a).brake);assert.equal(a.job,'掩体待机');
 v.warning=2;s.step();assert.ok(v.shield>0);
 v.hp=200;assert.ok(s.bot(a).a);
 v.hp=80;s.step();assert.equal(a.car,-1);
});
test('纯载具模式危急时不跳车',()=>{
 const s=new Battle('armor'),p=bot(s),v=s.cars[p.car];v.hp=10;s.step();assert.equal(p.car,v.id);
});
