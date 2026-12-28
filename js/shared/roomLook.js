import {normalizeLook,options,presets} from '../render/assets/wardrobe.js';
import {COSMETICS_DB} from '../config/progressionConfig.js';

// 兼容只复制 avatarId（最多 32 字符）的老房间。只在入房传输，不写入账号头像。
// V1 的部位及候选顺序固定，未来新增部件需升级此编码。
const slots=['body','skin','face','hair','hairColor','hat','mark','eyewear','shirt','vest','pack','gloves','pants','knees','boots'];
// V2 将角色与面罩合并为一个 base36 位，保留旧 15 位部件顺序。
const v1Counts=[2,3,2,3,3,3,3,3,2,3,3,2,2,2,2];
const kits=['field','ridge','dune','polar','tide'];
const lenses=['default','cyan','crimson','violet','gold'];
export function packAvatar(id,input,visor){
  const look=normalizeLook(input);
  const code=slots.map(k=>options[k].indexOf(look[k])-1).join('');
  const kit=kits.indexOf(look.preset),mask=options.mask.indexOf(look.mask)-1;
  const legacy=kit<2&&!mask&&slots.every((k,i)=>Number(code[i])<v1Counts[i]);
  const compact=id+(legacy?'~1'+kit:'~2'+(mask*5+kit).toString(36))+code+Math.max(0,lenses.indexOf(visor));
  return compact.length<=32?compact:id;
}
export function unpackAvatar(id){
  const match=typeof id==='string'&&/^([a-z0-9_-]{1,13})~([12])([0-9a-e])([0-9]{15})([0-4])$/.exec(id);
  if(!match)return null;
  const n=parseInt(match[3],36);
  if(match[2]==='1'&&n>1)return null;
  const look={preset:kits[n%5],mask:options.mask[1+Math.floor(n/5)]};
  for(const [i,k] of slots.entries()){
    if(match[2]==='1'&&Number(match[4][i])>=v1Counts[i])return null;
    const value=options[k][Number(match[4][i])+1];
    if(!value)return null;
    look[k]=value;
  }
  return {avatar:match[1],look:normalizeLook(look),visor:lenses[match[5]]};
}
export function encodeRoomLook(input,visor){
  const look=normalizeLook(input);
  return JSON.stringify(lenses.indexOf(visor)>0?{...look,visor}:look);
}
function parse(raw){
  if(typeof raw!=='string'||raw.length>512)return null;
  try{
    const data=JSON.parse(raw);
    if(typeof data?.preset==='string'&&Object.hasOwn(presets,data.preset))return data;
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
