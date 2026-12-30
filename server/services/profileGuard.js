import {earned} from '../../js/shared/forfeit.js';
import {rewardsBetween} from '../../js/config/ranks.js';
import {PROGRESSION_CONFIG as rules,MISSION_POOL} from '../../js/config/progressionConfig.js';

function requireValid(ok){
  if(!ok)throw Object.assign(new Error('存档数据异常'),{status:400});
}
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function careerXp(profile){
  const level=(profile.level??1)-1;
  const {firstLevelXp,xpStep}=rules.leveling;
  return level*firstLevelXp+level*(level-1)/2*xpStep+(profile.xp??0);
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
    requireValid(['match','bot'].includes(r.queueType)&&['win','loss','draw'].includes(r.result));
    requireValid([r.kills,r.deaths,r.assists,r.xpGained,r.creditsGained].every(integer));
    if(r.humanKills!==undefined||r.botKills!==undefined){
      requireValid(integer(r.humanKills)&&integer(r.botKills)&&r.humanKills+r.botKills===r.kills);
      if(r.queueType==='bot'&&!r.id.startsWith('srv_'))requireValid(r.humanKills===0);
    }
    if(r.offline===true){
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
    requireValid(r.xpGained>=minXp&&r.xpGained<=minXp+r.kills*xp.headshot);
    requireValid(r.creditsGained===credits[r.result]+r.kills*credits.kill+r.assists*credits.assist);
    maxXp+=r.xpGained;maxCredits+=r.creditsGained;
  }
  const next={...old,...data};
  const {firstLevelXp,xpStep}=rules.leveling;
  const levels=(next.level??1)-(old.level??1);
  requireValid(levels>=0&&(next.xp??0)<firstLevelXp+((next.level??1)-1)*xpStep);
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
