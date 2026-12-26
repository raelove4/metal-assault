import {normalizeLook} from '../render/assets/wardrobe.js';

// 房间快照只包含免费衣柜部件。忽略额外字段、账号信息和战斗属性。
export function encodeRoomLook(input) {
  return JSON.stringify(normalizeLook(input));
}
export function decodeRoomLook(raw) {
  if(typeof raw==='string' && raw.length<=512){
    try{return normalizeLook(JSON.parse(raw));}catch{}
  }
  return normalizeLook();
}

// 仅在外观字符串改变时解析，保持模型引用稳定。
const cache=new WeakMap();
export function roomLook(player){
  if(player.isBot)return undefined;
  const raw=player.appearance;
  let entry=cache.get(player);
  if(!entry||entry.raw!==raw){
    entry={raw,look:decodeRoomLook(raw)};
    cache.set(player,entry);
  }
  return entry.look;
}
