import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({resolve(name, context, next) {
  if(name.startsWith('https://esm.sh/colyseus.js'))return {shortCircuit:true,url:new URL('../server/node_modules/colyseus.js/build/esm/index.mjs',import.meta.url).href};
  if(name==='three') return {
    shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href
  };
  return next(name,context);
}});
const THREE=await import('three');
globalThis.localStorage={getItem:()=>null,setItem(){}};
globalThis.window={location:{hostname:'localhost',protocol:'http:',search:''}};
const {buildWeapon}=await import('../js/render/assets/weaponModels.js');
const {DEFAULT_PRESETS,WEAPON_ATTACHMENTS_DB}=await import('../js/config/weapons.js');
const {PERKS_DB}=await import('../js/config/perks.js');
const {getProfile,sanitizePreset}=await import('../js/core/progression.js');
const {Fighter}=await import('../js/core/fighter.js');
const {evaluateKit,compareKits,weaponFor}=await import('../js/core/armoryStats.js');
const gun=buildWeapon({createMesh:g=>new THREE.Mesh(g,null),releaseTree:m=>m.geometry.dispose()});
function shape(weapon){
  gun.equip({weapon});
  const a=gun.children[0].geometry.attributes;
  return [a.position.array,a.color.array];
}
const preset={...DEFAULT_PRESETS[0],attachments:{},perks:{},sideAttachments:{}};
const player=Object.create(Fighter.prototype);
const legacy=sanitizePreset({...preset,perks:{slot1:'dead_silence'},sideAttachments:{muzzle:'comp'}});
assert.equal(legacy.perks.slot1,'ghost');
assert.equal(legacy.sideAttachments.muzzle,'none');
const profile=getProfile();
profile.unlockedWeapons=Object.keys(WEAPON_ATTACHMENTS_DB);
let count=0;
for(const [id,pool] of Object.entries(WEAPON_ATTACHMENTS_DB)){
  profile.weaponStats[id]={kills:120,wins:40,headshots:30};
  const side=['deagle','g18'].includes(id);
  const slot=side?2:0;
  const base={...preset,[side?'secondaryId':'primaryId']:id};
  const original=shape(weaponFor(base,slot));
  for(const [socket,list] of Object.entries(pool))for(const part of list){
    if(part.id==='none')continue;
    const draft={...base,[side?'sideAttachments':'attachments']:{[socket]:part.id}};
    const rows=compareKits(base,draft,slot);
    const tag=id+'/'+part.id;
    assert(rows.every(r=>Number.isFinite(r.delta)),tag);
    assert(rows.some(r=>r.delta),tag);
    player.applyLoadout(draft);
    assert.deepEqual(player.weapons[slot],weaponFor(draft,slot),tag);
    assert.notDeepEqual(shape(player.weapons[slot]),original,tag);
    assert.equal(evaluateKit(draft,slot).mag,player.ammo[slot]);
    count++;
  }
}
for(const [group,list] of Object.entries(PERKS_DB))for(const perk of list){
  const draft={...preset,perks:{[group]:perk.id}};
  assert(compareKits(preset,draft,0).some(r=>r.delta),perk.id);
  player.applyLoadout(draft);
  const q=evaluateKit(draft,0);
  if(perk.id==='ghost')assert(Math.abs(q.radar-.77)<1e-8);
  assert.equal(q.ap,player.ap);
  assert.equal(q.grenades,player.grenades);
  assert.equal(q.reload,player.weapon.reload*player.perkMods.reloadMult);
}
console.log('PASS',count,'配件的模型、实战装备与指标，以及分组天赋和旧存档');

const {staminaRate}=await import('../js/config/perks.js');
const {Battle}=await import('../js/vehicles/simulation.js');
const {reload,tickSoldier}=await import('../js/vehicles/soldier.js');
const {checkedKit}=await import('../server/services/vehicleRules.js');
const kit={...preset,primaryId:'m4a1',attachments:{ammo:'breaker'},perks:{slot1:'second_wind',slot2:'last_round',slot3:'quartermaster'}};
const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
player.applyLoadout(kit);player.alive=true;player.isBot=true;
const mods=player.perkMods;
close(staminaRate(mods,40),1.8);close(staminaRate(mods,41),1);
assert.equal(player.gadgetCharges,3);
for(const remaining of [0,1]){
 player.ammo[0]=remaining;player.reloadTimer=0;player.startReload();
 close(player.reloadTotal,player.weapon.reload*(remaining?1:.65));
}
for(const kills of [7,8]){
 const checked=checkedKit(kit,{profile:{weaponKills:{m4a1:kills}},account:{}});
 assert.equal(checked.kit.attachments.ammo,kills===8?'breaker':undefined);
}
function hitTank(attachments){
 const s=new Battle('runway'),p=s.add('me','A','blue',{...kit,attachments});
 const v=s.cars.find(v=>v.team==='red'&&v.type==='tank'),hp=v.hp;
 const shot=s.launch(p,'rifle',v.x-80,v.y,0);
 s.impact(shot,v);
 return hp-v.hp;
}
close(hitTank(kit.attachments)/hitTank({}),.92*1.8);
const battle=new Battle('runway'),q=battle.add('b','B','blue',{...kit,primaryId:'m870',attachments:{ammo:'match_grade'}});
q.mag=0;reload(q,{});close(q.loading,q.w.shellReload*.65);
q.loading=.001;reload(q,{});close(q.loading,q.w.shellReload);
q.hp=40;q.stamina=0;tickSoldier(q,{});const boosted=q.stamina;
q.hp=41;q.stamina=0;tickSoldier(q,{});close(boosted,q.stamina*1.8);
assert.equal(q.charges,3);close(q.mods.gadgetCdMult,1.15);
assert.equal(evaluateKit({...kit,primaryId:'rpg'},0).emptyReload,evaluateKit({...kit,primaryId:'rpg'},0).reload);
console.log('PASS P03-03 低血阈值、空仓与逐发装填、道具储备、配件权限及对车倍率');

player.applyLoadout({...preset,gadgetId:'adrenaline',throwableId:'smoke'});
assert.equal(player.throwableId,'smoke');
player.stamina=1;player.finishGadgetCast();
assert.equal(player.stamina,100);assert.equal(player.boost,6);
player.applyLoadout({...preset,throwableId:'invalid'});
assert.equal(player.throwableId,'frag');assert.equal(player.boost,0);

assert.equal(sanitizePreset({...preset,gadgetId:'sonar_pulse'}).gadgetId,'stim');
const {traceShot}=await import('../js/shared/hitbox.js');
const shield={kind:'shield',hp:10,x:48,y:0,w:14,h:56};
assert.equal(traceShot(12,30,120,0,player,[],[shield])[0].shield,shield);
shield.hp=0;assert.equal(traceShot(12,30,120,0,player,[],[shield]).length,0);

const {applyPracticeSelection}=await import('../js/ui/practicePanel.js');
const oldIds=player.weapons.map(w=>w?.id);
player.weaponIdx=2;
for(const [group,id] of [['gadgetId','shield'],['throwableId','trap'],['slot1','marathon']])applyPracticeSelection(player,{group,id});
assert.equal(player.gadget.id,'shield');assert.equal(player.throwableId,'trap');
assert(player.perkMods.moveMult>1);assert.equal(player.weaponIdx,2);assert.deepEqual(player.weapons.map(w=>w?.id),oldIds);

for(const id of [...Object.keys(WEAPON_ATTACHMENTS_DB),'beam','seeker']){
 const w=['beam','seeker'].includes(id)?{id:'rpg',variant:id}:{id};
 const stock=shape(w);
 for(const gunSkin of ['tide','frost','ember','crown']){
  const painted=shape({...w,gunSkin});
  assert.deepEqual(painted[0],stock[0],id);
  assert.notDeepEqual(painted[1],stock[1],id+gunSkin);
 }
}
console.log('PASS 13 把枪及发射器的四套皮肤只改变颜色，模型几何一致');
