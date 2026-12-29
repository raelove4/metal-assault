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
const req={sku:'weapon:mp5',expectedPrice:250,requestId:'order_0001',revision:0};
for(const sku of ['weapon:knife','weapon:beam','weaponSkin:mp5:crown','part:mask:none','outfit:field',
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
 await assert.rejects(buy(uid,{...req,sku,expectedPrice:quoteItem(sku)}),{code:'OWNED'});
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
assert.equal(first.unlockedWeapons.filter(id=>id==='mp5').length,1);
assert.deepEqual(first.rewardBook,seed.rewardBook);
assert.equal(first.purchases.length,1);
assert.deepEqual(unlockSources(first,req.sku),['purchase']);
assert.equal(checkedKit({primaryId:'mp5'},{profile:first}).kit.primaryId,'mp5');
await assert.rejects(buy(uid,{...req,sku:'weapon:g18',expectedPrice:200}),{code:'REUSED'});
await assert.rejects(buy(uid,{...req,revision:1,requestId:'different'}),{code:'OWNED'});
await assert.rejects(sync(uid,{revision:0,credits:1000}),{status:409});
for(const change of [{credits:500},{credits:1000},{purchases:[]},{unlockedWeapons:['awp']},
 {credits:250,unlockedWeapons:['awp']}]){
 await assert.rejects(sync(uid,{revision:1,...change}),{status:400});
}
const race=await Promise.allSettled(['weapon:awp','weapon:rpg'].map((sku,i)=>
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
const damaged={...seed,unlockedWeapons:{}};
assert.throws(()=>settlePurchase(damaged,req),{code:'GRANT'});
assert.equal(damaged.credits,1000);
assert.equal(damaged.purchases,undefined);
console.log('PASS',process.env.DB_PROVIDER,'同号 16 并发、异号竞争、同版同步竞争、核价、旧授权、余额、流水、回放、隔离与重登');
if(port)process.exit(0);
