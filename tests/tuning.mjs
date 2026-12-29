import {SONAR_ENABLED} from '../js/config/perks.js';
// Node 24+，项目根目录执行 node tests/tuning.mjs。无需联网。
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { GAMEPLAY_CONFIG as cfg } from '../js/config/gameplay.js';
import { WEAPONS_DB as db, computeWeaponStats } from '../js/config/weapons.js';

registerHooks({resolve(s,c,next) {
  return s.startsWith('https:') ? {url:'data:text/javascript,export default {}',shortCircuit:true} : next(s);
}});
globalThis.location = {hostname:'game.test', search:'?gp'};
globalThis.window = {location};
globalThis.localStorage = {getItem(){return null;}, setItem(){}};
const {state} = await import('../js/state.js');
const {initMatchState,initOnlineMatchState} = await import('../js/core/world.js');
const {setVehicleOnline,setTuning:set,resetTuning:reset,tuningFields,canTune,refreshTuningScope} =
  await import('../js/core/gameplayTuning.js');
const original = structuredClone({cfg,db});
assert(!canTune());
assert(!set('fighter.gravity',1000));
location.hostname='localhost';
assert(canTune());
const all=tuningFields();
function checkCoverage(obj, prefix='') {
  for(const [k,v] of Object.entries(obj)) {
    const path=prefix ? prefix+'.'+k : k;
    if(!SONAR_ENABLED&&['gadgets.sonarRadius','gadgets.sonarDuration'].includes(path)){
      assert(!all.some(f=>f.path===path)&&!set(path,v),'停用的声呐不得开放调参');
      continue;
    }
    if (typeof v==='number') assert(all.some(f=>f.path===path),path);
    else if(v && typeof v==='object') checkCoverage(v,path);
  }
}
checkCoverage(cfg);
assert(set('grenade.vehicleDmgMult',3));
assert(set('weapons.akm.recoil',2));
setVehicleOnline(true);
assert.deepEqual({cfg,db},original);
assert(!canTune()&&!set('grenade.vehicleDmgMult',4));
setVehicleOnline(false);
assert(canTune());
assert.deepEqual(tuningFields('weapons.knife').map(f=>f.path.split('.').pop()).sort(),
  ['dmg','fireRate','knockback','meleeRange','moveMult']);
for (const f of all) {
  assert(set(f.path,f.initial));
  assert.equal(tuningFields().find(o=>o.path===f.path).value,f.initial,f.path);
}
console.log('PASS 默认值与范围、步长',all.length);
for(const invalid of ['',null,'NaN','12x',Infinity]) assert(!set('fighter.gravity',invalid));
assert(!set('weapons.knife.mag',1));
set('grenade.startCount',10);
assert.equal(cfg.grenade.startCount,3);
set('fighter.height.crouch',50);
assert.equal(cfg.fighter.height.crouch,46);
reset();
location.hostname='game.test';
Object.assign(state,{currentModeId:'practice',currentMapId:'range_practice',currentScreen:'game',isOnline:false});
initMatchState();
const [p,bot]=state.fighters;
const atts={muzzle:'suppressor',magazine:'ext_mag'};
p.perkMods.reserveMult=1.5;
p.equipSlot(0,'m4a1',atts);
p.equipSlot(1,'m4a1',{magazine:'fast_mag'});
bot.equipSlot(0,'m4a1');
p.ammo[1]=7;
p.reserveAmmo[1]=4;
p.weaponIdx=2;
p.reloadTimer=0.3;
const feet=p.y+p.h;
p.hp=65;
set('fighter.height.stand',52);
set('fighter.maxHp',200);
assert.equal(p.y+p.h,feet);
assert.equal(p.hp,130);
set('weapons.m4a1.dmg',20);
set('weapons.m4a1.mag',40.2);
set('weapons.m4a1.maxReserve',80);
assert.equal(p.weapons[0].dmg,18);
assert.equal(bot.weapons[0].dmg,20);
assert.equal(p.ammo[0],56);
assert.equal(p.weapons[1].mag,34);
assert.equal(p.ammo[1],7);
assert.equal(p.maxReserve[0],120);
assert.equal(p.reserveAmmo[1],4);
assert.equal(p.weaponIdx,2);
assert.equal(p.reloadTimer,0.3);
reset('weapons.m4a1');
assert.deepEqual(p.weapons[0],computeWeaponStats('m4a1',atts));
assert.equal(p.ammo[0],42);
assert.equal(p.maxReserve[0],90);
assert.equal(p.hp,130);
set('weapons.rpg.dmg',125);
set('fighter.gravity',1);
assert.equal(cfg.fighter.gravity,200);
state.currentScreen='lobby';
refreshTuningScope();
assert.deepEqual({cfg,db},original);
assert.equal(p.hp,65);
assert.equal(p.y+p.h,feet);
location.hostname='localhost';
set('fighter.gravity',1400);
set('weapons.m4a1.dmg',40);
state.currentScreen='wait';
refreshTuningScope();
assert(!canTune());
assert.deepEqual({cfg,db},original);
state.currentScreen='game';
set('fighter.width',45);
set('radar.nearbyEnemyDistance',500);
set('radar.firingRevealSec',3.0);
set('weapons.m4a1.mag',100);
initOnlineMatchState({sessionId:'me', state:{modeId:'tdm',mapId:'port_s',players:new Map([['me',{name:'Local',team:'blue',isBot:false,x:120,y:520,hp:100,ap:50,alive:true,kills:0,deaths:0}]])},
  onMessage(){},send(){},onStateChange(){}});
assert.equal(state.player.w,26);
assert.equal(cfg.radar.nearbyEnemyDistance,350);
assert.equal(cfg.radar.firingRevealSec,2.2);
assert(!canTune());
assert(!set('weapons.m4a1.dmg',150));
assert.deepEqual({cfg,db},original);
console.log('PASS 配件、备弹、重置、离开靶场、等待房和联机隔离');
