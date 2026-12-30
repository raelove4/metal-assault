import {WEAPONS_DB} from '../config/weapons.js';
import {GAMEPLAY_CONFIG} from '../config/gameplay.js';

export const PICKUP_DEFAULTS={
  w:48,h:36,weaponId:'rpg',loadedAmmo:1,reserveAmmo:1,respawnSec:45,
  enabled:true,modes:['arms_race'],allowRefill:false
};

export function createPickup(points,x,y){
  let n=1;
  while(points.some(p=>p.id==='wp_'+n))n++;
  return {...structuredClone(PICKUP_DEFAULTS),id:'wp_'+n,x,y};
}

export function validatePoints(map){
  const points=map.weaponPickups===undefined?[]:map.weaponPickups;
  if(!Array.isArray(points))throw Error('武器点必须是数组');
  const ids=new Set();
  for(const p of points){
    if(typeof p?.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(p.id)||ids.has(p.id))throw Error('武器点编号重复或无效');
    ids.add(p.id);
    const w=WEAPONS_DB[p.weaponId];
    if(typeof p.weaponId!=='string'||!['primary','secondary'].includes(w?.slot))throw Error('请选择主武器或副武器');
    if(![p.x,p.y,p.w,p.h].every(Number.isFinite)||p.x<0||p.y<0||p.w<=0||p.h<=0||
      p.x+p.w>map.width||p.y+p.h>map.height)throw Error(p.id+' 拾取范围越界');
    if(!Number.isSafeInteger(p.loadedAmmo)||p.loadedAmmo<0||p.loadedAmmo>w.mag||
      !Number.isSafeInteger(p.reserveAmmo)||p.reserveAmmo<0||p.loadedAmmo+p.reserveAmmo<1||
      !Number.isFinite(p.respawnSec)||p.respawnSec<=0||!Number.isSafeInteger(Math.round(p.respawnSec*1000))||
      Math.round(p.respawnSec*1000)<1)throw Error(p.id+' 请检查弹匣容量、备弹及刷新时间');
    if(typeof p.enabled!=='boolean'||typeof p.allowRefill!=='boolean'||!Array.isArray(p.modes)||
      !p.modes.length||p.modes.some(id=>typeof id!=='string'||!/^[a-z0-9_]+$/.test(id)))
      throw Error(p.id+' 请检查开关及适用模式');
  }
  return points;
}

export function overlapsPoint(p,point){
  const f=GAMEPLAY_CONFIG.fighter;
  return p.x+f.width>point.x && p.x<point.x+point.w &&
    p.y+f.height[p.stance]>point.y && p.y<point.y+point.h;
}

// 对局实际武器决定资格。账号解锁表不参与。
export function pickupSlot(guns,id){
  if(guns.some(g=>g?.id===id))return {reason:'已携带该武器'};
  const primary=WEAPONS_DB[id].slot==='primary';
  const slot=(primary?[0,1]:[2]).find(i=>!guns[i]);
  return slot===undefined?{reason:primary?'主武器栏已满':'副武器栏已满'}:{slot};
}
