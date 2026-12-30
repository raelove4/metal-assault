import {PROGRESSION_CONFIG as rules} from '../config/progressionConfig.js';

// 对手离场不发固定胜利奖。只计有效对抗中的个人表现。
export function earned(r){
 const {xp,credits}=rules.settlement;
 if(r.seconds<60||!r.humanKills||r.offline)return {xpGained:0,creditsGained:0};
 return {xpGained:r.kills*xp.kill+r.assists*xp.assist+r.headshots*xp.headshot,
  creditsGained:r.kills*credits.kill+r.assists*credits.assist};
}
