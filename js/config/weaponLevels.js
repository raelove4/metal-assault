import {itemId,canEquip} from '../shared/items.js';
import {skinCatalog,GUN_XP,GUN_SKINS,gunProgress} from '../config/gunData.js';
export {skinCatalog,GUN_XP,GUN_SKINS,gunProgress};
export function skinOwned(p,id,key){
 return canEquip(p,itemId('weaponSkin',id,key),{weapon:id});
}
export function gunSkin(p,id){
 const key=p?.gunSkins?.[id];
 return key&&skinOwned(p,id,key)?key:'stock';
}
export function paintGun(p,w){
 if(!w)return w;
 return {...w,gunSkin:gunSkin(p,w.variant||w.id)};
}
// 房间只传已经过账号校验的涂装，不发送战绩或库存。
export function equippedPaints(profile){
 const out={};
 for(const id of Object.keys(profile?.gunSkins||{})){
  const key=gunSkin(profile,id);
  if(key!=='stock')out[id]=key;
 }
 return out;
}
