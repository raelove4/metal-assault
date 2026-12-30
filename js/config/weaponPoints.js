import {PICKUP_DEFAULTS} from '../shared/weaponPickups.js';

// 左侧中心及平台顶面，右侧按地图宽度镜像。显式 weaponPickups（含空数组）优先。
export const RPG_LAYOUT={
  port_s:[840,405], twin_towers:[1120,445], maginot_s:[840,418], maginot_m:[980,430],
  dust_relay:[880,504], neon_cross:[580,428], iron_works:[966,403], memory_forest:[840,340]
};
export function installWeaponPoints(maps){
  for(const [key,[left,floor]] of Object.entries(RPG_LAYOUT)){
    const map=maps[key];
    map.weaponPickups??=[left,map.width-left].map((cx,i)=>({
      ...structuredClone(PICKUP_DEFAULTS),id:'rpg_'+(i+1),
      x:cx-PICKUP_DEFAULTS.w/2,y:floor-PICKUP_DEFAULTS.h
    }));
  }
}
