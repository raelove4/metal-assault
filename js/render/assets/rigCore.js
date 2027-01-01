import {gadgetPose,castHand} from '../../shared/gadgetPose.js';
import {slashPose,guardHand} from '../../shared/meleePose.js';
import * as THREE from 'three';

// 绘制单位为世界坐标的千分之一。
export function geometry(draw, silhouetteOnly=false) {
  let firstCount=0;
  const positions = [], colors = [];
  function plate(color, z, depth, xy, bevel = 0) {
    const shape = new THREE.Shape();
    shape.moveTo(xy[0], xy[1]);
    for (let i=2; i<xy.length; i+=2) shape.lineTo(xy[i], xy[i+1]);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: !!bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1
    });
    const c = new THREE.Color(color);
    const p = g.attributes.position;
    for (let i=0; i<p.count; i++) {
      positions.push(p.getX(i)/1000, p.getY(i)/1000, (p.getZ(i)+z-depth/2)/1000);
      colors.push(c.r,c.g,c.b);
    }
    if (!firstCount) firstCount=p.count;
    g.dispose();
  }
  function block(color,x,y,z,w,h,d,r=0) {
    const l=x-w/2, a=x+w/2, b=y-h/2, t=y+h/2;
    plate(color,z,d,r ? [l+r,b,a-r,b,a,b+r,a,t-r,a-r,t,l+r,t,l,t-r,l,b+r] : [l,b,a,b,a,t,l,t]);
  }
  draw(block,plate);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  if (silhouetteOnly) geo.userData.silhouetteCount=firstCount;
  geo.computeVertexNormals();
  return geo;
}

// 玩家与制式兵共用姿态和武器坐标。挂点可以是网格或空节点。
export function bindPose({root,body,team,gun,head,torso,legs,arms,setLens}) {
  const muzzle=new THREE.Vector2();
  let phase=0;
  function update(f,dt=0,tint=null) {
    const prone=f.stance==='prone', crouch=f.stance==='crouch';
    const a=f.aimAngle, facing=Math.cos(a)>=0?1:-1;
    const slash=slashPose(gun.userData.weaponProfile?.blade&&f.meleeSlashTimer,gun.userData.weaponProfile?.id);
    const use=gadgetPose(f),aim=Math.atan2(-Math.sin(a),Math.abs(Math.cos(a)))+slash.angle;
    const angle=aim+((-.64+.56*Number(prone))-aim)*(use?.w||0);
    const c=Math.cos(angle),s=Math.sin(angle);
    body.scale.x=facing;
    setLens(tint);
    const speed=Math.abs(f.vx||0);
    const running=!prone && !f.onLadder && speed>15;
    if(running) phase+=dt*Math.min(18,speed*.055);
    const stride=running?Math.sin(phase)*(crouch ? .06:.14):0;
    const bob=running?Math.abs(Math.cos(phase))*.025:0;
    torso.position.set(prone?-.185:0,(prone ? .002:crouch?-.101:.064)+bob,0);
    torso.rotation.z=prone?-Math.PI/2:crouch?-.25:-.09;
    head.position.set(prone ? .137:crouch ? .061:.027,(prone ? .159:crouch ? .224:.403)+bob,0);
    gun.rotation.z=angle;
    torso.rotation.z-=.19*slash.weight;
    head.rotation.z=-.22*(use?.w||0)+gun.rotation.z*.1;
    // 卧姿缩短侧视投影，给弹匣留出离地空间。握点和激光共用同一变换。
    const reach=prone ? .84 : 1;
    gun.scale.setScalar(reach);
    gun.position.set((prone ? .274:.02)+slash.x,(prone ? .077:crouch?-.056:.08)+bob+slash.y,.238);
    const tip=gun.userData.weaponProfile?.tip??.9135;
    muzzle.set(facing*(gun.position.x+reach*(tip*c-.02125*s)),gun.position.y+reach*(tip*s+.02125*c));
    for(const {side,thigh,shin,boot} of legs){
      const z=side*.082;
      const lift=running?Math.max(0,side*Math.cos(phase))*.08:0;
      const footX=prone?-.68+side*.053:-side*(crouch ? .155:.126)+stride*side;
      const floor=prone?-.16:crouch?-.3712:-.5336;
      const footY=floor+lift;
      boot.position.set(footX,footY,z);
      const kx=prone?-.48+side*.035:crouch?(side>0?-.003:.192):footX*.62+.043;
      const ky=prone?-.067:crouch?(side>0?-.277:-.15):-.286+lift*.58;
      link(thigh,prone?-.305:0,torso.position.y-(prone?0:.15),z,kx,ky,z);
      link(shin,kx,ky,z,footX,footY+.096,z,.15);
    }
    for(const {upper,lower,hand,near} of arms){
      if(!near&&slash.weight)guardHand(hand,gun,c,s,reach,slash.weight);
      if(!near&&use)castHand(hand,gun,c,s,reach,use,torso);
      const hx=gun.position.x+reach*(c*hand.position.x-s*hand.position.y);
      const hy=gun.position.y+reach*(s*hand.position.x+c*hand.position.y);
      const sx=prone ? .028:near?-.062:.074, sy=torso.position.y+(prone ? .024:.079);
      const ex=near?sx-.094+.22*hx:(sx+hx)*.5;
      const ey=prone?-.059:Math.min(sy-.09,(sy+hy)*.5-.134);
      const ez=near ? .32:.099;
      link(upper,sx,sy,near ? .316:-.136,ex,ey,ez);
      link(lower,ex,ey,ez,hx,hy,near ? .30:.225);
    }
  }
  return {root,team,torso,update,muzzle,head,gun,legs,arms};
}

// 将局部 -Y 轴指向下一关节，保持截面厚度。复用向量，逐帧不重建网格。
const down=new THREE.Vector3(0,-1,0), direction=new THREE.Vector3();
export function link(mesh,x,y,z,tx,ty,tz,length=.2){
  direction.set(tx-x,ty-y,tz-z);
  mesh.position.set(x,y,z);
  mesh.scale.y=Math.max(.001,direction.length()/length);
  mesh.quaternion.setFromUnitVectors(down,direction.normalize());
}
