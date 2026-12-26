import * as THREE from 'three';
import { geometry, bindPose } from './rigCore.js';
import { normalizeLook } from './wardrobe.js';

const ink=0x211d20, olive=0x666a3c, dark=0x393c29, leather=0x65432d, brass=0xd6a64d;
const tones={honey:0xf7af6b,ivory:0xffca99,umber:0xa96743};
const hairColors={black:0x292328,chestnut:0x844533,silver:0xbac0c6};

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
    if(lens) lens.material.color.set(color ?? (look.eyewear==='amber'?0xffaa27:0x608595));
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
      const geo=geometry(shape);
      const mesh=glass ? new THREE.Mesh(geo,new THREE.MeshBasicMaterial())
        : style.createMesh(geo,'operator',0xffffff,{outline,edges:false,texType:'operator'});
      mesh.castShadow=!glass;
      mesh.name=key;
      parent.add(mesh);
      meshes.push(mesh);
      return mesh;
    }
    draw(add);
  }
  function apply(input) {
    look=normalizeLook(input);
    const skin=tones[look.skin], hair=hairColors[look.hairColor];
    const lean=look.body==='lean', jacket=look.shirt==='jacket';
    torso.scale.set(lean ? .85:1,1,lean ? .88:1);
    for(const {upper,lower} of arms) {
      upper.scale.x=lower.scale.x=lean ? .84:1;
    }
    head.scale.setScalar(1.02);
    mount('body',['skin'],add=>{
      add(torso,b=>b(skin,14,149,0,121,128,154,23));
      for(const {upper,lower} of arms) {
        add(upper,b=>b(skin,0,-78,0,134,231,129,46),true);
        add(lower,(b,p)=>p(skin,0,106,[-58,-8,-32,16,44,12,60,-60,36,-161,-40,-161],6));
      }
    });
    mount('face',['skin','face'],add=>{
      const sharp=look.face==='sharp';
      add(head,(b,p)=>{
        p(skin,0,225,[-114,68,50,107,125,50,133,-23,159,-48,135,-57,
          124,-107,sharp?76:45,-133,-67,-96,-118,-11],7);
      },true);
      add(head,(b,p)=>{
        b(skin,-18,-38,136,55,61,20,18);
        b(0xbd704b,-20,-39,149,19,29,8,7);
        p(0xfff4dd,126,6,[49,1,115,-9,107,-41,73,-37]);
        b(ink,97,-22,133,20,34,6,7);
        b(0xffffff,100,-16,139,7,8,4);
        p(ink,140,5,[37,22,119,-1,119,-12,58,-1]);
        if(sharp) b(ink,109,-80,126,33,6,6);
        else p(ink,126,5,[65,-64,122,-78,98,-88,78,-81]);
      });
    });
    mount('mark',['mark'],add=>{
      if(look.mark==='none') return;
      add(head,(b,p)=>{
        if(look.mark==='tape') p(0xffdfa2,149,6,[13,-76,42,-48,58,-62,28,-93]);
        else for(const y of [-52,-76]) p(dark,149,6,[9,y,61,y-9,55,y-21,5,y-13]);
      });
    });
    mount('hair',['hair','hairColor','hat'],add=>{
      const long=look.hair==='bob', bare=look.hat==='none';
      add(head,(b,p)=>{
        const crown=bare && look.hair==='spike'
          ? [-166,91,-92,96,-131,151,-35,127,-31,184,36,138,109,168,96,127,155,137,125,80,168,67]
          : [-125,89,-49,122,70,119,124,71];
        const tail=long ? [-50,-131,-99,-98,-160,-139,-140,-78,-213,-102,-166,-41,-199,-49]
          : [-47,-66,-94,-96,-94,-66,-151,-72,-122,-19,-166,-31];
        p(hair,0,254,[-147,34,...crown,148,30,105,49,65,11,71,40,7,-25,-9,14,...tail],4);
      },true);
    });
    mount('hat',['hat'],add=>{
      if(look.hat==='none') return;
      add(head,(b,p)=>{
        if(look.hat==='beret'){
          p(0xa63931,0,299,[-175,14,-186,61,-125,116,17,167,98,151,144,89,52,70,-97,11],6);
          b(brass,72,110,158,43,24,10,4);
        }else{
          p(olive,0,289,[-144,31,-128,124,-44,149,117,123,130,64,205,47,205,30],5);
          b(dark,128,42,0,156,17,303);
        }
      },true);
    });
    mount('eyewear',['eyewear','hat'],add=>{
      lens=null;
      if(look.eyewear==='none') return;
      const y=look.hat==='none'?82:-16;
      add(head,b=>{
        b(ink,-33,y,0,244,25,317);
        b(ink,96,y,0,136,78,327,21);
      });
      lens=add(head,b=>b(0xffffff,97,y,0,109,55,337,18),false,true);
      add(head,(_,p)=>p(0xfff6cc,172,3,[58,y-16,85,y+20,102,y+20,76,y-16]));
    });
    mount('shirt',['shirt'],add=>{
      add(torso,(b,p)=>{
        p(olive,0,226,[-113,118,94,123,128,45,88,-123,-98,-124,-133,49],9);
        if(jacket) p(dark,0,247,[-136,178,111,159,83,83,-90,85]);
        b(leather,0,-104,0,221,44,249,7);
      },true);
      if(jacket) for(const {upper} of arms) add(upper,b=>{
        b(olive,0,-62,0,148,226,140,40);
        b(dark,0,-150,0,162,47,153,16);
      });
    });
    mount('team',[],add=>{
      for(const {upper} of arms) add(upper,b=>b(team==='blue'?0x2386ff:0xff4237,0,-54,0,154,62,155,8));
    });
    mount('vest',['vest'],add=>{
      if(look.vest==='none') return;
      add(torso,(b,p)=>{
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
        const radio=look.pack==='radio';
        b(radio?0x394451:olive,-171,9,0,126,219,227,22);
        b(dark,-176,17,0,134,48,236);
        if(radio) b(ink,-204,174,50,12,167,12);
        else b(leather,-190,105,0,145,65,244,17);
      },true);
    });
    mount('gloves',['gloves','skin'],add=>{
      for(const {hand} of arms) add(hand,b=>{
        b(look.gloves==='tan'?leather:ink,0,0,0,116,102,104,19);
        for(const x of [-27,0,27]) b(skin,x,12,55,21,34,10,6);
      });
    });
    mount('pants',['pants'],add=>{
      const color=look.pants==='sand'?0xc6995e:olive;
      for(const {thigh,shin} of legs){
        add(thigh,b=>{
          b(color,0,-89,0,150,221,143,27);
          b(look.pants==='sand'?0xaa7949:dark,-11,-65,74,105,85,16,9);
        },true);
        add(shin,b=>b(color,0,-65,0,133,174,134,21));
      }
    });
    mount('knees',['knees'],add=>{
      if(look.knees==='guard') for(const {shin} of legs) add(shin,b=>{
        b(ink,30,-12,0,114,110,154,23);
        b(0x494342,36,-9,79,91,85,9,18);
      });
    });
    mount('boots',['boots'],add=>{
      for(const {boot} of legs) add(boot,(b,p)=>{
        p(look.boots==='brown'?leather:0x393237,0,142,[-71,0,-68,139,48,139,61,73,121,52,129,0]);
        b(ink,26,15,0,216,30,156,9);
        for(const y of [69,95,121]) b(ink,31,y,74,54,11,7);
      });
    });
    setLens(tint);
    return look;
  }
  apply(initial);
  const pose=bindPose({root,body,gun,head,torso,legs,arms,team,setLens});
  return {...pose,slots,weapon:rifle,get look(){return look;},setAppearance:apply,
    equip(changes){return apply({...look,...changes,preset:look.preset});}};
}
