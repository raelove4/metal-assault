import { ATTACHMENT_SLOTS, getWeaponAttachments, WEAPONS_DB, ARMORS_DB } from '../../js/config/weapons.js';
import { throws } from '../../js/shared/tactical.js';
import { GADGETS_DB } from '../../js/config/perks.js';
import { GAMEPLAY_CONFIG } from '../../js/config/gameplay.js';
import { equipStage } from './infantry.js';

function checkPool(pool,db,excluded) {
  return Array.isArray(pool) && pool.length && new Set(pool).size===pool.length &&
    pool.every(id=>typeof id==='string' && id!==excluded && Object.hasOwn(db,id));
}
const countOK=(value,max)=>value===null || (Number.isSafeInteger(value)&&value>=0&&value<=max);
export function validateKitRules(r) {
  if (r.perksEnabled!==false || !Object.hasOwn(ARMORS_DB,r.armorId) ||
      !['primary','secondary'].includes(WEAPONS_DB[r.fallbackGun]?.slot) ||
      !checkPool(r.throwablePool,throws,'antiTank') || !checkPool(r.gadgetPool,GADGETS_DB,'repair') ||
      !countOK(r.grenadeCount,GAMEPLAY_CONFIG.grenade.maxCount) ||
      !r.gadgetPool.every(id=>countOK(r.gadgetCharges,GADGETS_DB[id].maxCharges)))
    throw Error('INVALID_ARMS_KIT');
}

function index(n,random){
  const i=Math.floor(random()*n);
  if(!(i>=0 && i<n))throw Error('INVALID_ARMS_DRAW');
  return i;
}
function draw(row,random){
  const id=row.weaponPool[index(row.weaponPool.length,random)];
  const parts={};
  if(row.randomAttachments && row.attachmentCount){
    const slots=ATTACHMENT_SLOTS.filter(s=>s.active).map(({key})=>({
      key, pool:getWeaponAttachments(id,key).filter(a=>a.id!=='none' && a.mods)
    })).filter(s=>s.pool.length);
    const count=Math.min(row.attachmentCount,slots.length);
    for(let i=0;i<count;i++){
      const [{key,pool}]=slots.splice(index(slots.length,random),1);
      parts[key]=pool[index(pool.length,random)].id;
    }
  }
  return {id,parts};
}

// 仅保留武器组合，弹药、投掷物和道具每生命重新创建。
export function issueLife(player,meta,p,r,stage,random){
  const choose=pool=>{
    try{return pool[index(pool.length,random)]}
    catch{return pool[0]}
  };
  const throwableId=choose(r.throwablePool), gadgetId=choose(r.gadgetPool);
  function apply({id,parts}){
    const primary=WEAPONS_DB[id].slot==='primary';
    const kit={
      primaryId:primary?id:null, primary2Id:null, secondaryId:primary?null:id,
      attachments:primary?{...parts}:{}, attachments2:{}, sideAttachments:primary?{}:{...parts},
      perks:{}, armorId:r.armorId, throwableId, gadgetId
    };
    equipStage(player,meta,kit,r);
  }
  if(stage!==null){
    try{
      const weapon=draw(r.stages[stage-r.initialStage],random);
      apply(weapon);
      p.weapon=weapon;
      return true;
    }catch(error){
      console.warn('ARMS_DRAW_FALLBACK',error.message);
    }
  }
  apply(p.weapon??{id:r.fallbackGun,parts:{}});
  return false;
}
