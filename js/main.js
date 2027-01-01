import {world3d} from './render/world3d.js';
import {meter,stopMeter} from './render/performance.js';
import {renderConfig} from './render/renderConfig.js';
import {mountTouch} from './ui/touchPad.js';
import {touch,assistAngle} from './core/touch.js';
import {throwable} from './shared/tactical.js';
import {raycastSolid} from './core/physics.js';
import {RELEASE,ONLINE,TOY} from './config/channel.js';
import {backKey} from './ui/backKey.js';
import {reportHit} from './render/afterAction.js';
import {boardOpen} from './render/combatInfo.js';
import {startWorldClock} from './core/worldClock.js';
import {nearbyWeapon} from './render/weaponPoints.js';
import {combatAction,reconnecting} from './net/network.js';
import {initCourse,syncCourse} from './ui/tutorial.js';
import {actionFor,prefs} from './core/preferences.js';
import {initSettings} from './ui/settings.js';
import { enterRange } from './ui/lobbyActions.js';
import { state, VIEW_W, VIEW_H, ZOOM } from './state.js';
import { initMatchState, updateWorld, cycleSpectateTarget } from './core/world.js';
import { render } from './render/renderer.js';
import { drawTacticalMap } from './render/tacticalMap.js';
import { initUI, redeployArms, setScreen, selectInGamePreset, syncInGameUI, togglePause } from './ui/gunsmith.js';
import { bootstrapAuthSession, startToyIdentity } from './core/authClient.js';
import { initDevGraphicsPanel } from './render/devGraphicsPanel.js';
import { initDevGameplayPanel } from './ui/devGameplayPanel.js';
import { initPracticePanel } from './ui/practicePanel.js';


const canvas = document.getElementById('gameCanvas');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
canvas.parentElement.style.width = `${VIEW_W}px`;
canvas.parentElement.style.aspectRatio = `${VIEW_W} / ${VIEW_H}`;
const ctx = canvas.getContext('2d');
let lastTime = performance.now();

const held=new Set();
const logical=k=>k.startsWith('@')?k.slice(1):actionFor(k);
const pad=mountTouch(document.body,{
  clear:releaseAll,pause:togglePause,
  forward:()=>state.player.facing<0?Math.PI:0,
  key(k,on){
    if(on)press({target:canvas,preventDefault(){}},'@'+k);
    else release('@'+k);
  },
  aim(a,length,steer){
    const p=state.player,cam=state.camera;
    if(!p?.alive)return;
    const visible=f=>{
      const x=(f.cx-cam.x)*ZOOM,y=(f.cy-cam.y)*ZOOM;
      return x>=0&&x<=VIEW_W&&y>=0&&y<=VIEW_H;
    };
    const angle=touch.assist&&steer&&!state.keys.KeyG?assistAngle(a,state,raycastSolid,visible):a;
    state.mouse.touchAngle=angle;
    state.mouse.screenX=(p.cx-cam.x)*ZOOM+Math.cos(angle)*265;
    state.mouse.screenY=(p.cy-cam.y)*ZOOM+Math.sin(angle)*265;
  }
});
function footControls(){
 const p=state.player;
 if(!pad.enabled||state.currentScreen!=='game'||!p||state.isPaused||state.matchState==='ended'||reconnecting()||
    document.querySelector('dialog[open],#practice-armory-modal[style*="display: flex"]'))return null;
 if(state.showTacticalMap)return {group:'map',map:true};
 if(!p.alive||state.matchState!=='playing')return {group:'spectate',dead:true};
 const near=nearbyWeapon(state);
 return {group:'foot',move:true,gun:true,vertical:'ladder',alt:p.weapon?.hasScope?'开镜':'取消',
   use:near&&!near.reason?'拾取':null,throwLabel:throwable(p.throwableId).short,
   practice:state.currentModeId==='practice',radio:state.isOnline&&!prefs.noRadio,
   mode:state.currentModeId,phase:state.hardpoint?.phase,
   selected:'Digit'+[1,2,3,6][p.weaponIdx]};
}
const syncHints=initSettings(releaseAll);
if(!RELEASE){initDevGraphicsPanel();initDevGameplayPanel();}
initPracticePanel();
function releaseAll(){
  state.mouse.touchAngle=null;
  held.clear();
  for(const key in state.keys)state.keys[key]=false;
  state.mouse.down=state.mouse.justPressed=state.mouse.rightDown=false;
  if(state.player?.isAimingGrenade)state.player.cancelGrenadeAim();
}
function release(physical){
  held.delete(physical);
  const code=logical(physical);
  if(!code||[...held].some(k=>logical(k)===code))return;
  state.keys[code]=false;
  if(code==='Mouse0')state.mouse.down=false;
  if(code==='Mouse2')state.mouse.rightDown=false;
}
function press(e,physical){
  if(state.currentScreen!=='game'||e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return;
  const code=['Escape','Enter'].includes(physical)?physical:logical(physical);
  if(!code){
    if(!state.isPaused&&/^(F[1-5]|Space|Tab|ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/.test(physical))e.preventDefault();
    return;
  }
  if(code==='Escape'){
    if(e.repeat)return;
    releaseAll();
    if(state.matchState==='ended')setScreen('lobby');
    else if(state.showTacticalMap)state.showTacticalMap=false;
    else togglePause();
    return;
  }
  if(reconnecting()||state.isPaused||e.target.closest?.('input,select,textarea,[contenteditable]'))return;
  e.preventDefault();
  if(e.repeat||held.has(physical))return;
  if(code==='Enter'){
    if(state.matchState==='ended'){
      if(!state.isOnline)initMatchState();
      else if(['arms_race','hardpoint'].includes(state.currentModeId))redeployArms();
    }
    return;
  }
  held.add(physical);
  if(state.keys[code])return;
  state.keys[code]=true;
  if(code==='KeyM'&&state.matchState!=='ended'){
    state.showTacticalMap=!state.showTacticalMap;
    return;
  }
  if(code==='KeyB'||code==='KeyT'){
    window.dispatchEvent(new CustomEvent('practice-command',{detail:code}));return;
  }
  if(code==='Mouse0'){state.mouse.down=true;state.mouse.justPressed=true;return}
  if(code==='Mouse2'){state.mouse.rightDown=true;return}

  if (code === 'F1') selectInGamePreset(0);
  if (code === 'F2') selectInGamePreset(1);
  if (code === 'F3') selectInGamePreset(2);
  if (code === 'F4') selectInGamePreset(3);
  if (code === 'F5') selectInGamePreset(4);

  if (state.matchState === 'playing') {
    if (state.player && !state.player.alive) {
      if (!e.repeat) {
        if (code === 'KeyA' || code === 'ArrowLeft') cycleSpectateTarget(-1);
        if (code === 'KeyD' || code === 'ArrowRight') cycleSpectateTarget(1);
      }
      return;
    }

    if(code==='KeyE'&&!state.showTacticalMap){
      const near=nearbyWeapon(state);
      if(near&&!near.reason){
        const {id,generation}=near.point;
        combatAction('take_weapon',{id,generation,life:state.player.deaths});
      }
    }
    if (code === 'Digit1') state.player.switchWeapon(0);
    if (code === 'Digit2') state.player.switchWeapon(1);
    if (code === 'Digit3') state.player.switchWeapon(2);
    if (code === 'Digit6') state.player.switchWeapon(3);
    if (code === 'KeyV' && !state.showTacticalMap && state.player.quickMelee()){
      state.mouse.down=state.mouse.justPressed=state.mouse.rightDown=false;
    }
    if (code === 'KeyR') state.player.startReload();
    if (code === 'KeyC') state.player.toggleProne();
    if (code === 'KeyQ') state.player.useGadget();
  }
}
window.addEventListener('keydown',e=>{
  if(!backKey(e,state.currentScreen)&&!e.defaultPrevented)press(e,e.code);
});
window.addEventListener('blur',releaseAll);
window.addEventListener('keyup',e=>release(e.code),true);
window.addEventListener('clear-game-input',releaseAll);
canvas.addEventListener('mousemove', e => {
  if(pad.enabled&&e.sourceCapabilities?.firesTouchEvents)return;
  pad.mouse();state.mouse.touchAngle=null;
  const rect = canvas.getBoundingClientRect();
  state.mouse.screenX = (e.clientX - rect.left) * (VIEW_W / rect.width);
  state.mouse.screenY = (e.clientY - rect.top) * (VIEW_H / rect.height);
});
canvas.addEventListener('mousedown',e=>{
  if(pad.enabled&&e.sourceCapabilities?.firesTouchEvents)return;
  if(state.matchState!=='ended')press(e,'Mouse'+e.button);
});
canvas.addEventListener('click',e=>{
  if(e.button!==0||state.currentScreen!=='game'||state.matchState!=='ended'||!state.matchResult||boardOpen(state)||state.isPaused)return;
  const r=canvas.getBoundingClientRect();
  if(reportHit(state,(e.clientX-r.left)*VIEW_W/r.width,(e.clientY-r.top)*VIEW_H/r.height)){
    releaseAll();
    setScreen('lobby');
  }
});
window.addEventListener('mouseup',e=>release('Mouse'+e.button),true);
canvas.addEventListener('auxclick',e=>e.preventDefault());
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  if (state.currentScreen !== 'game' || state.isPaused || !state.player?.alive) return;
  e.preventDefault();
  if(!prefs.wheel)return;
  const dir = (e.deltaY > 0 ? 1 : -1)*(prefs.invert?-1:1);
  const total = state.player.weapons.length || 4;
  for (let step = 1; step <= total; step++) {
    const next = (state.player.weaponIdx + dir * step + total * 4) % total;
    if (state.player.weapons[next]) {
      state.player.switchWeapon(next);
      break;
    }
  }
}, { passive: false });

window.addEventListener('world-lobby',()=>{
  world3d?.leave();stopMeter(document.body);
});
function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  pad.update(footControls());
  const gl=renderConfig.get('renderBackend')==='3d'&&world3d;
  meter(document.body,now,state.currentScreen==='game'&&state.matchState==='playing'&&!state.isPaused&&!reconnecting(),
    gl?'3D':'2D',gl?.renderer?.info.render);
  if (state.currentScreen === 'game') {
    const shouldFreeze = state.isPaused && (state.isBotMatch || state.currentModeId === 'practice');
    if (!shouldFreeze&&!reconnecting()) {
      if (state.hitStopTimer > 0) state.hitStopTimer -= dt;
      else {updateWorld(dt);pad.sampled()}
    }
    if(state.tutorial)syncCourse(dt);
    syncInGameUI();
    render(ctx);
    if (state.showTacticalMap && !state.isPaused && state.matchState !== 'ended') {
      drawTacticalMap(ctx);
    }
  } else if (state.showTacticalMap) {
    state.showTacticalMap = false;
  }
  requestAnimationFrame(loop);
}

function openRange(){
  state.isOnline = false;
  state.isBotMatch = false;
  enterRange(state);
  initMatchState();
  setScreen('game');
}
document.getElementById('btn-practice-range').addEventListener('click',openRange);
initCourse({enter:openRange,lobby:()=>setScreen('lobby'),restart:()=>{releaseAll();initMatchState()}});
if(ONLINE)startWorldClock();
if(TOY)window.addEventListener('toy-online',startWorldClock,{once:true});
initUI();
syncHints();
if(TOY)startToyIdentity();else bootstrapAuthSession();
requestAnimationFrame(loop);