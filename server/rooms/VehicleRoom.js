import colyseus from 'colyseus';
import {Battle,clean} from '../../js/vehicles/simulation.js';
import {normalizeLook} from '../../js/render/assets/wardrobe.js';
import {PROTOCOL} from '../../js/shared/version.js';

export class VehicleRoom extends colyseus.Room{
 onCreate({arena,password,fillBots}){
  if(!['bridge','runway','armor'].includes(arena))throw Error('战场无效');
  this.maxClients=10;
  this.custom=this.roomName==='combined_private';
  if(this.custom)this.setPrivate(true);
  this.password=this.custom?String(password||'').slice(0,32):'';
  this.fillBots=fillBots!==false;
  const game=this.game=new Battle(arena);
  this.last=new Map();this.started=false;this.countdown=8;
  this.onMessage('start',client=>{
   if(this.custom&&client.sessionId===this.host&&(this.fillBots||this.last.size>=2))this.begin();
  });
  this.onMessage('drive',(client,packet)=>{
   if(!this.started||!packet||typeof packet!=='object')return;
   const id=client.sessionId,u=clean(packet),prev=game.inputs.get(id);
   if(prev)for(const k of ['use','seat','jump','flare','frag','reload','slot','roll','gadget'])u[k]||=prev[k];
   game.inputs.set(id,u);this.last.set(id,game.time);
  });
  let frames=0,elapsed=0,heartbeat=0;
  this.setSimulationInterval(ms=>{
   if(!this.last.size||game.over)return;
   if(!this.started){
    if(!this.custom&&this.last.size>=2&&this.fillBots)this.countdown-=ms/1000;
    if(!this.custom&&(this.last.size===10||this.countdown<=0))this.begin();
    else{
     if((heartbeat-=ms)<=0){
      heartbeat=250;
      this.broadcast('lobby',{arena,host:this.host,custom:this.custom,fill:this.fillBots,seconds:Math.ceil(this.countdown),
       players:Object.values(game.people).map(({team,name})=>({team,name}))});
     }
     return;
    }
   }
   elapsed+=Math.min(ms,100);
   for(const [id,t] of this.last)if(game.time-t>.45)game.inputs.delete(id);
   while(elapsed>=1000/60){elapsed-=1000/60;game.step()}
   if(++frames%2&&!game.over)return;
   const {people,cars,shots,walls,time,events,score,over}=game;
   const actors={};
   for(const [id,{w,stock,hits,...p}] of Object.entries(people))actors[id]=over?{...p,stats:people[id].stats}:p;
   this.broadcast('frame',{arena,custom:this.custom,people:actors,cars,shots,walls,time,events,score,over:over||''});
  },1000/40);
 }
 begin(){
  if(this.started)return;
  this.started=true;this.lock();
  if(this.fillBots)for(const team of ['blue','red']){
   const count=Object.values(this.game.people).filter(p=>p.team===team).length;
   for(let i=count;i<5;i++)this.fill(team,i);
  }
 }
 onAuth(client,o){return !this.started&&o.protocol===PROTOCOL&&(!this.password||this.password===o.password)}
 fill(team,i){this.game.add(team+i,'支援 '+(i+1),team,{},true)}
 onJoin(client,o){
  const g=this.game,all=Object.values(g.people);
  const team=all.filter(p=>p.team==='blue').length<=all.length/2?'blue':'red';
  const p=g.add(client.sessionId,String(o.name||'驾驶员').slice(0,14),team,o.kit,false,normalizeLook(o.look),o.skins);
  if(g.map.only){g.leave(p,true);p.choice=String(o.choice||'').slice(0,10);g.assign(p)}
  this.host||=p.id;this.countdown=8;this.last.set(p.id,g.time);
 }
 onLeave(client){
  const g=this.game,p=g.people[client.sessionId];if(!p)return;
  g.remove(p.id);this.last.delete(p.id);
  if(this.host===p.id)this.host=this.last.keys().next().value;
  if(!this.started){
   this.countdown=8;
   const all=Object.values(g.people);
   for(const [i,a] of all.entries()){
    const team=i%2?'red':'blue';
    if(a.team!==team){g.leave(a,true);a.team=team;g.reset(a)}
   }
  }else if(this.fillBots&&!g.over){
   for(let i=0;i<5;i++)if(!g.people[p.team+i]){this.fill(p.team,i);break}
  }
 }
}
