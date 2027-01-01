// 一次挥击锁定起手方向。若跨帧越过有效窗口，按重叠区间采样一次。
export function swing(w,angle){
 return {w,angle,elapsed:0,done:false};
}
export function advanceSwing(s,dt,resolve){
 if(!s||s.done)return;
 const {w,angle}=s,prev=s.elapsed;
 s.elapsed+=dt;
 if(s.elapsed<w.windup)return;
 const end=w.windup+w.active;
 const inside=(dx,dy)=>Math.hypot(dx,dy)<=w.meleeRange&&
  Math.cos(Math.atan2(dy,dx)-angle)>=Math.cos(w.arc*Math.PI/360);
 if(prev<end&&resolve(w,inside,angle))s.done=true;
 if(s.elapsed>=end)s.done=true;
}

import {entry} from './hitbox.js';
// 护盾先截击，墙体与门始终阻挡。一次有效采样可扫中多个目标，不逐帧重复扣血。
export function sweep(x,y,walls,inside,targets,center,damage,shield){
 const clear=(dx,dy,skip)=>!walls.some(z=>z!==skip&&entry(x,y,dx,dy,z)<=1);
 for(const z of walls)if(z.kind==='shield'&&z.hp){
  const dx=z.x+7-x,dy=z.y+28-y;
  if(inside(dx,dy)&&clear(dx,dy,z)){shield(z);return true}
 }
 let hit=false;
 for(const v of targets){
  const t=center(v),dx=t.cx-x,dy=t.cy-y;
  if(inside(dx,dy)&&clear(dx,dy)){damage(v);hit=true}
 }
 return hit;
}
