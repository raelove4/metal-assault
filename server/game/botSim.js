import { getMapData } from '../../js/config/maps.js';
import { DEFAULT_PRESETS, computeWeaponStats } from '../../js/config/weapons.js';

const GRAVITY = 1350;

const BOT_STYLES = {
  aggressive: { idealMin: 75, idealMax: 185, crouchShoot: false, highGroundBias: 0.25, repositionInterval: 6.5, burstOn: 1.05, burstCycle: 1.2, strafeSwitch: 0.45 },
  steady:     { idealMin: 240, idealMax: 440, crouchShoot: true,  highGroundBias: 0.72, repositionInterval: 8.5, burstOn: 0.65, burstCycle: 1.35, strafeSwitch: 0.20 },
  sneaky:     { idealMin: 180, idealMax: 380, crouchShoot: true,  highGroundBias: 0.90, repositionInterval: 7.0, burstOn: 0.85, burstCycle: 1.3, strafeSwitch: 0.15 },
  skirmisher: { idealMin: 140, idealMax: 290, crouchShoot: false, highGroundBias: 0.60, repositionInterval: 3.6, burstOn: 0.78, burstCycle: 1.25, strafeSwitch: 0.75 }
};
const STYLE_KEYS = Object.keys(BOT_STYLES);

function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function raycastSolid(x0, y0, angle, maxDist, solids) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  let minT = maxDist;
  for (const p of solids) {
    let tmin = 0, tmax = minT;
    if (Math.abs(dx) < 1e-6) { if (x0 < p.x || x0 > p.x + p.w) continue; }
    else {
      let tx1 = (p.x - x0) / dx, tx2 = (p.x + p.w - x0) / dx;
      if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
      tmin = Math.max(tmin, tx1); tmax = Math.min(tmax, tx2);
    }
    if (Math.abs(dy) < 1e-6) { if (y0 < p.y || y0 > p.y + p.h) continue; }
    else {
      let ty1 = (p.y - y0) / dy, ty2 = (p.y + p.h - y0) / dy;
      if (ty1 > ty2) [ty1, ty2] = [ty2, ty1];
      tmin = Math.max(tmin, ty1); tmax = Math.min(tmax, ty2);
    }
    if (tmax >= tmin && tmin > 0 && tmin < minT) minT = tmin;
  }
  return { x: x0 + dx * minT, y: y0 + dy * minT, dist: minT };
}

// 射线与矩形相交（用于 Bot 子弹命中判定）
function rayIntersectRect(x0, y0, dx, dy, maxDist, r) {
  let tmin = 0, tmax = maxDist;
  if (Math.abs(dx) < 1e-6) { if (x0 < r.x || x0 > r.x + r.w) return -1; }
  else {
    let tx1 = (r.x - x0) / dx, tx2 = (r.x + r.w - x0) / dx;
    if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
    tmin = Math.max(tmin, tx1); tmax = Math.min(tmax, tx2);
  }
  if (Math.abs(dy) < 1e-6) { if (y0 < r.y || y0 > r.y + r.h) return -1; }
  else {
    let ty1 = (r.y - y0) / dy, ty2 = (r.y + r.h - y0) / dy;
    if (ty1 > ty2) [ty1, ty2] = [ty2, ty1];
    tmin = Math.max(tmin, ty1); tmax = Math.min(tmax, ty2);
  }
  return (tmax >= tmin && tmin >= 0) ? tmin : -1;
}

function isNearLadderMouth(x, y, map, padX = 52) {
  for (const l of map.ladders) {
    const lx = l.x + l.w / 2;
    if (Math.abs(x - lx) < l.w / 2 + padX && Math.abs(y - l.y) < 42) return true;
  }
  return false;
}

function getStandingLadderMouth(bot, map) {
  const footY = bot.y + bot.h;
  for (const l of map.ladders) {
    const lx = l.x + l.w / 2;
    if (Math.abs(bot.cx - lx) < l.w / 2 + 36 && Math.abs(footY - l.y) < 26) return l;
  }
  return null;
}

function getOccupyingLadder(bot, map) {
  for (const l of map.ladders) {
    const lx = l.x + l.w / 2;
    if (Math.abs(bot.cx - lx) < l.w / 2 + 36 && bot.y + bot.h >= l.y - 26 && bot.y <= l.y + l.h + 16) return l;
  }
  return null;
}

function buildMapNodes(map) {
  const highNodes = [], groundNodes = [];
  for (const p of map.platforms) {
    if (p.w < 70 || p.y <= 40) continue;
    const isGround = p.y >= map.groundY - 50;
    const count = Math.min(4, Math.max(1, Math.floor(p.w / 260)));
    for (let i = 0; i < count; i++) {
      const nx = p.x + (p.w / (count + 1)) * (i + 1);
      const ny = p.y - 24;
      if (isNearLadderMouth(nx, p.y, map, 52)) continue;
      const node = { x: nx, y: ny, minX: p.x + 28, maxX: p.x + p.w - 28 };
      if (isGround) groundNodes.push(node); else highNodes.push(node);
    }
  }
  return { highNodes, groundNodes };
}

class ServerBot {
  constructor(id, team, difficulty = 'normal') {
    this.id = id;
    this.team = team;
    this.difficulty = difficulty;
    this.w = 26;
    this.h = 46;
    this.stance = 'stand';
    this.reset(null);
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + (this.stance === 'prone' ? 10 : this.h * 0.42); }

  reset(map) {
    const preset = DEFAULT_PRESETS[Math.floor(Math.random() * DEFAULT_PRESETS.length)];
    this.primaryId = preset.primaryId;
    this.weapon = computeWeaponStats(preset.primaryId, preset.attachments || {}, 'pvp');
    this.ammo = this.weapon.mag;
    this.fireTimer = 0;
    this.reloadTimer = 0;
    this.weaponIdx = 0;

    if (map) {
      const pool = map.spawns[this.team] || map.spawns.blue;
      const sp = pool[Math.floor(Math.random() * pool.length)];
      this.x = sp.x + (Math.random() * 20 - 10);
      this.y = sp.y;
    } else {
      this.x = this.team === 'blue' ? 120 : 2200;
      this.y = 520;
    }
    this.vx = 0; this.vy = 0;
    this.h = 46; this.stance = 'stand';
    this.onGround = false; this.onLadder = false;
    this.dropThroughTimer = 0;
    this.facing = this.team === 'blue' ? 1 : -1;
    this.aimAngle = this.facing > 0 ? 0 : Math.PI;

    this.aiStyle = STYLE_KEYS[Math.floor(Math.random() * STYLE_KEYS.length)];
    this.aiStrafeDir = Math.random() < 0.5 ? 1 : -1;
    this.aiPersonalOffset = (Math.random() - 0.5) * 140;
    this.aiThinkTimer = 0;
    this.aiGoalTimer = 0;
    this.aiGoal = null;
    this.aiNoLosTimer = 0;
    this.aiBurstTimer = 0;
    this.aiStuckTimer = 0;
    this.aiEscapeTimer = 0;
    this.aiEscapeDir = this.aiStrafeDir;
    this.aiLadderLockTimer = 0;
    this.aiLadderCd = 0;
    this.aiTargetLadder = null;
    this.aiBlacklistedLadder = null;
    this.aiBlacklistTimer = 0;
    this.aiLadderStayTimer = 0;
    this.aiLastX = this.x;
    this.aiLastY = this.y;
    this.aiAnchorX = this.x;
    this.aiAnchorY = this.y;
    this.aiAnchorTimer = 0;
    this.aiTargetSeed = Math.random() * 120;
  }

  setStance(newStance, solids) {
    if (this.stance === newStance) return;
    const targetH = newStance === 'stand' ? 46 : 32;
    const newY = this.y + this.h - targetH;
    if (targetH > this.h) {
      for (const p of solids) {
        if (rectOverlap(this.x, newY, this.w, targetH, p.x, p.y, p.w, p.h)) return;
      }
    }
    this.h = targetH; this.y = newY; this.stance = newStance;
  }
}

export class BotSimulation {
  constructor() {
    this.bots = new Map();
    this.map = null;
    this.solids = [];
    this.nodes = { highNodes: [], groundNodes: [] };
  }

  initForMatch(mapId, playersMap) {
    this.map = getMapData(mapId);
    this.solids = this.map.platforms.filter(p => p.type === 'solid');
    this.nodes = buildMapNodes(this.map);
    this.bots.clear();

    playersMap.forEach((p, id) => {
      if (!p.isBot) return;
      const bot = new ServerBot(id, p.team, p.difficulty);
      bot.reset(this.map);
      this.bots.set(id, bot);
      this.syncToSchema(bot, p);
    });
  }

  respawnBot(botId, playersMap) {
    const p = playersMap.get(botId);
    const bot = this.bots.get(botId);
    if (!p || !bot || !this.map) return;
    bot.reset(this.map);
    this.syncToSchema(bot, p);
  }

  respawnAllBots(playersMap) {
    playersMap.forEach((p, id) => {
      if (p.isBot) this.respawnBot(id, playersMap);
    });
  }

  syncToSchema(bot, p) {
    const nx = Math.round(bot.x);
    const ny = Math.round(bot.y);
    const nvx = Math.round(bot.vx / 5) * 5;
    const nvy = Math.round(bot.vy / 5) * 5;
    const na = Number(bot.aimAngle.toFixed(2));
    const wid = bot.weapon?.id || bot.primaryId || 'm4a1';
    const hl = !!(bot.weapon && !bot.weapon.isMelee && bot.weapon.hasLaser);

    if (p.x !== nx) p.x = nx;
    if (p.y !== ny) p.y = ny;
    if (p.vx !== nvx) p.vx = nvx;
    if (p.vy !== nvy) p.vy = nvy;
    if (p.aimAngle !== na) p.aimAngle = na;
    if (p.stance !== bot.stance) p.stance = bot.stance;
    if (p.weaponIdx !== bot.weaponIdx) p.weaponIdx = bot.weaponIdx;
    if (p.primaryId !== bot.primaryId) p.primaryId = bot.primaryId;
    if (p.activeWeaponId !== wid) p.activeWeaponId = wid;
    if (p.hasLaser !== hl) p.hasLaser = hl;
  }

  pickClearExitDir(bot, preferredDir) {
    const hitR = raycastSolid(bot.cx, bot.cy, 0, 140, this.solids);
    const hitL = raycastSolid(bot.cx, bot.cy, Math.PI, 140, this.solids);
    if (preferredDir >= 0) return (hitR.dist < 76 && hitL.dist > hitR.dist + 20) ? -1 : 1;
    return (hitL.dist < 76 && hitR.dist > hitL.dist + 20) ? 1 : -1;
  }

  pickGoal(bot, style, target, forceFar = false) {
    const { highNodes, groundNodes } = this.nodes;
    const minDist = forceFar ? 240 : 150;
    const pool = (highNodes.length > 0 && Math.random() < style.highGroundBias) ? highNodes : groundNodes;
    if (pool.length > 0) {
      const cands = pool.filter(n => Math.hypot(n.x - bot.cx, n.y - bot.cy) > minDist);
      const list = cands.length > 0 ? cands : pool;
      const pick = list[Math.floor(Math.random() * list.length)];
      return { x: Math.max(pick.minX, Math.min(pick.maxX, pick.x + bot.aiPersonalOffset * 0.5)), y: pick.y };
    }
    if (target) return { x: target.x + 13, y: target.y + 20 };
    return { x: this.map.width / 2, y: this.map.groundY - 24 };
  }

  step(dt, matchState, playersMap, modeId, callbacks) {
    if (!this.map || matchState !== 'playing') return;

    const allPlayers = [];
    let hasAliveHuman = false;
    playersMap.forEach(p => {
      allPlayers.push(p);
      if (!p.isBot && p.alive) hasAliveHuman = true;
    });

    for (const [id, bot] of this.bots.entries()) {
      const p = playersMap.get(id);
      if (!p || !p.alive) continue;

      if (bot.fireTimer > 0) bot.fireTimer -= dt;
      if (bot.dropThroughTimer > 0) bot.dropThroughTimer -= dt;
      if (bot.aiLadderCd > 0) bot.aiLadderCd -= dt;
      if (bot.aiBlacklistTimer > 0) {
        bot.aiBlacklistTimer -= dt;
        if (bot.aiBlacklistTimer <= 0) bot.aiBlacklistedLadder = null;
      }
      if (bot.reloadTimer > 0) {
        bot.reloadTimer -= dt;
        if (bot.reloadTimer <= 0) {
          bot.ammo = bot.weapon.mag;
          bot.reloadTimer = 0;
        }
      }

      const input = this.computeAI(bot, dt, allPlayers, hasAliveHuman, modeId);
      this.stepPhysics(bot, dt, input);

      if (input.shoot && bot.fireTimer <= 0 && bot.reloadTimer <= 0) {
        this.fireBotWeapon(bot, p, allPlayers, callbacks);
      }

      this.syncToSchema(bot, p);
    }
  }

  computeAI(bot, dt, allPlayers, hasAliveHuman, modeId) {
    const input = { moveX: 0, up: false, jump: false, down: false, aimAngle: bot.aimAngle, shoot: false };
    const isVeteran = bot.difficulty === 'veteran';
    const map = this.map;

    // 1. 索敌
    let target = null, bestScore = Infinity;
    for (const f of allPlayers) {
      if (!f.alive || f.team === bot.team) continue;
      const fcx = f.x + 13, fcy = f.y + 20;
      const d = Math.hypot(fcx - bot.cx, fcy - bot.cy);
      const score = d + (Math.abs(fcy - bot.cy) < 70 ? -80 : 0) + ((f.x + bot.aiTargetSeed) % 70);
      if (score < bestScore) { bestScore = score; target = f; }
    }

    const dx = target ? (target.x + 13 - bot.cx) : 0;
    const dy = target ? (target.y + 20 - bot.cy) : 0;
    const dist = target ? Math.hypot(dx, dy) : Infinity;
    const rawAngle = target ? Math.atan2(dy, dx) : (bot.facing > 0 ? 0 : Math.PI);

    let hasLOS = false;
    if (target && dist < 900) {
      const hit = raycastSolid(bot.cx, bot.cy, rawAngle, Math.min(dist, 920), this.solids);
      hasLOS = hit.dist >= dist - 24;
    }
    bot.aiNoLosTimer = hasLOS ? 0 : (bot.aiNoLosTimer + dt);

    const isElim = modeId === 'elimination' || modeId === 'solo';
    const huntThreshold = !hasAliveHuman ? 0.6 : (isElim ? 3.5 : 5.5);
    const isHunting = Boolean(target && !hasLOS && bot.aiNoLosTimer > huntThreshold);

    const style = BOT_STYLES[bot.aiStyle] || BOT_STYLES.steady;

    bot.aiGoalTimer -= dt;
    const reachedGoal = bot.aiGoal && Math.hypot(bot.aiGoal.x - bot.cx, bot.aiGoal.y - bot.cy) < 46;
    if (isHunting) {
      bot.aiGoal = { x: target.x + 13, y: target.y + 20 };
    } else if (!bot.aiGoal || bot.aiGoalTimer <= 0 || (reachedGoal && (!style.crouchShoot || !hasLOS))) {
      bot.aiGoal = this.pickGoal(bot, style, target, false);
      bot.aiGoalTimer = style.repositionInterval * (0.8 + Math.random() * 0.4);
    }

    bot.aiThinkTimer -= dt;
    if (bot.aiThinkTimer <= 0) {
      bot.aiThinkTimer = isVeteran ? (0.3 + Math.random() * 0.25) : (0.55 + Math.random() * 0.45);
      if (Math.random() < style.strafeSwitch) bot.aiStrafeDir *= -1;
      if (!hasLOS && bot.reloadTimer <= 0 && bot.ammo < bot.weapon.mag * 0.35) {
        bot.reloadTimer = bot.weapon.reload;
      }
    }

    // 2. 移动与立体寻路
    const standingLadder = getStandingLadderMouth(bot, map);
    const wantsDown = Boolean(bot.aiGoal && (bot.aiGoal.y - bot.cy > 65));
    const prioritizeGoal = isHunting || (bot.aiGoal && !reachedGoal && !hasLOS);

    if (bot.aiEscapeTimer > 0) {
      bot.aiEscapeTimer -= dt;
      input.moveX = bot.aiEscapeDir;
    } else if (bot.aiLadderLockTimer > 0 && bot.aiTargetLadder) {
      bot.aiLadderLockTimer -= dt;
      const l = bot.aiTargetLadder;
      const lx = l.x + l.w / 2;
      if (bot.y + bot.h <= l.y + 14) {
        bot.aiLadderLockTimer = 0; bot.aiTargetLadder = null; bot.aiLadderCd = 2.2;
        bot.aiEscapeDir = this.pickClearExitDir(bot, dx >= 0 ? 1 : -1);
        bot.aiEscapeTimer = 0.75;
        input.moveX = bot.aiEscapeDir;
      } else if (Math.abs(lx - bot.cx) > 14) {
        input.moveX = lx > bot.cx ? 1 : -1;
      } else {
        input.up = true;
      }
    } else if (prioritizeGoal) {
      const gx = bot.aiGoal.x - bot.cx, gy = bot.aiGoal.y - bot.cy;
      if (gy < -55 && bot.aiLadderCd <= 0) {
        let bestL = null, bestS = Infinity;
        for (const l of map.ladders) {
          if (l === bot.aiBlacklistedLadder) continue;
          if (!(l.y < bot.y + bot.h - 22 && l.y + l.h >= bot.y - 16)) continue;
          const lx = l.x + l.w / 2;
          const s = Math.abs(lx - bot.cx) + Math.abs(lx - bot.aiGoal.x) * 0.4;
          if (s < bestS) { bestS = s; bestL = l; }
        }
        if (bestL) {
          const lx = bestL.x + bestL.w / 2;
          if (Math.abs(lx - bot.cx) > 14) input.moveX = lx > bot.cx ? 1 : -1;
          else { bot.aiTargetLadder = bestL; bot.aiLadderLockTimer = 1.6; input.up = true; }
        } else {
          input.moveX = Math.abs(gx) > 28 ? (gx > 0 ? 1 : -1) : bot.aiStrafeDir;
          if (bot.onGround && map.platforms.some(p => p.type === 'oneWay' && bot.cx >= p.x - 20 && bot.cx <= p.x + p.w + 20 && p.y < bot.y && p.y > bot.y - 105)) {
            input.jump = true;
          }
        }
      } else if (gy > 65) {
        const onOneWay = bot.onGround && map.platforms.some(p => p.type === 'oneWay' && bot.x + bot.w > p.x && bot.x < p.x + p.w && Math.abs((bot.y + bot.h) - p.y) <= 8);
        if (onOneWay) { input.down = true; input.jump = true; }
        else input.moveX = Math.abs(gx) > 28 ? (gx > 0 ? 1 : -1) : bot.aiStrafeDir;
      } else {
        input.moveX = Math.abs(gx) > 24 ? (gx > 0 ? 1 : -1) : 0;
      }
    } else if (hasLOS && target) {
      if (dist > style.idealMax) input.moveX = dx > 0 ? 1 : -1;
      else if (dist < style.idealMin) input.moveX = dx > 0 ? -1 : 1;
      else if (style.crouchShoot && bot.onGround && !standingLadder) input.down = true;
      else input.moveX = bot.aiStrafeDir;
    }

    // 3. 梯口排斥
    if (standingLadder && !input.up && bot.aiLadderLockTimer <= 0 && !(wantsDown && input.down && input.jump)) {
      if (bot.aiEscapeTimer <= 0) {
        bot.aiEscapeDir = this.pickClearExitDir(bot, bot.aiStrafeDir);
        bot.aiEscapeTimer = 0.65;
      }
      input.down = false;
      input.moveX = bot.aiEscapeDir;
    }

    // 4. 卡死 + 1.8s 宏观防原地巡逻 + 5s 楼梯终极兜底
    const moved = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
    if (moved < 1.0 && (input.moveX !== 0 || input.up) && bot.aiEscapeTimer <= 0) {
      bot.aiStuckTimer += dt;
      if (bot.aiStuckTimer > 0.25 && bot.aiStuckTimer < 0.35 && bot.onGround && !input.up) input.jump = true;
      if (bot.aiStuckTimer > 0.65) {
        bot.aiLadderLockTimer = 0; bot.aiTargetLadder = null; bot.aiLadderCd = 1.8;
        bot.aiGoal = this.pickGoal(bot, style, target, true);
        bot.aiStrafeDir *= -1;
        bot.aiEscapeDir = this.pickClearExitDir(bot, bot.aiStrafeDir);
        bot.aiEscapeTimer = 0.75; bot.aiStuckTimer = 0;
        input.up = false; input.down = false; input.moveX = bot.aiEscapeDir;
      }
    } else if (moved >= 1.0) bot.aiStuckTimer = 0;
    bot.aiLastX = bot.x; bot.aiLastY = bot.y;

    if (!hasLOS) {
      bot.aiAnchorTimer += dt;
      if (bot.aiAnchorTimer >= 1.8) {
        if (Math.hypot(bot.x - bot.aiAnchorX, bot.y - bot.aiAnchorY) < 75) {
          bot.aiLadderLockTimer = 0; bot.aiTargetLadder = null; bot.aiLadderCd = 2.0;
          bot.aiGoal = this.pickGoal(bot, style, target, true);
          bot.aiStrafeDir *= -1;
          bot.aiEscapeDir = this.pickClearExitDir(bot, bot.aiStrafeDir);
          bot.aiEscapeTimer = 0.8;
          input.up = false; input.down = false; input.moveX = bot.aiEscapeDir;
        }
        bot.aiAnchorX = bot.x; bot.aiAnchorY = bot.y; bot.aiAnchorTimer = 0;
      }
    } else { bot.aiAnchorX = bot.x; bot.aiAnchorY = bot.y; bot.aiAnchorTimer = 0; }

    const occLadder = bot.onLadder ? (bot.aiTargetLadder || getOccupyingLadder(bot, map)) : getOccupyingLadder(bot, map);
    if (occLadder) {
      bot.aiLadderStayTimer += dt;
      if (bot.aiLadderStayTimer >= 5.0) {
        bot.aiLadderStayTimer = 0;
        bot.aiBlacklistedLadder = occLadder; bot.aiBlacklistTimer = 6.0;
        bot.aiLadderLockTimer = 0; bot.aiTargetLadder = null; bot.aiLadderCd = 4.0;
        bot.aiGoal = this.pickGoal(bot, style, target, true);
        bot.aiEscapeDir = this.pickClearExitDir(bot, -bot.aiStrafeDir);
        bot.aiEscapeTimer = 1.0;
        input.up = false; input.down = false; input.moveX = bot.aiEscapeDir;
        if (bot.onLadder) input.jump = true;
      }
    } else bot.aiLadderStayTimer = 0;

    // 5. 瞄准与开火
    const aimJitter = isVeteran ? 0.05 : 0.14;
    if (hasLOS && target) {
      input.aimAngle = rawAngle + (Math.random() - 0.5) * aimJitter;
      if (isVeteran) {
        input.shoot = true;
      } else {
        bot.aiBurstTimer += dt;
        if (bot.aiBurstTimer > style.burstCycle) bot.aiBurstTimer = 0;
        input.shoot = bot.aiBurstTimer < style.burstOn;
      }
    } else {
      input.aimAngle = input.moveX >= 0 ? 0 : Math.PI;
    }
    return input;
  }

  stepPhysics(bot, dt, input) {
    const map = this.map;
    bot.aimAngle = input.aimAngle;
    bot.facing = Math.cos(bot.aimAngle) >= 0 ? 1 : -1;

    let touchingLadder = null;
    for (const l of map.ladders) {
      if (rectOverlap(bot.x, bot.y, bot.w, bot.h + 4, l.x, l.y - 6, l.w, l.h + 6)) { touchingLadder = l; break; }
    }
    if (touchingLadder && (input.up || (input.down && !bot.onGround))) {
      bot.onLadder = true; bot.setStance('stand', this.solids);
    } else if (!touchingLadder) bot.onLadder = false;

    if (bot.onLadder) {
      bot.vx = input.moveX * 110;
      bot.vy = (input.down ? 1 : 0) * 150 - (input.up ? 1 : 0) * 150;
      if (input.jump && !input.up) { bot.onLadder = false; bot.vy = -480; }
    } else {
      if (input.down && bot.onGround) bot.setStance('crouch', this.solids);
      else if (!input.down && bot.stance === 'crouch') bot.setStance('stand', this.solids);

      const moveSpeed = (bot.stance === 'crouch' ? 115 : 210) * (bot.weapon.moveMult || 1.0);
      const targetVx = input.moveX * moveSpeed;
      const accel = bot.onGround ? 1850 : 1050;
      if (bot.vx < targetVx) bot.vx = Math.min(targetVx, bot.vx + accel * dt);
      else if (bot.vx > targetVx) bot.vx = Math.max(targetVx, bot.vx - accel * dt);

      if (input.jump && bot.onGround) {
        if (input.down) {
          bot.dropThroughTimer = 0.22;
          bot.onGround = false;
        } else {
          bot.setStance('stand', this.solids);
          bot.vy = -585;
          bot.onGround = false;
        }
      }
      bot.vy = Math.min(920, bot.vy + GRAVITY * dt);
    }

    bot.x += bot.vx * dt;
    for (const p of this.solids) {
      if (rectOverlap(bot.x, bot.y, bot.w, bot.h, p.x, p.y, p.w, p.h)) {
        if (bot.vx > 0) bot.x = p.x - bot.w; else if (bot.vx < 0) bot.x = p.x + p.w;
        bot.vx = 0;
      }
    }

    const prevBottom = bot.y + bot.h;
    bot.y += bot.vy * dt;
    bot.onGround = false;
    for (const p of this.solids) {
      if (rectOverlap(bot.x, bot.y, bot.w, bot.h, p.x, p.y, p.w, p.h)) {
        if (bot.vy > 0) { bot.y = p.y - bot.h; bot.vy = 0; bot.onGround = true; bot.onLadder = false; }
        else if (bot.vy < 0) { bot.y = p.y + p.h; bot.vy = 0; }
      }
    }
    for (const p of map.platforms) {
      if (p.type !== 'oneWay') continue;
      if (!rectOverlap(bot.x, bot.y, bot.w, bot.h, p.x, p.y, p.w, p.h)) continue;
      if (bot.vy >= 0 && prevBottom <= p.y + 8 && bot.dropThroughTimer <= 0 && !bot.onLadder) {
        bot.y = p.y - bot.h; bot.vy = 0; bot.onGround = true;
      }
    }

    bot.x = Math.max(0, Math.min(map.width - bot.w, bot.x));
    bot.y = Math.max(36, Math.min(map.groundY - bot.h, bot.y));
  }

  fireBotWeapon(bot, pSchema, allPlayers, callbacks) {
    const w = bot.weapon;
    if (bot.ammo <= 0) {
      bot.reloadTimer = w.reload;
      return;
    }
    bot.ammo--;
    bot.fireTimer = w.fireRate;
    if (bot.ammo <= 0) bot.reloadTimer = w.reload;

    const mx = bot.cx + Math.cos(bot.aimAngle) * (w.len + 6);
    const my = bot.cy + Math.sin(bot.aimAngle) * (w.len + 6);
    callbacks.onShoot(bot.id, mx, my, bot.aimAngle, w.id);

    const pellets = w.pellets || 1;
    const spread = (w.baseSpread || 0.02) * (bot.difficulty === 'veteran' ? 1.2 : 2.0);
    const maxRange = w.maxRange || 900;

    for (let i = 0; i < pellets; i++) {
      const ang = bot.aimAngle + (Math.random() - 0.5) * spread * 2;
      const wallHit = raycastSolid(mx, my, ang, maxRange, this.solids);
      const dx = Math.cos(ang), dy = Math.sin(ang);

      let bestTarget = null, bestT = wallHit.dist, bestHead = false;
      for (const f of allPlayers) {
        if (!f.alive || f.team === bot.team || f.id === bot.id) continue;
        const fh = f.stance === 'crouch' ? 32 : (f.stance === 'prone' ? 18 : 46);
        const facing = Math.cos(f.aimAngle || 0) >= 0 ? 1 : -1;
        const headBox = f.stance === 'prone'
          ? { x: facing >= 0 ? f.x + 12 : f.x - 4, y: f.y - 4, w: 18, h: 16 }
          : (f.stance === 'crouch'
            ? { x: f.x, y: f.y - 8, w: 26, h: 20 }
            : { x: f.x, y: f.y - 10, w: 26, h: 22 });

        const headT = rayIntersectRect(mx, my, dx, dy, bestT, headBox);
        if (headT >= 0 && headT < bestT) {
          bestT = headT; bestTarget = f; bestHead = true;
          continue; // 命中头部时直接优先算爆头，不被身体判定覆盖
        }
        const bodyT = rayIntersectRect(mx, my, dx, dy, bestT, { x: f.x, y: f.y, w: 26, h: fh });
        if (bodyT >= 0 && bodyT < bestT) { bestT = bodyT; bestTarget = f; bestHead = false; }
      }

     if (w.explosive) {
        const impactX = mx + dx * bestT;
        const impactY = my + dy * bestT;
        const radius = w.splashRadius || 95;
        for (const f of allPlayers) {
          if (!f.alive || f.team === bot.team || f.id === bot.id) continue;
          const fh = f.stance === 'crouch' ? 32 : (f.stance === 'prone' ? 18 : 46);
          const d = Math.hypot((f.x + 13) - impactX, (f.y + fh * 0.42) - impactY);
          if (d <= radius) {
            const factor = 1 - (d / radius) * 0.5;
            callbacks.onHit(pSchema, f, w.dmg * factor, w.short, false, 1.0, true);
          }
        }
      } else if (bestTarget) {
        callbacks.onHit(pSchema, bestTarget, w.dmg, w.short, bestHead, w.apDmgMult || 1.0, false, w.headshotMult || 1);
      }
    }
  }
}