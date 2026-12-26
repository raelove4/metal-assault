// node tests/bot-benchmark.mjs，独立运行。固定种子，无伤害结算，测量行为而非胜率。
import { BotSimulation } from '../server/game/botSim.js';
import { GAME_MODES } from '../js/config/modes.js';

const original = Math.random;
function simulate(map, seed, n, stats) {
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2**32);
  const sim = new BotSimulation();
  const players = new Map();
  for (let j = 0; j < n; j++) {
    const id = String(j);
    players.set(id, {id, team:j<n/2?'blue':'red', difficulty:'normal', isBot:true, alive:true, hp:100});
  }
  sim.initForMatch(map, players);
  const bots = [...sim.bots.values()];
  const last = new Map();
  let first = 0;
  for (let frame = 1; frame <= 1200; frame++) {
    sim.step(1/30, 'playing', players, 'elimination', {
      onShoot() { first ||= frame; }, onHit() {}, onBlast() {}
    });
    if (n !== 10 || frame % 15) continue;
    // 每半秒按队伍、梯子累计超出一人的人数。
    for (const l of sim.map.ladders) {
      for (const team of ['blue','red']) {
        const count = bots.filter(b => b.team === team && Math.abs(b.cx-l.x-l.w/2) < l.w/2+20 &&
          b.y+b.h >= l.y-25 && b.y <= l.y+l.h+10).length;
        stats.crowd += Math.max(0, count-1);
      }
    }
    if (frame % 90) continue;
    for (const b of bots) {
      const prev = last.get(b);
      if (prev && Math.hypot(prev.x-b.x, prev.y-b.y)<50 && b.aiNoLosTimer>=3) stats.still++;
      last.set(b, {x:b.x, y:b.y});
    }
  }
  if (n === 2) {
    if (first) stats.duelsWithFire++;
    stats.waitFrames += first || 1200;
  }
}
try {
  for (const map of GAME_MODES.tdm.mapPool) {
    const stats = {crowd:0, still:0, duelsWithFire:0, waitFrames:0};
    for (let i=1; i<=6; i++) {
      simulate(map, i, 10, stats);
      simulate(map, i, 2, stats);
    }
    console.log(map, stats, '单挑平均首枪秒数', (stats.waitFrames/180).toFixed(2));
  }
} finally {
  Math.random = original;
}
