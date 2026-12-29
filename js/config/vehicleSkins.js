import {vehicles} from './vehicles.js';
import {vehicleSkins,trainingSkins} from './paintData.js';
import {owns,itemId} from '../shared/items.js';
export {vehicleSkins,trainingSkins};
export function ownedSkins(records,level=1,book){
 const p={level,rewardBook:book};
 return Object.keys(vehicleSkins).filter(id=>!vehicleSkins[id].free&&owns(p,itemId('vehicleSkin',id),{records}));
}
export function displayId(type,id){
 if(typeof type!=='string'||!Object.hasOwn(vehicles,type)||typeof id!=='string'||!Object.hasOwn(vehicleSkins,id))return 'stock';
 const def=vehicleSkins[id];
 return !def.types||def.types.includes(type)?id:'stock';
}
export function skinId(type,id,owned=[]){
 const key=displayId(type,id);
 return vehicleSkins[key].free||(Array.isArray(owned)&&owned.includes(key))?key:'stock';
}
export function skinLoadout(raw,owned=[]){
 return Object.fromEntries(Object.keys(vehicles).map(t=>[t,skinId(t,raw?.[t],owned)]));
}
export function palette(type,id){
 return vehicleSkins[displayId(type,id)].paint;
}
