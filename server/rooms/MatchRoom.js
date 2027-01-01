import {toyOnline} from '../services/toyPolicy.js';
import {SMOKE_BOT} from "../../js/config/botConfig.js";
import {legacyRooms} from '../services/legacy.js';
import {setup,claim,complete,lostSeat,privateTeam,reserved,assertFree} from '../services/queue.js';
import {roomChat} from '../services/chat.js';
import {assembling,reserve,admit,arrived,departed,deployed,settleSquads,leaveWaitingSquad,leaveBattleSquad} from '../services/party.js';
import * as foot from '../game/footSimulation.js';
import {allowedLook} from '../../js/render/assets/wardrobe.js';
import {catalog,itemId,canEquip} from '../../js/shared/items.js';
import {WeaponPoints} from '../game/weaponPoints.js';
import {entry} from '../../js/shared/hitbox.js';
import {RoomHardpoint,publicPoint} from '../game/hardpoint.js';
import {ArmsRace} from '../game/armsRace.js';
import * as infantry from '../game/infantry.js';
import {equippedPaints} from '../../js/config/weaponLevels.js';
import {identity,guardMessages,bind,release,drop} from '../services/sessions.js';
import {getSessionByToken} from '../services/auth.js';
import {startGame,finishGame,creditSource,recordExit} from '../services/matchResults.js';
import {groundFire,closeTrap,floorAt} from '../../js/shared/tactical.js';
import {throws,contactTarget} from '../../js/shared/tactical.js';
import {field,inside,advanceFields} from '../../js/shared/tactical.js';
import {randomUUID} from 'node:crypto';
import {PROTOCOL} from '../../js/shared/version.js';
import { NETWORK_CONFIG } from '../../js/config/networkConfig.js';
import { encodeRoomLook, unpackAvatar } from '../../js/shared/roomLook.js';
import { killSource } from '../../js/shared/killSource.js';
import { GAME_MODES, MATCHMAKING, getMapPool, resolveMapFromPool, isMatchMode,
  scoreType, matchResult, roundResult, bothTeamsPresent } from '../../js/config/modes.js';
import { blastFactor, resolveDamage } from '../../js/shared/damage.js';
import { WEAPONS_DB } from '../../js/config/weapons.js';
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
    this.level=0;
    this.avatarId = 'vanguard';
    this.avatarUrl = '';
    this.team = 'blue';
    this.isBot = false;
    this.difficulty = 'normal';
    this.ping = 0;
    this.x = 100; this.y = 500; this.vx = 0; this.vy = 0;
    this.inputAck=this.inputTime=this.dropLeft=0;
    this.aimAngle = 0; this.stance = 'stand';
    this.meleeId='knife';this.swingSeq=0;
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
  inputAck:'number', inputTime:'number', dropLeft:'number',
  aimAngle: 'number', stance: 'string', weaponIdx: 'number', meleeId:'string', swingSeq:'number', primaryId: 'string', activeWeaponId: 'string',
  hasLaser: 'boolean',
  hp: 'number', ap: 'number', maxAp: 'number', alive: 'boolean', kills: 'number', deaths: 'number', assists: 'number', ping: 'number',
  appearance: 'string', motionFlags:'uint8', visualParts:'uint8',castPose:'uint8',gunSkin:'string',level:'uint16'
});

class PointState extends Schema {}
defineTypes(PointState,{
  phase:'string',control:'string',current:'string',next:'string',
  elapsedMs:'number',period:'number',endMs:'number',pointEndMs:'number',graceEndMs:'number'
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
    this.waitingCount=0;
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
  matchState: 'string', waitCountdown: 'number', waitingCount:'number',
  countdownTimer: 'number', matchTimeLeft: 'number',
  blueScore: 'number', redScore: 'number',
  players: { map: PlayerState }, damageFeed:'number',protocol:'uint8',hardpoint:PointState
});

export class MatchRoom extends Room {
  onCreate(options) {
    setup(this,options.batchKey);
    if(this.listing&&!this.batch&&(this.botMatch||!options.isPrivate)&&!legacyRooms)throw Error('请从大厅匹配');
    reserve(this,options.assembly);
    this.setState(new MatchState());
    const sync = NETWORK_CONFIG.sync;
    this.setPatchRate(sync.patchIntervalMs);
    this.setSeatReservationTime(Number(process.env.COLYSEUS_SEAT_RESERVATION_TIME || NETWORK_CONFIG.server.seatReservationSec));
    guardMessages(this);roomChat(this);
    this.fields=[];this.floor=null;
    this.playerMeta = new Map();
    this.barrelCooldowns = new Map();
    this.supplies = new Map();this.barrelHp = new Map();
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
    if(this.botMatch){
      this.setPrivate(true);
      this.botLevel=options.difficulty==='veteran'?'veteran':'normal';
    }
    this.state.isPrivate = !this.botMatch&&!!options.isPrivate;
    this.state.fillBots = this.botMatch || (options.fillBots ?? MATCHMAKING.defaultFillBots);
    this.state.teamSize = mode.teamSize;
    if(mode.id==='hardpoint'&&this.state.isPrivate&&options.teamSize!==undefined){
      if(!Number.isInteger(options.teamSize)||options.teamSize<1||options.teamSize>mode.teamSize)
        throw Error('INVALID_TEAM_SIZE');
      this.state.teamSize=options.teamSize;
    }
    this.state.matchTimeLeft = mode.timeLimitSec;
    this.maxClients = this.botMatch?1:this.state.teamSize * 2;

    this.roomPassword = (options.password || '').trim();
    this.state.hasPassword = this.roomPassword.length > 0;
    this.botSeq = 1;
    this.matchTimer = null;
    this.gameTickTimer = null;

    const simulate = (deltaTime) => {
      if (this.state.matchState !== 'playing') return;
      const dt = Math.min(sync.maxSimulationStepSec, deltaTime / 1000);
      const now=Date.now();
      for(const client of this.clients){
        const p=this.state.players.get(client.sessionId);
        if(!p?.alive)continue;
        const m=this.getMeta(p.id);
        if(this.state.modeId!=='arms_race'&&!m.combat&&m.equipUntil&&now>=m.equipUntil)infantry.snapshot(client,infantry.equip(p,m,m.previousKit),true);
        infantry.advance(this,client,p,m,now);
      }
      for(const id of this.holds.keys()){
        const p=this.state.players.get(id);
        if(!p?.alive)continue;
        const m=this.getMeta(id);
        if(!this.arms&&!m.combat&&m.equipUntil&&now>=m.equipUntil)infantry.equip(p,m,m.previousKit);
        infantry.advance(this,null,p,m,now);
      }
      foot.simulate(this,dt,now);
      if(this.state.matchState!=='playing')return;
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
        objective:this.hardpoint?.game.active?this.hardpoint.game.view():null,
        allies:this.hardpoint?.game.active?this.hardpoint.game.squadRows():null,
        meleeRoom:this,
        armsRoom:this.arms?this:null,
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
        onBlast: (owner,x,y,radius,...args) => {
          this.broadcast('detonate',{x,y,radius});
          this.applyBlast(owner,x,y,radius,...args);
        }
      });

      if (this.pendingShoots.length > 0) {
        const now = Date.now();
        if (now - this.lastShootFlush >= sync.batchIntervalMs || this.pendingShoots.length >= sync.batchMaxEvents) {
          this.broadcast('shoots_batch', this.pendingShoots);
          this.pendingShoots.length = 0;
          this.lastShootFlush = now;
        }
      }
    };
    this.setSimulationInterval(dt=>{
      if(this.hardpoint?.game.active)return this.hardpoint.frame(()=>simulate(dt));
      simulate(dt);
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
      if(reserved(this))return;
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
      if(reserved(this))return;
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
      if(reserved(this))return;
      if (!this.state.isPrivate || client.sessionId !== this.state.hostId || this.state.matchState !== 'waiting') return;
      if (!bothTeamsPresent(this.state.players)) return;
      this.startMatch(false);
    });

    infantry.install(this);
    this.onMessage('sync',(client,data)=>foot.input(this,client,data));

    this.onMessage('ping', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof data?.lastPing === 'number') {
        p.ping = Math.max(0, Math.min(NETWORK_CONFIG.ping.displayMaxMs, Math.round(data.lastPing)));
      }
      client.send('pong', { t: data?.t || 0 });
    });

    this.onMessage('resume_fields',client=>{
      if(!this.state.players.has(client.sessionId)||!['playing','countdown','round_end'].includes(this.state.matchState))return;
      const m=this.getMeta(client.sessionId),now=Date.now(),left=t=>Math.max(0,(t||0)-now)/1000;
      client.send('restore_progress',{launch:m.lastLaunchId,ack:this.state.players.get(client.sessionId).inputAck,
        respawn:left(m.reviveAt),invuln:left(m.invulnUntil),roll:left(m.rollUntil)});
      client.send('active_fields',this.fields);
      this.weaponPoints?.sync(this,client);
      this.arms?.sync(this,client);this.hardpoint?.sync(client);
      const c=this.getMeta(client.sessionId).combat;
      if(c)infantry.snapshot(client,c,true);
      for(const [idx,t] of this.supplies)if(t>Date.now())client.send('supply_taken',{idx,left:(t-Date.now())/1000});
      for(const [idx,t] of this.barrelCooldowns)if(t>Date.now())client.send('barrel_state',{idx,left:(t-Date.now())/1000});
      const remaining=(this.getMeta(client.sessionId).bound-Date.now())/1000;
      if(remaining>0)client.send('restore_trap',remaining);
    });
    this.botActions.grenade=(client, data) => {
      if(this.state.matchState!=='playing'||!this.state.players.get(client.sessionId)?.alive||
         !Number.isFinite(data?.angle))return;
      const meta=this.getMeta(client.sessionId);
      const c=meta.combat,now=Date.now();
      if(!c||c.epoch&&(data.epoch!==c.epoch||!Number.isSafeInteger(data.seq)))return;
      if(Number.isSafeInteger(data.seq)){
        if(data.seq<=c.ack)return;
        c.ack=data.seq;
      }
      if(!c.grenades||c.throwAt>now||c.cast||meta.rollUntil>now||
        (throws[meta.throwableId]?.contact&&this.state.players.get(client.sessionId)?.motionFlags&6))return infantry.snapshot(client,c);
      if(!Number.isSafeInteger(data.launchId)||data.launchId<=meta.lastLaunchId)return infantry.snapshot(client,c);
      meta.lastLaunchId=data.launchId;
      c.grenades--;c.throwAt=now+GAMEPLAY_CONFIG.grenade.cooldown*1000;
      infantry.snapshot(client,c);
      const kind=meta.throwableId||'frag';
      if(throws[kind]?.contact){
        const p=this.state.players.get(client.sessionId);
        if(p.motionFlags&6)return;
        const bottom=p.y+(GAMEPLAY_CONFIG.fighter.height[p.stance]||46);
        const x=p.x+13,near=floorAt(x,bottom-8,getMapData(this.state.resolvedMapId||'port_s').platforms);
        const z=field(kind,x,near<=bottom+8?near:bottom,p.id,p.team);
        z.uid=randomUUID();this.fields.push(z);this.broadcast('tactical_field',z);return;
      }
      foot.toss(this,this.state.players.get(client.sessionId),kind,data,client);
    };
    this.onMessage('grenade',this.botActions.grenade);
  }

  detonate(shot){
      const {x,y,owner:attacker}=shot;
      if(shot.kind!=='frag'){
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
      const g=GAMEPLAY_CONFIG.grenade;
      this.broadcast('detonate',{x,y,radius:g.explosionRadius});
      this.applyBlast(attacker,x,y,g.explosionRadius,g.explosionDmg,'手雷','grenade');
  }

  applyStageBot(p,m) {
    const bot=this.botSim.bots.get(p.id), c=m.combat;
    Object.assign(bot,{weapon:c.guns[c.slot],weaponIdx:c.slot,primaryId:p.primaryId,
      ammo:c.ammo[c.slot],maxAp:m.maxAp,blastResist:m.blastResist});
    this.botSim.syncToSchema(bot,p);
  }

  resetBotArmor(p) {
    const bot = this.botSim.bots.get(p.id);
    if(this.hardpoint&&bot){
      Object.assign(bot,this.getSpawnPos(p.team,p.id));
      p.x=bot.x;p.y=bot.y;
    }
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
        victim.stance='stand';victim.vx=victim.vy=0;m.body=null;
        const bot=this.botSim.bots.get(t.id);
        if(bot)bot.trapped=hold;
      }else{
        const attacker=this.state.players.get(z.owner),g=GAMEPLAY_CONFIG.grenade;
        if(attacker)this.applyBlast(attacker,z.x,z.y,g.explosionRadius,g.explosionDmg,throws[z.kind].name,z.kind);
        if(this.state.matchState!=='playing')break;
      }
    }
  }

  applyBlast(...args) {
    if(this.hardpoint?.game.active)return this.hardpoint.blast(()=>this.resolveBlast(...args));
    this.resolveBlast(...args);
  }

  resolveBlast(attacker, x, y, radius, damage, weapon, weaponId = null) {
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
      meta = { lastLaunchId: 0, invulnUntil: 0, lastDamageAt: 0, maxAp: 50, blastResist: 0, rollUntil: 0, assistTimers: new Map() };
      this.playerMeta.set(id, meta);
    }
    return meta;
  }

  // 仅正常阶段允许私房补位。离线保留中的真人仍占席位。
  hotSeat(){
    if(!this.state.isPrivate||this.state.matchState!=='playing'||!this.hardpoint?.game.active||
       this.hardpoint.game.overtime)return;
    const slots=['blue','red'].map(team=>{
      const side=[...this.state.players.values()].filter(p=>p.team===team);
      const bots=side.filter(p=>p.isBot);
      return {team,size:side.length,humans:side.length-bots.length,
        bot:side.length>=this.state.teamSize?bots[0]:null};
    }).filter(x=>x.size<this.state.teamSize||x.bot);
    return slots.sort((a,b)=>Number(!!a.bot)-Number(!!b.bot)||a.humans-b.humans||a.size-b.size)[0];
  }
  canEnter(){
    if(this.state.matchState==='waiting')return this.state.players.size<this.maxClients;
    this.hardpoint?.refresh();
    return !!this.hotSeat();
  }
  deployLate(p){
    const m=this.getMeta(p.id),f=GAMEPLAY_CONFIG.fighter;
    Object.assign(p,this.getSpawnPos(p.team,p.id),{hp:f.maxHp,alive:true});
    m.invulnUntil=Date.now()+Math.round(f.invulnTime*1000);
    infantry.reset(m);foot.respawn(p,m);
    this.hardpoint.connection(p.id,true);
  }
  getSpawnPos(team,id) {
    const map = getMapData(this.state.resolvedMapId);
    const pool = map?.spawns?.[team] || map?.spawns?.blue || [{ x: 120, y: 520 }];
    if(this.hardpoint){
      const others=[...this.state.players.values()].filter(p=>p.id!==id&&p.alive);
      const walls=map.platforms.filter(p=>p.type==='solid');
      const rate=({x,y})=>{
        let risk=walls.some(w=>x<w.x+w.w&&x+26>w.x&&y<w.y+w.h&&y+46>w.y)?1e6:0;
        for(const p of others){
          const dx=p.x-x,dy=p.y-y;
          if(Math.abs(dx)<26&&Math.abs(dy)<46)risk+=10000;
          if(p.team!==team){
            risk+=Math.max(0,500-Math.hypot(dx,dy));
            if(!walls.some(w=>entry(x+13,y+20,dx,dy,w)<=1))risk+=500;
          }
        }
        return risk;
      };
      const risk=pool.map(rate),best=Math.min(...risk),safe=pool.filter((_,i)=>risk[i]===best);
      const {x,y}=safe[Math.floor(Math.random()*safe.length)];
      return {x,y};
    }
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
    const blade=WEAPONS_DB[weaponId];
    if(blade?.isMelee){
      const body=victim.isBot?this.botSim.bots.get(victim.id):victimMeta.body;
      if(body){body.vx+=Math.sign(victim.x-attacker.x||1)*blade.knockback;body.vy-=80}
    }
    if(victim.isBot&&!self&&!isBlast&&result.hpLoss>0){
      const unit=this.botSim.bots.get(victim.id);
      if(unit){
        if(!unit.smokeHit)unit.smokePause=0;
        unit.smokeHit={side:Math.sign(attacker.x-unit.x)||1,left:SMOKE_BOT.hitMemory};
      }
    }
    const { hpLoss } = result;
    const credited=!self&&!this.holds?.has(attacker.id)&&!this.getMeta(attacker.id).exited;
    if(credited&&result.hp<=0)this.hardpoint?.kill(attacker,victim);
    victim.hp = result.hp;
    victim.ap = result.ap;
    // 与本地模式一致，所有客户端在受击者头顶显示实际扣血，含 Bot 和爆炸自伤。
    if (hpLoss > 0) {
      this.broadcast('damage_result', {
        attackerId:attacker.id,targetId: victim.id, hpLoss, ap: result.ap, isHeadshot: !!isHeadshot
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
      const deadLife = this.arms?.die(victim.id);
      if(credited){
        attacker.kills++;
        const meta=this.getMeta(attacker.id);
        if(!attacker.isBot)infantry.onKill(this,attacker,meta);
        if(victim.isBot)meta.botKills=(meta.botKills||0)+1;
      }

      for (const [aid, ts] of victimMeta.assistTimers.entries()) {
        if (!self && aid !== attacker.id && now - ts <= combatCfg.assistWindowMs) {
          const helper = this.state.players.get(aid);
          if (helper && !this.holds?.has(aid) && helper.team === attacker.team) helper.assists++;
        }
      }
      victimMeta.assistTimers.clear();

      const rule = GAME_MODES[this.state.modeId];
      const source = killSource(weaponId, isBlast, weaponShort);
      if(credited&&!attacker.isBot)creditSource(this.getMeta(attacker.id),source.id,isHeadshot,isBlast);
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
        if (!self && scoreType(rule)==='kills') {
          if (attacker.team === 'blue') this.state.blueScore++;
          else this.state.redScore++;
          if(credited)this.arms?.credit(attacker.id,this.state.matchTimeLeft);
        }

        this.hardpoint?.refresh();
        if (this.state.matchState!=='playing'||(!isBlast && this.checkMatchVictory(rule))) return;

        victimMeta.reviveAt=now+fighterCfg.respawnTime*1000;
        this.clock.setTimeout(() => {
          if (this.state.matchState !== 'playing' || !this.state.players.has(victim.id)) return;
          const meta = this.getMeta(victim.id);
          if(meta.exited||!this.state.players.has(victim.id))return;
          if (this.arms && !this.arms.deploy(victim,meta,deadLife,this.state.matchTimeLeft)) return;
          victim.hp = fighterCfg.maxHp;
          victim.ap = meta.maxAp || 50;
          victim.alive = true;
          victim.motionFlags = 0;victim.castPose=0;
          meta.invulnUntil = Date.now() + Math.round(fighterCfg.invulnTime * 1000);
          meta.lastDamageAt = 0;
          meta.bound=meta.rollUntil=0;
          if (!this.arms) infantry.reset(meta);
          foot.respawn(victim,meta);
          meta.assistTimers.clear();

          if (victim.isBot) {
            this.botSim.respawnBot(victim.id, this.state.players);
            if (this.arms) this.applyStageBot(victim,meta);
            else this.resetBotArmor(victim);
          } else {
            const sp = this.getSpawnPos(victim.team,victim.id);
            victim.x = sp.x;
            victim.y = sp.y;
            victim.vx = 0;
            victim.vy = 0;
            this.broadcastPatch();
            this.broadcast('respawn', { epoch:meta.combat?.epoch, id: victim.id, x: sp.x, y: sp.y });
          }
          this.hardpoint?.refresh();
        }, Math.round(fighterCfg.respawnTime * 1000));
      } else if (!isBlast) {
        this.checkRoundElimination();
      }
    }
  }

  onAuth(client, options) {
    if(toyOnline&&!options.accountToken)return false;
    if(options.protocol!==PROTOCOL)throw new Error('游戏版本不一致，请刷新后再加入');
    if (!this.batch&&!this.canEnter()) throw new Error('ROOM_FULL');
    if (this.state.isPrivate && this.roomPassword && !options.visit && (this.clients.length > 0||this.state.players.size>0)) {
      if (!options.password) throw new Error('PASSWORD_REQUIRED');
      if (options.password !== this.roomPassword) throw new Error('WRONG_PASSWORD');
    }
    if(this.botMatch&&!options.accountToken)return false;
    if(options.provider==='account'&&!options.accountToken)return false;
    if(options.accountToken&&typeof options.accountToken!=='string')return false;
    if(typeof options.accountToken==='string'&&options.accountToken){
      return getSessionByToken(options.accountToken).then(session=>session&&(!options.uid||session.account.uid===options.uid)?
        {identity:identity(session),level:session.profile.level,avatarId:session.account.avatarId,avatarUrl:session.account.avatarUrl,tracer:canEquip(session.profile,itemId('tracers',session.profile.equippedTracer))?session.profile.equippedTracer:undefined,
         look:allowedLook(options.appearance??unpackAvatar(options.avatarId)?.look,session.profile),paints:equippedPaints(session.profile),
         levels:infantry.weaponLevels(session.profile),allowedGuns:new Set(Object.keys(WEAPONS_DB).filter(id=>canEquip(session.profile,itemId('weapon',id)))),
         visors:new Set(Object.values(catalog).filter(row=>row.type==='visors'&&canEquip(session.profile,row.id)).map(row=>row.key))}:false);
    }
    return {identity:identity(null),allowedGuns:new Set(Object.keys(WEAPONS_DB).filter(id=>canEquip({level:1},itemId('weapon',id))))};
  }

  onJoin(client, options,auth) {
    let grouped,slot;
    if(this.matchId)client.receiptId=this.matchId;
    if(this.batch){
      this.hardpoint?.refresh();
      if(this.hardpoint?.game.overtime)throw Error('加时仅限原连接恢复');
      grouped=claim(this,client,options,auth).team;
      if(this.state.players.has(client.sessionId)){
        const m=this.getMeta(client.sessionId);
        if(['arms_race','hardpoint'].includes(this.state.modeId))m.careerGuns??=new Set(auth.allowedGuns);
        m.allowedGuns=auth.allowedGuns;m.levels=auth.levels;m.gunPaints=auth.paints||{};
        if(this.hardpoint&&m.pendingSeat){
          m.pendingSeat=false;
          this.deployLate(this.state.players.get(client.sessionId));
        }else this.hardpoint?.connection(client.sessionId,true);
        return;
      }
    }else{
      if(!this.canEnter())throw Error('ROOM_FULL');
      slot=this.hotSeat();
      if(this.departures?.has(auth.identity.uid))throw Error("本局席位已释放");
      assertFree(auth.identity.uid);
      grouped=this.state.isPrivate?privateTeam(this,options,auth,!this.state.players.size,this.state.teamSize):admit(this,auth,options.partyKey);
      bind(this,client,auth);
      if(slot){
        if(!auth.identity.guest&&!this.departures?.has(auth.identity.uid))this.participants?.set(client.sessionId,auth.identity.uid);
        grouped=slot.team;
        if(slot.bot){
          const id=slot.bot.id;
          this.state.players.delete(id);
          this.botSim.bots.delete(id);
          this.playerMeta.delete(id);
        }
      }
      if(grouped&&this.waitingParty)client.waitingParty=this.waitingParty;
      if(grouped&&!this.state.isPrivate)arrived(this,auth.identity.uid);
    }
    if (!this.state.hostId || !this.state.players.has(this.state.hostId)) {
      this.state.hostId = client.sessionId;
    }
    const blueC = this.getTeamCount('blue');
    const redC = this.getTeamCount('red');
    const team = grouped || (blueC <= redC ? 'blue' : 'red');

    const p = new PlayerState();
    p.id = client.sessionId;
    p.name = auth.identity.name || String(options.name || '').trim().slice(0,14) || `玩家_${client.sessionId.slice(0, 4)}`;
    p.avatarId = typeof options.avatarId === 'string' && options.avatarId.trim()
      ? options.avatarId.trim().slice(0, 32)
      : 'vanguard';
    p.avatarUrl = typeof options.avatarUrl === 'string' && options.avatarUrl.length <= 350000
      ? options.avatarUrl.trim()
      : '';
    p.team = team;
    p.isBot = false;
    this.getMeta(p.id).gunPaints=auth?.paints||{};
    this.getMeta(p.id).guestAttachments=!!auth?.identity?.guest;
    this.getMeta(p.id).allowedGuns=auth?.allowedGuns;
    this.getMeta(p.id).meleeId=options.meleeId;
    if(['arms_race','hardpoint'].includes(this.state.modeId))this.getMeta(p.id).careerGuns??=new Set(auth?.allowedGuns);
    this.getMeta(p.id).levels=auth?.levels;
    const packed=unpackAvatar(p.avatarId);
    if(packed)p.avatarId=packed.avatar;
    if(!auth.identity.guest){p.level=auth.level||1;p.avatarId=auth.avatarId;p.avatarUrl=auth.avatarUrl}
    p.appearance = encodeRoomLook(auth?.look??allowedLook(options.appearance??packed?.look,null),auth?.visors?auth.visors.has(packed?.visor)?packed.visor:undefined:['cyan','crimson','violet','gold'].includes(packed?.visor)?packed.visor:undefined,auth?.tracer);
    p.x = team === 'blue' ? 120 : 2200;
    p.y = 520;
    this.state.players.set(client.sessionId, p);
    if(slot)this.deployLate(p);

    if (!this.batch&&!this.state.isPrivate && this.state.matchState === 'waiting') {
      if(this.botMatch){
        this.spawnBot('red',this.botLevel);
        this.startMatch(true);
      }else this.checkQuickMatchStart(true);
    }
  }

  deployBatch(){
    for(const s of this.batch.seats){
      if(this.state.players.has(s.sid))continue;
      const p=new PlayerState();
      Object.assign(p,{id:s.sid,team:s.team,name:s.name||'游客',isBot:false});
      this.state.players.set(p.id,p);this.getMeta(p.id);
    }
    for(const b of this.batch.roster)if(b.isBot)this.spawnBot(b.team,this.batch.bot||MATCHMAKING.botDifficulty);
    this.startMatch(false);
    if(this.state.modeId==='solo'&&!this.batch.ai){
      // 延迟加载但大厅连接仍然在线的玩家不算退出。
      const missing=this.batch.seats.filter(s=>s.forfeit);
      if(missing.length===1)this.forfeitSolo(missing[0].sid);
      else if(missing.length===2)this.endMatch('draw','双方均未连接');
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
    if(assembling(this)){this.cancelMatchTimer();return}
    if (this.state.isPrivate || this.state.matchState !== 'waiting') return;
    let blueH = 0, redH = 0;
    this.state.players.forEach(pl => { if (!pl.isBot) pl.team === 'blue' ? blueH++ : redH++; });
    // 等待期间有人离开后，避免两名剩余真人都在同一队。
    if (!this.squad && blueH + redH >= 2 && (!blueH || !redH)) {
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
    this.fields=[];this.floor=null;
    this.state.matchState = 'countdown';
    if (!this.state.countdownTimer) this.beginPlay();
  }

  beginPlay() {
    if(this.hardpoint&&this.state.matchState!=='countdown')return;
    if (this.state.modeId === 'arms_race' && !this.arms) {
      this.arms = new ArmsRace(this.state.matchTimeLeft);
      this.state.players.forEach(p => {
        const m=this.getMeta(p.id);
        this.arms.deploy(p,m,0,this.state.matchTimeLeft);
        if(p.isBot) this.applyStageBot(p,m);
        else {
          const client=this.clients.find(x=>x.sessionId===p.id);
          if(client) infantry.snapshot(client,m.combat,true);
        }
      });
    }
    const until = Date.now() + Math.round(GAMEPLAY_CONFIG.fighter.invulnTime * 1000);
    this.state.players.forEach(p => { const m=this.getMeta(p.id);m.invulnUntil=m.equipUntil=until; });
    this.state.matchState = 'playing';
    this.hardpoint?.start();
    this.arms?.sync(this);
  }

  startMatch(autoFillRemainingBots = false) {
    if (this.state.matchState !== 'waiting' || !bothTeamsPresent(this.state.players)) return;
    this.cancelMatchTimer();
    this.barrelCooldowns.clear();
    this.supplies = new Map();this.barrelHp = new Map();

    if (autoFillRemainingBots) {
      while (this.getTeamCount('blue') < this.state.teamSize) this.spawnBot('blue', this.botLevel??MATCHMAKING.botDifficulty);
      while (this.getTeamCount('red') < this.state.teamSize) this.spawnBot('red', this.botLevel??MATCHMAKING.botDifficulty);
    }

    deployed(this);startGame(this);
    this.state.resolvedMapId = resolveMapFromPool(this.state.modeId, this.state.mapId);
    if(this.state.modeId==='hardpoint'){
      this.hardpoint=new RoomHardpoint(this,getMapData(this.state.resolvedMapId));
      this.state.hardpoint=Object.assign(new PointState(),publicPoint(this.hardpoint.game));
    }
    this.weaponPoints=new WeaponPoints(getMapData(this.state.resolvedMapId),this.state.modeId);
    this.botSim.initForMatch(this.state.resolvedMapId, this.state.players);

    this.state.players.forEach(p => {
      const meta = this.getMeta(p.id);
      meta.invulnUntil = 0;
      meta.lastDamageAt = 0;
      meta.bound=meta.rollUntil=0;
      infantry.reset(meta);foot.respawn(p,meta);
      meta.assistTimers.clear();
      p.hp = GAMEPLAY_CONFIG.fighter.maxHp;
      p.alive = true;
      p.motionFlags = 0;p.castPose=0;
      if (p.isBot) return this.resetBotArmor(p);
      if(this.hardpoint&&this.batch&&!this.batch.seats.some(s=>s.sid===p.id&&s.online)){
        meta.pendingSeat=true;p.alive=false;return;
      }
      const sp = this.getSpawnPos(p.team,p.id);
      p.x = sp.x;
      p.y = sp.y;
      p.vx = 0;
      p.vy = 0;
      p.ap = meta.maxAp || 50;
    });

    this.beginCountdown(this.batch?0:GAMEPLAY_CONFIG.match.countdownSec);

    if(!this.batch&&!(this.hardpoint&&this.state.isPrivate))this.lock();
    this.broadcastPatch();
    this.broadcast('match_start', { matchId:this.matchId,mapId: this.state.resolvedMapId, modeId: this.state.modeId });

    if (this.gameTickTimer) this.gameTickTimer.clear();
    this.gameTickTimer = this.clock.setInterval(() => {
      if (this.state.matchState === 'countdown') {
        this.state.countdownTimer = Math.max(0, Number((this.state.countdownTimer - 0.1).toFixed(1)));
        if (this.state.countdownTimer <= 0) this.beginPlay();
      } else if (this.state.matchState === 'playing') {
        if(this.hardpoint){
          this.weaponPoints?.tick(this);
          return; // 热点只由模拟帧与人员事件驱动，不重复扣时
        }
        this.state.matchTimeLeft = Math.max(0, Number((this.state.matchTimeLeft - 0.1).toFixed(1)));
        this.weaponPoints?.tick(this);
        this.arms?.advance(this.state.matchTimeLeft);
        this.arms?.sync(this);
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

    if(winner==='draw'){this.state.blueScore++;this.state.redScore++}
    else if (winner === 'blue') this.state.blueScore++;
    else if (winner === 'red') this.state.redScore++;

    const rule = GAME_MODES[this.state.modeId];
    if (this.checkMatchVictory(rule)) return;

    this.broadcast('round_end', { winner, reason, blueScore: this.state.blueScore, redScore: this.state.redScore });

    this.clock.setTimeout(() => {
      if (this.state.matchState === 'ended') return;
      this.barrelCooldowns.clear();
      this.supplies = new Map();this.barrelHp = new Map();
      this.state.players.forEach(p => {
        const meta = this.getMeta(p.id);
        if(meta.exited)return;
        p.hp = GAMEPLAY_CONFIG.fighter.maxHp;
        p.ap = meta.maxAp || 50;
        p.alive = true;
        p.motionFlags = 0;p.castPose=0;
        meta.invulnUntil = 0;
        meta.lastDamageAt = 0;
        meta.bound=meta.rollUntil=0;
        infantry.reset(meta);foot.respawn(p,meta);
        meta.assistTimers.clear();
        if (!p.isBot) {
          const sp = this.getSpawnPos(p.team,p.id);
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
    this.hardpoint?.stop();
    this.arms?.finish();
    if(this.arms){
      for(const m of this.playerMeta.values())m.combat=null;
      this.weaponPoints=null;
      this.botSim.bots.clear();
    }
    if (this.gameTickTimer) { this.gameTickTimer.clear(); this.gameTickTimer = null; }
    this.broadcastPatch();
    const split={};
    this.state.players.forEach(p=>{
      if(p.isBot)return;
      const botKills=this.getMeta(p.id).botKills||0;
      split[p.id]={humanKills:Math.max(0,p.kills-botKills),botKills};
    });
    this.finalResult={winner,reason,...(this.hardpoint?{contributions:this.hardpoint.board(true),objective:{
      queueType:this.state.isPrivate?'private':this.batch?.ai||this.botMatch?'bot':'match',
      elapsedMs:this.hardpoint.game.at,overtimeMs:Math.max(0,this.hardpoint.game.at-this.hardpoint.game.regulation),
      code:this.hardpoint.game.result?.code??'aborted'}}:{}),forfeit:!!this.forfeit,playSeconds:Math.max(0,Math.floor((Date.now()-(this.period?.startedAt??Date.now()))/1000)),matchId:this.matchId,period:this.period,split,
      teamScore:{blue:this.state.blueScore,red:this.state.redScore}};
    finishGame(this,winner);settleSquads(this);complete(this);
    this.broadcast('match_ended',this.finalResult);
  }

  // 保留双方的最终记分行，结算走原有去重和私房隔离逻辑。
  forfeitSolo(id){
    const p=this.state.players.get(id);
    if(!p||p.isBot||this.state.modeId!=='solo'||this.batch?.ai||this.botMatch)return false;
    if(!['playing','round_end','countdown'].includes(this.state.matchState))return false;
    const opponent=[...this.state.players.values()].find(o=>o.team!==p.team&&!o.isBot);
    if(!opponent)return false;
    this.forfeit=true;
    this.endMatch(opponent.team,'对手退出比赛，判定获胜');
    return true;
  }

  onDispose(){this.clearGathering?.();this.hardpoint?.game.stop();this.arms?.finish();settleSquads(this)}
  onLeave(client,consented){return drop(this,client,consented)}
  depart(client,consented) {
    if(this.resultsClosed){release(this,client);return}
    if(this.matchId)leaveBattleSquad(this,client,consented);
    if(this.matchId)recordExit(this,client.sessionId,consented);
    this.hardpoint?.connection(client.sessionId,false);
    leaveWaitingSquad(this,client,consented);
    if(this.batch)return lostSeat(this,client);
    departed(this,client);
    const m=this.playerMeta.get(client.sessionId);
    if(m){m.input=null;m.jumpPending=false}
    release(this,client);
    if(this.forfeitSolo(client.sessionId))return;
    this.arms?.players.delete(client.sessionId);
    this.playerMeta.delete(client.sessionId);

    const leavingPlayer = this.state.players.get(client.sessionId);
    if(leavingPlayer)this.state.players.delete(client.sessionId);

    if (this.state.hostId === client.sessionId) {
      this.state.hostId = this.clients.find(c=>c!==client&&!c.following)?.sessionId || this.holds.keys().next().value || '';
    }
    if (leavingPlayer) {
      this.broadcast('player_left', { name: leavingPlayer.name, team: leavingPlayer.team });
    }

    if (
      leavingPlayer && !leavingPlayer.isBot && this.getTeamCount(leavingPlayer.team) === 0 &&
      (this.state.matchState === 'countdown' || this.state.matchState === 'playing' || this.state.matchState === 'round_end')
    ) {
      const winner = leavingPlayer.team === 'blue' ? 'red' : 'blue';
      this.forfeit=true;
      this.endMatch(winner, `对手 (${leavingPlayer.name}) 已离场，判定本方获胜`);
      return;
    }

    if (!this.state.isPrivate && this.state.matchState === 'waiting') {
      this.checkQuickMatchStart(false);
    }
  }
}