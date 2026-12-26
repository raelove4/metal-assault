import { getMapData } from '../config/maps.js';
import { state } from '../state.js';
import { raycastSolid } from './physics.js';
import { decideBot } from '../shared/botAI.js';

export function getBotInput(bot, dt) {
  return decideBot(bot, dt, state, getMapData(state.currentMapId), raycastSolid);
}
