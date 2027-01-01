import {isMelee,meleeId} from '../../config/melee.js';
import {applyDesign} from './weaponDesign.js';
import {skinCatalog} from '../../config/weaponLevels.js';
import * as THREE from 'three';
import {WEAPON_ATTACHMENTS_DB,PART_FLAGS as flags} from '../../config/weapons.js';
import {geometry} from './rigCore.js';

// 武器局部坐标，握把与枪口均以同一原点定义，单位为模型单位的千分之一。
export const profiles={
  akm:{tip:965,grip:514,y:-46,mag:304},
  vector:{tip:668,grip:442,y:-85,mag:312},
  svd:{tip:1188,grip:515,y:-47,mag:296},
  m4a1:{tip:913.5,grip:470,y:-54,mag:290},
  mp5:{tip:694,grip:413,y:-46,mag:272},
  m870:{tip:1008,grip:514,y:-53,mag:230},
  lmg:{tip:1005,grip:523,y:-67,mag:302},
  awp:{tip:1234,grip:514,y:-43,mag:258},
  rpg:{tip:1060,grip:456,y:-100,mag:453},
  deagle:{tip:471,grip:138,y:-80,mag:87},
  g18:{tip:376,grip:135,y:-82,mag:84},
  hammer:{tip:820,grip:369,y:-14,mag:0},
  axe:{tip:662,grip:240,y:-12,mag:0},
  saber:{tip:996,grip:-74,y:-158,mag:0},
  baton:{tip:738,grip:-60,y:-148,mag:0},
  knife:{tip:484,grip:-56,y:-137,mag:0}
};
const ink=0x131b24;
const templates=new Map();
function drawModel(id,suppressed,laser,parts,variant,mod,skin){
  const design=skinCatalog(variant||id)[skin];
  const [dark,steel,edge,brass]=design.colors.map(c=>parseInt(c.slice(1),16));
  const tip=profiles[id].tip;
  return geometry((b,p)=>{
    // 侧视轮廓、金属切面和局部高光合并为一个顶点色网格。
    if(design.tag)applyDesign(b,p,variant||id,design,[dark,steel,edge,brass]);
    const panel=(x,y,w,h,color,r=7)=>{
      if(design.tag && w>150 && h>55)color=steel;
      b(ink,x,y,0,w,h,88,r);
      b(color,x,y,46,w-12,h-12,9,Math.max(0,r-4));
      if(h>36&&w>30)b(edge,x,y+h/2-10,52,w-26,6,3);
      if(h>60&&w>60)b(dark,x,y-h/2+12,52,w-24,11,3,4);
    };
    const rib=(x,y,n,dx,h,color=ink)=>{for(let i=0;i<n;i++)b(color,x+i*dx,y,55,10,h,5,2);};
    const optic=(x,y)=>{
      panel(x,y,106,72,dark,12);b(0x55d4da,x+29,y,54,18,37,5,3);
      b(ink,x,y-39,0,126,21,45);
    };
    const stock=(start,wood=false)=>{
      const rear=wood?0x985d36:dark;
      p(ink,0,75,[start,78,34,57,62,-35,-66,-55,start,-102]);
      p(rear,40,8,[start+16,62,21,44,32,-21,-62,-36,start+16,-81]);
      b(ink,start,-13,0,28,204,90,6);
      b(steel,start,-13,50,10,172,6,4);
      b(ink,start+54,-19,51,18,18,7,6);
      if(wood)b(0xe8ac69,start+96,36,49,138,11,4);
      else p(ink,48,6,[start+53,20,-47,12,-74,-10,start+53,-40]);
    };
    if(isMelee(id)&&id!=='knife'){
      const handle=id==='hammer'?740:id==='axe'?600:212;
      b(ink,(handle-80)/2,-12,0,handle+80,67,65,8);
      b(steel,(handle-80)/2,-3,34,handle+66,35,6,4);
      b(dark,53,-12,0,240,80,80,8);rib(-47,-12,9,25,66);
      for(const x of [-62,171])b(brass,x,-12,0,18,83,86,4);
      if(id==='hammer'){
        panel(716,-12,172,326,steel);
        for(const y of [-186,162]){
          b(ink,716,y,0,208,62,152,9);
          b(edge,716,y,78,194,20,4);
        }
        panel(716,-12,104,97,dark);rib(690,-12,3,25,56,brass);
        b(brass,449,-12,0,38,76,78,4);
      }else if(id==='axe'){
        p(ink,0,82,[469,99,603,107,662,-176,590,-221,366,-193,469,-87]);
        p(steel,44,8,[482,81,596,90,650,-166,582,-203,392,-185,481,-80]);
        p(0xe2eaf0,50,6,[425,-150,576,-171,646,-144,650,-166,582,-203,392,-185]);
        panel(538,-10,125,92,dark);rib(511,-8,3,24,53,brass);
      }else if(id==='saber'){
        p(ink,0,42,[191,28,814,28,996,95,878,-35,701,-64,191,-63]);
        p(0xa7bfca,24,8,[202,18,816,18,960,74,872,-24,691,-54,202,-53]);
        p(0xf2fbff,30,5,[207,-34,692,-34,870,-9,960,74,872,-24,691,-54,207,-53]);
        b(steel,479,0,32,495,10,4);panel(197,-12,33,199,brass);
      }else{
        b(ink,451,-12,0,538,77,75,8);
        b(steel,450,6,40,501,12,4);
        b(0x52cfc8,233,-12,0,28,84,83,4);
        b(dark,715,-12,0,46,92,84,9);
        b(ink,262,-89,0,56,144,52,9);rib(250,-93,2,23,96,steel);
      }
      return;
    }
    if(id==='knife'){
      p(ink,0,54,[142,36,391,44,484,21,385,-53,144,-72]);
      p(0x9cb6c5,30,10,[154,24,386,33,470,20,374,-40,154,-58]);
      p(0xe6f2f6,38,4,[171,-27,379,-17,470,20,374,-40,160,-58]);
      b(dark,263,3,40,163,13,4,4);
      b(ink,59,-13,0,215,89,73,12);rib(-22,-11,7,25,66,steel);
      panel(155,-12,33,168,brass,5);
      return;
    }
    p(ink,0,75,[56,17,161,0,111,-181,6,-172]);
    p(dark,42,6,[52,-69,129,-69,101,-164,26,-155]);
    for(let i=0;i<4;i++)b(ink,84-i*6,-86-i*18,49,54,7,5,2);
    if(id==='g18'||id==='deagle'){
      const silver=id==='deagle';
      panel((tip+9)/2,28,tip-9,119,silver?0xb3c6d3:steel,15);
      b(ink,127,-37,0,229,42,76,8);
      b(ink,182,-77,0,91,16,41);b(ink,223,-58,0,16,51,41);
      b(ink,tip-33,96,0,27,24,48);
      rib(42,29,4,17,72,dark);
      b(dark,233,32,55,103,42,7,7);
      b(brass,218,33,61,49,19,4);
      b(dark,329,27,59,66,9,4,3);
      b(steel,164,-52,45,14,34,6,4);
      b(ink,148,30,56,13,13,4,5);
      b(ink,46,93,0,51,20,40,4);
      if(silver)p(0xe8f5ff,55,4,[294,75,tip-22,75,tip-9,48,316,48]);
      else panel(67,-196,108,59,dark);
    }else if(id==='rpg'){
      p(ink,0,125,[-409,147,-221,91,-211,-60,-409,-118]);
      p(steel,68,7,[-388,122,-240,79,-240,-46,-388,-95]);
      panel(179,21,891,163,skin==='stock'?0x5c6439:steel,13);
      for(const x of [-241,-73,293,555])b(ink,x,21,0,36,187,127,6);
      b(0xeab445,505,21,58,27,140,6);
      rib(12,22,6,39,93,0x383e2a);
      b(0xccd29f,381,43,62,95,22,5);
      rib(347,42,5,15,12,dark);
      for(const x of [-241,-73,293,555])b(steel,x,28,68,14,148,7,5);
      p(dark,74,6,[-386,24,-243,21,-243,-30,-386,-75]);
      panel(456,-109,77,139,dark);
      optic(169,140);
      if(variant){
        const top=variant==='seeker',led=top?0xf9ba47:0x55ebde;
        panel(821,21,478,top?205:141,skin!=='stock'?steel:top?0x8b835c:0x3a5361,14);
        for(const x of [681,945])b(ink,x,21,67,37,top?222:164,21,6);
        b(led,822,22,68,143,29,12,5);
        panel(365,158,top?222:166,top?135:72,dark,12);
        b(led,414,155,70,21,top?86:45,8);
        if(top)panel(285,-95,111,98,steel);
        if(mod==='servo'){
          panel(786,134,214,75,dark);
          for(let i=0;i<5;i++)b(led,710+i*36,136,70,14,39,9);
        }
        if(mod==='brace'){panel(-63,-100,176,84,steel);panel(-119,-167,56,98,dark)}
        if(mod==='optic'){panel(399,251,315,68,steel);b(led,542,251,71,25,64,9)}
        if(mod==='pack'){panel(-46,-122,382,95,dark);for(const x of [-196,102])b(brass,x,-122,65,27,91,9)}
        return;
      }
      p(ink,0,109,[600,76,741,147,902,112,1060,21,902,-70,741,-105,600,-33]);
      p(0x85904a,60,10,[611,63,743,129,899,98,1039,21,895,-53,743,-87,611,-22]);
      p(0x454b2d,69,4,[614,20,1039,21,895,-53,743,-87,614,-22]);
      b(brass,764,21,76,31,205,5);
      if(parts&flags.fast_mag){
        b(ink,566,22,81,98,234,16,9);
        b(steel,566,22,92,72,208,9,5);
        b(brass,566,22,100,40,185,5,5);
      }
      return;
    }else if(id==='akm'){
      stock(-254,true);
      panel(178,15,378,135,dark,10);
      panel(196,87,280,34,steel);
      panel(650,21,550,41,dark);
      panel(502,12,314,106,0xad5731,13);
      panel(527,80,278,42,0xc07840);
      rib(401,16,6,39,35,0x713b27);
      panel(750,65,193,26,steel);
      panel(847,72,29,122,dark);
      panel(tip-41,21,82,61,steel);
      p(ink,0,74,[235,-39,347,-39,370,-145,427,-217,338,-268,270,-174]);
      p(steel,41,7,[249,-49,332,-49,357,-152,410,-212,344,-248,283,-163]);
      for(let i=0;i<3;i++)p(dark,48,6,[266+i*23,-63,277+i*23,-63,310+i*23,-156,353+i*23,-211,342+i*23,-218,299+i*23,-161]);
      panel(148,25,136,36,steel);
      b(brass,254,18,57,54,14,6);
      b(ink,183,-81,0,128,17,45);
    }else if(id==='vector'){
      // 折叠式框架托、下沉机匣和直弹匣。
      panel(-95,41,240,47,steel);
      panel(-95,-65,218,27,dark);
      panel(-200,-20,41,192,dark);
      panel(280,32,592,135,0xc0a879,14);
      panel(304,110,497,26,dark);
      rib(303,108,10,24,21,steel);
      optic(152,166);
      panel(312,-188,95,169,dark);
      rib(295,-215,3,18,80,steel);
      p(ink,0,99,[166,-14,503,-10,399,-160,227,-160]);
      p(0xa5906e,52,7,[183,-30,477,-26,387,-146,236,-146]);
      panel(318,-78,120,69,dark);
      b(0x4de2dc,318,-78,63,66,17,5);
      panel(181,33,140,46,dark);
      rib(425,40,5,26,67);
      panel(tip-49,21,98,76,dark);
      b(ink,174,-98,0,130,17,43);
    }else if(id==='svd'){
      // 镂空木托、长护木、低位短匣及长倍率镜。
      panel(-130,39,380,72,0x975333);
      panel(-289,-25,54,213,dark);
      panel(-128,-97,323,42,0x9f6239);
      panel(-159,85,190,48,dark);
      panel(197,19,411,129,steel);
      panel(294,-101,126,147,dark);
      rib(260,-110,4,22,91,steel);
      panel(743,21,720,39,dark);
      panel(578,11,370,99,0xb66839);
      rib(437,15,8,39,43,0x602e1c);
      panel(609,73,465,26,dark);
      panel(1052,56,27,113,dark);
      panel(tip-56,21,112,63,steel);
      rib(tip-85,21,4,19,38);
      for(const x of [124,296])panel(x,111,33,82,dark);
      panel(196,158,398,64,dark);
      panel(26,158,103,94,steel);
      panel(411,158,140,112,dark);
      b(0x62cdda,460,158,56,13,76,6);
      panel(197,208,67,45,steel);
      b(ink,163,-88,0,132,17,43);
      b(ink,197,25,55,153,44,8);
      b(brass,160,25,64,62,15,5);
    }else{
      const short=id==='mp5',heavy=id==='lmg',sniper=id==='awp',pump=id==='m870';
      stock(short?-142:sniper?-305:-228,pump);
      panel((tip+354)/2,21,tip-354,45,dark,4);
      if(pump){
        panel(578,-26,540,46,steel);
        panel(533,-30,283,95,0x9c6338,16);
        rib(433,-30,11,20,60,0x623921);
        b(0xe26037,945,53,0,31,23,28);
      }else if(sniper){
        panel(445,2,452,107,0x658058,13);
        panel(279,146,354,70,dark);
        panel(109,146,97,98,steel);
        panel(474,146,127,132,dark);
        b(0x49d4e4,516,145,58,21,95,8);
        for(const x of [190,360])b(ink,x,107,0,31,96,99);
        b(ink,287,198,0,59,47,74,7);
        panel(265,-89,128,113,steel);
        panel(tip-69,21,138,79,dark);
        rib(tip-110,21,4,24,47);
      }else if(short){
        panel(430,16,196,119,0x344957,19);
        rib(392,23,5,24,48);
        p(ink,0,63,[219,-19,314,-19,323,-163,375,-265,283,-297,233,-188]);
        p(steel,39,6,[242,-63,291,-63,307,-171,348,-254,299,-271,249,-180]);
        panel(562,50,30,139,dark);
        panel(657,21,74,73,dark);
      }else if(heavy){
        panel(516,5,337,151,0x877c51,15);
        rib(432,25,9,27,48);
        panel(309,-145,231,217,0x667148,20);
        b(0x343f27,310,-150,56,187,86,5,9);
        rib(259,-153,4,34,48,0x879159);
        panel(359,125,223,29,steel,5);
        for(const x of [267,452])b(ink,x,86,0,23,83,57);
        p(ink,0,49,[588,-48,626,-40,833,-157,787,-161]);
        panel(957,21,96,75,dark);
      }else{
        panel(521,12,340,125,0x516878,9);
        rib(425,27,8,33,44);
        b(ink,502,83,0,376,20,91);
        panel(290,-140,112,205,dark);
        rib(265,-140,3,24,144,steel);
        optic(161,121);
        panel(720,56,31,121,dark);
        panel(tip-54,21,108,78,dark);
        rib(tip-81,21,3,23,42);
      }
      panel(183,12,390,heavy?181:140,sniper?0x556b49:short?dark:heavy?0x6c6446:steel,14);
      b(ink,208,25,57,143,44,7,6);
      b(edge,182,26,64,78,23,5,4);
      b(ink,52,27,55,24,24,8,6);
      b(steel,53,26,63,10,10,4,4);
      b(ink,168,-34,56,97,14,5,5);
      b(edge,139,-34,61,20,7,3,2);
      for(const x of [326,353])b(dark,x,21,60,11,24,4,4);
      if(!pump){
        b(ink,172,-98,0,108,17,55,5);b(ink,223,-78,0,16,50,50,3);
        b(steel,167,-66,32,13,38,7,3);
      }
      if(id==='m4a1'){
        b(0xd9ac5c,302,-25,60,53,16,6,4);
        rib(405,87,11,25,19,dark);
        b(ink,292,-214,60,112,19,7,5);
      }
      if(sniper){
        b(ink,127,27,68,32,32,8,10);
        b(steel,129,28,76,16,16,5,6);
        rib(571,5,5,18,32,dark);
        b(dark,796,21,9,44,62,76,6);
        b(steel,269,-94,56,62,13,4,4);
      }
      if(short){
        b(ink,305,-253,56,76,13,4,4);b(0xc54a43,94,24,58,23,13,6,4);
        b(ink,98,99,0,76,46,52,12);
      }
      if(heavy)rib(260,-49,5,23,68,brass);
      if(pump)rib(25,4,4,24,65,0xd08948);
    }
    const pistol=id==='deagle'||id==='g18';
    if((parts&flags.comp)&&!suppressed){
      const x=tip+43;
      panel(x,21,116,98,steel,8);
      rib(x-34,21,3,30,63);
      b(brass,x-46,21,60,7,75,4);
    }
    if(parts&flags.grip){
      panel(551,-76,121,46,dark);
      panel(551,-155,80,145,steel,9);
      for(let i=0;i<4;i++)b(ink,551,-112-i*24,64,72,10,6);
    }
    if(parts&(flags.fast_mag|flags.ext_mag)){
      const ext=!!(parts&flags.ext_mag);
      const [x,y,width]=({akm:[377,-235,99],vector:[312,-266,93],svd:[294,-166,124],mp5:[329,-274,100],lmg:[307,-235,212],awp:[265,-132,125],
        g18:[65,-207,102],deagle:[59,-164,105]})[id]||[291,-230,110];
      if(id==='m870'){
        b(steel,879,-31,60,137,39,30,8);
        b(brass,929,-31,80,17,37,8);
      }else{
        const height=ext?93:48;
        b(ink,x,y-height/2+14,62,width+14,height,34,7);
        b(ext?steel:0xb58243,x,y-height/2+14,82,width,height-10,9,5);
        b(ext?0x98b3c9:brass,x,y-height+28,91,width-9,10,4);
        if(!ext)b(ink,x,y-9,94,width*.52,17,5,4);
      }
    }
    if(parts&(flags.ap_rounds|flags.breaker|flags.compact|flags.match_grade)){
      const tipColor=parts&flags.breaker?0xffca52:parts&flags.compact?0x5eefd5:parts&flags.match_grade?0x93bfff:0xff7954;
      const x=pistol?265:186;
      b(ink,x,26,93,100,40,6,5);
      for(let i=0;i<3;i++)b(tipColor,x-27+27*i,26,100,15,24,6,3);
    }
    if(suppressed){
      panel(tip+76,21,166,84,dark,10);rib(tip+22,21,3,16,63,steel);
    }
    if(laser){
      panel(551,-61,108,59,dark);
      b(0x71ffbf,591,-61,57,19,33,5,3);
    }
  });
}

// 每个持有者只挂当前武器。模板按有限的武器和配件组合缓存，换枪释放旧网格。
const supports=part=>new Set(Object.entries(WEAPON_ATTACHMENTS_DB)
  .filter(([,pool])=>Object.values(pool).flat().some(a=>a.id===part)).map(([id])=>id));
const silencers=supports('suppressor'),lasers=supports('laser');
const masks=Object.fromEntries(Object.entries(WEAPON_ATTACHMENTS_DB).map(([id,pool])=>[
  id,Object.values(pool).flat().reduce((n,a)=>n|(flags[a.id]||0),0)
]));
export function buildWeapon(style){
  const container=new THREE.Group();
  container.name='loadoutWeapon';
  let previous;
  container.equip=f=>{
    const w=f.meleeSlashTimer>0?{id:meleeId(f.meleeId??f.weapons?.[3]?.id??f.weapon?.id)}:f.weapon;
    const id=Object.hasOwn(profiles,w?.id)?w.id:'m4a1';
    const suppressed=silencers.has(id)&&
      !!(f.isRemote?f.motionFlags&64:w?.silentRadar);
    const laser=lasers.has(id)&&!!(f.isRemote?f.hasLaser:w?.hasLaser);
    let parts=(f.isRemote?f.visualParts:w?.visualParts)&masks[id];
    if(suppressed)parts&=~flags.comp;
    if(laser)parts&=~flags.grip;
    if(parts&flags.ext_mag)parts&=~flags.fast_mag;
    const variant=id==='rpg'&&['beam','seeker'].includes(w.variant)?w.variant:'';
    const mod=variant&&['servo','brace','optic','pack'].includes(w.launcherMod)?w.launcherMod:'';
    const skin=Object.hasOwn(skinCatalog(variant||id),w?.gunSkin)?w.gunSkin:'stock';
    const key=skin+'/'+mod+id+Number(suppressed)+Number(laser)+'/'+parts+variant;
    if(key===previous)return;
    if(!templates.has(key)){
      if(templates.size>=96){
        const oldest=templates.keys().next().value;
        templates.get(oldest).dispose();
        templates.delete(oldest);
      }
      templates.set(key,drawModel(id,suppressed,laser,parts,variant,mod,skin));
    }
    const mesh=style.createMesh(templates.get(key).clone(),'heldWeapon',0xffffff,
      {texType:'operator',outline:false,edges:false});
    mesh.castShadow=true;mesh.name=id;
    const old=container.children[0];
    if(old){container.remove(old);style.releaseTree(old);}
    container.add(mesh);
    const profile=profiles[id];
    container.userData.profile={...profile,id,tip:(profile.tip+(suppressed?159:parts&flags.comp?101:0))/1000,
      short:id==='deagle'||id==='g18',blade:isMelee(id),suppressed,laser,parts};
    previous=key;
  };
  return container;
}
