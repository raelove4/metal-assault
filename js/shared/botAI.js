import {obscured,blinded,inside} from './tactical.js';
import { GAME_MODES } from '../config/modes.js';
import { SMOKE_BOT, HOT_BOTS, BOT_CONFIG, BOT_STYLES, STYLE_KEYS, getBotDifficulty } from '../config/botConfig.js';

const { hunt, ladder, recovery } = BOT_CONFIG;

function pickRandomStyle(excludeKey = null) {
  const pool = excludeKey ? STYLE_KEYS.filter(k => k !== excludeKey) : STYLE_KEYS;
  return pool[Math.floor(Math.random() * pool.length)];
}

// 判断某坐标是否正好压在梯子口上
function isNearLadderMouth(x, y, map, padX = 52) {
  for (const l of map.ladders) {
    const lx = l.x + l.w / 2;
    if (Math.abs(x - lx) < l.w / 2 + padX && Math.abs(y - l.y) < 42) {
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
    if (Math.abs(bot.cx - lx) < l.w / 2 + 36 && Math.abs(footY - l.y) < 26) {
      return l;
    }
  }
  return null;
}

// 判断 Bot 当前是否处于任意梯子区域内（爬梯中、梯口或贴着梯身）
function getOccupyingLadder(bot, map) {
  for (const l of map.ladders) {
    const lx = l.x + l.w / 2;
    if (
      Math.abs(bot.cx - lx) < l.w / 2 + 36 &&
      bot.y + bot.h >= l.y - 26 &&
      bot.y <= l.y + l.h + 16
    ) {
      return l;
    }
  }
  return null;
}

// 判断某根梯子是否正被同队其他 Bot 占用
function ladderCost(state, bot, ladder) {
  const lx = ladder.x + ladder.w / 2;
  let count = 0;
  for (const mate of state.fighters) {
    if (mate.id === bot.id || !mate.alive || mate.disconnected || mate.team !== bot.team) continue;
    if (mate.aiTargetLadder === ladder) {
      count += BOT_CONFIG.ladder.crowdCost * 2;
      continue;
    }
    if (
      Math.abs(mate.cx - lx) < ladder.w / 2 + 42 &&
      mate.y + mate.h >= ladder.y - 24 &&
      mate.y <= ladder.y + ladder.h + 24
    ) {
      count += BOT_CONFIG.ladder.crowdCost;
    } else if (mate.aiApproachLadder === ladder) {
      count += BOT_CONFIG.ladder.reservationCost;
    }
  }
  return count;
}

// 用射线探测左右哪一侧更开阔，避免脱离梯口时一头撞进死胡同
function pickClearExitDir(raycastSolid, bot, preferredDir) {
  const hitR = raycastSolid(bot.cx, bot.cy, 0, 140);
  const hitL = raycastSolid(bot.cx, bot.cy, Math.PI, 140);
  const distR = Math.hypot(hitR.x - bot.cx, hitR.y - bot.cy);
  const distL = Math.hypot(hitL.x - bot.cx, hitL.y - bot.cy);

  if (preferredDir >= 0) {
    return (distR < 76 && distL > distR + 20) ? -1 : 1;
  } else {
    return (distL < 76 && distR > distL + 20) ? 1 : -1;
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
      if (isNearLadderMouth(nx, p.y, map, 52)) continue;
      const node = { x: nx, y: ny, isHigh: !isGround, minX: p.x + 28, maxX: p.x + p.w - 28 };
      if (isGround) groundNodes.push(node);
      else highNodes.push(node);
    }
  }

  if (highNodes.length === 0) {
    for (const l of map.ladders) {
      const lx = l.x + l.w / 2;
      const leftX = Math.max(40, lx - 96);
      const rightX = Math.min(map.width - 40, lx + 96);
      highNodes.push({ x: leftX, y: l.y - 24, isHigh: true, minX: 40, maxX: map.width - 40 });
      highNodes.push({ x: rightX, y: l.y - 24, isHigh: true, minX: 40, maxX: map.width - 40 });
    }
  }

  const result = { highNodes, groundNodes };
  mapNodesCache.set(map, result);
  return result;
}

function countTeammatesNear(state, bot, x, y, radius = 120) {
  let count = 0;
  for (const mate of state.fighters) {
    if (mate.id === bot.id || !mate.alive || mate.disconnected || mate.team !== bot.team) continue;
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
  if (isNearLadderMouth(targetX, node.y + 24, map, 50)) {
    targetX = Math.max(minX, Math.min(maxX, node.x - offset));
  }
  return { x: targetX, y: node.y };
}

function pickTacticalGoal(state, bot, map, style, target, forceFar = false) {
  const { highNodes, groundNodes } = getMapTacticalNodes(map);
  const minDist = forceFar ? 240 : 150;

  if (!forceFar && state.supply?.active && (bot.hp < 75 || bot.aiStyle === 'aggressive' || bot.aiStyle === 'skirmisher')) {
    if (Math.random() < 0.55) {
      return { x: state.supply.x + state.supply.w / 2, y: state.supply.y, type: 'supply' };
    }
  }

  if (highNodes.length > 0 && Math.random() < style.highGroundBias) {
    const candidates = highNodes.filter(n => Math.hypot(n.x - bot.cx, n.y - bot.cy) > minDist);
    const pool = (candidates.length > 0 ? candidates : highNodes).map(n => {
      const crowd = countTeammatesNear(state, bot, n.x, n.y, 130);
      const centerBias = (bot.aiStyle === 'sneaky' || bot.aiStyle === 'steady')
        ? Math.abs(n.x - map.width / 2) * 0.45
        : Math.random() * 260;
      return { node: n, score: crowd * 340 + centerBias + Math.random() * 140 };
    });
    pool.sort((a, b) => a.score - b.score);
    const topK = pool.slice(0, Math.max(2, Math.ceil(pool.length * 0.45)));
    const pick = topK[Math.floor(Math.random() * topK.length)].node;
    const pos = applyPersonalOffset(pick, bot, map);
    return { x: pos.x, y: pos.y, type: 'high' };
  }

  if (!forceFar && bot.aiStyle === 'aggressive' && target) {
    const flankX = Math.max(40, Math.min(map.width - 40, target.cx + (bot.aiPersonalOffset || 0)));
    return { x: flankX, y: target.cy, type: 'push' };
  }

  if (groundNodes.length > 0) {
    const candidates = groundNodes.filter(n => Math.hypot(n.x - bot.cx, n.y - bot.cy) > minDist);
    const pool = (candidates.length > 0 ? candidates : groundNodes).map(n => ({
      node: n,
      score: countTeammatesNear(state, bot, n.x, n.y, 130) * 300 + Math.random() * 220
    }));
    pool.sort((a, b) => a.score - b.score);
    const pick = pool[Math.floor(Math.random() * Math.min(3, pool.length))].node;
    const pos = applyPersonalOffset(pick, bot, map);
    return { x: pos.x, y: pos.y, type: 'roam' };
  }
  return { x: map.width / 2 + (bot.aiPersonalOffset || 0), y: map.groundY - 24, type: 'roam' };
}

// 只保存最后目视位置和受击方向。试射不接收敌人列表，也不改变导航。
function probeSmoke(bot,input,fields,cast,cfg,dt){
  const {cx:x,cy:y,weapon}=bot;
  if(weapon.explosive||weapon.isMelee||bot.smokePause>0||bot.reloadTimer>0)return;
  let point=null,best=SMOKE_BOT.range;
  const hit=bot.smokeHit,seen=bot.smokeSeen;
  for(const z of fields||[]){
    if(z.kind!=='smoke')continue;
    const d=Math.hypot(z.x-x,z.y-y);
    if(d>best)continue;
    best=d;
    const side=hit?.side||bot.facing||1;
    point=inside(z,x,y)?{x:x+side*78,y}:{x:z.x,y:z.y-22};
  }
  if(!point){bot.smokeAge=0;return}
  if(hit&&obscured(fields,x,y,x+hit.side*SMOKE_BOT.range,y))point={x:x+hit.side*78,y};
  else if(seen&&Math.hypot(seen.x-x,seen.y-y)<=SMOKE_BOT.range&&obscured(fields,x,y,seen.x,seen.y))point=seen;
  const dx=point.x-x,dy=point.y-y,d=Math.hypot(dx,dy);
  if(d>SMOKE_BOT.range||d<1)return;
  const a=Math.atan2(dy,dx),end=cast(x,y,a,d);
  if(Math.hypot(end.x-x,end.y-y)<d-1e-6){bot.smokeAge=0;return}
  bot.smokeAge+=dt;
  if(bot.smokeAge<cfg.delay)return;
  input.aimAngle=a+(Math.random()-.5)*SMOKE_BOT.spread;
  input.shoot=true;
  if(bot.stageAI){input.targetDistance=d;input.smokeProbe=true}
  if(bot.smokeAge>=cfg.delay+cfg.burst){bot.smokeAge=0;bot.smokePause=cfg.pause}
}

export function resetBotAI(bot) {
  bot.smokeHit=bot.smokeSeen=null;
  bot.smokePause=bot.smokeAge=0;
  bot.aiThinkTimer = 0;
  bot.aiDetourTimer = 0;
  bot.aiApproachLadder = null;
  bot.aiOccupiedLadder = null;
  bot.aiDescending = null;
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
  bot.aiBlacklistedLadder = null;
  bot.aiBlacklistTimer = 0;
  bot.aiDodgeCd = 0;
  bot.aiAdaptTimer = 2.0 + Math.random() * 1.5;
  bot.aiGoalTimer = 0;
  bot.aiGoal = null;
  bot.aiNoLosTimer = 0;
  bot.aiBurstTimer = 0;
  bot.aiLastX = bot.x;
  bot.aiLastY = bot.y;
  bot.aiAnchorX = bot.x;
  bot.aiAnchorY = bot.y;
  bot.aiAnchorTimer = 0;
  bot.aiLadderStayTimer = 0;
  bot.aiTargetSeed = Math.random() * 120;
}

export function decideBot(bot, dt, state, map, raycastSolid) {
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

  const difficulty = getBotDifficulty(bot.difficulty || state.botDifficulty);
  const isVeteran = difficulty.veteran;
  if (!bot.aiWasAlive || !bot.aiStyle) resetBotAI(bot);
  bot.aiDetourTimer = Math.max(0, bot.aiDetourTimer - dt);
  if (bot.aiDodgeCd > 0) bot.aiDodgeCd -= dt;
  if (bot.aiLadderCd > 0) bot.aiLadderCd -= dt;
  if (bot.aiBlacklistTimer > 0) {
    bot.aiBlacklistTimer -= dt;
    if (bot.aiBlacklistTimer <= 0) bot.aiBlacklistedLadder = null;
  }

  // ==================== 4. 索敌（带分散权重） ====================
  let target = null;
  let bestScore = Infinity;
  let living = 0;
  let hasAliveHuman = false;
  const smoke=isVeteran?SMOKE_BOT.veteran:SMOKE_BOT.normal;
  const blind=blinded(state.fields,bot.id);
  for(const key of ['smokeSeen','smokeHit'])if(bot[key]&&(bot[key].left-=dt)<=0)bot[key]=null;
  bot.smokePause=Math.max(0,(bot.smokePause||0)-dt);
  bot.smokeAge??=0;
  let hasLOS = false;
  for (const f of state.fighters) {
    if (!f.alive || f.disconnected) continue;
    living++;
    if (!f.isBot) hasAliveHuman = true;
    if (f.team === bot.team) continue;
    const d = Math.hypot(f.cx - bot.cx, f.cy - bot.cy);
    const sameFloorBonus = Math.abs(f.cy - bot.cy) < 70 ? -80 : 0;
    let score = d + sameFloorBonus + ((f.x + bot.aiTargetSeed) % 70);
    // 可见敌人优先，保留原有同层偏好。已有更优可见目标时跳过射线。
    if (hasLOS && !state.clearTarget && score >= bestScore) continue;
    let visible = false;
    const haze=obscured(state.fields,bot.cx,bot.cy,f.cx,f.cy);
    if(blind||(haze&&d>smoke.close))continue;
    if (d < BOT_CONFIG.sight) {
      const hit = raycastSolid(bot.cx, bot.cy, Math.atan2(f.cy - bot.cy, f.cx - bot.cx), d);
      visible = Math.hypot(hit.x - bot.cx, hit.y - bot.cy) >= d - (haze||state.currentModeId==='hardpoint'?1e-6:24);
    }
    if((haze||state.currentModeId==='hardpoint')&&!visible)continue;
    if(visible&&state.clearTarget?.(f))score-=HOT_BOTS.clearBonus;
    if (visible !== hasLOS ? visible : score < bestScore) {
      hasLOS = visible;
      bestScore = score;
      target = f;
    }
  }

  const dx = target ? (target.cx - bot.cx) : 0;
  const dy = target ? (target.cy - bot.cy) : 0;
  const dist = target ? Math.hypot(dx, dy) : Infinity;
  const rawAngle = target ? Math.atan2(dy, dx) : (bot.facing > 0 ? 0 : Math.PI);

  if (hasLOS) bot.aiNoLosTimer = 0;
  else bot.aiNoLosTimer += dt;

  const isElimination = GAME_MODES[state.currentModeId]?.isRoundBased;
  const huntThreshold = !hasAliveHuman ? hunt.botsOnly
    : !isElimination ? hunt.continuous : living <= 2 ? hunt.lastDuel : hunt.elimination;
  const isHunting = target && !hasLOS && bot.aiNoLosTimer >= huntThreshold && !bot.aiDetourTimer;

  const style = BOT_STYLES[bot.aiStyle] || BOT_STYLES.steady;

  // ==================== 6. 定时刷新战术目标点 ====================
  bot.aiGoalTimer -= dt;
  const reachedGoal = bot.aiGoal && Math.hypot(bot.aiGoal.x - bot.cx, bot.aiGoal.y - bot.cy) < 46;
  if (state.objectiveMove) {
    bot.aiGoal=null;
  } else if (isHunting) {
    bot.aiGoal = { x: target.cx, y: target.cy, type: 'hunt' };
  } else if (
    !bot.aiGoal ||
    bot.aiGoal.type === 'hunt' ||
    bot.aiGoalTimer <= 0 ||
    (reachedGoal && (!style.crouchShoot || !hasLOS))
  ) {
    bot.aiGoal = pickTacticalGoal(state, bot, map, style, target, false);
    bot.aiGoalTimer = style.repositionInterval * (0.8 + Math.random() * 0.4);
  }

  // 定时战术思考
  bot.aiThinkTimer -= dt;
  if (bot.aiThinkTimer <= 0) {
    bot.aiThinkTimer = difficulty.think + Math.random() * difficulty.variation;
    if (Math.random() < style.strafeSwitch) bot.aiStrafeDir *= -1;

    if (bot.hp < style.healHp && bot.gadgetCharges > 0 && bot.gadgetCd <= 0) {
      bot.useGadget();
    }
    const reloadThresh = bot.aiStyle === 'steady' ? 0.5 : 0.3;
    const ammo = typeof bot.ammo === 'number' ? bot.ammo : bot.ammo[bot.weaponIdx];
    if (!hasLOS && !bot.weapon.isMelee && ammo < bot.weapon.mag * reloadThresh) {
      bot.startReload();
    }
  }

  if(state.objectiveMove){
    Object.assign(input,state.objectiveMove);
  }else{
  // ==================== 7. 下半身移动与立体寻路 ====================
  const standingLadder = getStandingLadderMouth(bot, map);
  const wantsDown = Boolean(bot.aiGoal && (bot.aiGoal.y - bot.cy > 65));

  const prioritizeGoal = isHunting || (bot.aiGoal && !reachedGoal && (
    !hasLOS ||
    (bot.aiGoal.type === 'high' && (bot.aiStyle === 'sneaky' || bot.aiStyle === 'steady') && dist > 230) ||
    (bot.aiStyle === 'skirmisher' && dist > 180)
  ));

  if (bot.aiLadderLockTimer <= 0) bot.aiTargetLadder = null;
  const previousApproach = bot.aiApproachLadder;
  bot.aiApproachLadder = null;
  // 下梯时按下+jump 会触发离梯跳。对准缺口后单独按下，直到落地。
  if (bot.aiDescending && !bot.onLadder) bot.aiDescending = null;
  const entering = wantsDown && standingLadder && bot.onGround && prioritizeGoal &&
    bot.aiEscapeTimer <= 0 && !bot.aiTargetLadder && standingLadder !== bot.aiBlacklistedLadder &&
    map.platforms.some(p => p.type === 'oneWay' && p.y === standingLadder.y &&
      p.x <= standingLadder.x && p.x + p.w >= standingLadder.x + standingLadder.w);
  if (bot.aiDescending) {
    input.down = true;
  } else if (entering) {
    const offset = standingLadder.x + standingLadder.w / 2 - bot.cx;
    if (Math.abs(offset) > 10) input.moveX = Math.sign(offset);
    else {
      bot.aiDescending = standingLadder;
      input.down = true;
    }
  } else if (bot.aiEscapeTimer > 0) {
    bot.aiEscapeTimer -= dt;
    input.up = false;
    input.down = false;
    input.moveX = bot.aiEscapeDir;
  } else if (bot.aiLadderLockTimer > 0 && bot.aiTargetLadder) {
    bot.aiLadderLockTimer -= dt;
    const l = bot.aiTargetLadder;
    const lx = l.x + l.w / 2;
    if (bot.y + bot.h <= l.y) {
      // 爬到梯顶：立刻解除锁定并强制水平脱离梯口
      bot.aiLadderLockTimer = 0;
      bot.aiTargetLadder = null;
      bot.aiLadderCd = ladder.cooldown;
      const prefDir = (bot.aiGoal && Math.abs(bot.aiGoal.x - bot.cx) > 20)
        ? (bot.aiGoal.x > bot.cx ? 1 : -1)
        : (dx !== 0 ? (dx > 0 ? 1 : -1) : bot.aiStrafeDir);
      bot.aiEscapeDir = pickClearExitDir(raycastSolid, bot, prefDir);
      bot.aiEscapeTimer = ladder.exitTime;
      input.moveX = bot.aiEscapeDir;
    } else if (Math.abs(lx - bot.cx) > 14) {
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
        if (l === bot.aiBlacklistedLadder) continue;
        const center = l.x + l.w / 2;
        if (map.platforms.some(p => p.type === 'solid' && p.y <= l.y && p.y + p.h > l.y &&
          center > p.x && center < p.x + p.w)) continue;
        const canClimbHigher = (l.y < bot.y + bot.h - 22) && (l.y + l.h >= bot.y - 16);
        if (!canClimbHigher) continue;
        const lx = l.x + l.w / 2;
        const crowd = ladderCost(state, bot, l);
        const score = Math.abs(lx - bot.cx) + Math.abs(lx - bot.aiGoal.x) * 0.4 + crowd
          - (previousApproach === l ? 120 : 0);
        if (score < bestLScore) {
          bestLScore = score;
          bestLadder = l;
        }
      }
      if (bestLadder) {
        const lx = bestLadder.x + bestLadder.w / 2;
        if (Math.abs(lx - bot.cx) > 14) {
          bot.aiApproachLadder = bestLadder;
          input.moveX = lx > bot.cx ? 1 : -1;
        } else {
          bot.aiTargetLadder = bestLadder;
          bot.aiLadderLockTimer = ladder.lockTime;
          input.up = true;
          input.moveX = 0;
        }
      } else {
        input.moveX = Math.abs(gx) > 28 ? (gx > 0 ? 1 : -1) : bot.aiStrafeDir;
        const jumpableAbove = bot.onGround && map.platforms.some(p =>
          p.type === 'oneWay' &&
          bot.cx >= p.x - 20 && bot.cx <= p.x + p.w + 20 &&
          p.y < bot.y && p.y > bot.y - 105
        );
        if (jumpableAbove) input.jump = true;
      }
    } else if (gy > 65) {
      const onOneWay = bot.onGround && map.platforms.some(p =>
        p.type === 'oneWay' &&
        bot.x + bot.w > p.x && bot.x < p.x + p.w &&
        Math.abs((bot.y + bot.h) - p.y) <= 8
      );
      if (onOneWay) {
        // 脚下就是单向平台：直接穿板下落，不再左右乱晃
        input.moveX = 0;
        input.down = true;
        input.jump = true;
      } else {
        // 脚下是实心板：主动找最近的同层单向平台/缺口下楼
        let bestDropX = null;
        let bestDropDist = Infinity;
        for (const p of map.platforms) {
          if (p.type !== 'oneWay') continue;
          if (Math.abs(p.y - (bot.y + bot.h)) <= 24) {
            const px = p.x + p.w / 2;
            const d = Math.abs(px - bot.cx);
            if (d < bestDropDist) {
              bestDropDist = d;
              bestDropX = px;
            }
          }
        }
        if (bestDropX !== null && Math.abs(bestDropX - bot.cx) > 16) {
          input.moveX = bestDropX > bot.cx ? 1 : -1;
        } else {
          input.moveX = Math.abs(gx) > 28 ? (gx > 0 ? 1 : -1) : bot.aiStrafeDir;
        }
      }
    } else {
      input.moveX = Math.abs(gx) > 24 ? (gx > 0 ? 1 : -1) : 0;
    }
  } else if (hasLOS && target) {
    const idealMin = bot.closeCombat ? 12 : bot.weapon.isMelee ? 25 : style.idealMin;
    const idealMax = bot.closeCombat ? 35 : bot.engageRange || (bot.weapon.hasScope ? Math.max(420, style.idealMax) : style.idealMax);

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
  if (!entering && !bot.aiDescending && !input.up && !input.jump && bot.aiLadderLockTimer <= 0 && bot.aiEscapeTimer <= 0) {
    for (const mate of state.fighters) {
      if (mate.id === bot.id || !mate.alive || mate.disconnected || mate.team !== bot.team) continue;
      const mdx = bot.cx - mate.cx;
      const mdy = Math.abs(bot.cy - mate.cy);
      if (mdy < 42 && Math.abs(mdx) < 42) {
        input.down = false;
        const pushDir = Math.abs(mdx) > 1 ? (mdx > 0 ? 1 : -1) : (String(bot.id) > String(mate.id) ? 1 : -1);
        input.moveX = pushDir;
        break;
      }
    }
  }

  // ==================== 9. 梯口禁区最高优先级强制排斥 ====================
  if (!entering && !bot.aiDescending && standingLadder && !input.up && bot.aiLadderLockTimer <= 0 && !(wantsDown && input.down && input.jump)) {
    if (bot.aiEscapeTimer <= 0) {
      const prefDir = (bot.aiGoal && Math.abs(bot.aiGoal.x - bot.cx) > 20)
        ? (bot.aiGoal.x > bot.cx ? 1 : -1)
        : bot.aiStrafeDir;
      bot.aiEscapeDir = pickClearExitDir(raycastSolid, bot, prefDir);
      bot.aiEscapeTimer = 0.65;
    }
    input.down = false;
    input.moveX = bot.aiEscapeDir;
  }

  // ==================== 10. 越障跳跃 + 宏观防原地巡逻/卡死脱困 ====================
  const moved = Math.hypot(bot.x - bot.aiLastX, bot.y - bot.aiLastY);
  bot.aiLastX = bot.x;
  bot.aiLastY = bot.y;
  const stalled = moved < recovery.minSpeed * dt && (input.moveX || input.up) && bot.aiEscapeTimer <= 0;
  bot.aiStuckTimer = stalled ? bot.aiStuckTimer + dt : 0;
  if (bot.aiStuckTimer >= recovery.jumpAfter && bot.onGround && !input.up) input.jump = true;

  // 位移采样可识别反复折返。交火和主动脱困不累计巡逻时间。
  let circling = false;
  bot.aiAnchorTimer += dt;
  if (hasLOS || bot.aiEscapeTimer > 0 || bot.aiAnchorTimer >= recovery.sampleTime) {
    circling = !hasLOS && bot.aiEscapeTimer <= 0 &&
      Math.hypot(bot.x - bot.aiAnchorX, bot.y - bot.aiAnchorY) < recovery.minDistance;
    bot.aiAnchorX = bot.x;
    bot.aiAnchorY = bot.y;
    bot.aiAnchorTimer = 0;
  }

  const occupied = getOccupyingLadder(bot, map);
  if (occupied !== bot.aiOccupiedLadder) bot.aiLadderStayTimer = 0;
  bot.aiOccupiedLadder = occupied;
  if (occupied) bot.aiLadderStayTimer += dt;
  const expired = bot.aiLadderStayTimer >= ladder.maxStay;
  if (expired || circling || bot.aiStuckTimer >= recovery.stuckAfter) {
    const blocked = occupied || bot.aiTargetLadder || bot.aiApproachLadder;
    if (blocked) {
      bot.aiBlacklistedLadder = blocked;
      bot.aiBlacklistTimer = expired ? ladder.avoidTime : recovery.avoidTime;
    }
    bot.aiStuckTimer = bot.aiLadderStayTimer = bot.aiLadderLockTimer = 0;
    bot.aiDescending = bot.aiApproachLadder = bot.aiTargetLadder = null;
    bot.aiLadderCd = expired ? 4 : 1.8;
    bot.aiDetourTimer = recovery.detourTime;
    bot.aiGoal = pickTacticalGoal(state, bot, map, style, target, true);
    bot.aiGoalTimer = style.repositionInterval;
    bot.aiStrafeDir *= -1;
    bot.aiEscapeDir = pickClearExitDir(raycastSolid, bot, -input.moveX || bot.aiStrafeDir);
    bot.aiEscapeTimer = expired ? 1 : ladder.exitTime;
    input.up = input.down = false;
    input.moveX = bot.aiEscapeDir;
    input.jump = Boolean(bot.onLadder);
  }

  }
  // ==================== 11. 上半身：瞄准、开火与受击身法 ====================
  const aimJitter = difficulty.jitter;
  if (hasLOS && target) {
    bot.smokeAge=0;
    const nearSmoke=obscured(state.fields,bot.cx,bot.cy,target.cx,target.cy);
    if(!nearSmoke)bot.smokeSeen={x:target.cx,y:target.cy,left:smoke.memory};
    if(bot.stageAI)input.targetDistance=dist;
    input.aimAngle = rawAngle + (Math.random() - 0.5) * (nearSmoke?aimJitter+.14:aimJitter);
    if (bot.weapon.hasScope && dist > 260) input.scope = true;

    if (isVeteran||nearSmoke) {
      input.shoot = true;
    } else {
      bot.aiBurstTimer += dt;
      if (bot.aiBurstTimer > style.burstCycle) bot.aiBurstTimer = 0;
      input.shoot = bot.aiBurstTimer < style.burstOn;
    }

    if (!state.objectiveMove && !input.up && !bot.aiDescending && !bot.onLadder && bot.hitFlash > 0 && bot.aiDodgeCd <= 0) {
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
    if(blind)bot.smokeAge=0;
    else probeSmoke(bot,input,state.fields,raycastSolid,smoke,dt);
  }

  return input;
}