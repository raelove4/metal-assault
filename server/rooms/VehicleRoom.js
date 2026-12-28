import {trainingSkins} from '../../js/config/vehicleSkins.js';
import colyseus from 'colyseus';
import {Battle,clean} from '../../js/vehicles/simulation.js';
import {normalizeLook} from '../../js/render/assets/wardrobe.js';
import {getSessionByToken} from '../services/auth.js';
import {checkedKit} from '../services/vehicleRules.js';
import {capture,encode} from '../../js/vehicles/snapshot.js';
import {PROTOCOL,REJOIN_SECONDS} from '../../js/shared/version.js';

export class VehicleRoom extends colyseus.Room{
 onCreate({arena,password,fillBots}){
  if(!['bridge','runway','armor'].includes(arena))throw Error('战场无效');
  this.maxClients=10;
  this.custom=this.roomName==='combined_private';
  if(this.custom)this.setPrivate(true);
  this.password=this.custom?String(password||'').slice(0,32):'';
  this.fillBots=fillBots!==false;
  const game=this.game=new Battle(arena);
  this.seq=0;this.accounts=new Map();
  this.onMessage('sync',client=>{
   const p=game.people[client.sessionId];
   if(!p||!this.started||p.nextSync>game.time)return;
   Object.defineProperty(p,'nextSync',{value:game.time+1,configurable:true});
   this.sendFull(client);
  });
  this.last=new Map();this.started=false;this.countdown=8;
  this.onMessage('start',client=>{
   if(this.custom&&client.sessionId===this.host&&(this.fillBots||this.last.size>=2))this.begin();
  });
  this.onMessage('preset',(client,index)=>{
   if(this.started)game.select(game.people[client.sessionId],index);
  });
  this.onMessage('latency',(client,stamp)=>{
   if(Number.isFinite(stamp))client.send('latency',stamp);
  });
  this.onMessage('drive',(client,packet)=>{
   if(game.time<0||!this.started||!packet||typeof packet!=='object')return;
   const id=client.sessionId,u=clean(packet),prev=game.inputs.get(id);
   const p=game.people[id];
   if(!p||p.offline||!Number.isSafeInteger(packet.seq)||packet.seq<1||packet.seq<=(p.ack||0))return;
   p.ack=packet.seq;
   if(!p.hp||p.waiting){game.inputs.delete(id);return}
   if(u.use){
    u.seated=packet.seated;u.vehicle=packet.vehicle;
    if(!Number.isInteger(u.seated)||!Number.isInteger(u.vehicle))u.use=false;
   }
   if(prev?.use){u.seated=prev.seated;u.vehicle=prev.vehicle}
   if(prev)for(const k of ['use','seat','jump','flare','frag','reload','slot','roll','gadget','melee'])u[k]||=prev[k];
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
   const current=capture(game,this.custom);
   this.broadcast('frame',encode(current,this.previous,++this.seq));
   this.previous=current;
  },1000/40);
 }
 sendFull(client){
  client.send('frame',{seq:this.seq,full:capture(this.game,this.custom)});
 }
 begin(){
  if(this.started)return;
  this.started=true;this.lock();this.game.deploy();
  if(this.fillBots)for(const team of ['blue','red']){
   const count=Object.values(this.game.people).filter(p=>p.team===team).length;
   for(let i=count;i<5;i++)this.fill(team,i);
  }
 }
 async onAuth(client,o){
  if(this.started||o.protocol!==PROTOCOL||o.vehicleSync!==1||this.password&&this.password!==o.password)return false;
  const session=typeof o.accountToken==='string'&&o.accountToken?await getSessionByToken(o.accountToken):null;
  if(o.accountToken&&!session)return false;
  const uid=session?.account.uid;
  if(this.started||uid&&this.accounts.has(uid))return false;
  const kits=Array.from({length:5},(_,i)=>checkedKit(o.kits?.[i]||o.kit,session));
  return {kits,uid,owned:trainingSkins(session?.account.vehicleCourses),name:session?.account.nickname,...checkedKit(o.kit,session)};
 }
 fill(team,i){this.game.add(team+i,'支援 '+(i+1),team,{},true)}
 onJoin(client,o,auth){
  if(this.started||auth.uid&&this.accounts.has(auth.uid))throw Error('无法重复加入');
  if(auth.uid)this.accounts.set(auth.uid,client.sessionId);
  const g=this.game,all=Object.values(g.people);
  const team=all.filter(p=>p.team==='blue').length<=all.length/2?'blue':'red';
  const p=g.add(client.sessionId,String(auth.name||o.name||'驾驶员').slice(0,14),team,auth.kit,false,normalizeLook(o.look),o.skins);
  g.setSkins(p,o.skins,auth.owned);g.setMods(p,o.mods);
  p.notice=auth.notice;
  const types=[...new Set(g.map.spawns.map(a=>a.type))];
  g.configure(p,auth.kits,g.map.only?types.indexOf(o.choice):o.preset);
  if(g.map.only){g.leave(p,true);p.choice=String(o.choice||'').slice(0,10);g.assign(p)}
  this.host||=p.id;this.countdown=8;this.last.set(p.id,g.time);
 }
 async onLeave(client,consented){
  const g=this.game,p=g.people[client.sessionId];if(!p)return;
  g.inputs.delete(p.id);
  if(!consented&&this.started&&!g.over){
   p.offline=true;g.transfer(p);
   try{
    const next=await this.allowReconnection(client,REJOIN_SECONDS);
    p.offline=false;this.last.set(p.id,g.time);
    this.sendFull(next);return;
   }catch{}
  }
  if(client.auth?.uid)this.accounts.delete(client.auth.uid);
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
