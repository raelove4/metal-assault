import {GAMEPLAY_CONFIG as cfg} from '../config/gameplay.js';
export const throws={
 trap:{id:'trap',name:'陷阱夹',short:'陷阱夹',color:'#f6c469',get desc(){return '首名敌人定身 '+this.hold+' 秒'},contact:true,hold:3,radius:15,vehicleDmgMult:0},
 claymore:{id:'claymore',name:'阔剑手雷',short:'阔剑手雷',color:'#ebad69',desc:'敌方步兵触发爆炸',contact:true,radius:17,get vehicleDmgMult(){return cfg.grenade.vehicleDmgMult}},
 antiTank:{id:'antiTank',name:'反坦克手雷',short:'反坦克手雷',color:'#ed8872',desc:'任意载具触发爆炸',contact:true,radius:19,vehicleDmgMult:3},
 frag:{id:'frag',name:'破片手雷',short:'破片雷',color:'#c1d58a',desc:'范围爆炸与击退',get radius(){return cfg.grenade.explosionRadius},get vehicleDmgMult(){return cfg.grenade.vehicleDmgMult}},
 smoke:{id:'smoke',name:'烟雾弹',short:'烟雾弹',color:'#a3dce6',desc:'遮挡视线与制导',radius:116,duration:6,vehicleDmgMult:0},
 flash:{id:'flash',name:'闪光弹',short:'闪光弹',color:'#ffe7a1',desc:'致盲步兵，自效减短',radius:175,duration:2.3,selfScale:.75,vehicleDmgMult:0},
 fire:{id:'fire',name:'燃烧弹',short:'燃烧弹',color:'#ff9461',desc:'持续灼烧，可自伤',radius:96,duration:4,interval:.5,damage:13,vehicleDmgMult:.65,pen:.35}
};
export const throwable=id=>typeof id==='string'&&Object.hasOwn(throws,id)?throws[id]:throws.frag;
export function field(kind,x,y,owner,team){
 const spec=throwable(kind);
 return {kind:spec.id,x,y,owner,team,r:spec.radius,left:spec.duration??0,age:0,ticks:0,targets:[]};
}
export function inside(z,x,y){
 if(z.kind==='fire'&&z.bases){
  const dy=z.bases[Math.round((x-z.x)*5/z.r)+5];
  if(dy==null)return false;
  y-=dy;
 }
 return ((x-z.x)/z.r)**2+((y-z.y)/(z.kind==='fire'?45:z.r))**2<=1;
}
export function obscured(zones,x,y,tx,ty){
 const dx=tx-x,dy=ty-y;
 return zones?.some(z=>{
  if(z.kind!=='smoke')return false;
  const t=Math.max(0,Math.min(1,((z.x-x)*dx+(z.y-y)*dy)/(dx*dx+dy*dy||1)));
  return inside(z,x+t*dx,y+t*dy);
 })||false;
}
export const blinded=(zones,id)=>zones?.some(z=>z.kind==='flash'&&z.targets.includes(id)&&flashTime(z,id)>0);
export function advanceFields(zones,dt,pulse){
 if(!zones)return;
 for(let i=zones.length-1;i>=0;i--){
  const z=zones[i],spec=throws[z.kind];
  if(z.caught!=null){z.left-=dt;if(z.left<=1e-8)zones.splice(i,1);continue}
  if(z.kind==='shield'||spec?.contact){if(z.hp===0)zones.splice(i,1);continue}
  z.age=Math.min(spec.duration,z.age+dt);
  z.left=spec.duration-z.age;
  if(z.kind==='fire'&&pulse){
   while((z.ticks+1)*spec.interval<=z.age+1e-8){z.ticks++;pulse(z,spec)}
  }
  if(z.left<1e-8)zones.splice(i,1);
 }
}

export function flashTime(z,id){
 return Math.max(0,throws.flash.duration*(id===z.owner?throws.flash.selfScale:1)-z.age);
}
export function contactTarget(z,people,cars=[]){
 if(z.caught!=null||!throws[z.kind]?.contact)return;
 if(z.kind==='antiTank')return cars.find(v=>v.hp>0&&Math.abs(v.x-z.x)<=v.w/2+z.r&&Math.abs(v.y-z.y)<=v.h/2+6);
 return people.find(p=>p.alive&&p.team!==z.team&&Math.abs(p.x-z.x)<=z.r+12&&p.bottom>=z.y-7&&p.top<z.y+5);
}
export function immobilize(p,seconds){
 p.trapped=seconds;p.vx=p.vy=p.rollTimer=0;p.onLadder=false;
 p.setStance?.('stand');
}
export function shieldAt(cx,bottom,facing,hp,owner){
 return {kind:'shield',owner,x:cx+(facing<0?-36:22),y:bottom-57,w:14,h:56,hp,maxHp:hp};
}
export function canPlace(z,solids){
 return !solids.some(r=>r.hp!==0&&z.x<r.x+r.w&&z.x+z.w>r.x&&z.y<r.y+r.h&&z.y+z.h>r.y);
}
export function burnShields(zones,z,damage){
 for(const r of zones)if(r.kind==='shield'&&r.hp>0&&inside(z,r.x+r.w/2,r.y+r.h/2))r.hp=Math.max(0,r.hp-damage);
}

// 夹住后保留原实例，停止触发检测。快照携带剩余时间，断线恢复时不重置。
export function closeTrap(z,target,hold=throws.trap.hold){
 z.caught=target.id;z.x=target.x;z.y=target.bottom;z.left=hold;
}
export function floorAt(x,y,surfaces,terrain){
 let floor=terrain?terrain(x):Infinity;
 for(const r of surfaces)if(r.hp!==0&&x>=r.x&&x<=r.x+r.w&&r.y>=y-.01)floor=Math.min(floor,r.y);
 return floor;
}
// 子步长不超过 4px，避免跨过窄平台或高速穿过角色。
export function advanceFire(g,dt,surfaces,bodies,terrain){
 const gravity=cfg.fighter.gravity*cfg.grenade.gravityMult;
 const n=Math.max(1,Math.ceil((Math.abs(g.vx)+Math.abs(g.vy)+gravity*dt)*dt/4));
 const h=dt/n;
 for(let i=0;i<n;i++){
  g.flight=(g.flight||0)+h;
  g.vy+=gravity*h;
  const x=g.x+g.vx*h,y=g.y+g.vy*h;
  const floor=floorAt(x,g.y,surfaces,terrain);
  if(y>=floor&&g.vy>=0){g.x=x;g.y=floor;return true}
  const wall=surfaces.some(r=>r.type!=='oneWay'&&r.hp!==0&&x>r.x&&x<r.x+r.w&&y>r.y&&y<r.y+r.h);
  if(!wall){g.x=x;g.y=y}
  if(!g.dropping&&(wall||bodies.some(b=>!(b.id===(g.owner?.id??g.owner)&&g.flight<.15)&&
   x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h))){
   g.dropping=true;g.vx=0;g.vy=Math.max(240,g.vy);
  }
 }
 return false;
}
// 每簇分别贴合坡面。超出平台、悬崖或高度突变处不延伸火焰。
export function groundFire(z,surfaces,terrain){
 z.bases=[];
 for(let i=-5;i<=5;i++){
  const dx=i*z.r/5,x=z.x+dx;
  const dy=floorAt(x,z.y-48,surfaces,terrain)-z.y;
  z.bases.push(Math.abs(dy)<=48?dy:null);
 }
 z.bases[5]=0;
 return z;
}
