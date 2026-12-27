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
