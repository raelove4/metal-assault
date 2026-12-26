import {normalizeLook} from '../render/assets/wardrobe.js';

// 浏览器本地偏好，和进度、付费外观、头像分开存储。
const volatile=new Map();
export const ownerKey=account=>'ma_h5_look_v1:'+(account?.uid?'uid:'+account.uid:'guest');
export function hasLook(owner){
  if(volatile.has(owner)) return true;
  try{
    const look=JSON.parse(localStorage.getItem(owner));
    return look?.preset==='field'||look?.preset==='ridge';
  }catch{return false;}
}
export function loadLook(owner){
  if(volatile.has(owner)) return volatile.get(owner);
  try{return normalizeLook(JSON.parse(localStorage.getItem(owner)));}
  catch{return normalizeLook();}
}
export function saveLook(owner,input){
  const look=normalizeLook(input);
  try{
    localStorage.setItem(owner,JSON.stringify(look));
    volatile.delete(owner);
    return true;
  }catch{
    volatile.set(owner,look);
    return false;
  }
}
