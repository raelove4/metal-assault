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
const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' != '+b);
const floors={stand:-.5336,crouch:-.3712,prone:-.16};
for(const preset of ['field','ridge','polar','tide','dune']){
  const rig=createRig(style,{appearance:{preset},team:'blue'});
  const f={stance:'stand',aimAngle:0,vx:0,vy:0,onGround:true};
  const step=(dt=1/60)=>{
    rig.update(f,dt);
    rig.root.updateMatrixWorld(true);
    const m=rig.gun.localToWorld(new THREE.Vector3(.9135,.02125,0));
    close(m.x,rig.muzzle.x);close(m.y,rig.muzzle.y);
    for(const arm of rig.arms){
      const hand=arm.hand.getWorldPosition(new THREE.Vector3());
      const elbow=arm.lower.localToWorld(new THREE.Vector3(0,-.2,0));
      close(elbow.distanceTo(hand),0);
    }
    rig.root.traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite)));
    return rig.head.getWorldPosition(new THREE.Vector3()).y-floors[f.stance];
  };
  for(const id of ['stim','armor_plate','ammo_pack','repair','shield','adrenaline']){
    const prop=({repair:'ammo_pack',shield:'armor_plate',adrenaline:'stim'})[id]||id;
    f.gadget={id};f.gadgetCastTotal=1;f.gadgetCastTimer=.5;step();
    assert(rig.root.getObjectByName(prop).visible&&rig.gun.rotation.z<-.4);
    f.gadgetCastTimer=0;step();assert(!rig.root.getObjectByName(prop).visible);
  }
  let y=step(0);
  for(const stance of ['crouch','prone','stand','prone','crouch','stand']){
    f.stance=stance;
    for(let i=0;i<18;i++){
      const next=step();
      assert(Math.abs(next-y)<.105);
      y=next;
      for(const {boot} of rig.legs)close(boot.getWorldPosition(new THREE.Vector3()).y,floors[stance]);
    }
  }
  for(const dir of [-1,1]){
    f.vx=dir*210;
    const positions=[];
    for(let i=0;i<90;i++){
      step();positions.push(rig.legs[0].boot.position.x);
      close(Math.min(...rig.legs.map(l=>l.boot.position.y)),floors.stand);
    }
    assert(Math.min(...positions)<-.15&&Math.max(...positions)>.15);
    f.rollDir=dir;
    for(let i=15;i>=0;i--){
      f.rollTimer=i/60;f.aimAngle=dir===1?.3:2.8;step();
      assert.equal(rig.rolling,i>0);
    }
  }
  for(let i=0;i<130;i++){
    Object.assign(f,{vx:0,vy:i<40?i*25-500:0,onGround:i>=40,onLadder:i>=60&&i<90,
      recoilOffset:i===99?6:0,reloadTimer:i>=104?1:0});
    step();
  }
  assert(rig.arms.find(a=>!a.near).hand.position.x<.30);
  rig.reset();
  step(0);
  close(rig.arms.find(a=>!a.near).hand.position.x,.47);
  Object.assign(f,{isRemote:true,motionFlags:25});step();assert(rig.rolling);
  f.motionFlags=1;for(let i=0;i<18;i++)step();
  assert(!rig.rolling);
}
console.log('PASS 五套角色姿态连续性、脚底、步态、双手握点、枪口、落地、翻滚、远端动作')
