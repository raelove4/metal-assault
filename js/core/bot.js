import { getMapData } from '../config/maps.js';
import { state } from '../state.js';
import { raycastSolid } from './physics.js';

// ==================== 1. 风格标签与差异化行为配置 ====================
const BOT_STYLES = {
  aggressive: {
    name: '好战',
    idealMin: 75,
    idealMax: 185,
    healHp: 35,
    crouchShoot: false,
    highGroundBias: 0.25,
    repositionInterval: 6.5,
    dodgeChance: 0.14,
    rollChance: 0.30,
    grenadeChance: 0.032,
    burstOn: 1.05,
    burstCycle: 1.2,
    strafeSwitch: 0.45
  },
  steady: {
    name: '稳健',
    idealMin: 240,
    idealMax: 440,
    healHp: 75,
    crouchShoot: true,
    highGroundBias: 0.72,
    repositionInterval: 8.5,
    dodgeChance: 0.06,
    rollChance: 0.18,
    grenadeChance: 0.012,
    burstOn: 0.65,
    burstCycle: 1.35,
    strafeSwitch: 0.20
  },
  sneaky: {
    name: '阴险',
    idealMin: 180,
    idealMax: 380,
    healHp: 62,
    crouchShoot: true,
    highGroundBias: 0.90,
    repositionInterval: 7.0,
    dodgeChance: 0.05,
    rollChance: 0.22,
    grenadeChance: 0.020,
    burstOn: 0.85,
    burstCycle: 1.3,
    strafeSwitch: 0.15
  },
  skirmisher: {
    name: '游击',
    idealMin: 140,
    idealMax: 290,
    healHp: 58,
    crouchShoot: false,
    highGroundBias: 0.60,
    repositionInterval: 3.6,
    dodgeChance: 0.32,
    rollChance: 0.48,
    grenadeChance: 0.018,
    burstOn: 0.78,
    burstCycle: 1.25,
    strafeSwitch: 0.75
  }
};

const STYLE_KEYS = Object.keys(BOT_STYLES);

function pickRandomStyle(excludeKey = null) {
  const pool = excludeKey ? STYLE_KEYS.filter(k => k !== excludeKey) : STYLE_KEYS;
  return pool[Math.floor(Math.random() * pool.length)];
}

// 判断某坐标是否正好压在梯子口上
function isNearLadderMouth(x, y, map, padX = 48) {
  for (const l of map.ladders) {
    const lx = l.x + l.w / 2;
    if (Math.abs(x - lx) < l.w / 2 + padX && Math.abs(y - l.y) < 38) {
      return true;
    }
  }
  return false;
}

// 判断 Bot 双脚当前是否踩在梯子口禁区内
function getStandingLadderMouth(bot, map) {
  const footY = bot.y + bot.h;
  for (const l of map.ladders) {
    const lx = l.x + l.w / 2;
    if (Math.abs(bot.cx - lx) < l.w / 2 + 32 && Math.abs(footY - l.y) < 22) {
      return l;
    }
  }
  return null;
}

// 用射线探测左右哪一侧更开阔，避免脱离梯口时一头撞进死胡同
function pickClearExitDir(bot, preferredDir) {
  const hitR = raycastSolid(bot.cx, bot.cy, 0, 120);
  const hitL = raycastSolid(bot.cx, bot.cy, Math.PI, 120);
  const distR = Math.hypot(hitR.x - bot.cx, hitR.y - bot.cy);
  const distL = Math.hypot(hitL.x - bot.cx, hitL.y - bot.cy);

  if (preferredDir >= 0) {
    return (distR < 68 && distL > distR + 20) ? -1 : 1;
  } else {
    return (distL < 68 && distR > distL + 20) ? 1 : -1;
  }
}

// ==================== 2. 动态地图战术点位缓存（避开梯子口） ====================
const mapNodesCache = new WeakMap();

function getMapTacticalNodes(map) {
  if (mapNodesCache.has(map)) return mapNodesCache.get(map);

  const highNodes = [];
  const groundNodes = [];

  for (const p of map.platforms) {
    if (p.w < 70 || p.y <= 40) continue;
    const isGround = p.y >= map.groundY - 50;
    const count = Math.min(4, Math.max(1, Math.floor(p.w / 260)));
    for (let i = 0; i < count; i++) {
      const nx = p.x + (p.w / (count + 1)) * (i + 1);
      const ny = p.y - 24;
      if (isNearLadderMouth(nx, p.y, map, 46)) continue;
      const node = { x: nx, y: ny, isHigh: !isGround, minX: p.x + 28, maxX: p.x + p.w - 28 };
      if (isGround) groundNodes.push(node);
      else highNodes.push(node);
    }
  }

  if (highNodes.length === 0) {
    for (const l of map.ladders) {
      const lx = l.x + l.w / 2;
      const leftX = Math.max(40, lx - 80);
      const rightX = Math.min(map.width - 40, lx + 80);
      highNodes.push({ x: leftX, y: l.y - 24, isHigh: true, minX: 40, maxX: map.width - 40 });
      highNodes.push({ x: rightX, y: l.y - 24, isHigh: true, minX: 40, maxX: map.width - 40 });
    }
  }

  const result = { highNodes, groundNodes };
  mapNodesCache.set(map, result);
  return result;
}

function countTeammatesNear(bot, x, y, radius = 120) {
  let count = 0;
  for (const mate of state.fighters) {
    if (mate === bot || !mate.alive || mate.disconnected || mate.team !== bot.team) continue;
    if (Math.hypot(mate.cx - x, mate.cy - y) < radius) count++;
    else if (mate.aiGoal && Math.hypot(mate.aiGoal.x - x, mate.aiGoal.y - y) < radius * 0.9) count++;
  }
  return count;
}

function applyPersonalOffset(node, bot, map) {
  const offset = bot.aiPersonalOffset || 0;
  const minX = node.minX ?? 40;
  const maxX = node.maxX ?? (map.width - 40);
  let targetX = Math.max(minX, Math.min(maxX, node.x + offset));
  if (isNearLadderMouth(targetX, node.y + 24, map, 44)) {
    targetX = Math.max(minX, Math.min(maxX, node.x - offset));
  }
  return { x: targetX, y: node.y };
}

function pickTacticalGoal(bot, map, style, target) {
  const { highNodes, groundNodes } = getMapTacticalNodes(map);

  if (state.supply?.active && (bot.hp < 75 || bot.aiStyle === 'aggressive' || bot.aiStyle === 'skirmisher')) {
    if (Math.random() < 0.55) {
      return { x: state.supply.x + state.supply.w / 2, y: state.supply.y, type: 'supply' };
    }
  }

  if (highNodes.length > 0 && Math.random() < style.highGroundBias) {
    const candidates = highNodes.filter(n => Math.hypot(n.x - bot.cx, n.y - bot.cy) > 150);
    const pool = (candidates.length > 0 ? candidates : highNodes).map(n => {
      const crowd = countTeammatesNear(bot, n.x, n.y, 130);
      const centerBias = (bot.aiStyle === 'sneaky' || bot.aiStyle === 'steady')
        ? Math.abs(n.x - map.width / 2) * 0.45
        : Math.random() * 260;
      return { node: n, score: crowd * 320 + centerBias + Math.random() * 140 };
    });
    pool.sort((a, b) => a.score - b.score);
    const topK = pool.slice(0, Math.max(2, Math.ceil(pool.length * 0.45)));
    const pick = topK[Math.floor(Math.random() * topK.length)].node;
    const pos = applyPersonalOffset(pick, bot, map);
    return { x: pos.x, y: pos.y, type: 'high' };
  }

  if (bot.aiStyle === 'aggressive' && target) {
    const flankX = Math.max(40, Math.min(map.width - 40, target.cx + (bot.aiPersonalOffset || 0)));
    return { x: flankX, y: target.cy, type: 'push' };
  }

  if (groundNodes.length > 0) {
    const pool = groundNodes.map(n => ({
      node: n,
      score: countTeammatesNear(bot, n.x, n.y, 130) * 280 + Math.random() * 220
    }));
    pool.sort((a, b) => a.score - b.score);
    const pick = pool[Math.floor(Math.random() * Math.min(3, pool.length))].node;
    const pos = applyPersonalOffset(pick, bot, map);
    return { x: pos.x, y: pos.y, type: 'roam' };
  }
  return { x: map.width / 2 + (bot.aiPersonalOffset || 0), y: map.groundY - 24, type: 'roam' };
}

export function getBotInput(bot, dt) {
  const input = {
    moveX: 0,
    up: false,
    jump: false,
    down: false,
    roll: false,
    aimAngle: bot.aimAngle,
    shoot: false,
    scope: false
  };

  if (state.matchState !== 'playing' || !bot.alive || bot.disconnected) {
    bot.aiWasAlive = false;
    return input;
  }

  const map = getMapData(state.currentMapId);
  const isVeteran = (bot.difficulty || state.botDifficulty) === 'veteran';

  // ==================== 3. 重生初始化 ====================
  if (!bot.aiWasAlive || !bot.aiStyle) {
    bot.aiWasAlive = true;
    bot.aiStyle = pickRandomStyle();
    bot.aiStrafeDir = Math.random() < 0.5 ? 1 : -1;
    bot.aiPersonalOffset = (Math.random() - 0.5) * 140;
    bot.aiStuckTimer = 0;
    bot.aiEscapeTimer = 0;
    bot.aiEscapeDir = bot.aiStrafeDir;
    bot.aiLadderLockTimer = 0;
    bot.aiLadderCd = 0;
    bot.aiTargetLadder = null;
    bot.aiDodgeCd = 0;
    bot.aiAdaptTimer = 2.0 + Math.random() * 1.5;
    bot.aiGoalTimer = 0;
    bot.aiGoal = null;
    bot.aiNoLosTimer = 0;
    bot.aiBurstTimer = 0;
    bot.aiLastX = bot.x;
    bot.aiLastY = bot.y;
    bot.aiTargetSeed = Math.random() * 120;
  }

  if (bot.aiDodgeCd > 0) bot.aiDodgeCd -= dt;
  if (bot.aiLadderCd > 0) bot.aiLadderCd -= dt;

  // ==================== 4. 索敌（带分散权重） ====================
  let target = null;
  let bestScore = Infinity;
  for (const f of state.fighters) {
    if (!f.alive || f.disconnected || f.team === bot.team) continue;
    const d = Math.hypot(f.cx - bot.cx, f.cy - bot.cy);
    const sameFloorBonus = Math.abs(f.cy - bot.cy) < 70 ? -80 : 0;
    const score = d + sameFloorBonus + ((f.x + bot.aiTargetSeed) % 70);
    if (score < bestScore) {
      bestScore = score;
      target = f;
    }
  }

  const dx = target ? (target.cx - bot.cx) : 0;
  const dy = target ? (target.cy - bot.cy) : 0;
  const dist = target ? Math.hypot(dx, dy) : Infinity;
  const rawAngle = target ? Math.atan2(dy, dx) : (bot.facing > 0 ? 0 : Math.PI);

  // 视线检测
  let hasLOS = false;
  if (target && dist < 920) {
    const hit = raycastSolid(bot.cx, bot.cy, rawAngle, Math.min(dist, 950));
    const hitDist = Math.hypot(hit.x - bot.cx, hit.y - bot.cy);
    hasLOS = hitDist >= dist - 24;
  }
  if (hasLOS) bot.aiNoLosTimer = 0;
  else bot.aiNoLosTimer += dt;

  // ==================== 5. 僵局破冰：长时间无视野强制主动搜敌 ====================
  const isElimination = state.gameMode === 'elimination' || state.mode === 'elimination';
  const huntThreshold = isElimination ? 3.5 : 5.5;
  const isHunting = Boolean(target && !hasLOS && bot.aiNoLosTimer > huntThreshold);

  // 老兵局势自适应变阵
  if (isVeteran) {
    bot.aiAdaptTimer -= dt;
    if (bot.aiAdaptTimer <= 0) {
      bot.aiAdaptTimer = 2.5 + Math.random() * 1.2;
      const myScore = state.teamScore?.[bot.team] ?? 0;
      const enemyTeam = bot.team === 'blue' ? 'red' : 'blue';
      const enemyScore = state.teamScore?.[enemyTeam] ?? 0;
      const prevStyle = bot.aiStyle;

      if (bot.hp < 45) {
        bot.aiStyle = Math.random() < 0.5 ? 'skirmisher' : 'steady';
      } else if (myScore <= enemyScore - 3 || bot.aiNoLosTimer > huntThreshold) {
        bot.aiStyle = 'aggressive';
      } else if (myScore >= enemyScore + 3 && dist > 240) {
        bot.aiStyle = Math.random() < 0.5 ? 'steady' : 'sneaky';
      }

      if (bot.aiStyle !== prevStyle) bot.aiGoalTimer = 0;
    }
  }

  const style = BOT_STYLES[bot.aiStyle] || BOT_STYLES.steady;

  // ==================== 6. 定时刷新战术目标点 ====================
  bot.aiGoalTimer -= dt;
  const reachedGoal = bot.aiGoal && Math.hypot(bot.aiGoal.x - bot.cx, bot.aiGoal.y - bot.cy) < 42;
  if (isHunting) {
    // 猎杀模式：直接锁定存活敌人坐标，打破僵局
    bot.aiGoal = { x: target.cx, y: target.cy, type: 'hunt' };
  } else if (!bot.aiGoal || bot.aiGoal.type === 'hunt' || bot.aiGoalTimer <= 0 || (reachedGoal && bot.aiStyle === 'skirmisher')) {
    bot.aiGoal = pickTacticalGoal(bot, map, style, target);
    bot.aiGoalTimer = style.repositionInterval * (0.8 + Math.random() * 0.4);
  }

  // 定时战术思考
  bot.aiThinkTimer -= dt;
  if (bot.aiThinkTimer <= 0) {
    bot.aiThinkTimer = isVeteran ? (0.3 + Math.random() * 0.25) : (0.55 + Math.random() * 0.45);
    if (Math.random() < style.strafeSwitch) bot.aiStrafeDir *= -1;

    if (bot.hp < style.healHp && bot.gadgetCharges > 0 && bot.gadgetCd <= 0) {
      bot.useGadget();
    }
    const reloadThresh = bot.aiStyle === 'steady' ? 0.5 : 0.3;
    if (!hasLOS && !bot.weapon.isMelee && bot.ammo[bot.weaponIdx] < bot.weapon.mag * reloadThresh) {
      bot.startReload();
    }
  }

  // ==================== 7. 下半身移动与立体寻路 ====================
  const standingLadder = getStandingLadderMouth(bot, map);
  const wantsDown = Boolean(bot.aiGoal && (bot.aiGoal.y - bot.cy > 65));

  const prioritizeGoal = isHunting || (bot.aiGoal && !reachedGoal && (
    !hasLOS ||
    (bot.aiGoal.type === 'high' && (bot.aiStyle === 'sneaky' || bot.aiStyle === 'steady') && dist > 230) ||
    (bot.aiStyle === 'skirmisher' && dist > 180)
  ));

  if (bot.aiEscapeTimer > 0) {
    bot.aiEscapeTimer -= dt;
    input.up = false;
    input.down = false;
    input.moveX = bot.aiEscapeDir;
  } else if (bot.aiLadderLockTimer > 0 && bot.aiTargetLadder) {
    bot.aiLadderLockTimer -= dt;
    const l = bot.aiTargetLadder;
    const lx = l.x + l.w / 2;
    if (bot.y + bot.h <= l.y + 12) {
      bot.aiLadderLockTimer = 0;
      bot.aiTargetLadder = null;
      bot.aiLadderCd = 1.5; // 刚出梯口，1.5 秒内禁止再次吸回梯子
      const prefDir = (bot.aiGoal && Math.abs(bot.aiGoal.x - bot.cx) > 15)
        ? (bot.aiGoal.x > bot.cx ? 1 : -1)
        : (dx !== 0 ? (dx > 0 ? 1 : -1) : bot.aiStrafeDir);
      bot.aiEscapeDir = pickClearExitDir(bot, prefDir);
      bot.aiEscapeTimer = 0.55;
      input.moveX = bot.aiEscapeDir;
    } else if (Math.abs(lx - bot.cx) > 12) {
      input.moveX = lx > bot.cx ? 1 : -1;
    } else {
      input.up = true;
      input.moveX = 0;
    }
  } else if (prioritizeGoal) {
    const gx = bot.aiGoal.x - bot.cx;
    const gy = bot.aiGoal.y - bot.cy;

    if (gy < -55 && bot.aiLadderCd <= 0) {
      let bestLadder = null;
      let bestLScore = Infinity;
      for (const l of map.ladders) {
        const canClimbHigher = (l.y < bot.y + bot.h - 22) && (l.y + l.h >= bot.y - 16);
        if (!canClimbHigher) continue;
        const lx = l.x + l.w / 2;
        const crowd = countTeammatesNear(bot, lx, l.y, 85) + countTeammatesNear(bot, lx, l.y + l.h / 2, 70);
        const score = Math.abs(lx - bot.cx) + Math.abs(lx - bot.aiGoal.x) * 0.4 + crowd * 280;
        if (score < bestLScore) {
          bestLScore = score;
          bestLadder = l;
        }
      }
      if (bestLadder) {
        const lx = bestLadder.x + bestLadder.w / 2;
        if (Math.abs(lx - bot.cx) > 14) {
          input.moveX = lx > bot.cx ? 1 : -1;
        } else {
          bot.aiTargetLadder = bestLadder;
          bot.aiLadderLockTimer = 1.6;
          input.up = true;
          input.moveX = 0;
        }
      } else {
        input.moveX = Math.abs(gx) > 24 ? (gx > 0 ? 1 : -1) : bot.aiStrafeDir;
        const jumpableAbove = bot.onGround && map.platforms.some(p =>
          p.type === 'oneWay' &&
          bot.cx >= p.x - 20 && bot.cx <= p.x + p.w + 20 &&
          p.y < bot.y && p.y > bot.y - 105
        );
        if (jumpableAbove) input.jump = true;
      }
    } else if (gy > 65) {
      input.moveX = Math.abs(gx) > 24 ? (gx > 0 ? 1 : -1) : bot.aiStrafeDir;
      const onOneWay = bot.onGround && map.platforms.some(p =>
        p.type === 'oneWay' &&
        bot.x + bot.w > p.x && bot.x < p.x + p.w &&
        Math.abs((bot.y + bot.h) - p.y) <= 6
      );
      if (onOneWay) {
        input.down = true;
        input.jump = true;
      }
    } else {
      input.moveX = Math.abs(gx) > 24 ? (gx > 0 ? 1 : -1) : 0;
    }
  } else if (hasLOS && target) {
    const idealMin = bot.weapon.isMelee ? 25 : style.idealMin;
    const idealMax = bot.weapon.hasScope ? Math.max(420, style.idealMax) : style.idealMax;

    if (dist > idealMax) {
      input.moveX = dx > 0 ? 1 : -1;
    } else if (dist < idealMin) {
      input.moveX = dx > 0 ? -1 : 1;
    } else {
      if (style.crouchShoot && bot.onGround && !standingLadder) {
        input.moveX = 0;
        input.down = true;
      } else {
        input.moveX = bot.aiStrafeDir;
      }
    }
  } else {
    if (style.crouchShoot && bot.onGround && bot.aiGoalTimer > 1.5 && !standingLadder) {
      input.moveX = 0;
      input.down = true;
    } else {
      bot.aiGoalTimer = 0;
    }
  }

  // ==================== 8. 队友防重叠散开 ====================
  if (!input.up && bot.aiLadderLockTimer <= 0 && bot.aiEscapeTimer <= 0) {
    for (const mate of state.fighters) {
      if (mate === bot || !mate.alive || mate.disconnected || mate.team !== bot.team) continue;
      const mdx = bot.cx - mate.cx;
      const mdy = Math.abs(bot.cy - mate.cy);
      if (mdy < 38 && Math.abs(mdx) < 38) {
        input.down = false;
        const pushDir = Math.abs(mdx) > 1 ? (mdx > 0 ? 1 : -1) : (String(bot.id) > String(mate.id) ? 1 : -1);
        input.moveX = pushDir;
        break;
      }
    }
  }

  // ==================== 9. 梯口禁区最高优先级强制排斥（根治梯口堆叠） ====================
  if (standingLadder && !input.up && bot.aiLadderLockTimer <= 0 && !wantsDown) {
    if (bot.aiEscapeTimer <= 0) {
      const prefDir = (bot.aiGoal && Math.abs(bot.aiGoal.x - bot.cx) > 20)
        ? (bot.aiGoal.x > bot.cx ? 1 : -1)
        : bot.aiStrafeDir;
      bot.aiEscapeDir = pickClearExitDir(bot, prefDir);
      bot.aiEscapeTimer = 0.5;
    }
    input.down = false;
    input.moveX = bot.aiEscapeDir;
  }

  // ==================== 10. 越障跳跃与卡死脱困 ====================
  const moved = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
  if (moved < 1.0 && (input.moveX !== 0 || input.up) && bot.aiEscapeTimer <= 0) {
    bot.aiStuckTimer += dt;
    if (bot.aiStuckTimer > 0.25 && bot.aiStuckTimer < 0.35 && bot.onGround && !input.up) {
      input.jump = true;
    }
    if (bot.aiStuckTimer > 0.7) {
      bot.aiLadderLockTimer = 0;
      bot.aiTargetLadder = null;
      bot.aiLadderCd = 1.2;
      bot.aiGoalTimer = 0;
      bot.aiStrafeDir *= -1;
      bot.aiEscapeDir = pickClearExitDir(bot, bot.aiStrafeDir);
      bot.aiEscapeTimer = 0.65;
      bot.aiStuckTimer = 0;
      input.up = false;
      input.down = false;
      input.moveX = bot.aiEscapeDir;
    }
  } else if (moved >= 1.0) {
    bot.aiStuckTimer = 0;
  }
  bot.aiLastX = bot.x;
  bot.aiLastY = bot.y;

  // ==================== 11. 上半身：瞄准、开火与受击身法（与脱离梯口并行） ====================
  const aimJitter = isVeteran ? 0.045 : 0.14;
  if (hasLOS && target) {
    input.aimAngle = rawAngle + (Math.random() - 0.5) * aimJitter;
    if (bot.weapon.hasScope && dist > 260) input.scope = true;

    if (isVeteran) {
      input.shoot = true;
    } else {
      bot.aiBurstTimer += dt;
      if (bot.aiBurstTimer > style.burstCycle) bot.aiBurstTimer = 0;
      input.shoot = bot.aiBurstTimer < style.burstOn;
    }

    if (bot.hitFlash > 0 && bot.aiDodgeCd <= 0) {
      const rollP = isVeteran ? style.rollChance : style.rollChance * 0.35;
      const jumpP = isVeteran ? style.dodgeChance : style.dodgeChance * 0.4;
      if (Math.random() < rollP) {
        input.roll = true;
        bot.aiDodgeCd = 1.4;
      } else if (bot.onGround && Math.random() < jumpP) {
        input.jump = true;
        bot.aiDodgeCd = 1.2;
      }
    }

    if (isVeteran && dist > 150 && dist < 440 && bot.grenades > 0 && bot.grenadeCd <= 0 && Math.random() < style.grenadeChance) {
      bot.aimAngle = rawAngle;
      bot.throwGrenade();
    }
  } else {
    input.aimAngle = input.moveX >= 0 ? 0 : Math.PI;
  }

  return input;
}