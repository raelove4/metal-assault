import {GAME_MODES,getMapPool,isMatchMode} from './modes.js';
const config=(size,ids)=>({
 teamSize:size,requiredPlayers:size*2,maxWaitSec:size===1?30:60,
 botWaitSec:15,botGatherSec:5,successCountdownSec:5,fillBots:false,
 modeMapPool:ids.map(id=>({id,optional:false}))
});
export const queues={
 ...Object.fromEntries(['tdm','elimination','solo','arms_race','hardpoint'].filter(id=>isMatchMode(GAME_MODES[id])).map(id=>{
  const mode=GAME_MODES[id];
  return [id,config(mode.teamSize,getMapPool(mode))];
 })),
 combined:config(5,['bridge','runway']),armor:config(5,['armor'])
};
export const vehicles=id=>id==='combined'||id==='armor';
