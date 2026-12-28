import {isPracticeMode} from './progression.js';
import {creditKill,newHighlights} from './highlights.js';
import { state } from '../state.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { VISUAL_CONFIG } from '../config/visualConfig.js';
import { playKill, playRevenge, playStreak } from './audio.js';

function announce(style, sub = style.sub) {
  const { title, color, durationSec } = style;
  state.announcements.push({ title, sub, color, life: durationSec, maxLife: durationSec });
}

// 同一击杀只调用一次。复仇可以叠加，多杀优先于连续存活击杀。
export function notifyPlayerKill(player, victimId, victimName, event) {
  const rules = VISUAL_CONFIG.hud.announcements;
  playKill();
  if(isPracticeMode())return false;
  const revenge = state.nemesisId != null && state.nemesisId === victimId;
  if (revenge) {
    state.nemesisId = null;
    announce(rules.revenge, rules.revenge.sub.replace('{name}', () => victimName));
    playRevenge();
  }
  player.streak++;
  player.multiKill++;
  player.multiKillTimer = GAMEPLAY_CONFIG.combat.multiKillWindow;
  const style = rules.multi[player.multiKill] ||
    (player.multiKill >= rules.ultra.minimum ? rules.ultra : rules.streak[player.streak]);
  if (style) {
    announce(style, style.sub.replace('{count}', String(player.multiKill)));
    playStreak();
  }
  creditKill(state.highlights??=newHighlights(),player,victimName,revenge,event);
  return revenge;
}
