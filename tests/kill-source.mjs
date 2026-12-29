// Node 24+，项目根目录执行 node tests/kill-source.mjs。只使用模拟网络和内存档案。
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { MatchRoom } from '../server/rooms/MatchRoom.js';
import { computeWeaponStats } from '../js/config/weapons.js';
import { killSource } from '../js/shared/killSource.js';

process.env.DB_PROVIDER = 'memory';
const { syncAccountProfile } = await import('../server/services/auth.js');
registerHooks({resolve(s,c,next) {
  return s.startsWith('https:') ? {url:'data:text/javascript,export class Client { joinOrCreate(){return globalThis.mockRoom} }',shortCircuit:true} : next(s);
}});
globalThis.window = {location:{hostname:'localhost',search:''},dispatchEvent(){}};
globalThis.document = {getElementById(){return null;}};
globalThis.localStorage = {getItem(){return null;},setItem(){},removeItem(){}};
globalThis.fetch = async () => { throw Error('unexpected request'); };
const {state} = await import('../js/state.js');
const {initMatchState,initOnlineMatchState,updateWorld} = await import('../js/core/world.js');
const {getProfile,resetProfileToDefault,settleMatch,getWeaponStats} = await import('../js/core/progression.js');
const profile = resetProfileToDefault();
Object.assign(state,{isOnline:false,currentModeId:'tdm',currentMapId:'port_s'});
initMatchState();
state.matchState = 'playing';
const p = state.player;
const victim = state.fighters.find(f => f.team !== p.team);
state.fighters = [p,victim];
state.barrels = [];
profile.missions = ['kills','blast','melee'].map(type=>({type,progress:0,target:20}));
Object.assign(p,{x:50,y:544,aimAngle:0,update(){},getCurrentSpread(){return 0;}});
function target(x=240) {
  Object.assign(victim,{x,y:544,hp:1,ap:0,alive:true,invulnTimer:0,rollTimer:0,isDummy:true,update(){}});
}
for (const id of ['m4a1','rpg']) {
  target();
  p.weaponIdx=0;
  p.weapons[0]=computeWeaponStats(id,{},'pvp');
  p.ammo[0]=2;
  p.fireTimer=0;
  p.shoot();
  assert.equal(state.bullets[0].weaponId,id);
  p.switchWeapon(2);
  assert.notEqual(p.weapon.id,id);
  for(let i=0;i<15 && victim.alive;i++) updateWorld(1/60);
  assert(!victim.alive);
  assert.equal(state.killFeed[0].weaponId,id);
  if(id==='m4a1'){
    const trail=state.bulletTrails.at(-1);
    assert.equal(trail.weaponId,id);
    assert.ok(trail.traveled>0 && trail.x<=victim.x+victim.w);
    for(let i=0;i<4;i++)updateWorld(1/60);
    assert.equal(state.bulletTrails.length,0);
  } else assert.equal(state.bulletTrails.length,0);
  state.bullets.length=0;
}
target();
p.throwGrenade();
Object.assign(state.grenades[0],{x:victim.cx,y:victim.cy,vx:0,vy:0,fuse:0});
p.switchWeapon(0);
updateWorld(1/60);
assert.equal(state.killFeed[0].weaponId,'grenade');
target(p.x+32);
p.weaponIdx=p.weapons.findIndex(w=>w?.id==='knife');
p.fireTimer=0;
p.shoot();
assert.equal(state.killFeed[0].weaponId,'knife');
settleMatch({winner:p.team},p);
assert.equal(p.kills,4);
assert.equal(state.highlights.knives,1);
assert.equal(state.highlights.blasts,2);
assert.equal(state.highlights.ribbon.kind,'近战');
assert.deepEqual(profile.missions.map(m=>m.progress),[4,2,1]);
assert.deepEqual(profile.weaponKills,{m4a1:1,rpg:1,knife:1});
assert.equal(profile.weaponStats.rpg.wins,1);
assert.equal(profile.weaponStats.deagle,undefined);
console.log('PASS 单机弹道、RPG、手雷、匕首与任务统计');

// 发射后切换到沙鹰，检查客户端生成的命中消息。
const sent=[];
globalThis.mockRoom={send(type,data){sent.push({type,data});}};
const {quickMatch}=await import('../js/net/network.js');
await quickMatch('tdm','port_s');
state.isOnline=true;
p.weaponIdx=0;
p.weapons[0]=computeWeaponStats('m4a1',{},'pvp');
p.ammo[0]=5;
p.fireTimer=0;
target();
p.shoot();
p.switchWeapon(2);
for(let i=0;i<15;i++) updateWorld(1/60);
const reports=sent.filter(e=>e.type==='hit');
assert.equal(reports.length,1);
assert.equal(reports[0].data.weaponId,'m4a1');
assert.equal(reports[0].data.launchId,sent.find(e=>e.type==='shoot').data.launchId);
assert(!('dmg' in reports[0].data));
console.log('PASS 联机切枪后命中消息');

const handlers={}, kills=[];
const room=Object.create(MatchRoom.prototype);
Object.assign(room,{clients:[],setState(s){this.state=s;},setPatchRate(){},setSimulationInterval(){},
  onMessage(n,cb){handlers[n]=cb;},broadcast(n,data){if(n==='kill') kills.push(data);},
  clock:{setTimeout(){}}});
room.onCreate({modeId:'tdm'});
room.state.matchState='playing';
room.state.resolvedMapId='port_s';
room.spawnBot('blue');
room.spawnBot('red');
const [a,b]=room.state.players.values();
Object.assign(a,{isBot:false,x:30,y:100,activeWeaponId:'deagle'});
Object.assign(b,{x:500,y:100});
const client={sessionId:a.id};
const {bind,identity}=await import('../server/services/sessions.js');
bind(room,client,{identity:identity(null)});
function send(type,data) {
  Object.assign(b,{hp:1,ap:0,alive:true});
  handlers[type](client,data);
}
send('set_loadout',{primary2Id:'rpg'});
function fire(launchId,weaponId='m4a1'){
 const c=room.getMeta(a.id).combat;
 c.fire=c.swap=0;
 send('shoot',{weaponId,launchId,x:30,y:100,angle:0});
}
fire(1);
send('hit',{launchId:1,targetId:b.id,dmg:50,weapon:'沙鹰',weaponId:'m4a1',isHeadshot:true});
fire(2);
send('switch_weapon',{slot:1});
send('hit',{launchId:2,targetId:b.id,dmg:50,weaponId:'m4a1'});
fire(3,'rpg');
send('blast',{x:510,y:110,launchId:3,weaponId:'knife'});
send('grenade',{launchId:4,x:40,y:110,vx:300,vy:-50});
send('blast',{x:510,y:110,launchId:4,weaponId:'rpg'});
const {getMapData}=await import('../js/config/maps.js');
const barrel=getMapData(room.state.resolvedMapId).barrels[0];
Object.assign(b,{x:barrel.x,y:barrel.y});
fire(5,'rpg');send('barrel_hit',{idx:0,weaponId:'rpg',launchId:5});
assert.deepEqual(kills.map(k=>k.weaponId),['m4a1','m4a1','rpg','grenade','barrel']);
assert.equal(kills[0].weapon,'步枪');
assert.equal(killSource('__proto__',false,'步枪').id,null);
assert.equal(killSource('rpg',false).id,null);
assert.equal(killSource(null,true,'爆炸').id,null);

const listeners={};
initOnlineMatchState({state:room.state,sessionId:a.id,onStateChange(){},send(){},onMessage(n,cb){listeners[n]=cb;}});
state.player.weaponIdx=2;
for(const k of kills) listeners.kill(k);
listeners.kill({...kills[0],killerId:b.id,victimId:a.id});
assert.equal(state.deathReport.weaponName,'M4A1 步枪');
assert.equal(state.highlights.heads,1);
assert.equal(state.highlights.blasts,3);
assert.equal(state.highlights.knives,0);
assert.equal(state.highlights.leader.count,2);
listeners.match_ended({winner:'red'});
const score={...state.teamScore};
const remaining=state.grenades.length;
updateWorld(.5);
assert.deepEqual(state.teamScore,score);
assert.equal(state.grenades.length,remaining);
assert.equal(state.highlights.endAge,.5);
assert.deepEqual(profile.weaponStats.m4a1,{kills:3,headshots:1,matches:2,wins:1});
assert.deepEqual(profile.weaponKills,{m4a1:3,rpg:2,knife:1});
assert.equal(profile.weaponStats.deagle,undefined);
console.log('PASS 房间命中与爆炸、旧版消息、击杀播报、死亡报告和武器场次');

const {syncAccountProfileToCloud,bootstrapAuthSession}=await import('../js/core/authClient.js');
localStorage.getItem=k=>k==='ma_auth_token_v1'?'test':null;
// 旧档从服务器恢复，普通同步不能写入武器累计。
const {saveProfile}=await import('../server/services/db.js');
await saveProfile('test',{revision:0,weaponStats:profile.weaponStats,weaponKills:profile.weaponKills,credits:150,xp:0,level:1});
let saved;
globalThis.fetch=async (url,opts)=>{
  if(url.endsWith('/profile/sync')){
    const body=JSON.parse(opts.body);assert(!('weaponStats' in body));
    saved=await syncAccountProfile('test',body);
  }
  else assert(url.endsWith('/auth/me'));
  return {ok:true,json:async()=>({ok:true,account:{nickname:'test'},profile:structuredClone(saved)})};
};
assert(await syncAccountProfileToCloud({immediate:true}));
saved=await syncAccountProfile('test',{credits:500});
resetProfileToDefault();
assert((await bootstrapAuthSession()).authenticated);
assert.deepEqual(getProfile().weaponStats.m4a1,{kills:3,headshots:1,matches:2,wins:1});
saved={weaponKills:{mp5:7}};
assert((await bootstrapAuthSession()).authenticated);
assert.equal(getWeaponStats('mp5').kills,7);
assert.equal(getWeaponStats('rpg').kills,0);
console.log('PASS 账号同步、重新登录和旧版击杀存档');
