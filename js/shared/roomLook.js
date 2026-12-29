import {normalizeLook,options,presets} from '../render/assets/wardrobe.js';
import {COSMETICS_DB} from '../config/progressionConfig.js';

// 兼容只复制 avatarId（最多 32 字符）的老房间。只在入房传输，不写入账号头像。
// V1 的部位及候选顺序固定，未来新增部件需升级此编码。
const slots=['body','skin','face','hair','hairColor','hat','mark','eyewear','shirt','vest','pack','gloves','pants','knees','boots'];
// V2 将角色与面罩合并为一个 base36 位，保留旧 15 位部件顺序。
const v1Counts=[2,3,2,3,3,3,3,3,2,3,3,2,2,2,2];
const kits=['field','ridge','dune','polar','tide'];
const lenses=COSMETICS_DB.visors.map(v=>v.id);
const allKits=[...kits,...Object.keys(presets).filter(k=>!kits.includes(k))];
export function packAvatar(id,input,visor){
  const look=normalizeLook(input);
  const code=slots.map(k=>options[k].indexOf(look[k])-1).join('');
  const kit=kits.indexOf(look.preset),mask=options.mask.indexOf(look.mask)-1;
  const lens=Math.max(0,lenses.indexOf(visor));
  // V3 保留 32 字符上限，套装、面罩和镜片占两位，部件各占一位。
  if(kit<0||mask>2||lens>4||slots.some((k,i)=>options[k].indexOf(look[k])-1>=[2,4,3,5,4,6,3,4,5,4,5,3,5,3,3][i])){
    const head=((allKits.indexOf(look.preset)*8+mask)*8+lens).toString(36).padStart(2,'0');
    const raw=id+'~3'+head+slots.map(k=>(options[k].indexOf(look[k])-1).toString(36)).join('');
    return raw.length<=32?raw:id;
  }
  const legacy=kit<2&&!mask&&slots.every((k,i)=>Number(code[i])<v1Counts[i]);
  const compact=id+(legacy?'~1'+kit:'~2'+(mask*5+kit).toString(36))+code+Math.max(0,lenses.indexOf(visor));
  return compact.length<=32?compact:id;
}
export function unpackAvatar(id){
  const v3=typeof id==='string'&&/^([a-z0-9_-]{1,13})~3([0-9a-z]{2})([0-9a-z]{15})$/.exec(id);
  if(v3){
    const n=parseInt(v3[2],36);
    const look={preset:allKits[n>>6],mask:options.mask[1+((n>>3)&7)]};
    if(!look.preset||!look.mask||!lenses[n&7])return null;
    for(const [i,k] of slots.entries()){
      const value=options[k][1+parseInt(v3[3][i],36)];
      if(!value)return null;
      look[k]=value;
    }
    return {avatar:v3[1],look:normalizeLook(look),visor:lenses[n&7]};
  }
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
export function encodeRoomLook(input,visor,tracer){
  const look=normalizeLook(input);
  return JSON.stringify({...look,visor:lenses.indexOf(visor)>0?visor:undefined,tracer:tracer&&tracer!=='default'?tracer:undefined});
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
    tracer:player.isBot?null:COSMETICS_DB.tracers.find(v=>v.id===data?.tracer)?.color??null,
    tint:player.isBot?null:COSMETICS_DB.visors.find(v=>v.id===visor)?.color??null};
  cache.set(player,entry);
  return entry;
}
export function roomLook(player){return roomVisual(player).look;}
