import {rankPanel} from '../js/ui/rankPanel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {WEAPONS_DB,DEFAULT_PRESETS} from '../js/config/weapons.js';
import {WEAPON_RANKS as table} from '../js/config/progressionConfig.js';
import {canEquip,owns,legalGuns,unlockHint,unlockSources} from '../js/shared/items.js';
import {offerFor,wishable} from '../js/shared/offers.js';
import {grant,grantItems} from '../js/shared/rewards.js';
import {settlePurchase} from '../js/shared/purchases.js';
import {equip,reset,equipStage} from '../server/game/infantry.js';
import {checkedKit} from '../server/services/vehicleRules.js';
import {equip as vehicleEquip} from '../js/vehicles/soldier.js';
import {careerPanel} from '../js/ui/weaponCareer.js';
import {pickupSlot} from '../js/shared/weaponPickups.js';
const ids=Object.keys(WEAPONS_DB);
const legacy={credits:9999,level:1,revision:7,unlockedWeapons:ids,purchases:[{sku:'weapon:awp',price:500,requestId:'old_purchase'}],rewardBook:{inventory:{weapon:ids}}};
const allowedGuns=p=>new Set(ids.filter(id=>canEquip(p,'weapon:'+id)));
test('全部军衔边界和历史授权隔离',()=>{
 assert.deepEqual(table,{m4a1:1,knife:1,baton:4,axe:7,saber:12,hammer:16,deagle:1,mp5:3,g18:5,m870:8,akm:10,lmg:13,vector:15,svd:18,rpg:20,awp:25});
 assert.deepEqual(ids.sort(),Object.keys(table).sort());
 for(let level=1;level<=90;level++)for(const id of ids){
  const p={...legacy,level};
  assert.deepEqual(unlockSources(p,'weapon:'+id),level>=table[id]?['rank']:[]);
 }
 assert.equal(unlockHint('rpg'),'下士Ⅴ 解锁');
 assert.equal(unlockHint('awp'),'中士Ⅴ 解锁');
});
test('拒绝全部旧购枪、心愿单和奖励授权，余额流水不变',()=>{
 const p=structuredClone(legacy);
 for(const id of ids){
  const sku='weapon:'+id;
  assert(!wishable(sku)&&!offerFor(sku,p,null));
  assert.throws(()=>settlePurchase(p,{sku,revision:7,expectedPrice:500,requestId:'no_purchase'}),{code:'UNAVAILABLE'});
  assert.throws(()=>grantItems(p,'mission:1',[sku]));
  assert.throws(()=>grant(p,'mission:2',{weapon:[id]}));
 }
 assert.deepEqual(p,legacy);
});
test('五套初始配装和旧档回退，步战复活及联合战不补发第二把枪',()=>{
 for(const raw of [...DEFAULT_PRESETS,{primaryId:'awp',primary2Id:'lmg',secondaryId:'g18',attachments:{muzzle:'suppressor'}}]){
  const m={allowedGuns:allowedGuns(legacy)},p={};
  for(const k of [legalGuns(raw,legacy),checkedKit(raw,{profile:legacy}).kit,equip(p,m,raw).kit]){
   assert.deepEqual([k.primaryId,k.primary2Id,k.secondaryId],['m4a1',null,'deagle']);
   const soldier={};vehicleEquip(soldier,k);assert.equal(soldier.guns.backup,null);
  }
  reset(m);assert.equal(equip(p,m,m.previousKit).guns[1],null);
 }
});
test('普通配装在不同军衔下，客户端、步战、联合战一致',()=>{
 for(const level of new Set(Object.values(table)))for(const primaryId of ids){
  const p={level},raw={primaryId,primary2Id:'awp',secondaryId:'g18'};
  const a=legalGuns(raw,p),b=equip({},{allowedGuns:allowedGuns(p)},raw).kit,c=checkedKit(raw,{profile:p}).kit;
  for(const k of ['primaryId','primary2Id','secondaryId'])assert(a[k]===b[k]&&b[k]===c[k]);
  assert.notEqual(a.primaryId,a.primary2Id);
 }
});
test('靶场、军备与地图拾取不产生永久使用资格，AT 不进普通槽',()=>{
 const p=structuredClone(legacy),m={allowedGuns:allowedGuns(p)};
 for(const id of ids)assert(canEquip(p,'weapon:'+id,{practice:true,slot:'infantry'}));
 for(const id of ['beam','seeker'])assert(!canEquip(p,'weapon:'+id,{practice:true,slot:'infantry'}));
 const stage= equipStage({},m,{...DEFAULT_PRESETS[0],primaryId:'awp'});
 assert.equal(stage.guns[0].id,'awp');
 assert.equal(pickupSlot(stage.guns,'rpg').slot,1);
 assert(!owns(p,'weapon:awp')&&!owns(p,'weapon:rpg'));
 assert.deepEqual(p,legacy);
});
test('单次晋升即获得资格，购买皮肤不授权本体且不重复提示购买',()=>{
 const p=structuredClone(legacy);
 p.rewardBook.inventory.weaponSkin=['mp5:depot'];
 assert(owns(p,'weaponSkin:mp5:depot'));
 assert(!canEquip(p,'weaponSkin:mp5:depot'));
 const html=careerPanel(p,'mp5',true,'depot',false);
 assert.match(html,/新兵Ⅲ/);assert.doesNotMatch(html,/前往商店购买/);
 grant(p,'match:rank',{xp:520});
 assert(canEquip(p,'weaponSkin:mp5:depot'));
 assert.equal(legalGuns({},p).primary2Id,'mp5');
 assert.deepEqual(p.purchases,legacy.purchases);
});

test('军衔面板从同一解锁配置列出所有武器',()=>{
 const panel=rankPanel({level:1});
 for(const id of ids)assert(panel.includes(WEAPONS_DB[id].name));
 assert.match(panel,/下一奖励　新兵Ⅲ.*MP5/);
});
