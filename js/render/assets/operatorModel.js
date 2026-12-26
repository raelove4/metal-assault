import { geometry, bindPose } from './rigCore.js';
import * as THREE from 'three';

// 局部造型以千分之一世界单位绘制。每个活动部件合并成一批顶点色，
// 避免给每颗铆钉单独分配材质、描边和绘制调用。
const templates = new Map();
// 仅缓存两套 CPU 模板。实例使用自己的几何体，退场时可独立释放。
function part(style, parent, name, draw, outline = false) {
  const key = parent.userData.palette + '/' + name;
  if (!templates.has(key)) templates.set(key,geometry(draw));
  const mesh = style.createMesh(templates.get(key).clone(),'operator',0xffffff,{outline,edges:false,texType:'operator'});
  mesh.name = name;
  parent.add(mesh);
  return mesh;
}

const ink=0x121c2b, rubber=0x202a39, steel=0x48586b, silver=0x97abbb, sand=0xca9960, white=0xf4f4de;

export function buildOperator(style,team,rifle) {
  const blue=team==='blue';
  const main=blue?0x2077da:0xe53b32, light=blue?0x54baff:0xff8154;
  const cloth=blue?0x244673:0x783440, dark=blue?0x172f51:0x492431;
  const lens=blue?0x42f1ff:0xffbf47;
  const root=new THREE.Group(), body=new THREE.Group(), gun=new THREE.Group();
  body.userData.palette = gun.userData.palette = blue ? 'blue' : 'red';
  root.add(body);
  body.add(gun);
  gun.add(rifle);
  rifle.position.x=.14;

  const torso=part(style,body,'vest',(b,p)=>{
    p(cloth,0,236,[-116,109,83,118,132,50,100,-138,-100,-138,-139,28],9);
    b(ink,-155,5,0,99,224,202,22);
    b(steel,-164,44,0,83,110,215,16);
    b(sand,-166,38,0,82,22,220);
    b(ink,-179,168,-50,12,164,12);
    b(ink,2,38,0,244,178,257,25);
    b(main,5,93,0,251,80,261,18);
    b(dark,4,135,0,218,58,234,21);
    b(rubber,0,-97,0,246,61,265,8);
    for(const x of [-79,-14,51]){
      b(steel,x,-77,142,58,85,37,7);
      b(sand,x,-57,165,54,26,12,4);
    }
    b(silver,115,-94,109,38,39,61,5);
  },true);
  const head=part(style,body,'helmet',(b,p)=>{
    p(rubber,0,236,[-129,41,126,50,150,-70,114,-126,25,-141,-87,-102],9);
    p(steel,129,19,[38,-54,155,-54,120,-115,73,-122,36,-90]);
    for(const x of [72,95,118]) p(ink,142,10,[x,-72,x+11,-72,x+1,-98,x-10,-98]);
    p(main,0,287,[-173,-4,-161,73,-115,131,-48,155,59,148,125,108,155,44,145,16],10);
  },true);
  head.userData.palette=body.userData.palette;
  part(style,head,'trim',(b,p)=>{
    p(light,151,9,[-148,74,-108,126,-47,146,63,137,98,114,-52,121,-107,104]);
    p(cloth,153,10,[-172,1,-160,49,-49,56,-3,31,149,44,154,13]);
    for(const x of [-18,15]) p(white,161,10,[x,48,x+19,48,x+40,119,x+21,119]);
    p(ink,0,322,[-180,-18,-178,14,183,42,192,21,128,2]);
    p(ink,0,275,[-7,5,179,21,167,-45,120,-63,6,-56],4);
    b(ink,-82,-25,161,131,139,48,36);
    b(steel,-82,-25,189,106,113,17,28);
    b(dark,-82,-25,201,79,83,12,24);
    b(light,-82,-25,210,40,12,9,4);
    b(silver,-132,35,169,28,61,18,6);
  });
  // 镜片独立自发光，换装不污染其他玩家的共享材质。
  const glass = new THREE.Mesh(geometry((_,p)=>{
    p(white,0,296,[4,0,170,13,158,-35,119,-49,11,-43]);
  }),new THREE.MeshBasicMaterial({color:lens}));
  glass.name='visor';
  head.add(glass);
  part(style,head,'reflection',(_,p)=>{
    p(white,155,3,[98,1,115,2,92,-33,75,-34]);
    p(white,155,3,[123,3,131,4,108,-32,100,-33]);
  });

  function leg(side) {
    const near=side===1;
    const thigh=part(style,body,near?'thighNear':'thighFar',b=>{
      b(near?cloth:dark,0,-92,0,141,232,136,31);
      b(ink,0,-89,0,149,31,141);
      b(near?main:cloth,4,-57,72,105,58,22,12);
    },true);
    const shin=part(style,body,near?'shinNear':'shinFar',b=>{
      b(dark,0,-65,0,116,160,127,18);
      b(ink,19,-13,0,125,113,146,23);
      b(near?steel:rubber,31,-11,0,113,86,156,21);
      b(near?light:main,41,-2,82,60,14,8);
    });
    const boot=part(style,body,'boot',(b,p)=>{
      p(rubber,0,145,[-73,0,-69,125,50,125,68,79,125,54,133,0]);
      b(ink,30,16,0,218,32,156,9);
      b(steel,-5,102,0,137,25,151,7);
      b(sand,-29,103,78,25,22,9);
    });
    return {side,thigh,shin,boot};
  }
  const legs=[leg(-1),leg(1)];
  function arm(near) {
    const upper=part(style,body,near?'sleeveNear':'sleeveFar',(b,p)=>{
      b(cloth,0,-87,0,125,225,121,31);
      b(near?main:dark,0,-23,0,157,145,140,37);
      b(light,0,15,70,102,14,6,4);
      p(white,74,5,[-44,-22,0,-44,44,-22,44,-42,0,-65,-44,-42]);
      b(ink,0,-168,0,134,66,130,17);
    },near);
    const lower=part(style,body,'bracer',b=>{
      b(dark,0,-102,0,99,234,109,18);
      b(steel,0,-94,54,88,125,24,16);
      b(sand,0,-166,0,112,28,123,5);
    });
    const hand=part(style,gun,'glove',b=>{
      b(ink,0,0,0,122,107,93,23);
      b(steel,0,1,45,100,69,13,14);
      for(const x of [-30,0,30]) b(rubber,x,7,56,21,45,11,6);
    });
    hand.position.set(near ? .093:.47,near?-.091:-.054,.059);
    return {upper,lower,hand,near};
  }
  const arms=[arm(false),arm(true)];
  return bindPose({root,body,team,gun,head,torso,legs,arms,
    setLens: tint => glass.material.color.set(tint ?? lens)
  });
}
