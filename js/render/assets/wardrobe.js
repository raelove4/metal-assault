import {options,presets} from '../../config/outfits.js';
import {canEquip,itemId} from '../../shared/items.js';
export {options,presets};
export function normalizeLook(input) {
  const preset = canEquip(null,itemId('outfit',input?.preset))
    ? input.preset : 'field';
  const look={preset};
  for (const [slot] of Object.entries(options)) {
    const value=input?.[slot];
    look[slot]=canEquip(null,itemId('part',slot,value)) ? value : presets[preset][slot];
  }
  return Object.freeze(look);
}

// 更换整套服装时可保留玩家捏脸，面饰也跟随人物。
export function tryKit(preset,previous,keepIdentity){
 const base=normalizeLook({preset});
 if(!keepIdentity)return base;
 const current=normalizeLook(previous);
 const retained=['body','face','skin','hair','hairColor','mark'];
 return normalizeLook({...base,...Object.fromEntries(retained.map(k=>[k,current[k]]))});
}
