import {audioBus,playLayers,playShoot,playHit} from '../core/audio.js';
import {vehicles,rules} from '../config/vehicles.js';
import {engines,discharge,fx} from '../config/vehicleAudio.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const direction=dx=>Math.max(-.9,Math.min(.9,dx/670));
const cache=new WeakMap();

// 使用独立种子，不改变战斗散布或 Bot 行为。整数周期与噪声首尾淡化避免循环爆音。
function sample(ac,kind){
 if(!cache.has(ac))cache.set(ac,new Map());
 const bank=cache.get(ac);
 if(bank.has(kind))return bank.get(kind);
 const rate=24000,n=rate*2,b=ac.createBuffer(1,n,rate),data=b.getChannelData(0);
 let seed=1985,bass=0,mid=0;
 const sin=Math.sin;
 for(let i=0;i<n;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const noise=seed/2147483648-1;
  bass+=(noise-bass)*.042;mid+=(noise-mid)*.28;
  const t=i*Math.PI*2/rate,fade=Math.min(1,i/256,(n-1-i)/256);
  switch(kind){
   case 'diesel':{
    const a=t*60+.18*sin(t*5);
    data[i]=(.34*sin(a)+.25*sin(2*a)+.13*sin(3*a)+.08*sin(5*a)+.4*bass*fade)*(.8+.2*sin(t*30));
    break;
   }
   case 'turbine':data[i]=.25*sin(100*t)+.12*sin(300*t)+.06*sin(950*t)+.42*mid*fade;break;
   case 'rotor':{
    const beat=(1+sin(t*16))*.5;
    data[i]=(.2+.8*beat**3)*(.48*sin(64*t)+.23*sin(128*t)+.64*bass*fade);
    break;
   }
   case 'jet':data[i]=fade*(mid*.57+noise*.17)+.075*sin(t*660);break;
   case 'track':data[i]=fade*(.12+(.5+.5*sin(24*t))**7)*(.6*mid+.28*noise+.17*sin(t*425));break;
   case 'tire':data[i]=fade*(.45*mid+.3*bass)*(.84+.16*sin(t*9));break;
   default:data[i]=fade*(bass*1.5+.12*mid)*(.69+.21*sin(1.5*t)+.1*sin(t*4));break;
  }
 }
 bank.set(kind,b);return b;
}

function loop(bus,kind,offset){
 const {ac,output}=bus,src=ac.createBufferSource(),gain=ac.createGain(),stereo=ac.createStereoPanner?.();
 src.buffer=sample(ac,kind);src.loop=true;
 gain.gain.value=0;src.connect(gain);
 if(stereo)gain.connect(stereo).connect(output);else gain.connect(output);
 src.start(ac.currentTime,offset%2);
 return {
  ac,kind,
  set(volume,rate,pan){
   const now=ac.currentTime;
   gain.gain.setTargetAtTime(volume,now,.06);
   src.playbackRate.setTargetAtTime(rate,now,.09);
   stereo?.pan.setTargetAtTime(pan,now,.045);
  },
  stop(){
   if(ac.state==='closed')return;
   gain.gain.setTargetAtTime(0,ac.currentTime,.015);
   src.stop(ac.currentTime+.08);
  }
 };
}

export function warning(s,p){
 const v=s.cars[p.car];
 if(!p.hp||p.waiting)return null;
 if(v?.warning===2){
  const dx=v.from-v.x;
  return ['inbound',165+165*clamp(Math.hypot(dx,v.fromY-v.y)/800),Math.sign(dx)*.53];
 }
 if(v?.warning===1)return ['tracked',465,Math.sign(v.from-v.x)*.4];
 if(v?.hp&&v.hp<vehicles[v.type].hp*rules.critical)return ['critical',1150,0];
 if(p.lock>=1)return ['locked',Infinity,0];
 return p.lock>0?['acquire',540-410*p.lock,0]:null;
}

export function vehicleSound(){
 const loops=new Map(),cooldown=new Map();
 let heard=0,lastCar,previous,alarm='',next=0,tick=-Infinity,broken=false;
 function pause(){
  for(const l of loops.values())l.stop();
  loops.clear();cooldown.clear();alarm='';previous=lastCar=undefined;tick=-Infinity;
 }
 function voices(s,p,now){
  const live=new Set(),motor=audioBus('motors'),scene=audioBus('scene');
  function voice(bus,key,kind,volume,speed,pan=0,offset=0){
   if(!bus||volume<.001)return;
   live.add(key);
   let l=loops.get(key);
   if(!l||l.ac!==bus.ac||l.kind!==kind){
    l?.stop();l=loop(bus,kind,offset);loops.set(key,l);
   }
   l.set(volume,speed,pan);
  }
  const speed=Math.hypot(p.vx,p.vy),wind=s.map.scene==='bridge'?1.45:s.map.scene==='armor' ? 0.64:1;
  voice(scene,'air','wind',.062+(p.chute ? 0.24:.04*clamp(speed/250)),wind+.45*clamp(speed/250));
  // 取最近一枚飞行中的火箭或导弹，掠过听者后降低音高。
  let nearest=480,missile;
  for(const b of s.shots){
   if(!['rocket','seeker','beam','rpg'].includes(b.type))continue;
   const d=distance(b,p);
   if(d<nearest){nearest=d;missile=b}
  }
  if(missile){
   const dx=missile.x-p.x,dy=missile.y-p.y;
   const radial=(dx*missile.vx+dy*missile.vy)/Math.max(nearest,1);
   voice(scene,'missile','jet',.27*(1-nearest/480),1.24-.48*clamp(.5+radial/1200),direction(dx*2));
  }
  // 仅混合本车及最近的三个声源，给已播放的车辆留少量距离余量。
  const nearby=s.cars.filter(v=>v.hp&&engines[v.type]&&v.crew.some(Boolean)&&distance(v,p)<1080);
  const rank=v=>v.id===p.car?-1:distance(v,p)-(loops.has(v.id)?55:0);
  for(const v of nearby.sort((a,b)=>rank(a)-rank(b)).slice(0,4)){
   const def=engines[v.type],cfg=vehicles[v.type],local=v.id===p.car;
   const gain=(v.warning===2&&local ? 0.65:1)*(local?1:.64*(1-distance(v,p)/1080)**1.6),pan=local?0:direction(v.x-p.x);
   const rpm=clamp(Math.hypot(v.vx,v.vy)/cfg.speed);
   const rate=(1+rpm*def.rise)*(v.hp<cfg.hp*.3 ? 0.91+.04*Math.sin(now*.026):1);
   voice(motor,v.id,cfg.air?'turbine':'diesel',gain*def.gain*(.62+.38*rpm),rate*def.hz/(cfg.air?100:60),pan,v.id*.149);
   voice(motor,'road'+v.id,def.road,gain*(cfg.air ? 0.32:.29*rpm),cfg.air?def.blade/16*(1+.07*rpm):.31+rpm*1.35,pan,v.id*.251);
  }
  for(const [key,l] of loops)if(!live.has(key)){l.stop();loops.delete(key)}
 }
 function render(s,p,now){
  if(now-tick>=45){voices(s,p,now);tick=now}
  const v=s.cars[p.car],alert=warning(s,p);
  if(alert){
   const [kind,period,pan]=alert;
   if(alarm!==kind||now>=next){playLayers('feedback',fx[kind],1,pan);next=now+period}
   alarm=kind;
  }else alarm='';
  function ready(key,ms){
   if(now<(cooldown.get(key)??-Infinity))return false;
   cooldown.set(key,now+ms);return true;
  }
  if(lastCar!==undefined&&lastCar!==p.car&&p.hp)playLayers('feedback',v?fx.enter:fx.exit);
  if(v&&previous&&lastCar===p.car){
   if(!vehicles[v.type].air&&previous.speed>54&&v.brake&&!previous.brake&&ready('brake',500))playLayers('motors',fx.brake);
   if(vehicles[v.type].guns.length&&v.turning&&ready('servo',210))playLayers('motors',fx.servo);
   if(['tank','gun'].includes(v.type)&&previous.cd>0&&v.cd[0]<=0)playLayers('weapons',fx.reload);
  }
  previous=v&&{speed:Math.abs(v.vx),brake:v.brake,cd:v.cd[0]};lastCar=p.car;
  for(const e of s.events){
   if(e.n<=heard)continue;
   heard=e.n;
   if(s.time-e.t>.32)continue;
   const d=distance(e,p),own=e.id===p.id,pan=direction(e.x-p.x);
   const vol=clamp(1-d/(e.wreck?1450:1050))**1.45;
   if(own&&(e.kind==='hit'||e.kind==='metal')&&ready('confirm',68))playHit(false);
   if(own&&e.kind==='lost'&&ready('lost',320))playLayers('feedback',fx.lost);
   if(vol<.025)continue;
   if(e.kind==='fire'){
    const name=e.model==='hawk'?'door':e.value;
    if(!ready((own?'self':'others')+name,own?24:48))continue;
    if(Object.hasOwn(discharge,name))playLayers('weapons',discharge[name],own ? 0.64:vol*.49,own?0:pan);
    else playShoot(e.value,false,vol*.57);
   }else if(e.kind==='boom'){
    if(e.wreck&&ready('wreck',95))playLayers('scene',fx.wreck,vol,pan);
    else if(!e.wreck&&ready('blast',55))playLayers('scene',fx.blast,vol*clamp(Number(e.value)/105),pan);
   }else if(e.kind==='metal'&&ready('metal',50)){
    playLayers('scene',e.value==='接触'?fx.crash:fx.metal,vol*.78,pan);
   }else if(['smoke','flare','land','heal','break'].includes(e.kind)&&ready(e.kind,135)){
    const type=e.kind==='heal'?'supply':e.kind==='break'?'crash':e.kind;
    playLayers(e.kind==='heal'?'feedback':'scene',fx[type],vol*.78,pan);
   }
  }
 }
 return {pause,update(s,p,now){
  if(broken||globalThis.document?.hidden)return;
  try{render(s,p,now)}catch(err){
   broken=true;pause();console.warn('载具音效已停止',err);
  }
 }};
}
