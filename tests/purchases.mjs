import assert from 'node:assert/strict';
import {purchaseHistory,quoteItem,settlePurchase} from '../js/shared/purchases.js';
import {owns,unlockSources} from '../js/shared/items.js';
import {checkedKit} from '../server/services/vehicleRules.js';
// 默认内存库。显式设置 MA_TEST_MONGO_PORT 才访问本机临时实例，忽略生产连接串。
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{1,5}$/.test(port));
process.env.DB_PROVIDER=port?'mongodb':'memory';
process.env.MONGODB_URI=port?'mongodb://127.0.0.1:'+port:'';
process.env.MONGODB_DB='ma_test_'+crypto.randomUUID().replaceAll('-','');
const {registerAccount,loginAccount,purchaseForAccount:buy,syncAccountProfile:sync}=await import('../server/services/auth.js');
const {loadProfile,saveProfile}=await import('../server/services/db.js');
const credentials={username:'coin-test',password:'test-local'};
const {account:{uid},profile}=await registerAccount(credentials);
const req={sku:'visors:violet',expectedPrice:250,requestId:'order_0001',revision:0};
for(const sku of ['tracers:cyber','tracers:aurora','weapon:knife','weapon:beam','weaponSkin:mp5:crown','part:mask:none','outfit:field',
 'vehicleSkin:laureate','vehicleSkin:dune','title:deploy','avatar:bolt','__proto__',{},null]){
 assert.equal(quoteItem(sku),null);
 await assert.rejects(buy(uid,{...req,sku}),{status:400});
}
for(const expectedPrice of [-1,'250',null,249.5,Number.MAX_SAFE_INTEGER+1]){
 await assert.rejects(buy(uid,{...req,expectedPrice}),{code:'INVALID'});
}
await assert.rejects(buy(uid,req),{code:'FUNDS'});
await assert.rejects(buy(uid,{...req,expectedPrice:200}),{code:'PRICE_CHANGED'});
assert.equal((await loadProfile(uid)).credits,150);
assert(!purchaseHistory(await loadProfile(uid)).length);
const seed={...profile,credits:1000,unlockedWeapons:[...profile.unlockedWeapons,'svd'],
 rewardBook:{inventory:{weapon:['akm']},paid:{'old:1':15},recent:[],pending:[]}};
assert(await saveProfile(uid,seed,0));
for(const sku of ['weapon:svd','weapon:akm']){
 await assert.rejects(buy(uid,{...req,sku,expectedPrice:350}),{code:'UNAVAILABLE'});
}
const stale=await loadProfile(uid);
if(port){
 // 只对本次随机创建的本机测试库临时加校验，验证数据库拒写不会产生半笔交易。
 const {MongoClient}=await import('../server/node_modules/mongodb/lib/index.js');
 const client=new MongoClient(process.env.MONGODB_URI);
 try{
  const db=client.db(process.env.MONGODB_DB);
  await db.command({collMod:'profiles',validator:{purchases:{$exists:false}}});
  await assert.rejects(buy(uid,req),{code:121});
  assert.deepEqual(await loadProfile(uid),stale);
  await db.command({collMod:'profiles',validator:{}});
  console.log('PASS MongoDB 拒写后存档逐字段不变，继续用同一交易编号重试');
 }finally{await client.close()}
}
const orders=await Promise.all(Array.from({length:16},()=>buy(uid,req)));
assert.equal(orders.filter(o=>!o.replayed).length,1);
for(const result of orders)assert.deepEqual(result.receipt,orders[0].receipt);
assert(!await saveProfile(uid,stale,0));
const first=await loadProfile(uid);
assert.equal(first.credits,750);
assert.equal(first.revision,1);
assert.equal(first.unlockedVisors.filter(id=>id==='violet').length,1);
assert.deepEqual(first.rewardBook,seed.rewardBook);
assert.equal(first.purchases.length,1);
assert.deepEqual(unlockSources(first,req.sku),['purchase']);
assert.equal(checkedKit({primaryId:'mp5'},{profile:first}).kit.primaryId,'m4a1');
await assert.rejects(buy(uid,{...req,sku:'visors:crimson',expectedPrice:200}),{code:'REUSED'});
await assert.rejects(buy(uid,{...req,revision:1,requestId:'different'}),{code:'OWNED'});
await assert.rejects(sync(uid,{revision:0,credits:1000}),{status:409});
for(const change of [{credits:500},{credits:1000},{purchases:[]},{unlockedWeapons:['awp']},
 {credits:250,unlockedWeapons:['awp']}]){
 await assert.rejects(sync(uid,{revision:1,...change}),{status:400});
}
const race=await Promise.allSettled(['visors:gold','avatar:compass'].map((sku,i)=>
 buy(uid,{sku,expectedPrice:quoteItem(sku),revision:1,requestId:'two_skus_'+i})));
assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
assert.equal(race.find(x=>x.status==='rejected').reason.status,409);
const second=await loadProfile(uid);
assert.equal(second.purchases.length,2);
assert.equal(second.credits,750-second.purchases[1].price);
assert(owns(second,second.purchases[1].sku));
const replay=await buy(uid,req);
assert.deepEqual(replay.receipt,first.purchases[0]);
assert.deepEqual(replay.profile,second);
const again=(await loginAccount(credentials)).profile;
assert.equal(again.credits,second.credits);
assert.deepEqual(purchaseHistory(again),[second.purchases[1],first.purchases[0]]);
const other=(await registerAccount({...credentials,username:'coin-other'})).account.uid;
assert.deepEqual(purchaseHistory(await loadProfile(other)),[]);
const retry={...req,sku:'visors:cyan',expectedPrice:150};
const concurrent=await Promise.allSettled([buy(other,retry),sync(other,{revision:0,credits:150})]);
assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
const now=await loadProfile(other);
if(!now.purchases)await buy(other,{...retry,revision:now.revision});
assert.equal((await loadProfile(other)).credits,0);
assert.equal((await loadProfile(other)).purchases.length,1);
assert.equal((await loadProfile(uid)).credits,second.credits);
const damaged={...seed,unlockedVisors:{}};
assert.throws(()=>settlePurchase(damaged,req),{code:'GRANT'});
assert.equal(damaged.credits,1000);
assert.equal(damaged.purchases,undefined);
console.log('PASS',process.env.DB_PROVIDER,'同号 16 并发、异号竞争、同版同步竞争、核价、旧授权、余额、流水、回放、隔离与重登');
// 仅本测试进程启用折扣和每日分组限购。
const {shopConfig}=await import('../js/config/shop.js');
const {offerFor}=await import('../js/shared/offers.js');
const {worldTime}=await import('../server/services/worldTime.js');
const {accountWishes}=await import('../server/services/auth.js');
const {account:{uid:buyer}}=await registerAccount({username:'sale-test',password:'test-local'});
const initial=await loadProfile(buyer);
assert(await saveProfile(buyer,{...initial,credits:1000},0));
shopConfig.limits.special={period:'daily',max:1};
const ids=['visors:violet','visors:crimson'];
const saleOrders=ids.map((sku,i)=>{
 shopConfig.rules[sku]={discount:20,limit:'special'};
 const {key,price}=offerFor(sku,initial,worldTime());
 return {sku,offerKey:key,expectedPrice:price,revision:0,requestId:'sale_test_'+i};
});
await assert.rejects(buy(buyer,{...saleOrders[0],offerKey:'forged'}),{code:'PRICE_CHANGED'});
await Promise.all(ids.map(sku=>accountWishes(buyer,{sku,saved:true})));
const outcomes=await Promise.allSettled(saleOrders.map(o=>buy(buyer,o)));
assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
const win=outcomes.findIndex(x=>x.status==='fulfilled');
const paid=await loadProfile(buyer);
assert.equal(paid.credits,1000-saleOrders[win].expectedPrice);
assert.equal(paid.purchases.length,1);
await assert.rejects(buy(buyer,{...saleOrders[1-win],revision:1}),{code:'LIMIT'});
shopConfig.rules[ids[win]].enabled=false;
assert((await buy(buyer,saleOrders[win])).replayed);
const relog=await loginAccount({username:'sale-test',password:'test-local'});
assert(owns(relog.profile,ids[win]));
assert.deepEqual((await accountWishes(buyer)).sort(),[...ids].sort());
assert.deepEqual(await accountWishes(uid),[]);
assert.deepEqual(await accountWishes(buyer,{sku:ids[win],saved:false}),[ids[1-win]]);
assert.equal((await loadProfile(buyer)).revision,1);
console.log('PASS',process.env.DB_PROVIDER,'限购并发、折扣核价、下架重放、账号心愿单重登隔离');
if(port)process.exit(0);
