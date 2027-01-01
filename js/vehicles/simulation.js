import {swing,advanceSwing} from '../shared/melee.js';
import {duration} from '../config/melee.js';
import {advanceFire,groundFire,closeTrap} from '../shared/tactical.js';
import {throws,contactTarget,immobilize,shieldAt,canPlace,burnShields} from '../shared/tactical.js';
import {GADGETS_DB} from '../config/perks.js';
import {field,inside,obscured,advanceFields,throwable} from '../shared/tactical.js';
import {duty} from '../shared/vehicleCareer.js';
import {spec as vehicleSpec,loadouts} from '../config/vehicleMods.js';
import {hit,failure} from './coach.js';
import {decide,available,gunnerOf} from './tactics.js';
import {normalizeLauncher,launcherStats,armorZone} from '../config/antiArmor.js';
import {advance,contacts,slew} from './physics.js';
import {descent} from '../config/vehicleHandling.js';
import {skinLoadout} from '../config/vehicleSkins.js';
import {vehicles as V,arms as A,arenas,rules as R,ground,gunSocket} from '../config/vehicles.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {GAMEPLAY_CONFIG as cfg} from '../config/gameplay.js';
import {resolveDamage,damageText} from '../shared/damage.js';
import {equip,resetSoldier,slots,carried,atTypes,firearm,switchSlot,tickSoldier,reload,credit} from './soldier.js';
import {begin,courseTick} from './course.js';
export const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
const point=(r,x,y,w=0,h=0)=>x+w>r.x&&x-w<r.x+r.w&&y+h>r.y&&y-h<r.y+r.h;
const dt=1/60;
// 联机端仅在副本上短时补帧，使用相同的梯子、平台、斜坡与掩体判定。
function moveFoot({map,walls},p,u,dt,speed,stealth,land){
  if(p.trapped>0){p.vx=p.vy=0;p.crouch=p.onLadder=false;p.aim=angle(p,u);return}
  const ladder=map.decks.find(d=>Math.abs(p.x-d.ladder)<23&&p.y>=d.y-24&&p.y<730);
  p.crouch=!!(u.s&&!ladder&&p.grounded&&!p.rollTimer);
  p.vx+=(speed*(p.crouch?.5*stealth:1)*(+u.d-+u.a)-p.vx)*(1-Math.pow(p.chute?.77:p.grounded?.36:.58,dt*60));
  if(p.rollTimer)p.vx=p.rollDir*cfg.fighter.roll.speed;
  if(u.jump&&p.grounded&&!p.landing)p.vy=-502;
  const climb=ladder&&(u.w||u.s);
  p.onLadder=!!climb;
  p.vy=climb?(u.w?-174:174):Math.min(p.chute?descent.openingSpeed+(descent.glide-descent.openingSpeed)*p.canopy:660,p.vy+1070*dt);
  const x=clamp(p.x+p.vx*dt,14,map.width-14);
  if(!walls.some(r=>r.hp&&point(r,x,p.y,12,22)))p.x=x;
  let y=p.y+p.vy*dt,floor=ground(map,p.x);
  for(const d of [...map.decks,...walls]){
   if(d.hp===0||d.ladder&&u.s)continue;
   if(p.x>d.x-11&&p.x<d.x+d.w+11&&p.y+23<=d.y+.1)floor=Math.min(floor,d.y);
  }
  // 抵达梯顶时收住向上速度，避免越过落脚面后反复弹跳。
  if(climb&&u.w&&y<=ladder.y-23){y=ladder.y-23;floor=ladder.y}
  p.grounded=y+23>=floor;
  if(p.grounded){
   if(p.chute){p.landing=descent.landing;land?.(p.x,floor)}
   y=floor-23;p.vy=0;p.chute=false;p.canopy=0;
  }
  p.y=clamp(y,26,705);p.aim=angle(p,u);
}
export function presentFoot(world,p,u,seconds){
 if(!p?.hp||p.car>=0||p.waiting||!p.walkSpeed||seconds<=0)return p;
 const q={...p},input={...u,jump:false};
 for(let rest=Math.min(seconds,.05);rest>1e-6;rest-=dt){
  const step=Math.min(dt,rest);
  q.rollTimer=Math.max(0,q.rollTimer-step);
  moveFoot(world,q,input,step,p.walkSpeed,p.sneak??1);
 }
 return q;
}
export function laserStop(s,a,b){
 const n=Math.ceil(dist(a,b)/6);
 for(let i=1;i<=n;i++){
  const x=a.x+(b.x-a.x)*i/n,y=a.y+(b.y-a.y)*i/n;
  if(s.walls.some(r=>r.hp&&point(r,x,y))||y>ground(s.map,x)||s.map.decks.some(r=>point(r,x,y)))return {x,y};
 }
 return null;
}
export function nearby(s,p){
 // 训练中上一辆车可能与下一辆停在一起，优先选择本步骤的车型。
 const q=s.course;
 const expected=q&&[['tank','tank','tank','tank','jeep','apc'],['apache','apache','apache','apache','hawk']][q.i]?.[q.step-1];
 return s.cars.filter(v=>(!expected||expected===v.type)&&v.hp>0&&v.team===p.team&&available(s,p,v)&&dist(v,p)<R.board)
 .sort((a,b)=>dist(a,p)-dist(b,p))[0];
}
export function depots(m){
 return [...m.stations.map(x=>({x,y:ground(m,x),radius:85})),...(m.caches||[]).map(a=>({...a,radius:64}))];
}
export function depotAt(m,p){
 return depots(m).findIndex(a=>Math.abs(a.x-p.x)<a.radius&&Math.abs(p.y+23-a.y)<32);
}
export const atDepot=(m,p)=>depotAt(m,p)>=0;
export const depotWait=(p,i,time)=>Math.max(0,Math.ceil((p.depots?.[i]||0)-Math.max(0,time)-1e-7));
// 以准星为弹道上的目标点。按距离给初速，保留足够仰角翻越掩体。
export function artillery(v,x,y){
 const o=gunSocket(v),g=A.howitzer,dx=x-v.x-o.x,d=Math.abs(dx),h=v.y+o.y-y;
 const range=Math.hypot(d,h),gravity=g.gravity;
 const need=Math.sqrt(Math.max(0,gravity*(range+h)));
 const speed=clamp(Math.max(need,Math.min(range*1.78,need*1.3)),g.min,g.speed);
 const sq=speed*speed,disc=sq*sq-gravity*(gravity*d*d+2*h*sq);
 // 取低弧解，目标过低时取可用的高弧解。
 const root=Math.sqrt(Math.max(0,disc));
 const low=Math.atan2(gravity*d*d+2*h*sq,d*(sq+root));
 const high=Math.atan2(sq+root,gravity*d);
 const max=V.gun.up*Math.PI/180,min=-V.gun.down*Math.PI/180;
 const elevation=clamp(low<min&&high<=max?high:low,min,max);
 const time=d/(speed*Math.cos(elevation));
 const angle=dx<0?Math.PI+elevation:-elevation;
 return {angle,power:speed/g.speed,time,valid:disc>=-1&&time<=g.lifetime&&Math.abs(speed*Math.sin(elevation)*time-gravity*time*time/2-h)<2};
}
export function pitch(v,x,y){
 if(v.type==='gun')return artillery(v,x,y).angle;
 const cfg=V[v.type],left=x<v.x;
 const a=Math.atan2(y-v.y+cfg.h*.34,Math.abs(x-v.x));
 if(cfg.air){const o=gunSocket(v);return Math.atan2(y-v.y-o.y,x-v.x-o.x)}
 const slope=left?-v.tilt:v.tilt;
 const b=clamp(slope+clamp(a-slope,-cfg.up*Math.PI/180,cfg.down*Math.PI/180),-1.558,1.558);
 return left?Math.PI-b:b;
}
export function clean(o={}){
 const q={x:clamp(Number.isFinite(o.x)?o.x:0,-50,5400),y:clamp(Number.isFinite(o.y)?o.y:0,-200,820)};
 for(const k of ['a','d','w','s','fire','alt','brake','use','seat','flare','jump','frag','reload','roll','gadget','throwing','melee'])q[k]=o[k]===true;
 q.slot=slots.includes(o.slot)||/^key[1-6]$/.test(typeof o.slot==='string'?o.slot:'')?o.slot:'';
 return q;
}
export class Battle{
 constructor(id,lesson){
  this.id=id;this.map=structuredClone(arenas[id]);this.people={};this.cars=[];this.shots=[];this.events=[];this.smokes=[];this.fields=[];
  this.walls=this.map.walls;this.time=0;this.score={blue:0,red:0};this.counter=0;this.inputs=new Map();
  for(const sp of this.map.spawns)this.spawn(sp);
  if(id==='drill')begin(this,this.add('me','你','blue'),lesson);
 }
 spawn(sp){
  const cfg=V[sp.type];
  const v={...sp,home:sp,skin:'stock',id:this.cars.length,hp:cfg.hp,vx:0,vy:0,tilt:0,aim:sp.team==='red'?Math.PI:0,crew:Array(cfg.seats).fill(''),cd:[0,0],def:0,shield:0,idle:0,tick:0,power:0,warning:0};
  this.cars.push(v);return v;
 }
 add(id,name,team,kit={},bot=false,appearance,skins){
  kit=kit||{};
  const launcher=normalizeLauncher(this.map.only||this.id==='drill'||bot?null:kit?.launcher);
  const p={id,name,team,appearance,bot,launcher,depots:{},atCooldownMult:1,score:0,deaths:0,assists:0};
  equip(p,kit);
  Object.defineProperty(p,'tuned',{value:launcherStats(launcher),configurable:true});
  this.setSkins(p,skins);
  this.people[id]=p;this.reset(p);return p;
 }
 // 负时间是部署阶段，联机由房主服务器统一推进。训练和直接模拟不进入此阶段。
 deploy(){if(!this.course)this.time=-cfg.match.countdownSec}
 configure(p,kits,index){
  if(this.course||p.bot)return;
  Object.defineProperty(p,'kits',{value:kits});
  p.preset=p.pending=Number.isInteger(index)&&index>=0&&index<5?index:0;
 }
 select(p,index){
  if(!p?.kits||this.over||!Number.isInteger(index)||index<0||index>=5)return;
  p.pending=index;
  if(this.time<0&&index!==p.preset){
   if(p.car>=0)this.leave(p,true);
   this.reset(p);
  }
 }
 setSkins(p,skins,owned=[]){
  // 玩家全量配置仅在模拟层使用，快照只发送驾驶中车辆的涂装 ID。
  Object.defineProperty(p,'skins',{value:skinLoadout(skins,owned),configurable:true});
  const v=this.cars[p.car];
  if(v?.crew[0]===p.id)this.applyDriver(v);
 }
 setMods(p,raw){
  if(this.course||p.bot)return;
  Object.defineProperty(p,'modsByCar',{value:loadouts(raw),configurable:true});
  const v=this.cars[p.car];if(v?.crew[0]===p.id)this.applyDriver(v);
 }
 applyDriver(v){
  v.fit=this.people[v.crew[0]]?.modsByCar?.[v.type]||'00000';
  if(v.pilot!==v.crew[0]){
   v.assist=false;
   Object.defineProperty(v,'pilot',{value:v.crew[0],configurable:true});
  }
  v.skin=this.people[v.crew[0]]?.skins?.[v.type]||'stock';
 }
 reset(p){
  p.report=null;p.lifeKills=0;p.chain=0;
  if(p.kits&&p.pending!==p.preset){
   p.preset=p.pending;
   if(this.map.only)p.choice=[...new Set(this.map.spawns.map(a=>a.type))][p.preset];
   else{
    const {kit,notice}=p.kits[p.preset];
    p.notice=notice;p.launcher=normalizeLauncher(kit.launcher);
    Object.defineProperty(p,'tuned',{value:launcherStats(p.launcher),configurable:true});
    equip(p,kit);
   }
  }
  Object.assign(p,{x:p.team==='blue'?153:this.map.width-153,y:705,vx:0,vy:0,hp:100,ap:50,car:-1,
    cd:0,frag:0,respawn:0,slot:'rifle',lock:0,target:-1,chute:false,canopy:0,landing:0,ramUntil:0,aim:0,mag:0,loading:0,
    atOwned:{},ammo:{rpg:p.loadout.includes('rpg')?A.rpg.ammo:0,beam:0,seeker:0},grounded:true,immune:this.course?0:2,held:false});
  resetSoldier(p);p.hits={};p.hitModels={};if(p.bot){p.job='';p.avoidUntil=0}
  this.inputs.delete(p.id);
  p.waiting=false;if(this.map.only)this.assign(p);
 }
 assign(p){
  const free=this.cars.filter(v=>v.team===p.team&&v.hp>0&&!v.crew[0]);
  const takeover=!p.bot&&this.cars.find(a=>a.team===p.team&&a.hp&&a.type===p.choice&&a.crew.includes('')&&this.people[a.crew[0]]?.bot&&!a.crew.some(id=>id&&!this.people[id]?.bot));
  const v=free.find(a=>a.type===p.choice)||takeover||free.find(a=>a.type!=='gun')||free[0];
  p.waiting=!v;if(v)this.board(p,v);
 }
 board(p,v){
  // 每次只认服务端当前空位，同一帧的后续请求不能覆盖先到者。
  if(p.trapped>0||p.car>=0||v.team!==p.team||!v.hp||!p.hp)return;
  let i=v.crew.indexOf('');
  const driver=this.people[v.crew[0]];
  if(!p.bot){
   if(i<0){
    if(this.map.only)return;
    const ai=this.people[[...v.crew].reverse().find(id=>this.people[id]?.bot)];
    if(!ai)return;
    this.leave(ai);
    if(ai.car>=0)return;
    ai.avoidUntil=this.time+5;
    i=v.crew.indexOf('');
   }
   if(driver?.bot&&v.crew[0]===driver.id){v.crew[i]=driver.id;i=0}
   else if(i>1&&V[v.type].guns.length&&this.people[v.crew[1]]?.bot){
    v.crew[i]=v.crew[1];i=1;
   }
  }
  if(i<0)return;
  p.cast=0;p.throwing=false;p.waiting=false;v.crew[i]=p.id;this.applyDriver(v);p.car=v.id;p.x=v.x;p.y=v.y;p.chute=false;p.canopy=p.landing=0;p.lock=0;p.target=-1;p.immune=0;p.vx=p.vy=0;
 }
 transfer(p,departing=false){
  const v=this.cars[p.car];
  if(!v||v.crew[0]!==p.id||!v.hp)return;
  const ready=(id,i)=>i>0&&id&&this.people[id]?.hp&&!this.people[id].offline;
  let next=v.crew.findIndex((id,i)=>ready(id,i)&&!this.people[id].bot);
  if(next<0&&(!p.offline||departing))next=v.crew.findIndex(ready);
  if(next<0)return;
  [v.crew[0],v.crew[next]]=[v.crew[next],v.crew[0]];
  this.applyDriver(v);
 }
 leave(p,force=false){
  const v=this.cars[p.car];if(!v)return;
  const exit=this.exit(v);
  if(!exit&&!force)return;
  const slot=v.crew.indexOf(p.id);
  if(slot===0&&force)this.transfer(p,true);
  const index=v.crew.indexOf(p.id);
  if(index>=0)v.crew[index]='';
  this.applyDriver(v);p.car=-1;
  if(exit)Object.assign(p,exit);
  p.chute=!!V[v.type].air&&p.y<597;p.canopy=p.landing=0;p.exitX=v.x;p.exitType=v.type;p.grounded=false;p.vx=p.vy=0;
 }
 exit(v){
  for(const dx of [-1,1,0,-2,2]){
   const x=v.x+dx*(V[v.type].w/2+19),y=Math.min(ground(this.map,x)-23,v.y-(dx?0:V[v.type].h/2+26));
   if(x<=14||x>=this.map.width-14||y<=24||this.blocked(x,y,13,22))continue;
   if(this.map.decks.some(d=>point(d,x,y,13,22)))continue;
   if(!this.course&&this.cars.some(a=>a!==v&&a.hp&&Math.abs(x-a.x)<V[a.type].w/2+13&&Math.abs(y-a.y)<V[a.type].h/2+22))continue;
   return {x,y};
  }
 }
 remove(id){const p=this.people[id];if(p)this.leave(p,true);delete this.people[id];this.inputs.delete(id)}
 blocked(x,y,w=0,h=0){return this.walls.some(r=>r.hp&&point(r,x,y,w,h))}
 clear(a,b){return !laserStop(this,a,b)&&!obscured(this.fields,a.x,a.y,b.x,b.y)}
 event(kind,x,y,value='',id='',fx){
  this.events.push({n:++this.counter,t:this.time,kind,x,y,value,id,...fx});
 }
 launch(p,type,x,y,a,power=1,target=-1){
  const spec=type==='rifle'?p.w:A[type],speed=spec.speed*power;
  const b={id:++this.counter,owner:p.id,team:p.team,type,x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,
    speed,target,age:0,guide:spec.guide||'',life:(spec.range||spec.maxRange||3300)/speed,gun:type==='rifle'?p.key:type};
  if(type==='rifle'){b.life=Math.min(b.life,spec.bulletLife);b.vehicleDmgMult=spec.vehicleDmgMult;b.headMult=spec.headshotMult;b.dmg=spec.dmg;b.ap=spec.apDmgMult;b.pen=b.ap>1?.46:0}
  if(type==='howitzer')b.life=spec.lifetime;
  if(spec.guide&&type===p.launcher?.type)b.mod=p.launcher.mod;
  if(this.course&&p.id==='me'){b.practice=true;this.course.rounds++}
  if(p.car>=0)b.model=this.cars[p.car].type;
  if(p.bot)Object.defineProperty(p,'lastAttack',{value:this.time,configurable:true});
  this.shots.push(b);
  const vehicle=this.cars[p.car];
  this.event('fire',x,y,b.gun,p.id,vehicle?{model:vehicle.type,a}:undefined);return b;
 }
 gadgetAction(p,u,phase){
  const g=GADGETS_DB[p.gadget];
  if(g.id==='repair'){
   const eligible=v=>{
    if(!v||!v.hp)return false;
    const d=vehicleSpec(v);
    return v.hp<d.hp&&Math.hypot(Math.max(0,Math.abs(p.x-v.x)-d.w/2),Math.max(0,Math.abs(p.y-v.y)-d.h/2))<=g.reach;
   };
   if(phase==='start')p.repairTarget=this.cars.filter(eligible).sort((a,b)=>dist(p,a)-dist(p,b)||a.hp-b.hp)[0]?.id??-1;
   const target=this.cars[p.repairTarget];
   if(!eligible(target)){
    this.event('equipment',p.x,p.y,phase==='start'?'需靠近受损载具':'维修中断',p.id);return false;
   }
   if(phase==='finish'){
    const max=vehicleSpec(target).hp,heal=Math.min(max-target.hp,max*g.fraction);
    target.hp+=heal;this.event('heal',target.x,target.y,'+'+Math.round(heal),p.id);
   }
  }
  if(g.id==='shield'){
   if(p.onLadder||((u.w||u.s)&&this.map.decks.some(d=>Math.abs(p.x-d.ladder)<23&&p.y>=d.y-24)))return false;
   if(phase==='finish'){
    const z=shieldAt(p.x,p.y+23,u.x-p.x,g.hp,p.id);
    if(!canPlace(z,this.walls)||z.x<0||z.x+z.w>this.map.width)return false;
    this.walls.push(z);
   }
  }
  return true;
 }
 checkDevices(){
  if(!this.fields.some(z=>throws[z.kind]?.contact))return;
  const cars=this.cars.map(v=>({id:v.id,x:v.x,y:v.y,get hp(){return v.hp},w:V[v.type].w,h:V[v.type].h}));
  const people=Object.values(this.people).map(p=>({id:p.id,x:p.x,top:p.y-23,bottom:p.y+23,get alive(){return p.hp&&!p.waiting&&p.car<0},team:p.team}));
  for(const z of [...this.fields]){
   const t=contactTarget(z,people,cars);
   if(!t)continue;
   if(z.kind==='trap'){closeTrap(z,t);immobilize(this.people[t.id],throws.trap.hold);continue}
   this.fields.splice(this.fields.indexOf(z),1);
   this.impact({...A.frag,...z,type:z.kind,gun:z.kind,r:A.frag.r,vehicleDmgMult:throws[z.kind].vehicleDmgMult},z.kind==='antiTank'?this.cars[t.id]:this.people[t.id]);
  }
 }
 input(p,u){
  if(p.hp<=0)return;
  if(p.trapped>0){
   p.trapped=Math.max(0,p.trapped-dt);u={...u,a:false,d:false,w:false,s:false,use:false,roll:false,jump:false};
  }
  tickSoldier(p,u,phase=>this.gadgetAction(p,u,phase));
  let v=this.cars[p.car];
  if(u.use&&!this.map.only){
   if(u.seated!==undefined&&u.seated!==p.car)return;
   if(v){this.leave(p);return}
   const next=nearby(this,p);
   if(u.vehicle!==undefined&&next?.id!==u.vehicle){
    this.event('seatBusy',p.x,p.y,'座位已满或超出距离',p.id);return;
   }
   if(next){
    p.swing=null;this.board(p,next);
    if(this.people[next.crew[0]]?.offline)this.transfer(this.people[next.crew[0]]);
   }
   v=this.cars[p.car];
  }
  if(v){
   const i=v.crew.indexOf(p.id);
   if(u.seat&&!this.map.only){
    for(let k=1;k<v.crew.length;k++){
     const j=p.bot&&!v.crew[0]?0:(i+k)%v.crew.length;
     if(!v.crew[j]||(!p.bot&&this.people[v.crew[j]]?.bot)){v.crew[i]=v.crew[j];v.crew[j]=p.id;this.applyDriver(v);break}
    }
   }
   const cfg=vehicleSpec(v);
   if(v.crew[0]===p.id){
    if(u.gadget&&!p.bot&&cfg.guns.length&&!cfg.door&&this.people[v.crew[1]]?.bot)v.assist=!v.assist;
    v.brake=u.brake;v.drive=+u.d-+u.a;v.lift=+u.s-+u.w;
    if(u.flare&&cfg.defense&&v.def<=0){
     if(!cfg.air)this.smokes.push({x:v.x,y:v.y,r:R.smokeRadius,until:this.time+cfg.duration});
     v.shield=cfg.duration;v.def=cfg.defense;this.event(cfg.air?'flare':'smoke',v.x,v.y);
    }
   }
   const gunner=gunnerOf(v,this.people);
   if(gunner!==p.id||!cfg.guns.length)return;
   const solution=v.type==='gun'?artillery(v,u.x,u.y):null;
   const aligned=slew(v,solution?.angle??pitch(v,u.x,u.y),dt);
   const slot=u.alt&&cfg.guns.length>1?1:0,type=cfg.guns[slot];
   const gun=cfg.weapons[slot];
   v.power=solution?.power??1;
   if(aligned&&(u.fire||slot)&&v.cd[slot]<=0){
    const o=gunSocket(v),x=v.x+o.x,y=v.y+o.y;
    const shot=this.launch(p,type,x,y,v.aim,v.power);
    // 命中前换驾驶员不改变在途弹的伤害。
    if(gun.dmg!==A[type].dmg)shot.payload=gun.dmg;
    v.cd[slot]=gun.cd;v.recoil=gun.kick?1:.24;
   }
   return;
  }
  if(this.map.only){this.assign(p);return}
  const equipped=p.launcher.type;
  const tuned=p.tuned;
  if(u.slot){
   const i=depotAt(this.map,p),n=Number(u.slot[3]);
   let k=u.slot.startsWith('key')?carried(p)[n-1]:u.slot;
   // 仅真实数字键触发确认，滚轮和普通切枪绝不消费补给。
   if(i>=0&&(u.slot==='key3'||u.slot==='key4')&&!depotWait(p,i,this.time)){
    k=atTypes[n-3];
    const amount=(k===equipped?tuned:A[k]).ammo;
    p.ammo[k]+=amount;p.atOwned={...p.atOwned,[k]:true};
    p.depots={...p.depots,[i]:this.time+Math.max(0,R.atCooldown*p.atCooldownMult)};
    this.event('heal',p.x,p.y,A[k].name+' +'+amount,p.id);
   }
   if(k&&carried(p).includes(k))switchSlot(p,k);
  }
  const blade=WEAPONS_DB[p.meleeId];
  const slash=(u.melee||p.slot==='melee'&&u.fire)&&!p.meleeDraw&&p.grounded&&!p.onLadder&&!p.chute&&!p.landing&&!p.rollTimer&&!p.cast&&!p.meleeCooldown&&!u.jump;
  const guided=this.shots.some(b=>b.owner===p.id&&b.guide==='beam');
  p.landing=Math.max(0,(p.landing||0)-dt);
  if(p.chute)p.canopy=Math.min(1,(p.canopy||0)+dt/descent.deploy);
  const move=this.course?1:p.armor.moveMult*p.mods.moveMult*(p.slot==='melee'?blade.moveMult:firearm(p.slot)?p.w.moveMult:1);
  const speed=p.chute?descent.steer:(guided?198*(equipped==='beam'?tuned:A.beam).slow:198)*move*(p.landing>0?.55:1);
  p.walkSpeed=speed;p.sneak=p.mods.stealthMoveMult;
  moveFoot(this,p,u,dt,speed,p.sneak,(x,y)=>this.event('land',x,y));
  if(slash&&p.grounded&&!p.onLadder){
   p.loading=p.recoilOffset=p.bloom=p.lock=0;p.target=-1;p.throwing=false;
   p.cd=Math.max(p.cd,blade.fireRate);p.meleeCooldown=blade.fireRate;p.meleeSlashTimer=duration(blade);
   p.swing=swing(blade,p.aim);
   u.fire=false;p.held=false;
  }
  if(p.rollTimer||p.onLadder)p.swing=null;
  advanceSwing(p.swing,slash?0:dt,(w,inside)=>{
   const shield=this.walls.find(r=>r.kind==='shield'&&r.hp&&inside(r.x+7-p.x,r.y+28-p.y)&&
    !laserStop({...this,walls:this.walls.filter(z=>z!==r)},p,{x:r.x+7,y:r.y+28}));
   if(shield){shield.hp=Math.max(0,shield.hp-w.dmg);return true}
   const victim=Object.values(this.people).filter(a=>a.hp&&!a.waiting&&a.team!==p.team&&a.car<0&&
    inside(a.x-p.x,a.y-p.y)&&!laserStop(this,p,a)).sort((a,b)=>dist(a,p)-dist(b,p))[0];
   if(victim)this.hurt(victim,w.dmg,{type:w.id,owner:p.id,team:p.team,x:p.x,ap:cfg.combat.meleeApDmgMult},w.knockback);
   return !!victim;
  });
  if(p.meleeCooldown>0)return;
  let target;
  const w=p.slot==='melee'?blade:firearm(p.slot)?p.w:p.slot===equipped?tuned:A[p.slot];
  const previous=p.target;
  if(p.slot==='seeker'&&p.ammo.seeker){
   target=this.cars.filter(t=>t.hp&&t.team!==p.team&&!t.shield&&dist(t,u)<w.ring&&dist(t,p)<1800&&this.clear(p,t)).sort((a,b)=>dist(a,u)-dist(b,u))[0];
  }
  if(target){
   p.lock=p.target===target.id?Math.min(1,p.lock+dt/w.lock):0;p.target=target.id;
   target.warning=1;target.from=p.x;target.fromY=p.y;
  }else{p.lock=0;p.target=-1}
  const place=throwable(p.throwableId).contact;
  p.throwing=!!(!place&&!this.course&&!p.cast&&!p.rollTimer&&u.throwing&&p.grenades&&p.frag<=0);
  if(!this.course&&u.frag&&p.frag<=0&&p.grenades&&!p.cast&&!p.rollTimer){
   const g=cfg.grenade;
   if(place){
    if(!p.grounded||p.onLadder){this.event('equipment',p.x,p.y,'请在平台或地面放置',p.id);return}
    this.fields.push(field(p.throwableId,p.x,p.y+23,p.id,p.team));
   }else{
    const b=this.launch(p,'frag',p.x,p.y,p.aim);
    b.vx=Math.cos(p.aim)*g.throwSpeed+p.vx*g.inheritVx;b.vy=Math.sin(p.aim)*g.throwSpeed+g.liftVy;
    b.kind=p.throwableId;b.life=g.fuse;
   }
   p.frag=g.cooldown;p.grenades--;
  }
  if(previous>=0&&previous!==p.target&&p.slot==='seeker'&&p.ammo.seeker){
   const old=this.cars[previous];
   this.event('lost',p.x,p.y,old?.shield?'目标干扰':old?.hp&&!this.clear(p,old)?'视线受阻':'脱离锁定框',p.id);
  }
  if(!p.cast)reload(p,u);
  if(p.cast||p.rollTimer||p.throwing)return;
  if(p.slot==='melee')return;
  const fire=u.fire&&(!p.held||w.auto);p.held=u.fire;
  if(!fire||p.cd>0||w.lockOnly&&p.lock<1)return;
  if(firearm(p.slot)){
   if(!p.mag||p.loading>0)return;
   p.mag--;p.recoilOffset=w.recoil;p.reveal=w.silentRadar?0:cfg.radar.firingRevealSec*p.mods.radarRevealMult;
  }else if(!p.ammo[p.slot])return;
  else p.ammo[p.slot]--;
  p.cd=w.cd||w.fireRate;
  for(let j=0;j<(w.pellets||1);j++){
   const b=this.launch(p,firearm(p.slot)?'rifle':p.slot,p.x,p.y,p.aim+(this.course?0:Math.random()-.5)*((w.baseSpread||0)+p.bloom),1,p.target);
   if(b.guide==='beam'&&!u.alt){b.guide='';this.event('lost',p.x,p.y,'未按住右键 · 直飞',p.id)}
   if(b.guide==='lock'&&p.lock<1)b.guide='';
  }
  if(firearm(p.slot))p.bloom=Math.min(w.maxSpread,p.bloom+w.bloomPerShot);
  p.lock=0;
 }
 move(v){
  const cfg=V[v.type];
  if(!v.hp){
   if(!this.course&&(v.tick-=dt)<=0){
    const home=v.home;
    if(this.cars.some(a=>a.hp&&a.team!==v.team&&Math.abs(a.x-home.x)<(cfg.w+V[a.type].w)/2&&Math.abs(a.y-home.y)<(cfg.h+V[a.type].h)/2)){v.tick=1;return}
    const n=this.spawn(home);this.cars.pop();this.cars[v.id]={...n,id:v.id};
   }
   return;
  }
  const used=v.crew.some(Boolean);
  v.idle=used||dist(v,v.home)<48?0:v.idle+dt;
  if(!this.course&&v.idle>R.abandon){v.hp=0;v.tick=v.respawn;return}
  advance(this,v,dt);
 }
 finishMove(v){
  const cfg=vehicleSpec(v),used=v.crew.some(Boolean);
  v.active=!!(cfg.aura&&used&&Math.abs(v.vx)<6);
  if(v.active){
   v.tick-=dt;
   for(const p of Object.values(this.people))if(p.hp&&p.team===v.team&&dist(v,p)<cfg.aura){
    const medic=this.people[v.crew[0]];
    const support=medic&&medic!==p&&!medic.offline?duty(medic,v.type):null;
    if(support){
     support.healing+=Math.max(0,Math.min(100-p.hp,cfg.heal*dt));
     if(v.tick<=0&&(p.mag<p.w.mag||(p.loadout.includes('rpg')&&p.ammo.rpg<A.rpg.ammo)))support.supplies++;
    }
    p.hp=Math.min(100,p.hp+cfg.heal*dt);p.ap=Math.min(p.maxAp,p.ap+5*dt);
    if(v.tick<=0){p.mag=p.w.mag;if(p.loadout.includes('rpg'))p.ammo.rpg=Math.min(A.rpg.ammo,p.ammo.rpg+1);this.event('heal',p.x,p.y,'+ 补给')}
   }
   if(v.tick<=0)v.tick=cfg.resupply;
  }
  for(const id of v.crew)if(id){const p=this.people[id];p.x=v.x;p.y=v.y;p.aim=v.aim}
 }
 hurt(p,dmg,b,kick=0){
  const self=p.id===b.owner&&['fire','claymore','antiTank'].includes(b.type);
  if(p.waiting||!p.hp||p.immune>0||p.team===b.team&&!self)return;
  const blast=!!(throws[b.type]?.contact||atTypes.includes(b.type)||A[b.type]?.r||b.type==='wreck'||b.type==='fuel'||b.type==='fire');
  if(p.rollTimer&&b.type!=='wreck')return;
  const head=b.type==='rifle'&&b.y<p.y+(p.crouch?3:-9);
  const loss=resolveDamage({self,hp:p.hp,ap:p.ap,baseDmg:dmg,isBlast:blast,blastResist:p.resist,isHeadshot:head,headshotMult:b.headMult,apDmgMult:b.ap});
  if(!loss)return;
  p.hp=loss.hp;p.ap=loss.ap;p.recovery=4;
  const sourceRow=self||this.people[b.owner]?.offline?null:duty(this.people[b.owner],b.model);
  if(sourceRow)sourceRow.damage+=loss.hpLoss+loss.apLoss;
  if(!self&&this.people[b.owner]){
   p.hits[b.owner]=this.time;
   (p.hitModels??={})[b.owner]=b.model;
  }
  p.vx+=Math.sign(p.x-b.x)*kick;
  this.event('hit',p.x,p.y-27,damageText(loss.hpLoss+loss.apLoss,head),b.owner);
  if(!p.hp){
   if(sourceRow)sourceRow.kills++;
   const victimRow=duty(p,this.cars[p.car]?.type);
   if(victimRow)victimRow.deaths++;
   const killer=self||this.people[b.owner]?.offline?null:this.people[b.owner],vehicle=this.cars[killer?.car];
   const source=throws[b.type]?.contact?throws[b.type].name:b.type==='fire'?'燃烧弹':b.type==='wreck'?'载具殉爆':b.type==='fuel'?'油桶爆炸':!b.type?'载具撞击':A[b.type]?.name||WEAPONS_DB[b.gun||b.type]?.name||'环境伤害';
   const weapon=(V[b.model]?.name?V[b.model].name+' · ':'')+source+(b.cause?'（'+b.cause+'）':'');
   p.report={killerName:self?'自己':killer?.name||'环境',killerTeam:killer?.team||'neutral',weaponName:weapon,
    isHeadshot:head,damage:(loss.hpLoss+loss.apLoss).toFixed(1),dist:killer?Math.max(1,Math.round(dist(p,killer)/14)):null,
    killerHp:Math.ceil(killer?.hp||0),killerAp:Math.ceil(killer?.ap||0),vehicle:vehicle?V[vehicle.type].name+' '+Math.ceil(vehicle.hp):''};
   p.nemesis=killer?.id||'';
   const revenge=!!killer&&killer.nemesis===p.id;
   if(killer){
    if(revenge)killer.nemesis='';
    killer.chain=killer.chain&&this.time-killer.lastFrag<3?killer.chain+1:1;
    killer.lastFrag=this.time;killer.lifeKills++;
   }
   this.inputs.delete(p.id);p.atOwned={};p.ammo.beam=p.ammo.seeker=0;
   p.held=p.throwing=false;p.vx=p.vy=p.loading=p.meleeSlashTimer=0;
   this.leave(p,true);p.respawn=cfg.fighter.respawnTime;p.deaths++;
   if(!self)this.score[b.team]++;
   if(killer){killer.score++;credit(killer,p,b,blast,head)}
   for(const [id,t] of Object.entries(p.hits))if(id!==b.owner&&this.time-t<=8&&this.people[id]&&!this.people[id].offline){
    this.people[id].assists++;
    const row=duty(this.people[id],p.hitModels?.[id]);
    if(row)row.assists++;
   }
   this.event('kill',p.x,p.y,p.name,b.owner,{weapon,head,blast,revenge,weaponId:b.gun||b.type||'ram',team:p.team,chain:killer?.chain||1,streak:killer?.lifeKills||1});
  }
 }
 damage(v,base,b){
  if(!v.hp||(v.team===b.team&&b.type!=='antiTank')||!(base>0))return;
  // 一次伤害只判定一次。烟幕按车体中心、世界坐标和模拟时钟计算。
  if(this.smokes.some(o=>o.until>this.time&&dist(o,v)<=o.r)&&Math.random()<R.smokeDodge)return;
  const cfg=vehicleSpec(v),g=A[b.type]||b;
  if(this.course&&v.target){
   const c=this.course;
   const req=[c.step>=6?'flak':'mg',v.type==='apache'?'auto':'rocket','howitzer','',v.type==='apache'?'seeker':'beam'][c.i];
   if(b.type!==req||c.i===0&&(c.step<3||this.walls[0].hp)||c.i===1&&c.step<3||c.i===4&&(!b.guide||c.step!==(v.type==='apache'?4:2)))return;
   if(base>0)hit(this,b);
  }
  const dx=Number.isFinite(b.x)?b.x-v.x:0,dy=Number.isFinite(b.y)?b.y-v.y:0;
  const dir=dx||dy?Math.atan2(dy,dx):Math.atan2(-(b.vy||0),-(b.vx||1));
  const zone=this.course||b.type==='wreck'||!(dx||dy)?{mult:1,name:''}:armorZone(v,dir);
  const n=base*(1-cfg.armor*(1-(g.pen||0)))*(cfg.air?g.vsAir||1:1)*zone.mult*(g.vehicleDmgMult??1);
  if(!(n>0))return;
  const source=this.people[b.owner]?.offline?null:this.people[b.owner];
  if(n>=v.hp&&source?.stats&&source.team!==v.team)
   source.stats.enemyVehicles=(source.stats.enemyVehicles||0)+1;
  const row=duty(source,b.model);
  if(row){row.armorDamage+=Math.min(v.hp,n);if(n>=v.hp)row.destroyed++}
  v.hp=Math.max(0,v.hp-n);
  const reach=1/Math.max(Math.abs(Math.cos(dir))*2/cfg.w,Math.abs(Math.sin(dir))*2/cfg.h);
  this.event('metal',v.x+Math.cos(dir)*reach,v.y+Math.sin(dir)*reach,Math.ceil(n),b.owner,{normal:dir,zone:zone.name});
  if(v.hp)return;
  if(this.course&&v.target)this.course[b.type]=true;
  v.tick=v.respawn;
  v.wreck={t:this.time,x:v.x,y:v.y+cfg.h/2,slope:Math.atan2(ground(this.map,v.x+35)-ground(this.map,v.x-35),70)};
  this.event('boom',v.x,v.y,'',b.owner,{wreck:true});
  const burst={...b,vehicleDmgMult:1,cause:b.cause||A[b.type]?.name||WEAPONS_DB[b.gun]?.short,type:'wreck',x:v.x,y:v.y,pen:.52};
  for(const id of [...v.crew])if(id){const p=this.people[id];p.immune=0;this.hurt(p,999,burst)}
  for(const p of Object.values(this.people))if(p.car<0&&dist(p,v)<R.blast)this.hurt(p,R.blastDmg*(1-dist(p,v)/R.blast),burst,340);
  for(const t of this.cars)if(t.hp&&dist(t,v)<R.blast)this.damage(t,150*(1-dist(t,v)/R.blast),burst);
 }
 impact(b,direct){
  const g=A[b.type]||b,r=g.r||0,dmg=b.payload??g.dmg;
  // 载具和工事使用弹体参数，步兵共用普通 RPG 的爆炸配置。
  const infantry=atTypes.includes(b.type)?A.rpg:g;
  if(r)this.event('boom',b.x,b.y,infantry.r);
  const factor=(o,radius=r)=>o===direct?1:radius?clamp(1-dist(o,b)/radius,0,1):0;
  for(const wall of this.walls)if(wall.hp&&(!wall.require||wall.require===b.type&&this.course.step>=3)){
   const f=wall===direct?1:factor({x:wall.x+wall.w/2,y:wall.y+wall.h/2});
   if(f>0&&wall.require)hit(this,b);
   wall.hp=Math.max(0,wall.hp-f*dmg);
   if(!wall.hp&&wall.kind){
    const x=wall.x+wall.w/2,y=wall.y+wall.h/2;
    if(wall.kind!=='shield')this.event('break',x,y,wall.kind,b.owner);
    // 先置零再传播，连锁引爆不会重复触发原油桶。
    if(wall.kind==='fuel')this.impact({type:'fuel',model:b.model,owner:b.owner,team:b.team,x,y,r:154,dmg:130,pen:.55,kick:165});
   }
  }
  for(const v of this.cars)if(v.hp&&factor(v))this.damage(v,dmg*factor(v),b);
  for(const p of Object.values(this.people))if(p.hp&&(p.car<0||V[this.cars[p.car].type].exposed)){
   const f=factor(p,infantry.r);
   if(f>0)this.hurt(p,(infantry===g?dmg:infantry.dmg)*f,b,infantry.kick);
  }
 }
 projectile(b){
  const g=A[b.type]||b,p=this.people[b.owner],shell=b.type==='howitzer';
  if(shell&&b.age>=b.life)return false;
  const step=shell?Math.min(dt,b.life-b.age):dt;
  b.age+=step;
  if(b.type==='frag'){
   const f=cfg.grenade;
   if(b.kind==='fire'){
    const terrain=x=>ground(this.map,x);
    const surfaces=this.map.decks.map(d=>({...d,type:'oneWay'}));
    const bodies=Object.values(this.people).filter(a=>a.hp&&!a.waiting&&a.car<0)
     .map(a=>({id:a.id,x:a.x-13,y:a.y-(a.crouch?9:23),w:26,h:a.crouch?32:46}));
    bodies.push(...this.walls.filter(r=>r.hp));
    for(const v of this.cars)if(v.hp){
     const {w,h}=V[v.type];bodies.push({x:v.x-w/2,y:v.y-h/2,w,h});
    }
    if(advanceFire(b,dt,surfaces,bodies,terrain)){
     this.fields.push(groundFire(field('fire',b.x,b.y,b.owner,b.team),surfaces,terrain));return false;
    }
    return b.x>=0&&b.x<=this.map.width&&b.age<6;
   }
   if(b.age>=f.fuse){
    const kind=throwable(b.kind).id;
    if(kind==='frag')this.impact(b);
    else{
     const z=field(kind,b.x,b.y,b.owner,b.team);
     if(kind==='flash')z.targets=Object.values(this.people).filter(p=>p.hp&&(p.team!==z.team||p.id===z.owner)&&
       (p.car<0||V[this.cars[p.car].type].exposed)&&inside(z,p.x,p.y)).map(p=>p.id);
     this.fields.push(z);
    }
    return false;
   }
   b.vy+=cfg.fighter.gravity*f.gravityMult*dt;
   const x=b.x+b.vx*dt,y=b.y+b.vy*dt;
   if(x<0||x>this.map.width||this.blocked(x,b.y))b.vx*=f.bounceWallX;else b.x=x;
   if(y>=ground(this.map,b.x)||this.blocked(b.x,y)||this.map.decks.some(r=>point(r,b.x,y))){
    b.vy*=f.bounceY;b.vx*=f.bounceFloorX;
   }else b.y=y;
   return true;
  }
  if(b.guide){
   const lose=reason=>{b.guide='';this.event('lost',b.x,b.y,reason,b.owner)};
   const u=this.inputs.get(b.owner),t=this.cars[b.target];
   for(const v of this.cars)if(v.hp&&v.team!==b.team){
    if(!b.guide)break;
    const distance=dist(v,b);
    if(distance<800&&(v.warning!==2||distance<Math.hypot(v.from-v.x,v.fromY-v.y))){
     v.warning=2;v.from=b.x;v.fromY=b.y;
    }
    if(v.shield&&distance<vehicleSpec(v).deflectRadius){
     const heat=V[v.type].air;
     lose(heat?'热诱弹干扰':'烟幕干扰');
     if(heat){b.vy=-b.speed*.86;b.vx*=.54}
     else {b.vx*=.92;b.vy=-Math.max(Math.abs(b.vy),b.speed*.38)}
     if(this.course&&b.owner==='drone')this.course.evaded=true;
    }
   }
   const a=Math.atan2(b.vy,b.vx),to=g.guide==='beam'?u:t;
   const delta=to?angle(b,to)-a:0,turn=Math.atan2(Math.sin(delta),Math.cos(delta));
   if(b.guide==='beam'){
    if(!p?.hp||p.car>=0||p.meleeSlashTimer>0||p.slot!=='beam'||!u?.alt)lose('引导中断');
    else if(!this.clear(p,b))lose('激光受阻');
   }else if(b.guide==='lock'){
    if(!t?.hp)lose('目标消失');
    else if(t.shield)lose(V[t.type].air?'热诱弹干扰':'烟幕干扰');
    else if(Math.abs(turn)>g.cone)lose('超出视角');
    else if(b.age>g.duration)lose('追踪超时');
    else if(!this.clear(b,t))lose('视线受阻');
   }
   if(b.guide&&b.age>g.boost){
    const limit=(b.mod==='servo'?launcherStats({type:b.type,mod:b.mod}).turn:g.turn)*dt;
    const next=a+clamp(turn,-limit,limit);
    b.vx=b.speed*Math.cos(next);b.vy=b.speed*Math.sin(next);
   }
  }
  if(!shell)b.vy+=(g.gravity||0)*step;
  const steps=Math.max(1,Math.ceil(Math.hypot(b.vx,b.vy)*step/8)),h=step/steps;
  for(let i=0;i<steps;i++){
   b.x+=b.vx*h;b.y+=b.vy*h;
   if(shell){b.y+=g.gravity*h*h/2;b.vy+=g.gravity*h}
   if(b.x<0||b.x>this.map.width||(!shell&&b.y< -950))return false;
   const wall=this.walls.find(r=>r.hp&&point(r,b.x,b.y));
   const person=Object.values(this.people).find(a=>!a.waiting&&a.hp&&a.team!==b.team&&(a.car<0||V[this.cars[a.car].type].exposed)&&Math.abs(b.x-a.x)<13&&b.y>a.y-(a.crouch?9:24)&&b.y<a.y+24);
   const hit=wall||person||this.cars.find(v=>v.hp&&v.team!==b.team&&Math.abs(b.x-v.x)<V[v.type].w/2&&Math.abs(b.y-v.y)<V[v.type].h/2);
   if(hit||b.y>=ground(this.map,b.x)||(!shell&&this.map.decks.some(d=>point(d,b.x,b.y)))){this.impact(b,hit);return false}
  }
  return b.age<b.life;
 }
 bot(p){return decide(this,p,clean())}
 step(){
  if(this.over||this.course?.done||this.course?.failed)return;
  if(this.time<0){
   this.inputs.clear();this.time=Math.min(0,this.time+dt);
   if(this.time>-1e-7)this.time=0;
   return;
  }
  this.time+=dt;
  this.checkDevices();
  advanceFields(this.fields,dt,(z,spec)=>{
   burnShields(this.walls,z,spec.damage);
   const source={type:'fire',gun:'fire',owner:z.owner,team:z.team,x:z.x,y:z.y,pen:spec.pen,vehicleDmgMult:spec.vehicleDmgMult};
   for(const p of Object.values(this.people))if((p.car<0||V[this.cars[p.car].type].exposed)&&inside(z,p.x,p.y))this.hurt(p,spec.damage,source);
   for(const v of this.cars)if(v.hp&&inside(z,v.x,v.y))this.damage(v,spec.damage,source);
  });
  if(this.walls.some(r=>r.kind==='shield'&&!r.hp))this.walls=this.walls.filter(r=>r.kind!=='shield'||r.hp>0);
  if(this.smokes.length)this.smokes=this.smokes.filter(o=>o.until>this.time);
  for(const v of this.cars){
   v.drive=v.lift=0;v.brake=false;v.incoming=v.warning===2;v.warning=0;
   v.shield=Math.max(0,v.shield-dt);v.def=Math.max(0,v.def-dt);
   v.cd=v.cd.map(t=>Math.max(0,t-dt));v.recoil=Math.max(0,(v.recoil||0)-dt*4);
  }
  for(const p of Object.values(this.people).sort((a,b)=>Number(a.bot)-Number(b.bot))){
   if(p.retired)continue;
   if(!p.hp){if((p.respawn-=dt)<=0)this.reset(p);continue}
   for(const k of ['cd','frag','immune'])p[k]=Math.max(0,p[k]-dt);
   if(p.offline){
    if(!p.waiting){
     const idle=clean();
     if(p.car<0&&!this.map.only)this.input(p,idle);
     else tickSoldier(p,idle,()=>{});
    }
    continue;
   }
   const u=p.bot?this.bot(p):this.inputs.get(p.id)||clean();
   this.input(p,u);
   const aboard=this.cars[p.car];
   if(aboard&&!this.course&&!p.waiting){
    const row=duty(p,aboard.type);
    row.aboard++;
    if(aboard.crew[0]===p.id)row.driving++;
   }
   for(const k of ['seat','use','jump','flare','frag','reload','slot','roll','gadget','melee'])u[k]=false;
  }
  for(const v of this.cars)if(!v.target)this.move(v);
  contacts(this);
  for(const v of this.cars)if(v.hp&&!v.target)this.finishMove(v);
  this.shots=this.shots.filter(b=>this.projectile(b));
  if(this.course){courseTick(this,this.people.me,this.cars[this.people.me.car]);this.course.failed=failure(this)}
  else if(Math.max(...Object.values(this.score))>=R.score||this.time>=R.seconds)this.over=this.score.blue===this.score.red?'平局':this.score.blue>this.score.red?'蓝队胜利':'红队胜利';
  while(this.events.length&&this.events[0].t<this.time-.9)this.events.shift();
 }
}
