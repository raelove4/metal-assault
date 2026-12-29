// 只读取服务端已存的计数。历史战报有长度上限，不用于重算总数、发奖或推断队列。
export const CAREER_SCHEMA=1;
function check(ok){
 if(!ok)throw Object.assign(new Error('存档版本或历史计数异常，请核对原档'),{status:422});
}
function number(n){
 if(n===undefined)return 0;
 check(Number.isSafeInteger(n)&&n>=0);
 return n;
}
export function migrateCareer(old){
 check(old&&typeof old.uid==='string'&&old.uid.length);
 number(old.revision);
 if(old.careerSchema===CAREER_SCHEMA&&old.revision!==undefined)return old;
 check(old.careerSchema===undefined||old.careerSchema===0||old.careerSchema===CAREER_SCHEMA);
 const next={...old,careerSchema:CAREER_SCHEMA};
 const stats=structuredClone(old.statsByMode??{});
 const map=v=>v&&typeof v==='object'&&!Array.isArray(v);
 check(map(stats));
 for(const id of ['match','bot','pve']){
  const bucket=stats[id]??={};
  check(map(bucket));
  for(const key of ['matches','wins','losses','draws','kills','deaths','assists','headshots'])
   bucket[key]=number(bucket[key]);
 }
 next.statsByMode=stats;
 for(const k of ['matches','wins','kills','deaths','assists']){
  const field='total'+k[0].toUpperCase()+k.slice(1);
  next[field]=Math.max(number(old[field]),number(stats.match[k]+stats.bot[k]));
 }
 // 保留未知字段与旧版分枪进度，不根据击杀数补发枪械、配件或物品。
 for(const field of ['weaponKills','weaponStats','vehicleStats']){
  next[field]??={};
  check(map(next[field]));
 }
 next.matchHistory??=[];
 check(Array.isArray(next.matchHistory));
 return next;
}
