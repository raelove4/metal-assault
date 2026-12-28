import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {Battle,clean,pitch} from '../js/vehicles/simulation.js';
import {vehicles,gunSocket} from '../js/config/vehicles.js';
import {vehicleSkins,skinId,skinLoadout,displayId} from '../js/config/vehicleSkins.js';
import {blueprint} from '../js/vehicles/armor.js';
registerHooks({resolve(name,ctx,next){
 if(name==='three')return {shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href};
 return next(name,ctx);
}});
const T=await import('three');
const {createArmor,fleetLayer}=await import('../js/vehicles/armorRig.js');
const style={
 createMesh(g){assert(g.attributes.position.array.every(Number.isFinite));return new T.Mesh(g,new T.MeshBasicMaterial())},
 releaseTree(root){for(const m of root.children){m.geometry.dispose();m.material.dispose()}}
};
for(const type of Object.keys(vehicles)){
 assert.equal(skinId(type,'__proto__'),'stock');
 assert.equal(skinId(type,{paint:'red'}),'stock');
 assert.equal(skinLoadout({[type]:'midnight'})[type],'midnight');
}
vehicleSkins.test={types:['hawk'],free:false};
assert.equal(skinId('hawk','test'),'stock');
assert.equal(skinId('hawk','test',['test']),'test');
assert.equal(skinId('tank','test',['test']),'stock');
assert.equal(displayId('hawk','test'),'test');
delete vehicleSkins.test;
for(const type of ['apache','hawk'])for(const team of ['blue','red']){
 const v={type,team,x:270,y:440,id:0,tilt:.16,aim:0,hp:80,crew:['a','b','','c','']};
 const rig=createArmor(style,type,team,'tundra');
 rig.update(v,.07);const blade=rig.root.getObjectByName('blade'),rot=blade.rotation.z;
 assert.notDeepEqual(blueprint(type,team,'stock'),blueprint(type,team,'tundra'));
 if(type==='hawk')assert.equal(rig.root.children.filter(m=>m.name==='passenger'&&m.visible).length,2);
 for(const x of [110,560]){
  v.aim=pitch(v,x,100);rig.update(v,.17);rig.root.updateMatrixWorld(true);
  const g=gunSocket(v),origin=rig.root.getObjectByName('chin').getWorldPosition(new T.Vector3());
  assert(Math.abs(origin.x/.02-v.x-g.x)<.001&&Math.abs(origin.y/.02+v.y+g.y)<.001);
  assert.notEqual(rot,blade.rotation.z);
  assert.equal(rig.root.getObjectByName('fuselage').scale.x,team==='blue'?1:-1);
 }
 style.releaseTree(rig.root);
}
const s=new Battle('runway'),pilot=s.add('pilot','甲','blue'),gunner=s.add('gunner','乙','blue');
const hawk=s.cars.find(v=>v.type==='hawk');
s.setSkins(pilot,{hawk:'tundra'});s.setSkins(gunner,{hawk:'midnight'});
s.board(pilot,hawk);s.board(gunner,hawk);assert.equal(hawk.skin,'tundra');
const world=new T.Scene(),fleet=fleetLayer(style,world);
fleet.update(s.cars,0);const prev=world.getObjectByName('hawk');
s.leave(pilot);assert.equal(hawk.skin,'stock');
for(let i=0;i<4;i++)s.input(gunner,clean({seat:true}));
assert.equal(hawk.skin,'midnight');
fleet.update(s.cars,0);assert.notEqual(world.getObjectByName('hawk'),prev);
s.remove(gunner.id);assert.equal(hawk.skin,'stock');
fleet.dispose();assert.equal(world.children.length,0);
console.log('PASS 机体、旋翼和炮座、涂装校验、换座、断线与模型回收');
for(const type of Object.keys(vehicles)){
 const rig=createArmor(style,type,'red','stock','11111');
 rig.update({type,team:'red',x:100,y:300,tilt:0,aim:0,crew:[],vx:0,vy:0});
 style.releaseTree(rig.root);
}
