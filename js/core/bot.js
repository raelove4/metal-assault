import { getMapData } from '../config/maps.js';
import { state } from '../state.js';
import { raycastSolid } from './physics.js';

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
    return input;
  }

  const map = getMapData(state.currentMapId);
  const isVeteran = (bot.difficulty || state.botDifficulty) === 'veteran';

  if (bot.aiStrafeDir === undefined) bot.aiStrafeDir = Math.random() < 0.5 ? 1 : -1;
  if (bot.aiStuckTimer === undefined) bot.aiStuckTimer = 0;
  if (bot.aiEscapeTimer === undefined) bot.aiEscapeTimer = 0;
  if (bot.aiEscapeDir === undefined) bot.aiEscapeDir = 1;
  if (bot.aiLastX === undefined) bot.aiLastX = bot.x;
  if (bot.aiLastY === undefined) bot.aiLastY = bot.y;
  if (bot.aiBurstTimer === undefined) bot.aiBurstTimer = 0;

  // 1. 全图搜寻最近的存活敌人
  let target = null;
  let minDist = Infinity;
  for (const f of state.fighters) {
    if (!f.alive || f.disconnected || f.team === bot.team) continue;
    const d = Math.hypot(f.cx - bot.cx, f.cy - bot.cy);
    if (d < minDist) {
      minDist = d;
      target = f;
    }
  }

  // 场上无敌人时主动巡逻
  if (!target) {
    if (bot.x < 160) bot.aiMoveDir = 1;
    else if (bot.x > map.width - 160) bot.aiMoveDir = -1;
    input.moveX = bot.aiMoveDir || 1;
    input.aimAngle = input.moveX > 0 ? 0 : Math.PI;
    return input;
  }

  const dx = target.cx - bot.cx;
  const dy = target.cy - bot.cy;
  const dist = Math.hypot(dx, dy);
  const rawAngle = Math.atan2(dy, dx);

  // 2. 射线检测视线
  const hit = raycastSolid(bot.cx, bot.cy, rawAngle, Math.min(dist, 950));
  const hitDist = Math.hypot(hit.x - bot.cx, hit.y - bot.cy);
  const hasLOS = hitDist >= dist - 24 && dist < 900;

  // 3. 定时决策
  bot.aiThinkTimer -= dt;
  if (bot.aiThinkTimer <= 0) {
    bot.aiThinkTimer = isVeteran ? (0.28 + Math.random() * 0.25) : (0.55 + Math.random() * 0.45);
    if (Math.random() < 0.45) bot.aiStrafeDir *= -1;
    bot.aiJumpWant = Math.random() < (isVeteran ? 0.25 : 0.14);

    if (bot.hp < 55 && bot.gadgetCharges > 0 && bot.gadgetCd <= 0) {
      bot.useGadget();
    }
    if (!hasLOS && !bot.weapon.isMelee && bot.ammo[bot.weaponIdx] < bot.weapon.mag * 0.35) {
      bot.startReload();
    }
  }

  // 4. 移动与跨楼层寻路（优先执行脱困状态，避免在梯口反复横跳）
  if (bot.aiEscapeTimer > 0) {
    bot.aiEscapeTimer -= dt;
    input.up = false;
    input.down = false;
    input.moveX = bot.aiEscapeDir;
    if (bot.onGround && bot.aiEscapeTimer > 0.55) input.jump = true;
  } else if (hasLOS) {
    const idealMin = bot.weapon.isMelee ? 25 : 150;
    const idealMax = bot.weapon.hasScope ? 420 : 280;

    if (dist > idealMax) {
      input.moveX = dx > 0 ? 1 : -1;
    } else if (dist < idealMin) {
      input.moveX = dx > 0 ? -1 : 1;
    } else {
      input.moveX = bot.aiStrafeDir;
    }

    if (bot.aiJumpWant && bot.onGround && Math.abs(dy) < 90) {
      input.jump = true;
      bot.aiJumpWant = false;
    }
  } else {
    if (dy < -65) {
      // 目标在上方：只选择顶端明显高于自己脚底的梯子，避免爬到顶后死磕梯口
      let bestLadder = null;
      let bestLDist = Infinity;
      for (const l of map.ladders) {
        const canClimbHigher = (l.y < bot.y + bot.h - 18) && (l.y + l.h >= bot.y - 12);
        if (!canClimbHigher) continue;
        const lx = l.x + l.w / 2;
        const dL = Math.abs(lx - bot.cx);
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
          input.up = true;
          input.moveX = 0;
        }
      } else {
        input.moveX = dx > 0 ? 1 : -1;
        if (bot.onGround && Math.random() < 0.08) input.jump = true;
      }
    } else if (dy > 65) {
      // 目标在下方：只有脚下确实是单向平台时才执行下跳，避免在实心砖上蹲死
      input.moveX = dx > 0 ? 1 : -1;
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
      input.moveX = dx > 0 ? 1 : -1;
    }
  }

  // 5. 原地停滞 / 卡楼梯口自动脱困
  const moved = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
  if (moved < 1.2 && bot.aiEscapeTimer <= 0) {
    bot.aiStuckTimer += dt;
    if (bot.aiStuckTimer > 0.55) {
      bot.aiStrafeDir *= -1;
      bot.aiEscapeDir = bot.aiStrafeDir;
      bot.aiEscapeTimer = 0.75; // 强制松开梯子并水平脱离 0.75 秒
      bot.aiStuckTimer = 0;
      input.up = false;
      input.down = false;
      input.moveX = bot.aiEscapeDir;
      if (bot.onGround) input.jump = true;
    }
  } else if (moved >= 1.2) {
    bot.aiStuckTimer = 0;
  }
  bot.aiLastX = bot.x;
  bot.aiLastY = bot.y;

  // 6. 瞄准与开火控制
  const aimJitter = isVeteran ? 0.045 : 0.14;
  if (hasLOS) {
    input.aimAngle = rawAngle + (Math.random() - 0.5) * aimJitter;
    if (bot.weapon.hasScope && dist > 260) input.scope = true;

    if (isVeteran) {
      input.shoot = true;
    } else {
      bot.aiBurstTimer += dt;
      if (bot.aiBurstTimer > 1.35) bot.aiBurstTimer = 0;
      input.shoot = bot.aiBurstTimer < 0.75;
    }

    if (bot.hitFlash > 0 && Math.random() < (isVeteran ? 0.35 : 0.06)) {
      input.roll = true;
    }
    if (isVeteran && dist > 180 && dist < 440 && bot.grenades > 0 && bot.grenadeCd <= 0 && Math.random() < 0.015) {
      bot.aimAngle = rawAngle;
      bot.throwGrenade();
    }
  } else {
    input.aimAngle = input.moveX >= 0 ? 0 : Math.PI;
  }

  return input;
}