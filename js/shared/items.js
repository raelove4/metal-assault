import {MAX_RANK,rankLabel} from '../config/rankData.js';
import {catalog,item,itemId} from '../config/itemCatalog.js';
import {gunProgress} from '../config/gunData.js';
import {trainingSkins} from '../config/paintData.js';
import {vehicles} from '../config/vehicles.js';
export {catalog,item,itemId};

const includes=(list,key)=>Array.isArray(list)&&list.includes(key);
// 仅这些类型允许账本显式授权。称号仍由成就系统维护。
export const ledgerTypes=Object.freeze(['part','weaponSkin','vehicleSkin','avatar','visors','tracers']);
export function unlockSources(p,id,{records}={}){
 const row=item(id);
 if(!row)return [];
 const {source,type,field,key,level,weapon,challenge}=row;
 if(type==='weapon'&&source==='rank'){
  const stage=p?.level??1;
  return Number.isSafeInteger(stage)&&stage>=level&&stage<=MAX_RANK?['rank']:[];
 }
 const result=[];
 if(source==='free')return ['free'];
 if(type==='outfit')return row.members.every(id=>owns(p,id))?['complete']:[];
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
 if(!row||row.type==='outfit')return false;
 if(row.type==='weaponSkin'&&row.weapon&&!owns(p,itemId('weapon',row.weapon)))return false;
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
  if(row.type==='outfit'){
   const parts=inventory.part??=[];
   if(!Array.isArray(parts))return false;
   for(const member of row.members)if(!owns(p,member))parts.push(item(member).key);
   return true;
  }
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

export function unlockHint(id){
 const row=item(itemId('weapon',id));
 return row?.source==='rank'?rankLabel(row.level)+' 解锁':'专用装备';
}
// 靶场显式传入 practice，其余配装按军衔核验。临时拾取、军备和 Bot 不写入账号配装。
export function legalGuns(raw,profile,practice=false){
 const kit={...raw};
 const allowed=(id,slot)=>canEquip(profile,itemId('weapon',id),{slot,practice});
 const first=allowed(kit.primaryId,'primary')?kit.primaryId:'m4a1';
 const second=kit.primary2Id!==first&&allowed(kit.primary2Id,'primary')?kit.primary2Id:
  Object.values(catalog).find(r=>r.type==='weapon'&&r.key!==first&&allowed(r.key,'primary'))?.key??null;
 const side=allowed(kit.secondaryId,'secondary')?kit.secondaryId:'deagle';
 for(const [key,id,parts] of [['primaryId',first,'attachments'],['primary2Id',second,'attachments2'],['secondaryId',side,'sideAttachments']]){
  if(!id||kit[key]!==id)kit[parts]={};
  kit[key]=id;
 }
 return kit;
}

// 仅在可信存档读取边界转换旧商品记录。后续正常保存时落盘，不另写交易。
export function migrateParts(profile){
 if(!profile)return profile;
 const inv=profile.rewardBook?.inventory;
 const legacy=Array.isArray(inv?.outfit)?inv.outfit:[];
 const parts=new Set(Array.isArray(inv?.part)?inv.part:[]);
 const add=id=>{
  const row=item(id);
  if(row?.type==='outfit')for(const member of row.members)parts.add(item(member).key);
  if(row?.type==='part'&&row.source==='shop')parts.add(row.key);
 };
 for(const key of legacy)add(itemId('outfit',key));
 if(Array.isArray(profile.purchases))for(const entry of profile.purchases)add(entry?.sku);
 if(!legacy.length&&parts.size===(inv?.part?.length??0))return profile;
 const inventory={...inv,part:[...parts]};
 delete inventory.outfit;
 return {...profile,rewardBook:{paid:{},recent:[],pending:[],...profile.rewardBook,inventory}};
}
