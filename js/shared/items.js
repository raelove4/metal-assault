import {catalog,item,itemId} from '../config/itemCatalog.js';
import {gunProgress} from '../config/gunData.js';
import {trainingSkins} from '../config/paintData.js';
import {vehicles} from '../config/vehicles.js';
export {catalog,item,itemId};

const includes=(list,key)=>Array.isArray(list)&&list.includes(key);
// 仅这些类型允许账本显式授权。称号仍由成就系统维护。
export const ledgerTypes=Object.freeze(['weapon','weaponSkin','vehicleSkin','avatar','visors','tracers']);
export function unlockSources(p,id,{records}={}){
 const row=item(id);
 if(!row)return [];
 const {source,type,field,key,level,weapon,challenge}=row;
 const result=[];
 if(source==='free')return ['free'];
 if(source==='bundle')return owns(p,row.bundle)?['bundle']:[];
 if(source==='shop'&&includes(p?.rewardBook?.inventory?.[type],key))return ['purchase'];
 if(field&&includes(p?.[field],key)){
  const bought=Array.isArray(p.purchases)&&p.purchases.some(entry=>entry?.sku===id);
  result.push(bought?'purchase':'legacy');
 }
 if(source==='rank'&&Number.isSafeInteger(p?.level)&&p.level>=level)result.push('rank');
 if(source==='training'&&trainingSkins(records??p?.vehicleCourses).includes(key))result.push('training');
 if(source==='achievement'&&p?.achievements?.unlocked?.[key]===true)result.push('achievement');
 if(source==='gunLevel'||source==='mastery'){
  const s=gunProgress(p,weapon);
  if(level?s.level>=level:s.level===s.max&&Object.entries(challenge).every(([k,n])=>s[k]>=n))result.push(source);
 }
 if(ledgerTypes.includes(type)&&includes(p?.rewardBook?.inventory?.[type],key))result.push('reward');
 return result;
}
export const owns=(p,id,context)=>unlockSources(p,id,context).length>0;
export function canEquip(p,id,context={}){
 const row=item(id);
 if(!row)return false;
 if(row.source==='shop'&&row.weapon&&!owns(p,itemId('weapon',row.weapon)))return false;
 const {slot,weapon,vehicle,practice}=context;
 if(slot==='infantry'){
  if(row.type!=='weapon'||row.slot==='launcher')return false;
 }else if(slot!==undefined&&slot!==row.slot)return false;
 if(weapon!==undefined&&weapon!==row.weapon)return false;
 if(vehicle!==undefined&&(row.type!=='vehicleSkin'||typeof vehicle!=='string'||!Object.hasOwn(vehicles,vehicle)||
   (row.types&&!row.types.includes(vehicle))))return false;
 return (practice===true&&row.type==='weapon')||owns(p,id,context);
}
// 复用永久授权字段。由结算逻辑在副本上调用，不接受外部指定的存档字段。
export function grantLegacy(p,id){
 const row=item(id);
 if(row?.source==='shop'&&!owns(p,id)){
  const book=p.rewardBook??={paid:{},recent:[],pending:[],inventory:{}};
  const inventory=book.inventory??={};
  const list=inventory[row.type]??=[];
  if(!Array.isArray(list))return false;
  list.push(row.key);
  return true;
 }
 if(!row?.field||row.source!=='legacy'||owns(p,id))return false;
 const list=p[row.field]??=[];
 if(!Array.isArray(list))return false;
 list.push(row.key);
 return true;
}

// 房间只传服务端已核验的外观编号，不带库存。
export function equippedEffects(profile){
 const checked=(type,id)=>canEquip(profile,itemId(type,id))&&id!=='default'?id:undefined;
 return {visor:checked('visors',profile?.equippedVisor),tracer:checked('tracers',profile?.equippedTracer)};
}
