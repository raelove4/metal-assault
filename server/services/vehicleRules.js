import {gunProgress} from '../../js/config/weaponLevels.js';
import {legalGuns} from '../../js/shared/items.js';
import {WEAPONS_DB,findWeaponAttachment} from '../../js/config/weapons.js';
import {normalizeLauncher,required} from '../../js/config/antiArmor.js';
import {Battle,clean} from '../../js/vehicles/simulation.js';
import {maxTicks,unpack} from '../../js/vehicles/drillLog.js';

export function checkedKit(raw,session){
 const profile=session?.profile||{},kit={},denied=[];
 const valid=legalGuns(raw,profile);
 kit.meleeId=valid.meleeId;
 if(raw?.meleeId&&raw.meleeId!==kit.meleeId)denied.push('近战武器');
 for(const [field,parts] of [['primaryId','attachments'],['primary2Id','attachments2'],['secondaryId','sideAttachments']]){
  const id=valid[field];
  if(raw?.[field]&&raw[field]!==id)denied.push('武器');
  kit[field]=id;kit[parts]={};
  if(!id)continue;
  const level=gunProgress(profile,id).level;
  for(const k of ['muzzle','underbarrel','ammo','magazine']){
   const value=valid[parts]?.[k];if(!value||value==='none')continue;
   const part=typeof value==='string'&&findWeaponAttachment(id,k,value);
   if(part&&level>=(part.unlock?.level||1))kit[parts][k]=value;
   else denied.push('配件');
  }
 }
 kit.launcher=normalizeLauncher(raw?.launcher);
 if(required(kit.launcher,profile).length){
  kit.launcher=normalizeLauncher({type:kit.launcher.type});denied.push('制导武器');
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
