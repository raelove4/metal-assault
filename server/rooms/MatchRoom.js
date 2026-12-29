import {allowedLook} from '../../js/render/assets/wardrobe.js';
import {catalog,itemId,canEquip} from '../../js/shared/items.js';
// 游客无云端授权快照，保留原有本机武器，账号只接受入房时已授权的武器。
function allowedGun(meta,id){
 return typeof id==='string'&&Object.hasOwn(WEAPONS_DB,id)&&(!meta.allowedGuns||meta.allowedGuns.has(id));
}
import {equippedPaints} from '../../js/config/weaponLevels.js';
import {getSessionByToken} from '../services/auth.js';
import {matchPeriod} from '../services/worldTime.js';
import {groundFire,closeTrap,floorAt} from '../../js/shared/tactical.js';
import {throws,contactTarget,shieldAt,canPlace} from '../../js/shared/tactical.js';
import {GADGETS_DB} from '../../js/config/perks.js';
import {throwable,field,inside,advanceFields} from '../../js/shared/tactical.js';
import {randomUUID} from 'node:crypto';
import {PROTOCOL,REJOIN_SECONDS} from '../../js/shared/version.js';
import { NETWORK_CONFIG, NETWORK_CLOSE_CODE } from '../../js/config/networkConfig.js';
import { encodeRoomLook, unpackAvatar } from '../../js/shared/roomLook.js';
import { killSource } from '../../js/shared/killSource.js';
import { GAME_MODES, MATCHMAKING, getMapPool, resolveMapFromPool, isMatchMode,
  matchResult, roundResult, bothTeamsPresent } from '../../js/config/modes.js';
import { blastFactor, resolveDamage } from '../../js/shared/damage.js';
import {computePerksModifiers} from '../../js/config/perks.js';
import { WEAPONS_DB,findWeaponAttachment } from '../../js/config/weapons.js';
import colyseus from 'colyseus';
import { Schema, MapSchema, defineTypes } from '@colyseus/schema';
import { BotSimulation } from '../game/botSim.js';
import { getMapData } from '../../js/config/maps.js';
import { GAMEPLAY_CONFIG } from '../../js/config/gameplay.js';

const { Room } = colyseus;

class PlayerState extends Schema {
  constructor() {
    super();
    this.id = '';
    this.name = '战术兵';
    this.appearance = '';
    this.motionFlags = 0;this.castPose=0;
    this.avatarId = 'vanguard';
    this.avatarUrl = '';
    this.team = 'blue';
    this.isBot = false;
    this.difficulty = 'normal';
    this.ping = 0;
    this.x = 100; this.y = 500; this.vx = 0; this.vy = 0;
    this.aimAngle = 0; this.stance = 'stand';
    this.weaponIdx = 0; this.primaryId = 'm4a1'; this.activeWeaponId = 'm4a1';
    this.hasLaser = false; this.visualParts = 0; this.gunSkin='stock';
    this.hp = GAMEPLAY_CONFIG.fighter.maxHp; this.ap = 50; this.maxAp = 50; this.alive = true;
    this.kills = 0; this.deaths = 0; this.assists = 0;
  }
}
defineTypes(PlayerState, {
  id: 'string', name: 'string', avatarId: 'string', avatarUrl: 'string',
  team: 'string', isBot: 'boolean', difficulty: 'string',
  x: 'number', y: 'number', vx: 'number', vy: 'number',
  aimAngle: 'number', stance: 'string', weaponIdx: 'number', primaryId: 'string', activeWeaponId: 'string',
  hasLaser: 'boolean',
  hp: 'number', ap: 'number', maxAp: 'number', alive: 'boolean', kills: 'number', deaths: 'number', assists: 'number', ping: 'number',
  appearance: 'string', motionFlags:'uint8', visualParts:'uint8',castPose:'uint8',gunSkin:'string'
});

class MatchState extends Schema {
  constructor() {
    super();
    this.modeId = 'tdm';
    this.mapId = 'random';
    this.resolvedMapId = '';
    this.isPrivate = false;
    this.fillBots = MATCHMAKING.defaultFillBots;
    this.hasPassword = false;
    this.hostId = '';
    this.teamSize = GAME_MODES.tdm.teamSize;
    this.matchState = 'waiting';
    this.waitCountdown = -1;
    this.countdownTimer = GAMEPLAY_CONFIG.match.countdownSec;
    this.matchTimeLeft = GAME_MODES.tdm.timeLimitSec;
    this.blueScore = 0;
    this.redScore = 0;
    this.damageFeed = 2;
    this.protocol = PROTOCOL;
    this.players = new MapSchema();
  }
}
defineTypes(MatchState, {
  modeId: 'string', mapId: 'string', resolvedMapId: 'string',
  isPrivate: 'boolean', fillBots: 'boolean', hasPassword: 'boolean',
  hostId: 'string', teamSize: 'number',
  matchState: 'string', waitCountdown: 'number',
  countdownTimer: 'number', matchTimeLeft: 'number',
  blueScore: 'number', redScore: 'number',
  players: { map: PlayerState }, damageFeed:'number',protocol:'uint8'
});

export class MatchRoom extends Room {
  onCreate(options) {
    this.setState(new MatchState());
    const sync = NETWORK_CONFIG.sync;
    this.setPatchRate(sync.patchIntervalMs);
    this.setSeatReservationTime(Number(process.env.COLYSEUS_SEAT_RESERVATION_TIME || NETWORK_CONFIG.server.seatReservationSec));
    this.uidToSession = new Map();
    this.fields=[];
    this.playerMeta = new Map();
    this.barrelCooldowns = new Map();
    this.supplyReadyAt = 0;
    this.pendingShoots = [];
    this.lastShootFlush = 0;
    this.botSim = new BotSimulation();

    const modeId = options.modeId ?? 'tdm';
    const mode = Object.hasOwn(GAME_MODES, modeId) && GAME_MODES[modeId];
    if (!isMatchMode(mode)) throw new Error('INVALID_MODE');
    const pool = getMapPool(mode);
    const mapId = options.mapId ?? 'random';
    if (!pool.length || (mapId !== 'random' && !pool.includes(mapId))) throw new Error('INVALID_MAP');
    if (!Number.isInteger(mode.teamSize) || mode.teamSize < 1) throw new Error('INVALID_TEAM_SIZE');
    this.state.modeId = mode.id;
    this.state.mapId = mapId;
    this.state.isPrivate = !!options.isPrivate;
    this.state.fillBots = options.fillBots ?? MATCHMAKING.defaultFillBots;
    this.state.teamSize = mode.teamSize;
    this.state.matchTimeLeft = mode.timeLimitSec;
    this.maxClients = this.state.teamSize * 2;

    this.roomPassword = (options.password || '').trim();
    this.state.hasPassword = this.roomPassword.length > 0;
    this.botSeq = 1;
    this.matchTimer = null;
    this.gameTickTimer = null;

    this.setSimulationInterval((deltaTime) => {
      if (this.state.matchState !== 'playing') return;
      const dt = Math.min(sync.maxSimulationStepSec, deltaTime / 1000);
      this.checkDevices();
      if(this.state.matchState!=='playing')return;
      advanceFields(this.fields,dt,(z,spec)=>{
        const owner=this.state.players.get(z.owner);
        if(!owner||this.state.matchState!=='playing')return;
        for(const r of this.fields)if(r.kind==='shield'&&inside(z,r.x+7,r.y+28))this.hitShield(r,spec.damage);
        this.state.players.forEach(p=>{
          if(p.alive&&(p.team!==z.team||p.id===z.owner)&&inside(z,p.x+13,p.y+(p.stance==='prone'?10:20)))
            this.applyDamage(owner,p,spec.damage,'燃烧弹',false,1,true,null,'fire');
        });
        const rule=GAME_MODES[this.state.modeId];
        if(rule.isRoundBased)this.checkRoundElimination();else this.checkMatchVictory(rule);
      });
      if(this.state.matchState!=='playing')return;
      this.botSim.fields=this.fields;
      this.botSim.hitShield=(z,n)=>this.hitShield(z,n);
      this.botSim.step(dt, this.state.matchState, this.state.players, this.state.modeId, {
        onShoot: (botId, x, y, angle, weaponId, suppressed) => {
          this.pendingShoots.push({
            senderId: botId,
            x: Math.round(x),
            y: Math.round(y),
            angle: Number(angle.toFixed(sync.anglePrecision)),
            weaponId, suppressed, revealSec:suppressed?0:GAMEPLAY_CONFIG.radar.firingRevealSec
          });
        },
        onHit: (...args) => this.applyDamage(...args),
        onBlast: (...args) => this.applyBlast(...args)
      });

      if (this.pendingShoots.length > 0) {
        const now = Date.now();
        if (now - this.lastShootFlush >= sync.batchIntervalMs || this.pendingShoots.length >= sync.batchMaxEvents) {
          this.broadcast('shoots_batch', this.pendingShoots);
          this.pendingShoots.length = 0;
          this.lastShootFlush = now;
        }
      }
    }, sync.simulationIntervalMs);

    this.onMessage('resume_result',client=>{
      if(this.finalResult)client.send('match_ended',this.finalResult);
    });
    this.onMessage('update_password', (client, data) => {
      if (!this.state.isPrivate || client.sessionId !== this.state.hostId) return;
      this.roomPassword = (data?.password || '').trim();
      this.state.hasPassword = this.roomPassword.length > 0;
    });

    this.onMessage('add_bot', (client, data) => {
      if (!this.state.isPrivate || client.sessionId !== this.state.hostId || this.state.matchState !== 'waiting') return;
      const team = data?.team === 'red' ? 'red' : 'blue';
      if (this.getTeamCount(team) >= this.state.teamSize) return;
      this.spawnBot(team, data?.difficulty === 'veteran' ? 'veteran' : 'normal');
    });

    this.onMessage('remove_bot', (client, data) => {
      if (!this.state.isPrivate || client.sessionId !== this.state.hostId || this.state.matchState !== 'waiting') return;
      const b = this.state.players.get(data?.botId);
      if (b && b.isBot) this.state.players.delete(data.botId);
    });

    this.onMessage('set_bot_diff', (client, data) => {
      if (!this.state.isPrivate || client.sessionId !== this.state.hostId || this.state.matchState !== 'waiting') return;
      const b = this.state.players.get(data?.botId);
      if (b && b.isBot) b.difficulty = data?.difficulty === 'veteran' ? 'veteran' : 'normal';
    });

    this.onMessage('switch_team', (client) => {
      if (!this.state.isPrivate || this.state.matchState !== 'waiting') return;
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const targetTeam = p.team === 'blue' ? 'red' : 'blue';
      if (this.getTeamCount(targetTeam) < this.state.teamSize) {
        p.team = targetTeam;
        p.x = targetTeam === 'blue' ? 120 : 2200;
      }
    });

    this.onMessage('start_private', (client) => {
      if (!this.state.isPrivate || client.sessionId !== this.state.hostId || this.state.matchState !== 'waiting') return;
      if (!bothTeamsPresent(this.state.players)) return;
      this.startMatch(false);
    });

    this.onMessage('set_loadout', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !data) return;
      const maxAp = Math.max(25, Math.min(100, Math.round(Number(data.maxAp) || 50)));
      const blastResist = Math.max(0, Math.min(GAMEPLAY_CONFIG.combat.maxBlastResist, Number(data.blastResist) || 0));
      const meta = this.getMeta(client.sessionId);
      p.maxAp = meta.maxAp = maxAp;
      meta.blastResist = blastResist;
      meta.gadgetId=data.gadgetId;
      meta.throwableId=throwable(data.throwableId).id;
      const ids=Array.isArray(data.suppressedWeapons)?data.suppressedWeapons.slice(0,3):[];
      meta.suppressedWeapons=new Set(ids.filter(id=>allowedGun(meta,id)
        &&findWeaponAttachment(id,'muzzle','suppressor')?.mods.silentRadar));
      meta.revealSec=GAMEPLAY_CONFIG.radar.firingRevealSec*computePerksModifiers(data.ghost===true?{slot1:'ghost'}:{}).radarRevealMult;
      if (this.state.matchState === 'countdown' || Date.now() < meta.invulnUntil) {
        p.ap = maxAp;
      }
    });

    this.onMessage('roll', (client) => {
      if (this.state.matchState !== 'playing') return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !p.alive) return;
      const meta = this.getMeta(client.sessionId);
      if(meta.bound>Date.now())return;
      meta.rollUntil = Date.now() + Math.round(GAMEPLAY_CONFIG.fighter.roll.duration * 1000);
    });

    this.onMessage('barrel_boom', (client, data) => {
      if (this.state.matchState !== 'playing' || !data) return;
      const idx = Number(data.idx);
      if (!Number.isInteger(idx) || idx < 0) return;
      const br = getMapData(this.state.resolvedMapId).barrels?.[idx];
      const attacker = this.state.players.get(client.sessionId);
      if (!attacker || !br) return;
      const now = Date.now();
      if ((this.barrelCooldowns.get(idx) || 0) > now) return;
      const cfg = GAMEPLAY_CONFIG.interactables.barrel;
      this.barrelCooldowns.set(idx, now + cfg.respawnTime * 1000);
      const x = br.x + br.w / 2, y = br.y + br.h / 2;
      this.broadcast('barrel_boom', { idx, x, y }, { except: client });
      this.applyBlast(attacker, x, y, cfg.explosionRadius, cfg.explosionDmg, '油桶', 'barrel');
    });

    this.onMessage('supply_taken', (client) => {
      if (this.state.matchState !== 'playing') return;
      const now = Date.now();
      if (now < this.supplyReadyAt) return;
      this.supplyReadyAt = now + 13500;
      this.broadcast('supply_taken', {}, { except: client });
    });

    this.onMessage('sync', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !p.alive || !data) return;
      const map=getMapData(this.state.resolvedMapId||'port_s');
      if(this.getMeta(p.id).bound>Date.now()){
        p.vx=p.vy=0;data={...data,x:p.x,y:p.y,vx:0,vy:0,stance:'stand',motionFlags:0};
      }
      if(Number.isFinite(data.x))p.x=Math.max(-50,Math.min(map.width+50,data.x));
      if(Number.isFinite(data.y))p.y=Math.max(-200,Math.min(map.height+100,data.y));
      for(const k of ['vx','vy'])if(Number.isFinite(data[k]))p[k]=Math.min(2500,Math.max(-2500,data[k]));
      if(Number.isFinite(data.aimAngle))p.aimAngle=data.aimAngle;
      if(['stand','crouch','prone'].includes(data.stance))p.stance=data.stance;
      if(Number.isInteger(data.motionFlags))p.motionFlags=data.motionFlags&255;
      p.castPose=Number.isInteger(data.castPose)&&data.castPose>0&&data.castPose<=252?data.castPose:0;
      if(Number.isInteger(data.weaponIdx)&&data.weaponIdx>=0&&data.weaponIdx<=3)p.weaponIdx=data.weaponIdx;
      for(const k of ['primaryId','activeWeaponId'])
        if(allowedGun(this.getMeta(p.id),data[k])&&(k!=='primaryId'||WEAPONS_DB[data[k]].slot==='primary'))p[k]=data[k];
      p.gunSkin=this.getMeta(p.id).gunPaints?.[p.activeWeaponId]||'stock';
      p.visualParts = Number.isInteger(data.visualParts) ? data.visualParts & 255 : 0;
      if (typeof data.hasLaser === 'boolean') p.hasLaser = data.hasLaser;
    });

    this.onMessage('heal', (client, data) => {
      if (this.state.matchState !== 'playing') return;
      const p = this.state.players.get(client.sessionId);
      if (!p || !p.alive || !data) return;
      const meta = this.getMeta(client.sessionId);
      const hpAdd = Math.max(0, Math.min(100, Number(data.hpAdd) || 0));
      const apAdd = Math.max(0, Math.min(80, Number(data.apAdd) || 0));
      const maxHp = Math.max(100, Math.min(150, Number(data.maxHp) || 100));
      const maxAp = Math.max(25, Math.min(100, Number(data.maxAp) || meta.maxAp || 50));

      const isPassiveRegen = hpAdd > 0 && hpAdd <= 5 && apAdd === 0;
      if (isPassiveRegen && Date.now() - meta.lastDamageAt < 3800) return;

      if (hpAdd > 0) p.hp = Math.min(maxHp, Number((p.hp + hpAdd).toFixed(1)));
      if (apAdd > 0) p.ap = Math.min(maxAp, Number((p.ap + apAdd).toFixed(1)));

      if (hpAdd >= 10 || apAdd >= 10) {
        this.broadcastPatch();
      }
    });

    this.onMessage('ping', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof data?.lastPing === 'number') {
        p.ping = Math.max(0, Math.min(NETWORK_CONFIG.ping.displayMaxMs, Math.round(data.lastPing)));
      }
      client.send('pong', { t: data?.t || 0 });
    });

    this.onMessage('shoot', (client, data) => {
      if(!data||!allowedGun(this.getMeta(client.sessionId),data.weaponId))return;
      if (data?.weaponId === 'rpg') this.rememberLaunch(client.sessionId, data.launchId, 'rpg');
      const meta=this.getMeta(client.sessionId);
      const revealSec=meta.suppressedWeapons?.has(data?.weaponId)?0:(meta.revealSec??GAMEPLAY_CONFIG.radar.firingRevealSec);
      this.broadcast('shoot', { ...data, revealSec, senderId: client.sessionId }, { except: client });
    });

    this.onMessage('place_shield',(client,data)=>{
      const p=this.state.players.get(client.sessionId),g=GADGETS_DB.shield;
      if(!p?.alive||this.state.matchState!=='playing')return;
      const m=this.getMeta(p.id);
      if((p.motionFlags&2)||m.gadgetId!=='shield'||m.nextShield>Date.now())return;
      const z=shieldAt(p.x+13,p.y+(GAMEPLAY_CONFIG.fighter.height[p.stance]||46),data?.facing,g.hp,p.id);
      if(!canPlace(z,[...this.botSim.solids,...this.fields.filter(r=>r.kind==='shield')]))return;
      z.uid=randomUUID();m.nextShield=Date.now()+g.castTime*1000;
      this.fields.push(z);this.broadcast('tactical_field',z);
    });
    this.onMessage('shield_hit',(client,data)=>{
      const p=this.state.players.get(client.sessionId),w=WEAPONS_DB[data?.weapon];
      if(!p||!allowedGun(this.getMeta(p.id),data.weapon)||!w?.dmg||w.explosive||this.state.matchState!=='playing')return;
      const z=this.fields.find(r=>r.kind==='shield'&&r.uid===data.id);
      if(!z||Math.hypot(p.x+13-z.x,p.y+20-z.y)>(w.isMelee?100:(w.maxRange||1200)+160))return;
      this.hitShield(z,w.dmg);
    });
    this.onMessage('resume_fields',client=>{
      if(this.state.matchState==='playing'&&this.state.players.has(client.sessionId))
        client.send('active_fields',this.fields);
      const remaining=(this.getMeta(client.sessionId).bound-Date.now())/1000;
      if(remaining>0)client.send('restore_trap',remaining);
    });
    this.onMessage('grenade', (client, data) => {
      if(!data||![data.x,data.y,data.vx,data.vy].every(Number.isFinite))return;
      const meta=this.getMeta(client.sessionId);
      if(meta.nextThrow>Date.now())return;
      const shot=this.rememberLaunch(client.sessionId, data.launchId, 'grenade');
      if(!shot)return;
      meta.nextThrow=Date.now()+GAMEPLAY_CONFIG.grenade.cooldown*900;
      shot.kind=meta.throwableId||'frag';
      if(throws[shot.kind]?.contact){
        meta.launches.delete(data.launchId);
        const p=this.state.players.get(client.sessionId);
        if(p.motionFlags&6)return;
        const bottom=p.y+(GAMEPLAY_CONFIG.fighter.height[p.stance]||46);
        const x=p.x+13,near=floorAt(x,bottom-8,getMapData(this.state.resolvedMapId||'port_s').platforms);
        const z=field(shot.kind,x,near<=bottom+8?near:bottom,p.id,p.team);
        z.uid=randomUUID();this.fields.push(z);this.broadcast('tactical_field',z);return;
      }
      data={...data,kind:shot.kind};
      this.broadcast('grenade', { ...data, senderId: client.sessionId }, { except: client });
    });

    this.onMessage('blast', (client, data) => {
      if (this.state.matchState !== 'playing' || !data) return;
      const attacker = this.state.players.get(client.sessionId);
      const { launchId, x, y } = data;
      if (!attacker || !Number.isFinite(x) || !Number.isFinite(y)) return;
      const pending = this.getMeta(attacker.id).launches;
      const shot = pending.get(launchId);
      if (!shot) return;
      pending.delete(launchId);
      if (shot.expires < Date.now()) return;
      if(shot.type==='grenade'&&shot.kind&&shot.kind!=='frag'){
        const z=field(shot.kind,x,y,attacker.id,attacker.team);
        z.uid=randomUUID();
        if(z.kind==='fire'){
          const surfaces=getMapData(this.state.resolvedMapId||'port_s').platforms;
          z.y=floorAt(x,y-1,surfaces);
          if(!Number.isFinite(z.y))return;
          groundFire(z,surfaces);
        }
        if(z.kind==='flash')this.state.players.forEach(p=>{
          if(p.alive&&(p.team!==z.team||p.id===z.owner)&&inside(z,p.x+13,p.y+(p.stance==='prone'?10:20)))z.targets.push(p.id);
        });
        this.fields.push(z);this.broadcast('tactical_field',z);return;
      }
      if (shot.type === 'grenade') {
        const g = GAMEPLAY_CONFIG.grenade;
        this.applyBlast(attacker, x, y, g.explosionRadius, g.explosionDmg, '手雷', shot.type);
      } else {
        const w = WEAPONS_DB.rpg;
        this.applyBlast(attacker, x, y, w.splashRadius, w.dmg, w.short, shot.type);
      }
    });

    this.onMessage('door_toggle', (client, data) => {
      this.broadcast('door_toggle', { doorIdx: data.doorIdx, isOpen: !!data.isOpen }, { except: client });
    });

    this.onMessage('hit', (client, data) => {
      if (this.state.matchState !== 'playing' || !data || data.isBlast) return;
      const attacker = this.state.players.get(client.sessionId);
      const victim = this.state.players.get(data.targetId);
      if(!attacker||!victim||!Number.isFinite(data.dmg)||data.dmg<=0)return;
      // 在途子弹可能来自已切走的武器。按发射来源限定伤害，不按当前手持武器计算。
      const source=killSource(data.weaponId,false,data.weapon||data.weaponName);
      const w=WEAPONS_DB[source.id];
      if(!w||w.explosive||!allowedGun(this.getMeta(attacker.id),source.id))return;
      const ap=w.isMelee?GAMEPLAY_CONFIG.combat.meleeApDmgMult:
        (findWeaponAttachment(w.id,'ammo','ap_rounds')?.mods.apDmgMult||1);
      const scale=Number.isFinite(data.apDmgMult)?Math.max(.5,Math.min(ap,data.apDmgMult)):1;
      this.applyDamage(attacker,victim,Math.min(w.dmg,data.dmg),w.short,
        data.isHeadshot===true,scale,false,w.headshotMult,w.id);
    });
  }

  rememberLaunch(id, launchId, type) {
    if (this.state.matchState !== 'playing' || !this.state.players.get(id)?.alive ||
        !Number.isSafeInteger(launchId)) return;
    const meta = this.getMeta(id);
    if (launchId <= meta.lastLaunchId) return;
    meta.lastLaunchId = launchId;
    const now = Date.now();
    for (const [key, shot] of meta.launches) if (shot.expires < now) meta.launches.delete(key);
    if (meta.launches.size >= 32) return;
    const lifetime = type === 'grenade' ? GAMEPLAY_CONFIG.grenade.fuse : WEAPONS_DB.rpg.bulletLife;
    meta.launches.set(launchId, { type, expires: now + lifetime * 1000 + 3000 });
    return meta.launches.get(launchId);
  }

  resetBotArmor(p) {
    const bot = this.botSim.bots.get(p.id);
    const meta = this.getMeta(p.id);
    p.maxAp = meta.maxAp = bot.maxAp;
    meta.blastResist = bot.blastResist;
    p.ap = meta.maxAp;
  }

  // 同一爆炸的所有受害者结算完成后再判定回合，允许双方同归于尽。
  hitShield(z,n){
    if(z.hp>0&&n>0){
      z.hp=Math.max(0,z.hp-n);
      this.broadcast('shield_hp',{uid:z.uid,hp:z.hp});
    }
  }

  checkDevices(){
    if(!this.fields.some(z=>throws[z.kind]?.contact))return;
    const people=[];
    this.state.players.forEach(p=>people.push({id:p.id,team:p.team,alive:p.alive,x:p.x+13,top:p.y,
      bottom:p.y+(GAMEPLAY_CONFIG.fighter.height[p.stance]||46)}));
    for(const z of [...this.fields]){
      const t=contactTarget(z,people);
      if(!t||!this.state.players.get(t.id)?.alive)continue;
      const hold=throws[z.kind].hold||0;
      if(hold)closeTrap(z,t,hold);
      else this.fields.splice(this.fields.indexOf(z),1);
      this.broadcast('device_trigger',{uid:z.uid,id:t.id,x:z.x,y:z.y,hold});
      if(hold){
        const m=this.getMeta(t.id);m.bound=Date.now()+hold*1000;m.rollUntil=0;
        const victim=this.state.players.get(t.id);
        victim.y=t.bottom-GAMEPLAY_CONFIG.fighter.height.stand;
        victim.stance='stand';victim.vx=victim.vy=0;
        const bot=this.botSim.bots.get(t.id);
        if(bot)bot.trapped=hold;
      }else{
        const attacker=this.state.players.get(z.owner),g=GAMEPLAY_CONFIG.grenade;
        if(attacker)this.applyBlast(attacker,z.x,z.y,g.explosionRadius,g.explosionDmg,throws[z.kind].name,z.kind);
        if(this.state.matchState!=='playing')break;
      }
    }
  }

  applyBlast(attacker, x, y, radius, damage, weapon, weaponId = null) {
    if (this.state.matchState !== 'playing') return;
    for(const z of this.fields)if(z.kind==='shield')this.hitShield(z,damage*(1-Math.hypot(x-z.x-7,y-z.y-28)/radius));
    this.state.players.forEach(victim => {
      if (!victim.alive || (victim.team === attacker.team && victim.id !== attacker.id)) return;
      const factor = blastFactor(x, y, radius, victim);
      if (factor > 0) this.applyDamage(attacker, victim, damage * factor, weapon, false, 1, true, null, weaponId);
    });
    const rule = GAME_MODES[this.state.modeId];
    if (rule.isRoundBased) this.checkRoundElimination();
    else this.checkMatchVictory(rule);
  }

  checkMatchVictory(rule) {
    const result = matchResult(rule, this.state.blueScore, this.state.redScore, this.state.matchTimeLeft);
    if (!result) return false;
    this.endMatch(result.winner, result.reason);
    return true;
  }

  getMeta(id) {
    let meta = this.playerMeta.get(id);
    if (!meta) {
      meta = { launches: new Map(), lastLaunchId: 0, invulnUntil: 0, lastDamageAt: 0, maxAp: 50, blastResist: 0, rollUntil: 0, assistTimers: new Map() };
      this.playerMeta.set(id, meta);
    }
    return meta;
  }

  getSpawnPos(team) {
    const map = getMapData(this.state.resolvedMapId);
    const pool = map?.spawns?.[team] || map?.spawns?.blue || [{ x: 120, y: 520 }];
    const sp = pool[Math.floor(Math.random() * pool.length)];
    return {
      x: Math.round(sp.x + (Math.random() * 20 - 10)),
      y: Math.round(sp.y)
    };
  }

  applyDamage(attacker, victim, baseDmg, weaponShort, isHeadshot, apDmgMult = 1.0, isBlast = false, headshotMult = null, weaponId = null) {
    if (this.state.matchState !== 'playing') return;
    if (!attacker || !victim?.alive) return;
    const self = attacker.id === victim.id;
    if (attacker.team === victim.team && !(self && isBlast)) return;

    const combatCfg = GAMEPLAY_CONFIG.combat;
    const fighterCfg = GAMEPLAY_CONFIG.fighter;

    const now = Date.now();
    const victimMeta = this.getMeta(victim.id);
    if (now < victimMeta.invulnUntil || now < victimMeta.rollUntil) return;
    const result = resolveDamage({
      hp: victim.hp, ap: victim.ap, baseDmg, self, isBlast, isHeadshot,
      headshotMult, apDmgMult, blastResist: victimMeta.blastResist
    });
    if (!result) return;
    victimMeta.lastDamageAt = now;
    const { hpLoss } = result;
    victim.hp = result.hp;
    victim.ap = result.ap;
    // 与本地模式一致，所有客户端在受击者头顶显示实际扣血，含 Bot 和爆炸自伤。
    if (hpLoss > 0) {
      this.broadcast('damage_result', {
        targetId: victim.id, hpLoss, ap: result.ap, isHeadshot: !!isHeadshot
      });
    }

    if (attacker.id !== victim.id && attacker.team !== victim.team) {
      victimMeta.assistTimers.set(attacker.id, now);
    }

    if (!self && !victim.isBot) {
      const victimClient = this.clients.find(c => c.sessionId === victim.id);
      if (victimClient) {
        victimClient.send('damaged', {
          attackerX: attacker.x + 13,
          attackerY: attacker.y + 20,
          isHeadshot: !!isHeadshot
        });
      }
    }



    if (victim.hp <= 0) {
      victim.alive = false;
      victim.deaths++;
      if(!self){
        attacker.kills++;
        const meta=this.getMeta(attacker.id);
        if(victim.isBot)meta.botKills=(meta.botKills||0)+1;
      }

      for (const [aid, ts] of victimMeta.assistTimers.entries()) {
        if (!self && aid !== attacker.id && now - ts <= combatCfg.assistWindowMs) {
          const helper = this.state.players.get(aid);
          if (helper && helper.team === attacker.team) helper.assists++;
        }
      }
      victimMeta.assistTimers.clear();

      const rule = GAME_MODES[this.state.modeId];
      const source = killSource(weaponId, isBlast, weaponShort);
      this.broadcast('kill', {
        self, isBlast, killerId: self ? null : attacker.id,
        killerName: self ? '意外阵亡' : attacker.name, killerTeam: self ? 'neutral' : attacker.team,
        victimId: victim.id, victimName: victim.name, victimTeam: victim.team,
        weapon: source.short, weaponId: source.id, isHeadshot: !!isHeadshot,
        dmg: hpLoss,
        killerHp: Math.max(0, Math.ceil(attacker.hp)),
        killerAp: Math.max(0, Math.ceil(attacker.ap))
      });

      if (!rule.isRoundBased) {
        if (!self) {
          if (attacker.team === 'blue') this.state.blueScore++;
          else this.state.redScore++;
        }

        if (!isBlast && this.checkMatchVictory(rule)) return;

        this.clock.setTimeout(() => {
          if (this.state.matchState !== 'playing' || !this.state.players.has(victim.id)) return;
          const meta = this.getMeta(victim.id);
          victim.hp = fighterCfg.maxHp;
          victim.ap = meta.maxAp || 50;
          victim.alive = true;
          victim.motionFlags = 0;victim.castPose=0;
          meta.invulnUntil = Date.now() + Math.round(fighterCfg.invulnTime * 1000);
          meta.lastDamageAt = 0;
          meta.bound=meta.nextShield=meta.nextThrow=0;meta.rollUntil = 0;
          meta.assistTimers.clear();

          if (victim.isBot) {
            this.botSim.respawnBot(victim.id, this.state.players);
            this.resetBotArmor(victim);
          } else {
            const sp = this.getSpawnPos(victim.team);
            victim.x = sp.x;
            victim.y = sp.y;
            victim.vx = 0;
            victim.vy = 0;
            this.broadcastPatch();
            this.broadcast('respawn', { id: victim.id, x: sp.x, y: sp.y });
          }
        }, Math.round(fighterCfg.respawnTime * 1000));
      } else if (!isBlast) {
        this.checkRoundElimination();
      }
    }
  }

  onAuth(client, options) {
    if(options.protocol!==PROTOCOL)throw new Error('游戏版本不一致，请刷新后再加入');
    if (this.state.matchState !== 'waiting' || this.state.players.size >= this.maxClients) throw new Error('ROOM_FULL');
    if (this.state.isPrivate && this.roomPassword && this.clients.length > 0) {
      if (!options.password) throw new Error('PASSWORD_REQUIRED');
      if (options.password !== this.roomPassword) throw new Error('WRONG_PASSWORD');
    }
    if(typeof options.accountToken==='string'&&options.accountToken){
      return getSessionByToken(options.accountToken).then(session=>session&&session.account.uid===options.uid?
        {tracer:canEquip(session.profile,itemId('tracers',session.profile.equippedTracer))?session.profile.equippedTracer:undefined,
         look:allowedLook(options.appearance??unpackAvatar(options.avatarId)?.look,session.profile),paints:equippedPaints(session.profile),
         allowedGuns:new Set(Object.keys(WEAPONS_DB).filter(id=>canEquip(session.profile,itemId('weapon',id)))),
         visors:new Set(Object.values(catalog).filter(row=>row.type==='visors'&&canEquip(session.profile,row.id)).map(row=>row.key))}:false);
    }
    return true;
  }

  onJoin(client, options,auth) {
    if (this.state.matchState !== 'waiting' || this.state.players.size >= this.maxClients) throw new Error('ROOM_FULL');
    const uid = typeof options.uid === 'string' ? options.uid.trim() : '';
    if (uid && this.uidToSession.has(uid)) {
      const oldSid = this.uidToSession.get(uid);
      if (oldSid && oldSid !== client.sessionId) {
        this.state.players.delete(oldSid);
        const oldClient = this.clients.find(c => c.sessionId === oldSid);
        if (oldClient) {
          try { oldClient.leave(NETWORK_CLOSE_CODE.duplicateUid, 'DUPLICATE_UID'); } catch {}
        }
      }
    }
    if (uid) this.uidToSession.set(uid, client.sessionId);

    if (!this.state.hostId || !this.state.players.has(this.state.hostId)) {
      this.state.hostId = client.sessionId;
    }
    const blueC = this.getTeamCount('blue');
    const redC = this.getTeamCount('red');
    const team = blueC <= redC ? 'blue' : 'red';

    const p = new PlayerState();
    p.id = client.sessionId;
    p.name = (options.name || '').trim() || `玩家_${client.sessionId.slice(0, 4)}`;
    p.avatarId = typeof options.avatarId === 'string' && options.avatarId.trim()
      ? options.avatarId.trim().slice(0, 32)
      : 'vanguard';
    p.avatarUrl = typeof options.avatarUrl === 'string' && options.avatarUrl.length <= 350000
      ? options.avatarUrl.trim()
      : '';
    p.team = team;
    p.isBot = false;
    this.getMeta(p.id).gunPaints=auth?.paints||{};
    this.getMeta(p.id).allowedGuns=auth?.allowedGuns;
    const packed=unpackAvatar(p.avatarId);
    if(packed)p.avatarId=packed.avatar;
    p.appearance = encodeRoomLook(auth?.look??allowedLook(options.appearance??packed?.look,null),auth?.visors?auth.visors.has(packed?.visor)?packed.visor:undefined:['cyan','crimson','violet','gold'].includes(packed?.visor)?packed.visor:undefined,auth?.tracer);
    p.x = team === 'blue' ? 120 : 2200;
    p.y = 520;
    this.state.players.set(client.sessionId, p);

    if (!this.state.isPrivate && this.state.matchState === 'waiting') {
      this.checkQuickMatchStart(true);
    }
  }

  getTeamCount(team) {
    let c = 0;
    this.state.players.forEach(pl => { if (pl.team === team) c++; });
    return c;
  }

  getAliveCount(team) {
    let c = 0;
    this.state.players.forEach(pl => { if (pl.team === team && pl.alive) c++; });
    return c;
  }

  spawnBot(team, difficulty = 'normal') {
    const b = new PlayerState();
    b.id = `bot_${this.botSeq++}`;
    b.name = `${team === 'blue' ? '蓝队' : '红队'}-Bot${this.botSeq - 1}`;
    b.team = team;
    b.isBot = true;
    b.difficulty = difficulty;
    b.x = team === 'blue' ? 120 : 2200;
    b.y = 520;
    this.state.players.set(b.id, b);
  }

  checkQuickMatchStart(resetOnJoin = false) {
    if (this.state.isPrivate || this.state.matchState !== 'waiting') return;
    let blueH = 0, redH = 0;
    this.state.players.forEach(pl => { if (!pl.isBot) pl.team === 'blue' ? blueH++ : redH++; });
    // 等待期间有人离开后，避免两名剩余真人都在同一队。
    if (blueH + redH >= 2 && (!blueH || !redH)) {
      const player = Array.from(this.state.players.values()).find(p => !p.isBot);
      player.team = blueH ? 'red' : 'blue';
      blueH += player.team === 'blue' ? 1 : -1;
      redH += player.team === 'red' ? 1 : -1;
    }
    if (blueH + redH >= this.maxClients) { this.startMatch(false); return; }
    if (!this.state.fillBots) { this.cancelMatchTimer(); return; }

    if (blueH >= 1 && redH >= 1) {
      if (resetOnJoin) this.cancelMatchTimer();
      if (!this.matchTimer) this.state.waitCountdown = MATCHMAKING.fillDelaySec;
      if (this.state.waitCountdown <= 0) return this.startMatch(true);
      if (!this.matchTimer) {
        this.matchTimer = this.clock.setInterval(() => {
          this.state.waitCountdown--;
          if (this.state.waitCountdown <= 0) this.startMatch(true);
        }, 1000);
      }
    } else {
      this.cancelMatchTimer();
    }
  }

  cancelMatchTimer() {
    if (this.matchTimer) { this.matchTimer.clear(); this.matchTimer = null; }
    this.state.waitCountdown = -1;
  }

  beginCountdown(seconds) {
    this.state.countdownTimer = Math.max(0, seconds);
    this.state.matchTimeLeft = GAME_MODES[this.state.modeId].timeLimitSec;
    this.fields=[];
    this.state.matchState = 'countdown';
    if (!this.state.countdownTimer) this.beginPlay();
  }

  beginPlay() {
    const until = Date.now() + Math.round(GAMEPLAY_CONFIG.fighter.invulnTime * 1000);
    this.state.players.forEach(p => { this.getMeta(p.id).invulnUntil = until; });
    this.state.matchState = 'playing';
  }

  startMatch(autoFillRemainingBots = false) {
    if (this.state.matchState !== 'waiting' || !bothTeamsPresent(this.state.players)) return;
    this.cancelMatchTimer();
    this.barrelCooldowns.clear();
    this.supplyReadyAt = 0;

    if (autoFillRemainingBots) {
      while (this.getTeamCount('blue') < this.state.teamSize) this.spawnBot('blue', MATCHMAKING.botDifficulty);
      while (this.getTeamCount('red') < this.state.teamSize) this.spawnBot('red', MATCHMAKING.botDifficulty);
    }

    this.matchId='m_'+randomUUID();
    this.period=matchPeriod(this.matchId);
    this.state.resolvedMapId = resolveMapFromPool(this.state.modeId, this.state.mapId);
    this.botSim.initForMatch(this.state.resolvedMapId, this.state.players);

    this.state.players.forEach(p => {
      const meta = this.getMeta(p.id);
      meta.invulnUntil = 0;
      meta.lastDamageAt = 0;
      meta.bound=meta.nextShield=meta.nextThrow=0;meta.rollUntil = 0;
      meta.assistTimers.clear();
      p.hp = GAMEPLAY_CONFIG.fighter.maxHp;
      p.alive = true;
      p.motionFlags = 0;p.castPose=0;
      if (p.isBot) return this.resetBotArmor(p);
      const sp = this.getSpawnPos(p.team);
      p.x = sp.x;
      p.y = sp.y;
      p.vx = 0;
      p.vy = 0;
      p.ap = meta.maxAp || 50;
    });

    this.beginCountdown(GAMEPLAY_CONFIG.match.countdownSec);

    this.lock();
    this.broadcastPatch();
    this.broadcast('match_start', { mapId: this.state.resolvedMapId, modeId: this.state.modeId });

    if (this.gameTickTimer) this.gameTickTimer.clear();
    this.gameTickTimer = this.clock.setInterval(() => {
      if (this.state.matchState === 'countdown') {
        this.state.countdownTimer = Math.max(0, Number((this.state.countdownTimer - 0.1).toFixed(1)));
        if (this.state.countdownTimer <= 0) this.beginPlay();
      } else if (this.state.matchState === 'playing') {
        this.state.matchTimeLeft = Math.max(0, Number((this.state.matchTimeLeft - 0.1).toFixed(1)));
        if (this.state.matchTimeLeft <= 0) this.handleTimeUp();
      }
    }, 100);
  }
  handleTimeUp() {
    const mode = GAME_MODES[this.state.modeId];
    if (mode.isRoundBased) this.checkRoundElimination();
    else this.checkMatchVictory(mode);
  }

  checkRoundElimination() {
    if (this.state.matchState !== 'playing') return;
    const result = roundResult(this.getAliveCount('blue'), this.getAliveCount('red'), this.state.matchTimeLeft);
    if (result) this.finishRound(result.winner, result.reason);
  }

  finishRound(winner, reason) {
    if (this.state.matchState !== 'playing') return;
    this.state.matchState = 'round_end';

    if (winner === 'blue') this.state.blueScore++;
    else if (winner === 'red') this.state.redScore++;

    const rule = GAME_MODES[this.state.modeId];
    if (this.checkMatchVictory(rule)) return;

    this.broadcast('round_end', { winner, reason, blueScore: this.state.blueScore, redScore: this.state.redScore });

    this.clock.setTimeout(() => {
      if (this.state.matchState === 'ended') return;
      this.barrelCooldowns.clear();
      this.supplyReadyAt = 0;
      this.state.players.forEach(p => {
        const meta = this.getMeta(p.id);
        meta.launches.clear();
        p.hp = GAMEPLAY_CONFIG.fighter.maxHp;
        p.ap = meta.maxAp || 50;
        p.alive = true;
        p.motionFlags = 0;p.castPose=0;
        meta.invulnUntil = 0;
        meta.lastDamageAt = 0;
        meta.bound=meta.nextShield=meta.nextThrow=0;meta.rollUntil = 0;
        meta.assistTimers.clear();
        if (!p.isBot) {
          const sp = this.getSpawnPos(p.team);
          p.x = sp.x;
          p.y = sp.y;
          p.vx = 0;
          p.vy = 0;
        }
      });
      this.botSim.respawnAllBots(this.state.players);
      this.state.players.forEach(p => { if (p.isBot) this.resetBotArmor(p); });
      this.beginCountdown(GAMEPLAY_CONFIG.match.roundCountdownSec);
      this.broadcastPatch();
      this.broadcast('round_start', { blueScore: this.state.blueScore, redScore: this.state.redScore });
    }, GAMEPLAY_CONFIG.match.roundEndDelaySec * 1000);
  }

  endMatch(winner, reason) {
    if (this.state.matchState === 'ended') return;
    this.state.matchState = 'ended';
    if (this.gameTickTimer) { this.gameTickTimer.clear(); this.gameTickTimer = null; }
    this.broadcastPatch();
    const split={};
    this.state.players.forEach(p=>{
      if(p.isBot)return;
      const botKills=this.getMeta(p.id).botKills||0;
      split[p.id]={humanKills:Math.max(0,p.kills-botKills),botKills};
    });
    this.finalResult={winner,reason,matchId:this.matchId,period:this.period,split,
      teamScore:{blue:this.state.blueScore,red:this.state.redScore}};
    this.broadcast('match_ended',this.finalResult);
  }

  async onLeave(client,consented) {
    if(consented===false&&this.state.players.has(client.sessionId)&&
        ['countdown','playing','round_end'].includes(this.state.matchState)){
      try{
        await this.allowReconnection(client,REJOIN_SECONDS);
        return;
      }catch{ /* 预留超时，继续执行原离场规则 */ }
    }
    for (const [uid, sid] of this.uidToSession.entries()) {
      if (sid === client.sessionId) {
        this.uidToSession.delete(uid);
        break;
      }
    }
    this.playerMeta.delete(client.sessionId);

    const leavingPlayer = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);

    if (this.state.hostId === client.sessionId) {
      this.state.hostId = this.clients[0]?.sessionId || '';
    }
    if (leavingPlayer) {
      this.broadcast('player_left', { name: leavingPlayer.name, team: leavingPlayer.team });
    }

    if (
      leavingPlayer && !leavingPlayer.isBot && this.getTeamCount(leavingPlayer.team) === 0 &&
      (this.state.matchState === 'countdown' || this.state.matchState === 'playing' || this.state.matchState === 'round_end')
    ) {
      const winner = leavingPlayer.team === 'blue' ? 'red' : 'blue';
      this.endMatch(winner, `对手 (${leavingPlayer.name}) 已退出比赛，判对方负`);
      return;
    }

    if (!this.state.isPrivate && this.state.matchState === 'waiting') {
      this.checkQuickMatchStart(false);
    }
  }
}