import test from 'node:test';
import assert from 'node:assert/strict';
import {Hardpoint,RoomHardpoint} from '../server/game/hardpoint.js';
import {HARDPOINT} from '../js/config/hardpoint.js';
import {MAPS_DB} from '../js/config/maps.js';
import {hardpointMaps} from '../js/config/objectiveZones.js';
import {readPoint,routePoint} from '../js/shared/hardpoint.js';
import {insideZone,compileZones} from '../js/shared/objectiveZones.js';
import {GAME_MODES} from '../js/config/modes.js';
import {MatchRoom} from '../server/rooms/MatchRoom.js';
import {PROTOCOL} from '../js/shared/version.js';

function player(team,id=team,x=1100,floor=590){
  return {id,team,x:x-13,y:floor-46,hp:100,alive:true,stance:'stand',isBot:false,
    connected:true,spectator:false,participant:true,invincible:false,invulnUntil:0,rollUntil:0};
}
const B=player('blue'),R=player('red'),both=[B,R],blue=[B],red=[R];
function game(initial=blue,settings={}){
  const g=new Hardpoint({...MAPS_DB.port_s,hardpointRoutes:[{...MAPS_DB.port_s.hardpointRoutes[0],sequence:[..."ABCD"]}]},{...HARDPOINT,timeLimitSec:10,...settings},()=>0);
  g.start(initial);return g;
}
function chase(rows=red){
  const g=game();
  g.advance(3000,[]);g.advance(10000,rows);
  return g;
}
for(const id of hardpointMaps)test(id+' 同分八条路线只抽一次、五轮与四个预告、终点固定',()=>{
 const map=MAPS_DB[id];
 map.hardpointRoutes.forEach((r,i)=>{
  let draws=0;
  const g=new Hardpoint(map,HARDPOINT,n=>{draws++;assert.equal(n,8);return i});
  assert.equal(g.view().current,null);g.advance(300000);assert.equal(g.at,0);
  g.start([]);g.start(blue);
  for(let k=0;k<5;k++){
   const t=k*60000;
   g.advance(t);assert.equal(g.current,routePoint(r,k));
   g.advance(t+49999);assert.equal(g.view().next,null);
   g.advance(t+50000);assert.equal(g.view().next,k===4?null:routePoint(r,k+1));
   assert.deepEqual(Object.keys(g.view()).sort(),['phase','elapsedMs','remainingMs','current','period','pointLeftMs','next','control','scores','graceLeftMs'].sort());
  }
  g.advance(300000);assert(g.overtime);assert.equal(g.view().next,null);
  g.advance(359999);assert.equal(g.current,r.sequence.at(-1));assert.equal(g.view().pointLeftMs,0);
  assert.equal(g.advance(360000).code,'draw');assert.equal(draws,1);
 });
});
test('单路线、禁用路线、异常抽取与配置冻结',()=>{
 const map=structuredClone(MAPS_DB.port_s);
 map.hardpointRoutes.slice(1).forEach(r=>r.enabled=false);
 const g=new Hardpoint(map,HARDPOINT,n=>{assert.equal(n,1);return 0});
 assert.throws(()=>new Hardpoint(map,HARDPOINT,()=>1));
 map.hardpointRoutes[0].sequence[1]='C';g.start([]);g.advance(60000);assert.equal(g.current,'B');
});
test('同方交接、重复角色、Bot、4 对 1、无人及余数',()=>{
 const p=player('blue','mate'),g=game();
 const four=[B,p,player('blue','3'),{...player('blue','bot'),isBot:true,connected:false}];
 g.advance(600,[...four,p]);assert.equal(g.counts.blue,4);
 g.advance(900,[...four,R]);assert.equal(g.control,'contested');
 g.advance(2500,[p]);g.advance(2700,[]);assert.equal(g.control,'neutral');
 g.advance(3000,red);g.advance(3600,blue);g.advance(4500,red);g.advance(4900);
 assert.deepEqual(g.time,{blue:2000,red:1000});assert.deepEqual(g.scores,{blue:2,red:1});
});
test('保护、翻滚准确到期，死亡和断线不补发，重复帧与旧帧',()=>{
 const p={...B,invulnUntil:1200,rollUntil:1700},g=game([p]);
 p.x=0;g.advance(2700,[{...B,alive:false}]);assert.equal(g.time.blue,1000);
 g.advance(2900,[{...B,connected:false}]);g.advance(3300,blue);g.advance(3300,blue);
 g.advance(3000,red);g.advance(3500);assert.equal(g.time.blue,1200);
 for(const patch of [{spectator:true},{hp:0},{participant:false},{invincible:true},{x:NaN},{y:5000}]){
  g.advance(3500,[{...B,...patch}]);assert.equal(g.control,'neutral');
 }
});
test('轮换瞬间进入、死亡、预占点、提前离场与跨周期余数',()=>{
 const next=player('blue','next',900,405);
 const g=game([],{timeLimitSec:250});
 g.advance(50000,[next]);g.advance(59400,[next,B]);g.advance(60000,[next,{...B,alive:false}]);
 assert.equal(g.control,'blue');assert.equal(g.time.blue,600);
 g.advance(60400,[{...next,connected:false}]);assert.equal(g.scores.blue,1);
 g.advance(245000);assert.equal(g.view().pointLeftMs,5000);assert.equal(g.view().next,null);
 assert.equal(g.advance(250000).code,'time');
});
test('不规则长帧用旧位置跨 5 轮，不用新位置回填',()=>{
 const g=game(blue,{timeLimitSec:300});
 g.advance(299999,red);assert.deepEqual(g.time,{blue:119999,red:0});
 g.advance(300000);assert(g.overtime);assert.equal(g.time.red,1);
 assert.equal(g.advance(999999).code,'limit');assert.equal(g.at,360000);
});
test('最后毫秒达标优先，不启动下一轮或加时，只返回一次终局',()=>{
 for(const seconds of [60,120]){
  const g=game(blue,{timeLimitSec:seconds,targetScore:60});
  g.advance(59999);assert.equal(g.scores.blue,59);
  assert.equal(g.advance(60000,red).code,'target');assert.equal(g.current,'A');
  assert(!g.overtime);assert.equal(g.advance(999999),undefined);assert.equal(g.at,60000);
 }
});
test('正常时间末按最新人数判定，争夺或同分才可续战',()=>{
 for(const [rows,ot] of [[blue,false],[[],false],[both,true],[red,true]]){
  const g=chase(rows);assert.equal(g.overtime,ot);
  if(!ot)assert.equal(g.result.winner,'blue');
 }
 for(const rows of [[],both,blue,red]){
  const g=game([]);g.advance(10000,rows);assert(g.overtime);assert.equal(g.graceEnd,null);
 }
});
test('最后一秒扳平，空点允许再争夺，整数同分不按余数决胜',()=>{
 const g=game();g.advance(1600,[]);g.advance(9000,red);g.advance(10000,[]);
 assert.deepEqual(g.scores,{blue:1,red:1});assert(g.overtime);
 g.advance(40000,blue);const result=g.advance(50000);
 assert.equal(result.winner,'blue');assert.equal(result.elapsedMs,40400);
});
test('跨加时保留双方余数，追平继续，反超立即停分',()=>{
 const g=game();g.advance(3200,[]);g.advance(9400,red);g.advance(10000);
 g.advance(12400,both);assert.deepEqual(g.scores,{blue:3,red:3});assert(g.active);
 g.advance(15000,red);assert.equal(g.advance(65000).elapsedMs,16000);
 assert.equal(g.result.winner,'red');assert.equal(g.result.code,'lead');
});
test('加时落后方阵亡、掉线、同时离开、出生无敌均启动容错',()=>{
 for(const rows of [[B,{...R,alive:false}],[B,{...R,connected:false}],[],[{...R,invulnUntil:50000}]]){
  const g=chase(both);g.advance(12000,rows);assert.equal(g.view().graceLeftMs,2000);
  g.advance(13999);assert(g.active);assert.equal(g.advance(14000,red).code,'cleared');
  assert.equal(g.scores.blue,rows.includes(B)?5:3);
 }
});
test('真实回点可重置容错，瞬时越界不刷新原期限，零容错立即结束',()=>{
 let g=chase(both);g.advance(11000,[]);g.advance(12999,red);
 assert.equal(g.graceEnd,null);g.advance(14000,[]);assert.equal(g.graceEnd,16000);
 g=chase();g.advance(11000,[]);g.advance(12000,red);g.advance(12001,[]);
 assert.equal(g.graceEnd,13000);assert.equal(g.advance(15000).elapsedMs,13000);
 g=game(blue,{overtime:{limitSec:60,graceMs:0}});g.advance(10000,both);
 assert.equal(g.advance(10001,blue).code,'cleared');
});
test('加时达标优先于容错，硬上限平分与分差',()=>{
 const g=game(blue,{targetScore:4});g.advance(3000,[]);g.advance(10000,both);
 g.advance(11000,blue);assert.equal(g.advance(13000).code,'target');
 assert.equal(chase(both).advance(70000).winner,'blue');
 const tie=chase();tie.advance(13000,[]);assert.equal(tie.advance(70000).winner,'draw');
});
test('自定义非整除周期、每分周期、关闭预告',()=>{
 const g=game(blue,{timeLimitSec:7,rotationSec:3,previewSec:0,pointIntervalMs:250});
 g.advance(2999);assert.equal(g.view().next,null);g.advance(6000);assert.equal(g.current,'C');
 assert.equal(g.scores.blue,12);assert.equal(g.view().pointLeftMs,1000);
 assert.equal(g.advance(7100).elapsedMs,7000);
});
test('100 组随机人员切换，长步与逐毫秒参考比对',()=>{
 let seed=13;const random=()=>((seed=seed*16807%2147483647)/2147483647);
 for(let i=0;i<100;i++){
  const g=game([],{timeLimitSec:11,rotationSec:2,previewSec:1});
  const zones=compileZones(MAPS_DB.port_s),sum={blue:0,red:0};
  let t=0;
  while(t<10999){
   const k=Math.floor(random()*4);
   const [x,y]=[[1100,590],[900,405],[1100,405],[1500,405]][k];
   const rows=['blue','red'].filter(()=>random()<.55).map(team=>player(team,team,x,y));
   g.advance(t,rows);
   const end=Math.min(10999,t+1+Math.floor(random()*1800));
   for(;t<end;t++){
    const z=zones.get('ABCD'[Math.floor(t/2000)%4]);
    if(rows.length===1&&insideZone(z,rows[0]))sum[rows[0].team]++;
   }
  }
  g.advance(t);assert.deepEqual(g.time,sum);
 }
});

test('真实房间开场、模拟帧、击杀重生、预告、断线及唯一终局',async t=>{
 const room=Object.create(MatchRoom.prototype),handlers={},sent=[];
 let ms=0;
 t.mock.method(performance,'now',()=>ms);
 const wall=Date.now();
 t.mock.method(Date,'now',()=>wall+ms);
 const timer=fn=>({fn,clear(){}});
 Object.assign(room,{clients:[],clock:{setInterval:timer,setTimeout(fn){room.respawn=fn}},
   setState(s){this.state=s},setPatchRate(){},setSimulationInterval(fn){room.tick=fn},
   broadcastPatch(){},lock(){},onMessage(k,h){handlers[k]=h},broadcast(k,d){sent.push([k,d])}});
 const options={modeId:'hardpoint',mapId:'port_s',isPrivate:true};
 assert.equal(GAME_MODES.hardpoint.enabled,true);
 const clients=['p1','p2'].map(sessionId=>({sessionId,send(){}}));
 {
   room.onCreate(options);
   for(const cl of clients){
     room.onJoin(cl,{},room.onAuth(cl,{protocol:PROTOCOL}));room.clients.push(cl);
   }
   handlers.start_private(clients[0]);
 }
 const hp=room.hardpoint,g=hp.game,s=room.state;
 assert.equal(g.view().phase,'countdown');ms=3000;
 while(s.matchState==='countdown')room.gameTickTimer.fn();
 assert.equal(g.at,0);const first=g.current;
 const a=s.players.get('p1'),b=s.players.get('p2');
 assert.notEqual(a.team,b.team);
 function place(p){
   p.x=1087;p.y=(first==='A'?590:405)-46;p.stance='stand';
   const m=room.getMeta(p.id);m.body=null;
 }
 place(a);hp.refresh();assert.equal(g.control,'neutral');
 for(let i=0;i<20;i++)room.gameTickTimer.fn();
 assert.equal(s.matchTimeLeft,300);
 ms+=2200;room.tick(33);
 assert.equal(g.control,a.team);assert.equal(s[a.team+'Score'],1);
 assert.equal(g.time[a.team],1000);
 place(b);hp.refresh();assert.equal(g.control,'contested');
 // 席位保留期即使旧连接暂时仍在 clients 中，也不得参与。
 let resume;
 room.allowReconnection=(_,seconds)=>{
   assert.equal(seconds,60);
   return new Promise(resolve=>resume=resolve);
 };
 const leaving=room.onLeave(clients[1],false);
 assert.equal(g.control,a.team);assert(s.players.has('p2'));
 ms+=500;hp.refresh();
 const nextClient={...clients[1]};
 room.clients[1]=nextClient;
 resume(nextClient);await leaving;
 assert.equal(g.control,'contested');
 room.applyDamage(a,b,9999,'M4A1',false,1,false,null,'m4a1');
 assert(!b.alive);assert.equal(g.control,a.team);
 assert.equal(s[a.team+'Score'],1);
 ms+=4800;room.respawn();place(b);hp.refresh();assert.equal(g.control,a.team);
 ms+=1200;hp.refresh();assert.equal(g.control,'contested');
 ms=53000;hp.refresh();assert(g.view().next);
 const next=g.view().next;
 hp.connection('p2',false);hp.connection('p2',true);
 assert.equal(g.view().next,next);
 ms=63000;hp.refresh();assert.equal(g.current,next);
 assert.equal(g.control,'neutral');
 ms=244000;
 for(const p of [a,b]){p.x=1087;p.y=(first==='A'?405:590)-46;room.getMeta(p.id).body=null}
 hp.refresh();
 ms=303000;hp.refresh();assert(g.overtime);assert.notEqual(g.current,first);
 assert.equal(s.matchState,'playing');assert.equal(s.matchTimeLeft,60);
 ms+=100;hp.frame(()=>{a.alive=false;b.alive=false});
 assert.equal(g.view().graceLeftMs,2000);
 const snap=readPoint(s);
 assert.equal(snap.graceLeftMs,2000);assert.equal(snap.next,null);
 assert.equal(snap.phase,'overtime');assert.equal(snap.pointEndMs,0);
 ms+=1999;hp.refresh();
 assert.equal(readPoint(s).graceLeftMs,1);assert.equal(snap.graceLeftMs,2000);
 ms+=1;hp.refresh();assert.equal(readPoint(s),null);assert.equal(s.matchState,'ended');
 assert.equal(room.finalResult.winner,a.team);
 assert.deepEqual(room.finalResult.teamScore,g.scores);
 assert.equal(g.result.code,'cleared');
 room.endMatch('draw','重复');room.tick(33);hp.refresh();
 assert.equal(sent.filter(([k])=>k==='match_ended').length,1);
 assert(!Object.keys(handlers).some(k=>/hardpoint|objective|score/.test(k)));
});
test('房间卡顿跨越达标时间，过期动作不执行，席位和无效元数据不参与',()=>{
 let ms=0,ends=0;
 const room={state:{players:new Map(),matchState:'playing'},clients:[],playerMeta:new Map(),
   endMatch(){ends++;this.state.matchState='ended'}};
 const hp=new RoomHardpoint(room,MAPS_DB.port_s,()=>ms);
 // 每层预置一个正常 Bot，全程只有蓝方可得分。
 for(const [i,[x,y]] of [[1100,590],[900,405],[1100,405],[1500,405],[610,405],[1790,405]].entries()){
   const id='bot'+i;
   room.state.players.set(id,{...player('blue',id,x,y),isBot:true});
   room.playerMeta.set(id,{invulnUntil:0,rollUntil:0});
 }
 room.state.players.set('red',R);room.playerMeta.set('red',{invulnUntil:0,rollUntil:0});
 hp.start();ms=190000;hp.frame(()=>assert.fail('达标后不应执行动作'));
 assert.equal(ends,1);assert.equal(hp.game.at,150000);assert.equal(room.state.blueScore,150);
});

test('加时同分无人后再争夺、最后 1 毫秒反超与到顶追平',()=>{
 const g=game([]);g.advance(10000,[]);g.advance(68000,both);g.advance(69000,red);
 assert.equal(g.advance(70000).winner,'red');assert.equal(g.result.code,'lead');
 const h=chase(both);h.advance(67000,red);assert.equal(h.advance(70000).code,'draw');
});
test('实际房间名单排除过期会话、观战者与预留席位',async()=>{
 const {bind,release}=await import('../server/services/sessions.js');
 const c={sessionId:'blue'},m={invulnUntil:0,rollUntil:0};
 const room={state:{players:new Map([['blue',B]]),matchState:'playing'},
    clients:[c],playerMeta:new Map([['blue',m]])};
 let ms=0;
 const hp=new RoomHardpoint(room,{...MAPS_DB.port_s,hardpointRoutes:MAPS_DB.port_s.hardpointRoutes.slice(0,1)},()=>ms);
 hp.start();assert.equal(hp.game.control,'neutral');
 bind(room,c,{identity:{uid:'hp-bound-client',version:1}});
 ms=100;hp.refresh();assert.equal(hp.game.control,'blue');
 m.spectator=true;ms=400;hp.refresh();assert.equal(hp.game.control,'neutral');
 m.spectator=false;ms=500;hp.refresh();
 release(room,c);ms=600;hp.refresh();assert.equal(hp.game.control,'neutral');
 ms=2000;hp.refresh();assert.equal(hp.game.time.blue,400);
});
test('不同步长经过同一条完整加时轨迹，控制时间与决胜时刻一致',()=>{
 for(const interval of [1,17,33,100,777,99999]){
   const g=game(blue);let t=0;
   for(const [when,rows] of [[4210,both],[7900,red],[10000,both],[11700,[]],[13200,red],[18000,[]]]){
     while(t+interval<when&&g.active)g.advance(t+=interval);
     g.advance(when,rows);t=when;
   }
   assert.equal(g.result.elapsedMs,16100);assert.equal(g.result.winner,'red');
   assert.deepEqual(g.time,{blue:4210,red:5000});
 }
});
