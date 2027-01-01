import {itemId,canEquip} from './items.js';
import {ACHIEVEMENTS} from '../config/achievements.js';
import {excludedMatch} from './dailyMissions.js';
import {PROGRESSION_CONFIG} from '../config/progressionConfig.js';

const safe=n=>Number.isSafeInteger(n)&&n>0?n:0;
function add(stats,key,n){stats[key]=safe(stats[key])+safe(n)}
function vehicles(stats,rows){
 for(const [type,row] of Object.entries(rows||{})){
  add(stats,'vehicleKills',row?.kills);
  if(type==='medic')add(stats,'healing',row?.healing);
  if(type==='apache'||type==='hawk')add(stats,'airKills',row?.kills);
 }
}
function unlock(book){
 for(const a of ACHIEVEMENTS){
  if(safe(book.stats[a.stat])>=a.target)book.unlocked[a.id]=true;
 }
 return book;
}
// 仅在旧档没有成就记录时回填。车辆分项不再叠加到总击杀，近期战报也不重复计入。
export function achievementBook(p){
 if(!p.achievements){
  const stats={};
  for(const q of ['match','bot']){
   const row=p.statsByMode?.[q];
   for(const key of ['matches','wins','kills','assists','headshots'])add(stats,key,row?.[key]);
   if(q==='match')add(stats,'onlineWins',row?.wins);
   vehicles(stats,p.vehicleStats?.[q]);
  }
  p.achievements={stats,unlocked:{},title:''};
 }
 return unlock(p.achievements);
}
// 调用方在战报去重之后调用。新增进度只消费本次结算，不读客户端自报的累计值。
export function advanceAchievements(p,r){
 const book=achievementBook(p);
 if(excludedMatch(r)||!['match','bot'].includes(r.queueType)||r.quit||r.idle)return;
 const stats=book.stats;
 add(stats,'matches',1);
 if(r.result==='win'){
  add(stats,'wins',1);
  if(r.queueType==='match')add(stats,'onlineWins',1);
 }
 add(stats,'kills',r.kills);
 add(stats,'meleeKills',Math.min(safe(r.kills),safe(r.meleeKills)));
 add(stats,'assists',r.assists);
 const xp=PROGRESSION_CONFIG.settlement.xp;
 const heads=r.mode==='hardpoint'&&r.hot?r.headshots:xp.headshot?(r.xpGained-xp[r.result]-r.kills*xp.kill-r.assists*xp.assist)/xp.headshot:r.headshots;
 add(stats,'headshots',Math.min(safe(heads),safe(r.kills)));
 if(['联合战场','纯载具'].includes(r.mode)){
  vehicles(stats,r.vehicles);
  // 旧车型统计没有敌我标记，反装甲只用新战报的敌方摧毁数，含步兵 AT。
  add(stats,'destroyed',r.enemyVehicles);
 }
 unlock(book);
}
export function wearTitle(p,id){
 const b=achievementBook(p);
 if(id!==''&&!canEquip(p,itemId('title',id)))return false;
 b.title=id;
 return true;
}
export function currentTitle(p){
 const b=achievementBook(p);
 return ACHIEVEMENTS.find(a=>a.id===b.title&&canEquip(p,itemId('title',a.id)));
}
