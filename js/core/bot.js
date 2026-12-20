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
    crouchShoot: false,      // 站立移动强攻
    highGroundBias: 0.25,    // 偶尔走高台，主要正面压迫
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
    crouchShoot: true,       // 到位后主动下蹲架枪（散布减半）
    highGroundBias: 0.72,    // 强偏好占领高台架枪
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
    crouchShoot: true,       // 高台蹲伏阴人
    highGroundBias: 0.90,    // 极高概率优先爬上最高平台/树梢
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
    highGroundBias: 0.60,    // 上下楼层频繁切换
    repositionInterval: 3.6, // 每 3.6 秒强制换点打游击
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

// ==================== 2. 动态地图战术点位缓存（兼容所有官方图与编辑器自制图） ====================
const mapNodesCache = new WeakMap();

function getMapTacticalNodes(map) {
  if (mapNodesCache.has(map)) return mapNodesCache.get(map);

  const highNodes = [];
  const groundNodes = [];

  for (const p of map.platforms) {
    // 排除外墙边界和太窄的装饰块
    if (p.w < 70 || p.y <= 40) continue;
    const isGround = p.y >= map.groundY - 50;
    const count = Math.min(3, Math.max(1, Math.floor(p.w / 320)));
    for (let i = 0; i < count; i++) {
      const nx = p.x + (p.w / (count + 1)) * (i + 1);
      const ny = p.y - 24;
      if (isGround) groundNodes.push({ x: nx, y: ny, isHigh: false });
      else highNodes.push({ x: nx, y: ny, isHigh: true });
    }
  }

  // 同时把梯子顶端作为天然高台接入点
  for (const l of map.ladders) {
    highNodes.push({ x: l.x + l.w / 2, y: l.y - 24, isHigh: true });
  }

  const result = { highNodes, groundNodes };
  mapNodesCache.set(map, result);
  return result;
}

// 根据风格为 Bot 挑选下一个战术目标点
function pickTacticalGoal(bot, map, style, target) {
  const { highNodes, groundNodes } = getMapTacticalNodes(map);

  // 1. 补给箱刷新且距离合理时，好战/游击/残血单位优先去抢
  if (state.supply?.active && (bot.hp < 75 || bot.aiStyle === 'aggressive' || bot.aiStyle === 'skirmisher')) {
    if (Math.random() < 0.55) {
      return { x: state.supply.x + state.supply.w / 2, y: state.supply.y, type: 'supply' };
    }
  }

  // 2. 按风格高台偏好选择高平台制高点
  if (highNodes.length > 0 && Math.random() < style.highGroundBias) {
    // 尽量挑选离自己当前位置有一定距离的高台（避免原地踏步）
    const candidates = highNodes.filter(n => Math.hypot(n.x - bot.cx, n.y - bot.cy) > 160);
    const pool = candidates.length > 0 ? candidates : highNodes;
    // 稳健/阴险偏好偏中场的高点；游击随机全图高点
    if (bot.aiStyle === 'sneaky' || bot.aiStyle === 'steady') {
      pool.sort((a, b) => Math.abs(a.x - map.width / 2) - Math.abs(b.x - map.width / 2));
      const topK = pool.slice(0, Math.max(2, Math.ceil(pool.length * 0.6)));
      const pick = topK[Math.floor(Math.random() * topK.length)];
      return { x: pick.x, y: pick.y, type: 'high' };
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { x: pick.x, y: pick.y, type: 'high' };
  }

  // 3. 好战风格：直接压向敌人所在区域或敌方半场
  if (bot.aiStyle === 'aggressive' && target) {
    return { x: target.cx, y: target.cy, type: 'push' };
  }

  // 4. 其余情况：在地面中场/侧翼点位之间机动，不再死板一条路冲家
  if (groundNodes.length > 0) {
    const pick = groundNodes[Math.floor(Math.random() * groundNodes.length)];
    return { x: pick.x, y: pick.y, type: 'roam' };
  }
  return { x: map.width / 2, y: map.groundY - 24, type: 'roam' };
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
    bot.aiStuckTimer = 0;
    bot.aiEscapeTimer = 0;
    bot.aiEscapeDir = bot.aiStrafeDir;
    bot.aiLadderLockTimer = 0;
    bot.aiTargetLadder = null;
    bot.aiDodgeCd = 0;
    bot.aiAdaptTimer = 2.0 + Math.random() * 1.5;
    bot.aiGoalTimer = 0; // 重生立刻分配一个战术目标点
    bot.aiGoal = null;
    bot.aiNoLosTimer = 0;
    bot.aiBurstTimer = 0;
    bot.aiLastX = bot.x;
    bot.aiLastY = bot.y;
    bot.aiTargetSeed = Math.random() * 120;
  }

  if (bot.aiDodgeCd > 0) bot.aiDodgeCd -= dt;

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

  // ==================== 5. 老兵局势自适应变阵 ====================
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
      } else if (myScore <= enemyScore - 3) {
        bot.aiStyle = 'aggressive';
      } else if (myScore >= enemyScore + 3 && dist > 240) {
        bot.aiStyle = Math.random() < 0.5 ? 'steady' : 'sneaky';
      } else if (bot.aiNoLosTimer > 4.5) {
        bot.aiStyle = Math.random() < 0.55 ? 'skirmisher' : 'sneaky';
      }

      // 风格切换时立刻刷新战术目标点
      if (bot.aiStyle !== prevStyle) bot.aiGoalTimer = 0;
    }
  }

  const style = BOT_STYLES[bot.aiStyle] || BOT_STYLES.steady;

  // ==================== 6. 定时刷新战术目标点（提升探索度与多变路线） ====================
  bot.aiGoalTimer -= dt;
  const reachedGoal = bot.aiGoal && Math.hypot(bot.aiGoal.x - bot.cx, bot.aiGoal.y - bot.cy) < 42;
  if (!bot.aiGoal || bot.aiGoalTimer <= 0 || (reachedGoal && bot.aiStyle === 'skirmisher')) {
    bot.aiGoal = pickTacticalGoal(bot, map, style, target);
    bot.aiGoalTimer = style.repositionInterval * (0.8 + Math.random() * 0.4);
  }

  // 定时战术思考（吃药、换弹、走位方向）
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

  // ==================== 7. 移动与立体寻路（核心：主动上高台 + 风格差异化交战） ====================
  // 判断当前是否应该优先前往战术高台/换点（即使远处有敌人也不中断上高台）
  const prioritizeGoal = bot.aiGoal && !reachedGoal && (
    !hasLOS ||
    (bot.aiGoal.type === 'high' && (bot.aiStyle === 'sneaky' || bot.aiStyle === 'steady') && dist > 230) ||
    (bot.aiStyle === 'skirmisher' && dist > 180)
  );

  if (bot.aiEscapeTimer > 0) {
    bot.aiEscapeTimer -= dt;
    input.up = false;
    input.down = false;
    input.moveX = bot.aiEscapeDir;
  } else if (bot.aiLadderLockTimer > 0 && bot.aiTargetLadder) {
    // 爬梯锁定：爬到顶端后强制水平迈出，杜绝梯口卡死
    bot.aiLadderLockTimer -= dt;
    const l = bot.aiTargetLadder;
    const lx = l.x + l.w / 2;
    if (bot.y + bot.h <= l.y + 10) {
      bot.aiLadderLockTimer = 0;
      bot.aiTargetLadder = null;
      bot.aiEscapeDir = (bot.aiGoal ? bot.aiGoal.x - bot.cx : dx) >= 0 ? 1 : -1;
      bot.aiEscapeTimer = 0.45;
      input.moveX = bot.aiEscapeDir;
    } else if (Math.abs(lx - bot.cx) > 12) {
      input.moveX = lx > bot.cx ? 1 : -1;
    } else {
      input.up = true;
      input.moveX = 0;
    }
  } else if (prioritizeGoal) {
    // 目标驱动导航：主动利用梯子/单向台前往高平台或侧翼点
    const gx = bot.aiGoal.x - bot.cx;
    const gy = bot.aiGoal.y - bot.cy;

    if (gy < -55) {
      // 目标在高处：寻找当前层可攀爬的最近梯子
      let bestLadder = null;
      let bestLDist = Infinity;
      for (const l of map.ladders) {
        const canClimbHigher = (l.y < bot.y + bot.h - 22) && (l.y + l.h >= bot.y - 16);
        if (!canClimbHigher) continue;
        // 综合考虑离自己近 + 离目标近
        const lx = l.x + l.w / 2;
        const score = Math.abs(lx - bot.cx) + Math.abs(lx - bot.aiGoal.x) * 0.4;
        if (score < bestLDist) {
          bestLDist = score;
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
        // 没梯子时朝目标走，若头顶有低矮可跳上的单向台则起跳
        input.moveX = Math.abs(gx) > 24 ? (gx > 0 ? 1 : -1) : bot.aiStrafeDir;
        const jumpableAbove = bot.onGround && map.platforms.some(p =>
          p.type === 'oneWay' &&
          bot.cx >= p.x - 20 && bot.cx <= p.x + p.w + 20 &&
          p.y < bot.y && p.y > bot.y - 105
        );
        if (jumpableAbove) input.jump = true;
      }
    } else if (gy > 65) {
      // 目标在低处：脚下是单向台就穿下去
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
    // 交战姿态控制：不同风格差异化明显
    const idealMin = bot.weapon.isMelee ? 25 : style.idealMin;
    const idealMax = bot.weapon.hasScope ? Math.max(420, style.idealMax) : style.idealMax;

    if (dist > idealMax) {
      input.moveX = dx > 0 ? 1 : -1;
    } else if (dist < idealMin) {
      input.moveX = dx > 0 ? -1 : 1;
    } else {
      if (style.crouchShoot && bot.onGround) {
        // 稳健/阴险到位后主动下蹲稳稳架枪（散布减半）
        input.moveX = 0;
        input.down = true;
      } else {
        input.moveX = bot.aiStrafeDir;
      }
    }
  } else {
    // 已到达战术点但暂无视野：稳健/阴险短暂架枪，其他风格立刻换点
    if (style.crouchShoot && bot.onGround && bot.aiGoalTimer > 1.5) {
      input.moveX = 0;
      input.down = true;
    } else {
      bot.aiGoalTimer = 0;
    }
  }

  // ==================== 8. 队友防重叠散开 ====================
  if (!input.up && !input.down) {
    for (const mate of state.fighters) {
      if (mate === bot || !mate.alive || mate.disconnected || mate.team !== bot.team) continue;
      const mdx = bot.cx - mate.cx;
      const mdy = Math.abs(bot.cy - mate.cy);
      if (mdy < 36 && Math.abs(mdx) < 34) {
        input.moveX = mdx >= 0 ? 1 : -1;
        break;
      }
    }
  }

  // ==================== 9. 越障跳跃与卡死脱困 ====================
  const moved = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
  if (moved < 1.0 && (input.moveX !== 0 || input.up) && bot.aiEscapeTimer <= 0) {
    bot.aiStuckTimer += dt;
    if (bot.aiStuckTimer > 0.25 && bot.aiStuckTimer < 0.35 && bot.onGround && !input.up) {
      input.jump = true;
    }
    if (bot.aiStuckTimer > 0.7) {
      bot.aiLadderLockTimer = 0;
      bot.aiTargetLadder = null;
      bot.aiGoalTimer = 0; // 卡死时直接放弃当前目标点，换一条新路
      bot.aiStrafeDir *= -1;
      bot.aiEscapeDir = bot.aiStrafeDir;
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

  // ==================== 10. 瞄准、开火与受击身法 ====================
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