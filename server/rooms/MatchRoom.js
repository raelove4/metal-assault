import colyseus from 'colyseus';
import { Schema, MapSchema, defineTypes } from '@colyseus/schema';
import { BotSimulation } from '../game/botSim.js';
import { getMapData } from '../config/maps.js';

const { Room } = colyseus;

const MODE_MAP_POOLS = {
  tdm: ['port_s', 'twin_towers', 'maginot_s', 'maginot_m', 'memory_forest'],
  elimination: ['port_s', 'twin_towers', 'maginot_s', 'maginot_m', 'memory_forest'],
  solo: ['port_s', 'twin_towers', 'maginot_s', 'maginot_m', 'memory_forest']
};

const MODE_RULES = {
  tdm: { isRoundBased: false, targetScore: 25, timeSec: 300 },
  elimination: { isRoundBased: true, targetScore: 4, timeSec: 90 },
  solo: { isRoundBased: true, targetScore: 5, timeSec: 60 }
};

class PlayerState extends Schema {
  constructor() {
    super();
    this.id = '';
    this.name = '战术兵';
    this.avatarId = 'vanguard';
    this.avatarUrl = '';
    this.team = 'blue';
    this.isBot = false;
    this.difficulty = 'normal';
    this.ping = 0;
    this.x = 100; this.y = 500; this.vx = 0; this.vy = 0;
    this.aimAngle = 0; this.stance = 'stand';
    this.weaponIdx = 0; this.primaryId = 'm4a1';
    this.hp = 100; this.ap = 50; this.alive = true;
    this.kills = 0; this.deaths = 0;
  }
}
defineTypes(PlayerState, {
  id: 'string', name: 'string', avatarId: 'string', avatarUrl: 'string',
  team: 'string', isBot: 'boolean', difficulty: 'string',
  x: 'number', y: 'number', vx: 'number', vy: 'number',
  aimAngle: 'number', stance: 'string', weaponIdx: 'number', primaryId: 'string',
  hp: 'number', ap: 'number', alive: 'boolean', kills: 'number', deaths: 'number', ping: 'number'
});

class MatchState extends Schema {
  constructor() {
    super();
    this.modeId = 'tdm';
    this.mapId = 'random';
    this.resolvedMapId = 'port_s';
    this.isPrivate = false;
    this.fillBots = true;
    this.hasPassword = false;
    this.hostId = '';
    this.teamSize = 5;
    this.matchState = 'waiting';
    this.waitCountdown = -1;
    this.countdownTimer = 3.0;
    this.matchTimeLeft = 300;
    this.blueScore = 0;
    this.redScore = 0;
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
  players: { map: PlayerState }
});

export class MatchRoom extends Room {
  onCreate(options) {
    this.setState(new MatchState());
    this.setPatchRate(50);
    this.uidToSession = new Map();
    this.playerMeta = new Map();
    this.botSim = new BotSimulation();

    this.state.modeId = options.modeId || 'tdm';
    this.state.mapId = options.mapId || 'random';
    this.state.isPrivate = !!options.isPrivate;
    this.state.fillBots = options.fillBots !== false;
    this.state.teamSize = this.state.modeId === 'solo' ? 1 : 5;
    this.maxClients = this.state.teamSize * 2;

    this.roomPassword = (options.password || '').trim();
    this.state.hasPassword = this.roomPassword.length > 0;
    this.botSeq = 1;
    this.matchTimer = null;
    this.gameTickTimer = null;

    this.setSimulationInterval((deltaTime) => {
      if (this.state.matchState !== 'playing') return;
      const dt = Math.min(0.1, deltaTime / 1000);
      this.botSim.step(dt, this.state.matchState, this.state.players, this.state.modeId, {
        onShoot: (botId, x, y, angle, weaponId) => {
          this.broadcast('shoot', { senderId: botId, x, y, angle, weaponId });
        },
        onHit: (attacker, victim, dmg, weaponShort, isHeadshot, apDmgMult) => {
          this.applyDamage(attacker, victim, dmg, weaponShort, isHeadshot, apDmgMult);
        }
      });
    }, 33);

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
      if (this.state.players.size < 2) return;
      this.startMatch(false);
    });

    this.onMessage('set_loadout', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !data) return;
      const maxAp = Math.max(25, Math.min(100, Math.round(Number(data.maxAp) || 50)));
      const meta = this.getMeta(client.sessionId);
      meta.maxAp = maxAp;
      // 仅在开局倒计时或刚复活无敌期内同步满护甲，避免切配装刷护甲
      if (this.state.matchState === 'countdown' || Date.now() < meta.invulnUntil) {
        p.ap = maxAp;
      }
    });

    this.onMessage('sync', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !p.alive || !data) return;
      if (typeof data.x === 'number') p.x = data.x;
      if (typeof data.y === 'number') p.y = data.y;
      if (typeof data.vx === 'number') p.vx = data.vx;
      if (typeof data.vy === 'number') p.vy = data.vy;
      if (typeof data.aimAngle === 'number') p.aimAngle = data.aimAngle;
      if (typeof data.stance === 'string') p.stance = data.stance;
      if (typeof data.weaponIdx === 'number') p.weaponIdx = data.weaponIdx;
      if (typeof data.primaryId === 'string') p.primaryId = data.primaryId;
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

      // 拦截战斗中在途的被动自愈小额回血包，防止与受击扣血交错抖动
      const isPassiveRegen = hpAdd > 0 && hpAdd <= 5 && apAdd === 0;
      if (isPassiveRegen && Date.now() - meta.lastDamageAt < 3800) return;

      if (hpAdd > 0) p.hp = Math.min(maxHp, Number((p.hp + hpAdd).toFixed(1)));
      if (apAdd > 0) p.ap = Math.min(maxAp, Number((p.ap + apAdd).toFixed(1)));

      // 急救针 / 护甲板 / 补给箱立即下发状态，降低高延迟下的血条反馈延迟
      if (hpAdd >= 10 || apAdd >= 10) {
        this.broadcastPatch();
      }
    });

    this.onMessage('ping', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof data?.lastPing === 'number') {
        p.ping = Math.max(0, Math.min(999, Math.round(data.lastPing)));
      }
      client.send('pong', { t: data?.t || 0 });
    });

    this.onMessage('shoot', (client, data) => {
      this.broadcast('shoot', { senderId: client.sessionId, ...data }, { except: client });
    });

    this.onMessage('grenade', (client, data) => {
      this.broadcast('grenade', { senderId: client.sessionId, ...data }, { except: client });
    });

    this.onMessage('door_toggle', (client, data) => {
      this.broadcast('door_toggle', { doorIdx: data.doorIdx, isOpen: !!data.isOpen }, { except: client });
    });

    this.onMessage('hit', (client, data) => {
      if (this.state.matchState !== 'playing') return;
      const attacker = this.state.players.get(client.sessionId);
      const victim = this.state.players.get(data.targetId);
      if (!attacker || !victim) return;
      this.applyDamage(
        attacker,
        victim,
        Math.max(0, Math.min(150, Number(data.dmg) || 0)),
        data.weapon || '步枪',
        !!data.isHeadshot,
        Number(data.apDmgMult) || 1.0
      );
    });
  }

  getMeta(id) {
    let meta = this.playerMeta.get(id);
    if (!meta) {
      meta = { invulnUntil: 0, lastDamageAt: 0, maxAp: 50 };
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

  applyDamage(attacker, victim, baseDmg, weaponShort, isHeadshot, apDmgMult = 1.0) {
    if (this.state.matchState !== 'playing') return;
    if (!attacker || !victim || !victim.alive || attacker.team === victim.team) return;

    const victimMeta = this.getMeta(victim.id);
    if (Date.now() < victimMeta.invulnUntil) return;
    victimMeta.lastDamageAt = Date.now();

    const rawDmg = isHeadshot ? baseDmg * 1.5 : baseDmg;
    let hpLoss = rawDmg;
    if (!isHeadshot && victim.ap > 0) {
      const absorb = Math.min(victim.ap, rawDmg * 0.4);
      victim.ap = Math.max(0, Number((victim.ap - absorb * apDmgMult).toFixed(1)));
      hpLoss = rawDmg - absorb;
    }

    victim.hp = Math.max(0, Number((victim.hp - hpLoss).toFixed(1)));

    if (victim.hp <= 0) {
      victim.alive = false;
      victim.deaths++;
      attacker.kills++;

      const rule = MODE_RULES[this.state.modeId] || MODE_RULES.tdm;
      this.broadcast('kill', {
        killerId: attacker.id, killerName: attacker.name, killerTeam: attacker.team,
        victimId: victim.id, victimName: victim.name, victimTeam: victim.team,
        weapon: weaponShort || '步枪', isHeadshot: !!isHeadshot,
        dmg: Math.round(hpLoss),
        killerHp: Math.max(0, Math.ceil(attacker.hp)),
        killerAp: Math.max(0, Math.ceil(attacker.ap))
      });

      if (!rule.isRoundBased) {
        if (attacker.team === 'blue') this.state.blueScore++;
        else this.state.redScore++;

        if (this.state.blueScore >= rule.targetScore) {
          this.endMatch('blue', `蓝队率先达成 ${rule.targetScore} 次击杀`);
          return;
        }
        if (this.state.redScore >= rule.targetScore) {
          this.endMatch('red', `红队率先达成 ${rule.targetScore} 次击杀`);
          return;
        }

        this.clock.setTimeout(() => {
          if (this.state.matchState !== 'playing' || !this.state.players.has(victim.id)) return;
          const meta = this.getMeta(victim.id);
          victim.hp = 100;
          victim.ap = meta.maxAp || 50;
          victim.alive = true;
          meta.invulnUntil = Date.now() + 1500;
          meta.lastDamageAt = 0;

          if (victim.isBot) {
            this.botSim.respawnBot(victim.id, this.state.players);
          } else {
            const sp = this.getSpawnPos(victim.team);
            victim.x = sp.x;
            victim.y = sp.y;
            victim.vx = 0;
            victim.vy = 0;
            this.broadcastPatch();
            this.broadcast('respawn', { id: victim.id, x: sp.x, y: sp.y });
          }
        }, 4500);
      } else {
        this.checkRoundElimination();
      }
    }
  }

  onAuth(client, options) {
    if (this.state.isPrivate && this.roomPassword && this.clients.length > 0) {
      if (!options.password) throw new Error('PASSWORD_REQUIRED');
      if (options.password !== this.roomPassword) throw new Error('WRONG_PASSWORD');
    }
    return true;
  }

  onJoin(client, options) {
    const uid = typeof options.uid === 'string' ? options.uid.trim() : '';
    if (uid && this.uidToSession.has(uid)) {
      const oldSid = this.uidToSession.get(uid);
      if (oldSid && oldSid !== client.sessionId) {
        this.state.players.delete(oldSid);
        const oldClient = this.clients.find(c => c.sessionId === oldSid);
        if (oldClient) {
          try { oldClient.leave(4000, 'DUPLICATE_UID'); } catch {}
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
    let blueH = 0, redH = 0;
    this.state.players.forEach(pl => { if (!pl.isBot) pl.team === 'blue' ? blueH++ : redH++; });
    if (blueH + redH >= this.maxClients) { this.startMatch(false); return; }
    if (!this.state.fillBots) { this.cancelMatchTimer(); return; }

    if (blueH >= 1 && redH >= 1) {
      if (resetOnJoin || !this.matchTimer) this.state.waitCountdown = 8;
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

  startMatch(autoFillRemainingBots = false) {
    this.cancelMatchTimer();
    if (autoFillRemainingBots) {
      while (this.getTeamCount('blue') < this.state.teamSize) this.spawnBot('blue', 'veteran');
      while (this.getTeamCount('red') < this.state.teamSize) this.spawnBot('red', 'veteran');
    }

    const pool = MODE_MAP_POOLS[this.state.modeId] || ['port_s'];
    this.state.resolvedMapId = (this.state.mapId !== 'random' && pool.includes(this.state.mapId))
      ? this.state.mapId
      : pool[Math.floor(Math.random() * pool.length)];

    this.botSim.initForMatch(this.state.resolvedMapId, this.state.players);

    this.state.players.forEach(p => {
      if (p.isBot) return;
      const meta = this.getMeta(p.id);
      const sp = this.getSpawnPos(p.team);
      p.x = sp.x;
      p.y = sp.y;
      p.vx = 0;
      p.vy = 0;
      p.hp = 100;
      p.ap = meta.maxAp || 50;
      p.alive = true;
      meta.invulnUntil = Date.now() + 4500;
      meta.lastDamageAt = 0;
    });

    const rule = MODE_RULES[this.state.modeId] || MODE_RULES.tdm;
    this.state.matchState = 'countdown';
    this.state.countdownTimer = 3.0;
    this.state.matchTimeLeft = rule.timeSec;

    this.lock();
    this.broadcastPatch();
    this.broadcast('match_start', { mapId: this.state.resolvedMapId, modeId: this.state.modeId });

    if (this.gameTickTimer) this.gameTickTimer.clear();
    this.gameTickTimer = this.clock.setInterval(() => {
      if (this.state.matchState === 'countdown') {
        this.state.countdownTimer = Math.max(0, Number((this.state.countdownTimer - 0.1).toFixed(1)));
        if (this.state.countdownTimer <= 0) this.state.matchState = 'playing';
      } else if (this.state.matchState === 'playing') {
        this.state.matchTimeLeft = Math.max(0, Number((this.state.matchTimeLeft - 0.1).toFixed(1)));
        if (this.state.matchTimeLeft <= 0) this.handleTimeUp();
      }
    }, 100);
  }

  handleTimeUp() {
    const rule = MODE_RULES[this.state.modeId] || MODE_RULES.tdm;
    if (!rule.isRoundBased) {
      if (this.state.blueScore > this.state.redScore) this.endMatch('blue', '时间结束，蓝队击杀数领先');
      else if (this.state.redScore > this.state.blueScore) this.endMatch('red', '时间结束，红队击杀数领先');
      else this.endMatch('draw', '时间结束，双方击杀数持平');
    } else {
      const bAlive = this.getAliveCount('blue');
      const rAlive = this.getAliveCount('red');
      if (bAlive > rAlive) this.finishRound('blue', '回合时间结束，蓝队存活人数占优');
      else if (rAlive > bAlive) this.finishRound('red', '回合时间结束，红队存活人数占优');
      else this.finishRound('draw', '回合时间结束，双方平局');
    }
  }

  checkRoundElimination() {
    if (this.state.matchState !== 'playing') return;
    const bAlive = this.getAliveCount('blue');
    const rAlive = this.getAliveCount('red');
    if (bAlive === 0 && rAlive === 0) this.finishRound('draw', '双方同归于尽，本回合平局');
    else if (bAlive === 0) this.finishRound('red', '红队全歼对手，赢得本回合');
    else if (rAlive === 0) this.finishRound('blue', '蓝队全歼对手，赢得本回合');
  }

  finishRound(winner, reason) {
    if (this.state.matchState !== 'playing') return;
    this.state.matchState = 'round_end';

    if (winner === 'blue') this.state.blueScore++;
    else if (winner === 'red') this.state.redScore++;

    const rule = MODE_RULES[this.state.modeId] || MODE_RULES.elimination;
    if (this.state.blueScore >= rule.targetScore) {
      this.endMatch('blue', `蓝队率先赢得 ${rule.targetScore} 个回合`);
      return;
    }
    if (this.state.redScore >= rule.targetScore) {
      this.endMatch('red', `红队率先赢得 ${rule.targetScore} 个回合`);
      return;
    }

    this.broadcast('round_end', { winner, reason, blueScore: this.state.blueScore, redScore: this.state.redScore });

    this.clock.setTimeout(() => {
      if (this.state.matchState === 'ended') return;
      this.state.players.forEach(p => {
        const meta = this.getMeta(p.id);
        p.hp = 100;
        p.ap = meta.maxAp || 50;
        p.alive = true;
        meta.invulnUntil = Date.now() + 4500;
        meta.lastDamageAt = 0;
        if (!p.isBot) {
          const sp = this.getSpawnPos(p.team);
          p.x = sp.x;
          p.y = sp.y;
          p.vx = 0;
          p.vy = 0;
        }
      });
      this.botSim.respawnAllBots(this.state.players);
      this.state.matchState = 'countdown';
      this.state.countdownTimer = 3.0;
      this.state.matchTimeLeft = rule.timeSec;
      this.broadcastPatch();
      this.broadcast('round_start', { blueScore: this.state.blueScore, redScore: this.state.redScore });
    }, 2500);
  }

  endMatch(winner, reason) {
    if (this.state.matchState === 'ended') return;
    this.state.matchState = 'ended';
    if (this.gameTickTimer) { this.gameTickTimer.clear(); this.gameTickTimer = null; }
    this.broadcast('match_ended', { winner, reason });
  }

  onLeave(client) {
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
      this.state.modeId === 'solo' &&
      leavingPlayer && !leavingPlayer.isBot &&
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