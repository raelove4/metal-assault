import test from 'node:test';
import assert from 'node:assert/strict';
import {assistAngle,restoreTouch,movement,stick} from '../js/core/touch.js';
import {layout} from '../js/ui/touchPad.js';
test('touch dead zone, full circle, independent jump and aircraft lift',()=>{
 assert.equal(stick(1,1,20).angle,null);
 for(let i=-180;i<=180;i++){
  const a=i*Math.PI/180,v=stick(80*Math.cos(a),80*Math.sin(a),40);
  assert(Math.abs(a-v.angle)<1e-8);assert.equal(v.len,1);
 }
 const v=stick(40,-40,20);
 assert.deepEqual(movement(v,'ladder'),['KeyD','Climb']);
 assert.deepEqual(movement(v,true),['KeyD','KeyW']);
 assert.deepEqual(movement(v,false),['KeyD']);
});
test('touch options clamp malformed saved values',()=>{
 assert.deepEqual(restoreTouch({assist:'yes',mode:null,scale:200,opacity:-1,positions:{'foot:move':[200,-1],'bad!':[0,0],'car:a':[null,2]}}),
 {assist:false,dragFire:false,mode:'auto',scale:125,opacity:30,positions:{'foot:move':[100,0]}});
});
test('role actions and map isolation',()=>{
 const ids=c=>layout(c).map(r=>r[0]);
 assert.deepEqual(ids({map:true}),['KeyM']);
 assert(!ids({car:true,seat:true}).includes('Mouse0'));
 assert(!ids({car:true,gun:true}).includes('move'));
 assert(!ids({training:true}).includes('Tab'));
 for(const k of ['KeyC','KeyE','move','Mouse0','Mouse2','KeyF','Space','radio'])assert(ids({car:true,gun:true,move:true,seat:true,exit:true,alt:'火箭',defense:'热诱',brake:true,radio:true}).includes(k));
 assert(!ids({}).includes('KeyE'));assert(ids({use:'登乘'}).includes('KeyE'));
 assert(!ids({dead:true}).includes('KeyG'));
});
test('assist limited by visibility, team, geometry, status and correction cap',()=>{
 const player={alive:true,id:1,cx:0,cy:0,team:1},f={alive:true,cx:100,cy:10,team:2};
 const check=(mods={},fields=[],view=true,x=101)=>assistAngle(0,{player,fields,fighters:[player,{...f,...mods}]},()=>({x,y:0}),()=>view);
 assert(Math.abs(check()-Math.PI/120)<1e-12);
 for(const m of [{team:1},{alive:false},{invulnTimer:2},{disconnected:true},{cx:500},{cy:15}])assert.equal(check(m),0);
 assert.equal(check({},[],false),0);assert.equal(check({},[],true,30),0);
 assert.equal(check({},[{kind:'smoke',x:50,y:5,r:10}]),0);
 assert.equal(check({},[{kind:'flash',targets:[1],age:0}]),0);
 player.isAimingGrenade=true;assert.equal(check(),0);
});
