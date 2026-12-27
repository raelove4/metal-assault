import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {MAPS_DB} from '../js/config/maps.js';
import {VISUAL_CONFIG} from '../js/config/visualConfig.js';
registerHooks({resolve(id,c,next){
  if(id==='three')return {url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(id,c);
}});
const THREE=await import('three');
const {sceneCatalog,sceneProps,buildSceneModule}=await import('../js/render/assets/sceneModules.js');
const {StylePipeline}=await import('../js/render/stylePipeline.js');
const {buildStaticScene,positionGate,buildGate}=await import('../js/render/mapDecorator.js');
const {renderConfig}=await import('../js/render/renderConfig.js');
const S=VISUAL_CONFIG.renderer.worldScale;
const close=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' != '+b);
globalThis.document={createElement(){return {getContext(){return {clearRect(){},fillRect(){},fillText(){}}}}}};
const style=Object.assign(Object.create(StylePipeline.prototype),{
  toonGradient:null,textures:{},materials:new Map(),meshEntries:new WeakMap(),outlines:new Set(),edges:new Set(),
  edgeMat:new THREE.LineBasicMaterial(),outlineMat:new THREE.MeshBasicMaterial()
});
function verify(m){
  const {position,color,normal,uv}=m.geometry.attributes;
  for(const attr of [normal,color,uv,position]){
    assert.equal(attr.count,position.count);
    assert(attr.array.every(Number.isFinite));
  }
  assert(m.material.vertexColors);
  assert(m.geometry.index.count>0);
  assert.equal(m.children.length,0);
}
for(const [type,spec] of Object.entries(sceneCatalog)){
  const part=buildSceneModule(style,type);
  verify(part);
  const size=part.geometry.boundingBox.getSize(new THREE.Vector3());
  assert(size.x<=spec.defaultW*S+1e-5 && size.y<=spec.defaultH*S+1e-5,type);
  style.releaseTree(part);
}
assert.throws(()=>buildSceneModule(style,'missing'));
assert.throws(()=>buildSceneModule(style,'solid',{w:Infinity}));
for(const map of Object.values(MAPS_DB)){
  const before=JSON.stringify(map);
  for(const tod of ['day','night']){
    const root=new THREE.Group();
    buildStaticScene(root,map,style,tod);
    for(const d of map.doors){
      const gate=buildGate(style,d,map,tod);
      root.add(gate);
      for(const openAmount of [0,.5,1]){
        positionGate(gate,{...d,openAmount});
        const bounds=new THREE.Box3().setFromObject(gate);
        close(bounds.max.y,-d.y*S);
        close(bounds.min.y,-(d.y+d.h*Math.max(.02,1-openAmount))*S);
      }
    }
    let count=0,disposed=0;
    root.traverse(m=>{
      if(!m.userData.sceneModule)return;
      verify(m);count++;
      m.geometry.addEventListener('dispose',()=>disposed++);
    });
    assert.equal(count,map.rooms.filter(r=>r.type!=='sky').length+map.platforms.length+
      map.ladders.length+map.doors.length+map.props.filter(p=>Object.hasOwn(sceneProps,p.type)).length);
    const platforms=root.children.filter(m=>['solid','oneWay'].includes(m.name));
    platforms.forEach((mesh,i)=>{
      const p=map.platforms[i],bounds=new THREE.Box3().setFromObject(mesh);
      close(bounds.min.x,p.x*S);close(bounds.max.x,(p.x+p.w)*S);
      close(bounds.max.y,-p.y*S);close(bounds.min.y,-(p.y+p.h)*S);
    });
    for(const mode of ['flat','pbr','toon']){
      renderConfig.set('shading',mode);style.rebuildMaterials();
      assert(platforms.every(p=>p.material.vertexColors));
    }
    style.releaseTree(root);
    assert.equal(disposed,count);
    assert.equal(style.outlines.size+style.edges.size,0);
    for(const entry of style.materials.values())assert.equal(entry.meshes.size,0);
  }
  assert.equal(JSON.stringify(map),before);
}
console.log('PASS 模块尺寸、地图不变性、门顶锚点、昼夜切换、着色与释放');
