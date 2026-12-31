import assert from 'node:assert/strict';
import {catalog,owns,canEquip,equippedEffects} from '../js/shared/items.js';
import {shopConfig} from '../js/config/shop.js';
import {uniforms,uniformSlots} from '../js/config/collection.js';
import {worldTime} from '../server/services/worldTime.js';
import {offerFor,featured} from '../js/shared/offers.js';
import {settlePurchase,quoteItem} from '../js/shared/purchases.js';
import {allowedLook,normalizeLook,tryKit} from '../js/render/assets/wardrobe.js';
import {packAvatar,unpackAvatar} from '../js/shared/roomLook.js';
import {setGunSkin} from '../js/shared/weaponCareer.js';
import {vehicles} from '../js/config/vehicles.js';
import {ownedSkins,skinLoadout} from '../js/config/vehicleSkins.js';

const stock=Object.values(catalog).filter(r=>quoteItem(r.id)!==null);
const fresh=[...shopConfig.daily,...shopConfig.weekly,...shopConfig.theme];
assert.equal(stock.length,29);
assert.equal(fresh.length,21);
assert.equal(new Set(fresh).size,21);
assert.equal(fresh.reduce((n,k)=>n+quoteItem(k),0),29800);
assert.equal(stock.reduce((n,r)=>n+r.cost,0),37240);
const old=stock.filter(r=>!fresh.includes(r.id));
assert.equal(old.length,8);
for(let i=0;i<65;i++){
 const t=worldTime(Date.UTC(2027,0,1+i)),pick=featured(t);
 for(const row of stock){
  const o=offerFor(row.id,{},t);
  const discount=row.id===pick.weekly?20:[pick.daily,pick.theme].includes(row.id)?10:0;
  assert.equal(o.price,row.cost*(100-discount)/100);
  assert.equal(o.discount,discount);
 }
}
const t=worldTime(Date.UTC(2027,0,1));
const free={credits:50000,revision:0,unlockedWeapons:['m4a1','knife','deagle']};
const request=(sku,p,clock=t)=>{
 const o=offerFor(sku,p,clock);
 return {requestId:'collection_'+p.revision,sku,revision:p.revision,expectedPrice:o.price,offerKey:o.key};
};
for(const id of fresh){
 const req=request(id,free);
 const result=settlePurchase(free,req,t.serverTime,t);
 assert(owns(result.profile,id));assert(!owns(free,id));
 assert.equal(result.profile.credits,50000-req.expectedPrice);
 assert.equal(result.profile.purchases.length,1);
 if(catalog[id].weapon&&catalog[id].weapon!=='m4a1'){
  assert(!owns(result.profile,'weapon:'+catalog[id].weapon));
  assert(!canEquip(result.profile,id));
  assert.throws(()=>setGunSkin(result.profile,catalog[id].weapon,'depot'));
 }
}
for(const key of Object.keys(uniforms)){
 const look=tryKit(key,null,false);
 const paid=settlePurchase(free,request('outfit:'+key,free),t.serverTime,t).profile;
 assert.deepEqual(allowedLook(look,paid),look);
 assert.deepEqual(allowedLook(look,free).preset,'field');
 for(const slot of uniformSlots){
  const id='part:'+slot+':'+key;
  assert(!owns(free,id)&&owns(paid,id));assert.equal(quoteItem(id),null);
 }
 for(const visor of ['saffron','glacier','phantom']){
  const code=packAvatar('abcdefghijklm',look,visor);
  assert(code.length<=32);
  assert.deepEqual(unpackAvatar(code).look,look);
  assert.equal(unpackAvatar(code).visor,visor);
 }
}
console.log('PASS 29 件、21 件轮换、总价、65 个游戏日轮换、分拆授权、外观编码及武器隔离');
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{1,5}$/.test(port));
process.env.DB_PROVIDER=port?'mongodb':'memory';
process.env.MONGODB_URI=port?'mongodb://127.0.0.1:'+port:'';
process.env.MONGODB_DB='collection_'+crypto.randomUUID().replaceAll('-','');
const {loadProfile,saveProfile}=await import('../server/services/db.js');
const {registerAccount,loginAccount,purchaseForAccount:buy,syncAccountProfile:sync,updateAccountAppearance:wear,accountWishes}=await import('../server/services/auth.js');
const creds={username:'catalog_33',password:'local_only'};
const {account:{uid},profile}=await registerAccount(creds);
const {account:{uid:other}}=await registerAccount({...creds,username:'other_33'});
assert(await saveProfile(uid,{...profile,credits:50000,unlockedTracers:["default","aurora"]},0));
const outfit=normalizeLook({preset:'specter',hat:'marshal'});
assert(!(await wear(other,outfit)).ok);
let p=await loadProfile(uid),total=0;
for(const {id,type} of stock){
 if(type==="bundle"){assert(owns(p,id));continue}
 const now=worldTime(),order=request(id,p,now);
 const forged={...order,expectedPrice:order.expectedPrice-1};
 await assert.rejects(buy(uid,forged),{code:'PRICE_CHANGED'});
 const both=await Promise.all([buy(uid,order),buy(uid,order)]);
 assert.equal(both.filter(x=>!x.replayed).length,1);
 p=both[0].profile;
 total+=order.expectedPrice;
 assert.equal(p.credits,50000-total);
 assert.equal(p.purchases.length,p.revision);
 assert(owns(p,id));
 assert(!owns(await loadProfile(other),id));
 await assert.rejects(buy(uid,{...order,revision:p.revision,requestId:'repeat_'+p.revision}),{code:'OWNED'});
}
assert((await wear(uid,outfit)).ok);
assert.deepEqual(await accountWishes(uid,{sku:'outfit:specter',saved:true}),['outfit:specter']);
assert.deepEqual(await accountWishes(other),[]);
assert.equal(p.purchases.length,26);
const skins=Object.fromEntries(Object.keys(vehicles).map(k=>[k,'circuit']));
assert.deepEqual(skinLoadout(skins,ownedSkins({},p.level,p.rewardBook)),skins);
await sync(uid,{revision:p.revision,records:[],equipGunSkin:{id:'m4a1',key:'depot'},equippedTracer:'aurora',equippedVisor:'phantom',vehicleGarage:{mods:{},skins}});
const logged=await loginAccount(creds);
assert.equal(logged.profile.credits,50000-total);
assert.deepEqual(logged.account.appearance,outfit);
assert.equal(logged.profile.gunSkins.m4a1,'depot');
assert.deepEqual(logged.profile.vehicleGarage.skins,skins);
assert.deepEqual(equippedEffects(logged.profile),{tracer:'aurora',visor:'phantom'});
assert(stock.every(row=>owns(logged.profile,row.id)));
assert(!canEquip(await loadProfile(other),'part:hat:marshal'));
console.log('PASS',process.env.DB_PROVIDER,'26 件逐件并发、伪价拒绝、重复保护、全车型、重登和账号隔离');
if(port)process.exit(0);
