import {PROTOCOL} from '../js/shared/version.js';
// 项目根目录运行 node tests/modes.mjs。使用真实房间逻辑，替换网络和时钟。
import assert from 'node:assert/strict';
import { MatchRoom } from '../server/rooms/MatchRoom.js';
import { GAME_MODES, MATCHMAKING, getMapPool, matchResult, roundResult, resolveMapFromPool } from '../js/config/modes.js';
import { GAMEPLAY_CONFIG as cfg } from '../js/config/gameplay.js';

function make(options = {}) {
  const r = Object.create(MatchRoom.prototype);
  const schedule = (fn, ms) => ({ fn, ms, clear() { this.stopped = true; } });
  Object.assign(r, {
    clients: [], handlers: {}, sent: [], setState(s) { this.state = s; },
    setPatchRate() {}, setSimulationInterval() {}, broadcastPatch() {}, lock() {},
    broadcast(name, payload) { this.sent.push({ name, payload }); },
    onMessage(name, handler) { this.handlers[name] = handler; },
    clock: { setInterval: schedule, setTimeout(fn, ms) { r.next = schedule(fn, ms); } }
  });
  r.onCreate(options);
  r.join = sessionId => {
    const client = { sessionId };
    r.onJoin(client, {},r.onAuth(client, {protocol:PROTOCOL}));
    r.clients.push(client);
    return client;
  };
  return r;
}
const {tdm, solo, elimination, practice} = GAME_MODES;
for (const mode of [tdm, solo, elimination]) {
  assert(!getMapPool(mode).includes('range_practice'));
  for (const id of mode.mapPool) assert.equal(resolveMapFromPool(mode.id,id),id);
  assert(mode.mapPool.includes(resolveMapFromPool(mode.id,'random')));
  const room = make({modeId:mode.id});
  assert.equal(room.maxClients, mode.teamSize*2);
  assert.equal(room.state.matchTimeLeft,mode.timeLimitSec);
}
assert.equal(resolveMapFromPool('practice','random'),'range_practice');
assert.throws(()=>make({modeId:'practice'}),/INVALID_MODE/);
assert.throws(()=>make({modeId:'invalid'}),/INVALID_MODE/);
assert.equal(make({modeId:'hardpoint'}).maxClients,10);
// 在隔离房间单测击杀不触发热点判胜，完整路径见 hardpointRoom。
{
  const room=make({modeId:'tdm',isPrivate:true});
  const host=room.join('hp1'),peer=room.join('hp2');
  host.send=peer.send=()=>{};
  room.handlers.start_private(host);
  while(room.state.matchState==='countdown')room.gameTickTimer.fn();
  const a=room.state.players.get('hp1'),b=room.state.players.get('hp2');
  assert.notEqual(a.team,b.team);
  room.state.modeId='hardpoint';
  room.state[a.team+'Score']=49;
  a.kills=49;
  for(const blast of [false,true]){
    room.getMeta(b.id).invulnUntil=0;
    room.applyDamage(a,b,9999,'M4A1',false,1,blast,null,'m4a1');
    assert(!b.alive);
    assert.equal(room.state[a.team+'Score'],49);
    room.next.fn();
    assert(b.alive);
  }
  assert.equal(a.kills,51);
  room.state.matchTimeLeft=0;
  room.handleTimeUp();
  assert.equal(room.state.matchState,'playing');
}
assert.throws(()=>make({mapId:'range_practice'}),/INVALID_MAP/);
assert.equal(matchResult(practice,9999,0,0),null);
for(const rule of [tdm,GAME_MODES.arms_race]){
 assert.equal(rule.targetKills,50);
 const room=make({modeId:rule.id});
 let winner;
 room.endMatch=team=>{winner=team};
 Object.assign(room.state,{matchTimeLeft:20,blueScore:49,redScore:49});
 assert.equal(room.checkMatchVictory(rule),false);
 room.state.redScore++;
 assert.equal(room.checkMatchVictory(rule),true);
 assert.equal(winner,'red');
 assert.equal(matchResult(rule,25,12,50),null);
 assert.equal(matchResult(rule,49,49,1),null);
 assert.equal(matchResult(rule,50,49,1).winner,'blue');
 assert.equal(matchResult(rule,49,50,1).winner,'red');
 assert.equal(matchResult(rule,49,49,0).winner,'draw');
 assert.equal(matchResult(rule,11,12,0).winner,'red');
}
assert.equal(matchResult(tdm,12,13,0).winner,'red');
assert.equal(matchResult(tdm,12,12,0).winner,'draw');
assert.equal(roundResult(1,1,5),null);
assert.equal(roundResult(2,1,0).winner,'blue');
assert.equal(roundResult(0,0,10).winner,'draw');
assert.equal(roundResult(1,1,0).winner,'draw');

const r = make({fillBots:true,mapId:'twin_towers'});
r.join('a');
assert.equal(r.matchTimer,null);
const opponent = r.join('b');
const timer = r.matchTimer;
timer.fn();
assert.equal(r.state.waitCountdown, MATCHMAKING.fillDelaySec-1);
r.join('c');
assert(timer.stopped);
assert.equal(r.state.waitCountdown, MATCHMAKING.fillDelaySec);
r.onLeave(opponent);
assert.equal(r.getTeamCount('red'),1);
const tick = r.matchTimer;
for(let i=0;i<MATCHMAKING.fillDelaySec;i++) tick.fn();
assert.equal(r.state.matchState,'countdown');
assert.equal(r.state.resolvedMapId,'twin_towers');
assert.equal(r.state.players.size,10);
for (const p of r.state.players.values()) if (p.isBot) assert.equal(p.difficulty,MATCHMAKING.botDifficulty);
assert.throws(()=>r.join('late'),/ROOM_FULL/);
const wait = make();
wait.join('a');
wait.onLeave(wait.join('b'));
assert.equal(wait.matchTimer,null);
assert.equal(wait.state.waitCountdown,-1);

const full = make({fillBots:false});
for(let i=0;i<9;i++) full.join(String(i));
assert.equal(full.matchTimer,null);
assert.equal(full.state.matchState,'waiting');
full.join('last');
assert.equal(full.state.matchState,'countdown');
assert.equal([...full.state.players.values()].filter(p=>p.isBot).length,0);

const custom = make({isPrivate:true});
const host = custom.join('host');
custom.handlers.add_bot(host,{team:'blue'});
custom.handlers.start_private(host);
assert.equal(custom.state.matchState,'waiting');
custom.handlers.add_bot(host,{team:'red'});
custom.handlers.start_private(host);
assert.equal(custom.state.players.size,3);
assert.equal(custom.state.matchState,'countdown');

for (const mode of [solo,elimination]) {
  const game = make({modeId:mode.id,isPrivate:true});
  const h = game.join('host');
  game.join('other');
  game.handlers.start_private(h);
  for(let n=0;n<mode.targetWins;n++) {
    const seconds = n ? cfg.match.roundCountdownSec : cfg.match.countdownSec;
    assert.equal(game.state.countdownTimer,seconds);
    for(let i=0;i<seconds*10;i++) game.gameTickTimer.fn();
    assert.equal(game.state.matchState,'playing');
    assert.equal(game.state.matchTimeLeft,mode.timeLimitSec);
    game.state.players.get('other').alive=false;
    game.checkRoundElimination();
    if(n+1<mode.targetWins) {
      assert.equal(game.state.matchState,'round_end');
      assert.equal(game.next.ms, cfg.match.roundEndDelaySec*1000);
      game.next.fn();
    }
  }
  assert.equal(game.state.matchState,'ended');
  assert.equal(game.sent.at(-1).payload.teamScore.blue,mode.targetWins);
}
for(const mode of [solo,elimination]){
 const g=make({modeId:mode.id,isPrivate:true});
 g.join('x');g.join('y');g.startMatch();
 g.state.matchState='playing';g.state.blueScore=g.state.redScore=mode.targetWins-1;
 g.finishRound('draw','平局');
 assert.equal(g.state.blueScore,mode.targetWins);assert.equal(g.state.redScore,mode.targetWins);
 assert.equal(g.sent.at(-1).payload.winner,'draw');
}
const duel=make({modeId:'solo',fillBots:false});
duel.join('a');
const b=duel.join('b');
assert.equal(duel.state.matchState,'countdown');
b.abandoned=true;duel.onLeave(b);
assert.equal(duel.sent.at(-1).payload.winner,'blue');
console.log('PASS modes, map pools, countdown, matchmaking, private rooms and settlement');

// 验证修改单一模式配置即可影响实际房间，测试结束恢复内存值。
const saved = {...elimination};
const savedMatch = {...cfg.match};
try {
  Object.assign(elimination,{teamSize:2,timeLimitSec:17,targetWins:1,mapPool:['port_s']});
  cfg.match.countdownSec=0;
  assert.throws(()=>make({modeId:'elimination',mapId:'twin_towers'}),/INVALID_MAP/);
  const small = make({modeId:'elimination',fillBots:false});
  for(let i=0;i<4;i++) small.join('player'+i);
  assert.equal(small.state.matchState,'playing');
  assert.equal(small.state.matchTimeLeft,17);
  assert.equal(small.state.resolvedMapId,'port_s');
  small.state.players.get('player1').alive=false;
  for(let i=0;i<170;i++) small.gameTickTimer.fn();
  assert.equal(small.state.matchState,'ended');
  assert.equal(small.sent.at(-1).payload.winner,'blue');
} finally {
  Object.assign(elimination,saved);
  Object.assign(cfg.match,savedMatch);
}
console.log('PASS overridden mode and timer settings');

{
 const r=make({modeId:'tdm'}),c=r.join('thrower');
 r.state.matchState='playing';r.state.players.get(c.sessionId).alive=true;
 r.handlers.set_loadout(c,{throwableId:'smoke'});
 const g={angle:0,x:20,y:30,vx:3,vy:0,launchId:1,kind:'fire'};
 r.handlers.grenade(c,g);
 r.handlers.set_loadout(c,{throwableId:'flash'});
 assert(!r.handlers.blast);
 const {simulate}=await import('../server/game/footSimulation.js');
 for(let i=0;i<18;i++)simulate(r,.1,Date.now());

 r.handlers.grenade(c,{...g,launchId:2});
 assert.deepEqual(r.fields.map(z=>z.kind),['smoke']);
 assert.equal(r.floor.grenades.length,0);
 c.send=(name,zones)=>{if(name==='restore_progress')return assert.equal(zones.launch,1);if(name==='combat_state')return assert.equal(zones.kit.throwableId,'smoke');assert.equal(name,'active_fields');assert.equal(zones[0].kind,'smoke')};
 r.handlers.resume_fields(c);
}

{
 const r=make({modeId:'tdm'}),owner=r.join('host'),foe=r.join('target');
 const p=r.state.players.get('host'),q=r.state.players.get('target');
 r.state.matchState='playing';
 Object.assign(p,{alive:true,team:'blue',x:100,y:100,stance:'stand'});
 Object.assign(q,{alive:true,team:'red',x:240,y:100,stance:'stand'});
 r.handlers.set_loadout(owner,{throwableId:'trap',gadgetId:'shield'});
 r.handlers.use_gadget(owner,{facing:1});
 const m=r.getMeta('host');
 assert.equal(r.fields.length,0);
 const {advance}=await import('../server/game/infantry.js');
 advance(r,owner,p,m,m.combat.cast);
 r.handlers.set_loadout(foe,{primaryId:'m4a1'});
 r.handlers.shoot(foe,{weaponId:'m4a1',launchId:1,x:240,y:100,angle:3});
 const z=r.fields[0];assert.equal(z.kind,'shield');
 const {simulate}=await import('../server/game/footSimulation.js');
 simulate(r,.1,Date.now());assert(z.hp<z.maxHp);
 p.motionFlags=1;const g={angle:0,x:253,y:146,vx:0,vy:0,launchId:1};
 r.handlers.grenade(owner,g);
 assert.equal(r.fields[1].x,p.x+13);assert(!r.sent.some(e=>e.name==='grenade'));
 p.x=q.x=100;r.checkDevices();r.checkDevices();
 assert.equal(r.fields.length,2);assert.equal(r.fields[1].caught,q.id);
 r.handlers.sync(foe,{x:365,y:85,stance:'crouch'});
 assert.equal(q.x,100);assert.equal(q.stance,'stand');
 assert.equal(r.sent.filter(x=>x.name==='device_trigger').length,1);
}

// 仅在测试进程开放隐藏模式，直接验证房间计时、死亡去重与 TDM 终局。
const armsMode=GAME_MODES.arms_race;
assert.equal(armsMode.enabled,true);
assert.deepEqual(getMapPool(armsMode),getMapPool(tdm));
assert.equal(matchResult(armsMode,12,12,0).winner,'draw');
{
  const room=make({modeId:armsMode.id,isPrivate:true});
  const h=room.join('ar1'), other=room.join('ar2');
  h.send=other.send=()=>{};
  room.handlers.start_private(h);
  assert(!room.arms);
  while(room.state.matchState==='countdown')room.gameTickTimer.fn();
  const a=room.state.players.get('ar1'),b=room.state.players.get('ar2');
  const stage=room.arms.players.get(a.id);
  assert(!stage.pending);assert.equal(stage.assignedStage,1);assert.equal(stage.life,1);
  for(let i=0;i<500;i++)room.gameTickTimer.fn();
  assert.equal(room.arms.globalStage,2);
  const hit=()=>room.applyDamage(a,b,9999,'M4A1',false,1,false,null,'m4a1');
  for(let i=0;i<3;i++){
    room.getMeta(b.id).invulnUntil=0;hit();hit();
    const callback=room.next.fn;callback();callback();
    assert.equal(room.arms.players.get(b.id).life,2+i);
  }
  assert.equal(stage.personal,3);assert.equal(stage.progress,0);
  assert.equal(room.state.blueScore+room.state.redScore,3);
  room.state[a.team+'Score']=armsMode.targetKills-1;
  room.getMeta(b.id).invulnUntil=0;hit();
  assert.equal(room.state.matchState,'ended');assert.equal(room.arms.players.size,0);
}
