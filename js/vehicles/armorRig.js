import {fitted,variant} from './fittings.js';
import * as T from 'three';
import {geometry} from '../render/assets/rigCore.js';
import {displayId} from '../config/vehicleSkins.js';
import {modeled,pose,blueprint} from './armor.js';

// 部件内按板件顺序分配外表面深度，防止同面闪烁。不同车辆共享只读模板。
const masters=new Map();
function piece(type,team,name,skin,fit){
 const key=type+'/'+team+'/'+name+'/'+skin+'/'+variant(name,fit);
 if(!masters.has(key)){
  const layers=fitted(blueprint(type,team,skin)[name],type,name,fit);
  const g=geometry((_,plate)=>layers.forEach(({color,points},i)=>{
   const depth=i===0?48:2;
   // 同一板件限制在 0.08 世界单位内，增加磨损层也不会盖住相邻零件。
   plate(color,80*i/layers.length-depth/2,depth,points.map((n,j)=>n*(j%2?-20:20)));
  }));
  masters.set(key,g);
 }
 return masters.get(key).clone();
}
const depths={
 airTail:0,gear:.15,fuselage:.36,engine:.74,passenger:1,tailFan:1.1,hub:1.56,chin:1.68,
 frame:0,tread:.12,hull:.44,turret:.93,tube:1.18,mount:1.35,
 outriggers:0,cradle:.3,shield:1.4,van:.34,beacon:.52,supply:.65
};
function partDepth(name,type,index){
 if(name==='wheel')return type==='tank'?.25:type==='gun'?1.58:.79;
 if(name==='mark')return type==='tank'?1.52:.86;
 if(name==='blade')return 1.17+(index%2)*.16;
 return depths[name];
}
export function createArmor(style,type,team,skin='stock',fit='00000'){
 skin=displayId(type,skin);
 const root=new T.Group();root.name=type;
 const parts=[];
 function update(v,time=0){
  root.position.set(v.x*.02,-v.y*.02,-2.6);
  let index=0;
  pose(v,(name,x,y,angle,flip)=>{
   let mesh=parts[index];
   if(!mesh){
    mesh=style.createMesh(piece(type,team,name,skin,fit),'armor',0xffffff,{texType:'operator',outline:false,edges:false});
    mesh.name=name;parts.push(mesh);root.add(mesh);
   }
   // 同轴轮不相交，可以共用深度；整车位于步兵层之后。
   const z=partDepth(name,type,index);
   mesh.visible=!!flip;
   mesh.position.set(x*.02,-y*.02,z);mesh.rotation.z=-angle;mesh.scale.x=flip||1;index++;
  },time);
 }
 return {root,update,type,team,skin,fit};
}
export function fleetLayer(style,world){
 const pool=new Map();
 function remove(r){world.remove(r.root);style.releaseTree(r.root)}
 return {
  update(cars,cam,time=0,width=1440){
   for(const [id,r] of pool){
    const v=cars[id];
    if(!v||v.type!==r.type||v.team!==r.team||displayId(v.type,v.skin)!==r.skin||(v.fit||'00000')!==r.fit){remove(r);pool.delete(id)}
    else r.root.visible=false;
   }
   for(const v of cars){
    if(!v.hp||!modeled(v.type)||v.x<cam-165||v.x>cam+width+165)continue;
    let r=pool.get(v.id);
    if(!r){r=createArmor(style,v.type,v.team,v.skin,v.fit);world.add(r.root);pool.set(v.id,r)}
    r.root.visible=true;r.update(v,time);
   }
  },
  dispose(){for(const r of pool.values())remove(r);pool.clear()}
 };
}
