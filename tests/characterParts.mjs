import {offerFor} from '../js/shared/offers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {options,presets,normalizeLook,allowedLook} from '../js/render/assets/wardrobe.js';
import {item,canEquip,owns,migrateParts} from '../js/shared/items.js';
import {settlePurchase} from '../js/shared/purchases.js';
import {grant} from '../js/shared/rewards.js';
import {registerAccount,loginAccount,updateAccountAppearance as wear,updateAccountNickname,syncAccountProfile} from '../server/services/auth.js';
import {loadProfile,saveProfile} from '../server/services/db.js';

test('全部基础特征开放，服饰恰为两个模板的并集',()=>{
 for(const [slot,[,...keys]] of Object.entries(options))for(const key of keys){
  const basic=['body','face','skin','hair','hairColor'].includes(slot);
  assert.equal(canEquip({},'part:'+slot+':'+key,{slot}),basic||[presets.field[slot],presets.ridge[slot]].includes(key));
 }
 for(const key of Object.keys(presets))assert(!canEquip({},'outfit:'+key));
 for(const preset of ['polar','dune','tide','shade']){
  const safe=allowedLook({preset,hat:'beret',skin:'bronze',boots:'invalid'},{});
  assert.equal(safe.hat,'beret');assert.equal(safe.skin,'bronze');assert.equal(safe.shirt,'tank');
  assert.deepEqual(allowedLook(safe,{}),safe);
 }
 assert.deepEqual(allowedLook({preset:'__proto__'},{}),normalizeLook());
});

test('组合交易去重、重放、余额及无独立套装授权',()=>{
 let p={credits:20000};
 for(const [revision,key] of ['shade','specter','cinder'].entries()){
  const sku='outfit:'+key,row=item(sku);
  const {key:offerKey,price}=offerFor(sku,p);
  assert.equal(price,revision?Math.ceil(row.cost*2400/2600):row.cost);
  const req={revision,sku,offerKey,expectedPrice:price,requestId:'test_parts_'+key};
  const result=settlePurchase({...p,revision},req);
  assert.equal(result.profile.credits,p.credits-price);
  p=result.profile;
  assert.equal(p.rewardBook.inventory.outfit,undefined);
  assert.equal(p.rewardBook.inventory.part.length,8*(revision+1)+1);
  assert(row.members.every(id=>canEquip(p,id)));
  assert(!canEquip(p,sku));assert(owns(p,sku));
  assert(settlePurchase(p,req).replayed);
  assert.throws(()=>settlePurchase(p,{...req,requestId:req.requestId+'_again'}),{code:'OWNED'});
 }
 assert.equal(p.purchases.length,3);
});

test('历史订单与授权转换幂等，独立奖励只解锁指定槽',()=>{
 const old={purchases:[{sku:'outfit:shade'},{sku:'part:hat:marshal'}],rewardBook:{inventory:{outfit:['polar','shade'],part:['hat:shade']}}};
 const p=migrateParts(old);
 assert.equal(p.rewardBook.inventory.part.length,10);
 assert.equal(old.rewardBook.inventory.part.length,1);
 assert.strictEqual(migrateParts(p),p);
 assert(!owns(p,'part:shirt:polar'));
 grant(p,'test:clothing',{part:['shirt:polar','shirt:polar']});
 assert(owns(p,'part:shirt:polar'));assert(!owns(p,'part:pants:polar'));
 assert.equal(p.rewardBook.inventory.part.length,11);
 assert.throws(()=>grant(p,'test:bad',{part:['boots:shade']}));
});

test('注册命名、禁改名、旧档、云端混搭、缺失面罩、伪造与重登',async()=>{
 const creds={username:'parts_test',password:'local_only',nickname:'初始名'};
 const {account:{uid},profile}=await registerAccount(creds);
 assert.equal(await updateAccountNickname(uid,'已改名'),null);
 const look={...normalizeLook({preset:'ridge'}),hat:'shade',shirt:'tank'};
 assert(!(await wear(uid,look)).ok);
 await saveProfile(uid,{...profile,rewardBook:{...profile.rewardBook,inventory:{outfit:['shade']}}},0);
 const {mask,...legacy}=look;
 assert((await wear(uid,legacy)).ok);
 for(const bad of [{hat:'marshal'},{hat:undefined},{shirt:'polar'},{mask:'unknown'},{preset:'constructor'}])
  assert(!(await wear(uid,{...look,...bad})).ok);
 const current=await loadProfile(uid);
 await syncAccountProfile(uid,{revision:current.revision,records:[],rewardBook:{inventory:{part:['hat:marshal']}}});
 const logged=await loginAccount(creds);
 assert.equal(logged.account.uid,uid);assert.equal(logged.account.nickname,creds.nickname);
 assert.deepEqual(logged.account.appearance,look);
 assert(!owns(logged.profile,'part:hat:marshal'));
 assert(owns(logged.profile,'part:hat:shade'));
});
