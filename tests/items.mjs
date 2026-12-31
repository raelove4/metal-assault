import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {catalog,item,itemId,unlockSources,owns,canEquip} from '../js/shared/items.js';
import {grant,grantItems} from '../js/shared/rewards.js';
import {ownedSkins,skinLoadout} from '../js/config/vehicleSkins.js';
import {skinOwned,equippedPaints} from '../js/config/weaponLevels.js';
import {checkedKit} from '../server/services/vehicleRules.js';
import {PROTOCOL} from '../js/shared/version.js';
import {options,presets} from '../js/render/assets/wardrobe.js';
import {achievementBook} from '../js/shared/achievements.js';
import {DEFAULT_PRESETS} from '../js/config/weapons.js';

const legacy=JSON.parse(await readFile(new URL('./fixtures/task10-profile.json',import.meta.url)));
const before=structuredClone(legacy);
for(const row of Object.values(catalog)){
 assert.equal(item(row.id),row);
 assert.equal(owns({},row.id),row.source==='free'||row.type==='weapon'&&row.level===1,row.id);
 assert.equal(owns(legacy,row.id)&&(row.type!=='weaponSkin'||owns(legacy,'weapon:'+row.weapon)),canEquip(legacy,row.id));
}
assert.deepEqual(before,legacy);
assert(!owns(legacy,'weapon:mp5')&&owns(legacy,'tracers:cyber'));
assert(owns(legacy,'weaponSkin:mp5:tide'));
assert(!owns(legacy,'weapon:awp'));
for(const id of Object.keys(presets))assert.equal(canEquip({},itemId('outfit',id)),['field','ridge','dune','polar','tide'].includes(id));
for(const [slot,[,...ids]] of Object.entries(options))for(const id of ids){
 assert.equal(canEquip({},itemId('part',slot,id),{slot}),item(itemId('part',slot,id)).source==='free');
 assert(!canEquip({},itemId('part',slot,id),{slot:'other'}));
}
for(const bad of [null,0,{},[],['weapon:mp5'],'','constructor','__proto__','weapon:bogus','weaponSkin:akm:m4a1_camo']){
 assert(!canEquip(legacy,bad,{practice:true}));
 assert.throws(()=>grantItems(legacy,'case:bad',['weapon:awp',bad]),{status:400});
}
assert.deepEqual(legacy,before);
assert(!skinOwned({},'bogus','stock'));
assert(canEquip({},'weapon:awp',{practice:true})&&!owns({},'weapon:awp'));
assert(!canEquip(legacy,'weapon:mp5',{slot:'secondary'}));
assert(!canEquip(legacy,'weaponSkin:mp5:tide',{weapon:'akm'}));
assert.deepEqual(unlockSources({level:5},'vehicleSkin:dune'),['rank']);
const records=[true,true,true,true,true];
assert.deepEqual(unlockSources({},'vehicleSkin:laureate',{records}),['training']);
assert(!canEquip({},'vehicleSkin:laureate',{records,vehicle:'missing'}));
assert(!owns({},'vehicleSkin:laureate',{records:records.slice(1)}));
assert(owns({weaponKills:{mp5:50}},'weaponSkin:mp5:mp5_cyber'));
achievementBook(legacy);
assert(owns(legacy,'title:deploy'));
assert.throws(()=>grantItems(legacy,'case:title',['title:deploy']));
const p={level:1,credits:700,rewardBook:{inventory:{badge:['old']}}};
assert.throws(()=>grantItems(p,'case:gun',['weapon:awp']));
const ids=['weaponSkin:awp:crown','vehicleSkin:reef','avatar:bolt','visors:gold'];
const receipt=grantItems(p,'event:one',ids);
assert(!owns(p,'weapon:awp'));
assert.equal(grantItems(p,'event:one',ids),null);
assert.deepEqual(grantItems(p,'event:two',ids).unlocked,{});
assert.deepEqual(p.rewardBook.inventory.badge,['old']);
for(const id of ids)assert.deepEqual(unlockSources(p,id),['reward']);
assert.equal(p.credits,700);
assert.throws(()=>grant(p,'event:bad',{vehicleSkin:['fake'],credits:1}));
assert.equal(p.credits,700);
assert.equal(checkedKit({primaryId:'awp'},{profile:{...p,level:25}}).kit.primaryId,'awp');
assert.equal(checkedKit({primaryId:'awp'},null).kit.primaryId,'m4a1');
assert.equal(skinLoadout({tank:'reef'},ownedSkins({},1,p.rewardBook)).tank,'reef');
assert.deepEqual(equippedPaints({...p,level:25,gunSkins:{awp:'crown',mp5:'crown',unknown:'tide'}}),{awp:'crown'});
console.log('PASS 目录、旧档只读、免费内容、来源、装备约束、异常编号及重复发放');

process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
const {registerAccount,loginAccount,purchaseForAccount,syncAccountProfile:sync}=await import('../server/services/auth.js');
const {saveProfile,loadProfile}=await import('../server/services/db.js');
const credentials={username:'sku_account',password:'test-local'};
const {account:{uid},profile}=await registerAccount(credentials);
const old={...profile,...before,credits:1000,unlockedVisors:['default','cyan'],equippedVisor:'cyan',
 presets:structuredClone(DEFAULT_PRESETS),gunSkins:{mp5:'tide'},rewardBook:p.rewardBook};
old.presets[0].primaryId='mp5';
await saveProfile(uid,old,0);
const rev=(await loginAccount(credentials)).profile.revision;
for(const change of [{unlockedWeapons:['akm']},{unlockedWeapons:['bad']},{credits:650,unlockedWeapons:['akm','rpg']},
 {equipGunSkin:{id:'akm',key:'crown'}},{unlockedVisors:['violet']}]){
 await assert.rejects(sync(uid,{revision:rev,...change}),{status:400});
}
assert.equal((await loadProfile(uid)).credits,1000);
const kits=structuredClone(old.presets);
kits[1].primaryId='rpg';
await assert.rejects(sync(uid,{revision:rev,credits:650,unlockedWeapons:['akm']}),{status:400});
const bought=await purchaseForAccount(uid,{sku:'visors:violet',expectedPrice:250,revision:rev,requestId:'buy_akm_1'});
const req={revision:bought.profile.revision,requestId:'sync_after_buy',credits:750,unlockedVisors:[],
 rewardBook:{inventory:{weapon:['rpg']}},presets:kits};
const saved=await sync(uid,req);
assert.equal((await sync(uid,req)).revision,saved.revision);
const {profile:again,token}=await loginAccount(credentials);
assert.equal(again.credits,750);
assert.deepEqual(again.unlockedWeapons,old.unlockedWeapons);
assert.equal(again.equippedTracer,'cyber');
assert.equal(again.equippedVisor,'cyan');
assert(owns(again,'visors:cyan')&&!owns(again,'weapon:rpg'));
assert.equal(again.presets[0].primaryId,'m4a1');
assert.equal(again.presets[1].primaryId,'m4a1');
assert(again.presets.every(k=>k.primaryId==='m4a1'&&k.primary2Id===null));
assert.deepEqual(equippedPaints(again),{});
assert(await saveProfile(uid,{...again,level:25,gunSkins:{awp:'crown'}},again.revision));
const {MatchRoom}=await import('../server/rooms/MatchRoom.js');
const room=Object.create(MatchRoom.prototype);
const handlers={},shots=[];
const timer=()=>({clear(){}});
Object.assign(room,{clients:[],clock:{setInterval:timer,setTimeout:timer},setState(s){this.state=s},
 setPatchRate(){},setSimulationInterval(){},broadcast(name,data){if(name==='shoot')shots.push(data.weaponId)},
 onMessage(k,h){handlers[k]=h}});
room.onCreate({modeId:'tdm'});
const client={sessionId:'one'},opts={uid,accountToken:token,protocol:PROTOCOL};
assert.equal(await room.onAuth(client,{...opts,uid:'other'}),false);
room.onJoin(client,opts,await room.onAuth(client,opts));
const player=room.state.players.get('one');
player.alive=true;room.state.matchState='playing';
handlers.set_loadout(client,{primaryId:'awp',primary2Id:'rpg'});
for(const id of ['awp','rpg','unknown']){
 handlers.sync(client,{activeWeaponId:id,primaryId:id});
 handlers.shoot(client,{weaponId:id,launchId:1,x:20,y:20,angle:0});
}
assert.deepEqual(shots,['awp']);
assert.equal(player.activeWeaponId,'awp');
assert.equal(player.gunSkin,'crown');
console.log('PASS 内存库、拒绝旧差额消费、伪造授权拒绝、重试重登、步战房间同步和开火校验');
