import {syncActivity} from '../../js/shared/activity.js';
import {advanceDaily,initialMissions,refreshDay,reroll} from '../../js/shared/dailyMissions.js';
export {initialMissions};
import {MISSION_POOL,PROGRESSION_CONFIG as rules} from '../../js/config/progressionConfig.js';
import {grant,validateReward,wasPaid} from '../../js/shared/rewards.js';
import {worldTime,verifiedPeriod} from './worldTime.js';
const invalid=message=>{throw Object.assign(new Error(message),{status:400})};
// 只供服务端调用。业务编号由调用方构造，例 daily:2026-12-28:20。
export function enqueue(profile,id,items,dueAt){
 validateReward(id,items);
 if(!Number.isSafeInteger(dueAt)||dueAt<0)invalid('补发时间无效');
 const book=profile.rewardBook??={paid:{},recent:[],inventory:{},pending:[]};
 if(wasPaid(profile,id)||book.pending.some(x=>x.id===id))return false;
 book.pending.push({id,items:structuredClone(items),dueAt});
 return true;
}
function ready(p,list,deadline){
 for(const m of list||[]){
  if(m.claimed||m.progress<m.target)continue;
  if(typeof m.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(m.id))continue;
  const id='mission:'+m.id;
  if(wasPaid(p,id)){m.claimed=true;continue}
  enqueue(p,id,{xp:m.xp,credits:m.credits},deadline);
 }
}
function queueStages(p,clock){
 for(const row of syncActivity(p,clock))enqueue(p,row.id,row.items,row.dueAt);
}
export function prepare(p,clock){
 const old=p.missionDay;
 // 旧版云档只保留符合原模板的悬赏，不接受客户端定义的发奖金额。
 if(!old){
  const seen=new Set();
  p.missions=(p.missions||[]).filter(m=>{
   const t=MISSION_POOL.find(t=>t.type===m.type);
   if(!t||m.target!==t.target||seen.has(m.type)||!/^[a-zA-Z0-9_-]{1,128}$/.test(m.id))return false;
   seen.add(m.type);m.credits=t.credits;m.xp=t.xp;return true;
  });
 }
 ready(p,p.missions,old?.until??clock.nextDailyReset);
 const changed=refreshDay(p,clock);
 const before=JSON.stringify(p.activity);
 queueStages(p,clock);
 return changed||before!==JSON.stringify(p.activity);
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
   for(const list of [p.missions,p.missionDay?.previous?.missions]){
    const m=list?.find(m=>'mission:'+m.id===row.id);
    if(m)m.claimed=true;
   }
  }
 }
 if(book)book.pending=book.pending.filter(x=>!wasPaid(p,x.id));
 return receipts;
}
// 在独立副本上核算，再与战报、配装一起按 revision 原子提交。
export function settleRewards(old,data,now=Date.now()){
 const p={level:old.level??1,xp:old.xp??0,credits:old.credits??rules.starting.credits,
  activity:structuredClone(old.activity),missionDay:structuredClone(old.missionDay),missions:structuredClone(old.missions),rewardBook:structuredClone(old.rewardBook)};
 const clock=worldTime(now);
 prepare(p,clock);
 for(const r of data.records||[]){
  const id='match:'+r.id;
  if(wasPaid(p,id))invalid('重复战报');
  const {xp}=rules.settlement;
  const heads=xp.headshot?(r.xpGained-xp[r.result]-r.kills*xp.kill-r.assists*xp.assist)/xp.headshot:r.headshots??0;
  if(r.enemyVehicles!==undefined&&(!Number.isSafeInteger(r.enemyVehicles)||r.enemyVehicles<0||r.enemyVehicles>1000))invalid('摧毁数量无效');
  const stats={kills:r.kills,headshots:heads,throwKills:r.throwKills??0,blastKills:r.blastKills??0,meleeKills:r.meleeKills??0};
  if(!Object.values(stats).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=r.kills))invalid('击杀分类无效');
  if(stats.throwKills>stats.blastKills)invalid('投掷物击杀数无效');
  grant(p,id,{credits:r.creditsGained,xp:r.xpGained},'direct',now);
  const start=verifiedPeriod(r.id,r.period);
  advanceDaily(p,{...r,...stats},start?.dailyKey);
  ready(p,p.missions,p.missionDay.until);
  const prev=p.missionDay.previous;
  if(prev)ready(p,prev.missions,prev.until);
 }
 if((data.level??p.level)!==p.level||(data.xp??p.xp)!==p.xp||(data.credits??p.credits)>p.credits)
  invalid('成长或余额与奖励记录不一致');
 // 对局收入已核算。保留原有的金币消费。
 p.credits=data.credits??p.credits;
 if(data.rerollId!==undefined&&!reroll(p,data.rerollId))invalid('该任务无法替换或今日次数已用完');
 if(data.records?.length)queueStages(p,clock);
 deliver(p,data.claimId,now);
 const kinds=data.claimActivity==='all'?['daily','weekly']:[data.claimActivity];
 for(const kind of kinds){
  if(!['daily','weekly'].includes(kind))continue;
  for(const row of p.rewardBook?.pending||[])if(row.id.startsWith(kind+':'))deliver(p,row.id,now);
 }
 if(data.claimAll===true){
  for(const m of p.missions)if(!m.claimed&&m.progress>=m.target)deliver(p,'mission:'+m.id,now);
 }
 return p;
}
