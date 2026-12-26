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
  const update=rig.update;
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
