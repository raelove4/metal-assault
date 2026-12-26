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
const {createRig,modelFor,syncAppearance,registerPlayerModel}=await import('../js/render/assets/fighterFactory.js');
const {options,normalizeLook,presets}=await import('../js/render/assets/wardrobe.js');
const {buildPlayer}=await import('../js/render/assets/playerModel.js');
const retired=new Set();
style.releaseTree=mesh=>{
  assert(!retired.has(mesh));
  retired.add(mesh);
  mesh.geometry.dispose();
  mesh.material.dispose();
};
for(const bad of [undefined,null,12,{}, {preset:'__proto__',hat:'unknown'}, {preset:{toString:0}}]){
  assert.deepEqual(normalizeLook(bad),{preset:'field',...presets.field});
}
const bot=createRig(style,{team:'red',isBot:true,appearance:{preset:'ridge'}});
assert.equal(bot.model,'bot');
assert.equal(bot.setAppearance,undefined);
const f={team:'blue',isRemote:true};
const player=createRig(style,f);
assert.equal(player.model,'player');
const keep=player.slots.get('boots'), hair=player.slots.get('hair');
const initial=player.look;
player.equip({hat:'beret'});
assert.equal(player.slots.get('boots'),keep);
assert(hair.meshes.every(m=>retired.has(m)&&!m.parent));
assert.equal(initial.hat,'none');
const count=retired.size;
player.equip({hat:'beret'});
assert.equal(retired.size,count);
f.appearance={preset:'ridge'};
syncAppearance(player,f);
assert.equal(player.look.hat,'beret');
assert.equal(player.look.hair,'bob');
assert.equal(player.look.eyewear,'none');
const other=createRig(style,{team:'red'});
player.equip({eyewear:'amber'});
player.update({stance:'stand',aimAngle:0},0,'#a855f7');
assert.equal(player.slots.get('eyewear').meshes[1].material.color.getHex(),0xa855f7);
assert.equal(other.slots.get('eyewear').meshes[1].material.color.getHex(),0xffaa27);
for(const [slot,[,...values]] of Object.entries(options)){
  for(const value of values){
    player.equip({[slot]:value});
    assert.equal(player.look[slot],value);
    for(const stance of ['stand','crouch','prone']){
      for(const aimAngle of [0,1.57,2.8,-2.9,-1.57]){
        player.update({stance,aimAngle,vx:180},.015);
        player.root.updateMatrixWorld(true);
        player.root.traverse(obj=>{
          assert(!retired.has(obj));
          assert(obj.matrixWorld.elements.every(Number.isFinite));
        });
        const tip=player.gun.localToWorld(new THREE.Vector3(.9135,.02125,0));
        assert(Math.hypot(tip.x-player.muzzle.x,tip.y-player.muzzle.y)<1e-6);
      }
    }
  }
}
assert.equal(other.look.preset,'field');
assert.equal(modelFor({appearance:{model:'unknown'}}),'player');
registerPlayerModel('test',buildPlayer);
assert.equal(createRig(style,{team:'blue',appearance:{model:'test'}}).model,'test');
assert.throws(()=>registerPlayerModel('test',buildPlayer));
assert.throws(()=>registerPlayerModel('bot',buildPlayer));
console.log('PASS 玩家外观、热替换、旧数据回退、整角工厂、Bot 隔离及姿态');
