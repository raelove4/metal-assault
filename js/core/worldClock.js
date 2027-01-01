import {ONLINE} from '../config/channel.js';
// 服务端给出周期及边界。浏览器只用单调时钟估算剩余时间，跨界后等待服务端确认。
import {NETWORK_CONFIG} from '../config/networkConfig.js';
let sample,received=0,pending,timer,started=false;
export function currentWorldTime(){
 if(!sample)return null;
 const serverTime=Math.floor(sample.serverTime+performance.now()-received);
 if(serverTime>=sample.nextDailyReset||serverTime-sample.serverTime>300000)return null;
 return {...sample,serverTime,windows:sample.windows.map(w=>({...w,active:serverTime>=w.start&&serverTime<w.end}))};
}
export function localMatchPeriod(){
 const t=currentWorldTime();
 if(!t)return null;
 return {startedAt:t.serverTime,dailyKey:t.dailyKey,weeklyKey:t.weeklyKey,version:t.version,estimated:true};
}
export function syncWorldTime(){
 if(!ONLINE)return Promise.resolve(null);
 if(pending)return pending;
 const start=performance.now();
 pending=(async()=>{
  const res=await fetch(NETWORK_CONFIG.endpoints.apiBase+'/api/world-time',{cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!res.ok)throw Error('世界时间服务不可用');
  const t=await res.json();
  if(!t.ok||!Number.isFinite(t.serverTime)||!(t.nextDailyReset>t.serverTime)||!t.weeklyKey||!t.dailyKey||!Array.isArray(t.windows))throw Error('周期无效');
  const before=sample;
  received=(performance.now()+start)/2;
  sample=t;
  if(!before&&started)window.dispatchEvent(new Event('world-time-ready'));
  if(before&&(before.dailyKey!==t.dailyKey||before.weeklyKey!==t.weeklyKey))
   window.dispatchEvent(new CustomEvent('world-period-change',{detail:{before,after:t}}));
  return currentWorldTime();
 })().catch(()=>null).finally(()=>{
  pending=null;
  if(!started)return;
  clearTimeout(timer);
  const t=currentWorldTime();
  timer=setTimeout(syncWorldTime,t?Math.min(120000,Math.max(250,t.nextDailyReset-t.serverTime+50)):10000);
 });
 return pending;
}
export function startWorldClock(){
 if(started)return;
 started=true;
 const refresh=()=>{if(!document.hidden)syncWorldTime()};
 document.addEventListener('visibilitychange',refresh);
 for(const name of ['online','pageshow','world-lobby'])window.addEventListener(name,refresh);
 function display(){
  const el=document.getElementById('world-clock');
  if(!el||!el.getClientRects().length)return;
  const t=currentWorldTime();
  if(!t){el.textContent='世界时间同步中';return}
  const s=Math.ceil((t.nextDailyReset-t.serverTime)/1000);
  el.textContent='换日 '+[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
  el.title='服务器游戏日 '+t.dailyKey+'　'+t.weeklyKey;
 }
 refresh();display();setInterval(display,1000);
}
