import { cargoTruck } from './cargoTruck.js';
import * as THREE from 'three';
import { VISUAL_CONFIG } from '../../config/visualConfig.js';

// 设计坐标使用地图像素，左上为原点、向下为正。装配后返回中心锚点。
// z 为正时向镜头凸出。仅在切图时创建几何体，不在每帧重建零件。
const S = VISUAL_CONFIG.renderer.worldScale;
export const sceneProps = {
  prop_mil_truck:{category:'prop',name:'军用运输车',defaultW:150,defaultH:76},
  prop_steel_pillar: {category:'prop',name:'铆接承重柱',defaultW:22,defaultH:180},
  prop_blast_door: {category:'prop',name:'密封防爆门',defaultW:85,defaultH:115},
  prop_container: {category:'prop',name:'港口集装箱',defaultW:160,defaultH:85},
  prop_crate_mil: {category:'prop',name:'军用弹药箱组',defaultW:56,defaultH:34},
  prop_console: {category:'prop',name:'战术雷达终端',defaultW:46,defaultH:36},
  prop_sandbag: {category:'prop',name:'沙袋掩体堆',defaultW:54,defaultH:26}
};
export const sceneCatalog = {
  wall:{name:'分区墙板',defaultW:240,defaultH:160},
  solid:{name:'装甲地台',defaultW:240,defaultH:48},
  oneWay:{name:'单向栈桥',defaultW:210,defaultH:14},
  ladder:{name:'检修梯',defaultW:34,defaultH:144},
  door:{name:'升降闸门',defaultW:18,defaultH:96},
  ...sceneProps
};
const themes = {
  range_practice:[0x415363,0x657785,0xd4ab61],
  port_s:[0x36495e,0x57738a,0x57b6bb],
  twin_towers:[0x535e6b,0x87909b,0xc26943],
  maginot_s:[0x605c4e,0x908570,0xc59a5b],
  maginot_m:[0x516578,0x96aabc,0xd6e5eb],
  dust_relay:[0x705244,0xb99369,0xf2c069],
  neon_cross:[0x283950,0x576886,0x51e1e6],
  iron_works:[0x37454a,0x728285,0xff8736],
  memory_forest:[0x364941,0x586e60,0x9caa79]
};
const unit = new THREE.BoxGeometry(1,1,1);
const wheel = new THREE.CylinderGeometry(.5,.5,1,20).rotateX(Math.PI/2);
function assembly(w,h,night,u0,v0,tile) {
  const positions=[],normals=[],colors=[],indices=[],uv=[];
  const color=new THREE.Color();
  // 共享单位立方体的顶点与法线，将所有零件烘焙为单个带顶点色的网格。
  function box(x,y,width,height,front,depth,hex,angle=0,shape=unit) {
    const {position,normal}=shape.attributes;
    if(width<=0 || height<=0) return;
    const base=positions.length/3;
    const cos=Math.cos(angle),sin=Math.sin(angle);
    color.setHex(hex);
    if(night && hex!==0xffbc42 && hex!==0x67e8db) color.multiplyScalar(.64);
    for(let i=0;i<position.count;i++){
      const u=position.getX(i)*width,v=position.getY(i)*height;
      positions.push((x+width/2-w/2+u*cos-v*sin)*S,
        (h/2-y-height/2+u*sin+v*cos)*S,(front+(position.getZ(i)-.5)*depth)*S);
      const a=normal.getX(i),b=normal.getY(i);
      normals.push(a*cos-b*sin,a*sin+b*cos,normal.getZ(i));
      colors.push(color.r,color.g,color.b);
      const k=positions.length,px=positions[k-3],py=positions[k-2],pz=positions[k-1];
      uv.push(((Math.abs(a)>.7?pz:px)/S+u0)/tile,((Math.abs(b)>.7?pz:py)/S-v0)/tile);
    }
    for(const i of shape.index.array) indices.push(base+i);
  }
  function finish(){
    const geo=new THREE.BufferGeometry();
    for(const [key,data] of [['position',positions],['normal',normals],['color',colors]])
      geo.setAttribute(key,new THREE.Float32BufferAttribute(data,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);
    geo.computeBoundingBox();
    return geo;
  }
  return {box,finish};
}

export function buildSceneModule(style,type,opts={}) {
  const spec=Object.hasOwn(sceneCatalog,type) && sceneCatalog[type];
  if(!spec) throw new Error('未知场景模块 '+type);
  const {w=spec.defaultW,h=spec.defaultH,mapId,tod,zone}=opts;
  if (![w,h].every(n=>Number.isFinite(n)&&n>0&&n<=16384)) throw new RangeError('场景尺寸无效');
  const {box,finish}=assembly(w,h,tod==='night',opts.anchorX??0,opts.anchorY??0,type==='wall'?248:146);
  const [steel,plate,accent]=themes[mapId] || themes.range_practice;
  const seam=0x1e2b36, trim=0x9aabb4, gold=0xffbc42, mint=0x67e8db;
  const face=(x,y,a,b,z,c,rot)=>box(x,y,a,b,z,1,c,rot);
  function hazard(x,y,width,height,z){
    face(x,y,width,height,z,seam);
    const n=Math.max(1,Math.ceil(width/(height*1.5)));
    const step=width/n;
    for(let i=0;i<n;i++)face(x+step*(i+.28),y+height*.12,step*.44,height*.76,z+.4,gold,-.38);
  }
  if(type==='prop_mil_truck'){
    const sx=w/150,sy=h/76;
    const part=(x,y,a,b,...rest)=>box(x*sx,y*sy,a*sx,b*sy,...rest);
    cargoTruck(part,(x,y,r,z,d,c)=>part(x-r,y-r,2*r,2*r,z,d,c,0,wheel),mapId==='maginot_m');
  } else if(type==='wall'){
    const band=zone==='blueBase'?0x4375a7:zone==='redBase'?0xa34e4a:accent;
    const n=Math.ceil(w/158),span=w/n;
    const base=zone==='blueBase'?0x465e76:zone==='redBase'?0x734f52:steel;
    box(0,0,w,h,0,4,base);
    for(let i=0;i<n;i++){
      const x=i*span;
      face(x+1,0,1.5,h,.5,0x303d48);
      face(x+3,0,1,h,.55,plate);
      if(span>68 && h>80){
        face(x+12,16,span-24,4,1,0x2c3742);
        face(x+15,17,span-30,1.5,1.4,plate);
        if(i%2===0)for(let k=0;k<4;k++)face(x+14,30+k*4,30,2,1,0x303e49);
        else {
          face(x+span*.29,25,span*.42,5,1,0x263544);
          face(x+span*.3,26,span*.4,2,1.5,0x98babe);
        }
      }
    }
    face(0,h*.68,w,Math.min(h*.06,9),1,band);
    face(0,h*.68+Math.min(h*.06,9)+2,w,1,1,band);
    face(0,h-12,w,12,1.2,0x2a3540);
    face(0,h-13,w,1,1.4,plate);
  } else if(type==='solid'||type==='oneWay'){
    const bridge=type==='oneWay',z=bridge?27.5:55;
    const lip=Math.min(h*.25,3);
    box(0,lip,w,h-lip,z,z*2,seam);
    const n=Math.ceil(w/(bridge?48:100)),step=w/n;
    for(let i=0;i<n;i++){
      const x=i*step;
      face(x+1,lip+.15,step-2,h-lip-2.15,z+.6,bridge?steel:plate);
      if(h>=14 && step>20){
        face(x+4,lip+2,step-8,h-lip-6,z+1,steel);
        for(const offset of [3,step-5])face(x+offset,lip+2.2,2,2,z+1.5,trim);
        if(h>23 && step>52) {
          for(let j=0;j<3;j++)face(x+step-25+j*5,h-14,2,6,z+1.6,seam,.32);
          face(x+9,h-10,12,2,z+1.6,accent);
        }
      }
      if(bridge)face(x+step*.28,h*.48,step*.44,1.6,z+2,gold);
    }
    box(0,0,w,lip,z+2.2,2*z+3,bridge?gold:trim);
  } else if(type==='ladder'){
    for(const x of [2,w-6]){
      box(x,0,4,h,2,5,seam);
      face(x+.6,0,2.8,h,2.5,trim);
      for(const y of [0,h-10]) face(x,y,4,10,3,gold);
    }
    for(let y=12;y<h-1;y+=16){
      box(4,y-1,w-8,3,1,4,steel);
      face(5,y-1,w-10,1.7,1.7,0xc4cdd2);
    }
  } else if(type==='door'){
    box(0,0,w,h,45,90,seam);
    for(let y=2;y<h-9;y+=12)face(2,y,w-4,Math.min(10,h-y-8),46,plate);
    for(const x of [0,w-2])face(x,0,2,h,47,trim);
    hazard(0,h-7,w,7,48);
    face(w*.25,5,w*.5,3,48,0xe97545);
  } else if(type==='prop_steel_pillar'){
    box(0,0,w,h,7,14,seam);
    face(3,0,w-6,h,8,steel);
    face(4,0,1.5,h,9,plate);
    for(let i=0;i<=Math.ceil(h/120);i++){
      const y=(h-11)*i/Math.ceil(h/120);
      box(0,y,w,11,10,4,plate);
      for(const x of [2,w-5])face(x,y+4,3,3,11,seam);
    }
  } else if(type==='prop_blast_door'){
    box(0,0,w,h,3,6,seam);
    for(const x of [5,w/2+1]){
      face(x,10,w/2-6,h-12,4,steel);
      for(let y=18;y<h-12;y+=22)face(x+2,y,w/2-10,3,5,plate);
    }
    hazard(5,2,w-10,6,6);
    face(w/2-7,h/2,14,12,6,seam);
    face(w/2-4,h/2+4,8,3,7,0xb45843);
  } else if(type==='prop_container'){
    box(0,0,w,h,23,46,0x243948);
    face(3,3,w-6,h-6,24,0x395e75);
    for(let x=8;x<w*.72-5;x+=10){
      box(x,6,5,h-12,26,3,0x28475d);
      face(x,6,1,h-12,27,0x638297);
    }
    for(const x of [w*.74,w*.92]){
      box(x,3,2,h-6,27,3,trim);
      for(const y of [9,h-13])face(x-2,y,6,4,28,seam);
    }
    face(w*.78,12,w*.12,9,26,0xd8cfac);
    for(let i=0;i<2;i++)face(w*.79,14+i*3,w*.09,1,27,seam);
    hazard(5,h-9,32,6,28);
  } else if(type==='prop_crate_mil'){
    function crate(x,y,a,b,c,z){
      box(x,y,a,b,z,18,0x242f2b);
      face(x+1,y+1,a-2,b-3,z+1,c);
      face(x,y+4,a,2,z+2,seam);
      for(const u of [x+3,x+a-6]){
        face(u,y,3,b,z+3,0x323c34);
        face(u,y+3,3,4,z+4,0xb6b597);
      }
      face(x+a*.36,y+b*.58,a*.28,3,z+3,0xe1d5a7);
    }
    crate(0,0,w*.63,h,0x63714d,9);
    crate(w*.53,h*.29,w*.47,h*.71,0x90764f,14);
  } else if(type==='prop_console'){
    box(0,0,w,h,10,20,seam);
    face(2,2,w-4,h-5,11,steel);
    face(4,4,w*.62,h*.45,12,0x122934);
    for(let i=0;i<7;i++)face(6+i*w*.075,8+Math.sin(i*1.6)*2,2,3,13,mint);
    for(let i=0;i<3;i++)face(w*.78,6+i*5,w*.09,2,13,i?trim:gold);
    for(let i=0;i<3;i++)face(5,h-12+i*3,w-10,1.5,13,seam);
  } else if(type==='prop_sandbag'){
    for(let j=0;j<3;j++){
      const a=w/3,b=h/3;
      for(let i=0;i<3-j;i++){
        const x=(i+j*.5)*a,y=h-(j+1)*b;
        box(x,y+1,a-.6,b-1,6,12,0x645946);
        box(x+1,y,a-2,b-2,7,12,(i+j)%2?0x988968:0xac9876);
        face(x+2,y+1,a*.56,1,8,0xcfba92);
      }
    }
  }
  const texType=(type==='wall'?'sceneWall':'sceneMetal')+(tod==='night'?'Night':'Day');
  const mesh=style.createMesh(finish(),'sceneModule',0xffffff,{outline:false,edges:false,texType});
  mesh.name=type;
  mesh.userData.sceneModule=type;
  mesh.castShadow=!['wall','prop_steel_pillar','prop_blast_door'].includes(type);
  mesh.receiveShadow=true;
  return mesh;
}
