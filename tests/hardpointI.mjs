import test from 'node:test';
import assert from 'node:assert/strict';
import {Hardpoint} from '../server/game/hardpoint.js';
import {HARDPOINT} from '../js/config/hardpoint.js';
import {MAPS_DB} from '../js/config/maps.js';
import {BotSimulation} from '../server/game/botSim.js';
import {decideBot,resetBotAI} from '../js/shared/botAI.js';
const port=MAPS_DB.port_s;
const player=team=>({id:team,team,x:1087,y:544,hp:100,alive:true,stance:'stand',isBot:true,
 participant:true,spectator:false,invincible:false,invulnUntil:0,rollUntil:0});
function game(team,roll){
 const g=new Hardpoint(port,HARDPOINT,n=>n===100?roll:0);
 g.start([player(team)]);
 return g;
}
for(const team of ['red','blue'])test(team+' 领先，双向分档概率、预告锁定及跨帧换点',()=>{
 for(const [gap,threshold] of [[0,0],[19,0],[20,58],[39,58],[40,65],[50,65]]){
  for(const roll of [0,57,58,64,65,99]){
   const g=game(team,roll);
   if(gap<50)g.advance(gap*1000,[]);g.advance(49999);assert.equal(g.view().next,null);
   g.advance(50000,[player(team)]);
   const next=threshold===0?'B':(team==='red')===(roll<threshold)?'B':'D';
   assert.equal(g.view().next,next,JSON.stringify({gap,roll,s:g.scores,n:g.view().next}));
   g.advance(59999);assert.equal(g.view().next,next,JSON.stringify({gap,roll,s:g.scores,n:g.view().next}));
   g.advance(60000,[]);assert.equal(g.current,next);
  }
 }
 for(const roll of [69,70]){
  const g=game(team,roll);g.advance(120000);
  assert.equal(g.scores[team],60);
  const next=(team==='red')===(roll<70)?'E':'F';
  assert.equal(g.current,next);g.advance(180000);assert.equal(g.current,next==='E'?'F':'E');
  g.advance(240000);assert.equal(g.current,'C');
 }
});
test('三图所有路线五点不重复，首尾中央，两翼各一次',()=>{
 for(const id of ['port_s','maginot_s','memory_forest']){
  const map=MAPS_DB[id];
  for(const {sequence:s} of map.hardpointRoutes){
   assert.equal(new Set(s).size,5);assert.equal(s.length,5);
   assert.deepEqual([s[0],s[4]].sort(),['A','C']);assert.deepEqual(s.slice(2,4).sort(),['E','F']);
  }
 }
});
function fixture(difficulty='veteran'){
 const sim=new BotSimulation(),p=player('blue');
 sim.initForMatch('port_s',new Map([[p.id,p]]));
 const b=sim.bots.get(p.id);Object.assign(b,{alive:true,x:800,y:544,hp:100,difficulty,aiTargetSeed:0});
 b.weapon={...b.weapon,explosive:false,isMelee:false};
 const enemy={id:'r',team:'red',alive:true,x:1000,cx:1013,cy:b.cy};
 const smoke={x:935,y:b.cy,r:116,kind:'smoke'};
 const ctx={matchState:'playing',currentModeId:'hardpoint',fighters:[enemy],objectiveMove:{moveX:-1},fields:[smoke]};
 const clear=(x,y,a,d)=>({x:x+d*Math.cos(a),y:y+d*Math.sin(a)});
 const step=(cast=clear)=>decideBot(b,.033,ctx,port,cast);
 return {b,ctx,step,smoke,enemy};
}
for(const level of ['normal','veteran'])test(level+' 主动试射、停火、近战辨认、受击反向短射及重生清理',()=>{
 const {b,ctx,step,smoke,enemy}=fixture(level);
 ctx.fighters=[];
 assert(!step().shoot);
 const frames=Array.from({length:30},()=>step());
 assert(frames[4].shoot&&!frames.at(-1).shoot);
 smoke.x=b.cx;
 b.smokePause=0;b.smokeHit={side:-1,left:.55};
 const fire=Array.from({length:6},()=>step()).at(-1);
 assert(fire.shoot&&Math.cos(fire.aimAngle)<0);
 ctx.fighters=[enemy];enemy.cx=b.cx+44;
 const close=step();assert(close.shoot&&Math.cos(close.aimAngle)>0);
 resetBotAI(b);assert(!b.smokeHit&&!b.smokeSeen&&!b.smokeAge);
});
test('只向旧视野试射，隔墙、致盲、爆炸武器及散烟后停止盲射',()=>{
 const {b,ctx,step,smoke,enemy}=fixture();
 ctx.fields=[];enemy.cy-=80;step();ctx.fields=[smoke];enemy.cy+=180;
 const shot=Array.from({length:5},()=>step()).at(-1);
 assert(shot.shoot&&shot.aimAngle<-.18);
 for(let i=0;i<10;i++)assert(!step((x,y)=>({x,y})).shoot);
 ctx.fields.push({kind:'flash',age:0,targets:[b.id]});
 for(let i=0;i<12;i++)assert(!step().shoot);
 ctx.fields.pop();b.weapon={...b.weapon,explosive:true};
 for(let i=0;i<10;i++)assert(!step().shoot);
 b.weapon.explosive=false;ctx.fields=[];ctx.fighters=[];assert(!step().shoot);
});
test('房间直击仅传方向、爆炸不触发，军备试射带限制',async()=>{
 const {MatchRoom}=await import('../server/rooms/MatchRoom.js');
 const {b,ctx,step,smoke}=fixture();
 step();smoke.x=b.cx;b.stageAI=true;b.smokePause=1;
 const meta={assistTimers:new Map(),invulnUntil:0,rollUntil:0,blastResist:0};
 const room={state:{matchState:'playing'},getMeta:()=>meta,broadcast(){},botSim:{bots:new Map([[b.id,b]])}};
 const victim={...player('blue'),ap:0},attacker={...player('red'),x:540};
 const hit=blast=>MatchRoom.prototype.applyDamage.call(room,attacker,victim,10,'test',false,1,blast);
 hit(true);assert(!b.smokeHit);
 hit(false);assert.deepEqual(b.smokeHit,{side:-1,left:.55});assert.equal(b.smokePause,0);
 ctx.fighters=[];attacker.x=1500;
 const shot=Array.from({length:5},()=>step()).at(-1);
 assert(shot.smokeProbe&&shot.shoot&&Math.cos(shot.aimAngle)<0);
});
