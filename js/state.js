import {storageKey} from './core/profileStorage.js';
import { AUDIO_CONFIG } from './config/audioConfig.js';
import { VIEW_CONFIG } from './config/visualConfig.js';
import { GAME_MODES } from './config/modes.js';
import { GAMEPLAY_CONFIG } from './config/gameplay.js';
import { DEFAULT_PRESETS } from './config/weapons.js';

export const VIEW_W = VIEW_CONFIG.width;
export const VIEW_H = VIEW_CONFIG.height;
export const ZOOM = VIEW_CONFIG.zoom;
export const WORLD_VIEW_W = VIEW_W / ZOOM;
export const WORLD_VIEW_H = VIEW_H / ZOOM;

export function loadPresets() {
  try {
    const saved = localStorage.getItem(storageKey('ma_h5_presets_v2'));
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length === 5) {
        return parsed.map((p, i) => ({
          ...DEFAULT_PRESETS[i],
          ...p,
          attachments: { ...(p.attachments ?? DEFAULT_PRESETS[i].attachments) },
          perks: { ...DEFAULT_PRESETS[i].perks, ...(p.perks || {}) }
        }));
      }
    }
  } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT_PRESETS));
}

export const state = {
  currentScreen: 'lobby',
  editingPresetIdx: 0,
  activePresetIdx: 0,
  pendingPresetIdx: 0,
  gunsmithMidTab: 'attachments',
  presets: loadPresets(),

  camera: { x: 0, y: 160 },
  screenShake: 0,
  hitStopTimer: 0,

  currentModeId: 'tdm',
  currentMapId: 'port_s',
  botDifficulty: 'normal', // 'normal' | 'veteran'
  soundEnabled: AUDIO_CONFIG.enabled,
  isBotMatch: true,
  isOnline: false,
  isRoomHost: false,
  isPaused: false,

  matchState: 'countdown', // 'countdown' | 'playing' | 'round_end' | 'ended'
  countdownTimer: GAMEPLAY_CONFIG.match.countdownSec,
  goBannerTimer: 0,
  matchTimeLeft: GAME_MODES.tdm.timeLimitSec,
  roundNumber: 1,
  roundEndTimer: 0,
  roundEndText: '',
  roundEndColor: '#facc15',
  matchResult: null,
  matchSettlement: null,

  teamScore: { blue: 0, red: 0 },
  bullets: [],
  bulletTrails: [],
  grenades: [],
  particles: [],
  shells: [],
  floatTexts: [],
  killFeed: [],
  damageIndicators: [],
  announcements: [],
  deathReport: null,
  deathReportCollapsed: false,
  nemesisId: null,

  doors: [],
  barrels: [],
  supply: null,
  hitmarker: { timer: 0, isHeadshot: false },

  keys: {},
  mouse: { screenX: VIEW_W / 2, screenY: VIEW_H / 2, worldX: 0, worldY: 0, down: false, justPressed: false, rightDown: false },

  player: null,
  fighters: []
};

export function savePresets() {
  try {
    localStorage.setItem(storageKey('ma_h5_presets_v2',state.account), JSON.stringify(state.presets));
  } catch (e) {}
}