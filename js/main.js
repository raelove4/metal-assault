import { enterRange } from './ui/lobbyActions.js';
import { state, VIEW_W, VIEW_H } from './state.js';
import { initMatchState, updateWorld, cycleSpectateTarget } from './core/world.js';
import { render } from './render/renderer.js';
import { drawTacticalMap } from './render/tacticalMap.js';
import { initUI, setScreen, selectInGamePreset, syncInGameUI, togglePause } from './ui/gunsmith.js';
import { bootstrapAuthSession } from './core/authClient.js';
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

initDevGraphicsPanel();
initDevGameplayPanel();
initPracticePanel()

window.addEventListener('keydown', e => {
  if (state.currentScreen !== 'game') return;
  const code = e.code;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F1', 'F2', 'F3', 'F4', 'F5'].includes(code)) {
    e.preventDefault();
  }

  if (code === 'Escape') {
    if (state.showTacticalMap) {
      state.showTacticalMap = false;
      return;
    }
    if (state.matchState === 'ended') setScreen('lobby');
    else togglePause();
    return;
  }

  if (state.isPaused) return;

  if (code === 'KeyM' && !e.repeat && state.matchState !== 'ended') {
    state.showTacticalMap = !state.showTacticalMap;
    return;
  }

  state.keys[code] = true;

  if (state.matchState === 'ended' && code === 'Enter') {
    if (state.isOnline) setScreen('lobby');
    else initMatchState();
    return;
  }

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

    if (code === 'Digit1') state.player.switchWeapon(0);
    if (code === 'Digit2') state.player.switchWeapon(1);
    if (code === 'Digit3') state.player.switchWeapon(2);
    if (code === 'Digit4') state.player.switchWeapon(3);
    if (code === 'KeyR') state.player.startReload();
    if (code === 'KeyC') state.player.toggleProne();
    if (code === 'KeyQ') state.player.useGadget();
  }
});

window.addEventListener('blur',()=>{state.keys.Tab=false;});
window.addEventListener('keyup', e => { state.keys[e.code] = false; });

canvas.addEventListener('mousemove', e => {
  const rect = canvas.getBoundingClientRect();
  state.mouse.screenX = (e.clientX - rect.left) * (VIEW_W / rect.width);
  state.mouse.screenY = (e.clientY - rect.top) * (VIEW_H / rect.height);
});
canvas.addEventListener('mousedown', e => {
  if (state.currentScreen !== 'game' || state.isPaused) return;
  if (e.button === 0) { state.mouse.down = true; state.mouse.justPressed = true; }
  if (e.button === 2) { state.mouse.rightDown = true; }
});
window.addEventListener('mouseup', e => {
  if (e.button === 0) state.mouse.down = false;
  if (e.button === 2) state.mouse.rightDown = false;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  if (state.currentScreen !== 'game' || state.isPaused || !state.player?.alive) return;
  e.preventDefault();
  const dir = e.deltaY > 0 ? 1 : -1;
  const total = state.player.weapons.length || 4;
  for (let step = 1; step <= total; step++) {
    const next = (state.player.weaponIdx + dir * step + total * 4) % total;
    if (state.player.weapons[next]) {
      state.player.switchWeapon(next);
      break;
    }
  }
}, { passive: false });

function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (state.currentScreen === 'game') {
    const shouldFreeze = state.isPaused && (state.isBotMatch || state.currentModeId === 'practice');
    if (!shouldFreeze) {
      if (state.hitStopTimer > 0) state.hitStopTimer -= dt;
      else updateWorld(dt);
    }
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

document.getElementById('btn-practice-range')?.addEventListener('click', () => {
  state.isOnline = false;
  state.isBotMatch = false;
  enterRange(state);
  initMatchState();
  setScreen('game');
});

initUI();
bootstrapAuthSession();
requestAnimationFrame(loop);