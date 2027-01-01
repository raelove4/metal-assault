import {eligibility} from './matchEligibility.js';
import {vehicles,rules} from '../config/vehicles.js';

// 对局中用原始值累计，仅结算时取整。该对象随 stats 只在终局快照发送。
export const types=Object.keys(vehicles);
const fields=['aboard','driving','kills','assists','deaths','destroyed','damage','armorDamage','healing','supplies'];
const zero=()=>Object.fromEntries(fields.map(k=>[k,0]));
export function duty(p,type){
 if(!p?.stats||!Object.hasOwn(vehicles,type))return null;
 const rows=p.stats.vehicles??={};
 return rows[type]??=zero();
}
export function vehicleReport(stats){
 const rows={};
 for(const type of types){
  const r=stats?.vehicles?.[type];
  if(!r)continue;
  const row=zero();
  for(const k of fields)row[k]=Math.round(r[k]||0);
  // 时长以 60 Hz 模拟帧计，避免快速换座重复取整。
  if(fields.some(k=>row[k]))rows[type]=row;
 }
 return rows;
}
export function getVehicleStats(profile,queue,type){
 const r=profile.vehicleStats?.[queue]?.[type];
 const row={matches:0,wins:0,...zero()};
 for(const k of Object.keys(row))if(Number.isSafeInteger(r?.[k])&&r[k]>=0)row[k]=r[k];
 return row;
}
export function applyVehicleRecord(profile,entry){
 if(!entry.vehicles||!eligibility(entry).vehicles)return;
 const q=entry.queueType;
 if(q!=='match'&&q!=='bot')return;
 const book=profile.vehicleStats??={};
 const bucket=book[q]??={};
 for(const t of types){
  const delta=entry.vehicles[t];
  if(!delta)continue;
  const r=getVehicleStats(profile,q,t);
  r.matches++;
  if(entry.result==='win')r.wins++;
  for(const k of fields)r[k]+=delta[k];
  bucket[t]=r;
 }
}

// 云端仅接收本局分项，累计值由服务端从原档案递增。
export function validateReport(entry){
 const require=ok=>{if(!ok)throw Object.assign(new Error('载具战绩格式无效'),{status:400})};
 const rows=entry.vehicles;
 require(['联合战场','纯载具'].includes(entry.mode)&&['match','bot','custom'].includes(entry.queueType));
 require(rows&&typeof rows==='object'&&!Array.isArray(rows));
 const totals=zero(),out={};
 for(const [type,row] of Object.entries(rows)){
  require(types.includes(type)&&row&&typeof row==='object'&&!Array.isArray(row));
  require(Object.keys(row).length===fields.length);
  for(const k of fields){
   require(Number.isSafeInteger(row[k])&&row[k]>=0&&row[k]<=10000000);
   totals[k]+=row[k];
  }
  require(row.driving<=row.aboard&&fields.some(k=>row[k]>0));
  require(type==='medic'||(!row.healing&&!row.supplies));
  out[type]={...row};
 }
 require(totals.aboard<=rules.seconds*60+1&&totals.kills<=entry.kills&&totals.assists<=entry.assists&&totals.deaths<=entry.deaths);
 return out;
}
