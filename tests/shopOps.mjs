import assert from 'node:assert/strict';
import {worldTime} from '../server/services/worldTime.js';
import {featured,offerFor,wishable} from '../js/shared/offers.js';
import {shopConfig} from '../js/config/shop.js';
import {settlePurchase} from '../js/shared/purchases.js';
import {owns} from '../js/shared/items.js';

const start=Date.parse('2026-12-27T21:00:00Z'); // UTC+8 周一 05:00
const day=86400000;
const clock=worldTime(start),yesterday=worldTime(start-1),tomorrow=worldTime(start+day);
assert.notEqual(featured(clock).daily,featured(yesterday).daily);
assert.notEqual(featured(clock).weekly,featured(yesterday).weekly);
assert.equal(featured(clock).weekly,featured(tomorrow).weekly);
assert.equal(featured(clock).daily,featured(worldTime(start+day*shopConfig.daily.length)).daily);
assert.equal(featured(clock).weekly,featured(worldTime(start+day*7*shopConfig.weekly.length)).weekly);
assert.deepEqual(featured(null),{});
for(const id of [...shopConfig.daily,...shopConfig.weekly,...shopConfig.theme])assert(wishable(id));
const p={revision:0,unlockedWeapons:['knife'],credits:500};
const sku='visors:violet',second='visors:crimson';
const config={...shopConfig,limits:{special:{period:'daily',max:1}},
 rules:{[sku]:{start,end:start+day,discount:25,limit:'special'},[second]:{limit:'special'}}};
const query=(s,t,profile=p)=>offerFor(s,profile,t,config);
assert.equal(query(sku,null),null);
assert.equal(query(sku,yesterday),null);
assert.equal(query(sku,tomorrow),null);
assert.equal(query(sku,worldTime(start+day-1)).price,188);
const o=query(sku,clock);
const order={sku,offerKey:o.key,requestId:'sale_0001',expectedPrice:188,revision:0};
const buy=(a,b,t)=>settlePurchase(a,b,t.serverTime,t,config);
assert.throws(()=>buy(p,{...order,expectedPrice:1},clock),{code:'PRICE_CHANGED'});
assert.throws(()=>buy(p,{...order,offerKey:null},clock),{code:'PRICE_CHANGED'});
assert.throws(()=>buy(p,{...order,serverTime:start},tomorrow),{code:'UNAVAILABLE'});
const result=buy(p,order,clock),next={...result.profile,revision:1};
assert.equal(next.credits,312);
assert(owns(next,sku));
assert(buy(next,order,tomorrow).replayed);
assert.equal(query(second,clock,next).remaining,0);
assert.equal(query(second,clock,p).remaining,1);
const other={sku:second,revision:1,requestId:'sale_0002',expectedPrice:200,offerKey:query(second,clock).key};
assert.throws(()=>buy(next,other,clock),{code:'LIMIT'});
assert.throws(()=>buy(next,other,tomorrow),{code:'PRICE_CHANGED'});
assert.equal(buy(next,{...other,offerKey:query(second,tomorrow).key},tomorrow).profile.credits,112);
assert.equal(next.credits,312);
for(const period of ['weekly','forever']){
 config.limits.special.period=period;
 const profile=buy(p,{...order,offerKey:query(sku,clock).key},clock).profile;
 assert.equal(query(second,tomorrow,profile).remaining,0);
 assert.equal(query(second,worldTime(start+7*day),profile).remaining,period==='weekly'?1:0);
}
for(const rotation of ['daily','weekly']){
 const id=featured(clock)[rotation];
 config.rules[id]={rotation};
 assert(query(id,clock));
 assert.equal(query(id,yesterday),null);
}
for(const rule of [{enabled:false},{discount:100},{discount:-1},{rotation:'bad'},{limit:'bad'},{end:start,start}]){
 config.rules[sku]=rule;
 assert.equal(query(sku,clock),null);
}
assert(owns(next,sku));
assert(buy(next,order,clock).replayed);
console.log('PASS 全服日周切换、限时边界、折扣取整、分组限购、跨期重放、下架保留授权');
config.rules[sku]={promo:{start,end:start+day,discount:30}};
assert.equal(query(sku,yesterday).price,250);
assert.equal(query(sku,clock).price,175);
assert.equal(query(sku,tomorrow).price,250);
assert.throws(()=>buy(p,{...order,expectedPrice:175,offerKey:query(sku,clock).key},tomorrow),{code:'PRICE_CHANGED'});
console.log('PASS 常驻品限时折扣到期恢复与过期报价拒绝');
