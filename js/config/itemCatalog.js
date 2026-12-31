import {bundles,reservedGoods} from './shop.js';
import {uniforms,separates} from './collection.js';
// 永久键只取模块 ID，禁止按展示名、下标或价格生成。目录不表示上架。
import {kitNames,names} from '../render/assets/wardrobeLabels.js';
import {arms} from './vehicles.js';
import {WEAPONS_DB} from './weapons.js';
import {WEAPON_RANKS,COSMETICS_DB} from './progressionConfig.js';
import {skinCatalog} from './gunData.js';
import {signatureSkins} from './signatureSkins.js';
import {vehicleSkins} from './paintData.js';
import {AVATARS_DB,unlockLevel,MAX_RANK} from './rankData.js';
import {options,presets,initialPresets,basicSlots,clothingSlots} from './outfits.js';
import {ACHIEVEMENTS} from './achievements.js';

export function itemId(...parts){
 return parts.length>=2&&parts.every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x))?parts.join(':'):null;
}
const rows=Object.create(null);
function add(type,key,source,extra={}){
 const id=itemId(type,...key.split(':'));
 if(!id||rows[id])throw Error('目录编号无效或重复 '+key);
 rows[id]=Object.freeze({id,type,key,source,...extra});
}
for(const [key,w] of Object.entries(WEAPONS_DB)){
 const level=WEAPON_RANKS[key];
 if(!Number.isSafeInteger(level)||level<1||level>MAX_RANK)throw Error('武器军衔配置无效 '+key);
 add('weapon',key,'rank',{level,slot:w.slot,name:w.name});
}
for(const weapon of Object.keys(signatureSkins)){
 if(!Object.hasOwn(WEAPONS_DB,weapon))add('weapon',weapon,'free',{slot:'launcher',name:arms[weapon].name});
 for(const [key,s] of Object.entries(skinCatalog(weapon))){
  add('weaponSkin',weapon+':'+key,s.cost?'shop':key==='stock'?'free':s.level?'gunLevel':'mastery',
   {weapon,cost:s.cost,name:s.name,level:s.level,challenge:s.challenge&&Object.freeze({...s.challenge})});
 }
}
for(const [key,s] of Object.entries(vehicleSkins)){
 const level=unlockLevel('vehicleSkin',key);
 add('vehicleSkin',key,s.cost?'shop':s.free?'free':level?'rank':key==='laureate'?'training':'reward',
  {level,cost:s.cost,name:s.name,types:s.types&&Object.freeze([...s.types])});
}
for(const [slot,[,...keys]] of Object.entries(options))for(const key of keys){
 const piece=separates[key];
 const initial=basicSlots.includes(slot)||initialPresets.some(id=>presets[id][slot]===key);
 add('part',slot+':'+key,initial?'free':piece?'shop':'reward',{slot,name:names[key],cost:piece?.[2]});
}
// 商品只列出需授权的部件。免费共用部件仍参与试穿。
for(const [key,{cost}] of Object.entries(uniforms)){
 const members=clothingSlots.map(slot=>itemId('part',slot,presets[key][slot])).filter(id=>rows[id].source!=='free');
 add('outfit',key,'shop',{name:kitNames[key],cost,members:Object.freeze(members)});
}
for(const {id,name,cost} of AVATARS_DB){
 const level=unlockLevel('avatar',id);
 add('avatar',id,level?'rank':cost?'shop':'free',{level,name,cost});
}
for(const {id,title,stat,target} of ACHIEVEMENTS)add('title',id,'achievement',{name:title,stat,target});
for(const [type,field] of [['tracers','unlockedTracers'],['visors','unlockedVisors']]){
 for(const {id,cost,name} of COSMETICS_DB[type])add(type,id,cost?'legacy':'free',{field,cost,name});
}
for(const [type,entries] of Object.entries(reservedGoods)){
 for(const [id,{name,cost}] of Object.entries(entries))add(type,id,'shop',{name,cost});
}
for(const [id,{name,cost,members}] of Object.entries(bundles)){
 add('bundle',id,'shop',{name,cost,members:Object.freeze([...new Set(members)])});
}
export const catalog=Object.freeze(rows);
export const item=id=>typeof id==='string'?catalog[id]??null:null;
