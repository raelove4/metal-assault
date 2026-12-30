import {ARMS_RACE as rules} from '../config/armsRace.js';
import {WEAPONS_DB} from '../config/weapons.js';

// 展示只读取房间快照。倒计时归零也要等服务器推进。
export function armsInfo(s,mode){
  if(mode.id!=='arms_race'||!s.arms)return null;
  const {players,globalStage,maxStage}=s.arms;
  const me=players.find(row=>row.id===s.player?.id);
  if(!me)return null;
  const {effective,progress,pending,assignedStage}=me;
  const top=effective===maxStage;
  const index=effective-rules.initialStage;
  const target=top?rules.maxStageKillsRequired:rules.stages[index].killsRequired;
  const next=mode.timeLimitSec*(globalStage-rules.initialStage+1)/rules.stages.length;
  const left=Math.ceil(Math.max(0,s.matchTimeLeft-mode.timeLimitSec+next));
  const preview=rules.stages[index+(pending||top?0:1)];
  return {
    room:'全局 '+globalStage+'/'+maxStage+(globalStage===maxStage?' · 末段':' · '+left+'s 后推进'),
    gun:'配发 '+(assignedStage==null?'备用':assignedStage+' 段')+'  /  '+(top?'最高段 ':'已达 ')+effective,
    progress:progress+'/'+target+' 杀 · 再 '+(target-progress)+' 杀'+(top?(pending?'重计':'获刷新'):'升段'),
    refresh:pending?'重生抽取第 '+effective+' 段':'重生保留原枪',
    pool:(pending?'重生池':top?'刷新池':'下段池')+' · '+preview.weaponPool.map(id=>WEAPONS_DB[id].short).join(' / '),
    pending
  };
}
