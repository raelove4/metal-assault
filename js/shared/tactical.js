import {GAMEPLAY_CONFIG as cfg} from '../config/gameplay.js';
export const throws={
 frag:{id:'frag',name:'破片手雷',short:'破片雷',color:'#c1d58a',desc:'范围爆炸与击退',get radius(){return cfg.grenade.explosionRadius},get vehicleDmgMult(){return cfg.grenade.vehicleDmgMult}},
 smoke:{id:'smoke',name:'烟雾弹',short:'烟雾弹',color:'#a3dce6',desc:'遮挡视线与制导',radius:116,duration:6,vehicleDmgMult:0},
 flash:{id:'flash',name:'闪光弹',short:'闪光弹',color:'#ffe7a1',desc:'干扰敌方步兵视野',radius:175,duration:2.3,vehicleDmgMult:0},
 fire:{id:'fire',name:'燃烧弹',short:'燃烧弹',color:'#ff9461',desc:'持续灼烧敌方',radius:96,duration:4,interval:.5,damage:13,vehicleDmgMult:.65,pen:.35}
};
export const throwable=id=>typeof id==='string'&&Object.hasOwn(throws,id)?throws[id]:throws.frag;
export function field(kind,x,y,owner,team){
 const spec=throwable(kind);
 return {kind:spec.id,x,y,owner,team,r:spec.radius,left:spec.duration,age:0,ticks:0,targets:[]};
}
export function inside(z,x,y){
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
export const blinded=(zones,id)=>zones?.some(z=>z.kind==='flash'&&z.targets.includes(id));
export function advanceFields(zones,dt,pulse){
 if(!zones)return;
 for(let i=zones.length-1;i>=0;i--){
  const z=zones[i],spec=throws[z.kind];
  z.age=Math.min(spec.duration,z.age+dt);
  z.left=spec.duration-z.age;
  if(z.kind==='fire'&&pulse){
   while((z.ticks+1)*spec.interval<=z.age+1e-8){z.ticks++;pulse(z,spec)}
  }
  if(z.left<1e-8)zones.splice(i,1);
 }
}
