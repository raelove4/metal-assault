import { getMapData } from '../config/maps.js';
import { state } from '../state.js';
import { raycastSolid } from './physics.js';

// ==================== 风格标签配置 ====================
const BOT_STYLES = {
  aggressive: {
    name: '好战',
    idealMin: 95,
    idealMax: 220,
    healHp: 40,
    dodgeChance: 0.12,
    rollChance: 0.25,
    grenadeChance: 0.025,
    burstOn: 0.95,
    burstCycle: 1.2,
    strafeSwitch: 0.35
  },
  steady: {
    name: '稳健',
    idealMin: 210,
    idealMax: 390,
    healHp: 72,
    dodgeChance: 0.08,
    rollChance: 0.18,
    grenadeChance: 0.012,
    burstOn: 0.72,
    burstCycle: 1.35,
    strafeSwitch: 0.25
  },
  sneaky: {
    name: '阴险',
    idealMin: 170,
    idealMax: 340,
    healHp: 60,
    dodgeChance: 0.06,
    rollChance: 0.22,
    grenadeChance: 0.018,
    burstOn: 0.85,
    burstCycle: 1.3,
    strafeSwitch: 0.18
  },
  skirmisher: {
    name: '游击',
    idealMin: 150,
    idealMax: 300,
    healHp: 58,
    dodgeChance: 0.28,
    rollChance: 0.42,
    grenadeChance: 0.015,
    burstOn: 0.78,
    burstCycle: 1.25,
    strafeSwitch: 0.65
  }
};

const STYLE_KEYS = Object.keys(BOT_STYLES);

function pickRandomStyle(excludeKey = null) {
  const pool = excludeKey ? STYLE_KEYS.filter(k => k !== excludeKey) : STYLE_KEYS;
  return pool[Math.floor(Math.random() * pool.length)];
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

  // ==================== 1. 重生检测与状态初始化 ====================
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
    bot.aiNoLosTimer = 0;
    bot.aiBurstTimer = 0;
    bot.aiLastX = bot.x;
    bot.aiLastY = bot.y;
    bot.aiTargetSeed = Math.random() * 120; // 用于轻微分散同队目标选择
  }

  if (bot.aiDodgeCd > 0) bot.aiDodgeCd -= dt;

  // ==================== 2. 索敌（带轻微分散权重，避免全员死盯同一人） ====================
  let target = null;
  let bestScore = Infinity;
  for (const f of state.fighters) {
    if (!f.alive || f.disconnected || f.team === bot.team) continue;
    const d = Math.hypot(f.cx - bot.cx, f.cy - bot.cy);
    const sameFloorBonus = Math.abs(f.cy - bot.cy) < 70 ? -90 : 0;
    const score = d + sameFloorBonus + ((f.x + bot.aiTargetSeed) % 70);
    if (score < bestScore) {
      bestScore = score;
      target = f;
    }
  }

  // 场上无敌人时按路点巡逻
  if (!target) {
    if (bot.x < 180) bot.aiMoveDir = 1;
    else if (bot.x > map.width - 180) bot.aiMoveDir = -1;
    input.moveX = bot.aiMoveDir || 1;
    input.aimAngle = input.moveX > 0 ? 0 : Math.PI;
    return input;
  }

  const dx = target.cx - bot.cx;
  const dy = target.cy - bot.cy;
  const dist = Math.hypot(dx, dy);
  const rawAngle = Math.atan2(dy, dx);

  // ==================== 3. 视线检测 ====================
  const hit = raycastSolid(bot.cx, bot.cy, rawAngle, Math.min(dist, 950));
  const hitDist = Math.hypot(hit.x - bot.cx, hit.y - bot.cy);
  const hasLOS = hitDist >= dist - 24 && dist < 900;

  if (hasLOS) bot.aiNoLosTimer = 0;
  else bot.aiNoLosTimer += dt;

  // ==================== 4. 老兵局势自适应切换风格 ====================
  if (isVeteran) {
    bot.aiAdaptTimer -= dt;
    if (bot.aiAdaptTimer <= 0) {
      bot.aiAdaptTimer = 2.5 + Math.random() * 1.2;
      const myScore = state.teamScore?.[bot.team] ?? 0;
      const enemyTeam = bot.team === 'blue' ? 'red' : 'blue';
      const enemyScore = state.teamScore?.[enemyTeam] ?? 0;

      if (bot.hp < 45) {
        // 残血转游击或稳健保命
        bot.aiStyle = Math.random() < 0.5 ? 'skirmisher' : 'steady';
      } else if (myScore <= enemyScore - 3) {
        // 团队落后：转好战强攻抢分
        bot.aiStyle = 'aggressive';
      } else if (myScore >= enemyScore + 3 && dist > 240) {
        // 团队领先：转稳健或阴险控图
        bot.aiStyle = Math.random() < 0.5 ? 'steady' : 'sneaky';
      } else if (bot.aiNoLosTimer > 4.0) {
        // 长时间找不到人：转阴险绕后或好战推进
        bot.aiStyle = Math.random() < 0.6 ? 'sneaky' : 'aggressive';
      }
    }
  }

  const style = BOT_STYLES[bot.aiStyle] || BOT_STYLES.steady;

  // ==================== 5. 定时战术思考（换弹/道具/走位切换） ====================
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

  // ==================== 6. 移动、梯子防卡死与跨层寻路 ====================
  if (bot.aiEscapeTimer > 0) {
    // 强制水平脱离（离开梯口或卡点）
    bot.aiEscapeTimer -= dt;
    input.up = false;
    input.down = false;
    input.moveX = bot.aiEscapeDir;
  } else if (bot.aiLadderLockTimer > 0 && bot.aiTargetLadder) {
    // 爬梯锁定状态：避免在梯口被视线闪烁打断
    bot.aiLadderLockTimer -= dt;
    const l = bot.aiTargetLadder;
    const lx = l.x + l.w / 2;

    if (bot.y + bot.h <= l.y + 10) {
      // 已到达梯子顶端：立刻松开梯子并水平迈出 0.45 秒
      bot.aiLadderLockTimer = 0;
      bot.aiTargetLadder = null;
      bot.aiEscapeDir = dx >= 0 ? 1 : -1;
      bot.aiEscapeTimer = 0.45;
      input.moveX = bot.aiEscapeDir;
    } else if (Math.abs(lx - bot.cx) > 12) {
      input.moveX = lx > bot.cx ? 1 : -1;
    } else {
      input.up = true;
      input.moveX = 0;
    }
  } else if (hasLOS) {
    // 有视线：按当前风格控制交战距离
    const idealMin = bot.weapon.isMelee ? 25 : style.idealMin;
    const idealMax = bot.weapon.hasScope ? Math.max(400, style.idealMax) : style.idealMax;

    if (dist > idealMax) {
      input.moveX = dx > 0 ? 1 : -1;
    } else if (dist < idealMin) {
      input.moveX = dx > 0 ? -1 : 1;
    } else {
      // 阴险风格在合适距离倾向原地架枪，其他风格左右走位
      input.moveX = bot.aiStyle === 'sneaky' ? 0 : bot.aiStrafeDir;
    }
  } else {
    // 无视线：跨层寻路或推进
    const wantClimb = dy < -65 || (bot.aiStyle === 'sneaky' && Math.abs(dy) < 50 && bot.aiNoLosTimer > 2.5);
    if (wantClimb) {
      let bestLadder = null;
      let bestLDist = Infinity;
      for (const l of map.ladders) {
        const canClimbHigher = (l.y < bot.y + bot.h - 22) && (l.y + l.h >= bot.y - 12);
        if (!canClimbHigher) continue;
        const dL = Math.abs((l.x + l.w / 2) - bot.cx);
        if (dL < bestLDist) {
          bestLDist = dL;
          bestLadder = l;
        }
      }
      if (bestLadder) {
        const lx = bestLadder.x + bestLadder.w / 2;
        if (Math.abs(lx - bot.cx) > 14) {
          input.moveX = lx > bot.cx ? 1 : -1;
        } else {
          bot.aiTargetLadder = bestLadder;
          bot.aiLadderLockTimer = 1.2;
          input.up = true;
          input.moveX = 0;
        }
      } else {
        input.moveX = Math.abs(dx) > 28 ? (dx > 0 ? 1 : -1) : bot.aiStrafeDir;
      }
    } else if (dy > 65) {
      // 目标在下方：加 28px 死区防止在目标正上方左右抽搐
      input.moveX = Math.abs(dx) > 28 ? (dx > 0 ? 1 : -1) : bot.aiStrafeDir;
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
      input.moveX = Math.abs(dx) > 28 ? (dx > 0 ? 1 : -1) : bot.aiStrafeDir;
    }
  }

  // ==================== 7. 队友防重叠散开（解决出生点/梯口扎堆） ====================
  if (!input.up) {
    for (const mate of state.fighters) {
      if (mate === bot || !mate.alive || mate.disconnected || mate.team !== bot.team) continue;
      const mdx = bot.cx - mate.cx;
      const mdy = Math.abs(bot.cy - mate.cy);
      if (mdy < 36 && Math.abs(mdx) < 34) {
        // 距离过近时施加横向散开
        input.moveX = mdx >= 0 ? 1 : -1;
        break;
      }
    }
  }

  // ==================== 8. 合理跳跃与卡墙脱困（仅越障或受击躲避，绝不无故乱跳） ====================
  const moved = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
  if (moved < 1.0 && (input.moveX !== 0 || input.up) && bot.aiEscapeTimer <= 0) {
    bot.aiStuckTimer += dt;
    // 移动受阻 0.25s：尝试跳上矮掩体/台阶
    if (bot.aiStuckTimer > 0.25 && bot.aiStuckTimer < 0.35 && bot.onGround && !input.up) {
      input.jump = true;
    }
    // 持续卡死 0.7s：强制取消爬梯并反向脱离
    if (bot.aiStuckTimer > 0.7) {
      bot.aiLadderLockTimer = 0;
      bot.aiTargetLadder = null;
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

  // ==================== 9. 瞄准、开火与受击身法 ====================
  const aimJitter = isVeteran ? 0.045 : 0.14;
  if (hasLOS) {
    input.aimAngle = rawAngle + (Math.random() - 0.5) * aimJitter;
    if (bot.weapon.hasScope && dist > 260) input.scope = true;

    if (isVeteran) {
      input.shoot = true;
    } else {
      bot.aiBurstTimer += dt;
      if (bot.aiBurstTimer > style.burstCycle) bot.aiBurstTimer = 0;
      input.shoot = bot.aiBurstTimer < style.burstOn;
    }

    // 仅在受击（hitFlash > 0）时触发身法躲避（翻滚或跳跃）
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

    if (isVeteran && dist > 160 && dist < 440 && bot.grenades > 0 && bot.grenadeCd <= 0 && Math.random() < style.grenadeChance) {
      bot.aimAngle = rawAngle;
      bot.throwGrenade();
    }
  } else {
    input.aimAngle = input.moveX >= 0 ? 0 : Math.PI;
  }

  return input;
}