import {beginSwing} from './footSimulation.js';
import {meleeWeapons} from '../../js/config/melee.js';
import {insideZone} from '../../js/shared/objectiveZones.js';
import {HotBots} from './hotBots.js';
import * as armsBot from './armsBot.js';
import {castCode} from '../../js/shared/gadgetPose.js';
import { decideBot, resetBotAI } from '../../js/shared/botAI.js';
import { getBotDifficulty } from '../../js/config/botConfig.js';
import { blastResistance } from '../../js/shared/damage.js';
import { computePerksModifiers } from '../../js/config/perks.js';
import { traceShot, muzzlePoint } from '../../js/shared/hitbox.js';
import { rectOverlap, stepLadder, accelerate, jump, applyGravity, moveBody } from '../../js/shared/movement.js';
import { GAMEPLAY_CONFIG } from '../../js/config/gameplay.js';
import { getMapData } from '../../js/config/maps.js';
import { ARMORS_DB, DEFAULT_PRESETS, computeWeaponStats } from '../../js/config/weapons.js';

const fc = GAMEPLAY_CONFIG.fighter;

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

// 通过原型共享访问器，读取本帧最新的位置、阵亡状态和队友的选梯意图。
class BotView {
  constructor(player, bot) {
    this.player = player;
    this.bot = bot;
  }
  get id() { return this.player.id; }
  get alive() { return this.player.alive; }
  get team() { return this.player.team; }
  get isBot() { return this.player.isBot; }
  get x() { return this.player.x; }
  get y() { return this.player.y; }
  get h() { return fc.height[this.player.stance] ?? fc.height.stand; }
  get cx() { return this.x + fc.width / 2; }
  get cy() { return this.y + (this.player.stance === 'prone' ? 10 : this.h * 0.42); }
  get aiGoal() { return this.bot?.aiGoal; }
  get aiTargetLadder() { return this.bot?.aiTargetLadder; }
  get aiApproachLadder() { return this.bot?.aiApproachLadder; }
}

class ServerBot {
  constructor(id, team, difficulty = 'normal') {
    this.id = id;
    this.team = team;
    this.difficulty = difficulty;
    this.w = fc.width;
    this.h = fc.height.stand;
    this.stance = 'stand';
    this.reset(null);
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + (this.stance === 'prone' ? 10 : this.h * 0.42); }

  reset(map) {
    const preset = DEFAULT_PRESETS[Math.floor(Math.random() * DEFAULT_PRESETS.length)];
    const armor = ARMORS_DB[preset.armorId] || ARMORS_DB.standard;
    const perks = computePerksModifiers(preset.perks || {});
    this.maxAp = armor.ap + (perks.bonusAp || 0);
    this.blastResist = blastResistance(armor, perks);
    this.primaryId = preset.primaryId;
    this.weapon = computeWeaponStats(preset.primaryId, preset.attachments || {}, 'pvp');
    this.ammo = this.weapon.mag;
    this.swing=null;this.slashUntil=0;
    this.blade=Object.values(meleeWeapons)[Math.abs([...String(this.id)].reduce((n,x)=>n+x.charCodeAt(0),0))%5];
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
    this.h = fc.height.stand; this.stance = 'stand';
    this.onGround = false; this.onLadder = false;
    this.dropThroughTimer = 0;
    this.facing = this.team === 'blue' ? 1 : -1;
    this.aimAngle = this.facing > 0 ? 0 : Math.PI;

    this.isBot = true;
    this.hotMotion=null;
    resetBotAI(this);
  }

  startReload() {
    if(this.stageAI){this.wantsReload=true;return}
    if (this.reloadTimer <= 0) this.reloadTimer = this.weapon.reload;
  }

  setStance(newStance, solids) {
    if (this.stance === newStance) return;
    const targetH = fc.height[newStance] ?? fc.height.stand;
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
  }

  initForMatch(mapId, playersMap) {
    this.hot=null;
    this.map = getMapData(mapId);
    this.solids = this.map.platforms.filter(p => p.type === 'solid');
    this.bots.clear();

    playersMap.forEach((p, id) => {
      if (!p.isBot) return;
      const bot = new ServerBot(id, p.team, p.difficulty);
      bot.trapped=0;bot.reset(this.map);
      this.bots.set(id, bot);
      this.syncToSchema(bot, p);
    });
  }

  respawnBot(botId, playersMap) {
    const p = playersMap.get(botId);
    const bot = this.bots.get(botId);
    if (!p || !bot || !this.map) return;
    bot.trapped=0;bot.reset(this.map);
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
    p.castPose=castCode(bot);
    p.motionFlags = (bot.weapon?.silentRadar ? 64 : 0)|(bot.slashUntil>Date.now()?128:0);
    if (p.hasLaser !== hl) p.hasLaser = hl;
  }

  step(dt, matchState, playersMap, modeId, callbacks) {
    if (!this.map || matchState !== 'playing') return;

    const orders=modeId==='hardpoint'&&callbacks.objective?(this.hot??=new HotBots(this.map)):null;
    if(orders)orders.update(callbacks.objective,callbacks.allies);
    const allPlayers = [];
    const fighters = [];
    playersMap.forEach(p => {
      allPlayers.push(p);
      fighters.push(new BotView(p, this.bots.get(p.id)));
    });
    this.solids=this.solids.filter(r=>r.kind!=='shield').concat((this.fields||[]).filter(z=>z.kind==='shield'&&z.hp));
    const context = { fields:this.fields,fighters, currentModeId: modeId, matchState };
    const cast = (x, y, angle, range) => raycastSolid(x, y, angle, range, this.solids);

    for (const [id, bot] of this.bots.entries()) {
      const p = playersMap.get(id);
      if (!p || !p.alive) continue;

      if (bot.fireTimer > 0) bot.fireTimer -= dt;
      if (bot.dropThroughTimer > 0) bot.dropThroughTimer -= dt;
      if(callbacks.armsRoom)armsBot.prepare(callbacks.armsRoom,bot,p);
      else if (bot.reloadTimer > 0) {
        bot.reloadTimer -= dt;
        if (bot.reloadTimer <= 0) {
          bot.ammo = bot.weapon.mag;
          bot.reloadTimer = 0;
        }
      }

      bot.alive = p.alive;
      bot.hp = p.hp;
      context.objectiveMove=orders?.move(bot,dt,this.solids);
      const task=orders?.tasks.get(id);
      context.clearTarget=task?.role==='clear'?f=>insideZone(task.goal.zone,f.player):null;
      const input = decideBot(bot, dt, context, this.map, cast);
      if(bot.trapped>0){
        bot.trapped=Math.max(0,bot.trapped-dt);bot.vx=bot.vy=0;
        bot.setStance('stand',this.solids);bot.aimAngle=input.aimAngle;
      }else this.stepPhysics(bot, dt, input);

      if(callbacks.armsRoom){
        this.syncToSchema(bot,p);
        armsBot.fight(callbacks.armsRoom,bot,p,input,cast);
        continue;
      }
      if (input.shoot && bot.fireTimer <= 0 && bot.reloadTimer <= 0) {
        if(callbacks.meleeRoom&&!input.smokeProbe&&bot.onGround&&!bot.onLadder&&input.targetDistance<=bot.blade.meleeRange){
          bot.fireTimer=bot.blade.fireRate;
          this.syncToSchema(bot,p);
          beginSwing(callbacks.meleeRoom,p,bot,bot.blade,bot.aimAngle,Date.now(),this.solids);
        }else this.fireBotWeapon(bot, p, allPlayers, callbacks);
      }

      this.syncToSchema(bot, p);
    }
  }

  stepPhysics(bot, dt, input) {
    const map = this.map;
    bot.aimAngle = input.aimAngle;
    bot.facing = Math.cos(bot.aimAngle) >= 0 ? 1 : -1;

    if (!stepLadder(bot, input, map, this.solids)) {
      if (input.down && bot.onGround) bot.setStance('crouch', this.solids);
      else if (!input.down && bot.stance === 'crouch') bot.setStance('stand', this.solids);

      const speed = fc.speed[bot.stance] * (bot.weapon.moveMult || 1);
      accelerate(bot, input.moveX * speed, dt);
      if (input.jump && bot.onGround) jump(bot, input.down, map, this.solids);
      applyGravity(bot, dt);
    }
    moveBody(bot, dt, map, this.solids);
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

    const { x: mx, y: my } = muzzlePoint(bot, w.len + 6, this.solids);
    callbacks.onShoot(bot.id, mx, my, bot.aimAngle, w.id, !!w.silentRadar);

    const pellets = w.pellets || 1;
    const spread = (w.baseSpread || 0.02) * getBotDifficulty(bot.difficulty).serverSpread;
    const maxRange = w.maxRange || 900;

    for (let i = 0; i < pellets; i++) {
      const ang = bot.aimAngle + (Math.random() - 0.5) * spread * 2;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const hits = traceShot(mx, my, dx * maxRange, dy * maxRange, bot, allPlayers, this.solids);
      if (w.explosive) {
        if (!hits.length) continue; // 与客户端一致，射程耗尽不引爆
        const bestT = hits[0].t * maxRange;
        const impactX = mx + dx * bestT;
        const impactY = my + dy * bestT;
        callbacks.onBlast(pSchema, impactX, impactY, w.splashRadius, w.dmg, w.short, w.id);
      } else {
        for (const hit of hits) {
          if(hit.shield)this.hitShield?.(hit.shield,w.dmg);
          if (hit.kind !== 'fighter') break;
          callbacks.onHit(pSchema, hit.target, w.dmg, w.short, hit.head, w.apDmgMult || 1.0, false, w.headshotMult || 1, w.id);
          if (!w.pierce) break;
        }
      }
    }
  }
}