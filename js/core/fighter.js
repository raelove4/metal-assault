import { getMapData } from '../config/maps.js';
import { GAME_MODES } from '../config/modes.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { ARMORS_DB, DEFAULT_PRESETS, computeWeaponStats } from '../config/weapons.js';
import { GADGETS_DB, computePerksModifiers } from '../config/perks.js';
import { state, GRAVITY } from '../state.js';
import { rectOverlap, raycastSolid } from './physics.js';
import { sanitizePreset, recordPlayerKill, getEquippedCosmetics } from './progression.js';
import { playShoot, playHit, playKill, playStreak, playRevenge, playReload, playGadget, calcDistVolume } from './audio.js';
import { sendShootEvent, sendGrenadeEvent, sendHealEvent, sendHitEvent, sendRollEvent, sendSupplyTakenEvent } from '../net/network.js';

export const BOT_DEBUG_CONFIG = {
  showStyleTag: true
};

const BOT_STYLE_LABELS = {
  aggressive: '好战',
  steady: '稳健',
  sneaky: '阴险',
  skirmisher: '游击'
};

export class Fighter {
  constructor(id, name, team, isBot = false) {
    const fc = GAMEPLAY_CONFIG.fighter;
    this.id = id;
    this.name = name;
    this.team = team;
    this.color = team === 'blue' ? '#3b82f6' : '#ef4444';
    this.isBot = isBot;
    this.isRemote = false;
    this.w = fc.width;
    this.h = fc.height.stand;
    this.kills = 0;
    this.deaths = 0;
    this.assists = 0;
    this.streak = 0;
    this.multiKill = 0;
    this.multiKillTimer = 0;
    this.assistTimers = new Map();
    this.weapons = [];
    this.armor = ARMORS_DB.standard;
    this.gadget = GADGETS_DB.stim;
    this.perkMods = computePerksModifiers({});
    this.disconnected = false;
    this.walkCycle = 0;
    this.swapToastTimer = 0;
    this.swapToastText = '';
    this.swapToastColor = '#facc15';
    this.respawn();
  }

  applyLoadout(preset) {

    if (this.isDummy) {
      preset = {
        ...preset,
        armorId: 'standard', // 想测裸伤可改成 'light' 或把下方 maxAp 设为 0
        perks: {}
      };
    }
    
    if (!this.isBot) preset = sanitizePreset(preset);
    this.perkMods = computePerksModifiers(preset.perks || {});

    const w1 = computeWeaponStats(preset.primaryId, preset.attachments, 'pvp');
    const w2 = (preset.primary2Id && preset.primary2Id !== preset.primaryId)
      ? computeWeaponStats(preset.primary2Id, preset.attachments2 || {}, 'pvp')
      : null;
    const wSec = computeWeaponStats(preset.secondaryId, {}, 'pvp');
    const wKnife = computeWeaponStats('knife', {}, 'pvp');

    // 固定 4 槽：[0]主1, [1]主2(可为null), [2]副武器, [3]战术刀
    this.weapons = [w1, w2, wSec, wKnife];
    this.armor = ARMORS_DB[preset.armorId] || ARMORS_DB.standard;
    this.gadget = GADGETS_DB[preset.gadgetId] || GADGETS_DB.stim;

    this.ammo = this.weapons.map(w => w ? w.mag : 0);
    const rMult = this.perkMods.reserveMult || 1;
    const rAdd = this.perkMods.reserveAdd || 0;
    this.maxReserve = this.weapons.map(w =>
      (!w || w.isMelee) ? 0 : Math.max(0, Math.round((w.maxReserve ?? w.mag * 3) * rMult + rAdd))
    );
    this.reserveAmmo = [...this.maxReserve];

    const gc = GAMEPLAY_CONFIG.grenade;
    this.maxAp = this.armor.ap + (this.perkMods.bonusAp || 0);
    this.ap = this.maxAp;
    this.grenades = gc.startCount + (this.perkMods.bonusGrenade || 0);
    this.maxGrenades = gc.maxCount + (this.perkMods.bonusGrenade || 0);

    this.gadgetCharges = this.gadget.maxCharges;
    this.gadgetCd = 0;
    this.gadgetCastTimer = 0;
    this.gadgetCastTotal = 0;
    this.weaponIdx = 0;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.isScoped = false;
  }

  showToast(text, color = '#facc15', duration = 0.85) {
    if (this.isBot || this.isRemote) return;
    this.swapToastText = text;
    this.swapToastColor = color;
    this.swapToastTimer = duration;
  }

  addReserveAmmo(amount, slotIdx = null, allowOverflow = false) {
    const targets = slotIdx === null ? [0, 1, 2] : [slotIdx];
    for (const i of targets) {
      const w = this.weapons[i];
      if (!w || w.isMelee) continue;
      const cap = allowOverflow ? Infinity : this.maxReserve[i];
      this.reserveAmmo[i] = Math.min(cap, this.reserveAmmo[i] + amount);
    }
  }

  respawn() {
    const map = getMapData(state.currentMapId);
    const fc = GAMEPLAY_CONFIG.fighter;
    const pool = map.spawns[this.team];
    const sp = pool[Math.floor(Math.random() * pool.length)];
    this.x = sp.x + (Math.random() * 20 - 10);
    this.y = sp.y;
    this.vx = 0; this.vy = 0;
    this.hp = fc.maxHp; this.maxHp = fc.maxHp; this.stamina = fc.stamina.max;
    this.alive = true; this.respawnTimer = 0;
    this.combatTimer = 0;
    this.assistTimers.clear();

    if (!this.isBot && !this.isRemote) {
      state.activePresetIdx = state.pendingPresetIdx;
      state.deathReport = null;
      this.applyLoadout(state.presets[state.activePresetIdx]);
    } else {
      const botPreset = DEFAULT_PRESETS[Math.floor(Math.random() * DEFAULT_PRESETS.length)];
      this.applyLoadout(botPreset);
    }

    this.onGround = false; this.onLadder = false;
    this.facing = this.team === 'blue' ? 1 : -1;
    this.aimAngle = this.facing > 0 ? 0 : Math.PI;
    this.stance = 'stand'; this.h = fc.height.stand; this.isScoped = false;

    this.rollTimer = 0; this.rollDir = 1; this.dropThroughTimer = 0;
    this.afterimages = []; this.meleeSlashTimer = 0;

    this.grenadeCd = 0;
    this.isAimingGrenade = false;
    this.grenadeInterrupted = false;
    this.fireTimer = 0; this.reloadTimer = 0; this.reloadTotal = 0; this.recoilOffset = 0; this.bloom = 0;
    this.hitFlash = 0; this.invulnTimer = fc.invulnTime; this.radarRevealTimer = 0;
    this.visAlpha = 1;

    this.aiThinkTimer = 0; this.aiMoveDir = this.team === 'blue' ? 1 : -1;
    this.aiJumpWant = false; this.aiDropWant = false; this.aiClimbDir = 0;

    // 👇 放在这里（respawn 方法最末尾）
    if (this.isDummy && this.dummySpawn) {
      this.x = this.dummySpawn.x;
      this.y = this.dummySpawn.y;
      this.hp = this.maxHp;
      this.ap = this.maxAp;
      this.invulnTimer = 0; // 重生后立刻可打，无无敌等待
    }
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + (this.stance === 'prone' ? 10 : this.h * 0.42); }
  get weapon() { return this.weapons[this.weaponIdx] || this.weapons[0]; }

  ggetHeadBox() {
    if (this.stance === 'prone') {
      const headX = this.facing >= 0 ? this.x + this.w - 14 : this.x - 4;
      return { x: headX, y: this.y - 4, w: 18, h: 16 };
    }
    if (this.stance === 'crouch') {
      return { x: this.x, y: this.y - 8, w: this.w, h: 20 };
    }
    // 站立：y 向上延伸 10px 包住帽子/头盔，总高 22px 覆盖整个头部到下巴
    return { x: this.x, y: this.y - 10, w: this.w, h: 22 };
  }

  setStance(newStance) {
    if (this.stance === newStance) return;
    const map = getMapData(state.currentMapId);
    const hMap = GAMEPLAY_CONFIG.fighter.height;
    const targetH = hMap[newStance] ?? hMap.stand;
    const newY = this.y + this.h - targetH;
    if (targetH > this.h) {
      for (const p of map.platforms) {
        if (p.type === 'solid' && rectOverlap(this.x, newY, this.w, targetH, p.x, p.y, p.w, p.h)) return;
      }
    }
    this.h = targetH; this.y = newY; this.stance = newStance;
  }

  toggleProne() {
    if (!this.alive || !this.onGround) return;
    this.setStance(this.stance === 'prone' ? 'stand' : 'prone');
  }

  switchWeapon(idx) {
    if (!this.alive || idx === this.weaponIdx || idx < 0 || idx >= this.weapons.length || !this.weapons[idx]) return;

    this.cancelGrenadeAim();

    this.weaponIdx = idx;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    const baseSwap = idx === 2 ? 0.12 : 0.18;
    this.fireTimer = baseSwap * this.perkMods.swapMult;
    this.bloom = 0; this.isScoped = false;
    this.gadgetCastTimer = 0;

    const w = this.weapons[idx];
    if (!w.isMelee && this.ammo[idx] === 0 && this.reserveAmmo[idx] === 0) {
      this.showToast(`${w.short} · NO AMMO`, '#ef4444', 0.9);
    } else {
      this.showToast(w.name, '#e2e8f0', 0.8);
    }
  }

  startReload() {
    if (!this.alive || this.reloadTimer > 0 || this.weapon.isMelee) return;
    if (this.ammo[this.weaponIdx] >= this.weapon.mag) return;

    this.cancelGrenadeAim();

    if (this.reserveAmmo[this.weaponIdx] <= 0) {
      this.showToast('NO AMMO', '#ef4444', 0.8);
      return;
    }

    const baseTime = this.weapon.reloadType === 'shell'
      ? (this.weapon.shellReload || 0.42)
      : this.weapon.reload;
    this.reloadTotal = baseTime * this.perkMods.reloadMult;
    this.reloadTimer = this.reloadTotal;
    this.isScoped = false;
    this.showToast('RELOADING...', '#facc15', 0.8);
    if (!this.isBot && !this.isRemote) playReload();
  }

  triggerRoll(dir) {
    const cost = this.perkMods.rollCost;
    const rollCfg = GAMEPLAY_CONFIG.fighter.roll;
    if (!this.alive || this.rollTimer > 0 || this.stamina < cost || this.onLadder) return;
    this.cancelGrenadeAim();
    this.stamina -= cost; this.isScoped = false; this.gadgetCastTimer = 0; this.setStance('stand');
    this.rollTimer = rollCfg.duration; this.rollDir = dir || this.facing;
    this.vx = this.rollDir * rollCfg.speed; this.vy = Math.min(this.vy, 0);
    if (state.isOnline && !this.isRemote) {
      sendRollEvent();
    }
  }

  cancelGrenadeAim() {
    if (this.isAimingGrenade) {
      this.isAimingGrenade = false;
      this.grenadeInterrupted = true;
    }
  }

  throwGrenade() {
    if (!this.alive || this.grenades <= 0 || this.grenadeCd > 0) return;
    const gc = GAMEPLAY_CONFIG.grenade;
    this.grenades--; this.grenadeCd = gc.cooldown;
    const gx = this.cx, gy = this.cy;
    const gvx = Math.cos(this.aimAngle) * gc.throwSpeed + this.vx * gc.inheritVx;
    const gvy = Math.sin(this.aimAngle) * gc.throwSpeed + gc.liftVy;
    state.grenades.push({ owner: this, x: gx, y: gy, vx: gvx, vy: gvy, fuse: gc.fuse });

    if (state.isOnline && !this.isRemote) {
      sendGrenadeEvent({
        x: Math.round(gx), y: Math.round(gy),
        vx: Math.round(gvx), vy: Math.round(gvy),
        botId: this.isBot ? this.id : null
      });
    }
  }

  useGadget() {
    if (!this.alive || this.gadgetCharges <= 0 || this.gadgetCd > 0 || this.gadgetCastTimer > 0 || this.rollTimer > 0) return;
    const g = this.gadget;
    if (g.id === 'stim' && this.hp >= this.maxHp && this.stamina >= 99) return;
    if (g.id === 'armor_plate' && this.ap >= this.maxAp) return;

    this.cancelGrenadeAim();

    this.isScoped = false;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.gadgetCastTotal = g.castTime || 0.4;
    this.gadgetCastTimer = this.gadgetCastTotal;
  }

  finishGadgetCast() {
    const g = this.gadget;
    const gdCfg = GAMEPLAY_CONFIG.gadgets;
    if (g.id === 'stim') {
      if (state.isOnline) {
        if (this === state.player) sendHealEvent(gdCfg.stimHeal, 0, this.maxHp, this.maxAp);
      } else {
        this.hp = Math.min(this.maxHp, this.hp + gdCfg.stimHeal);
      }
      this.stamina = GAMEPLAY_CONFIG.fighter.stamina.max;
      state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -48, text: `+${gdCfg.stimHeal} HP 急救针`, color: '#4ade80', life: 1.0 });
    } else if (g.id === 'armor_plate') {
      if (state.isOnline) {
        if (this === state.player) sendHealEvent(0, gdCfg.armorPlateAp, this.maxHp, this.maxAp);
      } else {
        this.ap = Math.min(this.maxAp, this.ap + gdCfg.armorPlateAp);
      }
      state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -48, text: `+${gdCfg.armorPlateAp} AP 插板`, color: '#60a5fa', life: 1.0 });
    } else if (g.id === 'ammo_pack') {
      this.ammo = this.weapons.map(w => w ? w.mag : 0);
      this.reserveAmmo = [...this.maxReserve];
      this.grenades = Math.min(this.maxGrenades, this.grenades + 1);
      this.reloadTimer = 0;
      this.reloadTotal = 0;
      state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -48, text: '弹药与手雷已补充', color: '#fbbf24', life: 1.0 });
    } else if (g.id === 'sonar_pulse') {
      let spotted = 0;
      for (const f of state.fighters) {
        if (f.team !== this.team && f.alive && Math.hypot(f.cx - this.cx, f.cy - this.cy) <= gdCfg.sonarRadius) {
          f.radarRevealTimer = Math.max(f.radarRevealTimer, gdCfg.sonarDuration * f.perkMods.radarRevealMult);
          spotted++;
        }
      }
      state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -48, text: `声呐发现 ${spotted} 名敌人`, color: '#38bdf8', life: 1.1 });
    }

    this.gadgetCharges--;
    this.gadgetCd = g.cooldown * this.perkMods.gadgetCdMult;
    if (!this.isBot && !this.isRemote) playGadget(g.id);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 110;
      state.particles.push({ x: this.cx, y: this.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35, maxLife: 0.35, size: 3.5, color: g.color });
    }
  }

  getCurrentSpread() {
    const w = this.weapon;
    if (w.isMelee) return 0;
    if (this.isScoped && w.hasScope) return this.onGround ? 0.0005 : 0.08;
    let mult = 1.0;
    if (this.onLadder) mult = 2.8;
    else if (!this.onGround) mult = 4.2;
    else if (Math.abs(this.vx) > 40) mult = 2.0;
    else if (this.stance === 'crouch') mult = 0.5;
    else if (this.stance === 'prone') mult = 0.25;
    return Math.min(w.maxSpread * 1.4, w.baseSpread * mult * this.perkMods.spreadMult + this.bloom);
  }

  shoot() {
    if (!this.alive || this.fireTimer > 0 || this.rollTimer > 0 || this.gadgetCastTimer > 0) return;
    const w = this.weapon;

    this.cancelGrenadeAim();

    if (this.reloadTimer > 0) {
      if (w.reloadType === 'shell' && this.ammo[this.weaponIdx] > 0) {
        this.reloadTimer = 0;
        this.reloadTotal = 0;
      } else {
        return;
      }
    }

    if (w.isMelee) {
      const combatCfg = GAMEPLAY_CONFIG.combat;
      this.fireTimer = w.fireRate; this.meleeSlashTimer = 0.14;
      playShoot(w.id, false, this.isBot ? calcDistVolume(this.cx, this.cy) * 0.65 : 1.0);
      const rx = this.cx + Math.cos(this.aimAngle) * 32;
      const ry = this.cy + Math.sin(this.aimAngle) * 32;
      for (const f of state.fighters) {
        if (f === this || !f.alive || f.team === this.team) continue;
        if (Math.hypot(f.cx - rx, f.cy - ry) <= w.meleeRange) {
          if (state.isOnline) {
            if (!this.isRemote) {
              sendHitEvent(f.id, w.dmg, w.short, false, null, 1.5, false);
              if (this === state.player) {
                const estLoss = f.ap > 0 ? w.dmg - Math.min(f.ap, w.dmg * combatCfg.bulletApAbsorbRatio) : w.dmg;
                state.hitmarker.timer = 0.16;
                state.hitmarker.isHeadshot = false;
                playHit(false);
                f.hitFlash = 0.12;
                state.floatTexts.push({
                  x: f.cx + (Math.random() * 14 - 7), y: f.y - 8, vy: -55,
                  text: `-${Math.round(estLoss)}`,
                  color: f.ap > 0 ? '#93c5fd' : '#ffffff', life: 0.75
                });
                for (let i = 0; i < 5; i++) {
                  state.particles.push({
                    x: f.cx, y: f.cy,
                    vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
                    life: 0.25, maxLife: 0.25, size: 3, color: '#ff6b6b'
                  });
                }
              }
            }
          } else {
            f.takeDamage(w.dmg, Math.cos(this.aimAngle) * w.knockback, -80, this, false, 1.5, false);
          }
        }
      }
      return;
    }

    if (this.ammo[this.weaponIdx] <= 0) {
      if (this.reserveAmmo[this.weaponIdx] > 0) this.startReload();
      else this.showToast('NO AMMO', '#ef4444', 0.8);
      return;
    }

    this.ammo[this.weaponIdx]--;
    this.fireTimer = w.fireRate; this.recoilOffset = w.recoil;
    if (!w.silentRadar) this.radarRevealTimer = 2.2 * this.perkMods.radarRevealMult;
    playShoot(w.id, !!w.silentRadar, this.isBot ? calcDistVolume(this.cx, this.cy) * 0.65 : 1.0);

    const spread = this.getCurrentSpread();
    this.bloom = Math.min(w.maxSpread, this.bloom + w.bloomPerShot * this.perkMods.bloomMult);
    const muzzleX = this.cx + Math.cos(this.aimAngle) * (w.len + 6);
    const muzzleY = this.cy + Math.sin(this.aimAngle) * (w.len + 6);
    const customTracer = (!this.isBot && !this.isRemote) ? getEquippedCosmetics().tracerColor : null;

    for (let i = 0; i < w.pellets; i++) {
      const angle = this.aimAngle + (Math.random() - 0.5) * spread * 2;
      state.bullets.push({
        owner: this, x: muzzleX, y: muzzleY,
        vx: Math.cos(angle) * w.speed, vy: Math.sin(angle) * w.speed,
        dmg: w.dmg, apDmgMult: w.apDmgMult || 1.0, knockback: w.knockback,
        headshotMult: w.headshotMult, // 👈 新增：携带武器专属爆头倍率
        knockback: w.knockback,
        color: customTracer || w.color, isCustomTracer: !!customTracer,
        explosive: !!w.explosive, splashRadius: w.splashRadius || 0,
        pierce: !!w.pierce, hitIds: new Set(),
        life: w.bulletLife || (w.hasScope ? 2.0 : 1.1),
        maxRange: w.maxRange || 950,
        traveled: 0
      });
    }

    if (state.isOnline && !this.isRemote) {
      sendShootEvent({
        botId: null,
        x: muzzleX, y: muzzleY, angle: this.aimAngle, weaponId: w.id
      });
    }

    for (let i = 0; i < 4; i++) {
      const a = this.aimAngle + (Math.random() - 0.5) * 0.6, sp = 120 + Math.random() * 150;
      state.particles.push({ x: muzzleX, y: muzzleY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.08, maxLife: 0.12, size: 3, color: '#fff3b0' });
    }
    if (!w.explosive) {
      state.shells.push({
        x: this.cx + Math.cos(this.aimAngle) * 8, y: this.cy + Math.sin(this.aimAngle) * 8,
        vx: -Math.cos(this.aimAngle) * (70 + Math.random() * 50), vy: -130 - Math.random() * 70,
        rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 18, life: 1.1
      });
    }

    if (!this.isBot && !this.isRemote) state.screenShake = Math.max(state.screenShake, w.shake);
    if (this.ammo[this.weaponIdx] === 0 && this.reserveAmmo[this.weaponIdx] > 0) this.startReload();
  }

 takeDamage(dmg, knockX, knockY, attacker, isHeadshot = false, apDmgMult = 1.0, isBlast = false, headshotMult = null) {
    if (!this.alive || this.rollTimer > 0 || this.invulnTimer > 0) return;
    if (attacker && attacker !== this && attacker.team === this.team) return;

    const combatCfg = GAMEPLAY_CONFIG.combat;
    this.combatTimer = GAMEPLAY_CONFIG.fighter.combatExitTime;
    const hsMult = headshotMult ?? 1;
    let rawDmg = isHeadshot ? dmg * hsMult : dmg;
    
    if (isBlast) {
      const totalResist = Math.min(combatCfg.maxBlastResist, (this.armor.blastResist || 0) + (this.perkMods.blastResistAdd || 0));
      rawDmg *= (1 - totalResist);
    }

    let hpLoss = rawDmg;
    if (!isHeadshot && this.ap > 0) {
      const absorbRatio = isBlast ? combatCfg.blastApAbsorbRatio : combatCfg.bulletApAbsorbRatio;
      const absorb = Math.min(this.ap, rawDmg * absorbRatio);
      this.ap = Math.max(0, this.ap - absorb * apDmgMult);
      hpLoss = rawDmg - absorb;
    }

    if (attacker && attacker !== this && attacker.team !== this.team) {
      this.assistTimers.set(attacker.id, performance.now());
    }

    if (this === state.player && attacker && attacker !== this) {
      state.damageIndicators.push({
        angle: Math.atan2(attacker.cy - this.cy, attacker.cx - this.cx),
        alpha: 1.0,
        isHeadshot
      });
    }

    this.hp -= hpLoss; this.hitFlash = 0.12;
    this.vx += knockX; this.vy += knockY;

    if (attacker === state.player && this !== state.player) {
      state.hitmarker.timer = 0.16; state.hitmarker.isHeadshot = isHeadshot;
      playHit(isHeadshot);
    }

    state.floatTexts.push({
      x: this.cx + (Math.random() * 14 - 7), y: this.y - 8, vy: -55,
      text: isHeadshot ? `爆头 -${Math.round(hpLoss)}!` : `-${Math.round(hpLoss)}`,
      color: isHeadshot ? '#ff4d6d' : (this.ap > 0 ? '#93c5fd' : '#ffffff'), life: 0.75
    });

    for (let i = 0; i < (isHeadshot ? 10 : 5); i++) {
      state.particles.push({
        x: this.cx, y: isHeadshot ? this.y + 6 : this.cy,
        vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
        life: 0.25, maxLife: 0.25, size: isHeadshot ? 4 : 3, color: isHeadshot ? '#ff2a5f' : '#ff6b6b'
      });
    }

    if (this.hp <= 0) this.die(attacker, isHeadshot, isBlast, hpLoss);
  }

  die(attacker, isHeadshot = false, isBlast = false, finalDmg = 0) {
    const combatCfg = GAMEPLAY_CONFIG.combat;
    this.alive = false; this.isScoped = false; this.cancelGrenadeAim();
    this.onLadder = false;
    this.gadgetCastTimer = 0;
    this.streak = 0; this.multiKill = 0; this.multiKillTimer = 0;
    this.hp = 0; this.deaths++; this.respawnTimer = this.isDummy ? 2.5 : GAMEPLAY_CONFIG.fighter.respawnTime;

    const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;

    if (this === state.player) {
      if (attacker && attacker !== this && attacker.team !== this.team) {
        state.nemesisId = attacker.id;
        const distM = Math.max(1, Math.round(Math.hypot(this.cx - attacker.cx, this.cy - attacker.cy) / 14));
        state.deathReport = {
          killerName: attacker.name,
          killerTeam: attacker.team,
          weaponName: isBlast && !attacker.weapon.explosive ? '爆炸伤害 (手雷/油桶)' : attacker.weapon.name,
          isHeadshot,
          isBlast,
          damage: Math.round(finalDmg),
          dist: distM,
          killerHp: Math.max(0, Math.ceil(attacker.hp)),
          killerAp: Math.max(0, Math.ceil(attacker.ap))
        };
      } else {
        state.nemesisId = null;
        state.deathReport = {
          killerName: '意外阵亡',
          killerTeam: 'neutral',
          weaponName: '爆炸物 / 环境',
          isHeadshot: false,
          isBlast,
          damage: Math.round(finalDmg),
          dist: 0,
          killerHp: 0,
          killerAp: 0
        };
      }
    }

    if (attacker && attacker !== this && attacker.team !== this.team) {
      attacker.kills++;
      if (!mode.isRoundBased) state.teamScore[attacker.team]++;

      let isRevenge = false;
      if (attacker === state.player) {
        recordPlayerKill(attacker.weapons[0].id, attacker.weapon.id, isHeadshot, isBlast);
        playKill();

        if (state.nemesisId === this.id) {
          isRevenge = true;
          state.nemesisId = null;
          state.announcements.push({
            title: '🔥 复仇成功 REVENGE!',
            sub: `成功淘汰宿敌 ${this.name}`,
            color: '#f97316',
            life: 2.2, maxLife: 2.2
          });
          playRevenge();
        }

        attacker.streak++;
        attacker.multiKill++;
        attacker.multiKillTimer = combatCfg.multiKillWindow;

        if (attacker.multiKill === 2) {
          state.announcements.push({ title: '双杀 DOUBLE KILL!', sub: '势不可挡', color: '#38bdf8', life: 1.9, maxLife: 1.9 });
          playStreak();
        } else if (attacker.multiKill === 3) {
          state.announcements.push({ title: '三杀 TRIPLE KILL!', sub: '战场主宰', color: '#c084fc', life: 2.1, maxLife: 2.1 });
          playStreak();
        } else if (attacker.multiKill >= 4) {
          state.announcements.push({ title: '超神连杀 ULTRA KILL!', sub: `${attacker.multiKill} 连瞬间淘汰`, color: '#facc15', life: 2.3, maxLife: 2.3 });
          playStreak();
        } else if (attacker.streak === 3) {
          state.announcements.push({ title: '大杀特杀 (3连杀)', sub: '保持火力压制', color: '#4ade80', life: 1.8, maxLife: 1.8 });
          playStreak();
        } else if (attacker.streak === 5) {
          state.announcements.push({ title: '无人能挡 (5连杀)', sub: '传奇战术兵', color: '#facc15', life: 2.0, maxLife: 2.0 });
          playStreak();
        }
      }

      const now = performance.now();
      for (const [aid, ts] of this.assistTimers.entries()) {
        if (aid !== attacker.id && now - ts <= combatCfg.assistWindowMs) {
          const helper = state.fighters.find(f => f.id === aid);
          if (helper && helper.team === attacker.team) helper.assists++;
        }
      }
      this.assistTimers.clear();

      if (attacker.alive) {
        if (attacker.perkMods.ammoOnKill > 0) {
          const slot = (attacker.weaponIdx <= 1 && attacker.weapons[attacker.weaponIdx]) ? attacker.weaponIdx : 0;
          const primMag = attacker.weapons[slot].mag;
          const add = Math.max(1, Math.round(primMag * attacker.perkMods.ammoOnKill));
          attacker.ammo[slot] = Math.min(primMag, attacker.ammo[slot] + add);
        }
        if (attacker.perkMods.quickFix) {
          attacker.combatTimer = 0;
        }
      }

      state.killFeed.unshift({
        killer: attacker.name,
        killerTeam: attacker.team,
        weapon: isBlast && !attacker.weapon.explosive ? '爆炸' : attacker.weapon.short,
        isHeadshot,
        isRevenge,
        victim: this.name,
        victimTeam: this.team,
        life: 5.5
      });
      if (state.killFeed.length > 5) state.killFeed.pop();
    }

    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 240;
      state.particles.push({ x: this.cx, y: this.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5, maxLife: 0.7, size: 4 + Math.random() * 4, color: this.color });
    }
    if (!this.isBot || attacker === state.player) state.screenShake = Math.max(state.screenShake, 7);
  }

  update(dt, input, solids) {
    if (this.disconnected) return;

    if (state.isOnline && this.isRemote) {
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
      if (this.recoilOffset > 0) this.recoilOffset = Math.max(0, this.recoilOffset - dt * 45);
      if (this.radarRevealTimer > 0) this.radarRevealTimer = Math.max(0, this.radarRevealTimer - dt);
      if (this.meleeSlashTimer > 0) this.meleeSlashTimer = Math.max(0, this.meleeSlashTimer - dt);

      if (this.netX !== undefined) {
        const prevX = this.x;
        const dist = Math.hypot(this.netX - this.x, this.netY - this.y);
        if (dist > 420) {
          this.x = this.netX;
          this.y = this.netY;
        } else {
          const age = this.lastNetTime ? (performance.now() - this.lastNetTime) : 0;
          const extrapFactor = age < 120 ? 1 : (age < 260 ? (260 - age) / 140 : 0);
          const predX = this.x + (this.netVx || 0) * dt * extrapFactor;
          const predY = this.y + (this.netVy || 0) * dt * extrapFactor;
          const rate = dist > 90 ? 18 : 11;
          const blend = Math.min(1, dt * rate);
          this.x = predX + (this.netX - predX) * blend;
          this.y = predY + (this.netY - predY) * blend;
        }
        const visualVx = dt > 0 ? (this.x - prevX) / dt : 0;
        this.vx = this.netVx || 0;
        this.vy = this.netVy || 0;
        this.onGround = Math.abs(this.vy) < 25;
        if (this.onGround && Math.abs(visualVx) > 20) {
          this.walkCycle += dt * Math.min(360, Math.abs(visualVx)) * 0.085;
        }
        this.aimAngle = this.netAimAngle ?? this.aimAngle;
        this.facing = Math.cos(this.aimAngle) >= 0 ? 1 : -1;
      }
      return;
    }

    const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;
    if (!this.alive) {
      if (!mode.isRoundBased) {
        this.respawnTimer = Math.max(0, this.respawnTimer - dt);
        if (!state.isOnline && this.respawnTimer <= 0) this.respawn();
      }
      return;
    }

    const map = getMapData(state.currentMapId);
    const fc = GAMEPLAY_CONFIG.fighter;
    const supplyCfg = GAMEPLAY_CONFIG.interactables.supply;

    if (this.swapToastTimer > 0) this.swapToastTimer = Math.max(0, this.swapToastTimer - dt);
    if (this.multiKillTimer > 0) {
      this.multiKillTimer -= dt;
      if (this.multiKillTimer <= 0) this.multiKill = 0;
    }
    if (this.fireTimer > 0) this.fireTimer -= dt;
    if (this.meleeSlashTimer > 0) this.meleeSlashTimer -= dt;
    if (this.grenadeCd > 0) this.grenadeCd -= dt;
    if (this.gadgetCd > 0) this.gadgetCd = Math.max(0, this.gadgetCd - dt);
    if (this.gadgetCastTimer > 0) {
      this.gadgetCastTimer -= dt;
      if (this.gadgetCastTimer <= 0) {
        this.gadgetCastTimer = 0;
        this.finishGadgetCast();
      }
    }
    if (this.combatTimer > 0) this.combatTimer -= dt;
    if (this.dropThroughTimer > 0) this.dropThroughTimer -= dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.invulnTimer > 0 && state.matchState === 'playing') this.invulnTimer -= dt;
    if (this.radarRevealTimer > 0) this.radarRevealTimer -= dt;
    if (this.recoilOffset > 0) this.recoilOffset = Math.max(0, this.recoilOffset - dt * 45);
    this.bloom = Math.max(0, this.bloom - dt * 0.22);

    if (this.rollTimer <= 0) {
      this.stamina = Math.min(fc.stamina.max, this.stamina + dt * fc.stamina.regenPerSec * this.perkMods.staminaRegenMult);
    }

    if (this.perkMods.quickFix && this.combatTimer <= 0 && this.hp < this.maxHp) {
      if (state.isOnline) {
        if (this === state.player) {
          this._onlineRegenAccum = (this._onlineRegenAccum || 0) + 6 * dt;
          if (this._onlineRegenAccum >= 2) {
            const val = Math.floor(this._onlineRegenAccum);
            this._onlineRegenAccum -= val;
            sendHealEvent(val, 0, this.maxHp, this.maxAp);
          }
        }
      } else {
        this.hp = Math.min(this.maxHp, this.hp + 6 * dt);
      }
    } else {
      this._onlineRegenAccum = 0;
    }

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const idx = this.weaponIdx;
        if (this.weapon.reloadType === 'shell') {
          if (this.ammo[idx] < this.weapon.mag && this.reserveAmmo[idx] > 0) {
            this.ammo[idx]++;
            this.reserveAmmo[idx]--;
          }
          if (this.ammo[idx] < this.weapon.mag && this.reserveAmmo[idx] > 0) {
            const shellTime = (this.weapon.shellReload || 0.42) * this.perkMods.reloadMult;
            this.reloadTotal = shellTime;
            this.reloadTimer = shellTime;
            if (!this.isBot && !this.isRemote) playReload();
          } else {
            this.reloadTimer = 0;
            this.reloadTotal = 0;
          }
        } else {
          const need = this.weapon.mag - this.ammo[idx];
          const take = Math.min(need, this.reserveAmmo[idx]);
          this.ammo[idx] += take;
          this.reserveAmmo[idx] -= take;
          this.reloadTimer = 0;
          this.reloadTotal = 0;
        }
      }
    }

    this.isScoped = !!(input.scope && this.weapon.hasScope && this.reloadTimer <= 0 && this.rollTimer <= 0 && this.gadgetCastTimer <= 0);
    this.aimAngle = input.aimAngle;
    this.facing = Math.cos(this.aimAngle) >= 0 ? 1 : -1;

    let touchingLadder = null;
    for (const l of map.ladders) {
      if (rectOverlap(this.x, this.y, this.w, this.h + 4, l.x, l.y - 6, l.w, l.h + 6)) { touchingLadder = l; break; }
    }
    if (touchingLadder && (input.up || (input.down && !this.onGround) || (input.down && this.y + this.h <= touchingLadder.y + 12))) {
      this.onLadder = true; this.setStance('stand'); this.rollTimer = 0;
    } else if (!touchingLadder) this.onLadder = false;

    if (this.onLadder) {
      this.vx = input.moveX * fc.speed.ladderX;
      this.vy = (input.down ? 1 : 0) * fc.speed.ladderY - (input.up ? 1 : 0) * fc.speed.ladderY;
      if (input.down) this.dropThroughTimer = 0.2;
      if (input.jump && !input.up) { this.onLadder = false; this.vy = fc.ladderJumpVy; }
    } else {
      if (this.rollTimer <= 0) {
        if (input.down && this.onGround && this.stance !== 'prone') this.setStance('crouch');
        else if (!input.down && this.stance === 'crouch') this.setStance('stand');
      }
      if (this.rollTimer > 0) {
        this.rollTimer -= dt; this.vx = this.rollDir * fc.roll.speed;
        if (Math.random() < 0.6) this.afterimages.push({ x: this.x, y: this.y, h: this.h, alpha: 0.4 });
      } else {
        const castMult = this.gadgetCastTimer > 0 ? 0.35 : 1.0;
        const stealthMult = this.stance !== 'stand' ? this.perkMods.stealthMoveMult : 1.0;
        const moveSpeed = fc.speed[this.stance] * stealthMult * (this.isScoped ? 0.45 : 1.0) * castMult * (this.weapon.moveMult || 1.0) * (this.armor.moveMult || 1.0) * this.perkMods.moveMult;
        const targetVx = input.moveX * moveSpeed;
        const accel = this.onGround ? fc.accel.ground : fc.accel.air;
        if (this.vx < targetVx) this.vx = Math.min(targetVx, this.vx + accel * dt);
        else if (this.vx > targetVx) this.vx = Math.max(targetVx, this.vx - accel * dt);

        if (input.roll) this.triggerRoll(input.moveX || this.facing);
        if (input.jump && this.onGround) {
          if (this.stance === 'prone') this.setStance('stand');
          else if (input.down) {
            const onOneWay = map.platforms.some(p =>
              p.type === 'oneWay' &&
              this.x + this.w > p.x && this.x < p.x + p.w &&
              Math.abs((this.y + this.h) - p.y) <= 4
            );
            if (onOneWay) {
              this.dropThroughTimer = 0.22;
              this.onGround = false;
            }
          } else {
            this.setStance('stand');
            this.vy = fc.jumpVy;
            this.onGround = false;
          }
        }
      }
      this.vy += GRAVITY * dt; this.vy = Math.min(this.vy, fc.maxFallSpeed);
    }

    if (input.shoot) this.shoot();

    if (input.scope) this.cancelGrenadeAim();

    if (input.grenadeHold) {
      if (!this.isAimingGrenade && !this.grenadeInterrupted && this.grenades > 0 && this.grenadeCd <= 0 && this.rollTimer <= 0 && this.gadgetCastTimer <= 0) {
        this.isAimingGrenade = true;
        this.isScoped = false;
      }
    } else {
      if (this.isAimingGrenade) {
        this.isAimingGrenade = false;
        this.throwGrenade();
      }
      this.grenadeInterrupted = false;
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].alpha -= dt * 2.2;
      if (this.afterimages[i].alpha <= 0) this.afterimages.splice(i, 1);
    }

    this.x += this.vx * dt;
    if (this.onGround && Math.abs(this.vx) > 20) this.walkCycle += dt * Math.abs(this.vx) * 0.085;

    for (const p of solids) {
      if (rectOverlap(this.x, this.y, this.w, this.h, p.x, p.y, p.w, p.h)) {
        if (this.vx > 0) this.x = p.x - this.w; else if (this.vx < 0) this.x = p.x + p.w;
        this.vx = 0;
      }
    }

    const prevBottom = this.y + this.h;
    this.y += this.vy * dt; this.onGround = false;
    for (const p of solids) {
      if (rectOverlap(this.x, this.y, this.w, this.h, p.x, p.y, p.w, p.h)) {
        if (this.vy > 0) { this.y = p.y - this.h; this.vy = 0; this.onGround = true; this.onLadder = false; }
        else if (this.vy < 0) { this.y = p.y + p.h; this.vy = 0; }
      }
    }
    for (const p of map.platforms) {
      if (p.type !== 'oneWay') continue;
      if (!rectOverlap(this.x, this.y, this.w, this.h, p.x, p.y, p.w, p.h)) continue;
      if (this.vy >= 0 && prevBottom <= p.y + 8 && this.dropThroughTimer <= 0 && !this.onLadder) {
        this.y = p.y - this.h; this.vy = 0; this.onGround = true;
      }
    }

    this.x = Math.max(0, Math.min(map.width - this.w, this.x));
    this.y = Math.max(36, Math.min(map.groundY - this.h, this.y));

    // 支持多补给箱拾取（兼容旧版单 state.supply）
    const supplies = (state.supplies && state.supplies.length > 0) ? state.supplies : (state.supply ? [state.supply] : []);
    for (let sIdx = 0; sIdx < supplies.length; sIdx++) {
      const sup = supplies[sIdx];
      if (!sup.active) continue;
      if (rectOverlap(this.x, this.y, this.w, this.h, sup.x, sup.y, sup.w, sup.h)) {
        if (state.isOnline) {
          if (this === state.player) {
            sendSupplyTakenEvent(sIdx);
            sendHealEvent(supplyCfg.healHp, Math.max(0, this.maxAp - this.ap), this.maxHp, this.maxAp);
          }
        } else {
          this.hp = Math.min(this.maxHp, this.hp + supplyCfg.healHp);
          this.ap = this.maxAp;
        }
        this.ammo = this.weapons.map(w => w ? w.mag : 0);
        this.reserveAmmo = [...this.maxReserve];
        this.grenades = Math.min(this.maxGrenades, this.grenades + 1);
        this.gadgetCharges = Math.min(this.gadget.maxCharges, this.gadgetCharges + 1);
        sup.active = false;
        sup.respawnTimer = supplyCfg.respawnTime;
        state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -45, text: '+补给 (血/甲/弹/道具)', color: '#4ade80', life: 1.1 });
        break;
      }
    }
  }

  draw(ctx) {
    if (!this.alive || this.disconnected || this.visAlpha <= 0.02) return;
    ctx.save(); ctx.globalAlpha = this.visAlpha;

    if (this.isScoped) {
      const mx = this.cx + Math.cos(this.aimAngle) * (this.weapon.len + 4);
      const my = this.cy + Math.sin(this.aimAngle) * (this.weapon.len + 4);
      const hit = raycastSolid(mx, my, this.aimAngle, 1800);
      ctx.save();
      ctx.strokeStyle = this.team === 'blue' ? 'rgba(56, 189, 248, 0.55)' : 'rgba(248, 113, 113, 0.65)';
      ctx.lineWidth = 1.4; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(hit.x, hit.y); ctx.stroke();
      ctx.fillStyle = '#ff2a5f'; ctx.beginPath(); ctx.arc(hit.x, hit.y, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    if (this.meleeSlashTimer > 0) {
      ctx.save(); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(this.cx, this.cy, 38, this.aimAngle - 0.7, this.aimAngle + 0.7); ctx.stroke(); ctx.restore();
    }

    for (const img of this.afterimages) {
      ctx.fillStyle = `rgba(120, 210, 255, ${img.alpha * this.visAlpha})`;
      ctx.fillRect(img.x, img.y, this.w, this.h);
    }

    ctx.save();
    if (this.invulnTimer > 0 && state.matchState === 'playing' && Math.floor(this.invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = this.visAlpha * 0.55;
    }

    const isRolling = this.rollTimer > 0;
    const bodyH = isRolling ? 24 : this.h;
    const bodyY = isRolling ? this.y + (this.h - 24) : this.y;

    if (!isRolling && this.stance !== 'prone') {
      const swing = this.onGround && Math.abs(this.vx) > 20 ? Math.sin(this.walkCycle) * 5 : 0;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(this.x + 4 + swing, this.y + this.h - 9, 6, 9);
      ctx.fillRect(this.x + this.w - 10 - swing, this.y + this.h - 9, 6, 9);
    }

    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : this.color;
    ctx.strokeStyle = '#0d1117'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(this.x, bodyY, this.w, bodyH - (isRolling || this.stance === 'prone' ? 0 : 6), isRolling ? 12 : 5);
    ctx.fill(); ctx.stroke();

    if (!isRolling) {
      if (this.ap > 0 && this.stance !== 'prone') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fillRect(this.x + 3, bodyY + 15, this.w - 6, 11);
      }

      const hb = this.getHeadBox();
      const customVisor = this === state.player ? getEquippedCosmetics().visorColor : null;
      const visorCol = customVisor || (this.team === 'blue' ? '#67e8f9' : '#fca5a5');
      const eyeX = this.facing > 0 ? hb.x + hb.w - 10 : hb.x;
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(eyeX, hb.y + 4, 10, 6);
      ctx.save();
      if (customVisor) { ctx.shadowColor = customVisor; ctx.shadowBlur = 8; }
      ctx.fillStyle = visorCol;
      ctx.fillRect(eyeX + (this.facing > 0 ? 2 : 0), hb.y + 5, 8, 4);
      ctx.restore();

      const w = this.weapon;
      ctx.save(); ctx.translate(this.cx, this.cy); ctx.rotate(this.aimAngle);
      const rx = -this.recoilOffset;
      if (w.isMelee) {
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath(); ctx.moveTo(4, -2); ctx.lineTo(22, 0); ctx.lineTo(4, 3); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = '#2b2d42'; ctx.strokeStyle = '#0d1117'; ctx.lineWidth = 1.6;
        ctx.fillRect(rx, -3.5, w.len, 7); ctx.strokeRect(rx, -3.5, w.len, 7);
        ctx.fillStyle = w.color; ctx.fillRect(rx + w.len - 6, -2.5, 6, 5);
        if (w.hasScope) {
          ctx.fillStyle = '#0f172a'; ctx.fillRect(rx + 6, -7.5, 13, 3.5);
          ctx.fillStyle = '#38bdf8'; ctx.fillRect(rx + 17, -7, 2.5, 2.5);
        }
        if (w.explosive) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath(); ctx.moveTo(rx + w.len, -4.5); ctx.lineTo(rx + w.len + 9, 0); ctx.lineTo(rx + w.len, 4.5); ctx.closePath(); ctx.fill();
        }
        if (w.silentRadar) {
          ctx.fillStyle = '#1e293b'; ctx.fillRect(rx + w.len, -2.5, 9, 5);
        }
      }
      ctx.restore();
    }
    ctx.restore();

    const isNemesis = state.nemesisId === this.id;
    let displayName = (isNemesis ? '🔥 ' : '') + this.name;
    if (this.isBot && BOT_DEBUG_CONFIG.showStyleTag && this.aiStyle) {
      const isVet = (this.difficulty || state.botDifficulty) === 'veteran';
      const styleName = BOT_STYLE_LABELS[this.aiStyle] || this.aiStyle;
      displayName += isVet ? ` [老兵·${styleName}]` : ` [${styleName}]`;
    }
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = this === state.player ? '#facc15' : (isNemesis ? '#fb923c' : (this.team === 'blue' ? '#93c5fd' : '#fca5a5'));
    ctx.fillText(displayName, this.cx, this.y - 16);

    const barW = 34, barH = 4;
    ctx.fillStyle = '#111827'; ctx.fillRect(this.cx - barW / 2, this.y - 12, barW, barH);
    ctx.fillStyle = this.team === 'blue' ? '#38bdf8' : '#f87171';
    ctx.fillRect(this.cx - barW / 2, this.y - 12, barW * (this.hp / this.maxHp), barH);

    if (this.maxAp > 0 && this.ap > 0) {
      ctx.fillStyle = '#cbd5e1'; ctx.fillRect(this.cx - barW / 2, this.y - 7, barW * (this.ap / this.maxAp), 2);
    }
    if (this.reloadTimer > 0) {
      const total = this.reloadTotal || (this.weapon.reload * this.perkMods.reloadMult);
      const pct = Math.max(0, Math.min(1, 1 - this.reloadTimer / total));
      ctx.fillStyle = '#facc15'; ctx.fillRect(this.cx - barW / 2, this.y - 4, barW * pct, 2.5);
    }
    if (this.gadgetCastTimer > 0 && this.gadgetCastTotal > 0) {
      const pct = 1 - this.gadgetCastTimer / this.gadgetCastTotal;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(this.cx - 22, this.y - 28, 44, 5);
      ctx.fillStyle = this.gadget.color;
      ctx.fillRect(this.cx - 22, this.y - 28, 44 * pct, 5);
    }
    ctx.restore();
  }
}