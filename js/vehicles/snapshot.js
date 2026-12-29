// 在有序的 WebSocket 流上按上一帧传差异。全帧用于入场、恢复和定期校准。
const tables=['people','cars','walls','shots','events'];
const number=x=>Math.round(x*1000)/1000;
function row(obj){
 const out={};
 for(const [k,v] of Object.entries(obj)){
  if(v===undefined)continue;
  out[k]=typeof v==='number'?number(v):Array.isArray(v)?v.map(x=>typeof x==='number'?number(x):x):v;
 }
 return out;
}
export function capture(game,custom){
 const people={};
 for(const [id,{w,stock,hits,hitModels,...a}] of Object.entries(game.people)){
  people[id]=row({...a,depots:{...a.depots},atOwned:{...a.atOwned},ammo:{...a.ammo},stats:game.over?game.people[id].stats:undefined});
 }
 return {...(game.over&&game.period?{period:game.period,matchId:game.matchId,winner:game.winner}:{}),time:number(game.time),arena:game.id,custom,score:{...game.score},over:game.over||'',people,
  fields:(game.fields||[]).map(z=>({...z})),smokes:game.smokes.slice(),cars:game.cars.map(({home,...v})=>row(v)),walls:game.walls.map(row),shots:game.shots.map(row),events:game.events.map(row)};
}
function indexed(data,k){
 if(k==='shots'||k==='events')return Object.fromEntries(data[k].map(x=>[k==='shots'?x.id:x.n,x]));
 return data[k];
}
function same(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(k=>a[k]===b[k]);
}
export function encode(frame,prev,seq){
 if(!prev||seq%40===1||frame.over)return {seq,full:frame};
 const out={seq,time:frame.time};
 if(!same(frame.fields,prev.fields))out.fields=frame.fields;
 if(!same(frame.smokes,prev.smokes))out.smokes=frame.smokes;
 if(!same(frame.score,prev.score))out.score=frame.score;
 for(const k of tables){
  const a=indexed(frame,k),b=indexed(prev,k),changes=[];
  for(const id of Object.keys(b))if(!Object.hasOwn(a,id))changes.push([id,null]);
  for(const [id,now] of Object.entries(a)){
   const old=b[id];
   if(!old){changes.push([id,now]);continue}
   const patch={};
   for(const f in now)if(!same(now[f],old[f]))patch[f]=now[f];
   for(const f in old)if(!Object.hasOwn(now,f))patch[f]=null;
   if(Object.keys(patch).length)changes.push([id,patch]);
  }
  if(changes.length)out[k]=changes;
 }
 return out;
}
export function decode(packet,prev){
 if(packet.full)return {...packet.full,seq:packet.seq};
 if(!prev||prev.seq+1!==packet.seq)return null;
 const out={...prev,fields:packet.fields??prev.fields,smokes:packet.smokes??prev.smokes,time:packet.time,seq:packet.seq,score:packet.score||prev.score};
 for(const k of tables)if(packet[k]){
  const table={...indexed(prev,k)};
  for(const [id,patch] of packet[k]){
   if(!patch){delete table[id];continue}
   const item={...table[id],...patch};
   for(const f in patch)if(patch[f]===null)delete item[f];
   table[id]=item;
  }
  out[k]=k==='people'?table:Object.values(table);
 }
 return out;
}
