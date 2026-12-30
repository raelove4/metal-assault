import {queues} from '../../js/config/queues.js';

// 每个候选只加入一次。按两侧已用席位做动态规划，不拆分队伍。
export function lineup(first,waiting,now){
 const {mode,bot,map}=first,cfg=queues[mode],size=cfg.teamSize;
 const expired=now-first.at>=(bot?cfg.botWaitSec:cfg.maxWaitSec)*1000;
 const pool=cfg.modeMapPool.map(x=>x.id);
 const allowed=map==='random'?pool:[map];
 let best;
 for(const id of allowed){
  const dp=new Map();
  const put=(a,b,entries,age)=>{
   const key=a*100+b,old=dp.get(key);
   if(!old||old.age<age)dp.set(key,{a,b,entries,age});
  };
  put(first.members.length,0,[[first,'blue']],now-first.at);
  for(const t of waiting){
   if(t===first||t.mode!==mode||t.bot!==bot||t.map!=='random'&&t.map!==id||bot&&size===1)continue;
   const n=t.members.length;
   for(const {a,b,entries,age} of [...dp.values()]){
    if(a+n<=size)put(a+n,b,[...entries,[t,'blue']],age+now-t.at);
    if(b+n<=size)put(a,b+n,[...entries,[t,'red']],age+now-t.at);
   }
  }
  for(const x of dp.values()){
   const total=x.a+x.b,diff=Math.abs(x.a-x.b);
   if(!expired){
    if(bot){
     if(diff||!x.b)continue;
     const since=Math.max(...x.entries.map(([t])=>t.at));
     if(total<size*2&&now-since<cfg.botGatherSec*1000)continue;
    }else if(total<cfg.requiredPlayers||!x.b)continue;
   }
   const rank=[total,-diff,x.age];
   if(best&&rank.find((v,i)=>v!==best.rank[i])!==undefined){
    const k=rank.findIndex((v,i)=>v!==best.rank[i]);
    if(rank[k]<best.rank[k])continue;
   }else if(best){best.maps.push(id);continue}
   best={...x,rank,maps:[id]};
  }
 }
 if(!best)return;
 // 相同得分的不同地图组合不能共用含指定地图的参战名单。
 const fixed=best.entries.find(([t])=>t.map!=='random');
 best.map=fixed?fixed[0].map:best.maps[Math.floor(Math.random()*best.maps.length)];
 if(Math.random()<.5)for(const e of best.entries)e[1]=e[1]==='blue'?'red':'blue';
 return best;
}
