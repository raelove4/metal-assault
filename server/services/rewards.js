import {randomUUID} from 'node:crypto';
import {MISSION_POOL,PROGRESSION_CONFIG as rules} from '../../js/config/progressionConfig.js';
import {advanceMissions,grant,validateReward,wasPaid} from '../../js/shared/rewards.js';
import {worldTime,verifiedPeriod} from './worldTime.js';
const invalid=message=>{throw Object.assign(new Error(message),{status:400})};
function replacement(list){
 const choices=MISSION_POOL.filter(t=>!list.some(m=>m.type===t.type));
 const t=choices[Math.floor(Math.random()*choices.length)];
 return {...t,id:t.type+'_'+randomUUID(),desc:t.desc.replace('{target}',t.target),progress:0};
}
export function initialMissions(){
 const list=[];
 while(list.length<Math.min(rules.missionSlots,new Set(MISSION_POOL.map(t=>t.type)).size))list.push(replacement(list));
 return list;
}
// 只供服务端调用。业务编号由调用方构造，例 daily:2026-12-28:20。
export function enqueue(profile,id,items,dueAt){
 validateReward(id,items);
 if(!Number.isSafeInteger(dueAt)||dueAt<0)invalid('补发时间无效');
 const book=profile.rewardBook??={paid:{},recent:[],inventory:{},pending:[]};
 if(wasPaid(profile,id)||book.pending.some(x=>x.id===id))return false;
 book.pending.push({id,items:structuredClone(items),dueAt});
 return true;
}
export function prepare(p,deadline){
 if(!p.missions?.length)p.missions=initialMissions();
 for(const m of p.missions){
  if(m.progress<m.target)continue;
  const t=MISSION_POOL.find(t=>t.type===m.type);
  if(t&&m.target===t.target&&typeof m.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(m.id))
   enqueue(p,'mission:'+m.id,{xp:t.xp,credits:t.credits},deadline);
 }
}
export function deliver(p,claim,now=Date.now()){
 const book=p.rewardBook;
 if(claim!==undefined&&(!book||!book.pending.some(x=>x.id===claim)&&!wasPaid(p,claim)))invalid('奖励尚未达成');
 const receipts=[];
 for(const row of book?.pending||[]){
  const overdue=row.dueAt<=now;
  if(!overdue&&row.id!==claim)continue;
  const receipt=grant(p,row.id,row.items,overdue?'auto':'manual',now);
  if(!receipt)continue;
  receipts.push(receipt);
  if(row.id.startsWith('mission:')){
   const i=p.missions.findIndex(m=>'mission:'+m.id===row.id);
   if(i>=0)p.missions[i]=replacement(p.missions.filter((_,j)=>i!==j));
  }
 }
 if(book)book.pending=book.pending.filter(x=>!wasPaid(p,x.id));
 return receipts;
}
// 在独立副本上核算，再与战报、配装一起按 revision 原子提交。
export function settleRewards(old,data,now=Date.now()){
 const p={level:old.level??1,xp:old.xp??0,credits:old.credits??rules.starting.credits,
  missions:structuredClone(old.missions),rewardBook:structuredClone(old.rewardBook)};
 const clock=worldTime(now);
 prepare(p,clock.nextDailyReset);
 for(const r of data.records||[]){
  const id='match:'+r.id;
  if(wasPaid(p,id))invalid('重复战报');
  const {xp}=rules.settlement;
  const heads=xp.headshot?(r.xpGained-xp[r.result]-r.kills*xp.kill-r.assists*xp.assist)/xp.headshot:r.headshots??0;
  const stats={kills:r.kills,headshots:heads,blastKills:r.blastKills??0,meleeKills:r.meleeKills??0};
  if(!Object.values(stats).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=r.kills))invalid('击杀分类无效');
  grant(p,id,{credits:r.creditsGained,xp:r.xpGained},'direct',now);
  advanceMissions(p.missions,stats,r.result==='win');
  const start=verifiedPeriod(r.id,r.period);
  prepare(p,start?worldTime(start.startedAt).nextDailyReset:clock.nextDailyReset);
 }
 if((data.level??p.level)!==p.level||(data.xp??p.xp)!==p.xp||(data.credits??p.credits)>p.credits)
  invalid('成长或余额与奖励记录不一致');
 // 对局收入已核算。保留原有的金币消费。
 p.credits=data.credits??p.credits;
 deliver(p,data.claimId,now);
 return p;
}
