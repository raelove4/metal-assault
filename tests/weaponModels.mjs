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
const {profiles}=await import('../js/render/assets/weaponModels.js');
const {WEAPONS_DB,computeWeaponStats}=await import('../js/config/weapons.js');
assert.deepEqual(Object.keys(profiles).sort(),Object.keys(WEAPONS_DB).sort());
const removed=new Set();
style.releaseTree=mesh=>{
  assert(!removed.has(mesh));
  removed.add(mesh);
  mesh.geometry.dispose();mesh.material.dispose();
};
for(const isBot of [true,false]){
  const f={team:'red',stance:'stand',isBot,aimAngle:0,onGround:true};
  const rig=createRig(style,f);
  const body=rig.head;
  for(const id of Object.keys(profiles)){
    f.weapon=computeWeaponStats(id);
    rig.update(f,0);
    const m=rig.weapon.children[0];
    assert.equal(m.name,id);
    assert(!removed.has(m));
    const geo=m.geometry;
    geo.computeBoundingBox();
    close(geo.boundingBox.max.x,rig.weapon.userData.profile.tip);
    for(const stance of ['prone','stand','crouch'])for(const a of [0,-1.45,1.9,Math.PI]){
      f.stance=stance;f.aimAngle=a;
      rig.update(f,.016);
      rig.root.updateMatrixWorld(true);
      assert.equal(rig.head,body);
      assert.equal(rig.weapon.children.length,1);
      assert.equal(rig.weapon.children[0],m);
      const tip=rig.gun.localToWorld(new THREE.Vector3(rig.weapon.userData.profile.tip,.02125,0));
      close(tip.x,rig.muzzle.x);close(tip.y,rig.muzzle.y);
      for(const {hand,lower} of rig.arms){
        const end=lower.localToWorld(new THREE.Vector3(0,-.2,0));
        const grip=hand.getWorldPosition(new THREE.Vector3());
        close(end.x,grip.x);close(end.y,grip.y);
      }
    }
  }
  f.weapon=computeWeaponStats('mp5',{muzzle:'suppressor',underbarrel:'laser'});
  rig.update(f,0);
  const p=rig.weapon.userData.profile;
  assert(p.laser&&p.suppressed);
  close(p.tip,.853);
  f.isRemote=true;f.motionFlags=65;f.hasLaser=true;f.weapon=computeWeaponStats('mp5');
  rig.update(f,.016);assert.deepEqual(rig.weapon.userData.profile,p);
  f.weapon={id:'unknown'};f.motionFlags=0;f.hasLaser=false;
  rig.update(f,0);
  assert.equal(rig.weapon.children[0].name,'m4a1');
}
assert(removed.size>=18);
console.log('PASS 全部武器、三姿态、玩家与 Bot、握点、枪口、配件、远端显示、换枪释放')
