import {spec as vehicleSpec} from '../config/vehicleMods.js';
import {vehicles as V,ground,rules} from '../config/vehicles.js';
import {handling as H} from '../config/vehicleHandling.js';

const limit=(x,l,h)=>Math.min(h,Math.max(l,x));
const to=(a,b,n)=>a+limit(b-a,-n,n);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const rad=Math.PI/180;

// 横版左右切换模拟炮塔绕竖轴转动，俯仰独立，不允许从地底扫过。
export function slew(v,wanted,dt){
 const cfg=V[v.type],h=H[v.type],amount=dt*vehicleSpec(v).slew*rad;
 if(cfg.air){
  v.aim=wrap(v.aim+limit(wrap(wanted-v.aim),-amount,amount));
  v.turning=Math.abs(wrap(wanted-v.aim))>.045;
 }else{
  const sign=Math.cos(wanted)<0?-1:1;
  const old=Math.cos(v.aim)<0?-1:1;
  v.yaw=to(v.yaw??old,sign,2*dt/h.cross);
  const side=v.yaw<0?-1:1;
  const elevation=(a,dir)=>wrap(dir*(a-(dir<0?Math.PI:0)-v.tilt));
  const desired=elevation(wanted,sign);
  const next=limit(to(elevation(v.aim,old),desired,amount),-cfg.up*rad,cfg.down*rad);
  const local=limit(next+side*v.tilt,-1.558,1.558);
  v.aim=side<0?Math.PI-local:local;
  v.turning=Math.abs(v.yaw-sign)>.001||Math.abs(next-desired)>(v.type==='gun'?1e-6:.018);
 }
 return !v.turning;
}
function road(m,v,x){
 const half=H[v.type].wheelbase/2,mid=ground(m,x);
 const l=ground(m,x-half),r=ground(m,x+half);
 // 车轴跨越坡脚，车底在坡顶不能穿进地面。
 return {angle:Math.atan2(r-l,half*2),y:Math.min(mid,(l+r)/2)-V[v.type].h/2};
}
function solid(s,v,x,y){
 const d=V[v.type],w=d.w/2,h=d.h/2;
 return s.blocked(x,y,w,h-.1)||d.air&&s.map.decks.some(r=>x+w>r.x&&x-w<r.x+r.w&&y+h>r.y&&y-h<r.y+r.h);
}
function slide(s,v,axis,distance){
 if(!distance||!H[v.type]||!V[v.type].speed)return 0;
 const d=V[v.type],from=v[axis],horizontal=axis==='x';
 const low=horizontal?d.w/2:rules.ceiling,high=horizontal?s.map.width-d.w/2:ground(s.map,v.x)-d.h/2;
 const end=limit(from+distance,low,high);
 const tryAt=value=>{
  const x=horizontal?value:v.x,y=horizontal?(d.air?v.y:road(s.map,v,x).y):value;
  return (!d.air||y+d.h/2<=ground(s.map,x)+.01)&&!solid(s,v,x,y);
 };
 let next=end;
 if(!tryAt(end)){
  let a=from,b=end;
  for(let i=0;i<8;i++){const z=(a+b)/2;if(tryAt(z))a=z;else b=z}
  next=a;
 }
 v[axis]=next;
 if(!d.air)v.y=road(s.map,v,v.x).y;
 return next-from;
}
// 处理复位或地形更新后已有的轻微重叠，不向速度注入反弹能量。
function recover(s,v,d){
 const w=d.w/2,h=d.h/2;
 v.x=limit(v.x,w,s.map.width-w);
 v.y=d.air?limit(v.y,rules.ceiling,ground(s.map,v.x)-h):road(s.map,v,v.x).y;
 if(!solid(s,v,v.x,v.y))return;
 const choices=[];
 for(const r of d.air?[...s.walls,...s.map.decks]:s.walls){
  if(r.hp===0||v.x+w<=r.x||v.x-w>=r.x+r.w||v.y+h<=r.y||v.y-h>=r.y+r.h)continue;
  for(const x of [r.x-w,r.x+r.w+w])choices.push([x,d.air?v.y:road(s.map,v,x).y]);
  if(d.air)for(const y of [r.y-h,r.y+r.h+h])choices.push([v.x,y]);
 }
 const cost=([x,y])=>Math.hypot(x-v.x,y-v.y);
 for(const [x,y] of choices.sort((a,b)=>cost(a)-cost(b))){
  if(x<w||x>s.map.width-w||y<rules.ceiling||y>ground(s.map,x)-h+.01||solid(s,v,x,y))continue;
  v.x=x;v.y=y;v.vx=v.vy=0;return;
 }
}
export function advance(s,v,dt){
 const d=vehicleSpec(v),h=H[v.type];
 if(!d.speed){v.vx=v.vy=0;return}
 recover(s,v,d);
 const facing=v.team==='red'?-1:1,driver=!!v.crew[0],brake=driver&&v.brake;
 const dir=driver&&!brake?v.drive:0;
 const before=v.vx;
 const terrain=d.air?0:road(s.map,v,v.x).angle;
 const slope=limit(1+Math.sin(terrain)*dir*.5,.7,1.12);
 const target=dir*d.speed*(d.air||dir===facing?1:h.reverse)*slope;
 const rate=brake||dir*v.vx<0?h.brake:dir?d.accel:h.coast;
 v.vx=to(v.vx,target,dt*rate);
 const dx=v.vx*dt;
 if(Math.abs(slide(s,v,'x',dx)-dx)>.0001)v.vx=0;
 if(d.air){
  const lift=driver?(brake?0:v.lift*d.lift):92;
  v.vy=to(v.vy,lift,dt*(brake?h.brake:!lift||lift*v.vy<0?h.hover:h.vertical));
  const dy=v.vy*dt;
  if(Math.abs(slide(s,v,'y',dy)-dy)>.0001)v.vy=0;
  const bank=h.bank*v.vx/d.speed+limit((v.vx-before)/dt/d.accel,-1,1)*.052;
  v.tilt+=(bank-v.tilt)*(1-Math.exp(-dt*7));
 }else{
  const surface=road(s.map,v,v.x);
  v.y=surface.y;
  const lean=-h.lean*limit((v.vx-before)/dt/d.accel,-1,1);
  const goal=surface.angle+lean;
  const k=h.spring;
  v.pitchRate=limit((v.pitchRate||0)+dt*(k*k*(goal-v.tilt)-1.65*k*(v.pitchRate||0)),-1.55,1.55);
  v.tilt=limit(v.tilt+v.pitchRate*dt,-.52,.52);
 }
}
// 将轮胎压缩量限制在轮拱内，仅影响表现。两个方向沿各自真实轴距取样。
export function suspension(s,v){
 const h=H[v.type];if(!h.wheelbase)return;
 const d=V[v.type],half=h.wheelbase/2;
 const travel=x=>limit(ground(s.map,v.x+x)-v.y-d.h/2-x*Math.sin(v.tilt),-4,4);
 v.axles=[travel(-half),travel(half)];
}
export function wheelTravel(v,x){
 if(!v.axles)return 0;
 const t=limit(.5+x/H[v.type].wheelbase,0,1);
 return v.axles[0]*(1-t)+v.axles[1]*t;
}
function separate(s,a,b,pass){
 const da=V[a.type],db=V[b.type];
 const dx=b.x-a.x,dy=b.y-a.y;
 const overlapX=(da.w+db.w)*.5-Math.abs(dx),overlapY=(da.h+db.h)*.5-Math.abs(dy);
 if(overlapX<=0||overlapY<=0)return;
 if(a.team===b.team){
  // 单通道允许友车错车，避免堵住车库和固定炮位。
  if(!pass&&a.crew[0]&&b.crew[0]&&a.vx*b.vx<0){a.vx*=.95;b.vx*=.95}
  return;
 }
 const vertical=(da.air||db.air)&&overlapY<overlapX&&Math.abs(dy)>8;
 const axis=vertical?'y':'x',speed=vertical?'vy':'vx';
 const normal=(vertical?dy:dx)<0?-1:1;
 const penetration=vertical?overlapY:overlapX;
 const ia=vertical&&!da.air?0:1/H[a.type].mass,ib=vertical&&!db.air?0:1/H[b.type].mass;
 if(!(ia+ib))return;
 const weight=ia/(ia+ib),closing=(a[speed]-b[speed])*normal;
 if(closing>0){
  const impulse=normal*closing;
  a[speed]-=impulse*weight;b[speed]+=impulse*(1-weight);
  if(!pass&&closing>115)s.event('metal',(a.x+b.x)/2,(a.y+b.y)/2,'接触');
 }
 // 被墙体卡住的一侧不吸收位移。推挤永远不转化为地面车辆的竖直速度。
 const moved=ia?Math.abs(slide(s,a,axis,-normal*penetration*weight)):0;
 const back=ib?Math.abs(slide(s,b,axis,normal*(penetration-moved))):0;
 if(ia&&penetration-moved-back>.001)slide(s,a,axis,-normal*(penetration-moved-back));
}
export function contacts(s){
 const active=s.cars.filter(v=>v.hp&&!v.target);
 for(let pass=0;pass<3;pass++)for(let i=0;i<active.length;i++)
  for(let j=i+1;j<active.length;j++)separate(s,active[i],active[j],pass);
 for(const v of active){
  suspension(s,v);
  const d=vehicleSpec(v),h=H[v.type],id=v.crew[0],speed=Math.abs(v.vx);
  if(!id||!h.ram||speed<h.ram||s.course||s.map.only)continue;
  for(const p of Object.values(s.people)){
   if(!p.hp||p.waiting||p.team===v.team||p.car>=0||p.immune>0||p.ramUntil>s.time)continue;
   const lead=(p.x-v.x)*Math.sign(v.vx);
   if(lead<d.w/2-12||lead>d.w/2+12||Math.abs(p.y-v.y)>d.h/2+21)continue;
   p.ramUntil=s.time+1;
   const damage=Math.round(h.impact*limit(speed/d.speed,.4,1));
   s.hurt(p,damage,{owner:id,model:v.type,team:v.team,x:v.x},Math.min(speed*1.5,270));
   v.vx*=.76;
  }
 }
}
