export * from './rankData.js';
import {itemId,canEquip} from '../shared/items.js';
export function canUseAvatar(id,level=1,book){
 return canEquip({level,rewardBook:book},itemId('avatar',id));
}
