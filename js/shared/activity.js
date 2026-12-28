import {ACTIVITY} from '../config/activity.js';
import {DAILY} from '../config/dailyMissions.js';
import {wasPaid} from './rewards.js';

const WEEK=7*86400000;
const total=w=>Object.values(w.days).reduce((n,x)=>n+x,0);
function stages(p,kind,key,points,dueAt){
 return ACTIVITY[kind].map(({at,items})=>{
  const id=[kind,key,at].join(':');
  return {id,at,items:p.rewardBook?.pending?.find(x=>x.id===id)?.items??items,
   dueAt,earned:points>=at,paid:wasPaid(p,id)};
 });
}
// 旧任务没有周标识。用世界服下次周界向前推，按该周第四天计算周编号。
function weekFor(day,clock){
 const back=Math.floor((clock.nextWeeklyReset-day.until)/WEEK);
 const until=clock.nextWeeklyReset-back*WEEK;
 if(!back)return {key:clock.weeklyKey,until};
 const fourth=new Date(Date.parse(day.key)+(until-day.until)-3*86400000);
 const y=fourth.getUTCFullYear();
 return {key:y+'-W'+String(1+Math.floor((fourth-Date.UTC(y,0,1))/WEEK)).padStart(2,'0'),until};
}
// 每日贡献直接按已完成实例重算。保留上一任务板所属周，处理迟到战报。
export function syncActivity(p,clock){
 const day=p.missionDay;
 if(!day||!clock?.weeklyKey||!Number.isSafeInteger(clock.nextWeeklyReset)||day.key!==clock.dailyKey)return [];
 const weeks={},rows=[];
 for(const board of [day,day.previous]){
  if(!board)continue;
  const {key,until}=weekFor(board,clock);
  const week=weeks[key]??={until,days:{...p.activity?.weeks?.[key]?.days}};
  const list=board===day?p.missions:board.missions;
  const points=Math.min(ACTIVITY.dailyCap,list.reduce((n,m)=>n+(m.progress>=m.target?(m.activity??DAILY.activity):0),0));
  week.days[board.key]=points;
  rows.push(...stages(p,'daily',board.key,points,board.until));
 }
 p.activity={weeks,weekKey:clock.weeklyKey};
 for(const [key,w] of Object.entries(weeks))rows.push(...stages(p,'weekly',key,total(w),w.until));
 return rows.filter(x=>x.earned&&!x.paid);
}
export function activityView(p,kind){
 const key=p.activity?.weekKey,w=p.activity?.weeks?.[key],day=p.missionDay;
 const daily=kind==='daily';
 const points=w&&day?(daily?w.days[day.key]??0:total(w)):0;
 return {points,goal:ACTIVITY.dailyCap*(daily?1:7),
  rows:w&&day?stages(p,kind,daily?day.key:key,points,daily?day.until:w.until):[]};
}
