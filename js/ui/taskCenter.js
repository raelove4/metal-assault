import {activityView} from '../shared/activity.js';
import {remaining} from '../shared/dailyMissions.js';
import {DAILY} from '../config/dailyMissions.js';
import {currentWorldTime} from '../core/worldClock.js';

const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=n=>Number.isFinite(n)?n:0;
const reward=items=>num(items.credits)+' 金币　'+num(items.xp)+' XP';
const bar=(n,max)=>'<div class="tc-track"><i style="width:'+Math.min(100,100*num(n)/Math.max(1,max))+'%"></i></div>';
const done=m=>m.progress>=m.target;
export function centerView(p){
 const daily=activityView(p,'daily'),weekly=activityView(p,'weekly');
 const tasks=p.missions;
 const ready=tasks.filter(m=>done(m)&&!m.claimed).length+
  [...daily.rows,...weekly.rows].filter(r=>r.earned&&!r.paid).length;
 return {tasks,daily,weekly,ready,complete:tasks.filter(done).length,left:remaining(p)};
}
export function timeLeft(t,until){
 if(!t||!Number.isFinite(until)||until<=t.serverTime)return '同步中';
 const s=Math.ceil((until-t.serverTime)/1000),days=Math.floor(s/86400);
 return (days?days+'天 ':'')+[Math.floor(s/3600)%24,Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
export function updateTaskTimers(t=currentWorldTime()){
 if(!document.getElementById('task-center')?.open)return;
 for(const kind of ['Daily','Weekly']){
  document.getElementById('tc-'+kind).textContent=t?timeLeft(t,t['next'+kind+'Reset'])+' 后刷新':'时间同步中';
 }
}
function card(m,i,replace,capReached){
 const finished=done(m);
 const activity=capReached&&!finished?'今日活跃已满':'+'+num(m.activity??DAILY.activity)+' 活跃';
 const action=m.claimed?'<small>已领取</small>':finished?'<button class="tc-gold" data-claim="mission:'+escapeText(m.id)+'">领取</button>':
  replace?'<button data-replace="'+escapeText(m.id)+'">替换</button>':'<small>进行中</small>';
 return '<article class="'+(m.claimed?'paid':finished?'earned':'')+'"><header><b>'+String(i+1).padStart(2,'0')+'</b><strong>'+escapeText(m.title)+'</strong><small>'+
 (m.group==='vehicle'?'载具':'通用')+'</small></header><p>'+escapeText(m.desc)+'</p><div class="tc-progress">'+bar(m.progress,m.target)+
 '<span>'+num(m.progress)+' / '+num(m.target)+'</span></div><footer><span>'+reward(m)+'　'+activity+'</span>'+action+'</footer></article>';
}
function tiers(view,label,key){
 const {points,goal,rows}=view;
 return '<section><header><strong>'+label+'活跃</strong><b>'+num(points)+' / '+goal+'</b><small id="tc-'+key+'"></small></header>'+bar(points,goal)+
 (rows.length?rows.map(r=>'<div class="tc-tier"><strong>'+r.at+' 点</strong><span>'+reward(r.items)+'</span>'+
 (r.paid?'<small>已领取</small>':r.earned?'<button class="tc-gold" data-claim="'+escapeText(r.id)+'">领取</button>':'<small>还差 '+(r.at-points)+' 点</small>')+'</div>').join(''):'<p>等待同步任务进度</p>')+'</section>';
}
export function bindTaskCenter(p,act,busy){
 const dialog=document.getElementById('task-center'),entry=document.getElementById('open-task-center');
 const {tasks,daily,weekly,ready,complete,left}=centerView(p);
 entry.textContent='任务中心 ›'+(ready?'　'+ready:'');
 entry.title=ready?'可领取 '+ready+' 份奖励':'查看每日任务与活跃奖励';
 entry.className=ready?'available':'';
 entry.onclick=()=>{
  document.getElementById('tc-status').textContent='';
  dialog.showModal();
  const timer=setInterval(updateTaskTimers,1000);
  dialog.addEventListener('close',()=>clearInterval(timer),{once:true});
  bindTaskCenter(p,act,busy);
 };
 if(!dialog.open)return;
 const content=document.getElementById('tc-content');
 const scroll=content.scrollTop;
 content.innerHTML='<section class="tc-tasks"><header><strong>每日任务</strong><b>'+complete+' / '+tasks.length+'</b><small>免费替换剩余 '+left+' 次</small></header>'+
 '<div class="tc-grid">'+tasks.map((m,i)=>card(m,i,left&&p.missionDay,daily.points>=daily.goal)).join('')+'</div></section>'+
 '<div class="tc-tiers">'+tiers(daily,'每日','Daily')+tiers(weekly,'每周','Weekly')+'</div>';
 content.scrollTop=scroll;
 updateTaskTimers();
 const all=document.getElementById('tc-all');
 all.textContent=busy?'正在同步…':ready?'一键领取全部（'+ready+'）':'暂无可领奖励';
 all.disabled=busy||!ready;
 const run=action=>{
  if(busy)return;
  all.disabled=true;
  content.querySelectorAll('button').forEach(b=>b.disabled=true);
  document.getElementById('tc-status').textContent='正在同步…';
  return act(action);
 };
 all.onclick=()=>run({claimAll:true,claimActivity:'all'});
 content.querySelectorAll('button').forEach(btn=>{
  btn.disabled=busy;
  btn.onclick=()=>{
   if(btn.dataset.claim)return run({claimId:btn.dataset.claim});
   const m=tasks.find(x=>x.id===btn.dataset.replace);
   if(m&&confirm('替换「'+m.title+'」将清除该项进度并使用 1 次免费机会。确定替换？'))return run({rerollId:m.id});
  };
 });
}
