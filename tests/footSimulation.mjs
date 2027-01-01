// 固定输入及随机源，使用真实地图、房间消息、移动、射击及伤害逻辑。
import assert from 'node:assert/strict';
import {MatchRoom} from '../server/rooms/MatchRoom.js';
import {simulate,respawn} from '../server/game/footSimulation.js';
import {GAME_MODES} from '../js/config/modes.js';
import {getMapData} from '../js/config/maps.js';
import {PROTOCOL} from '../js/shared/version.js';
import {reconcile} from '../js/shared/footMotion.js';

const clock=Date.now,random=Math.random;
let now=100000;
Date.now=()=>now;
function scene(map='port_s',kit={}){
  const r=Object.create(MatchRoom.prototype),events={},out=[];
  Object.assign(r,{clients:[],setState(s){this.state=s},setPatchRate(){},onMessage(k,h){events[k]=h},
    clock:{setInterval(){return {clear(){}}},setTimeout(){}},setSimulationInterval(){},
    broadcast(k,d){out.push([k,d])},broadcastPatch(){}});
  r.onCreate({modeId:'tdm',mapId:map});
  const cl={sessionId:'sender',send(){}};
  r.onJoin(cl,{},r.onAuth(cl,{protocol:PROTOCOL}));r.clients.push(cl);
  r.state.matchState='playing';r.state.resolvedMapId=map;
  const p=r.state.players.get('sender'),m=r.getMeta(p.id);
  Object.assign(p,{x:65,y:544});
  const send=(k,d)=>events[k](cl,d);
  // 穿透与爆炸用例显式赋予对应测试枪，新游客的缺省授权不含这些枪。
  if(kit.primaryId)m.allowedGuns.add(kit.primaryId);
  send('set_loadout',kit);
  if(kit.primaryId)assert.equal(p.activeWeaponId,kit.primaryId);
  function enemy(x,y=544){
    r.spawnBot('red');const v=[...r.state.players.values()].at(-1);
    return Object.assign(v,{x,y,team:'red',alive:true,ap:0,hp:100});
  }
  function step(n=1){
    for(let j=0;j<n;j++){now+=33;simulate(r,.033,now)}
  }
  let seq=0;
  function move(moveX=0,d={}){send('sync',{seq:++seq,moveX,angle:0,...d})}
  function shoot(angle=0){
    send('shoot',{launchId:++seq,weaponId:p.activeWeaponId,x:1800,y:25,angle,isHeadshot:true});
  }
  return {r,p,m,events,out,send,enemy,step,move,shoot};
}
try{
 Math.random=()=>.5;
 {
   const {r,p,m,events,send,step,move}=scene();
   for(const k of ['hit','blast','barrel_hit','shield_hit'])assert(!events[k]);
   move(1,{x:1700,y:-300,vx:9999,stance:'prone',motionFlags:255,castPose:200});
   for(let j=0;j<100;j++)send('sync',{seq:1,moveX:-1,angle:0});
   send('sync',{seq:99,moveX:9,angle:NaN});
   assert.equal(p.x,65);step();assert(p.x>65&&p.x<70);assert.equal(p.inputAck,1);
   assert.equal(p.stance,'stand');assert.equal(p.castPose,0);
   step(15);const stopped=p.x;step(10);assert.equal(p.x,stopped);assert.equal(p.vx,0);
   move(0,{down:true});step();assert.equal(p.stance,'crouch');assert.equal(p.y+32,590);
   move(0,{prone:true});step();assert.equal(p.stance,'prone');
   move();step();move(0,{jump:true});move();step();assert(p.vy<0);
   step(30);assert.equal(p.y,544);
   for(let i=0;i<9;i++){move(1);step(5)}
   assert.equal(p.x,234,'实体箱体限制位移');
   const f={...p,x:1000,h:46,history:[{seq:p.inputAck,dt:.01}]};
   reconcile(f,p,getMapData('port_s'),[]);assert.equal(f.x,p.x);
   Object.assign(p,{x:760,y:544});respawn(p,m);move(0,{up:true});step(4);
   assert(p.y<544&&p.motionFlags&2);
   Object.assign(p,{x:365,y:480});respawn(p,m);move(0,{down:true,jump:true});step(4);
   assert(p.y+32>526);
   Object.assign(p,{x:735,y:544});respawn(p,m);
   for(let i=0;i<7;i++){move(1);step(5)}
   assert(p.x>870,'自动门允许正常通过');
   r.beginCountdown(1);assert.equal(r.floor,null);
 }
 {
   const {p,enemy,out,shoot,step,r}=scene();
   const v=enemy(300);
   shoot();assert.equal(out.find(x=>x[0]==='shoot')[1].x,114);
   step(10);assert.equal(v.hp,100,'实体掩体遮挡');
   assert.equal(r.floor.bullets.length,0);
   v.x=210;shoot();step();assert.equal(v.hp,100,'有限弹速');step(5);
   assert.equal(v.hp,89);assert.equal(out.find(x=>x[0]==='damage_result')[1].isHeadshot,false);
   v.y=557;shoot();step(6);assert.equal(v.hp,74.7);
   v.y=544;shoot();p.alive=false;step(6);assert.equal(v.hp,63.7);
 }
 {
   const {r,p,enemy,shoot,step}=scene('port_s',{primaryId:'awp'});
   const a=enemy(160),b=enemy(212);shoot();step(8);
   assert.equal(a.hp,20);assert.equal(b.hp,20);
   assert.equal(r.floor.bullets.length,0);
   p.y=100;p.x=100;r.getMeta(p.id).body=null;
   const far=enemy(1800,100);step(40);shoot();step(60);assert.equal(far.hp,100);
 }
 {
   const {r,p,enemy,shoot,step,out}=scene('port_s',{primaryId:'rpg'});
   const v=enemy(220);shoot();step(17);
   const blasts=out.filter(e=>e[0]==='detonate');
   assert.equal(blasts.length,1);assert.equal(blasts[0][1].x,220);
   assert.equal(v.hp,0);assert.equal(p.kills,1);
 }
 for(const kind of ['frag','smoke','flash','fire']){
   const {r,p,m,send,step,out}=scene('port_s',{throwableId:kind});
   send('grenade',{angle:-Math.PI/2,launchId:1,x:1600,y:10,vx:10000,vy:10000});
   const g=r.floor.grenades[0];assert.equal(g.x,p.x+13);assert(Math.abs(g.vx)<.001);
   step(60);assert.equal(r.floor.grenades.length,0);
   if(kind==='frag')assert.equal(out.filter(x=>x[0]==='detonate').length,1);
   else assert.equal(r.fields[0].kind,kind);
   assert.equal(m.combat.grenades,1);
 }
 for(const map of GAME_MODES.tdm.mapPool){
   const {p,m,move,step,shoot,r}=scene(map);
   const data=getMapData(map);Object.assign(p,data.spawns.blue[0]);
   for(let i=0;i<80;i++){
     move(i%24<14?1:-1,{jump:i%12===1,down:i%11===4});
     if(i%6===0)shoot();
     step(3);
     assert([p.x,p.y,p.vx,p.vy].every(Number.isFinite));
     assert(p.x>=0&&p.x+26<=data.width&&p.y>=36&&p.y+m.body.h<=data.groundY+.01);
   }
   assert(r.floor.bullets.length<5);
 }
 console.log('PASS 八图步战模拟、输入序号与超时、姿态、梯子、平台、自动门、遮挡、有限弹速、穿透、爆头、在途弹、RPG 和四类投掷物');
}finally{Date.now=clock;Math.random=random}
