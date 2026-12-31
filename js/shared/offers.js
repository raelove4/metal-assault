import {item,owns} from './items.js';
import {shopConfig,memberValues,defaultPartValue} from '../config/shop.js';

const types=new Set(['part','visors','weaponSkin','vehicleSkin','avatar','nameplate','badge']);
const valid=n=>Number.isSafeInteger(n)&&n>0;
function single(row){
 return types.has(row?.type)&&(row.source==='shop'||row.type==='visors'&&row.source==='legacy')&&valid(row.cost);
}
export function basePrice(sku){
 const row=item(sku);
 return single(row)||(['outfit','bundle'].includes(row?.type)&&row.source==='shop'&&valid(row.cost))?row.cost:null;
}
export const wishable=id=>basePrice(id)!==null;

// 仅解析服务端本地目录，禁止嵌套商品及非外观物品。客户端只提交报价标识。
export function contentsFor(row,profile){
 const members=[...new Set(row.members??[row.id])];
 if(!members.length)return null;
 let total=0,missing=0;
 const grants=[],values=[];
 for(const id of members){
  const entry=item(id);
  const value=single(entry)?entry.cost:entry?.type==='part'&&entry.source==='reward'?
   memberValues[id]??defaultPartValue:null;
  if(!valid(value))return null;
  total+=value;
  if(!valid(total))return null;
  values.push([id,value]);
  if(!owns(profile,id)){grants.push(id);missing+=value}
 }
 return {grants,total,missing,values};
}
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
 const row=item(sku),contents=contentsFor(row,profile);
 if(!contents)return null;
 const {grants,total,missing,values}=contents;
 // 先扣已持有价值，再应用最优折扣，只在最终支付时向上取整。
 const denominator=BigInt(total)*100n;
 const amount=BigInt(base)*BigInt(missing)*BigInt(100-discount);
 const price=grants.length?Math.max(1,Number((amount+denominator-1n)/denominator)):0;
 let quota=null,remaining=null;
 if(limit!==undefined){
  if(typeof limit!=='string'||!Object.hasOwn(config.limits,limit))return null;
  const {period,max}=config.limits[limit]??{};
  if(!['daily','weekly','forever'].includes(period)||!Number.isSafeInteger(max)||max<1)return null;
  quota=JSON.stringify([limit,period,period==='forever'?'all':clock[period+'Key']]);
  remaining=Math.max(0,max-(profile?.purchases??[]).filter(r=>r.quota===quota).length);
 }
 if(rotation)cycle=clock[rotation+'Key'];
 const cycleKey=timed||rotation||discount||limit?JSON.stringify([sku,start,end,cycle,discount,promoEnd,quota]):null;
 const key=row.members?JSON.stringify([cycleKey,base,values,grants]):cycleKey;
 const expires=Math.min(end,promoEnd??Infinity);
 return {price,base,grants,total,missing,discount,remaining,quota,key,end:expires===Number.MAX_SAFE_INTEGER?null:expires};
}
