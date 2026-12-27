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

// 同一次腾空只分配一次向上冲量，避免散弹、连射和连环爆炸持续抬升。
export function applyImpact(body, dx, dy, blast) {
  const fc = GAMEPLAY_CONFIG.fighter;
  const limit = Math.max(320, Math.abs(body.vx));
  body.vx = Math.max(-limit, Math.min(limit, body.vx + dx));
  const used = body.liftUsed || 0;
  const budget = blast ? 400 : 125;
  const before = body.vy;
  const minVy = Math.min(before, -budget);
  body.vy = Math.min(fc.maxFallSpeed, Math.max(fc.jumpVy, minVy,
    before + Math.max(dy, -Math.max(0, budget - used))));
  body.liftUsed = used + Math.max(0, before - body.vy);
  if (body.vy < 0) body.onGround = false;
}

export function applyGravity(body, dt) {
  const fc = GAMEPLAY_CONFIG.fighter;
  body.vy = Math.min(fc.maxFallSpeed, Math.max(fc.jumpVy, body.vy) + fc.gravity * dt);
}

export function moveBody(body, dt, map, solids) {
  const { w, h } = body;
  // 关门、出生等造成的初始重叠，优先沿最近的可用方向脱离。
  // 不能仅凭下落速度就将侧面重叠判为从上方落地。
  for (const p of solids) {
    if (!rectOverlap(body.x, body.y, w, h, p.x, p.y, p.w, p.h)) continue;
    const left = p.x - w, right = p.x + p.w;
    const top = p.y - h, bottom = p.y + p.h;
    const exits = [
      [left, body.y, 0], [right, body.y, 0],
      [body.x, top, -1], [body.x, bottom, 1]
    ].filter(([x,y,side]) => (side !== -1 || body.y-y <= 8) && x >= 0 && x+w <= map.width && y >= 36 && y+h <= map.groundY);
    const distance = ([x,y]) => Math.abs(x-body.x) + Math.abs(y-body.y);
    exits.sort((a,b) => distance(a)-distance(b));
    const exit = exits.find(([x,y]) => !solids.some(q => q !== p && rectOverlap(x,y,w,h,q.x,q.y,q.w,q.h))) || exits[0];
    if (!exit) continue;
    body.x = exit[0]; body.y = exit[1];
    if (exit[2] === 0) body.vx = 0;
    else if (body.vy * exit[2] < 0) body.vy = 0;
  }

  const x0 = body.x, y0 = body.y;
  body.x += body.vx * dt;
  for (const p of solids) {
    if (y0 >= p.y+p.h || y0+h <= p.y) continue;
    if (x0+w <= p.x && body.x+w > p.x) { body.x = p.x-w; body.vx = 0; }
    if (x0 >= p.x+p.w && body.x < p.x+p.w) { body.x = p.x+p.w; body.vx = 0; }
  }
  body.x = Math.max(0, Math.min(map.width-w, body.x));
  body.y += body.vy * dt;
  body.onGround = false;
  for (const p of solids) {
    if (body.x >= p.x+p.w || body.x+w <= p.x) continue;
    if (body.vy >= 0 && y0+h <= p.y && body.y+h >= p.y) {
      body.y = p.y-h; body.vy = 0; body.onGround = true; body.onLadder = false;
    } else if (y0 >= p.y+p.h && body.y < p.y+p.h) {
      body.y = p.y+p.h; body.vy = 0;
    }
  }
  if (body.vy >= 0 && body.dropThroughTimer <= 0 && !body.onLadder) {
    for (const p of map.platforms) {
      if (p.type !== 'oneWay' || body.x >= p.x+p.w || body.x+w <= p.x) continue;
      if (y0+h <= p.y+0.001 && body.y+h >= p.y) {
        body.y = p.y-h; body.vy = 0; body.onGround = true;
      }
    }
  }
  if (body.y+h >= map.groundY && body.vy >= 0) {
    body.y = map.groundY-h; body.onGround = true; body.vy = 0;
  }
  if (body.y < 36) { body.y = 36; body.vy = Math.max(0, body.vy); }
  if (body.onGround) body.liftUsed = 0;
}
