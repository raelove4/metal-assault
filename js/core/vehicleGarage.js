import {loadouts} from '../config/vehicleMods.js';
import {skinLoadout,ownedSkins} from '../config/vehicleSkins.js';

const memory=new Map();
export const modStorage=uid=>'ma_h5_vehicle_mods_v1:'+(uid||'guest');
export const skinStorage=uid=>'ma_h5_vehicle_skins_v1:'+(uid||'guest');
function read(key){
 try{return JSON.parse(localStorage.getItem(key))}catch{return null}
}
export function readMods(key){
 if(!memory.has(key))memory.set(key,loadouts(read(key)));
 return memory.get(key);
}
export function readPaint(key,records,level=1,book){
 if(!memory.has(key))memory.set(key,skinLoadout(read(key),ownedSkins(records,level,book)));
 return memory.get(key);
}
export function restoreGarage(uid,cloud,records,level=1,book){
 if(!uid)return false;
 const mk=modStorage(uid),sk=skinStorage(uid);
 memory.delete(mk);memory.delete(sk);
 // 只迁移同一账号的旧本地配装，空白设备不抢占云端版本。
 if(!cloud)return !!(read(mk)||read(sk));
 memory.set(mk,loadouts(cloud.mods));
 memory.set(sk,skinLoadout(cloud.skins,ownedSkins(records,level,book)));
 for(const key of [mk,sk])try{localStorage.setItem(key,JSON.stringify(memory.get(key)))}catch{}
 return false;
}
export function garagePayload(uid,records,level=1,book){
 if(!uid)return;
 const mk=modStorage(uid),sk=skinStorage(uid);
 if(!memory.has(mk)&&!memory.has(sk)&&!read(mk)&&!read(sk))return;
 return {mods:loadouts(readMods(mk)),skins:{...readPaint(sk,records,level,book)}};
}
