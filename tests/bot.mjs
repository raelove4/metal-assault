// 项目根目录运行 node tests/bot.mjs。无需启动房间或浏览器。
import assert from 'node:assert/strict';
import { BotSimulation } from '../server/game/botSim.js';
import { decideBot, resetBotAI } from '../js/shared/botAI.js';
import { BOT_CONFIG, getBotDifficulty } from '../js/config/botConfig.js';

const sim = new BotSimulation();
const players = new Map([['b', {id:'b', team:'blue', isBot:true, alive:true, hp:100}]]);
sim.initForMatch('port_s', players);
const bot = sim.bots.get('b');
const ladder = sim.map.ladders[0];
const center = ladder.x + ladder.w / 2;
const enemy = {id:'r', team:'red', alive:true, isBot:false, x:1100, cx:1113, cy:560};
const ctx = {matchState:'playing', currentModeId:'elimination', fighters:[bot, enemy]};
const blocked = (x, y) => ({x,y});
const clear = (x,y,a,d) => ({x:x+d*Math.cos(a), y:y+d*Math.sin(a)});
function setup(feet) {
  Object.assign(bot, {alive:true, hp:100, x:center-bot.w/2, y:feet-bot.h, onGround:true,
    onLadder:false, vx:0, vy:0, dropThroughTimer:0, difficulty:'veteran'});
  resetBotAI(bot);
  Object.assign(bot, {aiStyle:'steady', aiNoLosTimer:6});
  ctx.fighters = [bot,enemy];
}
assert.equal(getBotDifficulty('unknown'), BOT_CONFIG.difficulty.normal);
for (const hz of [30,60,144]) {
  const tick = () => decideBot(bot, 1/hz, ctx, sim.map, blocked);
  setup(sim.map.groundY);
  enemy.cy = 378;
  assert(tick().up);
  for (let i=0; i<2*hz; i++) sim.stepPhysics(bot, 1/hz, tick());
  assert(bot.onGround && !bot.onLadder && bot.y+bot.h === ladder.y, '上梯后应站稳');
  setup(ladder.y);
  enemy.cy = 562;
  const first = tick();
  assert(first.down && !first.jump);
  sim.stepPhysics(bot, 1/hz, first);
  for (let i=1; i<1.5*hz; i++) sim.stepPhysics(bot, 1/hz, tick());
  assert(bot.onGround && !bot.onLadder && bot.y+bot.h === sim.map.groundY, '下梯后应落地');

  setup(sim.map.groundY);
  enemy.cy = 378;
  for (let i=0; i<0.75*hz; i++) tick(); // 固定坐标，模拟受阻
  assert.equal(bot.aiBlacklistedLadder, ladder);
  assert(bot.aiEscapeTimer > 0 && bot.aiGoal.type !== 'hunt');
}
setup(sim.map.groundY);
const think = () => decideBot(bot, 1/30, ctx, sim.map, blocked);
ctx.fighters.push({id:'mate',team:'blue',alive:true,isBot:true,aiTargetLadder:ladder,
  cx:center,cy:490,y:471,h:46});
think();
assert.equal(bot.aiApproachLadder, sim.map.ladders[1]);
setup(sim.map.groundY);
bot.aiOccupiedLadder = ladder;
bot.aiLadderStayTimer = BOT_CONFIG.ladder.maxStay - 0.01;
bot.onLadder = true;
assert(think().jump);
assert.equal(bot.aiBlacklistTimer, BOT_CONFIG.ladder.avoidTime);
setup(sim.map.groundY);
bot.aiNoLosTimer = 1.1;
think();
assert.notEqual(bot.aiGoal.type, 'hunt');
bot.aiNoLosTimer = 1.2;
think();
assert.equal(bot.aiGoal.type, 'hunt');
ctx.fighters.push({...enemy,id:'visible',cx:1500,cy:bot.cy});
const action = decideBot(bot,1/30,ctx,sim.map,(x,y,a,d) => d>600 ? clear(x,y,a,d) : blocked(x,y));
assert(action.shoot && Math.abs(action.aimAngle)<0.03);
bot.alive = false;
assert(!think().shoot && !bot.aiWasAlive);
sim.respawnBot('b',players);
assert.equal(bot.aiBlacklistedLadder,null);
assert.equal(bot.aiNoLosTimer,0);
console.log('PASS Bot 上下梯、分流、受阻绕行、超时离梯、残局追击、可见目标和重生');
