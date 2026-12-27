import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {visualOrigin,roundedShift,WORLD_VIEW} from '../js/render/viewGeometry.js';
import {VIEW_CONFIG} from '../js/config/visualConfig.js';
import {surfaceRandom} from '../js/render/assets/surfaceWear.js';
registerHooks({resolve(id,c,next){
  if(id==='three')return {url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,c);
}});
const THREE=await import('three');
const {LightingRig}=await import('../js/render/lightingRig.js');
const {buildSceneModule}=await import('../js/render/assets/sceneModules.js');
const rig=new LightingRig(new THREE.Scene());
const camera={x:130.23,y:186.15};
const close=(a,b)=>assert(Math.abs(a-b)<1e-8);
const rng=surfaceRandom(71);
for(const dpr of [1,1.25,1.5,2]){
  const pixels=Math.floor(VIEW_CONFIG.width*dpr);
  for(let i=0;i<40;i++){
    const x=visualOrigin(camera,12,rng).x-Math.round(camera.x);
    const projected=roundedShift(x,pixels,WORLD_VIEW.width)*pixels/WORLD_VIEW.width;
    close(projected,Math.round(projected));
    assert(Math.abs(x*pixels/WORLD_VIEW.width-projected)<=.50001);
  }
}
const {keyLight,keyTarget,sunOffset,shadowRight,shadowUp}=rig;
const step=(keyLight.shadow.camera.right-keyLight.shadow.camera.left)/keyLight.shadow.mapSize.x;
for(let i=0;i<100;i++){
  const x=rng()*46,y=-rng()*12;
  rig.updateCameraFollow(x,y);
  for(const axis of [shadowRight,shadowUp]){
    const pos=keyTarget.position.dot(axis)/step;
    close(pos,Math.round(pos));
  }
  close(keyLight.position.clone().sub(keyTarget.position).distanceTo(sunOffset),0);
  assert(keyTarget.position.distanceTo(new THREE.Vector3(x,y,0))<step);
}
const style={createMesh:g=>new THREE.Mesh(g)};
for(const type of ['solid','oneWay']){
  const g=buildSceneModule(style,type).geometry;
  const {position,normal}=g.attributes;
  let top=0;
  for(let i=0;i<position.count;i++)if(normal.getY(i)===1 && position.getY(i)===g.boundingBox.max.y)top++;
  assert.equal(top,4,'平台顶面只能有一层');
}
const truck=id=>buildSceneModule(style,'prop_mil_truck',{mapId:id}).geometry;
const a=truck('maginot_s'),b=truck('maginot_m');
assert(b.attributes.position.count>a.attributes.position.count);
assert.deepEqual(a.attributes.color.array,truck('maginot_s').attributes.color.array);
assert.deepEqual(Array.from({length:20},surfaceRandom(7)),Array.from({length:20},surfaceRandom(7)));
console.log('PASS 阴影纹素、震屏像素对齐、单层平台顶面、雪地运输车与固定纹理序列');
