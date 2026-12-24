import { getMapData } from '../config/maps.js';
import { GAME_MODES } from '../config/modes.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { computeWeaponStats } from '../config/weapons.js';
import { state, VIEW_W, VIEW_H, ZOOM, WORLD_VIEW_W, WORLD_VIEW_H, GRAVITY } from '../state.js';
import { Fighter } from './fighter.js';
import { getBotInput } from './bot.js';
import { getActiveSolidRects } from './physics.js';
import { resetMatchStats, settleMatch, recordPlayerKill, getProfile } from './progression.js';
import { playExplosion, playDoor, playRoundEnd, playShoot, playHit, playKill, playStreak, playRevenge, calcDistVolume } from './audio.js';
import { currentRoom, sendPlayerSync, sendBotSync, sendHitEvent, sendPing, sendBarrelBoomEvent } from '../net/network.js';
import { getCurrentAccount } from './authClient.js';

let netSyncAccum = 0;
let pingAccum = 0;

// 统一初始化多补给箱（兼容旧版单 supplyPoint）
function initSuppliesFromMap(map) {
  const srcList = Array.isArray(map.supplyPoints) && map.supplyPoints.length > 0
    ? map.supplyPoints
    : (map.supplyPoint ? [map.supplyPoint] : []);
  state.supplies = srcList.map((s, idx) => ({
    ...s,
    id: s.id || `sup_${idx}`,
    active: true,
    respawnTimer: 0
  }));
  state.supply = state.supplies[0] || { x: 0, y: 0, w: 36, h: 34, active: false, respawnTimer: 0 };
}

export function cycleSpectateTarget(dir = 1) {
  if (!state.player || state.player.alive) return;
  const aliveMates = state.fighters.filter(
    f => f.alive && !f.disconnected && f !== state.player && f.team === state.player.team
  );
  if (aliveMates.length === 0) {
    state.spectateTargetId = null;
    return;
  }
  const curIdx = aliveMates.findIndex(f => f.id === state.spectateTargetId);
  const nextIdx = curIdx === -1
    ? 0
    : (curIdx + dir + aliveMates.length) % aliveMates.length;
  state.spectateTargetId = aliveMates[nextIdx].id;
}

export function initMatchState() {
  const map = getMapData(state.currentMapId);
  const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;
  const barrelCfg = GAMEPLAY_CONFIG.interactables.barrel;

  state.isPrivateRoom = false;

  state.teamScore.blue = 0; state.teamScore.red = 0;
  state.bullets.length = 0; state.grenades.length = 0; state.particles.length = 0;
  state.shells.length = 0; state.floatTexts.length = 0; state.killFeed.length = 0;
  state.damageIndicators.length = 0; state.announcements.length = 0;
  state.deathReport = null;
  state.nemesisId = null;

  state.doors = map.doors.map(d => ({ ...d, openAmount: 0, holdTimer: 0 }));
  state.barrels = map.barrels.map(b => ({ ...b, hp: barrelCfg.hp, alive: true, respawnTimer: 0 }));
  initSuppliesFromMap(map);

  const teamSize = mode.teamSize || 5;
  const blueBotNames = ['蓝队-突击', '蓝队-狙击', '蓝队-侦察', '蓝队-重炮'];
  const redBotNames = teamSize === 1
    ? ['红队-决斗者']
    : ['红队-先锋', '红队-猎鹰', '红队-重炮', '红队-幽灵', '红队-死神'];

  state.player = new Fighter('p1', '你 (蓝队)', 'blue', false);
  state.fighters = [state.player];

  if (mode.isPractice) {
    const dummies = map.dummySpawns || [];
    dummies.forEach((sp, idx) => {
      const dummy = new Fighter(`dummy_${idx + 1}`, sp.label || `靶场假人 #${idx + 1}`, 'red', true);
      dummy.isDummy = true;
      dummy.dummySpawn = { x: sp.x, y: sp.y };
      dummy.respawn();
      state.fighters.push(dummy);
    });
  } else {
    for (let i = 1; i < teamSize; i++) {
      state.fighters.push(new Fighter(`b${i + 1}`, blueBotNames[i - 1] || `蓝队-${i + 1}`, 'blue', true));
    }
    for (let i = 0; i < teamSize; i++) {
      state.fighters.push(new Fighter(`r${i + 1}`, redBotNames[i] || `红队-${i + 1}`, 'red', true));
    }
  }

  const acc = getCurrentAccount();
  const prof = getProfile();
  state.player.avatarId = acc?.avatarId || prof?.avatarId || 'vanguard';
  state.player.avatarUrl = acc ? (acc.avatarUrl || '') : (prof?.avatarUrl || '');

  state.roundNumber = 1;
  state.roundEndTimer = 0;
  state.roundEndText = '';
  state.roundResult = null;
  state.matchState = mode.isPractice ? 'playing' : 'countdown';
  state.countdownTimer = GAMEPLAY_CONFIG.match.countdownSec;
  state.goBannerTimer = 0;
  state.matchTimeLeft = mode.isRoundBased ? mode.roundTimeSec : mode.timeLimitSec;
  state.matchResult = null;
  state.matchSettlement = null;
  resetMatchStats();

  state.camera.x = Math.max(0, Math.min(map.width - WORLD_VIEW_W, state.player.cx - WORLD_VIEW_W / 2));
  state.camera.y = Math.max(0, Math.min(map.height - WORLD_VIEW_H, state.player.cy - WORLD_VIEW_H / 2));
}

export function initOnlineMatchState(room) {
  state.isOnline = true;
  state.isBotMatch = false;
  state.currentModeId = room.state.modeId;
  state.currentMapId = room.state.resolvedMapId || room.state.mapId;
  state.isRoomHost = room.state.hostId === room.sessionId;

  initMatchState();
  state.isPrivateRoom = !!room.state.isPrivate;
  state.fighters = [];

  const barrelCfg = GAMEPLAY_CONFIG.interactables.barrel;
  const supplyCfg = GAMEPLAY_CONFIG.interactables.supply;
  const combatCfg = GAMEPLAY_CONFIG.combat;
  const fighterCfg = GAMEPLAY_CONFIG.fighter;
  const grenadeCfg = GAMEPLAY_CONFIG.grenade;

  const sendLoadoutMeta = (f) => {
    if (!f) return;
    const blastResist = Math.min(combatCfg.maxBlastResist, (f.armor?.blastResist || 0) + (f.perkMods?.blastResistAdd || 0));
    room.send('set_loadout', { maxAp: f.maxAp, blastResist });
  };

  const handleRemoteShoot = (data) => {
    const shooter = state.fighters.find(f => f.id === data.senderId);
    if (!shooter || !shooter.alive) return;

    const w = data.weaponId ? computeWeaponStats(data.weaponId, {}, 'pvp') : shooter.weapon;
    shooter.recoilOffset = w.recoil || 4;
    if (!w.silentRadar) shooter.radarRevealTimer = Math.max(shooter.radarRevealTimer || 0, 2.2);
    playShoot(w.id, !!w.silentRadar, calcDistVolume(shooter.cx, shooter.cy) * 0.7);

    const pellets = w.pellets || 1;
    const spread = pellets > 1 ? (w.baseSpread || 0.08) : 0;
    const speed = w.speed || 1100;

    for (let i = 0; i < pellets; i++) {
      const angle = data.angle + (pellets > 1 ? (Math.random() - 0.5) * spread * 2 : 0);
      state.bullets.push({
        owner: shooter, x: data.x, y: data.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        dmg: 0, apDmgMult: 1, knockback: 0,
        color: w.color || '#facc15',
        explosive: !!w.explosive, splashRadius: w.splashRadius || 0,
        pierce: !!w.pierce, hitIds: new Set(),
        life: w.bulletLife || (w.hasScope ? 2.0 : 1.1),
        maxRange: w.maxRange || 950,
        traveled: 0
      });
    }

    for (let i = 0; i < 3; i++) {
      const a = data.angle + (Math.random() - 0.5) * 0.6, sp = 100 + Math.random() * 140;
      state.particles.push({
        x: data.x, y: data.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.08, maxLife: 0.12, size: 3, color: '#fff3b0'
      });
    }
  };

  const syncPlayersFromState = (st) => {
    if (st.resolvedMapId && st.resolvedMapId !== state.currentMapId) {
      state.currentMapId = st.resolvedMapId;
      const newMap = getMapData(state.currentMapId);
      state.doors = newMap.doors.map(d => ({ ...d, openAmount: 0, holdTimer: 0 }));
      state.barrels = newMap.barrels.map(b => ({ ...b, hp: barrelCfg.hp, alive: true, respawnTimer: 0 }));
      initSuppliesFromMap(newMap);
      if (state.player) {
        state.player.respawn();
        sendLoadoutMeta(state.player);
        sendPlayerSync(state.player);
      }
    }

    state.isRoomHost = st.hostId === room.sessionId;
    state.teamScore.blue = st.blueScore;
    state.teamScore.red = st.redScore;

    if (st.matchState === 'countdown' || st.matchState === 'playing') {
      if (state.matchState === 'countdown' && st.matchState === 'playing') {
        state.goBannerTimer = 1.0;
      }
      state.matchState = st.matchState;
      if (typeof st.countdownTimer === 'number' && !Number.isNaN(st.countdownTimer)) {
        state.countdownTimer = st.countdownTimer;
      }
      if (typeof st.matchTimeLeft === 'number' && !Number.isNaN(st.matchTimeLeft)) {
        state.matchTimeLeft = st.matchTimeLeft;
      }
    }

    const nowMs = performance.now();

    st.players.forEach((p, id) => {
      let f = state.fighters.find(x => x.id === id);
      const isMe = id === room.sessionId;
      const isRemote = !isMe;
      if (!f) {
        f = new Fighter(id, p.name, p.team, p.isBot);
        f.difficulty = p.difficulty || 'normal';
        f.isRemote = isRemote;
        f.avatarId = p.avatarId || 'vanguard';
        f.avatarUrl = p.avatarUrl || '';
        if (isRemote) {
          f.x = p.x;
          f.y = p.y;
          f.lastNetTime = nowMs;
        } else if (isMe) {
          state.player = f;
          sendLoadoutMeta(f);
          sendPlayerSync(f);
        }
        state.fighters.push(f);
      }

      if (f.team !== p.team) {
        f.team = p.team;
        f.color = p.team === 'blue' ? '#3b82f6' : '#ef4444';
      }

      const wasAlive = f.alive;
      const prevHp = f.hp;
      const prevAp = f.ap;
      f.hp = Math.min(p.hp, f.maxHp);
      f.ap = Math.min(p.ap, f.maxAp);
      f.alive = p.alive;
      f.kills = p.kills; f.deaths = p.deaths;
      f.assists = p.assists || 0;
      f.isRemote = isRemote;
      if (!isMe) f.ping = p.isBot ? -1 : (p.ping ?? 0);

      if (isMe && wasAlive && f.alive && (f.hp < prevHp - 0.1 || f.ap < prevAp - 0.1)) {
        f.combatTimer = fighterCfg.combatExitTime;
        f.hitFlash = 0.12;
        f._onlineRegenAccum = 0;
      }

      if (wasAlive && !f.alive) {
        f.respawnTimer = 4.5;
      }

      if (f.isRemote) {
        const nextVx = p.vx || 0;
        const nextVy = p.vy || 0;
        if (f.netX !== p.x || f.netY !== p.y || f.netVx !== nextVx || f.netVy !== nextVy) {
          f.lastNetTime = nowMs;
        }
        f.netX = p.x;
        f.netY = p.y;
        f.netVx = nextVx;
        f.netVy = nextVy;
        f.netAimAngle = p.aimAngle;

        if (typeof p.weaponIdx === 'number') f.weaponIdx = p.weaponIdx;
        if (p.activeWeaponId) {
          if (!f.weapons[f.weaponIdx] || f.weapons[f.weaponIdx].id !== p.activeWeaponId) {
            f.weapons[f.weaponIdx] = computeWeaponStats(p.activeWeaponId, {}, 'pvp');
          }
        } else if (p.primaryId && f.weapons[0]?.id !== p.primaryId) {
          f.weapons[0] = computeWeaponStats(p.primaryId, {}, 'pvp');
        }

        if (!wasAlive && f.alive) {
          f.x = p.x;
          f.y = p.y;
          f.lastNetTime = nowMs;
        }
        f.setStance(p.stance);
      }
    });

    for (let i = state.fighters.length - 1; i >= 0; i--) {
      if (!st.players.has(state.fighters[i].id)) {
        state.fighters.splice(i, 1);
      }
    }
  };

  syncPlayersFromState(room.state);
  room.onStateChange(syncPlayersFromState);

  pingAccum = 0;
  room.onMessage('pong', ({ t }) => {
    if (state.player && t) {
      state.player.ping = Math.max(1, Math.min(999, Math.round(Date.now() - t)));
    }
  });
  sendPing(Date.now(), 0);

  room.onMessage('damaged', ({ attackerX, attackerY, isHeadshot }) => {
    if (!state.player || !state.player.alive) return;
    state.damageIndicators.push({
      angle: Math.atan2(attackerY - state.player.cy, attackerX - state.player.cx),
      alpha: 1.0,
      isHeadshot: !!isHeadshot
    });
  });

  room.onMessage('barrel_boom', ({ idx, x, y }) => {
    const br = state.barrels[idx];
    if (br && br.alive) {
      br.alive = false;
      br.respawnTimer = barrelCfg.respawnTime;
      triggerExplosion(x || (br.x + br.w / 2), y || (br.y + br.h / 2), barrelCfg.explosionRadius, 0, 0, null);
    }
  });

  room.onMessage('supply_taken', (data) => {
    const idx = typeof data?.idx === 'number' ? data.idx : 0;
    const s = state.supplies?.[idx] || state.supply;
    if (s) {
      s.active = false;
      s.respawnTimer = supplyCfg.respawnTime;
    }
  });

  room.onMessage('round_end', ({ winner, reason }) => {
    state.matchState = 'round_end';
    state.roundEndTimer = 2.5;
    state.roundResult = { winner, reason: reason || '本回合已结束' };
    state.roundEndText = winner === 'blue' ? '蓝队赢得本回合' : (winner === 'red' ? '红队赢得本回合' : '本回合平局');
    state.roundEndColor = winner === 'blue' ? '#60a5fa' : (winner === 'red' ? '#f87171' : '#facc15');
    if (state.player) playRoundEnd(winner === state.player.team);
    state.announcements.push({
      title: state.roundEndText,
      sub: reason,
      color: state.roundEndColor,
      life: 2.3, maxLife: 2.3
    });
  });

  room.onMessage('match_ended', (res) => {
    state.matchState = 'ended';
    state.matchResult = res;
    state.matchSettlement = settleMatch(res, state.player);
  });

  room.onMessage('shoot', handleRemoteShoot);
  room.onMessage('shoots_batch', list => {
    if (!Array.isArray(list)) return;
    for (const item of list) handleRemoteShoot(item);
  });

  room.onMessage('grenade', data => {
    const owner = state.fighters.find(f => f.id === data.senderId);
    if (!owner) return;
    state.grenades.push({
      owner, x: data.x, y: data.y, vx: data.vx, vy: data.vy,
      fuse: grenadeCfg.fuse, isRemoteVisual: true
    });
  });

  room.onMessage('kill', k => {
    let isRevenge = false;

    const victimObj = state.fighters.find(f => f.id === k.victimId);
    if (victimObj) {
      for (let i = 0; i < 20; i++) {
        const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 240;
        state.particles.push({
          x: victimObj.cx, y: victimObj.cy,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
          life: 0.5, maxLife: 0.7, size: 4 + Math.random() * 4, color: victimObj.color
        });
      }
    }

    if (k.killerId === room.sessionId && state.player) {
      const me = state.player;
      const isBlast = k.weapon === '爆炸';
      recordPlayerKill(me.weapons[0].id, me.weapon.id, !!k.isHeadshot, isBlast);
      playKill();
      state.screenShake = Math.max(state.screenShake, 7);

      if (me.alive) {
        if (me.perkMods.ammoOnKill > 0) {
          const slot = (me.weaponIdx <= 1 && me.weapons[me.weaponIdx]) ? me.weaponIdx : 0;
          const primMag = me.weapons[slot].mag;
          const add = Math.max(1, Math.round(primMag * me.perkMods.ammoOnKill));
          me.ammo[slot] = Math.min(primMag, me.ammo[slot] + add);
        }
        if (me.perkMods.quickFix) {
          me.combatTimer = 0;
        }
      }

      if (state.nemesisId === k.victimId) {
        isRevenge = true;
        state.nemesisId = null;
        state.announcements.push({
          title: '🔥 复仇成功 REVENGE!',
          sub: `成功淘汰宿敌 ${k.victimName}`,
          color: '#f97316',
          life: 2.2, maxLife: 2.2
        });
        playRevenge();
      }

      me.streak++;
      me.multiKill++;
      me.multiKillTimer = combatCfg.multiKillWindow;

      if (me.multiKill === 2) {
        state.announcements.push({ title: '双杀 DOUBLE KILL!', sub: '势不可挡', color: '#38bdf8', life: 1.9, maxLife: 1.9 });
        playStreak();
      } else if (me.multiKill === 3) {
        state.announcements.push({ title: '三杀 TRIPLE KILL!', sub: '战场主宰', color: '#c084fc', life: 2.1, maxLife: 2.1 });
        playStreak();
      } else if (me.multiKill >= 4) {
        state.announcements.push({ title: '超神连杀 ULTRA KILL!', sub: `${me.multiKill} 连瞬间淘汰`, color: '#facc15', life: 2.3, maxLife: 2.3 });
        playStreak();
      } else if (me.streak === 3) {
        state.announcements.push({ title: '大杀特杀 (3连杀)', sub: '保持火力压制', color: '#4ade80', life: 1.8, maxLife: 1.8 });
        playStreak();
      } else if (me.streak === 5) {
        state.announcements.push({ title: '无人能挡 (5连杀)', sub: '传奇战术兵', color: '#facc15', life: 2.0, maxLife: 2.0 });
        playStreak();
      }
    }

    const hsTag = k.isHeadshot ? ' 🎯' : '';
    const revTag = isRevenge ? ' 🔥复仇' : '';
    state.killFeed.unshift({
      text: `${k.killerName} [${k.weapon || '步枪'}${hsTag}${revTag}] ${k.victimName}`,
      color: k.killerTeam === 'blue' ? '#93c5fd' : '#fca5a5',
      killer: k.killerName, killerTeam: k.killerTeam, weapon: k.weapon,
      isHeadshot: k.isHeadshot, isRevenge,
      victim: k.victimName, victimTeam: k.victimTeam, life: 5.5
    });
    if (state.killFeed.length > 5) state.killFeed.pop();

    if (k.victimId === room.sessionId && state.player) {
      state.player.streak = 0;
      state.player.multiKill = 0;
      state.player.multiKillTimer = 0;
      state.screenShake = Math.max(state.screenShake, 7);

      const killer = state.fighters.find(f => f.id === k.killerId);
      const distM = killer
        ? Math.max(1, Math.round(Math.hypot(state.player.cx - killer.cx, state.player.cy - killer.cy) / 14))
        : 0;
      state.nemesisId = k.killerId;
      state.deathReport = {
        killerName: k.killerName,
        killerTeam: k.killerTeam,
        weaponName: k.weapon || '步枪',
        isHeadshot: !!k.isHeadshot,
        isBlast: k.weapon === '爆炸',
        damage: k.dmg || 0,
        dist: distM,
        killerHp: k.killerHp ?? (killer ? Math.max(0, Math.ceil(killer.hp)) : 0),
        killerAp: k.killerAp ?? (killer ? Math.max(0, Math.ceil(killer.ap)) : 0)
      };
    }
  });

  room.onMessage('respawn', ({ id, x, y }) => {
    const f = state.fighters.find(x => x.id === id);
    if (f && !f.isRemote) {
      f.respawn();
      if (typeof x === 'number' && typeof y === 'number') {
        f.x = x;
        f.y = y;
      }
      if (f === state.player) {
        sendLoadoutMeta(f);
        sendPlayerSync(f);
      }
    }
  });

  room.onMessage('round_start', () => {
    const map = getMapData(state.currentMapId);
    state.bullets.length = 0;
    state.grenades.length = 0;
    state.deathReport = null;
    state.doors = map.doors.map(d => ({ ...d, openAmount: 0, holdTimer: 0 }));
    state.barrels = map.barrels.map(b => ({ ...b, hp: barrelCfg.hp, alive: true, respawnTimer: 0 }));
    initSuppliesFromMap(map);
    state.roundNumber++;
    for (const f of state.fighters) {
      f.streak = 0;
      f.multiKill = 0;
      f.multiKillTimer = 0;
      if (!f.isRemote) {
        f.respawn();
        if (f === state.player) {
          sendLoadoutMeta(f);
          sendPlayerSync(f);
        }
      }
    }
  });
}

function resetEliminationRound() {
  const map = getMapData(state.currentMapId);
  const mode = GAME_MODES[state.currentModeId] || GAME_MODES.elimination;
  const barrelCfg = GAMEPLAY_CONFIG.interactables.barrel;

  state.bullets.length = 0; state.grenades.length = 0; state.particles.length = 0;
  state.shells.length = 0; state.floatTexts.length = 0; state.damageIndicators.length = 0;
  state.deathReport = null;

  state.doors = map.doors.map(d => ({ ...d, openAmount: 0, holdTimer: 0 }));
  state.barrels = map.barrels.map(b => ({ ...b, hp: barrelCfg.hp, alive: true, respawnTimer: 0 }));
  initSuppliesFromMap(map);

  for (const f of state.fighters) {
    if (!f.disconnected) f.respawn();
  }

  state.roundNumber++;
  state.matchState = 'countdown';
  state.countdownTimer = GAMEPLAY_CONFIG.match.roundCountdownSec;
  state.goBannerTimer = 0;
  state.matchTimeLeft = mode.roundTimeSec;
}

function getPlayerInput() {
  const { player, mouse, keys, matchState } = state;
  const aimAngle = Math.atan2(mouse.worldY - player.cy, mouse.worldX - player.cx);
  if (matchState !== 'playing') {
    return { moveX: 0, up: false, jump: false, down: false, roll: false, aimAngle, shoot: false, scope: false, grenadeHold: false };
  }
  const moveX = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
  const up = !!(keys['KeyW'] || keys['ArrowUp']);
  const jump = !!(keys['KeyW'] || keys['Space'] || keys['ArrowUp']);
  const down = !!(keys['KeyS'] || keys['ArrowDown']);
  const roll = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  const shoot = player.weapon.auto ? mouse.down : mouse.justPressed;
  const grenadeHold = !!keys['KeyG'];
  return { moveX, up, jump, down, roll, aimAngle, shoot, scope: mouse.rightDown, grenadeHold };
}

function triggerOnlineHitFeedback(target, baseDmg, isHeadshot = false, isBlast = false, headshotMult = null) {
  const combatCfg = GAMEPLAY_CONFIG.combat;
  const hsMult = headshotMult ?? 1;
  const rawDmg = isHeadshot ? baseDmg * hsMult : baseDmg;
  let estLoss = rawDmg;
  if (!isHeadshot && target.ap > 0) {
    const absorbRatio = isBlast ? combatCfg.blastApAbsorbRatio : combatCfg.bulletApAbsorbRatio;
    const absorb = Math.min(target.ap, rawDmg * absorbRatio);
    estLoss = rawDmg - absorb;
  }

  state.hitmarker.timer = 0.16;
  state.hitmarker.isHeadshot = isHeadshot;
  playHit(isHeadshot);
  target.hitFlash = 0.12;

  state.floatTexts.push({
    x: target.cx + (Math.random() * 14 - 7),
    y: target.y - 8,
    vy: -55,
    text: isHeadshot ? `爆头 -${Math.round(estLoss)}!` : `-${Math.round(estLoss)}`,
    color: isHeadshot ? '#ff4d6d' : (target.ap > 0 ? '#93c5fd' : '#ffffff'),
    life: 0.75
  });

  for (let i = 0; i < (isHeadshot ? 10 : 5); i++) {
    state.particles.push({
      x: target.cx,
      y: isHeadshot ? target.y + 6 : target.cy,
      vx: (Math.random() - 0.5) * 260,
      vy: (Math.random() - 0.5) * 260,
      life: 0.25,
      maxLife: 0.25,
      size: isHeadshot ? 4 : 3,
      color: isHeadshot ? '#ff2a5f' : '#ff6b6b'
    });
  }
}

export function triggerExplosion(x, y, radius, maxDmg, knockback, owner) {
  playExplosion(calcDistVolume(x, y, 1100));
  const distToPlayer = Math.hypot(state.player.cx - x, state.player.cy - y);
  if (distToPlayer < 650) {
    state.screenShake = Math.max(state.screenShake, 12 * (1 - distToPlayer / 800));
    state.hitStopTimer = 0.03;
  }
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 320;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.35 + Math.random() * 0.25, maxLife: 0.6,
      size: 4 + Math.random() * 7, color: i % 2 === 0 ? '#ff6b35' : '#ffd166'
    });
  }
  if (maxDmg <= 0) return;
  const falloff = GAMEPLAY_CONFIG.combat.blastFalloffRatio;
  for (const f of state.fighters) {
    if (!f.alive || f.disconnected) continue;
    // 只要爆炸点落在角色身体矩形内，d 严格为 0（100% 吃满中心伤害，无衰减）
    const closestX = Math.max(f.x, Math.min(x, f.x + f.w));
    const closestY = Math.max(f.y, Math.min(y, f.y + f.h));
    const d = Math.hypot(closestX - x, closestY - y);
    if (d <= radius) {
      const factor = 1 - (d / radius) * falloff;
      const angle = Math.atan2(f.cy - y, f.cx - x);
      const dmg = f === owner ? maxDmg * 0.35 * factor : maxDmg * factor;

      // 👇 放在这里
      console.log('[BlastDebug]', {
        target: f.name || f.id,
        d: Math.round(d),
        radius,
        maxDmg,
        rawDmg: Math.round(dmg),
        armor: f.armor?.id,
        blastResist: f.blastResist,
        apBefore: Math.round(f.ap)
      });

      if (state.isOnline) {
        if (owner && !owner.isRemote) {
          sendHitEvent(f.id, dmg, '爆炸', false, owner.isBot ? owner.id : null, 1.0, true);
          if (owner === state.player && f !== state.player && f.team !== owner.team) {
            triggerOnlineHitFeedback(f, dmg, false, true);
          }
        }
      } else {
        f.takeDamage(dmg, Math.cos(angle) * knockback * factor, Math.sin(angle) * knockback * factor - 110, owner, false, 1.0, true);
      }
    }
  }

  // 爆炸精确判定范围圆环（外圈为真实伤害半径，内圈为扩散冲击波）
  state.particles.push({
    type: 'blastRing',
    x, y,
    vx: 0, vy: 0,
    radius,
    life: 0.38,
    maxLife: 0.38,
    color: '#fb923c'
  });
}

export function updateWorld(dt) {
  const { player, camera, mouse } = state;
  if (state.matchState === 'round_end') {
    state.roundEndTimer = Math.max(0, (state.roundEndTimer || 0) - dt);
    if (!state.isOnline && state.roundEndTimer <= 0) {
      resetEliminationRound();
    }
    return;
  }

  const map = getMapData(state.currentMapId);
  const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;
  const doorCfg = GAMEPLAY_CONFIG.interactables.door;
  const barrelCfg = GAMEPLAY_CONFIG.interactables.barrel;
  const camCfg = GAMEPLAY_CONFIG.camera;
  const gc = GAMEPLAY_CONFIG.grenade;

  for (let i = state.damageIndicators.length - 1; i >= 0; i--) {
    state.damageIndicators[i].alpha -= dt * 1.4;
    if (state.damageIndicators[i].alpha <= 0) state.damageIndicators.splice(i, 1);
  }
  for (let i = state.announcements.length - 1; i >= 0; i--) {
    state.announcements[i].life -= dt;
    if (state.announcements[i].life <= 0) state.announcements.splice(i, 1);
  }

  if (state.matchState === 'playing') {
    state.matchTimeLeft = Math.max(0, state.matchTimeLeft - dt);
  }
  if (!state.isOnline && state.matchState === 'countdown') {
    state.countdownTimer -= dt;
    if (state.countdownTimer <= 0) { state.matchState = 'playing'; state.goBannerTimer = 1.0; }
  }
  if (state.goBannerTimer > 0) state.goBannerTimer -= dt;

  for (const d of state.doors) {
    let triggered = false;
    for (const f of state.fighters) {
      if (!f.alive || f.disconnected) continue;
      if (Math.abs(f.cx - (d.x + d.w / 2)) < doorCfg.triggerDist && f.y + f.h > d.y && f.y < d.y + d.h) {
        triggered = true;
        break;
      }
    }
    if (triggered) {
      if (d.openAmount < 0.05) playDoor(calcDistVolume(d.x + d.w / 2, d.y + d.h / 2, 750));
      d.holdTimer = doorCfg.holdTime;
    } else if (d.holdTimer > 0) {
      d.holdTimer -= dt;
    }
    d.openAmount = d.holdTimer > 0
      ? Math.min(1, d.openAmount + dt * doorCfg.openSpeed)
      : Math.max(0, d.openAmount - dt * doorCfg.closeSpeed);
  }

  const solids = getActiveSolidRects();
  let camTarget = player;
  if (!player.alive) {
    const aliveMates = state.fighters.filter(
      f => f.alive && !f.disconnected && f !== player && f.team === player.team
    );
    let spec = aliveMates.find(f => f.id === state.spectateTargetId);
    if (!spec && aliveMates.length > 0) {
      spec = aliveMates[0];
      state.spectateTargetId = spec.id;
    }
    if (spec) camTarget = spec;
    else state.spectateTargetId = null;
  } else {
    state.spectateTargetId = null;
  }
  state.spectateTarget = camTarget;
  const leadX = (camTarget === player) ? (mouse.screenX - VIEW_W / 2) / ZOOM * (player.isScoped ? camCfg.scopedLeadX : camCfg.leadX) : 0;
  const leadY = (camTarget === player) ? (mouse.screenY - VIEW_H / 2) / ZOOM * (player.isScoped ? camCfg.scopedLeadY : camCfg.leadY) : 0;
  const targetCamX = Math.max(0, Math.min(map.width - WORLD_VIEW_W, camTarget.cx - WORLD_VIEW_W / 2 + leadX));
  const targetCamY = Math.max(0, Math.min(map.height - WORLD_VIEW_H, camTarget.cy - WORLD_VIEW_H / 2 + leadY));
  const camSmooth = player.isScoped ? camCfg.scopedSmooth : camCfg.smooth;
  camera.x += (targetCamX - camera.x) * Math.min(1, dt * camSmooth);
  camera.y += (targetCamY - camera.y) * Math.min(1, dt * camSmooth);

  mouse.worldX = mouse.screenX / ZOOM + camera.x;
  mouse.worldY = mouse.screenY / ZOOM + camera.y;

  // 多补给箱刷新倒计时
  for (const s of (state.supplies || [])) {
    if (!s.active) {
      s.respawnTimer -= dt;
      if (s.respawnTimer <= 0) s.active = true;
    }
  }
  for (const b of state.barrels) {
    if (!b.alive) { b.respawnTimer -= dt; if (b.respawnTimer <= 0) { b.alive = true; b.hp = barrelCfg.hp; } }
  }

  for (const f of state.fighters) {
    const input = f.isDummy
      ? { moveX: 0, up: false, jump: false, down: false, roll: false, aimAngle: Math.PI, shoot: false, scope: false, grenadeHold: false }
      : (f.isRemote ? {} : (f.isBot ? getBotInput(f, dt) : getPlayerInput()));
    f.update(dt, input, solids);
  }
  mouse.justPressed = false;

  if (state.isOnline && currentRoom && state.matchState === 'playing' && state.player && state.player.alive) {
    netSyncAccum += dt;
    if (netSyncAccum >= 0.066) {
      netSyncAccum = 0;
      sendPlayerSync(state.player);
    }
  }

  if (state.isOnline && currentRoom) {
    pingAccum += dt;
    if (pingAccum >= 2.0) {
      pingAccum = 0;
      sendPing(Date.now(), state.player?.ping || 0);
    }
  }

  for (let i = state.grenades.length - 1; i >= 0; i--) {
    const g = state.grenades[i];
    g.fuse -= dt; g.vy += GRAVITY * gc.gravityMult * dt; g.x += g.vx * dt; g.y += g.vy * dt;
    for (const p of solids) {
      if (g.x > p.x && g.x < p.x + p.w && g.y > p.y && g.y < p.y + p.h) {
        if (g.y - g.vy * dt <= p.y) { g.y = p.y; g.vy *= gc.bounceY; g.vx *= gc.bounceFloorX; }
        else if (g.y - g.vy * dt >= p.y + p.h) { g.y = p.y + p.h; g.vy *= gc.bounceY; }
        else g.vx *= gc.bounceWallX;
      }
    }
    for (const p of map.platforms) {
      if (p.type === 'oneWay' && g.vy > 0 && g.x > p.x && g.x < p.x + p.w && g.y > p.y && g.y - g.vy * dt <= p.y + 4) {
        g.y = p.y; g.vy *= gc.bounceY; g.vx *= gc.bounceFloorX;
      }
    }
    if (g.fuse <= 0) {
      triggerExplosion(g.x, g.y, gc.explosionRadius, gc.explosionDmg, gc.explosionKnockback, g.owner);
      state.grenades.splice(i, 1);
    }
  }

  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    const stepX = b.vx * dt;
    const stepY = b.vy * dt;
    b.x += stepX;
    b.y += stepY;
    b.traveled = (b.traveled || 0) + Math.hypot(stepX, stepY);
    b.life -= dt;

    let remove = b.life <= 0 ||
      (b.maxRange && b.traveled >= b.maxRange) ||
      b.x < 0 || b.x > map.width || b.y < 0 || b.y > map.height;

    if (!remove) {
      for (const p of solids) {
        if (b.x > p.x && b.x < p.x + p.w && b.y > p.y && b.y < p.y + p.h) {
          if (b.explosive) triggerExplosion(b.x, b.y, b.splashRadius, b.dmg, b.knockback, b.owner);
          else {
            for (let k = 0; k < 3; k++) {
              state.particles.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 140, vy: (Math.random() - 0.5) * 140, life: 0.14, maxLife: 0.14, size: 2.5, color: '#cbd5e1' });
            }
          }
          remove = true; break;
        }
      }
    }
    if (!remove) {
      for (let brIdx = 0; brIdx < state.barrels.length; brIdx++) {
        const br = state.barrels[brIdx];
        if (br.alive && b.x > br.x && b.x < br.x + br.w && b.y > br.y && b.y < br.y + br.h) {
          br.hp -= b.dmg;
          if (br.hp <= 0) {
            const bx = br.x + br.w / 2, by = br.y + br.h / 2;
            br.alive = false; br.respawnTimer = barrelCfg.respawnTime;
            if (state.isOnline && b.owner && !b.owner.isRemote) {
              sendBarrelBoomEvent(brIdx, bx, by);
            }
            triggerExplosion(bx, by, barrelCfg.explosionRadius, barrelCfg.explosionDmg, barrelCfg.explosionKnockback, b.owner);
          }
          remove = true; break;
        }
      }
    }
    if (!remove) {
      for (const f of state.fighters) {
        if (f === b.owner || !f.alive || f.disconnected || f.team === b.owner.team || b.hitIds.has(f.id)) continue;
        const hb = f.getHeadBox();
        const hitHead = b.x > hb.x && b.x < hb.x + hb.w && b.y > hb.y && b.y < hb.y + hb.h;
        const hitBody = b.x > f.x && b.x < f.x + f.w && b.y > f.y && b.y < f.y + f.h;
        if (hitHead || hitBody) {
          if (b.explosive) { triggerExplosion(b.x, b.y, b.splashRadius, b.dmg, b.knockback, b.owner); remove = true; break; }
          const angle = Math.atan2(b.vy, b.vx);
         if (state.isOnline) {
            if (!b.owner.isRemote && b.dmg > 0) {
              sendHitEvent(f.id, b.dmg, b.owner.weapon.short, hitHead, b.owner.isBot ? b.owner.id : null, b.apDmgMult || 1.0, false, b.headshotMult);
              if (b.owner === state.player) {
                triggerOnlineHitFeedback(f, b.dmg, hitHead, false, b.headshotMult);
              }
            }
          } else {
            f.takeDamage(b.dmg, Math.cos(angle) * b.knockback, Math.sin(angle) * b.knockback - 35, b.owner, hitHead, b.apDmgMult, false, b.headshotMult);
          }
          b.hitIds.add(f.id);
          if (!b.pierce) { remove = true; break; }
        }
      }
    }
    if (remove) state.bullets.splice(i, 1);
  }

  for (let i = state.shells.length - 1; i >= 0; i--) {
    const s = state.shells[i];
    s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vrot * dt; s.life -= dt;
    if (s.y > map.groundY - 2) { s.y = map.groundY - 2; s.vy *= -0.4; s.vx *= 0.7; }
    if (s.life <= 0) state.shells.splice(i, 1);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    if (p.type === 'blastRing') continue;

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.gravity) p.vy += p.gravity * dt;
  }
  for (let i = state.floatTexts.length - 1; i >= 0; i--) {
    state.floatTexts[i].y += state.floatTexts[i].vy * dt; state.floatTexts[i].life -= dt;
    if (state.floatTexts[i].life <= 0) state.floatTexts.splice(i, 1);
  }
  for (let i = state.killFeed.length - 1; i >= 0; i--) {
    state.killFeed[i].life -= dt;
    if (state.killFeed[i].life <= 0) state.killFeed.splice(i, 1);
  }
  for (const f of state.fighters) f.visAlpha = 1;

  if (state.hitmarker.timer > 0) state.hitmarker.timer -= dt;
  if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 38);

  if (state.matchState === 'playing' && !state.isOnline) {
    if (mode.isRoundBased) {
      const blueAlive = state.fighters.filter(f => f.team === 'blue' && f.alive && !f.disconnected).length;
      const redAlive = state.fighters.filter(f => f.team === 'red' && f.alive && !f.disconnected).length;
      if (blueAlive === 0 || redAlive === 0 || state.matchTimeLeft <= 0) {
        let roundWinner = 'draw';
        let roundReason = `第 ${state.roundNumber} 回合时间结束，双方平局`;

        if (redAlive === 0 && blueAlive > 0) {
          roundWinner = 'blue';
          roundReason = `第 ${state.roundNumber} 回合 · 蓝队全歼对手`;
        } else if (blueAlive === 0 && redAlive > 0) {
          roundWinner = 'red';
          roundReason = `第 ${state.roundNumber} 回合 · 红队全歼对手`;
        } else if (blueAlive === 0 && redAlive === 0) {
          roundWinner = 'draw';
          roundReason = `第 ${state.roundNumber} 回合 · 双方同归于尽`;
        } else if (blueAlive > redAlive) {
          roundWinner = 'blue';
          roundReason = `第 ${state.roundNumber} 回合时间结束 · 蓝队存活人数占优`;
        } else if (redAlive > blueAlive) {
          roundWinner = 'red';
          roundReason = `第 ${state.roundNumber} 回合时间结束 · 红队存活人数占优`;
        }

        if (roundWinner !== 'draw') state.teamScore[roundWinner]++;
        playRoundEnd(roundWinner === player.team);

        const targetWins = mode.targetWins || 4;
        let matchRes = null;
        if (state.teamScore.blue >= targetWins) {
          matchRes = { winner: 'blue', reason: `蓝队率先赢得 ${targetWins} 个回合` };
        } else if (state.teamScore.red >= targetWins) {
          matchRes = { winner: 'red', reason: `红队率先赢得 ${targetWins} 个回合` };
        } else if (typeof mode.checkVictory === 'function') {
          matchRes = mode.checkVictory(state);
        }

        if (matchRes) {
          state.matchState = 'ended';
          state.matchResult = matchRes;
          state.matchSettlement = settleMatch(matchRes, player);
        } else {
          state.matchState = 'round_end';
          state.roundEndTimer = GAMEPLAY_CONFIG.match.roundEndDelaySec;
          state.roundResult = { winner: roundWinner, reason: roundReason };
          state.roundEndText = roundReason;
          state.roundEndColor = roundWinner === 'blue' ? '#60a5fa' : (roundWinner === 'red' ? '#f87171' : '#facc15');
        }
      }
    } else {
      const result = mode.checkVictory(state);
      if (result) {
        state.matchState = 'ended';
        state.matchResult = result;
        state.matchSettlement = settleMatch(result, player);
      }
    }
  }
}