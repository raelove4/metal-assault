import {hardpointMaps} from './objectiveZones.js';
import {validateObjectives} from '../shared/hardpoint.js';
import { HARDPOINT } from './hardpoint.js';
import { MAPS_DB } from './maps.js';

// 每个模式保留独立地图池。新增地图后在对应模式的 mapPool 中登记。
const standardMaps = ['port_s', 'twin_towers', 'maginot_s', 'maginot_m', 'memory_forest', 'dust_relay', 'neon_cross', 'iron_works'];
export const MATCHMAKING = {
  fillDelaySec: 8,           // 双方都有真人后，每次加入重新计时
  botDifficulty: 'veteran',
  defaultFillBots: false
};

export const GAME_MODES = {
  practice: {
    id: 'practice', name: '战术靶场', short: '靶场', isPractice: true,
    teamSize: 1, isRoundBased: false, timeLimitSec: 3600,
    mapPool: ['range_practice']
  },
  tdm: {
    id: 'tdm', name: '团队死斗 (TDM)', short: '团队死斗',
    teamSize: 5, isRoundBased: false, targetKills: 50, timeLimitSec: 300,
    mapPool: [...standardMaps]
  },
  elimination: {
    id: 'elimination', name: '歼灭模式', short: '歼灭模式',
    teamSize: 5, isRoundBased: true, targetWins: 4, timeLimitSec: 90,
    mapPool: [...standardMaps]
  },
  solo: {
    id: 'solo', name: 'SOLO 决斗', short: 'SOLO',
    teamSize: 1, isRoundBased: true, targetWins: 5, timeLimitSec: 60,
    mapPool: [...standardMaps]
  }
};

// 军备沿用团队胜负和步战地图，装备由房间分配。
GAME_MODES.arms_race = {
  ...GAME_MODES.tdm, mapPool: [...GAME_MODES.tdm.mapPool],
  id: 'arms_race', name: '军备模式 (Arms Race)', short: '军备模式', enabled: true
};

// 热点与其他步战模式共用正式队列及私房入口，地图仍须通过区域校验。
GAME_MODES.hardpoint = {
  id:'hardpoint', name:'热点争夺 (Hardpoint)', short:'热点争夺',
  enabled:true, isRoundBased:false, scoreType:'objective', mapPool:[...hardpointMaps],
  teamSize:HARDPOINT.teamSize, timeLimitSec:HARDPOINT.timeLimitSec, targetScore:HARDPOINT.targetScore
};

export function scoreType(mode) {
  if(mode.isPractice)return 'practice';
  return mode.scoreType ?? (mode.isRoundBased?'rounds':'kills');
}
export function goalField(mode) {
  return scoreType(mode)==='objective'?'targetScore':mode.isRoundBased?'targetWins':'targetKills';
}

export function isMatchMode(mode) {
  return !!mode && !mode.isPractice && !mode.hiddenFromMatch && mode.enabled !== false;
}

export function getMapPool(mode) {
  if(mode.enabled===false)return [];
  return mode.mapPool.filter(id=>{
    if(!Object.hasOwn(MAPS_DB,id)||(!mode.isPractice&&MAPS_DB[id].hiddenFromMatch))return false;
    if(mode.id!=='hardpoint')return true;
    try{return !!validateObjectives(MAPS_DB[id])}catch{return false}
  });
}

export function resolveMapFromPool(modeId, selectedMapId) {
  const mode = Object.hasOwn(GAME_MODES, modeId) && GAME_MODES[modeId];
  if (!mode) throw new Error('未知模式');
  const pool = getMapPool(mode);
  if (!pool.length) throw new Error('该模式没有可用地图');
  if (!selectedMapId || selectedMapId === 'random') return pool[Math.floor(Math.random() * pool.length)];
  if (!pool.includes(selectedMapId)) throw new Error('该地图不在当前模式的地图池内');
  return selectedMapId;
}

export function modeGoal(mode) {
  if (mode.isPractice) return '自由练习';
  if (scoreType(mode)==='objective') return `目标 ${mode.targetScore} 分`;
  return mode.isRoundBased ? `先得 ${mode.targetWins} 分` : `目标 ${mode.targetKills} 杀`;
}

export function matchResult(mode, blue, red, remaining) {
  // 目标模式由专用规则处理达标、超时和加时。
  if (mode.isPractice || scoreType(mode)==='objective') return null;
  const target = mode.isRoundBased ? mode.targetWins : mode.targetKills;
  if (blue >= target || red >= target) {
    if(mode.isRoundBased&&blue===red)return {winner:'draw',reason:'双方同时达到目标分，本场平局'};
    const winner = blue >= target ? 'blue' : 'red';
    const team = winner === 'blue' ? '蓝队' : '红队';
    const reason = mode.isRoundBased ? `${team}率先获得 ${target} 分` : `${team}率先达成 ${target} 次击杀`;
    return { winner, reason };
  }
  if (mode.isRoundBased || remaining > 0) return null;
  if (blue === red) return { winner: 'draw', reason: '时间结束，双方击杀数持平' };
  return blue > red ? { winner: 'blue', reason: '时间结束，蓝队击杀数领先' }
    : { winner: 'red', reason: '时间结束，红队击杀数领先' };
}

export function roundResult(blueAlive, redAlive, remaining) {
  if (!blueAlive && !redAlive) return { winner: 'draw', reason: '双方同归于尽，本回合平局' };
  if (!redAlive) return { winner: 'blue', reason: '蓝队全歼对手，赢得本回合' };
  if (!blueAlive) return { winner: 'red', reason: '红队全歼对手，赢得本回合' };
  if (remaining > 0) return null;
  if (blueAlive === redAlive) return { winner: 'draw', reason: '回合时间结束，双方平局' };
  return blueAlive > redAlive ? { winner: 'blue', reason: '回合时间结束，蓝队存活人数占优' }
    : { winner: 'red', reason: '回合时间结束，红队存活人数占优' };
}

export function bothTeamsPresent(players) {
  let blue = false, red = false;
  players.forEach(p => {
    if (p.team === 'blue') blue = true;
    if (p.team === 'red') red = true;
  });
  return blue && red;
}

// PvE 独立接口预留（后续直接在此扩展关卡与房间逻辑）
export const PVE_MODES_STUB = {
  zombie_survival: {
    id: 'zombie_survival',
    name: '生化突围 (待开放)',
    stages: ['实验室 1F', '港口防线'],
    enabled: false
  }
};

