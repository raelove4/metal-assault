import {meleeWeapons} from '../config/melee.js';
import {obscured,blinded} from '../shared/tactical.js';
import {vehicles as V,arms as A,rules,ground} from '../config/vehicles.js';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const ahead=(u,dx,tolerance=20)=>{
 u.a=dx < -tolerance;u.d=dx>tolerance;
};
const alive=a=>a.hp>0&&!a.waiting;
const human=a=>a&&!a.bot&&!a.offline;
const nearest=(items,score)=>{
 let best,low=Infinity;
 for(const a of items){const n=score(a);if(n<low){best=a;low=n}}
 return best;
};
export function gunnerOf(v,people){
 const driver=people[v.crew[0]],gunner=people[v.crew[1]],door=V[v.type].door;
 if(gunner&&!gunner.offline&&(door||!gunner.bot||!human(driver)||v.assist))return gunner.id;
 return door?'':v.crew[0];
}
export function available(s,p,v){
 return v.crew.includes('')||(!p.bot&&v.crew.some(id=>s.people[id]?.bot));
}
function roadBlock(s,v,dest){
 const dir=Math.sign(dest-v.x);
 return nearest(s.walls.filter(w=>w.hp&&w.y+w.h>620&&
   (w.x+w.w/2-v.x)*dir>0&&(w.x+w.w/2-dest)*dir<0),w=>Math.abs(w.x+w.w/2-v.x));
}
function moveAir(s,v,u,dest,alt){
 const d=V[v.type],w=d.w/2+12,h=d.h/2+14;
 const platforms=[...s.map.decks,...s.walls.filter(w=>w.hp)];
 const left=v.x-w,right=v.x+w;
 const overhead=platforms.filter(o=>o.y+o.h<=v.y-h+15&&o.y+o.h>alt-h&&o.x<right&&o.x+o.w>left);
 if(overhead.length){
  // 先沿平台底部滑向最近的完整出口，避开相连的上层平台。
  const exits=platforms.flatMap(o=>[o.x-w-30,o.x+o.w+w+30]).filter(x=>x>w&&x<s.map.width-w&&
   !platforms.some(o=>o.y<v.y&&o.y+o.h>alt-h&&o.x<x+w&&o.x+o.w>x-w));
  const exit=nearest(exits,x=>Math.abs(x-v.x)+.17*Math.abs(x-dest));
  if(exit!==undefined)dest=exit;
  alt=Math.max(alt,...overhead.map(o=>o.y+o.h+h+22));
 }
 const dir=Math.sign(dest-v.x);
 const scan=v.x+dir*(90+Math.abs(v.vx)*.32);
 for(const o of platforms){
  if(o.x>Math.max(v.x,scan)+w||o.x+o.w<Math.min(v.x,scan)-w)continue;
  if(o.y+o.h<v.y-h&&overhead.length)continue;
  alt=Math.min(alt,o.y-h-22);
  if(v.y+h>o.y&&v.y-h<o.y+o.h&&!overhead.length)dest=v.x;
 }
 alt=Math.max(rules.ceiling+20,Math.min(alt,ground(s.map,v.x)-h-12));
 u.w=v.y+v.vy*.18>alt+13;u.s=v.y+v.vy*.18<alt-13;
 ahead(u,dest-v.x-v.vx*.2,overhead.length?4:28);
}
function patient(s,p){
 return nearest(Object.values(s.people).filter(a=>a!==p&&a.team===p.team&&alive(a)&&!a.offline&&a.car<0&&
  (a.hp<95||a.ap<a.maxAp-5||a.loadout.includes('rpg')&&!a.ammo.rpg||!a.mag&&!a.reserve)&&Math.abs(a.y-p.y)<170),
 a=>dist(p,a)+a.hp*3-(human(a)?450:0));
}
function boardGoal(s,p,all,target){
 const friends=all.filter(a=>a.team===p.team&&a!==p&&alive(a));
 const cars=s.cars.filter(v=>v.team===p.team&&v.hp>V[v.type].hp*.32&&Math.abs(v.y-p.y)<92);
 const support=nearest(cars.filter(v=>human(s.people[v.crew[0]])&&v.crew.includes('')&&dist(p,v)<rules.board&&
  (!v.crew[1]||V[v.type].door||v.type==='apc')),v=>dist(p,v));
 if(support)return support;
 const med=cars.find(v=>v.type==='medic'&&!v.crew[0]);
 const squad=all.filter(a=>a.team===p.team&&a.bot);
 if(med&&(squad.length>=3&&squad.at(-1)===p||patient(s,p)&&!friends.some(a=>a.bot&&a.job==='救援')))return med;
 if(target?.type&&dist(p,target)<870&&(p.ammo.rpg||p.ammo.beam))return;
 const reserve=friends.some(human);
 return nearest(cars.filter(v=>!v.crew[0]&&!['medic','hawk','gun'].includes(v.type)&&
   !(reserve&&s.time<18&&Math.min(v.home.x,s.map.width-v.home.x)<300)&&
   !friends.some(a=>human(a)&&a.car<0&&dist(a,v)<145)),v=>dist(p,v));
}
function shot(s,p,v,u,t,block){
 if(blinded(s.fields,p.id)||obscured(s.fields,p.x,p.y,t.x,t.y))return;
 if(v&&gunnerOf(v,s.people)!==p.id)return;
 u.x=t.x;u.y=t.y;
 const range=dist(p,t),heavy=!!t.type;
 const breach=block&&Math.abs(block.x-p.x)<650;
 if(!v){
  const reach=meleeWeapons[p.meleeId]?.meleeRange??54;
  if(!heavy&&!block&&p.grounded&&t.id!=null&&range<=reach){u.melee=true;return}
  const ready=k=>k===p.slot?p.mag+p.reserve:p.stock[k]?.mag+p.stock[k]?.reserve;
  const gun=['rifle','backup','side'].find(k=>ready(k)>0);
  u.slot=(heavy||breach)&&p.ammo.rpg?'rpg':heavy&&p.ammo.beam?'beam':gun||'';
  if(!u.slot&&t.id!=null){
   if(!heavy&&range<=reach)u.melee=true;
   else ahead(u,t.x-p.x,6);
  }
  if(!u.slot&&p.charges&&p.gadget==='ammo_pack')u.gadget=true;
  if(!breach&&range>1100)return;
 }
 if(v?.type==='gun'){
  u.x=t.x;u.y=t.y;u.fire=range>320&&range<2700&&t.id!=null;
  return;
 }
 if(breach){
  u.x=block.x+block.w/2;u.y=block.y+block.h*.36;
 }else{
  if(t.id==null||range>1150)return;
  const speed=v?A[V[v.type].guns[0]]?.speed:heavy?A.rpg.speed:p.w.speed;
  const lead=Math.min(.6,range/(speed||900))*((s.veteran||p.difficulty==='veteran')?.95:.72);
  u.x=t.x+(t.vx||0)*lead;u.y=t.y+(t.vy||0)*lead;
  if(!s.clear(p,t))return;
 }
 if(!v&&(u.slot==='beam'||p.slot==='beam'&&s.shots.some(b=>b.guide==='beam'&&b.owner===p.id))){
  u.slot='beam';u.alt=true;u.fire=!p.held&&p.cd<=0&&!!p.ammo.beam;return;
 }
 const burst=Math.sin(s.time*5+p.x*.001)>((s.veteran||p.difficulty==='veteran')?-.72:-.4);
 const co=v?.type==='tank'&&!heavy&&!breach;
 const rocket=v?.type==='apache'&&heavy&&v.cd[1]<=0&&range>180;
 u.alt=!!(co&&burst||rocket);
 u.fire=!u.alt&&(v?(!co&&(burst||v.type==='tank')):(!p.held&&p.cd<=0&&burst));
}
// 只在无位移且没有实际开火时启动脱困。记忆不放入网络快照。
const scans=new WeakMap();
function stalled(s,p,v){
 let a=scans.get(p);
 if(!a||a.car!==p.car||a.life!==p.deaths||Math.abs(p.x-a.x)>38||Math.abs(p.y-a.y)>42||
    p.lastAttack>a.since||p.loading||v?.active||v?.cd.some(cd=>cd>.2)){
  a={x:p.x,y:p.y,since:s.time,car:p.car,life:p.deaths};scans.set(p,a);
 }
 if(s.time-a.since>2.4){
  a.since=s.time;a.until=s.time+1.1;
  a.dir=p.x<220?1:p.x>s.map.width-220?-1:-(a.dir||Math.sign(s.map.width/2-p.x)||1);
 }
 return a.until>s.time?a.dir:0;
}
export function decide(s,p,u){
 const v=s.cars[p.car],dir=p.team==='blue'?1:-1,all=Object.values(s.people);
 const enemies=[...s.cars.filter(a=>a.crew.some(id=>id&&s.people[id]?.hp&&!s.people[id].offline)),...all.filter(a=>a.car<0&&!a.offline)].filter(a=>alive(a)&&a.team!==p.team);
 const recovery=stalled(s,p,v);
 const fallback={x:s.map.width/2+dir*320,y:681};
 const priority=a=>dist(p,a)-(v?.type==='apc'&&V[a.type]?.air?340:0);
 let t=nearest(enemies,priority)||fallback;
 if(t!==fallback&&dist(p,t)<530&&!s.clear(p,t)){
  t=nearest(enemies.filter(e=>e!==t&&dist(p,e)<780&&s.clear(p,e)),priority)||t;
 }
 const range=dist(p,t),blocked=t===fallback||range<530&&!s.clear(p,t);
 if(!v){
  if(s.map.only)return u;
  const next=!recovery&&s.time>=(p.avoidUntil||0)&&boardGoal(s,p,all,t);
  if(next&&dist(p,next)<rules.board){s.board(p,next);return u}
  p.job=next?.type==='medic'?'救援':t.type&&(p.ammo.rpg||p.ammo.beam)?'反装甲':'步兵';
  const dest=next?.x??t.x,block=roadBlock(s,p,dest);
  if(next||range>490||block||blocked)ahead(u,dest-p.x);
  if(!next&&!blocked&&range<146)ahead(u,p.x-t.x);
  if(block&&Math.abs(block.x+block.w/2-p.x)<82&&block.h<105)u.jump=true;
  if(p.hp<52&&!p.gcd&&p.charges)u.gadget=true;
  shot(s,p,null,u,t,block);
  if(t.type&&!p.ammo.rpg&&!p.ammo.beam&&p.grounded){
   const i=s.map.stations.findIndex(x=>Math.abs(x-p.x)<85&&Math.abs(ground(s.map,x)-p.y-23)<32);
   if(i>=0&&!(p.depots[i]>s.time))u.slot='key3';
  }
  if(recovery){
   p.job='重新寻路';ahead(u,recovery*120);u.jump=p.grounded&&!!block;
  }else if(blocked&&Math.abs(dest-p.x)<25)ahead(u,dir*120);
  return u;
 }
 const d=V[v.type],driver=v.crew[0]===p.id;
 const low=v.hp/d.hp;
 if(!s.map.only&&low<.18){
  if(s.exit(v)){p.avoidUntil=s.time+6;p.job='脱离';u.use=true;return u}
 }
 if(!driver){
  if(!v.crew[0]&&!s.map.only){u.seat=true;return u}
  p.job=gunnerOf(v,s.people)===p.id?'炮手':'随车';
  shot(s,p,v,u,t,d.air?null:roadBlock(s,v,t.x));return u;
 }
 const retreat=low<.3&&d.speed>0;
 const home=v.team==='blue'?130:s.map.width-130;
 let dest=retreat?home:t.x;
 p.job=retreat?'撤退':'推进';
 u.flare=!!v.incoming;
 if(d.air){
  p.job=retreat?'返航':'空中支援';
  if(!retreat)dest=t.x+(p.x<t.x?-1:1)*410;
  moveAir(s,v,u,dest,retreat?148:190+44*Math.sin(s.time*.85+v.id));
 }else if(v.type==='medic'){
  const ally=patient(s,p);
  const front=nearest(all.filter(a=>a.team===p.team&&a!==p&&alive(a)),a=>Math.abs(a.x-t.x));
  dest=retreat?home:ally?.x??((front?.x??v.home.x)-dir*170);
  const stop=ally&&dist(v,ally)<d.aura-22&&!retreat;
  p.job=retreat?'撤退':stop?'停驻补给':'救援';
  if(stop||Math.abs(dest-v.x)<35)u.brake=true;else ahead(u,dest-v.x);
  return u;
 }
 const cover=d.air?null:roadBlock(s,v,dest);
 if(!d.air&&d.speed){
  const gap=cover?Math.abs(cover.x+cover.w/2-v.x):Infinity;
  const hold=v.type==='tank'&&gap<335&&v.cd[0]>.32&&!retreat;
  if(hold){p.job='掩体待机';u.brake=true}
  else if(retreat||gap<Infinity||range>510||blocked)ahead(u,dest-v.x);
  else if(range<210&&v.cd[0]>.2)ahead(u,p.x-t.x);
  else u.brake=true;
 }
 if(d.guns.length)shot(s,p,v,u,t,retreat?roadBlock(s,v,t.x):cover);
 if(d.speed&&!d.air&&!retreat&&(recovery||blocked&&Math.abs(dest-v.x)<25)){
  u.brake=false;ahead(u,(recovery||dir)*140);p.job='调整射位';
 }
 return u;
}
