import {WEAPONS_DB} from '../config/weapons.js';
import {RANKS,rankOf,rankLabel,rankNeed,rankAvatars,LEVEL_REWARDS,rewardTypes} from '../config/ranks.js';
import {vehicleSkins} from '../config/vehicleSkins.js';
import {WEAPON_RANKS,PROGRESSION_CONFIG} from '../config/progressionConfig.js';

function describe({type,id,amount}){
 if(type==='credits')return '+'+amount+' 金币';
 const name=type==='avatar'?rankAvatars.find(a=>a.id===id)?.name:
  type==='vehicleSkin'?vehicleSkins[id]?.name:null;
 return rewardTypes[type]+' · '+(name||id);
}
export function rewardSummary(rewards){
 if(!rewards)return '';
 const labels=['+'+rewards.credits+' 金币'];
 for(const type of Object.keys(rewardTypes)){
  if(type==='credits')continue;
  for(const id of rewards[type]||[])labels.push(describe({type,id}));
 }
 return labels.join('　');
}
function recentRewards(book){
 if(!book?.recent?.length)return '';
 const rows=book.recent.map(r=>{
  const source=r.id.startsWith('match:')?'对局':r.id.startsWith('mission:')?'每日任务':r.id.startsWith('daily:')?'每日活跃 '+r.id.split(':')[2]:r.id.startsWith('weekly:')?'每周活跃 '+r.id.split(':')[2]:'其他奖励';
  const mode=r.method==='auto'?'自动补发':r.method==='manual'?'手动领取':'自动发放';
  const date=new Date(r.at).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  const details=Object.entries(r.unlocked).flatMap(([type,ids])=>ids.map(id=>describe({type,id})));
  if(r.levelCredits)details.unshift('含晋升金币 '+Number(r.levelCredits));
  return `<article><b>${source} · ${mode}</b><span>+${Number(r.credits)} 金币　+${Number(r.xp)} XP</span><small>${date}</small>
    ${details.length?'<div class="earned">'+details.join('　').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</div>':''}</article>`;
 }).join('');
 return '<details><summary>最近奖励记录 · '+book.recent.length+' 笔</summary>'+rows+'</details>';
}
export function rankPanel({level,rewardBook}){
 const current=rankOf(level),next=RANKS.find(r=>r.level>level);
 const guns={};
 for(const [id,n] of Object.entries(WEAPON_RANKS))(guns[n]??=[]).push(WEAPONS_DB[id].name);
 const milestones=Object.keys({...LEVEL_REWARDS,...guns}).map(Number);
 const upcoming=milestones.find(n=>n>level);
 const items=n=>[...(LEVEL_REWARDS[n]||[]).map(describe),...(guns[n]||[])].join('　');
 return `<section class="rank-road">
 <header><strong>${rankLabel(level)}</strong>
 <span>${next?'下阶　'+next.name:'已达最高军衔'}</span></header>
 <p>每阶 +${PROGRESSION_CONFIG.leveling.creditsPerLevel} 金币　·　晋升自动发放</p>
 ${upcoming?'<p>下一奖励　'+rankLabel(upcoming)+'　'+items(upcoming)+'</p>':''}
 ${recentRewards(rewardBook)}
 ${RANKS.map((r,i)=>{
  const end=RANKS[i+1]?.level??Infinity;
  return `<article class="${r===current?'active':''}">
   <b>${r.icon}　${r.name}</b><span>${rankNeed(r.level)?'晋升需 '+rankNeed(r.level)+' XP':'最高军衔'}</span>
   <small>${r===current?'当前军衔':r.level<level?'已晋升':'未解锁'}</small>
   ${milestones.filter(n=>n>=r.level&&n<end).map(n=>
    `<div class="${n<=level?'earned':''}">${n<=level?'✓':'◇'}　${items(n)}</div>`).join('')}
   </article>`;
 }).join('')}</section>`;
}
