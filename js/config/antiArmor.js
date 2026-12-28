import {gunProgress} from './weaponLevels.js';
import {arms} from './vehicles.js';
export const launchers={
 rpg:{title:'标准 RPG',hint:'直射高爆 · 请在主武器栏装备 RPG',mods:{}},
 beam:{title:'追光 · 驾束',hint:'箱旁 3 领取 · 4 切换 · 持续按住右键引导',mods:{
  servo:{level:2,name:'伺服导引器',hint:'转向更快，装填更慢',changes:{turn:2.85,cd:3.8}},
  brace:{level:4,name:'轻量托架',hint:'引导移速提高，少带一枚',changes:{slow:.62,ammo:3}}
 }},
 seeker:{title:'猎空 · 软锁',hint:'箱旁 4 领取 · 5 切换 · 保持视线直到锁定',mods:{
  optic:{level:2,name:'窄角热像镜',hint:'锁定更快，捕获圈缩小',changes:{lock:.78,ring:65}},
  pack:{level:4,name:'扩容弹架',hint:'多带一枚，装填更慢',changes:{ammo:4,cd:4.35}}
 }}
};
export function normalizeLauncher(raw){
 const type=typeof raw?.type==='string'&&Object.hasOwn(launchers,raw.type)?raw.type:'rpg';
 const mod=typeof raw?.mod==='string'&&Object.hasOwn(launchers[type].mods,raw.mod)?raw.mod:'stock';
 return {type,mod};
}
export function launcherStats(raw){
 const {type,mod}=normalizeLauncher(raw);
 return {...arms[type],...launchers[type].mods[mod]?.changes};
}
export function required(raw,profile){
 const {type,mod}=normalizeLauncher(raw);
 const level=launchers[type].mods[mod]?.level||1;
 return gunProgress(profile,type).level<level?['枪械 Lv.'+level+' 解锁']:[];
}
export const courseKey=uid=>'ma_h5_vehicle_course_v1:'+(uid||'guest');
export function courseRecords(uid){
 try{const a=JSON.parse(localStorage.getItem(courseKey(uid)));if(Array.isArray(a))return a}catch{}
 return [];
}
// 横版车头按阵营固定，正反面相对车体角度划分。侧面包括顶甲、底甲。
export function armorZone(v,dir){
 if(!['tank','apc','jeep','medic'].includes(v.type))return {name:'',mult:1};
 const dot=Math.cos(dir-(v.tilt||0))*(v.team==='red'?-1:1);
 return dot>.8?{name:'正面',mult:.8}:dot<-.8?{name:'背面',mult:1.3}:{name:'侧面',mult:1};
}
