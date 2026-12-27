import assert from 'node:assert/strict';
import {moveBody, applyGravity, jump, applyImpact, stepLadder} from '../js/shared/movement.js';
const map={width:800,groundY:590,platforms:[],ladders:[]};
const body=()=>({x:104,y:430,w:32,h:72,vx:0,vy:26,dropThroughTimer:0,setStance(){}});
const wall={x:100,y:230,w:40,h:360};
for(const vx of [0,120,-120]){
  const b={...body(),vx};
  moveBody(b,1/60,map,[wall]);
  assert.ok(b.y>=430 && (b.x+b.w<=100 || b.x>=140));
}
for(const hz of [30,60,120]){
  const b={...body(),y:518,vy:0,onGround:true};
  jump(b,false,map,[]);
  let peak=b.y;
  for(let i=0;i<hz;i++){
    if(i<6) applyImpact(b,140,-175,false);
    applyGravity(b,1/hz);moveBody(b,1/hz,map,[]);
    peak=Math.min(b.y,peak);
  }
  assert.ok(518-peak>96 && 518-peak<109);
  assert.ok(b.onGround && b.liftUsed===0);
}
const b={...body(),vy:0};
for(let i=0;i<6;i++)applyImpact(b,140,-175,false);
assert.equal(b.vy,-125);assert.equal(b.vx,320);
applyImpact(b,0,-430,true);assert.equal(b.vy,-400);
applyGravity(b,0.1);applyImpact(b,0,-430,true);assert.equal(b.vy,-242);
map.platforms=[{x:50,y:510,w:200,h:5,type:'oneWay'}];
const c={...body(),vy:920};
moveBody(c,1/20,map,[]);assert.equal(c.y,438);
jump(c,true,map,[]);applyGravity(c,.05);moveBody(c,.05,map,[]);assert.ok(c.y>438);
map.ladders=[wall];
assert.ok(stepLadder(c,{up:true,moveX:0},map,[]));
assert.ok(c.onLadder && c.vy<0);
stepLadder(c,{jump:true,moveX:0},map,[]);assert.ok(!c.onLadder && c.vy===-480);
// 关门时两侧都紧贴障碍，也不应把角色送到门顶。
const trapped=body();
moveBody(trapped,1/60,map,[wall,{...wall,x:60},{...wall,x:140}]);
assert.ok(trapped.y>=430);
