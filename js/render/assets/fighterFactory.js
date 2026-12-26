import { createTacticalFighter, buildModularRifle } from './primitiveFactory.js';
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
  const rig=model==='bot'?createTacticalFighter(style,f.team)
    :models.get(model)(style,f.team,buildModularRifle(style),f.appearance);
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
