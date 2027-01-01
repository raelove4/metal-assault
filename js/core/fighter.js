import {SMOKE_BOT} from "../config/botConfig.js";
import {ARMS_RACE} from '../config/armsRace.js';
import {gunSkin} from '../config/weaponLevels.js';
import {shieldAt,canPlace} from '../shared/tactical.js';
import {SONAR_ENABLED} from '../config/perks.js';
import {field,throwable} from '../shared/tactical.js';
import {drawCast} from '../shared/gadgetPose.js';
import {drawKnife} from '../render/combatFx.js';
import {duration,meleeId,isMelee} from '../config/melee.js';
import {advanceSwing,swing,sweep} from '../shared/melee.js';
import { VISUAL_CONFIG as visual } from '../config/visualConfig.js';
import { NETWORK_CONFIG } from '../config/networkConfig.js';
import { killSource } from '../shared/killSource.js';
import {pushDamageFloat} from './damageFloats.js';
import { blastResistance, resolveDamage } from '../shared/damage.js';

let launchSeq = 0;
export function restoreLaunchSeq(n){if(Number.isSafeInteger(n))launchSeq=Math.max(launchSeq,n)}
import { getHeadBox, muzzlePoint } from '../shared/hitbox.js';
import { stepLadder, accelerate, jump, applyGravity, moveBody, applyImpact } from '../shared/movement.js';
import { getMapData } from '../config/maps.js';
import { GAME_MODES, scoreType } from '../config/modes.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { WEAPONS_DB, ARMORS_DB, DEFAULT_PRESETS, computeWeaponStats } from '../config/weapons.js';
import { GADGETS_DB, computePerksModifiers, staminaRate, reloadFactor } from '../config/perks.js';
import { state } from '../state.js';
import { rectOverlap, raycastSolid, getActiveSolidRects } from './physics.js';
import { getProfile, sanitizePreset, isPracticeMode, recordPlayerKill, getEquippedCosmetics } from './progression.js';
import { notifyPlayerKill } from './killFeedback.js';
import { playWeaponSound, playHit, playReload, playGadget } from './audio.js';
import { sendShootEvent, sendGrenadeEvent, combatAction, sendRollEvent, sendSupplyTakenEvent } from '../net/network.js';

import { BOT_DEBUG_CONFIG, BOT_STYLES } from '../config/botConfig.js';
export { BOT_DEBUG_CONFIG };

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

  applyLoadout(preset,stageKit=false,authoritative=false) {
    const temporary=stageKit && state.isOnline && state.currentModeId==='arms_race';
    this.tempGuns={};
    this.stageKit=temporary;
    this.awaitingKit=false;

    if (this.isDummy) {
      preset = {
        ...preset,
        armorId: 'standard', // 想测裸伤可改成 'light' 或把下方 maxAp 设为 0
        perks: {}
      };
    }
    
    if (temporary) preset={...preset,perks:{}};
    else if (!this.isBot && !(authoritative&&state.isOnline)) preset = sanitizePreset(preset);
    this.practiceKit={...preset,perks:{...preset.perks}};
    this.perkMods = computePerksModifiers(preset.perks || {});

    this.weaponAttachments = [];
    this.weapons = [];
    this.ammo = [];
    this.maxReserve = [];
    this.reserveAmmo = [];
    this.equipSlot(0, preset.primaryId, preset.attachments);
    this.equipSlot(1, preset.primary2Id !== preset.primaryId ? preset.primary2Id : null, preset.attachments2);
    this.equipSlot(2, preset.secondaryId, preset.sideAttachments);
    this.meleeId=meleeId(preset.meleeId);
    this.pendingSwing=null;this.equipSlot(3,this.meleeId);
    this.armor = ARMORS_DB[preset.armorId] || ARMORS_DB.standard;
    this.throwableId=throwable(preset.throwableId).id;this.boost=0;
    this.gadget = GADGETS_DB[preset.gadgetId] || GADGETS_DB.stim;

    const gc = GAMEPLAY_CONFIG.grenade;
    this.maxAp = this.armor.ap + (this.perkMods.bonusAp || 0);
    this.ap = this.maxAp;
    this.grenades = gc.startCount + (this.perkMods.bonusGrenade || 0);
    this.maxGrenades = gc.maxCount + (this.perkMods.bonusGrenade || 0);

    this.gadgetCharges = (this.gadget.maxCharges + this.perkMods.extraCharges);
    this.gadgetCd = 0;
    this.gadgetCastTimer = 0;
    this.gadgetCastTotal = 0;
    this.weaponIdx = this.weapons[0]?0:2;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.isScoped = false;
  }

  // 装备和调参使用同一套计算，保留每个槽位实际生效的配件。
  equipSlot(idx, id, attachments = {}, preserveAmmo = false) {
    const w = id ? computeWeaponStats(id, attachments, 'pvp') : null;
    const reserve = !w || w.isMelee ? 0 : Math.max(0, Math.round(
      w.maxReserve * (this.perkMods.reserveMult ?? 1) + (this.perkMods.reserveAdd ?? 0)
    ));
    const adjust = (current, oldMax, newMax) => {
      if (!preserveAmmo || (oldMax > 0 && current === oldMax)) return newMax;
      return oldMax === newMax ? current : Math.min(current, newMax);
    };
    this.ammo[idx] = adjust(this.ammo[idx], this.weapons[idx]?.mag, w?.mag ?? 0);
    this.reserveAmmo[idx] = adjust(this.reserveAmmo[idx], this.maxReserve[idx], reserve);
    this.maxReserve[idx] = reserve;
    if(w&&!this.isRemote&&!this.isBot){
      const skin=gunSkin(getProfile(),id);
      if(skin!=='stock')w.gunSkin=skin;
    }
    this.weapons[idx] = w;
    this.weaponAttachments[idx] = { ...attachments };
  }

  showToast(text, color = '#facc15', duration = visual.hud.messages.toastSec) {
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
    this.history=[];this.lastInput=null;
    const map = getMapData(state.currentMapId);
    const fc = GAMEPLAY_CONFIG.fighter;
    const pool = map.spawns[this.team];
    const sp = pool[Math.floor(Math.random() * pool.length)];
    this.x = sp.x + (Math.random() * 20 - 10);
    this.y = sp.y;
    this.vx = 0; this.vy = 0; this.liftUsed = 0;
    this.hp = fc.maxHp; this.maxHp = fc.maxHp; this.stamina = fc.stamina.max;
    this.alive = true; this.respawnTimer = 0;
    this.combatTimer = 0;
    this.assistTimers.clear();

    if (state.isOnline && state.currentModeId==='arms_race') {
      // 仅作等待快照时的静态占位，不读取军械库，不允许使用。
      if (!this.isRemote && !this.isBot) state.deathReport=null;
      const id=ARMS_RACE.fallbackGun;
      this.applyLoadout({[WEAPONS_DB[id].slot+'Id']:id,armorId:ARMS_RACE.armorId},true);
      this.awaitingKit=true;
      this.ammo.fill(0);this.reserveAmmo.fill(0);
      this.grenades=this.gadgetCharges=0;
    } else if (!this.isBot && !this.isRemote) {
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
    this.afterimages = []; this.meleeSlashTimer = 0; this.meleeCooldown=0;this.meleeDraw=0;this.pendingSwing=null;

    this.trapped=0;this.grenadeCd = 0;
    this.isAimingGrenade = false;
    this.grenadeInterrupted = false;
    this.fireTimer = 0; this.reloadTimer = 0; this.reloadTotal = 0; this.recoilOffset = 0; this.bloom = 0;
    this.hitFlash = 0; this.invulnTimer = fc.invulnTime; this.radarRevealTimer = 0;
    this.visAlpha = 1;

    this.aiWasAlive = false;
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

  getHeadBox() {
    return getHeadBox(this);
  }

  setStance(newStance) {
    if(this.trapped>0&&newStance!=='stand')return;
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
    if (this.meleeSlashTimer>0 || !this.alive || idx === this.weaponIdx || idx < 0 || idx >= this.weapons.length || !this.weapons[idx]) return;

    this.cancelGrenadeAim();

    if(state.isOnline&&this===state.player)combatAction('switch_weapon',{slot:idx});
    this.weaponIdx = idx; this.meleeSlashTimer = 0;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    const baseSwap = idx===3?this.weapons[3].swap:idx === 2 ? 0.12 : 0.18;
    this.meleeDraw=idx===3?baseSwap*this.perkMods.swapMult:0;
    this.fireTimer = baseSwap * this.perkMods.swapMult;
    this.bloom = 0; this.isScoped = false;
    this.gadgetCastTimer = 0;

    const w = this.weapons[idx];
    if (!w.isMelee && this.ammo[idx] === 0 && this.reserveAmmo[idx] === 0) {
      this.showToast(`${w.short} · NO AMMO`, '#ef4444', visual.hud.messages.emptySwapSec);
    } else {
      this.showToast(w.name, '#e2e8f0', visual.hud.messages.weaponSec);
    }
  }

  startReload() {
    if(this.awaitingKit)return;
    if (this.meleeSlashTimer>0 || !this.alive || this.reloadTimer > 0 || this.weapon.isMelee) return;
    if (this.ammo[this.weaponIdx] >= this.weapon.mag) return;

    this.cancelGrenadeAim();

    if (this.reserveAmmo[this.weaponIdx] <= 0) {
      this.showToast('NO AMMO', '#ef4444', visual.hud.messages.weaponSec);
      return;
    }

    const baseTime = this.weapon.reloadType === 'shell'
      ? (this.weapon.shellReload || 0.42)
      : this.weapon.reload;
    this.reloadTotal = baseTime * this.perkMods.reloadMult * reloadFactor(this.perkMods,this.weapon,this.ammo[this.weaponIdx]);
    this.reloadTimer = this.reloadTotal;
    if(state.isOnline&&this===state.player)combatAction('reload');
    this.isScoped = false;
    this.showToast('RELOADING...', '#facc15', visual.hud.messages.weaponSec);
    if (!this.isBot && !this.isRemote) playReload();
  }

  triggerRoll(dir) {
    const cost = this.perkMods.rollCost;
    const rollCfg = GAMEPLAY_CONFIG.fighter.roll;
    if (this.trapped>0 || !this.alive || this.rollTimer > 0 || this.stamina < cost || this.onLadder) return;
    this.cancelGrenadeAim();
    this.stamina -= cost; this.isScoped = false; this.gadgetCastTimer = 0; this.setStance('stand');
    if(this===state.player)state.tutorial?.signal('roll');
    this.rollTimer = rollCfg.duration; this.rollDir = dir || this.facing;
    this.vx = this.rollDir * rollCfg.speed; this.vy = Math.min(this.vy, 0);
    if (state.isOnline && !this.isRemote) {
      sendRollEvent(this.rollDir);
    }
  }

  cancelGrenadeAim() {
    if (this.isAimingGrenade) {
      this.isAimingGrenade = false;
      this.grenadeInterrupted = true;
    }
  }

  throwGrenade() {
    if(this.awaitingKit)return;
    if (!this.alive || this.grenades <= 0 || this.grenadeCd > 0) return;
    const gc = GAMEPLAY_CONFIG.grenade;
    const place=throwable(this.throwableId).contact;
    if(place&&(!this.onGround||this.onLadder))return this.showToast('请在平台或地面放置');
    if(this===state.player)state.tutorial?.signal('grenade');
    this.grenades--; this.grenadeCd = gc.cooldown;
    const gx = this.cx, gy = this.cy;
    const gvx = Math.cos(this.aimAngle) * gc.throwSpeed + this.vx * gc.inheritVx;
    const gvy = Math.sin(this.aimAngle) * gc.throwSpeed + gc.liftVy;
    const launchId = ++launchSeq;
    if(place){
      if(state.isOnline&&!this.isRemote)sendGrenadeEvent({launchId,angle:this.aimAngle});
      else if(!state.isOnline)(state.fields??=[]).push(field(this.throwableId,gx,this.y+this.h,this.id,this.team));
      return;
    }
    state.grenades.push({ owner: this, kind:this.throwableId, weaponId: 'grenade', launchId, x: gx, y: gy, vx: gvx, vy: gvy, fuse: gc.fuse });

    if (state.isOnline && !this.isRemote) {
      sendGrenadeEvent({launchId,angle:this.aimAngle});
    }
  }

  useGadget() {
    if(this.awaitingKit)return;
    if (!this.alive || this.gadgetCharges <= 0 || this.gadgetCd > 0 || this.gadgetCastTimer > 0 || this.rollTimer > 0) return;
    const g = this.gadget;
    if(g.id==='repair')return this.showToast('需靠近受损载具');
    if(g.id==='shield'&&this.onLadder)return this.showToast('梯上无法放置盾牌');
    if (g.id === 'stim' && this.hp >= this.maxHp && this.stamina >= GAMEPLAY_CONFIG.fighter.stamina.max - 1) return;
    if (g.id === 'armor_plate' && this.ap >= this.maxAp) return;

    this.cancelGrenadeAim();

    this.isScoped = false;
    this.reloadTimer = 0;
    this.reloadTotal = 0;
    this.gadgetCastTotal = g.castTime || 0.4;
    this.gadgetCastTimer = this.gadgetCastTotal;
    if(state.isOnline&&this===state.player)combatAction('use_gadget',{facing:this.facing});
  }

  finishGadgetCast() {
    const g = this.gadget;
    const gdCfg = GAMEPLAY_CONFIG.gadgets;
    if(g.id==='shield'){
      const z=shieldAt(this.cx,this.y+this.h,this.facing,g.hp,this.id);
      if(this.onLadder||!canPlace(z,getActiveSolidRects()))return this.showToast('无法放置，请留出空间');
      if(!state.isOnline) (state.fields??=[]).push(z);
    }else if(g.id==='adrenaline'){
      this.stamina=GAMEPLAY_CONFIG.fighter.stamina.max;this.boost=g.duration;
    } else if (g.id === 'stim') {
      if (!state.isOnline) {
        this.hp = Math.min(this.maxHp, this.hp + gdCfg.stimHeal);
      }
      this.stamina = GAMEPLAY_CONFIG.fighter.stamina.max;
      state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -48, text: `+${gdCfg.stimHeal} HP 急救针`, color: '#4ade80', life: 1.0 });
    } else if (g.id === 'armor_plate') {
      if (!state.isOnline) {
        this.ap = Math.min(this.maxAp, this.ap + gdCfg.armorPlateAp);
      }
      state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -48, text: `+${gdCfg.armorPlateAp} AP 插板`, color: '#60a5fa', life: 1.0 });
    } else if (g.id === 'ammo_pack') {
      this.weapons.forEach((w,i)=>{
        if(!w||this.tempGuns[i]?.allowRefill===false)return;
        this.ammo[i]=w.mag;this.reserveAmmo[i]=this.maxReserve[i];
      });
      this.grenades = Math.min(this.maxGrenades, this.grenades + 1);
      this.reloadTimer = 0;
      this.reloadTotal = 0;
      state.floatTexts.push({ x: this.cx, y: this.y - 14, vy: -48, text: '弹药与手雷已补充', color: '#fbbf24', life: 1.0 });
    } else if (SONAR_ENABLED&&g.id === 'sonar_pulse') {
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

  strike(w) {
      const launchId=++launchSeq;
      if(state.isOnline&&this===state.player)sendShootEvent({launchId,weaponId:w.id,x:this.cx,y:this.cy,angle:this.aimAngle});
      this.fireTimer=Math.max(this.fireTimer,w.fireRate);
      this.meleeCooldown=w.fireRate;
      this.meleeSlashTimer=duration(w);
      playWeaponSound(this,w);
      if(state.isOnline)return;
      this.pendingSwing=swing(w,this.aimAngle);
      this.resolveSwing(0,getActiveSolidRects());
  }

  resolveSwing(dt,walls){
    if(!this.alive||this.rollTimer>0||this.onLadder){this.pendingSwing=null;return}
    advanceSwing(this.pendingSwing,dt,(w,inside,a)=>sweep(this.cx,this.cy,walls,inside,
      state.fighters.filter(f=>f.alive&&f.team!==this.team),f=>f,
      f=>f.takeDamage(w.dmg,Math.cos(a)*w.knockback,-80,this,false,GAMEPLAY_CONFIG.combat.meleeApDmgMult,false,null,w.id),
      z=>{z.hp=Math.max(0,z.hp-w.dmg)}));
    if(this.pendingSwing?.done)this.pendingSwing=null;
  }

  quickMelee() {
    if(this.awaitingKit)return false;
    if(!this.alive||!this.onGround||this.onLadder||this.rollTimer>0||this.meleeCooldown>0||this.meleeDraw>0||
       this.gadgetCastTimer>0||this.car>=0||!this.weapons[3]?.isMelee)return false;
    const w=this.weapons[3];
    this.reloadTimer=this.reloadTotal=this.recoilOffset=this.bloom=0;
    this.isScoped=false;
    this.cancelGrenadeAim();
    this.strike(w);
    return true;
  }

  shoot() {
    if(this.awaitingKit)return;
    if (this.meleeCooldown>0 || !this.alive || this.fireTimer > 0 || this.rollTimer > 0 || this.gadgetCastTimer > 0) return;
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
      this.quickMelee();
      return;
    }

    if (this.ammo[this.weaponIdx] <= 0) {
      if (this.reserveAmmo[this.weaponIdx] > 0) this.startReload();
      else this.showToast('NO AMMO', '#ef4444', visual.hud.messages.weaponSec);
      return;
    }

    this.ammo[this.weaponIdx]--;
    this.fireTimer = w.fireRate; this.recoilOffset = w.recoil;
    if (!w.silentRadar) this.radarRevealTimer = GAMEPLAY_CONFIG.radar.firingRevealSec * this.perkMods.radarRevealMult;
    playWeaponSound(this, w);

    const spread = this.getCurrentSpread();
    this.bloom = Math.min(w.maxSpread, this.bloom + w.bloomPerShot * this.perkMods.bloomMult);
    const { x: muzzleX, y: muzzleY } = muzzlePoint(this, w.len + 6, getActiveSolidRects());
    const customTracer = (!this.isBot && !this.isRemote) ? getEquippedCosmetics().tracerColor : null;

    const launchId = ++launchSeq;
    for (let i = 0; i < w.pellets; i++) {
      const angle = this.aimAngle + (Math.random() - 0.5) * spread * 2;
      state.bullets.push({
        owner: this, weaponId: w.id, launchId, pellet:i, x: muzzleX, y: muzzleY,
        vx: Math.cos(angle) * w.speed, vy: Math.sin(angle) * w.speed,
        dmg: w.dmg, apDmgMult: w.apDmgMult || 1.0, knockback: w.knockback,
        headshotMult: w.headshotMult,
        color: customTracer || w.color, isCustomTracer: !!customTracer,
        explosive: !!w.explosive, splashRadius: w.splashRadius || 0,
        pierce: !!w.pierce, hitIds: new Set(),
        life: w.bulletLife || (w.hasScope ? 2.0 : 1.1),
        maxRange: w.maxRange || 950,
        traveled: 0
      });
    }

    if (state.isOnline && !this.isRemote) {
      sendShootEvent({ launchId,
        botId: null, suppressed: !!w.silentRadar,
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

 takeDamage(dmg, knockX, knockY, attacker, isHeadshot = false, apDmgMult = 1.0, isBlast = false, headshotMult = null, weaponId = null) {
    if (!this.alive || this.rollTimer > 0 || this.invulnTimer > 0) return;
    if (attacker && attacker !== this && attacker.team === this.team) return;

    const result = resolveDamage({
      hp: this.hp, ap: this.ap, baseDmg: dmg, self: attacker === this,
      blastResist: blastResistance(this.armor, this.perkMods),
      isHeadshot, isBlast, apDmgMult, headshotMult
    });
    if (!result) return;
    const { hpLoss } = result;
    this.combatTimer = GAMEPLAY_CONFIG.fighter.combatExitTime;
    this.ap = result.ap;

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

    this.hp = result.hp; this.hitFlash = 0.12;
    if(this.isBot&&attacker&&attacker!==this&&!isBlast&&result.hpLoss>0){
      const unit=this;
      if(unit){
        if(!unit.smokeHit)unit.smokePause=0;
        unit.smokeHit={side:Math.sign(attacker.x-unit.x)||1,left:SMOKE_BOT.hitMemory};
      }
    }
    applyImpact(this, knockX, knockY, isBlast);

    if (attacker === state.player && this !== state.player) {
      state.hitmarker.timer = visual.fx.hitMarkerSec; state.hitmarker.isHeadshot = isHeadshot;
      if(this.isDummy&&weaponId&&!isBlast)state.tutorial?.signal(isMelee(weaponId)?'knife':'hit');
      playHit(isHeadshot);
    }

    pushDamageFloat(state.floatTexts,this,hpLoss,this.ap,isHeadshot);

    for (let i = 0; i < (isHeadshot ? 10 : 5); i++) {
      state.particles.push({
        x: this.cx, y: isHeadshot ? this.y + 6 : this.cy,
        vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
        life: 0.25, maxLife: 0.25, size: isHeadshot ? 4 : 3, color: isHeadshot ? '#ff2a5f' : '#ff6b6b'
      });
    }

    if (this.hp <= 0) this.die(attacker, isHeadshot, isBlast, hpLoss, weaponId);
  }

  die(attacker, isHeadshot = false, isBlast = false, finalDmg = 0, weaponId = null) {
    const source = killSource(weaponId, isBlast);
    const combatCfg = GAMEPLAY_CONFIG.combat;
    this.alive = false; this.isScoped = false; this.cancelGrenadeAim();
    this.onLadder = false;
    this.gadgetCastTimer = 0;
    this.streak = 0; this.multiKill = 0; this.multiKillTimer = 0;
    const practice = isPracticeMode();
    this.hp = 0;
    if (!practice) this.deaths++;
    this.respawnTimer = this.isDummy ? 2.5 : GAMEPLAY_CONFIG.fighter.respawnTime;

    const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;

    if (this === state.player) {
      if (attacker && attacker !== this && attacker.team !== this.team) {
        state.nemesisId = practice ? null : attacker.id;
        const distM = Math.max(1, Math.round(Math.hypot(this.cx - attacker.cx, this.cy - attacker.cy) / 14));
        state.deathReport = {
          killerName: attacker.name,
          killerTeam: attacker.team,
          weaponName: source.name, weaponId: source.id,
          isHeadshot,
          isBlast,
          damage: finalDmg,
          dist: distM,
          killerHp: Math.max(0, Math.ceil(attacker.hp)),
          killerAp: Math.max(0, Math.ceil(attacker.ap))
        };
      } else {
        state.nemesisId = null;
        state.deathReport = {
          killerName: '意外阵亡',
          killerTeam: 'neutral',
          weaponName: source.id ? source.name : '爆炸物 / 环境', weaponId: source.id,
          isHeadshot: false,
          isBlast,
          damage: finalDmg,
          dist: 0,
          killerHp: 0,
          killerAp: 0
        };
      }
    }

    if (attacker && attacker !== this && attacker.team !== this.team) {
      if (!practice) attacker.kills++;
      if (!practice && scoreType(mode)==='kills') state.teamScore[attacker.team]++;

      let isRevenge = false;
      if (attacker === state.player) {
        recordPlayerKill(source.id, isHeadshot, isBlast);
        isRevenge = notifyPlayerKill(attacker, this.id, this.name, {source,headshot:isHeadshot,victim:this});
      }

      const now = performance.now();
      for (const [aid, ts] of this.assistTimers.entries()) {
        if (aid !== attacker.id && now - ts <= combatCfg.assistWindowMs) {
          const helper = state.fighters.find(f => f.id === aid);
          if (!practice && helper && helper.team === attacker.team) helper.assists++;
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
        weapon: source.short, weaponId: source.id,
        isHeadshot,
        isRevenge,
        victim: this.name,
        victimTeam: this.team,
        life: visual.hud.killFeed.lifetimeSec
      });
      if (state.killFeed.length > visual.hud.killFeed.maxEntries) state.killFeed.length = visual.hud.killFeed.maxEntries;
    }

    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 240;
      state.particles.push({ x: this.cx, y: this.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5, maxLife: 0.7, size: 4 + Math.random() * 4, color: this.color });
    }
    if (!this.isBot || attacker === state.player) state.screenShake = Math.max(state.screenShake, visual.fx.eliminationShake);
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
        const net = NETWORK_CONFIG.interpolation;
        if (dist > net.snapDistancePx) {
          this.x = this.netX;
          this.y = this.netY;
        } else {
          const age = this.lastNetTime ? (performance.now() - this.lastNetTime) : 0;
          const extrapFactor = age < net.fullPredictionMs ? 1 : (
            age < net.predictionStopMs ? (net.predictionStopMs - age) / (net.predictionStopMs - net.fullPredictionMs) : 0
          );
          const predX = this.x + (this.netVx || 0) * dt * extrapFactor;
          const predY = this.y + (this.netVy || 0) * dt * extrapFactor;
          const rate = dist > net.catchUpDistancePx ? net.catchUpRate : net.normalRate;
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
    if(this.meleeDraw>0)this.meleeDraw=Math.max(0,this.meleeDraw-dt);
    if(this.pendingSwing)this.resolveSwing(dt,solids);
    if(this.meleeCooldown>0)this.meleeCooldown=Math.max(0,this.meleeCooldown-dt);
    if (this.fireTimer > 0) this.fireTimer -= dt;
    if (this.meleeSlashTimer > 0) this.meleeSlashTimer -= dt;
    if (this.grenadeCd > 0) this.grenadeCd -= dt;
    if(this.boost>0)this.boost=Math.max(0,this.boost-dt);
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
      this.stamina = Math.min(fc.stamina.max, this.stamina + dt * fc.stamina.regenPerSec * staminaRate(this.perkMods,this.hp,this.maxHp)*(this.boost>0?GADGETS_DB.adrenaline.regen:1));
    }

    if (!state.isOnline && this.perkMods.quickFix && this.combatTimer <= 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 6 * dt);
    }

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const idx = this.weaponIdx;
        const beforeAmmo=this.ammo[idx];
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
        if(this===state.player&&this.ammo[idx]>beforeAmmo)state.tutorial?.signal('reload');
      }
    }

    this.isScoped = !!(input.scope && this.weapon.hasScope && this.reloadTimer <= 0 && this.rollTimer <= 0 && this.gadgetCastTimer <= 0);
    this.aimAngle = input.aimAngle;
    this.facing = Math.cos(this.aimAngle) >= 0 ? 1 : -1;

    if(this.trapped>0){
      this.trapped=Math.max(0,this.trapped-dt);
      this.vx=this.vy=this.rollTimer=0;this.onLadder=false;
    }else if (stepLadder(this, input, map, solids)) {
      if(this.gadget.id==='shield')this.gadgetCastTimer=0;
      this.rollTimer = 0;
    } else {
      if (this.rollTimer <= 0) {
        if (input.down && this.onGround && this.stance !== 'prone') this.setStance('crouch');
        else if (!input.down && this.stance === 'crouch') this.setStance('stand');
      }
      if (this.rollTimer > 0) {
        this.rollTimer -= dt; this.vx = this.rollDir * fc.roll.speed;
        if (Math.random() < 0.6) this.afterimages.push({ x: this.x, y: this.y, h: this.h, alpha: 0.4 });
      } else {
        const castMult = this.gadgetCastTimer > 0 ? fc.castingMoveMult : 1.0;
        const stealthMult = this.stance !== 'stand' ? this.perkMods.stealthMoveMult : 1.0;
        const moveSpeed = fc.speed[this.stance] * stealthMult * (this.isScoped ? fc.scopedMoveMult : 1.0) * castMult * (this.weapon.moveMult || 1.0) * (this.armor.moveMult || 1.0) * this.perkMods.moveMult;
        const targetVx = input.moveX * moveSpeed;
        accelerate(this, targetVx, dt);
        if (input.roll) this.triggerRoll(input.moveX || this.facing);
        if (input.jump && this.onGround) {
          jump(this,input.down,map,solids);
          if(this===state.player&&!this.onGround&&this.vy<0&&!input.down)state.tutorial?.signal('jump');
        }
      }
      applyGravity(this, dt);
    }

    if (input.shoot){
      if(this.isBot&&!input.smokeProbe&&input.targetDistance<=this.weapons[3].meleeRange&&this.quickMelee())return;
      this.shoot();
    }

    if (input.scope) this.cancelGrenadeAim();

    if(input.grenadeHold&&throwable(this.throwableId).contact){
      if(!this.grenadeInterrupted&&!this.rollTimer&&!this.gadgetCastTimer)this.throwGrenade();
      this.grenadeInterrupted=true;this.isAimingGrenade=false;
    }else if (input.grenadeHold) {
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

    if (this.onGround && Math.abs(this.vx) > 20) this.walkCycle += dt * Math.abs(this.vx) * 0.085;
    moveBody(this, dt, map, solids);

    // 支持多补给箱拾取（兼容旧版单 state.supply）
    const supplies = (state.supplies && state.supplies.length > 0) ? state.supplies : (state.supply ? [state.supply] : []);
    for (let sIdx = 0; sIdx < supplies.length; sIdx++) {
      const sup = supplies[sIdx];
      if (!sup.active) continue;
      if (rectOverlap(this.x, this.y, this.w, this.h, sup.x, sup.y, sup.w, sup.h)) {
        if (state.isOnline) {
          if(this===state.player&&!(sup.retryAt>performance.now())){
            sup.retryAt=performance.now()+180;
            sendSupplyTakenEvent(sIdx);
          }
          continue;
        } else {
          this.hp = Math.min(this.maxHp, this.hp + supplyCfg.healHp);
          this.ap = this.maxAp;
        }
        this.ammo = this.weapons.map(w => w ? w.mag : 0);
        this.reserveAmmo = [...this.maxReserve];
        this.grenades = Math.min(this.maxGrenades, this.grenades + 1);
        this.gadgetCharges = Math.min((this.gadget.maxCharges + this.perkMods.extraCharges), this.gadgetCharges + 1);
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
      ctx.save(); ctx.translate(this.cx, this.cy);
      if(!drawCast(ctx,this)){
      ctx.rotate(this.aimAngle);
      const rx = -this.recoilOffset;
      if (this.meleeSlashTimer>0||w.isMelee) {
        ctx.rotate(-this.aimAngle);
        drawKnife(ctx,this);
      } else {
        ctx.fillStyle = '#2b2d42'; ctx.strokeStyle = '#0d1117'; ctx.lineWidth = 1.6;
        ctx.fillRect(rx, -3.5, w.len, 7); ctx.strokeRect(rx, -3.5, w.len, 7);
        ctx.fillStyle = w.color; ctx.fillRect(rx + w.len - 6, -2.5, 6, 5);
        if(w.id==='akm'){
          ctx.fillStyle='#b36839';ctx.fillRect(rx+13,-3,11,6);
          ctx.fillStyle='#354459';ctx.beginPath();ctx.moveTo(rx+7,3);ctx.lineTo(rx+12,3);
          ctx.lineTo(rx+16,10);ctx.lineTo(rx+11,12);ctx.fill();
        }else if(w.id==='vector'){
          ctx.fillStyle='#ceae77';ctx.fillRect(rx+1,-3,16,8);
          ctx.fillStyle='#202735';ctx.fillRect(rx+8,4,5,8);ctx.fillRect(rx+3,-7,6,4);
        }else if(w.id==='svd'){
          ctx.fillStyle='#b36839';ctx.fillRect(rx+15,-3,10,6);
          ctx.fillStyle='#222a34';ctx.fillRect(rx+7,3,6,6);ctx.fillRect(rx+25,-3.5,10,7);
          ctx.fillStyle='#8396a5';ctx.fillRect(rx+25,-1,10,2);
        }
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
      }
      ctx.restore();
    }
    ctx.restore();

    const isNemesis = state.nemesisId === this.id;
    let displayName = (isNemesis ? '🔥 ' : '') + this.name;
    if (this.isBot && BOT_DEBUG_CONFIG.showStyleTag && this.aiStyle) {
      const isVet = (this.difficulty || state.botDifficulty) === 'veteran';
      const styleName = BOT_STYLES[this.aiStyle]?.name || this.aiStyle;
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