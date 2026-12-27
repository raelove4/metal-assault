import * as T from 'three';
import {geometry} from '../render/assets/rigCore.js';
import {armored,pose,blueprint} from './armor.js';

// 部件内按板件顺序分配外表面深度，防止同面闪烁。不同车辆共享只读模板。
const masters=new Map();
function piece(type,team,name){
 const key=type+'/'+team+'/'+name;
 if(!masters.has(key)){
  const layers=blueprint(type,team)[name];
  const g=geometry((_,plate)=>layers.forEach(({color,points},i)=>{
   const depth=i===0?48:2;
   plate(color,3*i-depth/2,depth,points.map((n,j)=>n*(j%2?-20:20)));
  }));
  masters.set(key,g);
 }
 return masters.get(key).clone();
}
export function createArmor(style,type,team){
 const root=new T.Group();root.name=type;
 const parts=[];
 function update(v){
  root.position.set(v.x*.02,-v.y*.02,-2.6);
  let index=0;
  pose(v,(name,x,y,angle,flip)=>{
   let mesh=parts[index];
   if(!mesh){
    mesh=style.createMesh(piece(type,team,name),'armor',0xffffff,{texType:'operator',outline:false,edges:false});
    mesh.name=name;parts.push(mesh);root.add(mesh);
   }
   // 同轴轮不相交，可以共用深度；整车位于步兵层之后。
   const z={frame:0,tread:.12,wheel:type==='tank'?.25:.79,hull:.44,turret:.93,tube:1.18,mount:1.35,mark:type==='tank'?1.52:.86}[name];
   mesh.position.set(x*.02,-y*.02,z);mesh.rotation.z=-angle;mesh.scale.x=flip;index++;
  });
 }
 return {root,update,type,team};
}
export function fleetLayer(style,world){
 const pool=new Map();
 function remove(r){world.remove(r.root);style.releaseTree(r.root)}
 return {
  update(cars,cam){
   for(const [id,r] of pool){
    const v=cars[id];
    if(!v||v.type!==r.type||v.team!==r.team){remove(r);pool.delete(id)}
    else r.root.visible=false;
   }
   for(const v of cars){
    if(!v.hp||!armored(v.type)||v.x<cam-165||v.x>cam+1605)continue;
    let r=pool.get(v.id);
    if(!r){r=createArmor(style,v.type,v.team);world.add(r.root);pool.set(v.id,r)}
    r.root.visible=true;r.update(v);
   }
  },
  dispose(){for(const r of pool.values())remove(r);pool.clear()}
 };
}
