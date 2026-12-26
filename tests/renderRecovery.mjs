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
const {World3D}=await import('../js/render/world3d.js');
const {renderIssues}=await import('../js/render/renderIssues.js');
const {disposeVisualTree}=await import('../js/render/disposeVisuals.js');
const errors=[];
renderIssues.addEventListener('issue',e=>errors.push(e.detail));
const world=Object.assign(Object.create(World3D.prototype),{
  scene:new THREE.Scene(),fighterGroup:new THREE.Group(),style,
  fighterMeshes:new Map(),laserMeshes:new Map()
});
style.releaseTree=disposeVisualTree;
const f={id:'local',team:'blue',alive:true,cx:50,cy:100,aimAngle:0,weapon:{hasLaser:true}};
const remote={...f,id:'remote',team:'red',isRemote:true,hasLaser:true};
const frame=()=>world._syncFighters([f,remote],f,1/60);
const rig=()=>world.fighterMeshes.get(f.id);
const warn=console.warn;
try {
  console.warn=()=>{};
  frame();
  const other=world.fighterMeshes.get(remote.id);
  const laser=world.laserMeshes.get(f.id);
  assert(laser.visible);
  const tip=rig().muzzle;
  delete rig().muzzle;
  frame();frame();
  assert(!laser.visible);
  assert.equal(errors.length,1);
  assert.match(errors[0],/muzzle/);
  rig().muzzle=tip;
  frame();
  assert(laser.visible);
  const player=rig();
  player.update=()=>{throw new Error('broken-pose');};
  frame();
  assert.match(errors[1],/broken-pose/);
  assert.equal(player.root.parent,null);
  const fallback=rig();
  assert(fallback.degraded);
  frame();
  assert.equal(rig(),fallback);
  assert.equal(world.fighterMeshes.get(remote.id),other);
  assert.equal(world.fighterGroup.children.length,2);
  f.appearance={preset:'ridge'};
  frame();
  assert.equal(rig().look.preset,'ridge');
  assert(!rig().degraded);
  world._syncFighters([],null,0);
  assert.equal(world.fighterGroup.children.length,0);
  assert.equal(world.laserMeshes.size,0);
} finally {console.warn=warn;}
