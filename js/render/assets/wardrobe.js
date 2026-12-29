import {options,presets} from '../../config/outfits.js';
import {item,canEquip,itemId} from '../../shared/items.js';
export {options,presets};
export function normalizeLook(input) {
  const preset = item(itemId('outfit',input?.preset))
    ? input.preset : 'field';
  const look={preset};
  for (const [slot] of Object.entries(options)) {
    const value=input?.[slot];
    look[slot]=item(itemId('part',slot,value)) ? value : presets[preset][slot];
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

export function allowedLook(input,profile){
 const look=normalizeLook(input);
 const preset=canEquip(profile,itemId('outfit',look.preset))?look.preset:'field';
 const safe={preset};
 for(const slot of Object.keys(options))safe[slot]=canEquip(profile,itemId('part',slot,look[slot]))?look[slot]:presets[preset][slot];
 return normalizeLook(safe);
}
