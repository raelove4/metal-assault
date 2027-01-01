// Node.js 24+。记录 Web Audio 调度，不连接真实声卡或外网。
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { AUDIO_CONFIG as cfg } from '../js/config/audioConfig.js';
import { WEAPONS_DB } from '../js/config/weapons.js';
import { VISUAL_CONFIG } from '../js/config/visualConfig.js';
import { GAMEPLAY_CONFIG } from '../js/config/gameplay.js';

registerHooks({resolve(s,c,next) {
  return s.startsWith('https:') ? {url:'data:text/javascript,export default {}',shortCircuit:true} : next(s);
}});
globalThis.window={location:{hostname:'localhost',search:''}};
globalThis.localStorage={getItem(){return null;},setItem(){}};
const {state}=await import('../js/state.js');
const a=await import('../js/core/audio.js');
const {notifyPlayerKill}=await import('../js/core/killFeedback.js');
const {initOnlineMatchState}=await import('../js/core/world.js');
const sources=[];
let buffers=0, contexts=0;
function param() {
  return { setTargetAtTime(v,t){assert(Number.isFinite(v));this.value=v}, setValueAtTime(v,t){ this.start=[v,t]; }, exponentialRampToValueAtTime(v,t){ this.end=[v,t]; } };
}
function node() { return {connect(dest){this.out=dest;return dest;}}; }
class Context {
  constructor(){contexts++;this.state='running';this.sampleRate=44100;this.currentTime=10;this.destination=node();}
  createGain(){return {...node(),gain:param()};}
  createBiquadFilter(){return {...node(),frequency:param()};}
  createBuffer(channels,len,rate){buffers++;return {duration:len/rate,getChannelData:()=>new Float32Array(len)};}
  createOscillator(){return {...node(),frequency:param(),start(t){this.begin=t;sources.push(this);},stop(t){this.end=t;}};}
  createBufferSource(){return {...this.createOscillator(),playbackRate:param()};}
  createStereoPanner(){return {...node(),pan:param()};}
}
function count(fn) {const n=sources.length; fn();return sources.length-n;}
function near(x,y){assert(Math.abs(x-y)<1e-8,[x,y].join(' vs '));}
assert.equal(a.calcDistVolume(0,0),0.5);
state.player={cx:0,cy:0};
assert.equal(a.calcDistVolume(475,0),0.5);
assert.equal(a.calcDistVolume(1000,0),0);
assert.equal(a.calcDistVolume(0,0,0),0);
a.playHit();
window.AudioContext=class {constructor(){throw Error('disabled');}};
a.playHit();
window.AudioContext=Context;
a.playShoot('mp5',false,0.03);
a.playDoor(0.05);
a.playExplosion(0.04);
a.setSoundEnabled(false);
a.playKill();
assert.equal(contexts,0);
a.setSoundEnabled(true);
for(const id of Object.keys(WEAPONS_DB)) {
  assert(Object.hasOwn(cfg.weaponSounds,id));
  assert.equal(count(()=>a.playShoot(id)), WEAPONS_DB[id].isMelee?1:2);
}
assert.equal(buffers,1);
const weaponBus=sources.at(-1).out.out.out;
a.setAudioLevel('weapons',0.25);
assert.equal(weaponBus.gain.value,0.25);
a.setAudioLevel('master',0.75);
a.setSoundEnabled(false);
assert.equal(weaponBus.out.gain.value,0);
assert.equal(count(()=>a.playStreak()),0);
a.setSoundEnabled(true);
assert.equal(weaponBus.out.gain.value,0.75);
a.setAudioLevel('weapons',-1);
assert.equal(count(()=>a.playReload()),0);
assert.equal(count(()=>a.playHit(true)),2);
assert.equal(sources.at(-1).begin,10.02);
a.setAudioLevel('scene',0);
assert.equal(count(()=>a.playExplosion()),0);
a.resetAudioMix();
assert.deepEqual(a.getAudioMix(),cfg.mix);
assert.equal(weaponBus.gain.value,1);
for(const fn of [a.playDoor,a.playExplosion,a.playReload,a.playKill,a.playRevenge,a.playStreak,
    ()=>a.playGadget('sonar_pulse'),()=>a.playGadget('stim'),()=>a.playRoundEnd(true),()=>a.playRoundEnd(false)]) {
  assert(count(fn)>0);
}
assert(sources.every(s=>s.end>s.begin));
assert.equal(contexts,1);
const bot={isBot:true,cx:475,cy:0};
a.playWeaponSound(bot,{id:'m4a1',soundMult:0.5});
near(sources.at(-1).out.gain.start[0],0.5*0.65*0.5*0.28*0.75);
assert.equal(count(()=>a.playWeaponSound(bot,{id:'m4a1',soundMult:0})),0);
console.log('PASS 音量总线、静音、距离、分组、全部武器、提示音与不可用降级');

const callbacks={};
const players=new Map(['me','enemy'].map((id,i)=>[id,{id,name:id,alive:true,team:i?'red':'blue',hp:100,ap:0,x:100+475*i,y:100,stance:'stand'}]));
const room={sessionId:'me',state:{players,modeId:'tdm',mapId:'port_s',matchState:'playing'},
  send(){},onStateChange(){},onMessage(k,fn){callbacks[k]=fn;}};
initOnlineMatchState(room);
const shot={senderId:'enemy',weaponId:'m4a1',x:575,y:110,angle:0};
callbacks.shoot(shot);
assert.equal(sources.at(-1).type,'sawtooth');
near(sources.at(-1).out.gain.start[0],0.5*0.7*0.28*0.75);
callbacks.shoots_batch([{...shot,suppressed:true}]);
assert.equal(sources.at(-1).type,'triangle');
const enemy=state.fighters.find(f=>f.id==='enemy');
assert.equal(enemy.radarRevealTimer,GAMEPLAY_CONFIG.radar.firingRevealSec);
state.nemesisId='enemy';
state.player.multiKill=1;
state.player.streak=2;
state.announcements=[];
a.setSoundEnabled(false);
callbacks.kill({killerId:'me',victimId:'enemy',victimName:'enemy',weaponId:'m4a1'});
assert.equal(state.announcements.length,2);
assert.equal(state.announcements[0].sub,'成功淘汰宿敌 enemy');
assert.equal(state.announcements[1].life,VISUAL_CONFIG.hud.announcements.multi[2].durationSec);
assert.equal(state.nemesisId,null);
assert.equal(state.player.multiKillTimer,GAMEPLAY_CONFIG.combat.multiKillWindow);
state.player.multiKill=3;
notifyPlayerKill(state.player,'enemy','enemy');
assert.equal(state.announcements.at(-1).sub,'4 连瞬间淘汰');
state.player.multiKill=0;
notifyPlayerKill(state.player,'enemy','enemy');
assert.equal(state.announcements.at(-1).title,VISUAL_CONFIG.hud.announcements.streak[5].title);
console.log('PASS 远端普通/消音开火、雷达独立、静音时复仇及连杀优先级');

const {vehicleSound,warning}=await import('../js/vehicles/sound.js');
const {Battle}=await import('../js/vehicles/simulation.js');
const {vehicles}=await import('../js/config/vehicles.js');
const {discharge}=await import('../js/config/vehicleAudio.js');
const game=new Battle('runway'),listener=game.add('driver','测试','blue');
const sound=vehicleSound(),tank=game.cars[0];
game.board(listener,tank);
const update=now=>sound.update(game,listener,now);
const active=()=>sources.filter(x=>x.loop&&!x.end);
assert.equal(count(()=>update(0)),0);
a.resetAudioMix();a.setSoundEnabled(true);
update(100);assert.equal(active().length,2);
const motor=active()[1],idle=motor.playbackRate.value;
tank.vx=100;update(155);assert.equal(active().length,3);
assert.ok(motor.playbackRate.value>idle);
game.event('fire',tank.x,tank.y,'shell',listener.id,{model:'tank'});
assert.equal(count(()=>update(160)),discharge.shell.length);
assert.equal(count(()=>update(170)),0);
tank.hp=90;assert.equal(warning(game,listener)[0],'critical');
tank.warning=1;tank.from=tank.x+200;tank.fromY=tank.y;
assert.equal(warning(game,listener)[0],'tracked');
tank.warning=2;assert.equal(warning(game,listener)[0],'inbound');
assert.ok(count(()=>update(180))>0);
assert.ok(sources.at(-1).out.out.pan.value>0);
assert.equal(count(()=>update(185)),0);
a.setAudioLevel('motors',0);update(250);assert.equal(active().length,1);
sound.pause();assert.equal(active().length,0);
a.resetAudioMix();
game.leave(listener,true);
listener.lock=.5;assert.equal(warning(game,listener)[0],'acquire');
listener.lock=1;assert.equal(warning(game,listener)[0],'locked');
listener.lock=0;
for(const v of game.cars.filter(v=>v.team==='blue')){
 game.board(listener,v);
 for(const gun of vehicles[v.type].guns)assert.ok(discharge[gun]);
 update(300+v.id*60);
 assert.equal(active().length,vehicles[v.type].air?3:v.type==='gun'?1:v.vx?3:2);
 game.leave(listener,true);sound.pause();
}
assert.equal(active().length,0);
assert.equal(contexts,1);
console.log('PASS 七车型声源、转速、告警优先级、声像、重复帧、静音与释放');
