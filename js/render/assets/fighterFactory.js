import {gadgetPose} from '../../shared/gadgetPose.js';
import {geometry} from './rigCore.js';
function gadgetMesh(style,id){
  const geo=geometry(b=>{
    const ink=0x132432,white=0xf2fbff;
    if(id==='stim'){
      b(white,-20,50,0,150,52,45,5);b(0x2ce698,-20,50,25,76,35,8);
      b(white,-126,50,0,60,10,12);b(ink,76,50,0,30,78,44);
    }else if(id==='armor_plate'){
      b(ink,0,55,0,176,190,42,12);b(0x539cd1,0,65,25,151,148,10,5);
      b(white,0,107,34,95,16,8);
    }else if(id==='ammo_pack'){
      b(0x555c35,0,46,0,220,144,78,7);
      for(const x of [-60,0,60])b(0xffc450,x,67,44,24,83,16,4);
    }else{
      b(ink,0,61,0,157,183,46,8);b(0x39eeed,0,82,27,113,76,10);
      b(ink,-54,182,0,17,86,16);b(white,29,15,28,34,17,11);
    }
  });
  const m=style.createMesh(geo,'operator',0xffffff,{outline:false,edges:false,texType:'operator'});
  m.name=id;m.position.z=.24;
  return m;
}
import {buildWeapon} from './weaponModels.js';
import {buildOperator} from './operatorModel.js';
import { buildPlayer } from './playerModel.js';

// 只接受本地代码显式注册的整角工厂。未知 ID 回到基础玩家。
const models=new Map([['player',buildPlayer]]);
export function registerPlayerModel(id,factory) {
  if(typeof id!=='string'||!id||id==='bot'||models.has(id)||typeof factory!=='function')
    throw new TypeError('无效或重复的角色工厂');
  models.set(id,factory);
}
export function modelFor(f) {
  if(f.isBot) return 'bot';
  return models.has(f.appearance?.model)?f.appearance.model:'player';
}
export function createRig(style,f) {
  const model=modelFor(f);
  const weapon=buildWeapon(style);
  weapon.equip(f);
  const rig=model==='bot'?buildOperator(style,f.team,weapon)
    :models.get(model)(style,f.team,weapon,f.appearance);
  weapon.position.x=0;
  rig.weapon=weapon;
  const update=rig.update,props=new Map();
  let prop;
  rig.update=(actor,dt,tint)=>{
    weapon.equip(actor);
    const profile=weapon.userData.profile;
    rig.gun.userData.weaponProfile=profile;
    if(model==='bot'){
      for(const {near,hand} of rig.arms)if(near)hand.position.y=profile.blade ? -.015 : -.091;else{
        hand.position.x=profile.grip/1000;hand.position.y=profile.y/1000;
      }
    }
    update.call(rig,actor,dt,tint);
    if(prop)prop.visible=false;
    const use=gadgetPose(actor);
    if(use?.w){
      if(!props.has(use.id)){
        const m=gadgetMesh(style,use.id);
        rig.arms.find(a=>!a.near).hand.add(m);
        props.set(use.id,m);
      }
      prop=props.get(use.id);prop.visible=true;
      prop.rotation.z=use.rotation-rig.gun.rotation.z;
      prop.scale.setScalar(use.w);
    }
  };
  rig.model=model;
  rig.source=f.appearance;
  return rig;
}
// 外观按不可变快照传入，避免逐帧遍历槽位。
export function syncAppearance(rig,f) {
  if(rig.source!==f.appearance){
    rig.setAppearance?.(f.appearance);
    rig.source=f.appearance;
  }
}
