import {normalizeLook,options} from '../render/assets/wardrobe.js';
import {COSMETICS_DB} from '../config/progressionConfig.js';

// 兼容只复制 avatarId（最多 32 字符）的老房间。只在入房传输，不写入账号头像。
// V1 的部位及候选顺序固定，未来新增部件需升级此编码。
const slots=['body','skin','face','hair','hairColor','hat','mark','eyewear','shirt','vest','pack','gloves','pants','knees','boots'];
const lenses=['default','cyan','crimson','violet','gold'];
export function packAvatar(id,input,visor){
  const look=normalizeLook(input);
  const code=slots.map(k=>options[k].indexOf(look[k])-1).join('');
  const compact=id+'~1'+(look.preset==='ridge'?1:0)+code+Math.max(0,lenses.indexOf(visor));
  return compact.length<=32?compact:id;
}
export function unpackAvatar(id){
  const match=typeof id==='string'&&/^([a-z0-9_-]{1,13})~1([01])([0-9]{15})([0-4])$/.exec(id);
  if(!match)return null;
  const look={preset:match[2]==='1'?'ridge':'field'};
  for(const [i,k] of slots.entries()){
    const value=options[k][Number(match[3][i])+1];
    if(!value)return null;
    look[k]=value;
  }
  return {avatar:match[1],look:normalizeLook(look),visor:lenses[match[4]]};
}
export function encodeRoomLook(input,visor){
  const look=normalizeLook(input);
  return JSON.stringify(lenses.indexOf(visor)>0?{...look,visor}:look);
}
function parse(raw){
  if(typeof raw!=='string'||raw.length>512)return null;
  try{
    const data=JSON.parse(raw);
    if(data?.preset==='ridge'||data?.preset==='field')return data;
  }catch{}
  return null;
}
export function decodeRoomLook(raw){return normalizeLook(parse(raw));}
const cache=new WeakMap();
export function roomVisual(player){
  const raw=player.appearance,id=player.avatarId;
  let entry=cache.get(player);
  if(entry&&entry.raw===raw&&entry.id===id&&entry.bot===player.isBot)return entry;
  const fallback=unpackAvatar(id);
  const data=parse(raw);
  const visor=data?.visor??fallback?.visor;
  entry={raw,id,bot:player.isBot,avatar:fallback?.avatar||id||'vanguard',
    source:data?'room':fallback?'legacy':'missing',
    look:player.isBot?undefined:data?normalizeLook(data):fallback?.look??normalizeLook(),
    tint:player.isBot?null:COSMETICS_DB.visors.find(v=>v.id===visor)?.color??null};
  cache.set(player,entry);
  return entry;
}
export function roomLook(player){return roomVisual(player).look;}
