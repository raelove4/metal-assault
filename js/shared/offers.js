import {item} from './items.js';
import {shopConfig} from '../config/shop.js';

export function basePrice(sku){
 const row=item(sku);
 return (row?.source==='shop'||row?.source==='legacy'&&['weapon','tracers','visors'].includes(row.type))&&
  Number.isSafeInteger(row.cost)&&row.cost>0?row.cost:null;
}
export const wishable=id=>basePrice(id)!==null;
const DAY=86400000;
export function featured(clock,config=shopConfig){
 if(!clock)return {};
 const pick=(pool,n)=>pool.length?pool[((n%pool.length)+pool.length)%pool.length]:null;
 return {theme:pick(config.theme||[],Math.floor(clock.nextWeeklyReset/(7*DAY))),daily:pick(config.daily,Math.floor(clock.nextDailyReset/DAY)),
  weekly:pick(config.weekly,Math.floor(clock.nextWeeklyReset/(7*DAY)))};
}
// 仅使用可信时钟与该档已有的成交凭证。没有时钟时只允许原价常驻品。
export function offerFor(sku,profile,clock,config=shopConfig){
 const base=basePrice(sku);
 if(base===null)return null;
 const rule=Object.hasOwn(config.rules,sku)?config.rules[sku]:{};
 if(!rule||typeof rule!=='object'||Array.isArray(rule))return null;
 const {enabled=true,start=0,end=Number.MAX_SAFE_INTEGER,rotation,limit,promo}=rule;
 let discount=rule.discount??0,promoEnd=null;
 if(promo!==undefined){
  if(!clock||!promo||!Number.isSafeInteger(promo.start)||!Number.isSafeInteger(promo.end)||
     promo.start>=promo.end||!Number.isInteger(promo.discount)||promo.discount<1||promo.discount>99)return null;
  if(clock.serverTime>=promo.start&&clock.serverTime<promo.end){
   discount=promo.discount;promoEnd=promo.end;
  }
 }
 if(enabled!==true||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=end||
    !Number.isInteger(discount)||discount<0||discount>99)return null;
 const timed=start!==0||end!==Number.MAX_SAFE_INTEGER;
 if((timed||rotation||discount||limit)&&!clock)return null;
 if(timed&&(clock.serverTime<start||clock.serverTime>=end))return null;
 if(rotation!==undefined&&(!['daily','weekly'].includes(rotation)||featured(clock,config)[rotation]!==sku))return null;
 let cycle=null;
 if(clock&&config.savings){
  const picks=featured(clock,config);
  for(const [group,rate] of Object.entries(config.savings)){
   if(picks[group]===sku&&rate>discount&&Number.isInteger(rate)&&rate<100){
    discount=rate;cycle=group==='daily'?clock.dailyKey:clock.weeklyKey;
    promoEnd=group==='daily'?clock.nextDailyReset:clock.nextWeeklyReset;
   }
  }
 }
 const price=Math.max(1,Math.ceil(base*(100-discount)/100));
 let quota=null,remaining=null;
 if(limit!==undefined){
  if(typeof limit!=='string'||!Object.hasOwn(config.limits,limit))return null;
  const {period,max}=config.limits[limit]??{};
  if(!['daily','weekly','forever'].includes(period)||!Number.isSafeInteger(max)||max<1)return null;
  quota=JSON.stringify([limit,period,period==='forever'?'all':clock[period+'Key']]);
  remaining=Math.max(0,max-(profile?.purchases??[]).filter(r=>r.quota===quota).length);
 }
 if(rotation)cycle=clock[rotation+'Key'];
 const key=timed||rotation||discount||limit?JSON.stringify([sku,start,end,cycle,discount,promoEnd,quota]):null;
 const expires=Math.min(end,promoEnd??Infinity);
 return {price,base,discount,remaining,quota,key,end:expires===Number.MAX_SAFE_INTEGER?null:expires};
}
