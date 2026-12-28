import {drawShield} from '../render/tacticalFx.js';
import {depots,depotWait} from './simulation.js';
import {hint} from '../core/preferences.js';
import {sky,finishTerrain} from './terrain.js';
import {spec as vehicleSpec} from '../config/vehicleMods.js';
import {landmarks,obstacle} from './scenery.js';
import {chassis} from './armorParts.js';
import {support} from './support.js';
import {aircraft} from './airframe.js';
import {modeled,drawArmor,accents} from './armor.js';
import {behind,effects} from './combatFx.js';
import {vehicles as V,ground} from '../config/vehicles.js';
export const teal='#64e4cd',gold='#ffd26d',red='#ff6860',ink='#101925',white='#f2f6ee';
const teams={blue:'#50b9ff',red};
let c;
const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
function shape(col,...xy){
 c.beginPath();c.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
 c.closePath();c.fillStyle=col;c.fill();c.strokeStyle='#111923';c.lineWidth=1.6;c.stroke();
}
function line(col,w,...xy){
 c.beginPath();c.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
 c.strokeStyle=col;c.lineWidth=w;c.stroke();
}
function disc(x,y,r,col,stroke){
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill();
 if(stroke){c.lineWidth=2;c.strokeStyle=stroke;c.stroke()}
}
export function label(ctx,s,x,y,col=white,size=15,align='center'){
 x=Math.round(x);y=Math.round(y);
 ctx.font='bold '+size+'px "Microsoft YaHei",sans-serif';ctx.textAlign=align;
 ctx.lineWidth=3;ctx.strokeStyle='#0c1623ca';ctx.strokeText(s,x,y);ctx.fillStyle=col;ctx.fillText(s,x,y);
}
function truss(x,y,n,s,col){
 for(let i=0;i<n;i++){const a=x+i*s;line(col,4,a,y,a+s*.5,y-s*.48,a+s,y)}
 rect(x,y,n*s,6,col);rect(x,y-s*.48,n*s,4,col);
}
function tower(x,bridge){
 c.save();c.translate(x,0);
 if(bridge){
  for(let j=0;j<8;j++){
   const y=212+j*67;
   line('#735038',8,-33,y,32,y+67,-33,y+67,32,y);
  }
  for(const a of [-36,30])rect(a,164,9,560,'#573f32');
  c.save();c.translate(-184,245);c.rotate(-.23);truss(0,0,10,65,'#94613b');c.restore();
  line('#463e3d',2,378,102,378,350);rect(366,341,25,22,'#4c4544');
  rect(-58,163,115,44,'#846348');rect(-49,168,92,18,'#355364');
 }else{
  shape('#8c979d',-37,728,-28,257,28,257,44,728);
  for(let i=0;i<8;i++)rect(-26,310+i*50,20,26,'#687786');
  shape('#53606b',-44,272,-68,209,68,209,44,272);
  for(let i=-2;i<3;i++)rect(i*21-9,219,18,27,'#91c2cc');
  rect(-72,201,144,10,'#454d58');rect(-33,180,66,21,'#e1d8bb');
  rect(6,91,4,90,'#344453');disc(8,90,4,red);line('#3c4a5c',4,-28,152,34,152);
  truss(-316,604,10,62,'#647583');
 }
 c.restore();
}
export function background(m){
 const out=document.createElement('canvas');out.width=m.width;out.height=810;c=out.getContext('2d');
 const bridge=m.scene==='bridge';
 sky(c,m);
 if(!m.training)landmarks(c,m,{rect,shape,line,disc,truss,tower,label});
 else{
 for(let x=0;x<m.width;x+=190){
  rect(x,589,188,155,'#3f505d');rect(x+5,597,150,43,'#233846');
  for(let j=0;j<8;j++)rect(x+7+j*19,599,14,32,j===3?'#d3a86b':'#536b76');
  truss(x,588,5,38,'#313e4c');
 }
 for(const x of [575,m.width/2,m.width-575])tower(x,bridge);
 if(m.scene==='air')for(const x of [950,m.width-1480]){
  c.save();c.translate(x,646);
  shape('#9ca8a7',-295,-84,-241,-93,-149,-32,133,-38,217,-23,248,7,220,35,-148,35,-242,-7);
  shape('#d7d4ba',-144,-12,7,-163,64,-163,8,-8);
  shape('#7b8989',-84,4,117,1,23,30,-221,38);
  shape('#213448',149,-25,207,-16,222,-3,154,-5);
  for(let a=-113;a<120;a+=19)rect(a,-23,10,10,'#394957');
  for(const j of [-122,183]){rect(j,34,7,38,ink);disc(j,67,14,ink)}
  c.restore();
 }
 }
 rect(0,0,m.width,810,'#12213432');
 for(const d of m.decks){
  const x=d.ladder;rect(x-14,d.y,4,728-d.y,'#3e4950');rect(x+10,d.y,4,728-d.y,'#3e4950');
  for(let y=d.y;y<728;y+=14)rect(x-12,y,24,3,'#b9c3b2');
  if(d.kind==='container'){
   rect(d.x,d.y,d.w,d.h,ink);rect(d.x+4,d.y+5,d.w-8,d.h-10,'#984732');
   for(let i=8;i<d.w-6;i+=15){rect(d.x+i,d.y+6,7,d.h-12,'#bb6445');rect(d.x+i+7,d.y+6,2,d.h-12,'#703627')}
   label(c,'CARGO   /   07',d.x+d.w/2,d.y+52,white,19);
  }else if(d.kind!=='wing')truss(d.x,d.y+27,Math.round(d.w/50),d.w/Math.round(d.w/50),'#29333f');
  rect(d.x,d.y,d.w,d.h,'#323f4b');rect(d.x,d.y,d.w,4,'#c2bda1');
  for(let i=0;i<d.w;i+=23)rect(d.x+i,d.y+5,9,5,'#e5ac4b');
 }
 for(let x=0;x<m.width;x+=2){
  const y=ground(m,x);rect(x,y,2,810-y,'#263543');rect(x,y,2,4,'#e4d1a4');rect(x,y+5,2,10,'#53606e');
  if(x%64<36)rect(x,y+10,2,3,gold);
 }
 truss(0,789,Math.ceil(m.width/94),94,'#121e2a');
 if(!m.training)finishTerrain(c,m);
 for(const {x,y} of depots(m)){
  rect(x-35,y-48,70,48,ink);rect(x-31,y-44,62,40,'#35565a');
  label(c,'AT',x,y-21,teal,19);
 }
 return out;
}
export function paintCar(ctx,v,time){
 if(modeled(v.type))drawArmor(ctx,v,time);
}
export function scene(ctx,s,cam,back,players,useArmor=false,trails=null){
 c=ctx;c.drawImage(back,-cam,0);c.save();c.translate(-cam,0);
 for(const r of s.walls)if(r.kind==='shield')drawShield(c,r);else if(r.kind)obstacle(c,r);else if(r.hp){
  rect(r.x,r.y,r.w,r.h,ink);
  for(let y=r.y;y<r.y+r.h;y+=16)rect(r.x+2,y+1,r.w-4,14,y%32<16?'#a58d62':'#7e704e');
 }
 const local=s.people[s.localId]||s.people.me;
 if(local)depots(s.map).forEach(({x,y},i)=>{
  const cd=depotWait(local,i,s.time);
  label(c,hint('Digit3')+'/'+hint('Digit4')+' - '+cd+'S',x,y-54,cd?gold:teal,14);
 });
 behind(c,s,cam,trails);
 for(const v of s.cars){
  if(!v.hp){if(!v.target)label(c,Math.ceil(v.tick)+'s',v.x,v.y-40,gold);continue}
  const cfg=V[v.type],t=s.time;
  if(v.active)disc(v.x,v.y,vehicleSpec(v).aura,'#35ef9922',teal);
  if(v.shield&&cfg.air)disc(v.x,v.y,95,'#ffe49835',gold);
  if(modeled(v.type))accents(c,v);
  if(!useArmor||!modeled(v.type))paintCar(c,v,t);
 }
 players();effects(c,s,cam);
 for(const v of s.cars){
  if(!v.hp)continue;
  const cfg=V[v.type],t=s.time;
  const length=(chassis[v.type]||support[v.type])?.gun||0;
  const clearance=Math.max(63,-Math.sin(v.aim)*length+cfg.h*.34+22);
  const y=v.y-(aircraft[v.type]?85+Math.abs(v.tilt)*70:clearance);
  label(c,(v.target?'靶标':cfg.name)+' '+Math.ceil(v.hp),v.x,y,teams[v.team],14);
  rect(v.x-42,y+4,84,5,ink);rect(v.x-42,y+4,84*v.hp/cfg.hp,5,v.hp/cfg.hp<.3?red:teams[v.team]);
  if(v.crew.some(Boolean))label(c,v.crew.filter(Boolean).map(id=>id===s.localId?'我 ▼':s.people[id]?.name).join(' / ').slice(0,27),v.x,y-18,white,13);
 }
 for(const p of Object.values(s.people))if(!p.waiting&&p.hp&&(p.car<0||V[s.cars[p.car].type].exposed)){
  if(p.chute){
   const open=.16+.84*(p.canopy??1),span=52*open;
   c.save();c.translate(p.x,p.y);c.rotate(p.vx*.001);
   const y=-42-31*open;
   for(const i of [-1,-.5,.5,1])line(white,1,i*span,y,i*7,-5);
   for(let j=-2;j<2;j++){
    const a=j*span/2,b=a+span/2;
    const arch=x=>y-9-26*open*Math.sqrt(Math.max(0,1-(x/span)**2));
    shape(j===-2||j===1?'#34766c':teal,a,y,a,arch(a),(a+b)/2,arch((a+b)/2),b,arch(b),b,y,(a+b)/2,y-4);
   }
   c.restore();
  }
  const me=s.localId===p.id;
  label(c,me?'我 ▼':(s.showTags&&p.bot&&p.job?'['+p.job+'] ':'')+p.name,p.x,p.y-39,me?gold:teams[p.team],14);
  rect(Math.round(p.x)-22,Math.round(p.y)-35,44,4,ink);rect(Math.round(p.x)-22,Math.round(p.y)-35,p.hp*.44,4,teal);
 }
 for(const e of s.events){
  const f=(s.time-e.t)/.9;
  c.globalAlpha=Math.max(0,1-f);
  if(e.kind==='land')for(const sign of [-1,1])disc(e.x+sign*f*45,e.y-f*12,4+f*10,'#d7c19965');
  if(['hit','metal','heal'].includes(e.kind))label(c,typeof e.value==='string'?e.value:(e.zone&&e.value>=30?e.zone+' ':'')+'−'+e.value,e.x+Math.sin(e.n)*24,e.y-32-f*67,e.kind==='heal'?teal:gold,20);
  c.globalAlpha=1;
 }
 c.restore();
}
