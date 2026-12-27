import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({resolve(name, context, next) {
  if(name==='three') return {
    shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href
  };
  return next(name,context);
}});
const THREE=await import('three');
const style={createMesh(geo,name,color,options){
  if(options.texType==='operator') {
    assert.equal(geo.attributes.color.count,geo.attributes.position.count);
  }
  return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color}));
}};
const {createRig}=await import('../js/render/assets/fighterFactory.js');
import {newHighlights,creditKill,tickHighlights} from '../js/core/highlights.js';
import {slashPose,SLASH_SECONDS} from '../js/shared/meleePose.js';
import {drawWorldFx,drawKill} from '../js/render/combatFx.js';
import {disposeVisualTree} from '../js/render/disposeVisuals.js';
const {computeWeaponStats}=await import('../js/config/weapons.js');
const {buildFrag}=await import('../js/render/assets/fragGrenade.js');
const {killSource}=await import('../js/shared/killSource.js');
const h=newHighlights(),actor={streak:0,multiKill:0};
const victim={cx:21,cy:6};
for(const id of ['knife','grenade','m4a1','m4a1']){
  actor.streak++;actor.multiKill++;
  creditKill(h,actor,'测试',id==='knife',{source:killSource(id,id==='grenade'),headshot:id==='m4a1',victim});
}
assert.deepEqual([h.heads,h.knives,h.blasts,h.revenge,h.multi,h.streak],[2,1,1,1,4,4]);
assert.equal(h.leader.count,2);
assert.equal(h.ribbon.kind,'爆头');
assert.match(h.ribbon.detail,/4 连杀/);
assert.equal(h.flashes.length,4);
assert.equal(newHighlights().weapons.size,0);
let strokes=0;
const ctx=new Proxy({globalAlpha:1,stroke(){strokes++},createLinearGradient(){return {addColorStop(){}}}},
  {get(obj,k){return obj[k]??((...args)=>{for(const n of args)if(typeof n==='number')assert(Number.isFinite(n))})}});
drawKill(ctx,h,590,112);
tickHighlights(h,.4,false);
assert.equal(h.flashes.length,0);
tickHighlights(h,1.3,true);
assert.equal(h.ribbon,null);
assert.equal(h.endAge,1);
assert.equal(h.multi,4);
const weapon=computeWeaponStats('knife');
assert.equal(weapon.fireRate,.42);
assert.equal(weapon.meleeRange,54);
assert.equal(weapon.dmg,45);
assert(SLASH_SECONDS<weapon.fireRate);
assert.deepEqual(slashPose(0),slashPose(SLASH_SECONDS));
for(const isBot of [true,false]){
  const f={weapon,isBot,stance:'stand',alive:true,team:'blue',aimAngle:0,onGround:true,cx:100,cy:50};
  const rig=createRig(style,f);
  for(const a of [0,Math.PI]){
    f.aimAngle=a;
    function pose(t){
      f.meleeSlashTimer=(1-t)*SLASH_SECONDS;
      rig.update(f,0);
      return rig.gun.rotation.z;
    }
    const high=pose(.19);
    pose(.405);
    assert(rig.muzzle.x*Math.cos(a)>.8);
    strokes=0;
    drawWorldFx(ctx,{fighters:[f],grenades:[]},true);
    assert(strokes>=18);
    assert(high-pose(.62)>2);
    assert(Math.abs(pose(1))<1e-6);
  }
}
const frag=buildFrag(.02);
assert(frag.isGroup&&frag.children.some(part=>part.geometry.type==='TorusGeometry'));
const disposed=new Set();
for(const part of frag.children)part.geometry.addEventListener('dispose',()=>disposed.add(part));
disposeVisualTree(frag);
assert.equal(disposed.size,frag.children.length);
console.log('PASS 个人击杀分类与计时、双向挥刀及收刀、玩家与 Bot、手雷模型资源回收');
