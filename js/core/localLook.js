import {normalizeLook,allowedLook,presets} from '../render/assets/wardrobe.js';

// 浏览器本地偏好，和进度、付费外观、头像分开存储。
const volatile=new Map();
export const ownerKey=account=>'ma_h5_look_v1:'+(account?.uid?'uid:'+account.uid:'guest');
export function hasLook(owner){
  if(volatile.has(owner)) return true;
  try{
    const look=JSON.parse(localStorage.getItem(owner));
    return typeof look?.preset==='string'&&Object.hasOwn(presets,look.preset);
  }catch{return false;}
}
export function equippedLook(owner,profile){return allowedLook(loadLook(owner),profile)}
export function loadLook(owner){
  if(volatile.has(owner)) return volatile.get(owner).look;
  try{return normalizeLook(JSON.parse(localStorage.getItem(owner)));}
  catch{return normalizeLook();}
}
export function pendingLook(owner){
  if(volatile.has(owner))return volatile.get(owner).pending;
  try{return JSON.parse(localStorage.getItem(owner))?.pending===true && hasLook(owner);}
  catch{return false;}
}
export function saveLook(owner,input,pending=false){
  const look=normalizeLook(input);
  try{
    localStorage.setItem(owner,JSON.stringify(pending?{...look,pending:true}:look));
    volatile.delete(owner);
    return true;
  }catch{
    volatile.set(owner,{look,pending});
    return false;
  }
}
