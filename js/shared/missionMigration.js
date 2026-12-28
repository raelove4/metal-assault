import {MISSION_POOL} from '../config/progressionConfig.js';
import {DAILY,DAILY_POOL} from '../config/dailyMissions.js';
import {initialMissions} from './dailyMissions.js';
import {wasPaid} from './rewards.js';

// 无周期的旧悬赏按旧模板恢复。已由服务器抽取的任务保留当时的目标及奖励快照。
const count=(n,fallback=0)=>Number.isSafeInteger(n)&&n>=0?n:fallback;
function restore(list,p,legacy,ids){
 const result=[],types=new Set();
 for(const m of Array.isArray(list)?list:[]){
  if(!m||typeof m.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(m.id)||ids.has(m.id)||types.has(m.type))continue;
  const old=MISSION_POOL.find(t=>t.type===m.type&&t.target===m.target);
  const template=old||DAILY_POOL.find(t=>t.type===m.type&&(!legacy||t.target===m.target));
  if(!template)continue;
  const target=legacy?template.target:count(m.target)||template.target;
  const claimed=m.claimed===true||wasPaid(p,'mission:'+m.id);
  const item={...template,id:m.id,target,progress:claimed?target:Math.min(target,count(m.progress)),
   desc:template.desc.replace('{target}',target),group:template.group||'common',activity:DAILY.activity};
  if(!legacy){
   for(const k of ['xp','credits','activity'])item[k]=count(m[k],item[k]);
   if(typeof m.title==='string')item.title=m.title;
   if(typeof m.desc==='string')item.desc=m.desc.replace('{target}',target);
   if(m.fraction>0&&m.fraction<1&&Number.isFinite(m.fraction))item.fraction=m.fraction;
  }
  if(claimed)item.claimed=true;
  types.add(m.type);ids.add(m.id);result.push(item);
 }
 return result;
}
export function migrateMissions(p,clock){
 const day=p.missionDay;
 if(day?.schema>=1)return false;
 const book=p.rewardBook;
 if(book){
  book.paid??={};book.inventory??={};book.pending??=[];book.recent??=[];
  for(const r of book.recent)if(r?.id)book.paid[r.id]??=r.at??0;
  book.pending=book.pending.filter(r=>!wasPaid(p,r.id));
 }
 const ids=new Set();
 p.missions=restore(p.missions,p,!day,ids);
 if(day){
  day.used=count(day.used);day.botMatches=count(day.botMatches);
  if(!Number.isSafeInteger(day.until)){
   const diff=Date.parse(clock.dailyKey)-Date.parse(day.key);
   day.until=clock.nextDailyReset-(Number.isFinite(diff)?diff:0);
  }
  if(day.previous){
   const prev=day.previous;
   if(!prev.key||prev.key>=day.key||!Number.isSafeInteger(prev.until))day.previous=null;
   else prev.missions=restore(prev.missions,p,false,ids);
  }
  if(day.key===clock.dailyKey)p.missions=initialMissions(p.missions);
  day.schema=1;
 }
 return true;
}
