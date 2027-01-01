// Node 24：运行 cd server && npm test，或项目根目录 node tests/progression.mjs。
// 只使用测试进程内的数据，不访问线上接口、账号或数据库。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PROGRESSION_CONFIG as rules, WEAPON_RANKS, MISSION_POOL } from '../js/config/progressionConfig.js';
import { WEAPONS_DB } from '../js/config/weapons.js';
const fixture = JSON.parse(await readFile(new URL('./fixtures/task10-profile.json', import.meta.url), 'utf8'));
const store = new Map([['ma_h5_profile_v1', JSON.stringify(fixture)]]);
globalThis.localStorage = { getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k) };
globalThis.window = { location:{hostname:'localhost',search:''}, dispatchEvent(){} };
globalThis.document = { getElementById(){return null;} };
globalThis.fetch = async () => { throw Error('此测试不允许网络请求'); };
process.env.DB_PROVIDER='memory'; process.env.MONGODB_URI='';
const server = await import('../server/services/auth.js');
const { state } = await import('../js/state.js');
const game = await import('../js/core/progression.js');
const { registerAccountClient, bootstrapAuthSession, syncAccountProfileToCloud, readSettlement } = await import('../js/core/authClient.js');
const p = game.getProfile();
const player = {team:'blue', kills:2, assists:1, deaths:1};
function play(winner='blue', resultPlayer=player) {
  game.resetMatchStats();
  for(let i=0;i<resultPlayer.kills;i++) game.recordPlayerKill('mp5', i === 0, false);
  return game.settleMatch({winner},resultPlayer);
}
const balances=()=>[p.level,p.xp,p.credits];
const tally=m=>[m.matches,m.wins,m.kills,m.deaths,m.assists];
assert.deepEqual(balances(), [2,300,0]);
assert.equal(game.getWeaponStats('mp5').kills,8);
assert(game.isAttachmentUnlocked('mp5','suppressor','muzzle'));
assert(!game.isAttachmentUnlocked('m4a1','suppressor','muzzle'));
assert(!game.isAttachmentUnlocked('m4a1','comp','muzzle'));
assert.equal(game.getEquippedCosmetics().tracerColor,'#38bdf8');
assert.deepEqual(p.missions,fixture.missions);

// 胜/平/负与升级都用真实结算入口，默认数值锁定为 Task10 基线。
for (const [winner,expected] of [['blue',[195,168]],['draw',[155,128]],['red',[135,98]]]) {
  game.resetProfileToDefault();
  const r=play(winner);
  assert.deepEqual([r.xpGained,r.creditsGained],expected);
}
game.resetProfileToDefault();
assert.equal(game.getXpForNextLevel(3),440);
assert.equal(p.missions.length,6); assert.equal(new Set(p.missions.map(m=>m.type)).size,6);
assert.deepEqual(Object.keys(WEAPON_RANKS).sort(),Object.keys(WEAPONS_DB).sort());
assert(!game.isWeaponUnlocked('lmg')); assert(!game.buyWeapon('mp5')); assert.equal(p.credits,150);
p.credits=250; assert(!game.buyWeapon('mp5')); assert.equal(p.credits,250);
assert(!game.buyWeapon('mp5')); assert.equal(p.credits,250);
p.credits=180; assert(!game.buyOrEquipCosmetic('tracers','cyber'));assert.equal(p.credits,180);
p.unlockedTracers.push('cyber');
assert(game.buyOrEquipCosmetic('tracers','cyber'));assert.equal(p.credits,180);
p.credits=150;assert(game.buyOrEquipCosmetic('visors','cyan'));
assert(game.buyOrEquipCosmetic('visors','cyan'));assert.equal(p.credits,0);

// 领取旧任务按任务实例的快照发放；多级升级只扣对应阈值，不重复奖励。
p.missions[0]={...fixture.missions[0], id:'saved', progress:6, xp:600, credits:123};
const oldTemplate=MISSION_POOL.find(m=>m.type==='kills');
const oldXp=oldTemplate.xp; oldTemplate.xp=1;
assert(game.claimMission('saved')); assert(!game.claimMission('saved')); oldTemplate.xp=oldXp;
assert.deepEqual(balances(),[3,80,323]);

// 不符合条件的对局不修改余额、熟练度、任务及分模式总计。
for (const practice of [false,true]) {
  const prev=structuredClone(p);
  Object.assign(state,{currentModeId:practice?'practice':'tdm',isPractice:practice,isPrivateRoom:!practice});
  if(practice) assert(game.isAttachmentUnlocked('m4a1','any','muzzle'));
  const r=play(); assert.deepEqual([r.xpGained,r.creditsGained,r.levelsGained],[0,0,0]);
  assert.deepEqual(p,prev);
}
Object.assign(state,{currentModeId:'tdm',isPractice:false,isPrivateRoom:false,isOnline:true});

// 改配置后新号（本地与账号服务）及结算读取同一来源，不回填旧档。
const old=structuredClone(rules);
rules.starting.credits=321; rules.settlement.xp.win=200; rules.settlement.credits.kill=17;
rules.leveling.firstLevelXp=210; rules.leveling.creditsPerLevel=77; rules.missionSlots=2;
game.resetProfileToDefault();
assert.equal(p.credits,321); assert.equal(p.missions.length,2);
const acc=await server.registerAccount({username:'fixture-local', password:'local-test-pass'});
assert.equal(acc.profile.credits,321);
const customRate=play();
assert.deepEqual([customRate.xpGained,customRate.creditsGained,p.level,p.xp,p.credits],[275,162,2,65,560]);
Object.assign(rules,old);

// 注册 -> 载入 Task10 快照 -> 符合资格的匹配 -> 账号同步 -> 丢掉浏览器数据 -> 重新读档。
let token='',uid='';
globalThis.fetch=async(raw,opts={})=>{
  const path=new URL(raw).pathname, body=opts.body?JSON.parse(opts.body):{};
  let data;
  if(path==='/api/auth/register'){
    data=await server.registerAccount(body); token=data.token; uid=data.account.uid;
  } else {
    assert.equal(opts.headers.Authorization,'Bearer '+token);
    if(path==='/api/auth/me')data={ok:true,...await server.getSessionByToken(token)};
    else if(path==='/api/profile/sync')data={ok:true,profile:await server.syncAccountProfile(uid,body)};
    else if(path.startsWith('/api/matches/')){
      const {profile}=await server.getSessionByToken(token);
      data={ok:true,profile,entry:profile.matchHistory[0]};
    }
    else throw Error('未预期接口 '+path);
  }
  return {ok:true,json:async()=>structuredClone(data)};
};
assert((await registerAccountClient('fixture-flow','local-test-pass','测试员')).ok);
assert.deepEqual(balances(),[1,0,150]);
await server.syncAccountProfile(uid,structuredClone(fixture));
assert((await bootstrapAuthSession()).authenticated);
assert.deepEqual(balances(),[2,300,0]); assert.deepEqual(p.missions,fixture.missions);
assert(!game.isWeaponUnlocked('mp5')&&game.isCosmeticUnlocked('tracers','cyber'));
const {startGame,finalGame,settleGame}=await import('../server/services/matchResults.js');
const room={clients:[{sessionId:'a',auth:{identity:{uid}}}],getMeta:()=>({summary:{headshots:1,weaponStats:{mp5:{kills:2,headshots:1}}}}),
 state:{modeId:'tdm',resolvedMapId:'port_s',blueScore:25,redScore:5,players:new Map([['a',player]])}};
startGame(room);
await settleGame(finalGame(room,'blue'));
const summary=await new Promise(resolve=>readSettlement(room.matchId,resolve));
assert(!summary.pending);
assert.equal((await server.getSessionByToken(token)).profile.matchHistory.length,1);
assert.deepEqual(await Promise.all([syncAccountProfileToCloud(),syncAccountProfileToCloud({immediate:true})]),[true,true]);
assert.deepEqual([summary.newLevel,summary.levelsGained,...balances()],[3,1,3,175,268]);
assert.deepEqual(p.missions.map(m=>m.progress),[6,1,0]);
const expected=structuredClone(p);
await server.syncAccountProfile(uid, {credits:p.credits}); // 旧客户端仅同步部分字段
store.clear(); store.set('ma_auth_token_v1',token);
game.resetProfileToDefault();
assert((await bootstrapAuthSession()).authenticated);
assert.deepEqual(balances(),[3,175,268]);
for(const k of ['missions','weaponStats','unlockedWeapons','statsByMode','equippedTracer'])
  assert.deepEqual(p[k],expected[k],k);
assert.equal(p.matchHistory[0].xpGained,195);
assert.deepEqual(tally(game.getModeStats('match')),[3,2,10,4,3]);
room.botMatch=true;room.getMeta=()=>({botKills:player.kills,summary:{headshots:1,weaponStats:{mp5:{kills:2,headshots:1}}}});
room.state.redScore=25;
startGame(room);
await settleGame(finalGame(room,'draw'));
assert(!(await new Promise(resolve=>readSettlement(room.matchId,resolve))).pending);
state.isOnline=false;
assert.deepEqual(tally(game.getModeStats('bot')),[1,0,2,1,1]);
assert.deepEqual(tally(game.getModeStats('match')),[3,2,10,4,3]);
assert.equal(p.totalMatches,4);

// 较早的账号有总数无分组时，不猜测历史模式，下一局也不把总数清零。
delete window.reportMatchSettlement;
game.resetProfileToDefault(); Object.assign(p,{totalKills:18,totalWins:3,totalMatches:4});
play('blue'); assert.deepEqual([p.totalKills,p.totalWins,p.totalMatches],[20,4,5]);
assert.equal(game.getModeStats('match').matches,0); assert.equal(game.getModeStats('bot').matches,1);

// 两端以相同上限保留历史并保留最近一条。
rules.matchHistoryLimit=2;
for(let i=0;i<3;i++){play('red'); await server.appendMatchRecord(uid,{kills:i});}
assert.equal(p.matchHistory.length,2);
assert.deepEqual((await server.getSessionByToken(token)).profile.matchHistory.map(r=>r.kills),[2,1]);
console.log('PASS Task10 存档、三种结算、多级升级、购买/领奖、靶场与私房隔离、调参、账号重登及分桶统计');
