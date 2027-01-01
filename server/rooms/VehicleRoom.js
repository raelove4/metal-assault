import {legacyRooms} from '../services/legacy.js';
import {setup,claim,complete,lostSeat,privateTeam,reserved,assertFree} from '../services/queue.js';
import {roomChat} from '../services/chat.js';
import {assembling,reserve,admit,arrived,departed,deployed,settleSquads,leaveWaitingSquad} from '../services/party.js';
import {equippedPaints} from '../../js/config/weaponLevels.js';
import {startGame,finishGame,recordExit} from '../services/matchResults.js';
import {equippedEffects} from '../../js/shared/items.js';
import {ownedSkins} from '../../js/config/vehicleSkins.js';
import colyseus from 'colyseus';
import {Battle,clean} from '../../js/vehicles/simulation.js';
import {allowedLook} from '../../js/render/assets/wardrobe.js';
import {identity,guardMessages,bind,release,resume} from '../services/sessions.js';
import {getSessionByToken} from '../services/auth.js';
import {checkedKit} from '../services/vehicleRules.js';
import {capture,encode} from '../../js/vehicles/snapshot.js';
import {PROTOCOL,REJOIN_SECONDS} from '../../js/shared/version.js';

export class VehicleRoom extends colyseus.Room{
 onCreate({arena,password,fillBots,difficulty,assembly,batchKey}){
  setup(this,batchKey);
  if(this.roomName&&!this.batch&&this.roomName!=='combined_private'&&!legacyRooms)throw Error('请从大厅匹配');
  reserve(this,assembly);
  if(!['bridge','runway','armor'].includes(arena))throw Error('战场无效');
  this.botMatch=this.roomName==='combined_bot';
  this.maxClients=this.botMatch?1:10;
  this.custom=this.roomName==='combined_private';
  if(this.custom||this.botMatch)this.setPrivate(true);
  this.password=this.custom?String(password||'').slice(0,32):'';
  this.fillBots=this.botMatch||fillBots!==false;
  const game=this.game=new Battle(arena);
  if(this.botMatch||this.batch)game.veteran=difficulty==='veteran';
  this.seq=0;guardMessages(this);roomChat(this);
  this.onMessage('sync',client=>{
   const p=game.people[client.sessionId];
   if(!p||!this.started||p.nextSync>performance.now())return;
   Object.defineProperty(p,'nextSync',{value:performance.now()+600,configurable:true});
   this.sendFull(client);
  });
  this.last=new Map();this.started=false;this.countdown=8;
  this.portraits=new Map();
  this.onMessage('password',(client,value)=>{
   if(this.custom&&!this.started&&client.sessionId===this.host&&typeof value==='string')this.password=value.slice(0,32);
  });
  this.onMessage('switch',client=>{
   if(reserved(this))return;
   const p=game.people[client.sessionId];
   if(!this.custom||this.started||!p)return;
   const team=p.team==='red'?'blue':'red';
   if(Object.values(game.people).filter(a=>a.team===team).length>=5)return;
   game.leave(p,true);p.team=team;game.reset(p);
  });
  this.onMessage('bot',(client,o)=>{
   if(reserved(this))return;
   if(!this.custom||this.started||client.sessionId!==this.host||!o)return;
   const p=typeof o.id==='string'?game.people[o.id]:null;
   if(o.action==='add'&&['red','blue'].includes(o.team)){
    if(Object.values(game.people).filter(a=>a.team===o.team).length<5)this.fill(o.team,0);
   }else if(p?.bot){
    if(o.action==='remove')game.remove(p.id);
    if(o.action==='level')p.difficulty=o.difficulty==='veteran'?'veteran':'normal';
   }
  });
  this.onMessage('start',client=>{
   if(reserved(this))return;
   if(this.custom&&client.sessionId===this.host&&(this.fillBots||new Set(Object.values(game.people).map(p=>p.team)).size===2))this.begin();
  });
  this.onMessage('preset',(client,index)=>{
   if(this.started)game.select(game.people[client.sessionId],index);
  });
  this.onMessage('latency',(client,stamp)=>{
   if(Number.isFinite(stamp))client.send('latency',stamp);
  });
  this.onMessage('drive',(client,packet)=>{
   if(game.over||game.time<0||!this.started||!packet||typeof packet!=='object')return;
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
    if(this.batch)return;
    if(!assembling(this)&&!this.custom&&this.last.size>=2&&this.fillBots&&(!this.squad||Object.values(game.people).some(p=>p.team==='red')))this.countdown-=ms/1000;
    if(!assembling(this)&&!this.custom&&(this.last.size===10||this.countdown<=0))this.begin();
    else{
     if((heartbeat-=ms)<=0){
      heartbeat=250;
      this.broadcast('lobby',{arena,host:this.host,custom:this.custom,fill:this.fillBots,seconds:this.squad&&(assembling(this)||!Object.values(game.people).some(p=>p.team==='red'))?0:Math.ceil(this.countdown),
       locked:!!this.password,
       players:Object.values(game.people).map(p=>({team:p.team,name:p.name,id:p.id,isBot:p.bot,
        look:p.appearance,level:this.portraits.get(p.id)?.level??0,avatarId:this.portraits.get(p.id)?.avatarId,difficulty:p.difficulty}))});
     }
     return;
    }
   }
   elapsed+=Math.min(ms,100);
   for(const [id,t] of this.last)if(game.time-t>.45)game.inputs.delete(id);
   while(elapsed>=1000/60){elapsed-=1000/60;game.step()}
   if(game.over){
    const {blue,red}=game.score;
    game.winner=blue===red?'draw':blue>red?'blue':'red';
    finishGame(this,game.winner);settleSquads(this);complete(this);
   }
   if(++frames%2&&!game.over)return;
   const current=capture(game,this.custom);
   this.broadcast('frame',encode(current,this.previous,++this.seq));
   this.previous=current;
  },1000/40);
 }
 sendFull(client){
  // 单播与后续差分须共用同一个基准帧。重连/离线改变全局状态时统一刷新。
  client.send('frame',{seq:this.seq,full:this.previous??capture(this.game,this.custom)});
 }
 deployBatch(){
  const g=this.game;
  for(const s of this.batch.seats){
   if(g.people[s.sid])continue;
   const kit=checkedKit({},null).kit;
   const p=g.add(s.sid,s.name||'游客',s.team,kit,false);
   g.configure(p,Array.from({length:5},()=>({kit,notice:''})),0);
   p.offline=true;this.last.set(p.id,g.time);
  }
  let i=0;
  for(const b of this.batch.roster)if(b.isBot)this.fill(b.team,i++);
  this.begin();
  g.time=0;
  for(const s of this.batch.seats)if(!s.online){
   const p=g.people[s.sid];
   p.offline=true;
   this.clock.setTimeout(()=>{if(!s.online&&p.car>=0)g.leave(p,true)},8000);
  }
 }
 begin(){
  if(this.started)return;
  deployed(this);startGame(this);
  this.game.matchId=this.matchId;this.game.period=this.period;
  this.started=true;if(!this.batch)this.lock();this.game.deploy();
  if(this.fillBots)for(const team of ['blue','red']){
   const count=Object.values(this.game.people).filter(p=>p.team===team).length;
   for(let i=count;i<5;i++)this.fill(team,i);
  }
 }
 async onAuth(client,o){
  if(this.botMatch&&!o.accountToken)return false;
  if(this.started&&!this.batch||o.protocol!==PROTOCOL||o.vehicleSync!==1||this.password&&!o.visit&&this.password!==o.password)return false;
  const session=typeof o.accountToken==='string'&&o.accountToken?await getSessionByToken(o.accountToken):null;
  if((o.accountToken||o.provider==='account')&&!session||session&&o.uid&&o.uid!==session.account.uid)return false;
  const uid=session?.account.uid;
  if(this.started&&!this.batch)return false;
  const kits=Array.from({length:5},(_,i)=>checkedKit(o.kits?.[i]||o.kit,session));
  const preset=Number.isInteger(o.preset)&&o.preset>=0&&o.preset<5?o.preset:0;
  return {preset,level:session?.profile?.level??0,identity:identity(session),kits,uid,effects:equippedEffects(session?.profile),look:allowedLook(o.look,session?.profile),gunSkins:equippedPaints(session?.profile),avatarId:session?.account.avatarId||(typeof o.avatarId==="string"?o.avatarId.slice(0,32):""),avatarUrl:session?session.account.avatarUrl:o.avatarUrl,owned:ownedSkins(session?.account.vehicleCourses,session?.profile?.level,session?.profile?.rewardBook),name:session?.account.nickname,...kits[preset]};
 }
 fill(team,i){
  while(this.game.people[team+i])i++;
  this.game.add(team+i,'支援 '+(i+1),team,{},true);
 }
 onJoin(client,o,auth){
  let grouped;
  if(this.batch){
   grouped=claim(this,client,o,auth).team;
   const old=this.game.people[client.sessionId];
   if(old){
    old.offline=false;this.last.set(old.id,this.game.time);this.previous=null;
    if(this.started)this.sendFull(client);
    return;
   }
  }else{
   if(this.started||Object.keys(this.game.people).length>=10)throw Error('房间已满');
   assertFree(auth.identity.uid);
   grouped=this.custom?privateTeam(this,o,auth,!this.last.size,5):admit(this,auth,o.partyKey);
   bind(this,client,auth);
   if(grouped&&this.waitingParty)client.waitingParty=this.waitingParty;
   if(grouped&&!this.custom)arrived(this,auth.identity.uid);
  }
  const portrait={level:auth.level,id:client.sessionId,avatarId:auth.avatarId||'vanguard'};
  if(typeof auth.avatarUrl==='string'&&/^(https:\/\/|data:image\/(png|webp|jpeg);base64,)/i.test(auth.avatarUrl)&&auth.avatarUrl.length<=350000)portrait.url=auth.avatarUrl;
  for(const entry of this.portraits.values())if(entry.url)client.send('portrait',entry);
  this.portraits.set(client.sessionId,portrait);
  if(portrait.url)this.broadcast('portrait',portrait);
  const g=this.game,all=Object.values(g.people);
  const team=grouped|| (all.filter(p=>p.team==='blue').length<=all.length/2?'blue':'red');
  const p=g.add(client.sessionId,String(auth.name||o.name||'驾驶员').slice(0,14),team,auth.kit,false,auth.look,o.skins);
  g.setSkins(p,o.skins,auth.owned);g.setMods(p,o.mods);
  p.gunSkins=auth.gunSkins;
  Object.assign(p,auth.effects);
  p.notice=auth.notice;
  const types=[...new Set(g.map.spawns.map(a=>a.type))];
  g.configure(p,auth.kits,g.map.only?types.indexOf(o.choice):auth.preset);
  if(g.map.only){g.leave(p,true);p.choice=types[p.preset];g.assign(p)}
  this.host||=p.id;this.countdown=8;this.last.set(p.id,g.time);
  if(this.botMatch)this.begin();
 }
 onDispose(){settleSquads(this)}
  async onLeave(client,consented) {
    leaveWaitingSquad(this,client,consented);
    if(this.batch){
      const p=this.game.people[client.sessionId];
      if(p){this.game.inputs.delete(p.id);p.offline=true;p.held=p.throwing=false;p.cast=0;p.target=-1;this.previous=null}
      return lostSeat(this,client,consented,next=>{
       if(p){p.offline=false;this.last.set(p.id,this.game.time);this.previous=null;if(this.started)this.sendFull(next)}
      });
    }
    departed(this,client);
  const g=this.game,p=g.people[client.sessionId];if(!p){release(this,client);return}
  g.inputs.delete(p.id);
  if(!consented&&this.started&&!g.over){
   p.offline=true;p.held=p.throwing=false;p.cast=0;p.lock=0;p.target=-1;g.transfer(p);this.previous=null;
   try{
    const next=await resume(this,client,REJOIN_SECONDS);
    p.offline=false;this.last.set(p.id,g.time);delete p.nextSync;
    this.previous=null;
    this.sendFull(next);return;
   }catch{}
  }
  recordExit(this,client.sessionId,consented);
  release(this,client);
  this.portraits.delete(p.id);g.remove(p.id);this.last.delete(p.id);
  if(this.host===p.id)this.host=this.last.keys().next().value;
  if(!this.started){
   this.countdown=8;
   const all=Object.values(g.people);
   if(!this.custom&&!this.squad)for(const [i,a] of all.entries()){
    const team=i%2?'red':'blue';
    if(a.team!==team){g.leave(a,true);a.team=team;g.reset(a)}
   }
  }else if(this.fillBots&&!g.over){
   for(let i=0;i<5;i++)if(!g.people[p.team+i]){this.fill(p.team,i);break}
  }
 }
}
