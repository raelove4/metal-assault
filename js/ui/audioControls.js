import { state } from '../state.js';
import {
  getAudioMix, setAudioLevel, resetAudioMix, setSoundEnabled, unlockAudio, playLayers, playHit, playDoor, playShoot
} from '../core/audio.js';

export function initAudioControls(button) {
  if (!button || document.getElementById('audio-mix')) return;
  const panel = document.createElement('details');
  panel.id = 'audio-mix';
  panel.innerHTML = '<summary>音量调节</summary>';
  const controls = {};
  const labels = { master:'总音量', weapons:'武器与换弹', motors:'引擎与旋翼', scene:'场景与爆炸', feedback:'战斗提示' };
  for (const [key, name] of Object.entries(labels)) {
    const label = document.createElement('label');
    label.textContent = name;
    const slider = document.createElement('input');
    Object.assign(slider, { type:'range', min:0, max:100, step:1, id:'mix-' + key });
    slider.setAttribute('aria-label', name);
    const output = document.createElement('output');
    output.htmlFor.add(slider.id);
    slider.oninput = () => {
      setAudioLevel(key, slider.valueAsNumber / 100);
      output.value = slider.value + '%';
    };
    slider.onchange = () => {
      if (key === 'weapons') playShoot('m4a1');
      else if (key === 'motors') playLayers('motors', [{wave:'triangle',from:75,to:160,duration:.42,gain:.18,delay:0}]);
      else if (key === 'scene') playDoor();
      else playHit();
    };
    label.append(slider, output);
    panel.append(label);
    controls[key] = {slider, output};
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = '恢复默认音量';
  panel.append(reset);
  button.insertAdjacentElement('afterend', panel);
  function refresh() {
    button.textContent = state.soundEnabled ? '🔊 战斗音效：开启' : '🔇 战斗音效：关闭';
    button.setAttribute('aria-pressed', state.soundEnabled);
    for (const [key, value] of Object.entries(getAudioMix())) {
      const {slider, output} = controls[key];
      slider.value = Math.round(value * 100);
      output.value = slider.value + '%';
    }
  }
  reset.onclick = () => { resetAudioMix(); refresh(); };
  button.onclick = () => { setSoundEnabled(!state.soundEnabled); refresh(); };
  panel.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
  // 有些浏览器只允许在明确的用户手势中启动音频。
  const unlock = () => {
    if (!unlockAudio()) return;
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  refresh();
}
