import {RANKS,rankOf,rankLabel,rankAvatars,LEVEL_REWARDS,rewardTypes} from '../config/ranks.js';
import {vehicleSkins} from '../config/vehicleSkins.js';
import {PROGRESSION_CONFIG} from '../config/progressionConfig.js';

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
  for(const id of rewards[type])labels.push(describe({type,id}));
 }
 return labels.join('　');
}
export function rankPanel({level}){
 const current=rankOf(level),next=RANKS.find(r=>r.level>level);
 const milestones=Object.keys(LEVEL_REWARDS).map(Number);
 const upcoming=milestones.find(n=>n>level);
 const items=n=>LEVEL_REWARDS[n].map(describe).join('　');
 return `<section class="rank-road">
 <header><strong>Lv.${level}　${rankLabel(level)}</strong>
 <span>${next?'下阶　Lv.'+next.level+' '+next.name:'已达最高军衔'}</span></header>
 <p>每级 +${PROGRESSION_CONFIG.leveling.creditsPerLevel} 金币　·　升级自动发放</p>
 ${upcoming?'<p>下一奖励　Lv.'+upcoming+'　'+items(upcoming)+'</p>':''}
 ${RANKS.map((r,i)=>{
  const end=RANKS[i+1]?.level??Infinity;
  return `<article class="${r===current?'active':''}">
   <b>${r.icon}　${r.name}</b><span>Lv.${r.level}${end===Infinity?'+':' – '+(end-1)}</span>
   <small>${r===current?'当前军衔':r.level<level?'已晋升':'未解锁'}</small>
   ${milestones.filter(n=>n>=r.level&&n<end).map(n=>
    `<div class="${n<=level?'earned':''}">${n<=level?'✓':'◇'}　Lv.${n}　${items(n)}</div>`).join('')}
   </article>`;
 }).join('')}</section>`;
}
