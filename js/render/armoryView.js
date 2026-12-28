import * as T from 'three';
import {buildWeapon,profiles} from './assets/weaponModels.js';

// 与战局复用同一几何体。按深度绘制正交视图，不额外占用游戏的 WebGL 上下文。
const style={
  createMesh(g){return new T.Mesh(g,null)},
  releaseTree(m){m.geometry.dispose()}
};
const gun=buildWeapon(style);
const thumbs=new Map();
const marks={
  akm:[350,-206],vector:[312,-222],svd:[296,-135],
  deagle:[74,-153],g18:[64,-185],mp5:[315,-235],m870:[764,-37],
  rpg:[562,21],lmg:[310,-187],awp:[266,-104],m4a1:[290,-194]
};
function project(ctx,weapon,yaw,pitch,viewScale){
  gun.equip({weapon});
  const geo=gun.children[0].geometry;
  if(!geo.boundingBox)geo.computeBoundingBox();
  const {position:p,color:c}=geo.attributes;
  const center=geo.boundingBox.getCenter(new T.Vector3());
  const {width:w,height:h}=ctx.canvas;
  const size=geo.boundingBox.getSize(new T.Vector3());
  const scale=Math.min(w*.86/size.x,h*.79/size.y)*viewScale;
  const rot=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,0));
  const point=v=>v.sub(center).applyMatrix4(rot).multiplyScalar(scale);
  const vertices=Array.from({length:p.count},(_,i)=>point(new T.Vector3().fromBufferAttribute(p,i)));
  const faces=[];
  for(let i=0;i<p.count;i+=3){
    const a=vertices[i],b=vertices[i+1],d=vertices[i+2];
    if((b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x)<=0)continue;
    faces.push({a,b,d,i,z:a.z+b.z+d.z});
  }
  ctx.clearRect(0,0,w,h);
  ctx.save();ctx.translate(w/2,h/2);ctx.scale(1,-1);
  ctx.lineWidth=1;ctx.lineJoin='round';
  const paint=new T.Color();
  for(const {a,b,d,i} of faces.sort((a,b)=>a.z-b.z)){
    const brightness=.83+.42*Math.abs(geo.attributes.normal.getZ(i));
    ctx.fillStyle=ctx.strokeStyle=paint.fromBufferAttribute(c,i).multiplyScalar(brightness).getStyle();
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(d.x,d.y);ctx.closePath();ctx.fill();ctx.stroke();
  }
  ctx.restore();
  const id=weapon.id;
  const anchors={muzzle:[profiles[id].tip-12,22],magazine:marks[id]||[0,0],ammo:[weapon.slot==='secondary'?263:186,26],underbarrel:[535,-53]};
  const points={};
  for(const [key,pair] of Object.entries(anchors)){
    const v=point(new T.Vector3(pair[0]/1000,pair[1]/1000,.065));
    points[key]=[50+v.x*100/w,50-v.y*100/h];
  }
  return points;
}

export function weaponCanvas(w){
  const key=[w.id,w.gunSkin,w.variant,w.launcherMod,w.visualParts,w.silentRadar,w.hasLaser].join('/');
  if(!thumbs.has(key)){
    const canvas=document.createElement('canvas');
    canvas.width=340;canvas.height=114;
    project(canvas.getContext('2d'),w,0,0,1.08);
    if(thumbs.size>=32)thumbs.delete(thumbs.keys().next().value);
    thumbs.set(key,{canvas});
  }
  return thumbs.get(key).canvas;
}

const urls=new WeakMap();
export function thumb(w){
  const canvas=weaponCanvas(w);
  if(!urls.has(canvas))urls.set(canvas,canvas.toDataURL());
  return '<img alt="" src="'+urls.get(canvas)+'">';
}

export function mountView(stage,weapon,slots,focus,onSlot){
  const canvas=stage.querySelector('canvas');
  const ctx=canvas.getContext('2d');
  let yaw=0,pitch=0,zoom=1,drag;
  const pins=slots.map(slot=>{
    const b=document.createElement('button');
    b.className='ar-pin'+(slot.key===focus?' current':'');
    b.setAttribute('aria-label',slot.label);
    b.title=slot.label;b.onclick=()=>onSlot(slot.key);
    stage.append(b);
    return [b,slot.key];
  });
  function draw(){
    const points=project(ctx,weapon,yaw,pitch,zoom);
    for(const [b,key] of pins){
      const [x,y]=points[key];
      b.hidden=zoom>1;
      b.style.left=x+'%';b.style.top=(53+(y-50)*canvas.clientHeight/stage.clientHeight)+'%';
    }
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    drag=[e.clientX,e.clientY,yaw,pitch];
  };
  canvas.onlostpointercapture=()=>{drag=null};
  canvas.onpointermove=e=>{
    if(!drag)return;
    yaw=Math.max(-.85,Math.min(.85,drag[2]+(e.clientX-drag[0])*.01));
    pitch=Math.max(-.55,Math.min(.55,drag[3]+(e.clientY-drag[1])*.01));draw();
  };
  stage.querySelector('[data-view]').onclick=e=>{
    zoom=zoom===1?1.24:1;yaw=pitch=0;
    e.currentTarget.textContent=zoom===1?'放大':'复位';draw();
  };
  canvas.ondblclick=()=>{yaw=pitch=0;draw()};
  draw();
}
