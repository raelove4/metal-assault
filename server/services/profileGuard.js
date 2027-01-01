import {eligibility} from '../../js/shared/matchEligibility.js';
import {rankNeed,rankIndex} from '../../js/config/rankData.js';
import {hotXp,HOT_CREDIT as c} from '../../js/config/hardpoint.js';
import {verifiedPeriod} from './worldTime.js';
import {earned} from '../../js/shared/forfeit.js';
import {rewardsBetween} from '../../js/config/ranks.js';
import {PROGRESSION_CONFIG as rules,MISSION_POOL} from '../../js/config/progressionConfig.js';

function requireValid(ok){
  if(!ok)throw Object.assign(new Error('存档数据异常'),{status:400});
}
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function careerXp(profile){
  const n=profile.level??1,xp=profile.xp??0;
  requireValid(rankIndex(n)===n&&integer(xp)&&xp<(rankNeed(n)||1));
  let total=xp;
  for(let i=1;i<n;i++)total+=rankNeed(i);
  return total;
}

// 只拒绝不可能的成长增量。此处尚不验证客户端报告的胜负和命中归属。
export function checkProgress(old,data){
  const records=data.records??[];
  requireValid(Array.isArray(records)&&records.length<=rules.matchHistoryLimit);
  const ids=new Set((old.matchHistory||[]).map(item=>item.id));
  const {xp,credits}=rules.settlement;
  let maxXp=0,maxCredits=0;
  for(const r of records){
    requireValid(r&&typeof r.id==='string'&&!ids.has(r.id));
    requireValid(r.mode!=='practice'&&r.mapId!=='range_practice');
    ids.add(r.id);
    const a=eligibility(r);
    requireValid(a.history&&['match','bot','custom'].includes(r.queueType)&&['win','loss','draw','quit','disconnect'].includes(r.result));
    if(r.reconnects!==undefined)requireValid(integer(r.reconnects));
    if(a.custom||a.exit)requireValid(r.id.startsWith('srv_')&&!r.forfeit&&(!a.custom||r.queueType==='custom'));
    requireValid([r.kills,r.deaths,r.assists,r.xpGained,r.creditsGained].every(integer));
    if(r.humanKills!==undefined||r.botKills!==undefined){
      requireValid(integer(r.humanKills)&&integer(r.botKills)&&r.humanKills+r.botKills===r.kills);
      if(r.queueType==='bot'&&!r.id.startsWith('srv_'))requireValid(r.humanKills===0);
    }
    if(r.hot!==undefined){
      const h=r.hot;
      requireValid(r.mode==='hardpoint'&&r.id.startsWith('srv_')&&verifiedPeriod(r.id,r.period)&&!r.forfeit&&h);
      requireValid([h.elapsedMs,h.overtimeMs,h.controlMs,h.contestMs,h.otMs,h.captures,h.captureXp,
        h.capturePoints,h.attackKills,h.defenseKills,h.otKills,h.xp,h.points,h.objective,r.headshots].every(integer));
      requireValid(h.controlMs+h.contestMs<=h.elapsedMs&&h.otMs<=h.overtimeMs&&h.overtimeMs<=h.elapsedMs&&
        h.otMs<=h.controlMs+h.contestMs&&h.captures*c.stableMs<=h.elapsedMs&&h.captureXp<=h.captures*c.captureXp&&
        h.capturePoints<=h.captures*c.capture&&h.attackKills+h.defenseKills<=r.kills&&
        h.otKills<=h.attackKills+h.defenseKills&&r.headshots<=r.kills);
      requireValid(h.xp===(a.rank?hotXp(h):0));
    }
    if(!a.rank||!a.coins){
      requireValid(r.id.startsWith('srv_')&&r.xpGained===0&&r.creditsGained===0);
      continue;
    }
    if(r.forfeit===true){
      requireValid(r.id.startsWith('srv_')&&r.result==='win'&&integer(r.seconds)&&integer(r.headshots)&&r.headshots<=r.kills);
      const award=earned(r);
      requireValid(r.xpGained===award.xpGained&&r.creditsGained===award.creditsGained);
      maxXp+=award.xpGained;maxCredits+=award.creditsGained;continue;
    }
    const minXp=xp[r.result]+r.kills*xp.kill+r.assists*xp.assist;
    if(r.hot)requireValid(r.xpGained===minXp+r.headshots*xp.headshot+r.hot.xp);
    else requireValid(r.xpGained>=minXp&&r.xpGained<=minXp+r.kills*xp.headshot);
    requireValid(r.creditsGained===credits[r.result]+r.kills*credits.kill+r.assists*credits.assist);
    maxXp+=r.xpGained;maxCredits+=r.creditsGained;
  }
  const next={...old,...data};
  const gain=careerXp(next)-careerXp(old);
  // 只接受战报本身的收益。悬赏与补发在服务端校验后另行入账。
  requireValid(gain>=0&&gain<=maxXp);
  requireValid((next.credits??0)-(old.credits??0)<=maxCredits+rewardsBetween(old.level??1,next.level??1).credits);
  for(const k of ['totalKills','totalDeaths','totalAssists','totalWins','totalMatches']){
    if(data[k]!==undefined)requireValid(integer(data[k])&&data[k]>=(old[k]??0));
  }
  if(data.missions!==undefined){
    requireValid(Array.isArray(data.missions)&&data.missions.length<=rules.missionSlots);
    for(const m of data.missions){
      requireValid(m&&[m.target,m.progress,m.credits,m.xp].every(integer)&&m.progress<=m.target);
      requireValid(m.xp<=Math.max(...MISSION_POOL.map(t=>t.xp))&&m.credits<=Math.max(...MISSION_POOL.map(t=>t.credits)));
    }
  }
}
