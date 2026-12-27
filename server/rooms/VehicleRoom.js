import colyseus from 'colyseus';
import {Battle,clean} from '../../js/vehicles/simulation.js';
import {normalizeLook} from '../../js/render/assets/wardrobe.js';
import {PROTOCOL} from '../../js/shared/version.js';

export class VehicleRoom extends colyseus.Room{
 onCreate({arena}){
  if(!['bridge','runway','armor'].includes(arena))throw Error('战场无效');
  this.maxClients=10;
  const game=this.game=new Battle(arena);
  this.last=new Map();
  for(const team of ['blue','red'])for(let i=0;i<5;i++)this.fill(team,i);
  this.onMessage('drive',(client,packet)=>{
   if(!packet||typeof packet!=='object')return;
   const id=client.sessionId,u=clean(packet),prev=game.inputs.get(id);
   if(prev)for(const k of ['use','seat','jump','flare','frag','reload','slot'])u[k]||=prev[k];
   game.inputs.set(id,u);this.last.set(id,game.time);
  });
  let frames=0,elapsed=0;
  this.setSimulationInterval(ms=>{
   if(!this.last.size||game.over)return;
   elapsed+=Math.min(ms,100);
   for(const [id,t] of this.last)if(game.time-t>.45)game.inputs.delete(id);
   while(elapsed>=1000/60){elapsed-=1000/60;game.step()}
   if(++frames%2&&!game.over)return;
   const {people,cars,shots,walls,time,events,score,over}=game;
   const actors={};
   for(const [id,{w,...p}] of Object.entries(people))actors[id]=p;
   this.broadcast('frame',{people:actors,cars,shots,walls,time,events,score,over:over||''});
   if(over)this.lock();
  },1000/40);
 }
 onAuth(client,o){return o.protocol===PROTOCOL}
 fill(team,i){
  this.game.add(team+i,'支援 '+(i+1),team,{},true);
 }
 onJoin(client,o){
  const g=this.game,all=Object.values(g.people);
  const bot=all.filter(p=>p.bot).sort((a,b)=>all.filter(p=>p.bot&&p.team===b.team).length-all.filter(p=>p.bot&&p.team===a.team).length)[0];
  g.remove(bot.id);
  const p=g.add(client.sessionId,String(o.name||'驾驶员').slice(0,14),bot.team,o.kit,false,normalizeLook(o.look),o.skins);
  if(g.map.only){g.leave(p,true);p.choice=String(o.choice||'').slice(0,10);g.assign(p)}
  this.last.set(p.id,g.time);
 }
 onLeave(client){
  const g=this.game,p=g.people[client.sessionId];if(!p)return;
  g.remove(p.id);this.last.delete(p.id);
  for(let i=0;i<5;i++)if(!g.people[p.team+i]){this.fill(p.team,i);break}
 }
}
