import {hint as keyHint} from '../core/preferences.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { VISUAL_CONFIG } from '../config/visualConfig.js';

export const fraction=(value,max)=>max>0?Math.min(1,Math.max(0,value/max)):0;
export function clock(seconds){
  const n=Math.max(0,Math.ceil(seconds||0));
  return [Math.floor(n/60),n%60].map(k=>String(k).padStart(2,'0')).join(':');
}
export function onRadar(me,f){
  if(!me||!f?.alive||f.disconnected)return false;
  return f.team===me.team||f.radarRevealTimer>0||
    Math.hypot((f.cx??f.x)-(me.cx??me.x),(f.cy??f.y)-(me.cy??me.y))<=GAMEPLAY_CONFIG.radar.nearbyEnemyDistance;
}
export function rankedTeam(fighters,team){
  return fighters.filter(f=>f.team===team).sort((a,b)=>(b.hot?.points??0)-(a.hot?.points??0)||b.kills-a.kills||a.deaths-b.deaths||b.assists-a.assists);
}
export function boardOpen(s){
  return !!s.keys.Tab&&!s.showTacticalMap&&!s.isPaused;
}
export function ammoInfo(p){
  const w=p.weapon,ammo=p.ammo[p.weaponIdx]??0,reserve=p.reserveAmmo[p.weaponIdx]??0;
  const low=!w.isMelee&&ammo<=Math.max(1,Math.floor(w.mag*VISUAL_CONFIG.hud.lowAmmoRatio));
  const shell=w.reloadType==='shell';
  let progress=fraction(ammo,w.mag),hint=shell?'逐发装填':w.auto?'全自动':'单发';
  if(p.gadgetCastTimer>0){
    progress=1-fraction(p.gadgetCastTimer,p.gadgetCastTotal);
    hint=p.gadget.short+' · '+p.gadgetCastTimer.toFixed(1)+'s';
  }else if(p.reloadTimer>0){
    progress=1-fraction(p.reloadTimer,p.reloadTotal);
    hint=(shell&&ammo?'装填 · '+keyHint('Mouse0')+'打断':'换弹中')+' '+p.reloadTimer.toFixed(1)+'s';
  }else if(p.isAimingGrenade)hint='松开 G 投掷';
  else if(w.isMelee)hint='近战 · '+w.meleeRange+'px · '+w.fireRate+'s';
  else if(!ammo&&!reserve)hint='弹药耗尽 · 切换武器';
  else if(low&&reserve)hint=keyHint('KeyR')+'  换弹';
  else if(!reserve)hint='无备弹';
  else if(w.silentRadar)hint+=' · 消音';
  return {ammo,reserve,low,hint,progress};
}
