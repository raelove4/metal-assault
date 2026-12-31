import assert from 'node:assert/strict';
import {MAPS_DB} from '../../js/config/maps.js';
import {hardpointMaps} from '../../js/config/objectiveZones.js';
import {GAMEPLAY_CONFIG as cfg} from '../../js/config/gameplay.js';
import {compileHardpoint} from '../../js/shared/hardpoint.js';
import {canOccupy} from '../../js/shared/hardpoint.js';
import {blastFactor} from '../../js/shared/damage.js';
import {HotBots} from '../../server/game/hotBots.js';
const teams=['blue','red'];
for(const mapId of hardpointMaps){
 const map=MAPS_DB[mapId],{zones}=compileHardpoint(map);
 for(const zone of zones.values()){
   const [part]=zone.parts,center=part.x+part.w/2;
   const orders=new HotBots(map),places=[];
   for(const team of teams){
     const allies=Array.from({length:5},(_,i)=>({id:team+i,isBot:true,team,x:center,y:part.bottom-46,inside:i<2}));
     orders.update({phase:'playing',current:zone.id,control:team,scores:{blue:0,red:0},
       pointLeftMs:30000,remainingMs:300000,elapsedMs:10000},allies);
     const tasks=[...orders.tasks.values()];
     const screen=tasks.find(t=>t.role==='screen').goal;
     assert(team==='blue'?screen.x>center:screen.x<center);
     places.push(tasks.filter(t=>t.role==='guard').map(t=>t.goal.x));
   }
   const exposure=[];
   for(const p of zone.parts)for(const s of p.spans)for(let x=s.left;x<s.end;x+=4){
     const unit={team:'blue',alive:true,hp:100,isBot:true,stance:'stand',x:x-13,y:p.bottom-46};
     if(!canOccupy(zone,unit,{now:0,invulnUntil:0,rollUntil:0,playing:true,participant:true,spectator:false,invincible:false}))continue;
     const hazard=map.barrels.some(b=>blastFactor(b.x+b.w/2,b.y+b.h/2,cfg.interactables.barrel.explosionRadius,unit)>0);
     const frag=blastFactor(center,part.bottom-1,cfg.grenade.explosionRadius,unit)>0;
     exposure.push({hazard,frag});
   }
   assert(exposure.length);
   console.log(mapId,zone.id,exposure.length,exposure.filter(x=>x.hazard).length,exposure.filter(x=>x.frag).length,places);
 }
}
