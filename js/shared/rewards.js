import {PROGRESSION_CONFIG as rules} from '../config/progressionConfig.js';
import {rewardTypes,rewardsBetween} from '../config/ranks.js';

const cosmetics=Object.keys(rewardTypes).filter(k=>k!=='credits');
const allowed=new Set(['xp','credits',...cosmetics]);
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_:-]{1,160}$/.test(id);
function requireValid(ok){
 if(!ok)throw Object.assign(new Error('奖励数据无效'),{status:400});
}
export function validateReward(id,items){
 requireValid(validId(id)&&id.includes(':')&&items&&typeof items==='object'&&!Array.isArray(items));
 for(const [type,value] of Object.entries(items)){
  requireValid(allowed.has(type));
  if(cosmetics.includes(type))requireValid(Array.isArray(value)&&value.every(validId));
  else requireValid(Number.isSafeInteger(value)&&value>=0&&value<=100000000);
 }
}
export function wasPaid(profile,id){
 return Object.hasOwn(profile.rewardBook?.paid||{},id);
}
// 单个账号内以来源和业务编号去重。升级附加奖励在同一笔中计算。
export function grant(profile,id,items,method='direct',at=Date.now()){
 validateReward(id,items);
 if(wasPaid(profile,id))return null;
 const from=profile.level??1;
 let level=from,xp=(profile.xp??0)+(items.xp??0);
 const {firstLevelXp,xpStep}=rules.leveling;
 while(true){
  const need=firstLevelXp+(level-1)*xpStep;
  requireValid(Number.isSafeInteger(need)&&need>0);
  if(xp<need)break;
  xp-=need;level++;
  requireValid(level<=100000);
 }
 const bonus=rewardsBetween(from,level);
 const credits=(items.credits??0)+bonus.credits,total=(profile.credits??0)+credits;
 requireValid(Number.isSafeInteger(total)&&total>=0&&total<=2147483647);
 const book=profile.rewardBook??={paid:{},recent:[],inventory:{},pending:[]};
 const unlocked={};
 for(const type of cosmetics){
  const owned=book.inventory[type]??=[];
  for(const key of [...(items[type]||[]),...bonus[type]]){
   if(!owned.includes(key)){
    owned.push(key);
    (unlocked[type]??=[]).push(key);
   }
  }
 }
 const receipt={id,method,at,credits,xp:items.xp??0,from,level,levelCredits:bonus.credits,unlocked};
 Object.assign(profile,{level,xp,credits:total});
 book.paid[id]=at;
 book.recent.unshift(receipt);
 book.recent.length=Math.min(60,book.recent.length);
 return receipt;
}

export function advanceMissions(missions,stats,win){
 let count=0;
 const values={kills:stats.kills,headshots:stats.headshots,blast:stats.blastKills,melee:stats.meleeKills,wins:win?1:0};
 for(const m of missions){
  const before=m.progress;
  m.progress=Math.min(m.target,before+(values[m.type]||0));
  if(before<m.target&&m.progress>=m.target)count++;
 }
 return count;
}
