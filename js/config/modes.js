export const GAME_MODES = {
  practice: {
    id: 'practice',
    name: '战术靶场',
    short: '靶场',
    isPractice: true,
    isRoundBased: false,
    teamSize: 1,
    targetKills: 9999,
    timeLimitSec: 3600,
    checkVictory: () => null
  },
  
  tdm: {
    id: 'tdm',
    name: '团队死斗 (TDM)',
    short: '团队死斗',
    teamSize: 5,
    isRoundBased: false,
    targetKills: 25,
    timeLimitSec: 300,
   mapPool: ['port_s', 'twin_towers', 'maginot_s', 'maginot_m', 'memory_forest'],
    checkVictory(state) {
      if (state.teamScore.blue >= this.targetKills) return { winner: 'blue', reason: `蓝队率先达成 ${this.targetKills} 次击杀` };
      if (state.teamScore.red >= this.targetKills) return { winner: 'red', reason: `红队率先达成 ${this.targetKills} 次击杀` };
      if (state.matchTimeLeft <= 0) {
        if (state.teamScore.blue > state.teamScore.red) return { winner: 'blue', reason: '时间结束，蓝队击杀数领先' };
        if (state.teamScore.red > state.teamScore.blue) return { winner: 'red', reason: '时间结束，红队击杀数领先' };
        return { winner: 'draw', reason: '时间结束，双方击杀数持平' };
      }
      return null;
    }
  },

  elimination: {
    id: 'elimination',
    name: '歼灭模式 (5v5)',
    short: '歼灭模式',
    teamSize: 5,
    isRoundBased: true,
    targetWins: 4,
    roundTimeSec: 90,
    timeLimitSec: 90,
    mapPool: ['port_s', 'twin_towers', 'maginot_s', 'maginot_m', 'memory_forest'],
    checkVictory(state) {
      if (state.teamScore.blue >= this.targetWins) return { winner: 'blue', reason: `蓝队率先赢得 ${this.targetWins} 个回合` };
      if (state.teamScore.red >= this.targetWins) return { winner: 'red', reason: `红队率先赢得 ${this.targetWins} 个回合` };
      return null;
    }
  },

  solo: {
    id: 'solo',
    name: 'SOLO 决斗 (1v1)',
    short: 'SOLO 1v1',
    teamSize: 1,
    isRoundBased: true,
    targetWins: 5,
    roundTimeSec: 60,
    timeLimitSec: 60,
    mapPool: ['port_s', 'twin_towers', 'maginot_s', 'maginot_m', 'memory_forest'],
    checkVictory(state) {
      if (state.teamScore.blue >= this.targetWins) return { winner: 'blue', reason: `你在 1v1 决斗中率先赢得 ${this.targetWins} 个回合` };
      if (state.teamScore.red >= this.targetWins) return { winner: 'red', reason: `对手率先赢得 ${this.targetWins} 个回合` };
      return null;
    }
  }
};

// PvE 独立接口预留（后续直接在此扩展关卡与房间逻辑）
export const PVE_MODES_STUB = {
  zombie_survival: {
    id: 'zombie_survival',
    name: '生化突围 (待开放)',
    stages: ['实验室 1F', '港口防线'],
    enabled: false
  }
};

export function resolveMapFromPool(modeId, selectedMapId) {
  const mode = GAME_MODES[modeId] || GAME_MODES.tdm;
  const pool = mode.mapPool || ['port_s'];
  if (selectedMapId && selectedMapId !== 'random' && pool.includes(selectedMapId)) {
    return selectedMapId;
  }
  return pool[Math.floor(Math.random() * pool.length)];
}