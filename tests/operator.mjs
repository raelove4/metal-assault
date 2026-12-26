import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { GAMEPLAY_CONFIG } from '../js/config/gameplay.js';
import { VISUAL_CONFIG } from '../js/config/visualConfig.js';
import { getHeadBox } from '../js/shared/hitbox.js';

// 和网页 importmap 使用同一版 Three.js，Node 下只测试几何变换。
registerHooks({resolve(name, context, next) {
  if(name==='three') return {
    shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href
  };
  return next(name,context);
}});
const THREE=await import('three');
const {createTacticalFighter}=await import('../js/render/assets/primitiveFactory.js');
const style={createMesh(geo,name,color,options){
  if(options.texType==='operator') {
    assert.equal(geo.attributes.color.count,geo.attributes.position.count);
  }
  return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color}));
}};
const blue=createTacticalFighter(style,'blue'),red=createTacticalFighter(style,'red');
const visor=rig=>rig.head.getObjectByName('visor').material.color.getHex();
const close=(a,b)=>assert(Math.abs(a-b)<1e-6,[a,b].join(' / '));
const scale=VISUAL_CONFIG.renderer.worldScale;
const {height,width}=GAMEPLAY_CONFIG.fighter;
const initial=blue.head.geometry;
for(const stance of ['stand','crouch','prone']){
  const h=height[stance],cy=stance==='prone'?10:h*.42;
  for(let i=-180;i<=180;i+=5){
    const aimAngle=i*Math.PI/180;
    const f={x:-width/2,y:-cy,w:width,h,stance,aimAngle,vx:0};
    blue.update(f,1/60,'#a855f7');
    blue.root.updateMatrixWorld(true);
    const head=getHeadBox(f),center=blue.head.getWorldPosition(new THREE.Vector3());
    assert(center.x>=scale*head.x && center.x<=scale*(head.x+head.w));
    assert(-center.y>=scale*head.y && -center.y<=scale*(head.y+head.h));
    for(const {boot} of blue.legs) close(new THREE.Box3().setFromObject(boot).min.y,(cy-h)*scale);
    const tip=blue.gun.localToWorld(new THREE.Vector3(.9135,.02125,0));
    close(tip.x,blue.muzzle.x);close(tip.y,blue.muzzle.y);
    const axis=new THREE.Vector3(1,0,0).transformDirection(blue.gun.matrixWorld);
    close(axis.x,Math.cos(aimAngle));close(axis.y,-Math.sin(aimAngle));
    for(const {lower,hand} of blue.arms){
      const end=lower.localToWorld(new THREE.Vector3(0,-.2,0));
      const grip=hand.getWorldPosition(new THREE.Vector3());
      close(end.x,grip.x);close(end.y,grip.y);
    }
    blue.update({...f,vx:210},1/60,'#a855f7');
    blue.root.updateMatrixWorld(true);
    blue.root.traverse(obj=>assert(obj.matrixWorld.elements.every(Number.isFinite)));
  }
}
assert.equal(blue.head.geometry,initial);
assert.equal(visor(blue),0xa855f7);
assert.equal(visor(red),0xffbf47);
blue.update({stance:'stand',aimAngle:0});
assert.equal(visor(blue),0x42f1ff);
assert.notEqual(blue.legs[0].boot.position.x,blue.legs[1].boot.position.x);
