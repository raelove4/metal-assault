import {canEquip,itemId} from './items.js';

// 战报保留所有来源。军备与热点要求首次认证和结算前的永久授权同时成立。
// 未携带快照的历史待结算记录不推断当时持有情况。
export function tracksGun(profile,record,id){
  if(!['arms_race','hardpoint'].includes(record.mode))return true;
  return !record.offline&&!record.forfeit&&Array.isArray(record.careerGuns)&&
    record.careerGuns.includes(id)&&canEquip(profile,itemId('weapon',id));
}

export function uncredited(profile,record){
  if(!['arms_race','hardpoint'].includes(record.mode))return {};
  return {uncreditedGuns:Object.keys(record.gunStats||{}).filter(id=>!tracksGun(profile,record,id))};
}

// 旧战报无资格标识时仅列出来源，不倒推历史授权。
export function gunLines(record,db){
  if(!['arms_race','hardpoint'].includes(record.mode))return [];
  const skipped=record.summary?.uncreditedGuns??record.uncreditedGuns;
  return Object.entries(record.gunStats||{}).filter(([id,row])=>
    Object.hasOwn(db,id)&&row?.kills>0).map(([id,row])=>
    db[id].short+' × '+row.kills+(skipped?.includes(id)?'（仅记战绩）':''));
}
