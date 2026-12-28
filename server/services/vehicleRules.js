import {WEAPON_COSTS,DEFAULT_UNLOCKED_WEAPONS} from '../../js/config/progressionConfig.js';
import {WEAPONS_DB,findWeaponAttachment} from '../../js/config/weapons.js';
import {normalizeLauncher,required} from '../../js/config/antiArmor.js';
import {Battle,clean} from '../../js/vehicles/simulation.js';
import {maxTicks,unpack} from '../../js/vehicles/drillLog.js';

export function checkedKit(raw,session){
 const profile=session?.profile||{},kit={},denied=[];
 const own=id=>DEFAULT_UNLOCKED_WEAPONS.includes(id)||WEAPON_COSTS[id]===0||profile.unlockedWeapons?.includes(id);
 const fields=[['primaryId','attachments','primary','m4a1'],['primary2Id','attachments2','primary',null],['secondaryId','sideAttachments','secondary','deagle']];
 for(const [field,parts,slot,fallback] of fields){
  let id=raw?.[field];
  if(typeof id!=='string'||!Object.hasOwn(WEAPONS_DB,id)||WEAPONS_DB[id].slot!==slot||!own(id)||id===kit.primaryId){
   if(id)denied.push('武器');id=fallback;
  }
  if(field==='primary2Id'&&!id)id=kit.primaryId==='lmg'?'m4a1':'lmg';
  kit[field]=id;kit[parts]={};
  const stats=profile.weaponStats?.[id]||{};
  const progress={kills:Math.max(stats.kills||0,profile.weaponKills?.[id]||0),wins:stats.wins||0,headshots:stats.headshots||0};
  for(const k of ['muzzle','underbarrel','ammo','magazine']){
   const value=raw?.[parts]?.[k];if(!value||value==='none')continue;
   const part=typeof value==='string'&&findWeaponAttachment(id,k,value);
   if(part&&Object.entries(part.unlock||{}).every(([key,n])=>progress[key]>=n))kit[parts][k]=value;
   else denied.push('配件');
  }
 }
 kit.launcher=normalizeLauncher(raw?.launcher);
 if(required(kit.launcher,session?.account?.vehicleCourses).length){
  kit.launcher=normalizeLauncher(null);denied.push('制导武器');
 }
 // 其余属性在共享 equip() 中按游戏目录计算，不接受传入的属性数值。
 kit.perks=raw?.perks||{};
 for(const k of ['armorId','gadgetId','throwableId'])if(typeof raw?.[k]==='string')kit[k]=raw[k];
 return {kit,notice:denied.length?'已替换未核验的'+[...new Set(denied)].join('、'):''};
}
export async function verifyCourse(i,log){
 if(![0,1,2,3,4].includes(i)||!Array.isArray(log)||!log.length||log.length>maxTicks)return false;
 const game=new Battle('drill',i);
 let ticks=0;
 for(const row of log){
  if(!Array.isArray(row)||row.length!==5||!Number.isInteger(row[0])||row[0]<1||ticks+row[0]>maxTicks||
     !Number.isInteger(row[1])||!Number.isFinite(row[2])||!Number.isFinite(row[3])||typeof row[4]!=='string')return false;
  const u=clean(unpack(row));
  for(let j=0;j<row[0];j++){
   game.inputs.set('me',{...u});game.step();
   if(game.course.failed)return false;
   if(game.course.done)return true;
   if(++ticks%240===0)await new Promise(resolve=>setImmediate(resolve));
  }
 }
 return false;
}
