import assert from 'node:assert/strict';
import test from 'node:test';
import {eligibility,resultLabel} from '../js/shared/matchEligibility.js';
import {HotCredit} from '../server/game/hotCredit.js';
process.env.DB_PROVIDER='memory';
const {registerAccount,syncAccountProfile}=await import('../server/services/auth.js');
const {startGame,finalGame,recordExit,settleGame,creditSource,recoverGames}=await import('../server/services/matchResults.js');
const {loadProfile,rememberGame}=await import('../server/services/db.js');
const {account:{uid}}=await registerAccount({username:'eligibility_f',password:'test_only'});
const load=()=>loadProfile(uid);
const snapshot=p=>['level','xp','credits','totalMatches','totalWins','totalKills','totalDeaths','totalAssists','statsByMode',
 'weaponStats','weaponKills','vehicleStats','missions','activity','achievements'].map(k=>p[k]??{});
const p={id:'a',team:'blue',kills:2,deaths:1,assists:1},meta={botKills:0,careerGuns:new Set(['m4a1'])};
creditSource(meta,'m4a1',true,false);creditSource(meta,'mp5',false,false);
function room(custom=false,botMatch=false){
 const state={modeId:'arms_race',resolvedMapId:'port_s',blueScore:10,redScore:3,isPrivate:custom,players:new Map([['a',p]])};
 const room={clients:[{sessionId:'a',auth:{identity:{uid}}}],state,getMeta:()=>meta,botMatch};
 startGame(room);return room;
}
test('训练教学、资格开关与离场显示',()=>{
 for(const mode of ['practice','drill','tutorial','training']){
  const r=eligibility({mode,queueType:'match'});
  assert(!r.history&&!r.stats&&!r.rank&&!r.coins&&!r.weapons&&!r.achievements&&!r.missions&&!r.activity);
 }
 for(const queueType of ['match','bot','custom'])for(const result of ['quit','disconnect','win']){
  const a=eligibility({queueType,result,reconnects:2});
  assert(a.history);assert.equal(a.winRate,queueType!=='custom'&&result==='win');
  assert.equal(resultLabel({result}),{quit:'脱战',disconnect:'断线',win:'胜利'}[result]);
 }
});
test('重连沿用原场景，真人与人机独立分母，非正式记录零增量',async()=>{
 const normal=room();normal.reconnects.set('a',1);
 const doc=finalGame(normal,'blue');await rememberGame(doc);await recoverGames();await settleGame(doc);
 const ai=room(false,true);meta.botKills=2;await settleGame(finalGame(ai,'red'));meta.botKills=0;
 const before=await load();
 assert.equal(before.totalMatches,2);assert.equal(before.weaponStats.m4a1.kills,2);assert(!before.weaponStats.mp5);
 assert.deepEqual(['match','bot'].map(k=>[before.statsByMode[k].rateMatches,before.statsByMode[k].rateWins]),[[1,1],[1,0]]);
 const custom=room(true);custom.reconnects.set('a',2);
 const d=finalGame(custom,'red'),r=d.players[0].record;
 for(const field of ['creditsGained','xpGained'])await assert.rejects(syncAccountProfile(uid,{revision:before.revision,records:[{...r,[field]:1}]}),{status:400});
 await Promise.all(Array.from({length:16},()=>settleGame(d)));
 const match=room();await Promise.all([recordExit(match,'a',true),recordExit(match,'a',false)]);
 assert.equal(finalGame(match,'red'),undefined);
 const hp=room();hp.state.modeId='hardpoint';
 const c=new HotCredit();c.row('a').controlMs=3500;
 hp.hardpoint={game:{at:4567,regulation:300000},board:()=>c.board(hp.state.players,true)};
 await recordExit(hp,'a',false);
 const after=await load();
 assert.deepEqual(snapshot(after),snapshot(before));
 assert.equal(after.matchHistory.length,5);
 assert.deepEqual(after.matchHistory.slice(0,3).map(r=>r.result),['disconnect','quit','loss']);
 assert.equal(after.matchHistory[0].hot.controlMs,3500);assert.equal(after.matchHistory[0].hot.xp,0);
 assert.equal(after.matchHistory[1].kills,2);assert.equal(after.matchHistory[2].queueType,'custom');
 assert.deepEqual(after.participation,{completed:2,quit:1,disconnect:1,reconnects:3});
});
test('联合与纯载具仅保留自定义详情或离场时的车辆表现',async()=>{
 const before=await load();
 for(const only of [false,true]){
  const r=room();r.custom=only;
  r.game={id:'runway',map:{only},score:{blue:2,red:1},time:10,
   people:{a:{...p,score:2,stats:{vehicles:{tank:{aboard:120,driving:60,kills:1}}}}}};
  if(only)await settleGame(finalGame(r,'blue'));else await recordExit(r,'a',true);
  const after=await load();assert.equal(after.matchHistory[0].vehicles.tank.kills,1);
  assert.deepEqual(snapshot(after),snapshot(before));
 }
});
test('有效保留期间提前终局仅结算一次，终局后的离场回调无效',async()=>{
 const r=room(),before=await load();
 r.batch={seats:[{sid:'a',online:true,uid}]};r.clients=[];
 const {finishGame}=await import('../server/services/matchResults.js');
 const doc=finalGame(r,'blue');
 assert.equal(doc.players[0].record.result,'win');
 finishGame(r,'blue');finishGame(r,'red');
 assert.equal(recordExit(r,'a',false),undefined);
 await settleGame(doc);
 const after=await load();
 assert.equal(after.participation.completed,before.participation.completed+1);
 assert.equal(after.participation.disconnect,before.participation.disconnect);
 assert.equal(after.matchHistory.filter(row=>row.id===r.matchId).length,1);
 assert.equal(after.statsByMode.match.rateMatches,2);
 assert.equal(after.statsByMode.match.rateWins,2);
});
