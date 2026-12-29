// Node.js 24+ 运行 node tests/damage.mjs。模拟房间消息与浏览器环境，不访问网络。
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
import {BotSimulation} from '../server/game/botSim.js'
import {GAMEPLAY_CONFIG as cfg} from '../js/config/gameplay.js'
import {getMapData} from '../js/config/maps.js'
registerHooks({resolve(s,c,n){return s.startsWith('https:')?{url:'data:text/javascript,export default {}',shortCircuit:true}:n(s,c)}})
globalThis.window={location:{hostname:'localhost',search:''}}
globalThis.localStorage={getItem(){return null},setItem(){}}
const {Fighter}=await import('../js/core/fighter.js')
const {state}=await import('../js/state.js')
import {MatchRoom} from '../server/rooms/MatchRoom.js'
import {resolveDamage,blastFactor,blastResistance,damageText} from '../js/shared/damage.js'
const {triggerExplosion}=await import('../js/core/world.js')
const calc=o=>resolveDamage({hp:100,ap:50,baseDmg:100,...o})
assert.deepEqual(calc({}),{hp:15,ap:35,hpLoss:85,apLoss:15})
assert.deepEqual(calc({apDmgMult:2}),{hp:15,ap:20,hpLoss:85,apLoss:30})
assert.equal(calc({ap:4}).hpLoss,96)
assert.equal(calc({isHeadshot:true,headshotMult:2,baseDmg:20}).hpLoss,40)
assert.equal(calc({isHeadshot:true,headshotMult:2,baseDmg:20}).ap,50)
assert.equal(calc({isBlast:true,blastResist:.55}).hpLoss,42.5)
assert.equal(calc({isBlast:true,self:true,ap:0}).hpLoss,35)
assert.equal(calc({hp:3}).hpLoss,3)
assert.equal(damageText(42.5,false),'-42.5')
assert.equal(blastResistance({blastResist:.25},{blastResistAdd:.3}),.5)
for(const [x,k] of [[10,1],[76,.875],[126,.75],[127,0]])assert.equal(blastFactor(x,0,100,{x:0,y:0,stance:'stand'}),k)
const events={},out=[],timers=[]
const room=Object.create(MatchRoom.prototype)
Object.assign(room,{setState(s){this.state=s},setPatchRate(){},setSimulationInterval(){},onMessage(n,cb){events[n]=cb},broadcast(...v){out.push(v)},clock:{setTimeout(cb){timers.push(cb)}},clients:[]})
room.onCreate({modeId:'tdm'})
room.state.matchState='playing'
function make(team){
 room.spawnBot(team)
 const p=Array.from(room.state.players.values()).at(-1)
 Object.assign(p,{x:100,y:100,ap:0,isBot:false})
 return p
}
const a=make('blue'),v=make('red'),mate=make('blue')
const client={sessionId:a.id,send(...e){out.push(e)}};room.clients.push(client)
const {bind,identity}=await import('../server/services/sessions.js');
bind(room,client,{identity:identity(null)});
function msg(name,data){events[name](client,data)}
msg('set_loadout',{primaryId:'rpg',armorId:'light'});a.ap=0
const cm=room.getMeta(a.id).combat
const {simulate}=await import('../server/game/footSimulation.js')
assert(!events.blast&&!events.hit&&!events.barrel_hit)
room.detonate({owner:a,kind:'frag',x:110,y:110})
assert.equal(a.hp,65);assert.equal(v.hp,0);assert.equal(mate.hp,100)
assert.equal(a.kills,1);assert.equal(room.state.blueScore,1)
assert.equal(out.filter(x=>x[0]==='damage_result').length,2)
a.hp=10
room.applyBlast(a,110,110,120,100,'RPG','rpg')
assert.equal(a.deaths,1);assert.equal(a.kills,1);assert.equal(room.state.blueScore,1)
assert.equal(timers.length,2)
Object.assign(a,{hp:100,alive:true});Object.assign(v,{hp:100,alive:true,ap:50})
const meta=room.getMeta(v.id);meta.blastResist=.5
room.applyBlast(a,110,110,120,100,'手雷')
assert.equal(v.hp,57.5);assert.equal(v.ap,42.5)
msg('switch_weapon',{slot:2})
function fire(weaponId,launchId){
 cm.fire=cm.swap=0
 msg('shoot',{weaponId,launchId,x:a.x,y:a.y,angle:0})
}
const oldRandom=Math.random;Math.random=()=>.5
Object.assign(a,{x:60,y:544});Object.assign(v,{x:155,y:544});
fire('deagle',3)
meta.rollUntil=Date.now()+2000;simulate(room,.1,Date.now());assert.equal(v.hp,57.5);meta.rollUntil=0
fire('deagle',4);simulate(room,.1,Date.now());assert.equal(v.hp,38.8);assert.equal(v.ap,39.2)
const f=new Fighter('local','test','red',true)
Object.assign(f,{hp:100,ap:50,invulnTimer:0,rollTimer:0,x:100,y:100,armor:{blastResist:.25},perkMods:{blastResistAdd:.3}})
state.player={cx:110,cy:110,team:'blue'};state.fighters=[f];state.isOnline=false
triggerExplosion(110,110,120,100,0,state.player)
assert.equal(f.hp,57.5);assert.equal(f.ap,42.5)
f.takeDamage(22,0,0,state.player,false,1)
assert.equal(f.hp,v.hp);assert.equal(f.ap,v.ap)
a.x=v.x=a.y=v.y=100;room.state.modeId='solo';mate.alive=false; a.hp=v.hp=5
let outcome;room.finishRound=w=>outcome=w
room.applyBlast(a,110,110,120,100,'手雷')
assert.equal(outcome,'draw')
console.log('PASS')
room.state.modeId='tdm'
Object.assign(a,{alive:true,hp:100,ap:0,x:890,y:544});room.getMeta(a.id).body=null
Object.assign(v,{alive:true,hp:100,ap:0,x:960,y:546})
meta.blastResist=0
for(const launchId of [5,6]){
 fire('deagle',launchId)
 simulate(room,.09,Date.now())
}
Math.random=oldRandom;assert.equal(v.hp,20);assert.equal(out.filter(x=>x[0]==="barrel_boom").length,1)
Object.assign(v,{hp:100,ap:0,x:100,y:100})
Object.assign(a,{x:30,y:100,hp:100,alive:true,isBot:true})
const rnd=Math.random
Math.random=()=>.99
room.botSim.initForMatch('port_s',room.state.players)
const bot=room.botSim.bots.get(a.id)
room.resetBotArmor(a)
assert.equal(bot.weapon.id,'rpg');assert.equal(a.ap,80);assert.equal(room.getMeta(a.id).blastResist,.5)
Object.assign(bot,{x:30,y:100,aimAngle:0});Object.assign(a,{x:30,y:100})
room.botSim.solids=[];Math.random=()=>.5
room.botSim.fireBotWeapon(bot,a,[a,v],{onShoot(){},onBlast:(...args)=>room.applyBlast(...args)})
Math.random=rnd
assert.equal(v.hp,0);assert(a.hp<100 && a.hp>80)
const ui={}
const {initOnlineMatchState}=await import('../js/core/world.js')
let sync
initOnlineMatchState({sessionId:v.id,state:room.state,onMessage(k,cb){ui[k]=cb},send(){},onStateChange(cb){sync=cb}})
ui.damage_result({targetId:a.id,hpLoss:42.5,ap:10,isHeadshot:false})
assert.equal(state.floatTexts.at(-1).text,'-42.5')
console.log('BARREL BOT UI PASS')

Object.assign(a,{hp:100,alive:true,ap:0})
sync(room.state)
state.floatTexts.length=0
ui.damage_result({targetId:a.id,hpLoss:10,ap:0,isHeadshot:true})
ui.damage_result({targetId:a.id,hpLoss:8.5,ap:0})
a.hp=81.5
sync(room.state)
assert.deepEqual(state.floatTexts.map(t=>t.text),['爆头 -10!','-8.5'])
a.hp=70
sync(room.state)
assert.equal(state.floatTexts.at(-1).text,'-11.5')
a.hp=90
sync(room.state)
sync(room.state)
assert.equal(state.floatTexts.length,3)
ui.damage_result({targetId:a.id,hpLoss:4,ap:0})
a.hp=80
sync(room.state)
assert.deepEqual(state.floatTexts.slice(-2).map(t=>t.text),['-4','-6'])
a.hp=0;a.alive=false
sync(room.state)
a.hp=100;a.alive=true
sync(room.state)
assert.equal(state.floatTexts.at(-1).text,'-80')
assert.equal(state.floatTexts.length,6)
console.log('PASS 连击、爆头、旧服缺失回执、部分回执、无重复、回血与复活')
const broadcast=[]
room.broadcast=(type,data)=>{if(type==='damage_result')broadcast.push(data)}
Object.assign(a,{isBot:true,ap:0,alive:true,hp:100})
Object.assign(v,{isBot:false,ap:0,alive:true,hp:100})
for(const p of [a,v])Object.assign(room.getMeta(p.id),{invulnUntil:0,rollUntil:0})
room.applyDamage(a,v,12,'bot',false)
room.applyDamage(v,a,20,'player',true)
assert.deepEqual(broadcast.map(r=>[r.targetId,r.hpLoss,r.isHeadshot]),[[v.id,12,false],[a.id,20,true]])
console.log('PASS 联机真人与 Bot 双向伤害通知')
const {pushDamageFloat}=await import('../js/core/damageFloats.js')
const list=[]
for(const amount of [11.7,11.7,6.6])pushDamageFloat(list,{id:'a',cx:40,y:100},amount,4,amount===11.7)
assert.deepEqual(list.map(f=>f.text),['爆头 -11.7!','爆头 -11.7!','-6.6'])
assert.equal(new Set(list.map(f=>f.y)).size,3)

for(const isBot of [true,false]){
  const target=new Fighter('impact','test','red',isBot);
  Object.assign(target,{hp:100,ap:0,invulnTimer:0,rollTimer:0,vy:0,vx:0,onGround:true});
  for(let i=0;i<6;i++)target.takeDamage(2,84,-147,{id:'source',team:'blue'},false,1,false,null,'m870');
  assert.equal(target.hp,88);
  assert.equal(target.vy,-125);
  assert.equal(target.vx,320);
  assert.equal(target.onGround,false);
}

state.isOnline=false;state.grenades=[];state.fields=[];
const placer=new Fighter('placer','布设','blue',true);
Object.assign(placer,{x:400,y:220,onGround:true,onLadder:false,grenades:4,grenadeCd:0});
for(const kind of ['trap','claymore','antiTank']){
 placer.throwableId=kind;placer.grenadeCd=0;placer.throwGrenade();
 assert.equal(state.grenades.length,0);
 const placed=state.fields.at(-1);
 assert.deepEqual([placed.kind,placed.x,placed.y],[kind,placer.cx,placer.y+placer.h]);
}
placer.throwableId='flash';placer.grenadeCd=0;placer.throwGrenade();
assert.equal(state.grenades[0].kind,'flash');
