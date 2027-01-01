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
const {skinCatalog,skinOwned,gunSkin}=await import('../js/config/weaponLevels.js');
const {careerPanel}=await import('../js/ui/weaponCareer.js');
const {setGunSkin}=await import('../js/shared/weaponCareer.js');
const names=new Set(),meshes=new Set();
const {createHash}=await import('node:crypto');
for(const id of [...Object.keys(WEAPON_ATTACHMENTS_DB),'beam','seeker']){
 const weapon=['beam','seeker'].includes(id)?{id:'rpg',variant:id}:{id};
 const stock=shape(weapon);
 const list=skinCatalog(id);
 const premium=['m4a1','mp5','akm','vector','awp','rpg'].includes(id);
 assert.equal(Object.keys(list).length,premium?9:8);
 if(premium){
  const [vertices,colors]=shape({...weapon,gunSkin:'depot'});
  assert(vertices.length>stock[0].length&&vertices.every(Number.isFinite)&&colors.every(Number.isFinite));
 }
 const ui=careerPanel({},id,true,id+'_cyber',false);
 assert.match(ui,/传说/);assert.match(ui,/击杀 50/);
 for(const [tag,kills] of [['camo',6],['anime',8],['cyber',50]]){
  const key=id+'_'+tag;
  const v=list[key];names.add(v.name);
  assert(ui.includes(v.name));
  const p={level:25,weaponKills:{[id]:kills-1}};
  assert.throws(()=>setGunSkin(p,id,key));
  p.weaponKills[id]++;
  setGunSkin(p,id,key);
  assert.equal(gunSkin(p,id),key);
  const other=id==='m4a1'?'akm':'m4a1';
  assert(!skinOwned({level:25,rewardBook:{inventory:{weaponSkin:[other+':'+key]}}},other,key));
  assert(skinOwned({level:25,rewardBook:{inventory:{weaponSkin:[id+':'+key]}}},id,key));
  const [vertices,colors]=shape({...weapon,gunSkin:key});
  assert(vertices.every(Number.isFinite)&&colors.every(Number.isFinite));
  assert(vertices.length>stock[0].length);
  meshes.add(createHash('sha256').update(vertices).digest('hex'));
  assert.deepEqual(shape({...weapon,gunSkin:other+'_'+tag})[0],stock[0]);
 }
}
assert.equal(names.size,39);assert.equal(meshes.size,39);
console.log('PASS 39 款独立名称与网格、分枪解锁、跨枪回退、库存授权、预览与稀有度');
