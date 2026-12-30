// 有限输入搜索。以实际共享步战物理逐帧走到可站立范围，不用传送、穿墙或预设路线。
import assert from 'node:assert/strict';
import {MAPS_DB} from '../js/config/maps.js';
import {hardpointMaps} from '../js/config/objectiveZones.js';
import {compileHardpoint} from '../js/shared/hardpoint.js';
import {insideZone} from '../js/shared/objectiveZones.js';
import {bodyOf,drive} from '../js/shared/footMotion.js';
import {GAMEPLAY_CONFIG as cfg} from '../js/config/gameplay.js';
const gear={mods:{moveMult:1,stealthMoveMult:1},weapon:{},armor:{}};
const dt=.033,door=cfg.interactables.door;
function walk(map,spawn,zones){
 const base=map.platforms.filter(p=>p.type==='solid'),times=new Map(),seen=new Set();
 const start=bodyOf({...spawn,vx:0,vy:0,stance:'stand',motionFlags:4});
 const queue=[{body:start,frame:0,doors:map.doors.map(d=>({...d,open:0,hold:0}))}];
 for(let n=0;n<queue.length&&times.size<zones.size;n++){
  const {body,frame,doors}=queue[n];
  if(frame>480)break;
  const ladder=map.ladders.some(l=>Math.abs(l.x+15-body.x-13)<90);
  for(const moveX of [-1,0,1])for(const act of ['walk','jump','up','down']){
   if(act==='jump'&&(!body.onGround||!moveX)||act==='up'&&!ladder||act==='down'&&!ladder&&!body.onGround)continue;
   const b={...body},ds=doors.map(d=>({...d})),input={moveX,up:act==='up',down:act==='down',jump:act==='jump'||act==='down'};
   for(let i=1;i<=6;i++){
    const solids=base.slice();
    for(const d of ds){
      const near=Math.abs(b.x+13-d.x-d.w/2)<door.triggerDist&&b.y+b.h>d.y&&b.y<d.y+d.h;
      d.hold=near?door.holdTime:Math.max(0,d.hold-dt);
      d.open=Math.min(1,Math.max(0,d.open+dt*(d.hold?door.openSpeed:-door.closeSpeed)));
      const h=d.h*(1-d.open);
      if(h>8)solids.push({...d,h});
    }
    drive(b,input,dt,map,solids,gear);input.jump=false;
    if(b.onGround)for(const [id,z] of zones)if(!times.has(id)&&insideZone(z,b))times.set(id,(frame+i)*dt);
   }
   const key=[Math.round(b.x/18),Math.round(b.y/20),Math.sign(b.vx),Math.round(b.vy/220),+b.onLadder,+b.onGround,b.h].join();
   if(!seen.has(key)){seen.add(key);queue.push({body:b,frame:frame+6,doors:ds})}
  }
 }
 return [...zones.keys()].map(id=>times.get(id));
}
for(const id of hardpointMaps){
 const map=MAPS_DB[id],{zones}=compileHardpoint(map);
 for(const team of ['blue','red']){
  const results=map.spawns[team].map(sp=>walk(map,sp,zones));
  console.log(id,team,JSON.stringify(results));
  assert(results.flat().every(Number.isFinite));
 }
}
// 从各热点中心的最高合法支撑面出发，覆盖每套路线的有向转移边。
for(const id of hardpointMaps){
 const map=MAPS_DB[id],{zones,routes}=compileHardpoint(map);
 for(const [from,z] of zones){
  const destinations=new Map();
  for(const r of routes){
   const i=r.sequence.indexOf(from);
   if(i<0)continue;
   const next=r.sequence[(i+1)%r.sequence.length];
   destinations.set(next,zones.get(next));
  }
  const x=z.parts[0].x+z.parts[0].w/2;
  const y=Math.min(...z.parts.filter(p=>p.spans.some(s=>x>=s.left&&x<s.end)).map(p=>p.bottom));
  const spawn={x:x-cfg.fighter.width/2,y:y-cfg.fighter.height.stand,stance:'stand'};
  assert(insideZone(z,spawn));
  const times=walk(map,spawn,destinations);
  console.log('transfer',id,from,[...destinations.keys()].join(''),JSON.stringify(times));
  assert(times.every(Number.isFinite));
 }
}
