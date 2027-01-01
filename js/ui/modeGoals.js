import {ONLINE} from '../config/channel.js';
import {GAME_MODES,modeGoal,goalField} from '../config/modes.js';
import {rules} from '../config/vehicles.js';
import {resolveMatchEndpoint} from '../config/networkConfig.js';

// 仅覆盖显示值，不修改离线模拟、判定或模式对象。
let goals={},revision=0;
export function displayMode(mode,online){
  const n=online&&goals[mode.id];
  const key=goalField(mode);
  return Number.isSafeInteger(n)&&n>0&&n!==mode[key]?{...mode,[key]:n}:mode;
}
function text(id){
  const m=GAME_MODES[id]||{id,targetKills:rules.score};
  return modeGoal(displayMode(m,true));
}
export const goalTag=id=>`<span data-goal="${id}">${text(id)}</span>`;
export async function refreshGoals(){
  if(!ONLINE)return;
  const rev=++revision;
  try{
    const base=resolveMatchEndpoint(window.location).replace(/^ws/,'http');
    const res=await fetch(new URL('/api/mode-goals',base),{cache:'no-store',credentials:'omit'});
    if(!res.ok)return;
    const fresh=await res.json();
    if(rev!==revision||!fresh||typeof fresh!=='object')return;
    goals=fresh;
    for(const el of document.querySelectorAll('[data-goal]'))el.textContent=text(el.dataset.goal);
  }catch{ /* 旧服或离线时沿用本地配置或最近一次成功读数。 */ }
}
