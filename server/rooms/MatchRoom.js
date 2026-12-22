import colyseus from 'colyseus';
import { Schema, MapSchema, defineTypes } from '@colyseus/schema';

const { Room } = colyseus;

const MODE_MAP_POOLS = {
  tdm: ['port_s', 'twin_towers','maginot_s','maginot_m','memory_forest'],
  elimination: ['port_s', 'twin_towers','maginot_s','maginot_m','memory_forest'],
  solo: ['port_s', 'twin_towers','maginot_s','maginot_m','memory_forest']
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
    this.matchState = 'waiting'; // 'waiting' | 'countdown' | 'playing' | 'round_end' | 'ended'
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
    this.uidToSession = new Map();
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
    
    // 房间管理消息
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

    // 状态与高频互动同步消息
    this.onMessage('sync', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !p.alive) return;
      Object.assign(p, data);
    });

    this.onMessage('ping', (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof data?.lastPing === 'number') {
        p.ping = Math.max(0, Math.min(999, Math.round(data.lastPing)));
      }
      client.send('pong', { t: data?.t || 0 });
    });

    this.onMessage('bot_sync', (client, data) => {
      if (client.sessionId !== this.state.hostId) return;
      const b = this.state.players.get(data.id);
      if (!b || !b.isBot || !b.alive) return;
      b.x = data.x; b.y = data.y; b.vx = data.vx; b.vy = data.vy;
      b.aimAngle = data.aimAngle; b.stance = data.stance;
      b.weaponIdx = data.weaponIdx; b.primaryId = data.primaryId;
    });

    this.onMessage('shoot', (client, data) => {
      const senderId = data.botId && client.sessionId === this.state.hostId ? data.botId : client.sessionId;
      this.broadcast('shoot', { senderId, ...data }, { except: client });
    });

    // 新增：手雷投掷同步
    this.onMessage('grenade', (client, data) => {
      const senderId = data.botId && client.sessionId === this.state.hostId ? data.botId : client.sessionId;
      this.broadcast('grenade', { senderId, ...data }, { except: client });
    });

    // 新增：互动门开关同步
    this.onMessage('door_toggle', (client, data) => {
      this.broadcast('door_toggle', { doorIdx: data.doorIdx, isOpen: !!data.isOpen }, { except: client });
    });

    // 命中与击杀结算
    this.onMessage('hit', (client, data) => {
      if (this.state.matchState !== 'playing') return;
      const attackerId = data.attackerId && client.sessionId === this.state.hostId ? data.attackerId : client.sessionId;
      const attacker = this.state.players.get(attackerId);
      const victim = this.state.players.get(data.targetId);
      if (!attacker || !victim || !victim.alive || attacker.team === victim.team) return;

      const baseDmg = Math.max(0, Math.min(150, Number(data.dmg) || 0));
      const isHeadshot = !!data.isHeadshot;
      const apDmgMult = Number(data.apDmgMult) || 1.0;

      // 爆头 1.5 倍伤害；非爆头且有护甲时，护甲吸收 40% 伤害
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
          weapon: data.weapon || '步枪', isHeadshot: !!data.isHeadshot,
          dmg: Math.round(hpLoss),
          killerHp: Math.max(0, Math.ceil(attacker.hp)),
          killerAp: Math.max(0, Math.ceil(attacker.ap))
        });

        if (!rule.isRoundBased) {
          // TDM：加分并检查是否达成目标击杀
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
            victim.hp = 100; victim.ap = 50; victim.alive = true;
            this.broadcast('respawn', { id: victim.id });
          }, 4500);
        } else {
          // 歼灭 / SOLO：检查是否有一方全灭
          this.checkRoundElimination();
        }
      }
    });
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

    // 同账号防重入：如果该 uid 已有旧连接（僵尸连接或重复点击），先踢掉并清理旧角色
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

    const rule = MODE_RULES[this.state.modeId] || MODE_RULES.tdm;
    this.state.matchState = 'countdown';
    this.state.countdownTimer = 3.0;
    this.state.matchTimeLeft = rule.timeSec;

    this.lock();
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
        p.hp = 100; p.ap = 50; p.alive = true;
      });
      this.state.matchState = 'countdown';
      this.state.countdownTimer = 3.0;
      this.state.matchTimeLeft = rule.timeSec;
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