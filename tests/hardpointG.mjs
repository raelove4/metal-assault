import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {RoomHardpoint,Hardpoint} from '../server/game/hardpoint.js';
import {HARDPOINT,hotXp} from '../js/config/hardpoint.js';
import {MAPS_DB} from '../js/config/maps.js';
import {GAME_MODES} from '../js/config/modes.js';
import {rankedTeam} from '../js/render/combatInfo.js';
import {activityView} from '../js/shared/activity.js';
process.env.DB_PROVIDER='memory';
const {registerAccount,loginAccount,syncAccountProfile}=await import('../server/services/auth.js');
const {saveProfile,loadProfile,rememberGame,pendingGames}=await import('../server/services/db.js');
const {settleGame,startGame,finalGame,creditSource,recoverGames}=await import('../server/services/matchResults.js');
const p=(id,team='blue')=>({id,team,x:1087,y:544,stance:'stand',alive:true,hp:100,
  isBot:false,connected:true,participant:true,spectator:false,invincible:false,invulnUntil:0,rollUntil:0,
  kills:0,assists:0,deaths:0});
const a=p('a'),b=p('b'),r=p('r','red');
function game(rows,sec=300){
 const g=new Hardpoint(MAPS_DB.port_s,{...HARDPOINT,timeLimitSec:sec},()=>0);
 g.start(rows);return g;
}
test('控制争夺互斥，毫秒累计，断线、无敌、翻滚和旁观不补时',()=>{
 const g=game([a]);g.advance(750,[{...a,connected:false}]);
 g.advance(5000,[{...a,invulnUntil:5100,rollUntil:5250},r]);
 g.advance(15250,[a,{...r,spectator:true}]);g.advance(19500);
 const x=g.credit.summary(a);
 assert.deepEqual([x.controlMs,x.contestMs,x.captures,x.xp,x.points],[5000,10000,1,6,30]);
 assert.equal(g.time.blue,5000);assert.equal(g.credit.summary(r).controlMs,250);
});
test('同时首控 1～5 人，池守恒，迟到者不追补，团队立即计分',()=>{
 for(let n=1;n<=5;n++){
  const team=Array.from({length:n},(_,i)=>p('p'+i));
  const g=game(team);g.advance(1000,[a,...team]);assert.equal(g.scores.blue,1);
  g.advance(1999);assert.equal(g.credit.events,0);
  g.advance(2000);assert.equal(g.credit.summary(a).captures,0);
  for(const [k,total] of [['capturePoints',10],['captureXp',3],['captures',n]])
    assert.equal(team.reduce((sum,t)=>sum+g.credit.summary(t)[k],0),total);
 }
});
test('短暂空点、争夺与反复越界不刷分，稳定空点及敌控后可重夺',()=>{
 const g=game([a]);g.advance(2000,[]);g.advance(3999,[a]);g.advance(6000,[a,r]);
 g.advance(9000,[a]);g.advance(12000,[]);assert.equal(g.credit.events,1);
 g.advance(14000,[a]);g.advance(16000,[r]);g.advance(18000,[a]);g.advance(20000);
 assert.equal(g.credit.summary(a).captures,3);assert.equal(g.credit.summary(r).captures,1);
});
test('进攻、防守、远敌、死后投掷、轮换瞬间按受害者有效位置',()=>{
 const g=game([a]);g.advance(2500,[a,r]);
 g.kill(a,r,[a,r],2500);g.kill(a,r,[a,{...r,x:100}],2500);
 g.kill(a,r,[a,{...r,invulnUntil:4000}],2500);
 g.advance(59999);
 g.kill(a,r,[a,r],60000);
 g.kill({...a,alive:false},r,[{...a,alive:false},{...r,x:857,y:359}],60000);
 const x=g.credit.summary({...a,kills:4,assists:1,deaths:8});
 assert.equal(x.attackKills,1);assert.equal(x.defenseKills,1);assert.equal(x.points,x.objective+22);
});
test('加时保留贡献、荣誉并列、整局目标 XP 上限、终局冻结',()=>{
 const g=game([a,b,r],10);g.advance(10000);g.advance(20000,[a,b]);g.advance(21000);
 assert.equal(g.result.code,'lead');
 const rows=g.credit.board([a,b,r],true);
 assert(rows[0].best&&rows[1].best&&rows[0].clutch&&rows[1].clutch);
 assert.equal(rows[0].otMs,11000);assert.equal(rows[0].xp,2);
 g.advance(50000);assert.deepEqual(g.credit.board([a,b,r],true),rows);
 assert.equal(hotXp({controlMs:100000,contestMs:20000,captureXp:9}),40);
});
test('低频快照仅展示整秒与贡献，排名先贡献再 KDA',()=>{
 const g=game([a]);g.advance(5011);
 const rows=g.credit.board([a,b]);
 assert.deepEqual(rows[0],{id:'a',controlMs:5000,contestMs:0,points:20});
 assert.equal(rankedTeam([{...b,kills:3,hot:{points:15}},{...a,hot:rows[0]}],'blue')[0].id,a.id);
});
test('正式结算、16 并发、授权双检、任务活跃成就、旧档、重登、补发和离线',async()=>{
 const creds={username:'hotcredit',password:'local_only'};
 const uid=(await registerAccount(creds)).account.uid;
 const meta={careerGuns:new Set(['m4a1','rpg']),botKills:1};
 creditSource(meta,'m4a1',true,false);creditSource(meta,'mp5',false,false);
 creditSource(meta,'rpg',false,true);
 const me={...a,kills:3,assists:1};
 const state={modeId:'hardpoint',resolvedMapId:'port_s',blueScore:5,redScore:0,players:new Map([['a',me]])};
 const g=game([me]);g.advance(5000);
 const room={clients:[{sessionId:'a',auth:{identity:{uid}}}],state,getMeta:()=>meta,
   finalResult:{contributions:g.credit.board(state.players,true),objective:{elapsedMs:5000,overtimeMs:0,code:'time'},reason:'时间结束'}};
 const doc=()=>{startGame(room);return finalGame(room,'blue')};
 state.isPrivate=true;assert.equal(doc().players[0].record.hot.xp,0);state.isPrivate=false;
 const d=doc(),record=d.players[0].record;
 assert.equal(record.xpGained,225);assert.equal(record.creditsGained,188);
 const forged=structuredClone(record);forged.hot.xp=41;forged.xpGained+=36;
 await assert.rejects(syncAccountProfile(uid,{revision:(await loadProfile(uid)).revision,records:[forged]}),{status:400});
 await Promise.all(Array.from({length:16},()=>settleGame(d)));
 const first=await loadProfile(uid),entry=first.matchHistory[0];
 assert.equal(first.totalMatches,1);assert.equal(first.statsByMode.match.headshots,1);
 assert.equal(first.achievements.stats.headshots,1);assert.equal(first.achievements.stats.onlineWins,1);
 assert.equal(first.missions.find(x=>x.type==='matches').progress,1);
 assert(activityView(first,'daily').points>=20);
 assert.equal(entry.hot.xp,5);assert.equal(entry.hot.reason,'时间结束');
 assert.equal(first.weaponStats.m4a1.headshots,1);assert(!first.weaponStats.mp5&&!first.weaponStats.rpg);
 assert.deepEqual(entry.summary.uncreditedGuns.sort(),['mp5','rpg']);
 await settleGame(d);assert.deepEqual(await loadProfile(uid),first);
 const late=doc();await rememberGame(late);
 const promoted=await loadProfile(uid);assert(await saveProfile(uid,{...promoted,level:3,xp:0},promoted.revision));
 await recoverGames();assert.equal((await pendingGames()).length,0);
 const after=await loadProfile(uid);assert(!after.weaponStats.mp5);
 meta.careerGuns.add('mp5');meta.botKills=3;room.botMatch=true;await settleGame(doc());
 const account=(await loginAccount(creds)).profile;
 assert.equal(account.statsByMode.bot.matches,1);assert.equal(account.statsByMode.match.matches,2);
 assert.equal(account.weaponStats.mp5.matches,1);assert.equal(account.achievements.stats.onlineWins,2);
 meta.exited=true;const offline=doc();assert.equal(offline.players[0].record.hot.xp,0);
 await settleGame(offline);const off=await loadProfile(uid);
 for(const k of ['xp','credits','missions','achievements','weaponStats'])assert.deepEqual(off[k],account[k]);
 const legacy={mode:'hardpoint',kills:3,assists:0,deaths:0};
 assert.equal(rankedTeam([{...legacy,team:'red'}],'red').length,1);
});
test('游客仅本地结算、人机分桶、重复调用、历史兼容与 Tab / 战报绘制',async()=>{
 registerHooks({resolve(id,c,next){
   if(id.startsWith('https:'))return {shortCircuit:true,url:'data:text/javascript,export default {}'};
   return id==='three'?{shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href}:next(id,c);
 }});
 globalThis.window={location:{hostname:'localhost',search:''},dispatchEvent(){}};
 globalThis.localStorage={getItem(){return null},setItem(){},removeItem(){}};
 const {state:s}=await import('../js/state.js');
 const core=await import('../js/core/progression.js');
 const {drawBoard}=await import('../js/render/combatHud.js');
 const {drawReport}=await import('../js/render/afterAction.js');
 const profile=core.resetProfileToDefault();
 const old={id:'old',mode:'tdm',kills:1};profile.matchHistory=[old];
 const g=game([a]);g.advance(5000);
 const rows=g.credit.board([a],true),me={...a,name:'甲',hot:rows[0]};
 const result={matchId:'srv_guest',winner:'blue',reason:'到时',contributions:rows,
   objective:{elapsedMs:5000,overtimeMs:0,queueType:'bot'}};
 Object.assign(s,{player:me,fighters:[me],currentModeId:'hardpoint',currentMapId:'port_s',isOnline:true,
   isPrivateRoom:false,matchState:'ended',matchTimeLeft:0,teamScore:{blue:5,red:0},matchResult:result});
 core.resetMatchStats();s.matchSettlement=core.settleMatch(result,me);
 assert.equal(core.settleMatch(result,me).xpGained,125);
 assert.equal(profile.statsByMode.bot.matches,1);assert.deepEqual(profile.matchHistory[1],old);
 assert.equal(profile.matchHistory[0].hot.points,20);
 const labels=[];
 const ctx=new Proxy({fillText(t,x,y){assert(Number.isFinite(x+y));labels.push(String(t))},
  createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})});
 drawBoard(ctx,s,GAME_MODES.hardpoint,MAPS_DB.port_s,()=>{});
 drawReport(ctx,s,GAME_MODES.hardpoint,MAPS_DB.port_s);
 for(const label of ['控制','争夺','贡献','5s','最佳目标表现','含目标经验 +5 XP','+125 XP','+120 金币'])assert(labels.includes(label),label);
 assert(!labels.some(x=>/undefined|NaN/.test(x)));
});
test('爆炸先结自伤也保留伤害前防守站位，重连立即同步且断线不补',()=>{
 const players=new Map([a,r].map(x=>[x.id,{...x,isBot:true}]));
 const room={clients:[],playerMeta:new Map([a,r].map(x=>[x.id,{invulnUntil:0,rollUntil:0}])),
   state:{players,matchState:'playing'}};
 let t=0;
 const hp=new RoomHardpoint(room,{...MAPS_DB.port_s,hardpointRoutes:MAPS_DB.port_s.hardpointRoutes.slice(0,1)},()=>t);
 const blue=players.get('a'),red=players.get('r');
 red.x=100;hp.start();t=2100;hp.refresh();red.x=1087;hp.refresh();
 hp.blast(()=>{blue.alive=false;hp.kill(blue,red);red.alive=false});
 assert.equal(hp.board(true)[0].defenseKills,1);
 let credits;hp.sync({send(type,rows){if(type==='hot_credit')credits=rows}});
 assert.equal(credits[0].controlMs,2000);
 assert(hp.offline(blue.id));
});
