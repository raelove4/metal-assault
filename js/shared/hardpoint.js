import {compileZones,insideZone} from './objectiveZones.js';
import {HARDPOINT,validateHardpoint} from '../config/hardpoint.js';

// 仅计算配置所需周期，不在客户端选线或推进比赛。
export function routePoint(route,index){
  if(!Number.isSafeInteger(index)||index<0)return undefined;
  return route.sequence[route.loop?index%route.sequence.length:index];
}

// 用实际可用水平区间检查同一落脚面上的重合，复合区域内部重合只计算一次。
function overlap(a,b){
  const spans=z=>z.parts.flatMap(p=>p.spans.map(s=>({...s,y:p.bottom})));
  const A=spans(a),B=spans(b);
  let common=0,wa=0,wb=0;
  for(const y of new Set([...A,...B].map(s=>s.y))){
    const edges=[...new Set([...A,...B].filter(s=>s.y===y).flatMap(s=>[s.left,s.end]))].sort((x,y)=>x-y);
    for(let i=1;i<edges.length;i++){
      const at=s=>s.y===y&&s.left<=edges[i-1]&&s.end>=edges[i];
      const l=A.some(at),r=B.some(at),d=edges[i]-edges[i-1];
      if(l)wa+=d;
      if(r)wb+=d;
      if(l&&r)common+=d;
    }
  }
  return common/Math.min(wa,wb);
}

export function compileHardpoint(map,config=HARDPOINT){
  validateHardpoint(config);
  const zones=compileZones(map);
  const active=[...zones.values()].filter(z=>z.enabled&&z.modes.includes('hardpoint'));
  if(active.length<2)throw Error('可用热点不足');
  const warnings=[];
  for(let i=0;i<active.length;i++)for(const b of active.slice(i+1)){
    const a=active[i], ratio=overlap(a,b);
    if(ratio>=0.8)throw Error('热点严重重叠 '+a.id+' / '+b.id);
    if(ratio>0)warnings.push('热点部分重叠 '+a.id+' / '+b.id);
  }
  const steps=Math.ceil(config.timeLimitSec/config.rotationSec);
  const routes=[],ids=new Set(),list=map.hardpointRoutes;
  if(!Array.isArray(list)||list.length>64)throw Error('热点路线列表无效');
  for(const r of list){
    if(typeof r?.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(r.id)||Object.hasOwn(Object.prototype,r.id)||
      ids.has(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>64||/[<>\x00-\x1f]/.test(r.name)||
      typeof r.enabled!=='boolean'||typeof r.loop!=='boolean')throw Error('路线标识重复或配置无效');
    ids.add(r.id);
    const s=r.sequence;
    if(!Array.isArray(s)||s.length<2||s.length>256||(!r.loop&&s.length<steps))throw Error('路线长度无效');
    for(const [i,id] of s.entries()){
      const z=zones.get(id);
      if(!z?.modes.includes('hardpoint')||(r.enabled&&!z.enabled))throw Error('引用无效热点');
      if(i===0&&!z.firstAllowed)throw Error('非法首点');
      if(i>0&&id===s[i-1])throw Error('相邻热点重复');
    }
    if(r.loop&&s[0]===s.at(-1))throw Error('循环首尾重复');
    if(r.enabled)routes.push({id:r.id,name:r.name,loop:r.loop,sequence:[...s]});
  }
  if(!routes.length)throw Error('无启用路线');
  return {zones,routes,steps,warnings};
}

// ctx 必须由权威参战名册、连接及战斗元数据构造。预留席位不等于在线。
export function canOccupy(zone,p,ctx){
  return !!(ctx?.playing===true&&ctx.participant===true&&ctx.spectator===false&&
    (p?.team==='blue'||p?.team==='red')&&p.alive===true&&Number.isFinite(p.hp)&&p.hp>0&&
    (p.isBot===true||(p.isBot===false&&ctx.connected===true))&&
    ctx.invincible===false&&[ctx.now,ctx.invulnUntil,ctx.rollUntil].every(t=>Number.isFinite(t)&&t>=0)&&
    ctx.now>=ctx.invulnUntil&&ctx.now>=ctx.rollUntil&&
    zone?.modes.includes('hardpoint')&&insideZone(zone,p));
}

// 原地图无目标数据时不改变其地形、出生或序列化规则。
export function validateObjectives(map){
  const {objectiveZones:z,hardpointRoutes:r}=map;
  if((z===undefined||Array.isArray(z)&&!z.length)&&(r===undefined||Array.isArray(r)&&!r.length))return null;
  const result=compileHardpoint(map);
  if(!map.spawns?.blue?.length||!map.spawns?.red?.length)throw Error('热点地图需要双方出生点');
  return result;
}

// 读取本次补丁的独立副本。断线期间不在本地推进计分或推导下一点。
export function readPoint(state){
  const p=state.hardpoint;
  if(state.modeId!=='hardpoint'||!p||state.matchState!=='playing'||
     !['playing','overtime'].includes(p.phase)||!p.current)return null;
  const {phase,control,current,period,elapsedMs,endMs,pointEndMs,graceEndMs}=p;
  const overtime=phase==='overtime';
  return {phase,control,current,period,elapsedMs,endMs,pointEndMs,graceEndMs,
    remainingMs:Math.max(0,endMs-elapsedMs),next:overtime?null:p.next||null,
    pointLeftMs:overtime?0:Math.max(0,pointEndMs-elapsedMs),
    graceLeftMs:overtime&&graceEndMs>=0?Math.max(0,graceEndMs-elapsedMs):null,
    scores:{blue:state.blueScore,red:state.redScore}};
}
