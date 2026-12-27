import * as THREE from 'three';

// 尺寸以世界像素定义，轴心在弹体中段。每枚独立持有资源，随投射物回收。
export function buildFrag(scale){
  const root=new THREE.Group();
  root.scale.setScalar(scale);
  const palette=new Map();
  function add(geo,color,x,y,z,angle=0){
    if(!palette.has(color))palette.set(color,new THREE.MeshBasicMaterial({color}));
    const part=new THREE.Mesh(geo,palette.get(color));
    part.position.set(x,y,z);
    part.rotation.z=angle;
    root.add(part);
    return part;
  }
  const box=(w,h,x,y,z,color,a)=>add(new THREE.BoxGeometry(w,h,2),color,x,y,z,a);
  const dark=0x121b19;
  add(new THREE.SphereGeometry(1,12,10),dark,0,0,0).scale.set(7,8,6);
  for(let i=-1;i<=1;i++){
    const r=i?5.35:6.55;
    add(new THREE.CylinderGeometry(r-(i===1),r-(i===-1),3.8,12),i===1?0x98a961:0x667941,0,i*4.55,0);
  }
  box(1.25,13,-2,0,6.7,dark);box(1.25,13,2,0,6.7,dark);
  box(10,1.6,0,4,7,0xffbf47);
  box(6,4,0,8,0,0x303934);
  box(10,2,-1,10,1,0xb5c2c7);
  box(2,15,5.7,3.4,3,0x99a8b0,.31);
  add(new THREE.TorusGeometry(2.7,.74,5,14),0xe2eaf0,-5.5,8,4);
  return root;
}
