import {uniforms} from '../../config/collection.js';
import { assemblePortrait, skinPalette } from './portrait.js';
import * as THREE from 'three';
import { geometry } from './rigCore.js';
import {bindPlayerMotion} from './playerMotion.js';
import { normalizeLook } from './wardrobe.js';

const clothTones={
 ...Object.fromEntries(Object.entries(uniforms).map(([k,v])=>[k,v.colors])),
 dune:[0xc19c67,0x85603e,0xead098],
 polar:[0xd5e2e7,0x74869a,0xf7fafb],
 navy:[0x304b63,0x192b40,0x597999]
};
const ink=0x211d20, olive=0x666a3c, dark=0x393c29, leather=0x65432d, brass=0xd6a64d;
// 先建立永久挂点。换装仅替换挂点下的网格，保持握点、动作相位和枪口不变。
export function buildPlayer(style,team,rifle,initial) {
  function joint(parent,name) {
    const g=new THREE.Group();
    g.name=name;
    parent.add(g);
    return g;
  }
  const root=new THREE.Group(), body=joint(root,'facing');
  const gun=joint(body,'weapon'), torso=joint(body,'torso'), head=joint(body,'head');
  gun.add(rifle);
  rifle.position.x=.14;
  const legs=[-1,1].map(side=>({
    side,thigh:joint(body,'thigh'),shin:joint(body,'shin'),boot:joint(body,'boot')
  }));
  const arms=[false,true].map(near=>{
    const hand=joint(gun,'hand');
    hand.position.set(near ? .093 : .47,near ? -.091 : -.054,near ? .104 : .059);
    return {near,hand,upper:joint(body,'upper'),lower:joint(body,'lower')};
  });
  const slots=new Map();
  let look, lens, tint;
  const setLens=color=>{
    tint=color;
    if(lens){
      const tone=color??(look.eyewear==='amber'?0xffaa27:look.eyewear==='ice'?0x75ddf2:0x608595);
      const edge={'#ffae33':'#b95219','#9deaff':'#367bfc','#40ffb6':'#026369'}[tone];
      const m=lens.material;
      if(m.userData.tint===tone)return;
      m.userData.tint=tone;
      if(edge){
        const pos=lens.geometry.attributes.position;
        const values=new Float32Array(pos.count*3);
        const c=new THREE.Color(),a=new THREE.Color(edge),b=new THREE.Color(tone);
        lens.geometry.computeBoundingBox();
        const {min,max}=lens.geometry.boundingBox;
        for(let i=0;i<pos.count;i++)c.copy(a).lerp(b,(pos.getY(i)-min.y)/(max.y-min.y||1)).toArray(values,i*3);
        lens.geometry.setAttribute('color',new THREE.BufferAttribute(values,3));
      }
      m.vertexColors=!!edge;m.color.set(edge?0xffffff:tone);m.needsUpdate=true;
    }
  };
  // 每个部位显式声明依赖。同一插槽可在多个关节上挂载，例如左右裤腿。
  function mount(key,deps,draw) {
    const previous=slots.get(key);
    const signature=deps.map(k=>look[k]).join('/');
    if(previous?.signature===signature) return;
    if(previous) for(const mesh of previous.meshes) {
      mesh.removeFromParent();
      style.releaseTree(mesh);
    }
    const meshes=[];
    slots.set(key,{signature,meshes});
    function add(parent,shape,outline=false,glass=false) {
      const geo=geometry(shape,outline);
      const mesh=glass ? new THREE.Mesh(geo,new THREE.MeshBasicMaterial())
        : style.createMesh(geo,'operator',0xffffff,{outline,edges:false,texType:'operator'});
      mesh.castShadow=!glass;
      if(glass) lens=mesh;
      mesh.name=key;
      parent.add(mesh);
      meshes.push(mesh);
      return mesh;
    }
    draw(add);
  }
  function apply(input) {
    look=normalizeLook(input);
    const [skin,shade,highlight]=skinPalette[look.skin];
    const lean=look.body==='lean', jacket=look.shirt!=='tank';
    const uniform=clothTones[look.shirt];
    // 仅改变造型截面，不改变关节长度、枪口或碰撞箱。
    torso.scale.set(lean ? .88 : 1,1,lean ? .88 : 1);
    for(const {upper,lower,hand} of arms) {
      upper.scale.x=lower.scale.x=lean ? .81 : 1;
      hand.scale.setScalar(lean ? .87 : .96);
    }
    for(const {thigh,shin,boot} of legs){
      thigh.scale.x=shin.scale.x=lean ? .86 : 1;
      boot.scale.x=lean ? .88 : 1;
    }
    head.scale.setScalar(lean ? 1.035 : 1.025);
    mount('body',['skin'],add=>{
      add(torso,(b,p)=>{
        p(skin,0,144,[-93,98,-52,248,40,248,48,164,75,96]);
        p(shade,75,4,[-52,244,38,242,42,181,-70,149]);
      });
      for(const {upper,lower} of arms) {
        add(upper,(b,p)=>{
          p(skin,0,118,[-63,-42,-48,11,-12,34,33,22,63,-19,58,-90,39,-134,45,-186,9,-209,-46,-193,-63,-121],6);
          p(shade,68,3,[-62,-91,-34,-156,13,-164,43,-134,25,-180,-32,-197,-57,-150]);
          p(highlight,69,3,[-49,-11,-15,27,29,16,48,-15,6,4]);
        },true);
        add(lower,(b,p)=>{
          p(skin,0,106,[-52,9,-14,28,39,10,57,-45,38,-165,-38,-165,-57,-65],6);
          p(shade,62,4,[-55,-37,-17,-102,-8,-71,12,-156,-36,-160]);
          p(highlight,63,4,[16,5,46,-32,37,-85,28,-36]);
        },true);
      }
    });
    assemblePortrait(mount,head,look);
    if(look.eyewear==='none') lens=null;
    mount('shirt',['shirt'],add=>{
      const [olive,dark,light]=uniform||[0x666a3c,0x393c29,0x85844e];
      add(torso,(b,p)=>{
        p(olive,0,226,[-131,62,-99,141,-34,159,79,125,129,50,111,4,85,-64,101,-121,-106,-121,-95,-62],8);
        p(dark,125,6,[-123,68,-76,82,-30,-26,53,-55,14,-65,90,-92,-95,-109]);
        p(light,126,4,[62,101,115,52,96,21,81,53,20,86]);
        if(jacket){
          p(ink,0,247,[-132,198,110,162,83,83,-90,85]);
          p(olive,128,4,[-117,179,94,155,37,146,-75,120]);
        }
        b(leather,0,-104,0,221,44,249,7);
      },true);
      if(uniform)for(const {lower,upper} of arms){
        add(lower,(b,p)=>{
          b(olive,0,-69,0,125,185,133,30);
          p(dark,72,4,[-58,0,11,7,33,-26,-9,-18,-20,-40,-56,-34]);
          p(light,73,5,[58,-59,45,-39,-18,-55,2,-81,26,-71]);
          b(dark,0,-128,2,118,44,142,9);
          b(light,16,-130,77,51,10,6);
        });
        add(upper,(b,p)=>{
          p(light,77,4,[-49,24,4,46,54,21,5,30,-6,18]);
          b(dark,17,-102,77,50,25,5,4);
          b(light,19,-101,81,27,8,3);
        });
      }
      if(jacket) for(const {upper} of arms) add(upper,(b,p)=>{
        b(olive,0,-62,0,148,226,140,40);
        if(look.shirt==='specter'||look.shirt==='cinder'){
          b(dark,0,18,0,171,70,181,18);
          b(light,0,25,94,103,12,8,4);
        }
        p(dark,78,5,[-75,-83,59,-96,19,-91,70,-117,-55,-145]);
        b(dark,0,-150,0,162,47,153,16);
        b(uniform?light:0x8b895a,0,-144,81,138,23,5,8);
      });
    });
    mount('team',[],add=>{
      for(const {upper} of arms) add(upper,(b,p)=>{
        b(ink,0,-51,0,156,66,162,9);
        b(team==='blue'?0x247aff:0xff4237,0,-51,0,157,54,167,7);
        p(team==='blue'?0x6fc3ff:0xff9873,86,3,[7,-24,64,-24,76,-33,-18,-33]);
      });
    });
    mount('vest',['vest'],add=>{
      if(look.vest==='none') return;
      add(torso,(b,p)=>{
        if(uniforms[look.vest]){
          const [base,low,hi]=uniforms[look.vest].colors;
          const heavy=look.vest==='cinder';
          b(low,3,0,0,260,201,heavy?312:272,23);
          p(base,161,9,[-118,80,70,94,127,34,94,-80,15,-97,-109,-62]);
          for(const x of [-75,-15,45]){b(low,x,-33,174,53,85,11,6);b(hi,x,-13,182,38,7,5)}
          if(look.vest==='specter')p(hi,179,4,[-94,50,-8,23,98,58,6,1]);
          if(heavy)b(hi,98,29,184,29,54,7);
          return;
        }
        if(look.vest==='plate'){
          b(0x243037,5,2,0,264,201,266,32);
          p(0x49585a,140,6,[-91,84,86,87,123,38,105,-69,-98,-71,-113,39]);
          for(const y of [-36,0,36])b(0x253338,0,y,149,184,17,8,3);
          for(const x of [54,109])b(0x657067,x,-36,157,46,95,14,6);
          b(brass,-41,61,152,51,9,5);
          return;
        }
        const sling=look.vest==='sling';
        p(sling?leather:dark,133,20,[53,124,93,123,-82,-101,-117,-95]);
        const x=sling?-105:94;
        b(sling?leather:dark,x,-67,41,122,149,233,20);
        b(sling?0x905e39:olive,x,-37,161,112,67,15,14);
        b(brass,x,-53,172,17,17,7,5);
      });
    });
    mount('pack',['pack'],add=>{
      if(look.pack==='none') return;
      add(torso,b=>{
        if(uniforms[look.pack]||look.pack==='ammoBag'){
          const [base,low,hi]=uniforms[look.pack]?.colors||[0x756444,0x312d2a,0xffb24d];
          const slim=look.pack==='shade';
          b(low,-169,6,0,slim?98:154,slim?163:231,218,24);
          b(base,-173,14,118,slim?84:122,slim?124:182,23,15);
          if(look.pack==='specter'){
            for(const x of [-210,-172,-134])b(hi,x,4,135,16,125,6,6);
          }else if(look.pack==='ammoBag'){
            for(const x of [-216,-186,-156,-126]){b(low,x,-22,138,22,89,15);b(hi,x,25,142,18,20,8)}
          }else for(const y of [-36,31])b(low,-168,y,133,slim?93:146,22,11,5);
          if(look.pack==='cinder')b(hi,-235,0,0,35,197,155,6);
          return;
        }
        if(['medic','drypack'].includes(look.pack)){
          const rescue=look.pack==='medic';
          b(rescue?0xbecdd3:0x1d3446,-176,8,0,157,236,222,28);
          b(rescue?0x708194:0x375f70,-178,91,0,166,54,234,14);
          b(rescue?0xf4f4e7:0x192630,-195,-19,116,96,120,16,14);
          if(rescue){
            b(0xce4337,-195,-19,129,67,22,5);
            b(0xce4337,-195,-19,129,22,68,5);
          }else for(const y of [-64,-32,0,32])b(0x619da6,-194,y,128,72,8,5);
          return;
        }
        const radio=look.pack==='radio';
        b(radio?0x394451:olive,-171,9,0,126,219,227,22);
        b(dark,-176,17,0,134,48,236);
        if(radio) b(ink,-204,174,50,12,167,12);
        else b(leather,-190,105,0,145,65,244,17);
      },true);
    });
    mount('gloves',['gloves','skin'],add=>{
      for(const {hand} of arms) add(hand,b=>{
        b(look.gloves==='tan'?leather:ink,0,0,0,111,98,104,24);
        b(look.gloves==='tan'?0xb68154:0x514544,-3,-26,53,79,21,4,8);
        if(uniforms[look.gloves]){
          const [base,,hi]=uniforms[look.gloves].colors;
          b(base,0,5,58,94,63,12,11);for(const x of [-24,0,24])b(hi,x,18,66,11,17,5);return;
        }
        if(look.gloves==='sealed'){
          b(0x3c5665,1,6,56,88,59,12,14);
          for(const x of [-26,0,26])b(0x98acb1,x,14,65,18,25,6,5);
          return;
        }
        for(const x of [-27,0,27]) b(skin,x,12,55,21,34,10,6);
      });
    });
    mount('pants',['pants'],add=>{
      const sand=look.pants==='sand';
      const fabric=clothTones[look.pants];
      const [color,fold,trim]=fabric||(sand?[0xd4aa70,0x96643b,0xe6bd85]:[olive,dark,0x818253]);
      for(const {thigh,shin,side} of legs){
        const cloth=side===1?color:fabric?fold:(sand?0xa97e52:0x4d522e);
        add(thigh,(b,p)=>{
          p(cloth,0,132,[-71,-6,-36,18,55,11,67,-54,71,-124,53,-183,60,-207,-52,-207,-70,-151,-60,-133,-77,-68],6);
          p(fold,76,5,[-65,-125,-21,-149,50,-115,8,-163,54,-181,-60,-178]);
          b(fold,-20,-67,78,105,93,9,9);
          b(cloth,-20,-69,85,94,74,6,6);
          p(fold,91,4,[-71,-25,29,-25,25,-50,-15,-66,-70,-48]);
          p(trim,95,4,[-71,-24,29,-24,26,-41,-15,-54,-69,-43]);
        },true);
        add(shin,(b,p)=>{
          p(cloth,0,132,[-62,15,57,14,70,-53,53,-78,66,-103,37,-148,-51,-140,-67,-89,-48,-61,-68,-40]);
          if(fabric){
            p(trim,68,3,[-53,-29,-3,-38,3,-24,45,-45,6,-71,-42,-56]);
            b(fold,0,-109,0,109,27,142,6);
          }
          p(fold,70,4,[-65,-88,0,-61,-26,-93,55,-82,34,-125,-44,-118]);
        },true);
      }
    });
    mount('knees',['knees'],add=>{
      if(uniforms[look.knees])for(const {shin} of legs)add(shin,b=>{
        const [base,low,hi]=uniforms[look.knees].colors;
        b(low,23,-19,0,134,146,150,21);b(base,26,-10,83,118,100,16,13);
        for(const y of [-27,7])b(hi,35,y,95,76,9,4);
      });
      if(look.knees==='shell')for(const {shin} of legs)add(shin,b=>{
        b(ink,16,-8,0,127,119,150,22);
        for(const y of [-39,0,34])b(0x9aafb9,28,y,81,109,29,13,9);
      });
      if(look.knees==='guard') for(const {shin} of legs) add(shin,b=>{
        b(ink,30,-12,0,114,110,154,23);
        b(0x494342,36,-9,79,91,85,9,18);
        b(0x77685b,37,22,86,48,8,4,3);
      });
    });
    mount('boots',['boots'],add=>{
      for(const {boot} of legs) add(boot,(b,p)=>{
        p(look.boots==='snow'?0xa7b8c0:look.boots==='brown'?leather:0x393237,0,142,[-71,0,-68,139,48,139,61,73,121,52,129,0]);
        b(ink,26,15,0,216,30,156,9);
        b(ink,-11,124,0,139,21,151,7);
        const trim=look.boots==='snow'?0xf5f4ed:look.boots==='brown'?0x99613e:0x5c5150;
        p(trim,76,3,[49,52,89,58,119,46,123,31,88,41]);
        for(const y of [61,84,107]){
          p(ink,78,3,[-12,y,52,y-14,52,y-4,-12,y+11]);
          p(trim,82,3,[-12,y-6,50,y+8,50,y+14,-12,y]);
        }
      },true);
    });
    setLens(tint);
    return look;
  }
  apply(initial);
  const pose=bindPlayerMotion({root,body,gun,head,torso,legs,arms,team,setLens});
  Object.defineProperty(pose,"look",{enumerable:true,get:()=>look});
  return Object.assign(pose,{slots,weapon:rifle,setAppearance:apply,
    equip(changes){return apply({...look,...changes,preset:look.preset});}});
}
