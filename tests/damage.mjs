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
function msg(name,data){events[name](client,data)}
msg('grenade',{launchId:1})
msg('blast',{launchId:1,x:110,y:110})
msg('blast',{launchId:1,x:110,y:110})
assert.equal(a.hp,65);assert.equal(v.hp,0);assert.equal(mate.hp,100)
assert.equal(a.kills,1);assert.equal(room.state.blueScore,1)
assert.equal(out.filter(x=>x[0]==='damage_result').length,2)
a.hp=10
msg('shoot',{weaponId:'rpg',launchId:2})
msg('blast',{launchId:2,x:110,y:110})
assert.equal(a.deaths,1);assert.equal(a.kills,1);assert.equal(room.state.blueScore,1)
assert.equal(timers.length,2)
Object.assign(a,{hp:100,alive:true});Object.assign(v,{hp:100,alive:true,ap:50})
const meta=room.getMeta(v.id);meta.blastResist=.5
room.applyBlast(a,110,110,120,100,'手雷')
assert.equal(v.hp,57.5);assert.equal(v.ap,42.5)
meta.rollUntil=Date.now()+2000;msg('hit',{targetId:v.id,dmg:20});assert.equal(v.hp,57.5);meta.rollUntil=0
msg('hit',{targetId:v.id,dmg:20,apDmgMult:2});assert.equal(v.hp,40.5);assert.equal(v.ap,36.5)
const f=new Fighter('local','test','red',true)
Object.assign(f,{hp:100,ap:50,invulnTimer:0,rollTimer:0,x:100,y:100,armor:{blastResist:.25},perkMods:{blastResistAdd:.3}})
state.player={cx:110,cy:110,team:'blue'};state.fighters=[f];state.isOnline=false
triggerExplosion(110,110,120,100,0,state.player)
assert.equal(f.hp,57.5);assert.equal(f.ap,42.5)
f.takeDamage(20,0,0,state.player,false,2)
assert.equal(f.hp,v.hp);assert.equal(f.ap,v.ap)
room.state.modeId='solo';mate.alive=false; a.hp=v.hp=5
let outcome;room.finishRound=w=>outcome=w
room.applyBlast(a,110,110,120,100,'手雷')
assert.equal(outcome,'draw')
console.log('PASS')
room.state.modeId='tdm'
Object.assign(a,{alive:true,hp:100,ap:0,x:0,y:0})
Object.assign(v,{alive:true,hp:100,ap:0,x:960,y:546})
meta.blastResist=0
msg('barrel_boom',{idx:0});msg('barrel_boom',{idx:0})
assert.equal(v.hp,20)
Object.assign(v,{hp:100,ap:0,x:100,y:100})
Object.assign(a,{x:30,y:100,isBot:true})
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
initOnlineMatchState({sessionId:v.id,state:room.state,onMessage(k,cb){ui[k]=cb},send(){},onStateChange(){}})
ui.damage_result({targetId:a.id,hpLoss:42.5,ap:10,isHeadshot:false})
assert.equal(state.floatTexts.at(-1).text,'-42.5')
console.log('BARREL BOT UI PASS')
