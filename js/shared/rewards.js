import {item,ledgerTypes,owns} from './items.js';
import {rankNeed,MAX_RANK} from '../config/rankData.js';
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
  requireValid(type!=='weapon'&&allowed.has(type));
  if(cosmetics.includes(type)){
   requireValid(Array.isArray(value)&&value.every(key=>validId(key)&&
    (!ledgerTypes.includes(type)||item(type+':'+key))));
  }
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
 requireValid(Number.isSafeInteger(level)&&level>=1&&level<=MAX_RANK&&Number.isSafeInteger(xp)&&xp>=0);
 while(level<MAX_RANK){
  const need=rankNeed(level);
  requireValid(Number.isSafeInteger(need)&&need>0);
  if(xp<need)break;
  xp-=need;level++;

 }
 if(level===MAX_RANK)xp=0;
 const bonus=rewardsBetween(from,level);
 const credits=(items.credits??0)+bonus.credits,total=(profile.credits??0)+credits;
 requireValid(Number.isSafeInteger(total)&&total>=0&&total<=2147483647);
 validateReward(id,bonus);
 for(const type of cosmetics){
  const list=profile.rewardBook?.inventory?.[type];
  requireValid(list==null||Array.isArray(list));
 }
 const book=profile.rewardBook??={paid:{},recent:[],inventory:{},pending:[]};
 book.inventory??={};book.paid??={};book.recent??=[];book.pending??=[];
 const unlocked={};
 for(const type of cosmetics){
  const owned=book.inventory[type]??=[];
  for(const key of [...(items[type]||[]),...bonus[type]]){
   if(!owned.includes(key)&&!owns(profile,type+':'+key)){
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


// 内部业务入口。来源编号沿用 paid 去重，不提供客户端自由发奖接口。
export function grantItems(profile,id,ids,method,at){
 requireValid(Array.isArray(ids)&&ids.length>0);
 const items={};
 for(const sku of ids){
  const row=item(sku);
  requireValid(row&&ledgerTypes.includes(row.type));
  (items[row.type]??=[]).push(row.key);
 }
 return grant(profile,id,items,method,at);
}
