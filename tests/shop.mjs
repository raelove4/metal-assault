// Node 24+。只读检查现有目录、试穿与授权，不连接账号或房间。
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {catalog,owns} from '../js/shared/items.js';
import {quoteItem,settlePurchase,purchaseHistory} from '../js/shared/purchases.js';
import {normalizeLook} from '../js/render/assets/wardrobe.js';
import {packAvatar} from '../js/shared/roomLook.js';
registerHooks({resolve(s,c,next){
 if(s==='three')return {url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
 return next(s,c);
}});
const {shopList,shopPreview}=await import('../js/ui/shop.js');
const p={credits:250,revision:0,unlockedWeapons:['m4a1','knife','deagle']};
const look=normalizeLook({preset:'tide',hair:'crop',mark:'tape'});
const original=packAvatar('vanguard',look,'cyan');
const before=structuredClone(p);
const rows=shopList('all','all',p);
assert.equal(rows.length,46);
assert.equal(shopList('primary','new',p).length,7);
assert.equal(shopList('secondary','new',p)[0].key,'g18');
assert.equal(shopList('outfit','owned',p).length,5);
assert.equal(shopList('outfit','new',p).length,3);
assert.equal(shopList('all','owned',p).length,5);
assert.equal(new Set(rows.map(x=>x.id)).size,rows.length);
for(const row of rows){
 const model=shopPreview(row,look,false);
 if(row.type==='weapon'){
  assert.equal(model.id,row.key);
  assert(row.cost>0&&row.cost===quoteItem(row.id));
  model.dmg=0;
  assert(shopPreview(row,look).dmg>0);
 }else if(row.type==='outfit'){
  assert.equal(model.preset,row.key);
  assert.equal(quoteItem(row.id),row.cost??null);
  const custom=shopPreview(row,look,true);
  for(const k of ['body','face','skin','hair','hairColor','mark'])assert.equal(custom[k],look[k]);
 }else{
  assert.equal(quoteItem(row.id),row.cost);
  if(row.type==='weaponSkin'){assert.equal(model.id,row.weapon);assert.equal(model.gunSkin,'depot')}
  if(row.type==='vehicleSkin')assert.equal(model.paint.length,4);
  if(row.type==='part')assert.equal(model[row.slot],row.key.split(':')[1]);
  if(row.type==='visors')assert.equal(model.eyewear,'smoke');
  if(row.type==='tracers')assert(model.color);
 }
}
assert.equal(original,packAvatar('vanguard',look,'cyan'));
assert.deepEqual(p,before);
for(const row of [undefined,{},catalog['weaponSkin:mp5:crown'],catalog['vehicleSkin:reef'],catalog['weapon:knife']]){
 assert.equal(shopPreview(row,look),null);
}
const order={sku:'weapon:mp5',expectedPrice:250,revision:0,requestId:'shop_order1'};
const {profile}=settlePurchase(p,order);
assert.equal(profile.credits,0);
assert(owns(profile,order.sku));
assert.equal(shopList('primary','owned',profile)[0].id,order.sku);
assert(!shopList('primary','new',profile).some(x=>x.id===order.sku));
assert.equal(purchaseHistory(profile).length,1);
assert.deepEqual(p,before);
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
for(const id of ['btn-open-shop','shop-screen'])assert.equal(html.split('id="'+id+'"').length,2);
console.log('PASS 商店分类、价格、持有、试穿隔离、房间外观不变、异常编号与交易后筛选');
