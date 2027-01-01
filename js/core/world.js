import {bounce,reconcile} from '../shared/footMotion.js';
import {localMatchPeriod} from '../core/worldClock.js';
import {advanceFire,groundFire,closeTrap} from '../shared/tactical.js';
import {throws,contactTarget,immobilize,burnShields} from '../shared/tactical.js';
import {field,inside,advanceFields,throwable} from '../shared/tactical.js';
import {duration,meleeId} from '../config/melee.js';
import {newHighlights,tickHighlights} from './highlights.js';
import {pushDamageFloat} from './damageFloats.js';
import {roomVisual} from '../shared/roomLook.js';
import {equippedLook,ownerKey} from './localLook.js';
import { VISUAL_CONFIG as visual } from '../config/visualConfig.js';
import { cameraTarget, screenToWorld } from '../render/viewGeometry.js';
import { NETWORK_CONFIG } from '../config/networkConfig.js';
import { refreshTuningScope } from './gameplayTuning.js';
import { killSource } from '../shared/killSource.js';
import { blastFactor } from '../shared/damage.js';
import { traceShot } from '../shared/hitbox.js';
import { getMapData } from '../config/maps.js';
import { GAME_MODES, matchResult, roundResult } from '../config/modes.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import {hint} from '../core/preferences.js';
import { WEAPONS_DB,computeWeaponStats } from '../config/weapons.js';
import { state, VIEW_W, VIEW_H, ZOOM } from '../state.js';
import { Fighter,restoreLaunchSeq } from './fighter.js';
import { getBotInput } from './bot.js';
import { getActiveSolidRects } from './physics.js';
import { resetMatchStats, settleMatch, recordPlayerKill, getProfile } from './progression.js';
import { AUDIO_CONFIG as audio } from '../config/audioConfig.js';
import { notifyPlayerKill } from './killFeedback.js';
import { playExplosion, playDoor, playRoundEnd, playWeaponSound, playHit, calcDistVolume } from './audio.js';
import {pointFeedback} from './audio.js';
import {readPoint} from '../shared/hardpoint.js';
import { currentRoom, sendPlayerSync, sendPing } from '../net/network.js';
import { getCurrentAccount, isGuestSession, readSettlement } from './authClient.js';

let netSyncAccum = 0;
let pingAccum = 0;
let activeOnlineRoom = null;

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
  state.arms=null;state.hardpoint=null;
  state.weaponPoints=[];
  state.missionStart=performance.now();
  state.localPeriod=state.isOnline?null:localMatchPeriod();
  activeOnlineRoom = null;
  netSyncAccum = pingAccum = 0;
  refreshTuningScope();
  const map = getMapData(state.currentMapId);
  const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;
  const barrelCfg = GAMEPLAY_CONFIG.interactables.barrel;

  state.isPrivateRoom = false;

  state.teamScore.blue = 0; state.teamScore.red = 0;
  state.bullets.length = 0; state.bulletTrails.length = 0; state.grenades.length = 0;state.fields=[]; state.particles.length = 0;
  state.shells.length = 0; state.floatTexts.length = 0; state.killFeed.length = 0;
  state.damageIndicators.length = 0; state.announcements.length = 0;
  state.deathReport = null;
  state.nemesisId = null;

  state.doors = map.doors.map(d => ({ ...d, openAmount: 0, holdTimer: 0 }));
  state.barrels = map.barrels.map(b => ({ ...b, hp: barrelCfg.hp, alive: true, respawnTimer: 0 }));
  initSuppliesFromMap(map);

  const teamSize = mode.teamSize;
  const blueBotNames = ['蓝队-突击', '蓝队-狙击', '蓝队-侦察', '蓝队-重炮'];
  const redBotNames = teamSize === 1
    ? ['红队-决斗者']
    : ['红队-先锋', '红队-猎鹰', '红队-重炮', '红队-幽灵', '红队-死神'];

  state.player = new Fighter('p1', '你 (蓝队)', 'blue', false);
  state.player.appearance = equippedLook(ownerKey(isGuestSession()?null:getCurrentAccount()),getProfile());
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
  state.matchTimeLeft = mode.timeLimitSec;
  state.matchResult = null;
  state.matchSettlement = null;
  state.highlights = newHighlights();
  resetMatchStats();

  Object.assign(state.camera, cameraTarget(map, state.player.cx, state.player.cy));
}

export function initOnlineMatchState(room) {
  if (!room.state?.players?.has(room.sessionId)) return false;
  if (activeOnlineRoom === room && state.isOnline) return true;
  state.isOnline = true;
  state.isBotMatch = false;
  state.currentModeId = room.state.modeId;
  state.currentMapId = room.state.resolvedMapId || room.state.mapId;
  state.isRoomHost = room.state.hostId === room.sessionId;

  initMatchState();
  activeOnlineRoom = room;
  const isActiveRoom = () => state.isOnline && activeOnlineRoom === room;
  const handlers=new Map();
  function bind(target,type,fn){
    target.onMessage(type,(...args)=>{if(target===room&&isActiveRoom())fn(...args)});
  }
  function listen(type,fn){handlers.set(type,fn);bind(room,type,fn)}
  state.isPrivateRoom = !!room.state.isPrivate;
  state.fighters = [];

  const barrelCfg = GAMEPLAY_CONFIG.interactables.barrel;
  const supplyCfg = GAMEPLAY_CONFIG.interactables.supply;
  const fighterCfg = GAMEPLAY_CONFIG.fighter;
  const grenadeCfg = GAMEPLAY_CONFIG.grenade;

  const sendLoadoutMeta = (f) => {
    if (!f) return;
    room.combatSeq=0;
    room.send('set_loadout',room.state.modeId==='arms_race'?{}:f.practiceKit);
  };
  let credits=new Map();
  function applyCredit(rows){
    credits=new Map(rows.map(r=>[r.id,r]));
    for(const f of state.fighters)f.hot=credits.get(f.id);
  }
  listen('hot_credit',rows=>{
    if(state.currentModeId==='hardpoint'&&state.matchState!=='ended')applyCredit(rows);
  });
  listen('arms_state',d=>{
    if(state.currentModeId!=='arms_race'||state.matchState==='ended'||d.revision<=(state.arms?.revision||0))return;
    const mine=s=>s?.players.find(p=>p.id===room.sessionId);
    const old=mine(state.arms),next=mine(d);
    state.arms=d;
    if(old&&!old.pending&&next?.pending&&next.alive&&state.player?.alive)
      state.player.showToast('已获刷新机会 · 重生时换枪');
  });
  listen('weapon_points',rows=>{
    if(state.matchState==='ended')return;
    if(rows[0]?.revision && rows[0].revision<=(room.pointRevision||0))return;
    room.pointRevision=rows[0]?.revision;
    const now=performance.now();
    state.weaponPoints=rows.map(p=>({...p,until:p.left?now+p.left:0}));
  });
  listen('weapon_result',d=>{
    state.player?.showToast(d.reason||('已拾取 '+WEAPONS_DB[d.id].short+' · '+hint('Digit'+(d.slot+1))+' 切换'));
  });
  listen('restore_progress',d=>{
    const f=state.player;if(!f)return;
    restoreLaunchSeq(d.launch);
    f.inputSeq=Math.max(f.inputSeq||0,d.ack||0);
    f.invulnTimer=d.invuln;f.rollTimer=d.roll;
    if(!f.alive)f.respawnTimer=d.respawn;
  });
  listen('combat_state',d=>{
    if(d.matchId)room.receiptId=d.matchId;
    const f=state.player;
    if(!f||!f.alive||state.matchState==='ended'||d.ack<(room.combatSeq||0))return;
    const stage=room.state.modeId==='arms_race';
    if(stage){
      if(d.epoch!==f.deaths+1||room.armsEpoch===d.epoch&&d.version<=room.armsVersion)return;
      if(f.awaitingKit&&!d.kit)return;
      room.armsEpoch=d.epoch;
      room.armsVersion=d.version;

    }
    room.combatSeq=d.ack;
    if(d.kit){
      f.applyLoadout(d.kit,stage,true);
      f.fireTimer=Math.max(d.fire,d.swap);f.meleeCooldown=d.melee;
      f.ap=room.state.players.get(room.sessionId).ap;
    }
    for(const t of d.temporary||[]){
      if(f.weapons[t.slot]?.id!==t.id)f.equipSlot(t.slot,t.id);
      f.maxReserve[t.slot]=t.reserve;
      f.tempGuns[t.slot]=t;
    }
    Object.assign(f,{ammo:d.ammo,reserveAmmo:d.reserve,weaponIdx:d.slot,grenades:d.grenades,
      gadgetCharges:d.charges,stamina:d.stamina,boost:d.boost,grenadeCd:d.grenadeCd,gadgetCd:d.gadgetCd});
    if(!d.reload||!f.reloadTimer||d.kit)f.reloadTimer=f.reloadTotal=d.reload;
    if(!d.cast||!f.gadgetCastTimer||d.kit)f.gadgetCastTimer=f.gadgetCastTotal=d.cast;
  });
  listen('barrel_state',({idx,left})=>{
    const br=state.barrels[idx];
    if(br){br.alive=false;br.respawnTimer=left}
  });

  listen('trajectory',d=>{
    for(const b of state.bullets){
      if(b.owner!==state.player||b.launchId!==d.launchId)continue;
      const a=d.angles[b.pellet];
      if(!Number.isFinite(a))continue;
      b.vx=Math.cos(a)*d.speed;b.vy=Math.sin(a)*d.speed;
      b.x=d.x+Math.cos(a)*b.traveled;b.y=d.y+Math.sin(a)*b.traveled;
    }
  });
  listen('detonate',d=>triggerExplosion(d.x,d.y,d.radius,0,0,null));
  const handleRemoteShoot = (data) => {
    const shooter = state.fighters.find(f => f.id === data.senderId);
    if (!shooter || !shooter.alive) return;

    const w = data.weaponId ? computeWeaponStats(data.weaponId, {}, 'pvp') : shooter.weapon;
    shooter.recoilOffset = w.recoil || 4;
    // 房间提供开火暴露时长。消音不能抹掉已有的声呐标记，旧版房间沿用原规则。
    const duration=Number.isFinite(data.revealSec)?data.revealSec:GAMEPLAY_CONFIG.radar.firingRevealSec;
    if(duration>0)shooter.radarRevealTimer=Math.max(shooter.radarRevealTimer||0,duration);
    playWeaponSound(shooter, w, data.suppressed === true || w.silentRadar);

    const pellets = w.pellets || 1;
    const spread = pellets > 1 ? (w.baseSpread || 0.08) : 0;
    const speed = w.speed || 1100;

    for (let i = 0; i < pellets; i++) {
      const angle = data.angles?.[i] ?? (data.angle + (pellets > 1 ? (Math.random() - 0.5) * spread * 2 : 0));
      state.bullets.push({
        owner: shooter, weaponId: w.id, x: data.x, y: data.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        dmg: 0, apDmgMult: 1, knockback: 0,
        color: shooter.tracerTint || w.color || '#facc15', isCustomTracer:!!shooter.tracerTint,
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

  // 只比较服务端连续快照，不读本地预测血量。逐击回执先于同一连接的状态补丁抵达。
  const lastHealth = new Map();
  const reportedLoss = new Map();
  let receivedHits=0, receivedHead=false;
  const showLoss = (target, amount, ap, head = false) =>
    pushDamageFloat(state.floatTexts,target,amount,ap,head);
  let waitingForStart=room.state.matchState==='waiting';
  const notifyPoint=pointFeedback();
  const syncPlayersFromState = (st,restored=false) => {
    if (!isActiveRoom()) return;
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
    state.hardpoint=readPoint(st);
    if(st.modeId==='hardpoint')notifyPoint(state.hardpoint,restored);

    if (st.matchState === 'countdown' || st.matchState === 'playing') {
      if(waitingForStart&&state.player?.id===room.sessionId){waitingForStart=false;sendLoadoutMeta(state.player)}
      if (state.matchState === 'countdown' && st.matchState === 'playing') {
        state.goBannerTimer = visual.hud.messages.goSec;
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
        f.avatarId = roomVisual(p).avatar;
        f.avatarUrl = p.avatarUrl || '';
        // 第一帧按服务端已分配位置入场；后续自身位置仍由原本地模拟负责。
        f.x = p.x;
        f.y = p.y;
        if (isRemote) {
          f.lastNetTime = nowMs;
        } else if (isMe) {
          f.appearance = equippedLook(ownerKey(isGuestSession()?null:getCurrentAccount()),getProfile());
          state.player = f;
          if(room.returning)Object.assign(f,{vx:p.vx,vy:p.vy,inputSeq:p.inputAck||0,invulnTimer:0});
          else {sendLoadoutMeta(f);sendPlayerSync(f)}
        }
        state.fighters.push(f);
      }

      if (!p.isBot) {
        const visualState=roomVisual(p);
        if(isRemote||visualState.source!=='missing')f.appearance=visualState.look;
        f.visorTint=visualState.tint;f.tracerTint=visualState.tracer;
      }

      if (f.team !== p.team) {
        f.team = p.team;
        f.color = p.team === 'blue' ? '#3b82f6' : '#ef4444';
      }

      const prev = lastHealth.get(id);
      if (prev?.alive && (st.matchState === 'playing' || st.matchState === 'ended')) {
        // 旧房间可能只通知攻击者或不发回执，同一网络帧仅补剩余扣血。
        const missing = prev.hp - p.hp - (reportedLoss.get(id) || 0);
        showLoss(f, missing, p.ap, isMe && receivedHits===1 && receivedHead);
      }
      if(isMe){receivedHits=0;receivedHead=false;}
      reportedLoss.delete(id);
      lastHealth.set(id, {hp:p.hp, alive:p.alive});
      const wasAlive = f.alive;
      const prevHp = f.hp;
      const prevAp = f.ap;
      f.hp = Math.min(p.hp, f.maxHp);
      if(isMe&&st.matchState==='playing'&&p.inputAck)reconcile(f,p,getMapData(state.currentMapId),getActiveSolidRects());
      if (isRemote && p.maxAp > 0) f.maxAp = p.maxAp;
      f.ap = Math.min(p.ap, f.maxAp);
      f.alive = p.alive;
      if(st.modeId==='hardpoint')f.hot=credits.get(id);
      f.kills = p.kills; f.deaths = p.deaths;
      f.assists = p.assists || 0;
      f.isRemote = isRemote;
      if (!isMe) f.ping = p.isBot ? -1 : (p.ping ?? 0);

      if (isMe && wasAlive && f.alive && (f.hp < prevHp - 0.1 || f.ap < prevAp - 0.1)) {
        f.combatTimer = fighterCfg.combatExitTime;
        f.hitFlash = 0.12;
      }

      if (wasAlive && !f.alive) {
        f.respawnTimer = fighterCfg.respawnTime;
      }

      if (f.isRemote) {
        f.meleeId=meleeId(p.meleeId);
        if((p.motionFlags&128)&&(!(f.motionFlags&128)||p.swingSeq!==f.swingSeq))f.meleeSlashTimer=duration(WEAPONS_DB[f.meleeId]);
        f.swingSeq=p.swingSeq;
        f.motionFlags = p.motionFlags || 0;f.castPose=p.castPose||0;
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
        f.hasLaser = !!p.hasLaser;
        f.visualParts = p.visualParts || 0;
        if (p.activeWeaponId) {
          if (!f.weapons[f.weaponIdx] || f.weapons[f.weaponIdx].id !== p.activeWeaponId) {
            f.weapons[f.weaponIdx] = computeWeaponStats(p.activeWeaponId, {}, 'pvp');
          }
          f.weapons[f.weaponIdx].gunSkin=p.gunSkin||'stock';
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
        lastHealth.delete(state.fighters[i].id);
        reportedLoss.delete(state.fighters[i].id);
        state.fighters.splice(i, 1);
      }
    }
  };

  syncPlayersFromState(room.state);
  if(room.state.matchState==='round_end')state.matchState='round_end';
  if(room.returning||['arms_race','hardpoint'].includes(state.currentModeId)&&room.state.matchState==='playing')room.send('resume_fields');
  // 第二位入场者同样从自己的真实出生点开始镜头跟随。
  Object.assign(state.camera, cameraTarget(getMapData(state.currentMapId), state.player.cx, state.player.cy));
  function watch(target){
    target.onStateChange(st=>{if(target===room)syncPlayersFromState(st)});
    target.canResume=()=>isActiveRoom()&&state.matchState!=='ended';
    target.resumeMatch=next=>{
      if(!target.canResume()||room!==target)return false;
      const me=next.state.players.get(next.sessionId);
      if(!me)return false;
      room=activeOnlineRoom=next;
      for(const [type,handler] of handlers)bind(next,type,handler);
      watch(next);
      lastHealth.clear();reportedLoss.clear();receivedHits=0;receivedHead=false;
      state.fields=[];state.bullets.length=state.grenades.length=state.bulletTrails.length=0;
      const f=state.player;
      if(me.alive&&(!f.alive||me.deaths>f.deaths))f.respawn();
      if(me.alive&&state.currentModeId==='arms_race')f.awaitingKit=true;
      Object.assign(f,{inputSeq:me.inputAck||0,x:me.x,y:me.y,vx:me.vx,vy:me.vy,history:[],lastInput:null});
      syncPlayersFromState(next.state,true);
      if(next.state.matchState==='round_end')state.matchState='round_end';
      if(['countdown','playing','round_end'].includes(next.state.matchState))next.send('resume_fields');
      if(next.state.matchState==='ended')next.send('resume_result');
      return true;
    };
  }
  watch(room);

  pingAccum = 0;
  listen('pong', ({ t }) => {
    if (state.player && t) {
      state.player.ping = Math.max(1, Math.min(NETWORK_CONFIG.ping.displayMaxMs, Math.round(Date.now() - t)));
    }
  });
  sendPing(Date.now(), 0);

  // 本机立即预测弹道，命中反馈和飘字只在房间确认扣血后播放。
  listen('damage_result', ({ attackerId,targetId, hpLoss, ap, isHeadshot }) => {
    const target = state.fighters.find(f => f.id === targetId);
    if (!target || !Number.isFinite(hpLoss) || hpLoss <= 0) return;
    if(attackerId===room.sessionId&&targetId!==attackerId)triggerOnlineHitFeedback(target,isHeadshot);
    showLoss(target, hpLoss, ap, isHeadshot);
    reportedLoss.set(targetId, (reportedLoss.get(targetId) || 0) + hpLoss);
  });

  listen('damaged', ({ attackerX, attackerY, isHeadshot }) => {
    receivedHits++;
    receivedHead=!!isHeadshot;
    if (!state.player || !state.player.alive) return;
    state.damageIndicators.push({
      angle: Math.atan2(attackerY - state.player.cy, attackerX - state.player.cx),
      alpha: 1.0,
      isHeadshot: !!isHeadshot
    });
  });

  listen('barrel_boom', ({ idx, x, y }) => {
    const br = state.barrels[idx];
    if (br && br.alive) {
      br.alive = false;
      br.respawnTimer = barrelCfg.respawnTime;
      triggerExplosion(x || (br.x + br.w / 2), y || (br.y + br.h / 2), barrelCfg.explosionRadius, 0, 0, null);
    }
  });

  listen('supply_taken', (data) => {
    const idx = typeof data?.idx === 'number' ? data.idx : 0;
    const s = state.supplies?.[idx] || state.supply;
    if (s) {
      if(data.player===room.sessionId&&state.player){
        const f=state.player;
        state.floatTexts.push({x:f.cx,y:f.y-14,vy:-45,text:'+补给 (血/甲/弹/道具)',color:'#4ade80',life:1.1});
      }
      s.active = false;
      s.respawnTimer = data.left??supplyCfg.respawnTime;
    }
  });

  listen('round_end', ({ winner, reason }) => {
    state.matchState = 'round_end';
    state.roundEndTimer = GAMEPLAY_CONFIG.match.roundEndDelaySec;
    state.roundResult = { winner, reason: reason || '本回合已结束' };
    state.roundEndText = winner === 'blue' ? '蓝队赢得本回合' : (winner === 'red' ? '红队赢得本回合' : '本回合平局');
    state.roundEndColor = winner === 'blue' ? '#60a5fa' : (winner === 'red' ? '#f87171' : '#facc15');
    if (state.player) playRoundEnd(winner === state.player.team);
    state.announcements.push({
      title: state.roundEndText,
      sub: reason,
      color: state.roundEndColor,
      life: visual.hud.messages.roundSec, maxLife: visual.hud.messages.roundSec
    });
  });

  listen('match_ended', (res) => {
    room.receivedResult=true;
    state.hardpoint=null;
    if(state.arms){state.arms=null;state.weaponPoints=[]}
    if (state.matchState === 'ended') return;
    if (res.teamScore) state.teamScore = res.teamScore;
    state.matchState = 'ended';
    if(res.contributions)applyCredit(res.contributions);
    state.matchResult = res;
    if(!isGuestSession()){
      state.matchSettlement=room.accountBound===false?{unranked:true}:readSettlement(res.matchId,reward=>{
        if(state.matchResult===res)state.matchSettlement={...reward,isCustomRoom:state.isPrivateRoom};
      });
    }else state.matchSettlement = settleMatch(res, state.player);
  });

  listen('shoot', handleRemoteShoot);
  listen('shoots_batch', list => {
    if (!Array.isArray(list)) return;
    for (const item of list) handleRemoteShoot(item);
  });

  listen('device_trigger',({uid,id,hold,x,y})=>{
    if(!hold)state.fields=(state.fields||[]).filter(z=>z.uid!==uid);
    if(hold){
      const z=state.fields?.find(r=>r.uid===uid);
      if(z)closeTrap(z,{id,x,bottom:y},hold);
      const p=state.fighters.find(a=>a.id===id);
      if(p?.alive)immobilize(p,hold);
    }else triggerExplosion(x,y,grenadeCfg.explosionRadius,0,0,null);
  });
  listen('shield_hp',({uid,hp})=>{
    const z=state.fields?.find(r=>r.uid===uid);
    if(z)z.hp=hp;
  });
  listen('active_fields',zones=>{state.fields=zones});
  listen('restore_trap',seconds=>{if(state.player?.alive)immobilize(state.player,seconds)});
  listen('tactical_field',z=>{
    if(state.matchState==='playing')(state.fields??=[]).push(z);
  });
  listen('grenade', data => {
    const owner = state.fighters.find(f => f.id === data.senderId);
    if (!owner) return;
    state.grenades.push({
      owner, kind:throwable(data.kind).id, weaponId: 'grenade', x: data.x, y: data.y, vx: data.vx, vy: data.vy,
      fuse: grenadeCfg.fuse, isRemoteVisual: true
    });
  });

  listen('kill', k => {
    const isBlast = !!k.isBlast || k.weapon === '爆炸';
    const source = killSource(k.weaponId, isBlast, k.weapon);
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

    if (!k.self && k.killerId === room.sessionId && state.player) {
      const me = state.player;
      recordPlayerKill(source.id, !!k.isHeadshot, isBlast);
      isRevenge = notifyPlayerKill(me, k.victimId, k.victimName,{source,headshot:k.isHeadshot,victim:victimObj});
      state.screenShake = Math.max(state.screenShake, visual.fx.eliminationShake);

      if(me.alive&&me.perkMods.quickFix)me.combatTimer=0;
    }

    const hsTag = k.isHeadshot ? ' 🎯' : '';
    const revTag = isRevenge ? ' 🔥复仇' : '';
    state.killFeed.unshift({
      text: `${k.killerName} [${source.short}${hsTag}${revTag}] ${k.victimName}`,
      color: k.killerTeam === 'blue' ? '#93c5fd' : '#fca5a5',
      killer: k.killerName, killerTeam: k.killerTeam, weapon: source.short, weaponId: source.id,
      isHeadshot: k.isHeadshot, isRevenge,
      victim: k.victimName, victimTeam: k.victimTeam, life: visual.hud.killFeed.lifetimeSec
    });
    if (state.killFeed.length > visual.hud.killFeed.maxEntries) state.killFeed.length = visual.hud.killFeed.maxEntries;

    if (k.victimId === room.sessionId && state.player) {
      state.player.streak = 0;
      state.player.multiKill = 0;
      state.player.multiKillTimer = 0;
      state.screenShake = Math.max(state.screenShake, visual.fx.eliminationShake);

      const killer = state.fighters.find(f => f.id === k.killerId);
      const distM = killer
        ? Math.max(1, Math.round(Math.hypot(state.player.cx - killer.cx, state.player.cy - killer.cy) / 14))
        : 0;
      state.nemesisId = k.self ? null : k.killerId;
      state.deathReport = {
        killerName: k.killerName,
        killerTeam: k.killerTeam,
        weaponName: source.name, weaponId: source.id,
        isHeadshot: !!k.isHeadshot,
        isBlast,
        damage: k.dmg || 0,
        dist: distM,
        killerHp: k.killerHp ?? (killer ? Math.max(0, Math.ceil(killer.hp)) : 0),
        killerAp: k.killerAp ?? (killer ? Math.max(0, Math.ceil(killer.ap)) : 0)
      };
    }
  });

  listen('respawn', ({ id, x, y, epoch }) => {
    if(state.currentModeId==='arms_race'&&(epoch!==state.player.deaths+1||epoch<=(room.lastSpawn||room.armsEpoch||0)))return;
    if(id===room.sessionId){room.lastSpawn=epoch;room.armsEpoch=undefined}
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

  listen('round_start', () => {
    const map = getMapData(state.currentMapId);
    state.bullets.length = 0; state.bulletTrails.length = 0;
    state.grenades.length = 0;state.fields=[];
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
  return true;
}

function resetEliminationRound() {
  const map = getMapData(state.currentMapId);
  const mode = GAME_MODES[state.currentModeId] || GAME_MODES.elimination;
  const barrelCfg = GAMEPLAY_CONFIG.interactables.barrel;

  state.bullets.length = 0; state.bulletTrails.length = 0; state.grenades.length = 0;state.fields=[]; state.particles.length = 0;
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
  state.matchTimeLeft = mode.timeLimitSec;
}

function getPlayerInput() {
  const { player, mouse, keys, matchState } = state;
  const aimAngle = mouse.touchAngle ?? Math.atan2(mouse.worldY - player.cy, mouse.worldX - player.cx);
  if (matchState !== 'playing') {
    return { moveX: 0, up: false, jump: false, down: false, roll: false, aimAngle, shoot: false, scope: false, grenadeHold: false };
  }
  const moveX = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
  const up = !!(keys.Climb || keys['KeyW'] || keys['ArrowUp']);
  const jump = !!(keys['KeyW'] || keys['Space'] || keys['ArrowUp']);
  const down = !!(keys['KeyS'] || keys['ArrowDown']);
  const roll = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  const shoot = player.weapon.auto ? mouse.down : mouse.justPressed;
  const grenadeHold = !!keys['KeyG'];
  return { moveX, up, jump, down, roll, aimAngle, shoot, scope: mouse.rightDown, grenadeHold };
}

function triggerOnlineHitFeedback(target, isHeadshot = false) {
  state.hitmarker.timer = visual.fx.hitMarkerSec;
  state.hitmarker.isHeadshot = isHeadshot;
  playHit(isHeadshot);
  target.hitFlash = 0.12;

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

export function triggerExplosion(x, y, radius, maxDmg, knockback, owner, launchId = null, weaponId = null) {
  playExplosion(calcDistVolume(x, y, audio.distance.explosion));
  const distToPlayer = Math.hypot(state.player.cx - x, state.player.cy - y);
  const fx = visual.fx.explosion;
  if (distToPlayer < fx.radiusPx) {
    state.screenShake = Math.max(state.screenShake, fx.shake * (1 - distToPlayer / fx.falloffPx));
    state.hitStopTimer = fx.hitStopSec;
  }
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 320;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.35 + Math.random() * 0.25, maxLife: 0.6,
      size: 4 + Math.random() * 7, color: i % 2 === 0 ? '#ff6b35' : '#ffd166'
    });
  }
  if(!state.isOnline&&maxDmg>0)for(const z of state.fields||[])if(z.kind==='shield'&&z.hp)
    z.hp=Math.max(0,z.hp-maxDmg*Math.max(0,1-Math.hypot(z.x+7-x,z.y+28-y)/radius));
  if (maxDmg > 0 && !state.isOnline) {
    for (const f of state.fighters) {
      if (!f.alive || f.disconnected || (owner && f !== owner && f.team === owner.team)) continue;
      const factor = blastFactor(x, y, radius, f);
      if (!factor) continue;
      {
        const angle = Math.atan2(f.cy - y, f.cx - x);
        f.takeDamage(maxDmg * factor, Math.cos(angle) * knockback * factor,
          Math.sin(angle) * knockback * factor - 110, owner, false, 1, true, null, weaponId);
      }
    }
  }

  // 爆炸精确判定范围圆环（外圈为真实伤害半径，内圈为扩散冲击波）
  state.particles.push({
    type: 'blastRing',
    x, y,
    vx: 0, vy: 0,
    radius,
    life: visual.fx.blastRingSec,
    maxLife: visual.fx.blastRingSec,
    color: '#fb923c'
  });
}

export function updateWorld(dt) {
  tickHighlights(state.highlights,dt,state.matchState==='ended');
  // 结算后只推进表现计时，避免残留弹道和 Bot 在战报下继续计分。
  if(state.matchState==='ended'||state.matchState==='round_end'){
    state.screenShake=0;
    for(const f of state.fighters)if(f.meleeSlashTimer>0)f.meleeSlashTimer=Math.max(0,f.meleeSlashTimer-dt);
    if(state.matchState==='ended')return;
  }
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
    if(!state.isOnline&&state.fields?.some(z=>throws[z.kind]?.contact)){
      const people=state.fighters.map(f=>({id:f.id,x:f.cx,top:f.y,bottom:f.y+f.h,team:f.team,alive:f.alive,f}));
      for(const z of [...state.fields]){
        const t=contactTarget(z,people.filter(a=>a.f.alive));
        if(!t)continue;
        if(z.kind==='trap'){closeTrap(z,t);immobilize(t.f,throws.trap.hold)}
        else state.fields.splice(state.fields.indexOf(z),1);
        if(z.kind!=='trap')triggerExplosion(z.x,z.y,gc.explosionRadius,gc.explosionDmg,gc.explosionKnockback,state.fighters.find(f=>f.id===z.owner),null,z.kind);
      }
    }
    advanceFields(state.fields,dt,state.isOnline?null:(z,spec)=>{
      burnShields(state.fields,z,spec.damage);
      const owner=state.fighters.find(f=>f.id===z.owner);
      if(!owner)return;
      for(const f of state.fighters)if(f.alive&&(f.team!==z.team||f.id===z.owner)&&inside(z,f.cx,f.cy))
        f.takeDamage(spec.damage,0,0,owner,false,1,true,null,'fire');
    });
    state.matchTimeLeft = Math.max(0, state.matchTimeLeft - dt);
  }
  if (!state.isOnline && state.matchState === 'countdown') {
    state.countdownTimer -= dt;
    if (state.countdownTimer <= 0) { state.matchState = 'playing'; state.goBannerTimer = visual.hud.messages.goSec; }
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
      if (d.holdTimer <= 0 && d.openAmount < audio.door.openBelow) {
        playDoor(calcDistVolume(d.x + d.w / 2, d.y + d.h / 2, audio.distance.door));
      }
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
  const targetCam = cameraTarget(map, camTarget.cx, camTarget.cy, leadX, leadY);
  const camSmooth = player.isScoped ? camCfg.scopedSmooth : camCfg.smooth;
  camera.x += (targetCam.x - camera.x) * Math.min(1, dt * camSmooth);
  camera.y += (targetCam.y - camera.y) * Math.min(1, dt * camSmooth);

  const pointer = screenToWorld(camera, mouse.screenX, mouse.screenY);
  mouse.worldX = pointer.x;
  mouse.worldY = pointer.y;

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
    if(state.isOnline&&f===player&&f.alive&&state.matchState==='playing'&&currentRoom){
      const key=[input.moveX,input.up,input.down,input.jump,input.scope,f.stance==='prone'].join(',');
      netSyncAccum+=dt;
      if(key!==f.lastInput||netSyncAccum>=NETWORK_CONFIG.sync.clientIntervalMs/1000){
        f.lastInput=key;netSyncAccum=0;sendPlayerSync(f,input);
      }
      const history=f.history??=[];
      history.push({seq:f.inputSeq,dt,input:{...input,prone:f.stance==='prone'},
        gear:{mods:f.perkMods,armor:f.armor,weapon:f.weapon,scope:input.scope&&f.weapon.hasScope&&!f.reloadTimer,
          cast:f.gadgetCastTimer>0,bound:f.trapped>0,roll:f.rollTimer>0?f.rollDir:0}});
      if(history.length>120)history.shift();
    }
    f.update(dt, input, solids);
  }
  mouse.justPressed = false;

  if (state.isOnline && currentRoom) {
    pingAccum += dt;
    if (pingAccum >= NETWORK_CONFIG.ping.displayIntervalMs / 1000) {
      pingAccum = 0;
      sendPing(Date.now(), state.player?.ping || 0);
    }
  }

  for (let i = state.grenades.length - 1; i >= 0; i--) {
    const g = state.grenades[i];
    g.spin=(g.spin||0)+Math.max(-15,Math.min(15,g.vx/31))*dt;
    if(g.kind==='fire'){
      const bodies=state.fighters.filter(f=>f.alive&&!f.disconnected).map(f=>({id:f.id,x:f.x,y:f.y,w:f.w,h:f.h}));
      bodies.push(...solids.filter(r=>r.kind==='shield'||r.isDoor));
      const fireSurfaces=map.platforms;
      g.landed=advanceFire(g,dt,fireSurfaces,bodies);
      if(!g.landed){
        if(g.y>map.height+80||g.flight>4.5)state.grenades.splice(i,1);
        continue;
      }
    }else{
      bounce(g,dt,map,solids);
    }
    if (g.landed||g.fuse <= 0) {
      const kind=throwable(g.kind).id;
      if(state.isOnline){state.grenades.splice(i,1);continue}
      if(kind==='frag')triggerExplosion(g.x,g.y,gc.explosionRadius,gc.explosionDmg,gc.explosionKnockback,g.owner,g.launchId,g.weaponId);
      else{
        const z=field(kind,g.x,g.y,g.owner.id,g.owner.team);
        if(kind==='fire')groundFire(z,map.platforms);
        if(kind==='flash')z.targets=state.fighters.filter(f=>f.alive&&(f.team!==z.team||f.id===z.owner)&&inside(z,f.cx,f.cy)).map(f=>f.id);
        (state.fields??=[]).push(z);
      }
      state.grenades.splice(i, 1);
    }
  }

  for (let i = state.bulletTrails.length - 1; i >= 0; i--) {
    if ((state.bulletTrails[i].fade -= dt) <= 0) state.bulletTrails.splice(i, 1);
  }
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    const x = b.x, y = b.y;
    const speed = Math.hypot(b.vx, b.vy);
    const remaining = b.maxRange ? b.maxRange - (b.traveled || 0) : Infinity;
    const time = Math.min(dt, b.life, remaining / speed);
    if (!(time > 0) || !speed) { state.bullets.splice(i, 1); continue; }
    const dx = b.vx * time, dy = b.vy * time;
    const hits = traceShot(x, y, dx, dy, b.owner, state.fighters, solids, state.barrels, b.hitIds);
    let stopped = false;
    for (const hit of hits) {
      b.x = x + dx * hit.t;
      b.y = y + dy * hit.t;
      if (hit.kind === 'barrel') {
        const br = state.barrels[hit.index];
        if(state.isOnline){stopped=true;break}
        br.hp -= b.dmg;
        if (br.hp <= 0) {
          const bx = br.x + br.w / 2, by = br.y + br.h / 2;
          br.alive = false; br.respawnTimer = barrelCfg.respawnTime;
          triggerExplosion(bx, by, barrelCfg.explosionRadius, barrelCfg.explosionDmg, barrelCfg.explosionKnockback, b.owner, null, 'barrel');
        }
      } else if (b.explosive) {
        if(!state.isOnline)triggerExplosion(b.x, b.y, b.splashRadius, b.dmg, b.knockback, b.owner, b.launchId, b.weaponId);
      } else if (hit.kind === 'wall') {
        if(hit.shield){
          if(!state.isOnline)hit.shield.hp=Math.max(0,hit.shield.hp-b.dmg);
        }
        for (let k = 0; k < 3; k++) {
          state.particles.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 140, vy: (Math.random() - 0.5) * 140, life: 0.14, maxLife: 0.14, size: 2.5, color: '#cbd5e1' });
        }
      } else {
        const f = hit.target;
        if(!state.isOnline){
          f.takeDamage(b.dmg, b.vx / speed * b.knockback, b.vy / speed * b.knockback - 35, b.owner, hit.head, b.apDmgMult, false, b.headshotMult, b.weaponId);
        }
        b.hitIds.add(f.id);
        if (b.pierce) continue;
      }
      stopped = true;
      break;
    }
    if (!stopped) {
      b.x = x + dx; b.y = y + dy;
      b.traveled = (b.traveled || 0) + speed * time;
      b.life -= dt;
    }
    if (stopped || b.life <= 0 || time >= remaining / speed ||
        b.x < 0 || b.x > map.width || b.y < 0 || b.y > map.height) {
      // 贴脸命中时，子弹可能在首次渲染前已销毁。仅保留到实际撞点的残影。
      if (!b.explosive) {
        const traveled = b.traveled + (stopped ? Math.hypot(b.x-x,b.y-y) : 0);
        const {x: endX,y: endY,vx,vy,color,weaponId,isCustomTracer} = b;
        state.bulletTrails.push({x:endX,y:endY,vx,vy,color,weaponId,isCustomTracer,traveled,fade:0.06});
      }
      state.bullets.splice(i, 1);
    }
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
  if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * visual.fx.screenShakeDecay);

  if (state.matchState !== 'playing' || state.isOnline || mode.isPractice) return;
  let round;
  if (mode.isRoundBased) {
    const alive = team => state.fighters.filter(f => f.team === team && f.alive && !f.disconnected).length;
    round = roundResult(alive('blue'), alive('red'), state.matchTimeLeft);
    if (!round) return;
    if(round.winner==='draw'){state.teamScore.blue++;state.teamScore.red++}
    else state.teamScore[round.winner]++;
    playRoundEnd(round.winner === player.team);
  }
  const result = matchResult(mode, state.teamScore.blue, state.teamScore.red, state.matchTimeLeft);
  if (result) {
    state.matchState = 'ended';
    state.matchResult = result;
    state.matchSettlement = isGuestSession()?settleMatch({...result,period:state.localPeriod}, player):{unranked:true,practice:true};
  } else if (round) {
    state.matchState = 'round_end';
    state.roundEndTimer = GAMEPLAY_CONFIG.match.roundEndDelaySec;
    state.roundResult = round;
    state.roundEndText = `第 ${state.roundNumber} 回合 · ${round.reason}`;
    state.roundEndColor = round.winner === 'blue' ? '#60a5fa' : (round.winner === 'red' ? '#f87171' : '#facc15');
  }
}
