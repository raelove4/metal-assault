import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(name,ctx,next){
 if(name==='three')return {shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href};
 return next(name,ctx);
}});
const T=await import('three');
const {createArmor,fleetLayer}=await import('../js/vehicles/armorRig.js');
const {vehicles}=await import('../js/config/vehicles.js');
const {chassis}=await import('../js/vehicles/armorParts.js');
const {armored}=await import('../js/vehicles/armor.js');
const style={
 createMesh(g,name,tint,opts){
  assert.equal(opts.texType,'operator');
  assert.equal(g.attributes.color.count,g.attributes.position.count);
  assert(g.attributes.position.array.every(Number.isFinite));
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true}));
 },
 releaseTree(root){for(const m of root.children){m.geometry.dispose();m.material.dispose()}}
};
for(const type of ['tank','apc','jeep'])for(const team of ['blue','red']){
 const r=createArmor(style,type,team),v={type,team,x:233,y:450,aim:0,tilt:-.3,hp:10};
 r.update(v);
 const get=n=>r.root.getObjectByName(n);
 const hull=get('hull'),wheel=get('wheel'),roll=wheel.rotation.z;
 assert.equal(r.root.children.filter(o=>o.name==='wheel').length,chassis[type].wheels.length);
 assert.equal(!!get('tread'),type==='tank');
 assert.equal(get('mark').scale.x,1);
 const facing=hull.scale.x;
 v.x+=5;
 for(const a of [0,-1.44,Math.PI,3.5])for(const recoil of [0,.8]){
  v.aim=a;v.recoil=recoil;r.update(v);r.root.updateMatrixWorld(true);
  assert.equal(hull.scale.x,facing);assert.equal(get('hull'),hull);
  assert.notEqual(roll,wheel.rotation.z);
  const barrel=get('tube'),spec=chassis[type];
  barrel.geometry.computeBoundingBox();
  const end=barrel.localToWorld(new T.Vector3(barrel.geometry.boundingBox.max.x,0,0));
  const len=spec.gun-recoil*spec.travel;
  assert(Math.abs(end.x/.02-v.x-len*Math.cos(a))<.001);
  assert(Math.abs(end.y/.02+v.y-vehicles[type].h*.34+len*Math.sin(a))<.001);
 }
 style.releaseTree(r.root);
}
const world=new T.Scene(),fleet=fleetLayer(style,world);
const car={type:'tank',team:'red',id:0,hp:10,x:300,y:685,aim:0,tilt:0};
fleet.update([car],0);assert.equal(world.children.length,1);
fleet.update([car],2000);assert(!world.children[0].visible);
fleet.update([{...car,type:'jeep'}],0);assert.equal(world.children[0].name,'jeep');
fleet.update([],0);assert.equal(world.children.length,0);
fleet.dispose();assert(!armored('hawk')&&!armored('medic'));
console.log('PASS 三款装甲、双阵营、轮组、反向瞄准、后坐与资源释放');
