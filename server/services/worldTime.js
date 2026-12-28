import {WORLD_TIME} from '../config/worldTime.js';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
const DAY=86400000;
const dateKey=t=>new Date(t).toISOString().slice(0,10);
const valid=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function worldTime(now=Date.now(),rules=WORLD_TIME){
 const {version,offsetMinutes,resetHour,resetMinute,weekStart,windows=[]}=rules;
 if(!valid(offsetMinutes,-720,840)||!valid(resetHour,0,23)||!valid(resetMinute,0,59)||!valid(weekStart,1,7))
  throw new RangeError('世界时间配置无效');
 const shift=(offsetMinutes-resetHour*60-resetMinute)*60000;
 const day=Math.floor((now+shift)/DAY)*DAY,d=new Date(day);
 const week=day-((d.getUTCDay()+7-weekStart)%7)*DAY;
 // 周编号以该周第四天所属年份为准，周一开周时符合 ISO 8601。
 const fourth=new Date(week+3*DAY),year=fourth.getUTCFullYear();
 const number=1+Math.floor((+fourth-Date.UTC(year,0,1))/(7*DAY));
 return {version,serverTime:now,offsetMinutes,dailyKey:dateKey(day),
  weeklyKey:year+'-W'+String(number).padStart(2,'0'),monthlyKey:dateKey(day).slice(0,7),
  nextDailyReset:day+DAY-shift,nextWeeklyReset:week+7*DAY-shift,
  nextMonthlyReset:Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)-shift,
  windows:windows.map(({id,start,end})=>{
   if(!id||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=end)throw new RangeError('活动周期无效');
   return {id,start,end,active:now>=start&&now<end};
  })};
}
// 登录时返回最新周期视图，写档时持久化。为跨日结算保留上一周期，
// 不触碰旧悬赏、永久战绩或等级。重复检查同一周期不重置数据。
export function advancePeriods(previous={},clock=worldTime()){
 const result={};
 for(const name of ['daily','weekly']){
  const old=previous?.[name],key=clock[name+'Key'];
  result[name]=old?.key===key?old:{key,data:{},...(old?{previous:{key:old.key,data:old.data}}:{})};
 }
 return result;
}
// 多实例使用同一个 WORLD_TIME_SECRET。无配置时仅保证单进程生命周期内可验证。
const secret=process.env.WORLD_TIME_SECRET||randomBytes(32);
const sign=(id,stamp)=>createHmac('sha256',secret).update(JSON.stringify([id,stamp])).digest('hex');
export function matchPeriod(id,now=Date.now()){
 const {dailyKey,weeklyKey,version}=worldTime(now);
 const stamp={startedAt:now,dailyKey,weeklyKey,version};
 return {...stamp,proof:sign(id,stamp)};
}
export function verifiedPeriod(id,period){
 if(typeof period?.proof!=='string'||!/^[a-f0-9]{64}$/.test(period.proof))return null;
 const {startedAt,dailyKey,weeklyKey,version}=period;
 if(!Number.isSafeInteger(startedAt)||typeof dailyKey!=='string'||typeof weeklyKey!=='string'||!Number.isInteger(version))return null;
 const stamp={startedAt,dailyKey,weeklyKey,version};
 return timingSafeEqual(Buffer.from(period.proof,'hex'),Buffer.from(sign(id,stamp),'hex'))?stamp:null;
}
