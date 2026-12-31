import {HOT_CREDIT as c,hotXp} from '../../js/config/hardpoint.js';

const empty=()=>({controlMs:0,contestMs:0,captures:0,capturePoints:0,captureXp:0,
  attackKills:0,defenseKills:0,otMs:0,otKills:0});
const share=(pool,n,i)=>Math.floor(pool/n)+Number(i<pool%n);

export class HotCredit {
  rows=new Map();
  events=0;
  row(id){
    if(!this.rows.has(id))this.rows.set(id,empty());
    return this.rows.get(id);
  }
  // 仅累计已走完的权威区间。守方标记跨短暂离开、争夺和加时保留。
  interval(g,inside,dt){
    if(dt<=0)return;
    const team=g.control;
    for(const id of inside){
      const r=this.row(id);
      r[team==='contested'?'contestMs':'controlMs']+=dt;
      if(g.overtime)r.otMs+=dt;
    }
    if(this.period!==g.period){
      this.period=g.period;this.owner=null;this.phase=null;
    }
    if(this.phase!==team){
      this.phase=team;this.duration=0;this.first=[...inside].sort();
    }
    this.duration+=dt;
    if(this.duration<c.stableMs||team==='contested')return;
    if(team==='neutral'){this.owner=null;return}
    if(this.owner===team)return;
    this.owner=team;
    const n=this.first.length;
    // 余数轮转，参与者总分和 XP 始终严格等于两个事件池。
    this.first.forEach((id,index)=>{
      const r=this.row(id),i=(index+this.events)%n;
      r.captures++;
      r.capturePoints+=share(c.capture,n,i);
      r.captureXp+=share(c.captureXp,n,i);
    });
    this.events++;
  }
  target(id,defense,ot){
    const r=this.row(id);
    r[defense?'defenseKills':'attackKills']++;
    if(ot)r.otKills++;
  }
  summary(p){
    const r=this.rows.get(p.id)||empty();
    const objective=Math.floor(r.controlMs/1000)*c.control+Math.floor(r.contestMs/1000)*c.contest+
      r.capturePoints+(r.attackKills+r.defenseKills)*c.target;
    return {...r,objective,points:objective+p.kills*c.kill+p.assists*c.assist,xp:hotXp(r)};
  }
  board(players,final=false){
    const rows=Array.from(players.values(),p=>{
      const r=this.summary(p);
      return {id:p.id,...(final?r:{controlMs:Math.floor(r.controlMs/1000)*1000,
        contestMs:Math.floor(r.contestMs/1000)*1000,points:r.points})};
    });
    if(final){
      for(const [key,score] of [['best',r=>r.objective],['clutch',r=>r.otMs+r.otKills*c.otKillMs]]){
        const max=Math.max(0,...rows.map(score));
        for(const r of rows)r[key]=max>0&&score(r)===max;
      }
    }
    return rows;
  }
}
