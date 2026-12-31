import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,item,owns,canEquip} from '../js/shared/items.js';
import {contentsFor,offerFor,wishable} from '../js/shared/offers.js';
import {settlePurchase} from '../js/shared/purchases.js';
import {shopConfig,memberValues} from '../js/config/shop.js';
import {worldTime} from '../server/services/worldTime.js';
import {ownedSkins,skinId} from '../js/config/vehicleSkins.js';
import {canUseAvatar} from '../js/config/ranks.js';
process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
const {registerAccount,loginAccount,purchaseForAccount:buy,updateAccountAvatar,syncAccountProfile}=await import('../server/services/auth.js');
const {saveProfile,loadProfile}=await import('../server/services/db.js');
const blank={revision:0,credits:10000};
const sku='bundle:frontier';
const order=(p,id=sku,requestId='bundle_test_01',clock=null,config=shopConfig)=>{
 const {price,key}=offerFor(id,p,clock,config);
 return {sku:id,requestId,revision:p.revision,expectedPrice:price,offerKey:key};
};
test('拒绝曳光、枪械、嵌套与非法商品，重复成员只计一次',()=>{
 for(const row of Object.values(catalog).filter(r=>['weapon','tracers'].includes(r.type))){
  assert(!wishable(row.id));
  assert.throws(()=>settlePurchase(blank,{...order(blank),sku:row.id}),{code:'UNAVAILABLE'});
 }
 const cap='part:hat:scoutcap';
 for(const id of [sku,'outfit:shade','weapon:mp5','tracers:gold','vehicleSkin:reef','fake','__proto__'])
  assert.equal(contentsFor({members:[cap,id]},blank),null);
 const c=contentsFor({members:[cap,cap]},blank);
 assert.deepEqual(c.grants,[cap]);assert.equal(c.total,400);
 assert(canEquip({unlockedTracers:['gold']},'tracers:gold'));
});
test('混合组合按剩余价值折价，只发缺项并忽略客户端指定物品',()=>{
 const p={...blank,rewardBook:{inventory:{avatar:['compass']}}};
 const req=order(p);
 assert.equal(req.expectedPrice,1920);
 const {profile,receipt}=settlePurchase(p,{...req,grants:['weapon:mp5'],discount:99});
 assert.deepEqual(receipt.granted,item(sku).members.slice(0,3));
 assert.equal(profile.credits,8080);
 assert.deepEqual(profile.rewardBook.inventory.avatar,['compass']);
 assert(!owns(profile,'weapon:mp5'));assert(owns(profile,sku));assert(!canEquip(profile,sku));
 assert.equal(offerFor(sku,profile).price,0);
 assert.throws(()=>settlePurchase(profile,{...req,requestId:'new_order'}),{code:'OWNED'});
 assert(settlePurchase(profile,req).replayed);
});
test('折价与限时折扣仅最终向上取整，最低 1 金币，过期拒绝',()=>{
 const id='outfit:shade',p={...blank,rewardBook:{inventory:{part:['eyewear:smoke']}}};
 const t=worldTime(),end=t.serverTime+1000;
 const config={...shopConfig,savings:{},rules:{[id]:{promo:{start:0,end,discount:23}}}};
 const req=order(p,id,'partial_01',t,config);
 assert.equal(req.expectedPrice,Math.ceil(2800*2400*77/260000));
 assert.equal(settlePurchase(p,req,t.serverTime,t,config).receipt.price,req.expectedPrice);
 assert.throws(()=>settlePurchase(p,req,end,worldTime(end),config),{code:'PRICE_CHANGED'});
 config.rules[id].promo.discount=99;
 const almost={rewardBook:{inventory:{part:item(id).members.filter(x=>!x.includes('smoke')).map(x=>x.slice(5))}}};
 assert.equal(offerFor(id,almost,t,config).price,3);
 const smoke='part:eyewear:smoke',previous=memberValues[smoke];
 try{
  memberValues[smoke]=1;
  assert.equal(offerFor(id,almost,t,config).price,1);
  memberValues[smoke]=0;
  assert.equal(offerFor(id,almost,t,config),null);
 }finally{memberValues[smoke]=previous}
 const tiny={...blank,rewardBook:{inventory:{part:['hat:scoutcap'],avatar:['compass'],vehicleSkin:['badland']}}};
 const one=offerFor(sku,tiny,t,{...config,rules:{[sku]:{discount:99}}});
 assert.equal(one.price,7);
 assert.equal(offerFor('visors:cyan',blank,t,{...config,rules:{'visors:cyan':{discount:99}}}).price,2);
});
test('等价缺项交换、失效修订和余额不足均拒绝',()=>{
 const a={...blank,rewardBook:{inventory:{weaponSkin:['m4a1:depot']}}};
 const b={...blank,rewardBook:{inventory:{weaponSkin:['mp5:depot']}}};
 const req=order(a,'bundle:patrol');
 assert.equal(req.expectedPrice,640);
 assert.equal(req.expectedPrice,order(b,'bundle:patrol').expectedPrice);
 assert.throws(()=>settlePurchase(b,req),{code:'PRICE_CHANGED'});
 assert.throws(()=>settlePurchase({...a,revision:1},req),{code:'STALE'});
 assert.throws(()=>settlePurchase({...a,credits:639},req),{code:'FUNDS'});
});
test('载具组合下架不影响历史持有、装备和订单重试',()=>{
 const id='bundle:convoy',req=order(blank,id);
 const {profile}=settlePurchase(blank,req);
 const off={...shopConfig,rules:{[id]:{enabled:false},'vehicleSkin:scarlet':{enabled:false}}};
 assert.equal(offerFor(id,profile,null,off),null);
 assert.equal(offerFor('vehicleSkin:scarlet',profile,null,off),null);
 assert(settlePurchase(profile,req,0,null,off).replayed);
 for(const k of ['scarlet','badland'])assert.equal(skinId('tank',k,ownedSkins({},1,profile.rewardBook)),k);
});
async function fixture(username,inventory={}){
 const creds={username,password:'local_only'};
 const {account:{uid},profile}=await registerAccount(creds);
 assert(await saveProfile(uid,{...profile,credits:10000,rewardBook:{paid:{},pending:[],recent:[],inventory}},0));
 return {uid,creds,p:await loadProfile(uid)};
}
test('末项发放失败时，前面三项、金币、流水与修订全部不变',async()=>{
 const {uid,p}=await fixture('shop_failure',{avatar:{}});
 const snapshot=structuredClone(p);
 await assert.rejects(buy(uid,order(p)),{code:'GRANT'});
 assert.deepEqual(await loadProfile(uid),snapshot);
});
test('同号并发只扣一次，重登保持四项，头像和授权跨会话一致',async()=>{
 const {uid,creds,p}=await fixture('shop_replay');
 const req=order(p);
 const results=await Promise.all(Array.from({length:16},()=>buy(uid,req)));
 assert.equal(results.filter(r=>!r.replayed).length,1);
 for(const r of results)assert.deepEqual(r.receipt,results[0].receipt);
 let saved=await loadProfile(uid);
 assert.equal(saved.credits,7600);assert.equal(saved.revision,1);assert.equal(saved.purchases.length,1);
 assert(canUseAvatar('compass',1,saved.rewardBook));
 assert((await updateAccountAvatar(uid,{avatarId:'compass'})).ok);
 await assert.rejects(syncAccountProfile(uid,{revision:0,records:[]}),{status:409});
 const logged=await loginAccount(creds);
 assert.equal(logged.account.avatarId,'compass');assert(owns(logged.profile,sku));
 assert.deepEqual(logged.profile.purchases,saved.purchases);
});
test('不同订单争抢共用枪皮，按新报价补齐且仅一份授权',async()=>{
 const {uid,p}=await fixture('shop_overlap');
 const orders=[order(p),order(p,'bundle:patrol','bundle_test_02')];
 const results=await Promise.allSettled(orders.map(r=>buy(uid,r)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const lost=results.findIndex(r=>r.status==='rejected');
 assert.equal(results[lost].reason.status,409);
 const next=await loadProfile(uid);
 const req=order(next,orders[lost].sku,'bundle_test_03');
 assert.equal(req.expectedPrice,orders[lost].expectedPrice-640);
 const {profile}=await buy(uid,req);
 assert.equal(profile.credits,6960);
 assert.equal(profile.purchases.length,2);
 assert.equal(profile.purchases.flatMap(x=>x.granted).filter(x=>x==='weaponSkin:m4a1:depot').length,1);
 assert(orders.every(r=>owns(profile,r.sku)));
});

test('隔离目录验证名片、徽章预留商品与组合发放',async()=>{
 const {execFileSync}=await import('node:child_process');
 execFileSync(process.execPath,['--input-type=module','-e',`
  import assert from 'node:assert/strict';
  import {reservedGoods,bundles} from './js/config/shop.js';
  reservedGoods.badge.test={name:'测试徽章',cost:120};
  reservedGoods.nameplate.test={name:'测试名片',cost:180};
  bundles.test={name:'测试组合',cost:240,members:['badge:test','nameplate:test','badge:test']};
  const {settlePurchase}=await import('./js/shared/purchases.js');
  const {offerFor}=await import('./js/shared/offers.js');
  const {owns}=await import('./js/shared/items.js');
  const p={credits:500,revision:0},sku='bundle:test';
  const {price,key,total}=offerFor(sku,p);
  assert.equal(total,300);
  const {profile,receipt}=settlePurchase(p,{sku,revision:0,requestId:'reserved_01',expectedPrice:price,offerKey:key});
  assert.equal(profile.credits,260);
  assert.deepEqual(receipt.granted,['badge:test','nameplate:test']);
  assert(owns(profile,sku));
 `],{cwd:new URL('../',import.meta.url)});
});
