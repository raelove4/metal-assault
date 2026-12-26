import { GAMEPLAY_CONFIG } from '../config/gameplay.js';

// 两端共用速度积分与地形碰撞。输入决策、装备倍率与动画仍由调用方负责。
export function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

// 成功离梯的当帧也只处理梯子运动，下一帧再施加重力。
export function stepLadder(body, input, map, solids) {
  const fc = GAMEPLAY_CONFIG.fighter;
  let touchingLadder = null;
  for (const l of map.ladders) {
    if (rectOverlap(body.x, body.y, body.w, body.h + 4, l.x, l.y - 6, l.w, l.h + 6)) { touchingLadder = l; break; }
  }
  if (touchingLadder && (input.up || (input.down && !body.onGround) || (input.down && body.y + body.h <= touchingLadder.y + 12))) {
    body.onLadder = true; body.setStance('stand', solids);
  } else if (!touchingLadder) body.onLadder = false;

  if (body.onLadder) {
    body.vx = input.moveX * fc.speed.ladderX;
    body.vy = (input.down ? 1 : 0) * fc.speed.ladderY - (input.up ? 1 : 0) * fc.speed.ladderY;
    if (input.down) body.dropThroughTimer = fc.ladderDropSec;
    if (input.jump && !input.up) { body.onLadder = false; body.vy = fc.ladderJumpVy; }
    return true;
  }
  return false;
}

export function accelerate(body, targetVx, dt) {
  const accel = GAMEPLAY_CONFIG.fighter.accel;
  const delta = (body.onGround ? accel.ground : accel.air) * dt;
  if (body.vx < targetVx) body.vx = Math.min(targetVx, body.vx + delta);
  else if (body.vx > targetVx) body.vx = Math.max(targetVx, body.vx - delta);
}

export function jump(body, down, map, solids) {
  const fc = GAMEPLAY_CONFIG.fighter;
  if (body.stance === 'prone') {
    body.setStance('stand', solids);
  } else if (down) {
    if (map.platforms.some(p => p.type === 'oneWay' &&
        body.x + body.w > p.x && body.x < p.x + p.w &&
        Math.abs(body.y + body.h - p.y) <= 4)) {
      body.dropThroughTimer = fc.platformDropSec;
      body.onGround = false;
    }
  } else {
    body.setStance('stand', solids);
    body.vy = fc.jumpVy;
    body.onGround = false;
  }
}

export function applyGravity(body, dt) {
  const fc = GAMEPLAY_CONFIG.fighter;
  body.vy = Math.min(fc.maxFallSpeed, body.vy + fc.gravity * dt);
}

export function moveBody(body, dt, map, solids) {
  body.x += body.vx * dt;

  for (const p of solids) {
    if (rectOverlap(body.x, body.y, body.w, body.h, p.x, p.y, p.w, p.h)) {
      if (body.vx > 0) body.x = p.x - body.w; else if (body.vx < 0) body.x = p.x + p.w;
      body.vx = 0;
    }
  }

  const prevBottom = body.y + body.h;
  body.y += body.vy * dt; body.onGround = false;
  for (const p of solids) {
    if (rectOverlap(body.x, body.y, body.w, body.h, p.x, p.y, p.w, p.h)) {
      if (body.vy > 0) { body.y = p.y - body.h; body.vy = 0; body.onGround = true; body.onLadder = false; }
      else if (body.vy < 0) { body.y = p.y + p.h; body.vy = 0; }
    }
  }
  for (const p of map.platforms) {
    if (p.type !== 'oneWay') continue;
    if (!rectOverlap(body.x, body.y, body.w, body.h, p.x, p.y, p.w, p.h)) continue;
    if (body.vy >= 0 && prevBottom <= p.y + 8 && body.dropThroughTimer <= 0 && !body.onLadder) {
      body.y = p.y - body.h; body.vy = 0; body.onGround = true;
    }
  }

  body.x = Math.max(0, Math.min(map.width - body.w, body.x));
  body.y = Math.max(36, Math.min(map.groundY - body.h, body.y));

}
