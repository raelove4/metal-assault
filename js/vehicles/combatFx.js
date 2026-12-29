import {COSMETICS_DB} from '../config/progressionConfig.js';
import {drawKit} from '../render/kitArt.js';
import {throwable} from '../shared/tactical.js';
// 特效仅由快照及渲染时间驱动，不写入命中、碰撞或计分数据。
import {vehicles as V,ground} from '../config/vehicles.js';
import {chassis} from './armorParts.js';
import {aircraft} from './airframe.js';
import {support} from './support.js';
import {prefs} from '../core/preferences.js';

const missile=new Set(['rpg','rocket','beam','seeker']);
const cannon=new Set(['shell','howitzer']);
const burst=new Set(['mg','heavy','flak','auto']);
const TAU=Math.PI*2;
const clamp=x=>Math.max(0,Math.min(1,x));
const rand=n=>{const a=Math.sin(n*78.233+17)*43758.5453;return a-Math.floor(a)};
const count=n=>Math.ceil(n*({low:.35,medium:.6,high:.85,ultra:1}[prefs.quality]||1));
const visible=(x,cam,margin=190)=>x>=cam-margin&&x<=cam+Math.ceil(1440/.84)+margin;
const stages=[1,.7,.4,.2,0];
export const wreckTime=5;
export function damageLevel(fraction){
 if(fraction<=0)return 4;
 if(fraction<stages[3])return 3;
 if(fraction<stages[2])return 2;
 return fraction<stages[1]?1:0;
}
function oval(c,x,y,w,h,color,alpha=1){
 if(w<=0||h<=0||alpha<=0)return;
 c.globalAlpha=clamp(alpha);c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,TAU);c.fill();
}
function streak(c,x,y,u,v,w,color,alpha=1){
 c.globalAlpha=clamp(alpha);c.strokeStyle=color;c.lineWidth=w;
 c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
}
function glow(c,x,y,r,alpha){
 if(r<=0||alpha<=0)return;
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,'#fffed8');g.addColorStop(.22,'#ffcc57df');g.addColorStop(.6,'#ff762555');g.addColorStop(1,'#ff551000');
 c.fillStyle=g;c.globalAlpha=clamp(alpha);c.fillRect(x-r,y-r,2*r,2*r);
}
function ring(c,x,y,r,alpha,flat=1){
 if(alpha<=0||r<=0)return;
 c.globalAlpha=alpha;c.strokeStyle='#ffefbc';c.lineWidth=1+alpha*3;
 c.beginPath();c.ellipse(x,y,r,r*flat,0,0,TAU);c.stroke();
}
function dust(c,x,y,t,size,seed){
 if(t<0||t>.68)return;
 const f=t/.68;
 for(let i=0;i<count(14);i++){
  const k=rand(seed+i),j=rand(seed+30+i);
  const dx=(i%2?1:-1)*size*(.3+.7*k)*Math.sqrt(f);
  oval(c,x+dx,y-4-j*f*size*.29,4+f*size*.39,3+size*.16*f,'#c9aa80',.42*(1-f));
 }
}
function sparks(c,x,y,t,angle,seed,large=false){
 if(t>.42)return;
 const fade=1-t/.42;
 for(let i=0;i<count(large?19:9);i++){
  const a=angle+(rand(seed+i)-.5)*(large?TAU:2.7);
  const speed=(large?440:270)*(.25+rand(seed+21+i));
  const dx=Math.cos(a)*speed,dy=Math.sin(a)*speed;
  const px=x+dx*t,py=y+dy*t+310*t*t;
  streak(c,px,py,px-dx*.036,py-(dy+620*t)*.036,1.25,i%3?'#ffd36d':'#fffde8',fade);
 }
}
function smoke(c,x,y,time,seed,level,scale=1,opacity=1){
 const n=count(level===1?6:level===2?10:14);
 for(let i=0;i<n;i++){
  const f=(time*.92+i/n+rand(seed))%1,k=rand(i+seed);
  const r=(5+f*(level===1?10:20))*scale;
  oval(c,x+scale*(f*28+Math.sin(k*19+f*4)*f*17),y-f*(level===1?49:91)*scale,r,r*.95,
   level===1?'#767369':i%2?'#20232a':'#333236',(level===1?.36:.78)*(1-f)*opacity);
 }
 if(level<2)return;
 const heat=level===2?.48:1;
 glow(c,x,y,34*heat*scale,opacity*.9);
 for(let i=0;i<count(8);i++){
  const f=(time*2.55+rand(i+seed))%1;
  const dx=(rand(i+seed+4)-.5)*33*scale*heat;
  const r=(1-f)*10*heat*scale;
  oval(c,x+dx,y-36*heat*f*scale,r,r*1.55,f<.32?'#ffe77b':i%2?'#ff5b17':'#ff9821',opacity*(1-f*.8));
 }
}
function damaged(c,v,time){
 const spec=V[v.type],level=damageLevel(v.hp/spec.hp);if(!level)return;
 const f=v.team==='red'?-1:1;
 c.save();c.translate(v.x,v.y);c.rotate(v.tilt);c.scale(f,1);
 for(let i=0;i<level*2;i++){
  const x=(rand(v.id*21+i)-.5)*spec.w*.58,y=(rand(i+12)-.6)*spec.h*.32;
  oval(c,x,y,4.3,2.9,'#120f0e',.72);
  streak(c,x-3,y+1,x+1,y+2,1,'#d0b99b',.85);
  streak(c,x,y,x+6,y-4,.95,'#26201c',.85);
 }
 c.restore();
 const x=v.x-f*spec.w*.24,y=v.y-spec.h*.19;
 smoke(c,x,y,time,v.id+7,level);
 if(level===3)smoke(c,v.x+f*spec.w*.19,y+5,time,v.id+36,3,.73);
}
// 只保存近期实测轨迹，转弯和失锁时不根据当前朝向反推历史。
export function makeTrails(){
 const paths=new Map();
 return {
  paths,
  sample(s){
   const now=s.time;
   for(const b of s.shots){
    if(!missile.has(b.type))continue;
    let path=paths.get(b.id);
    if(!path){
     if(paths.size>=64)paths.delete(paths.keys().next().value);
     path=[];paths.set(b.id,path);
    }
    const last=path.at(-1);
    if(!last||now-last.t>=.028)path.push({t:now,x:b.x,y:b.y});
   }
   for(const [id,path] of paths){
    while(path.length&&now-path[0].t>.54)path.shift();
    if(!path.length)paths.delete(id);
   }
  }
 };
}
export function behind(c,s,cam,trails){
 c.save();
 if(trails){
  trails.sample(s);
  for(const path of trails.paths.values()){
   for(let i=0;i<path.length;i++){
    const a=path[i],b=path[i+1]||a;
    if(!visible(a.x,cam,60))continue;
    const f=clamp((s.time-a.t)/.54),y=a.y-f*12;
    streak(c,a.x,y,b.x,b.y-Math.max(0,f-.07)*12,3+10*f,'#d6d8d1',.45*(1-f));
    if(prefs.quality!=='low')oval(c,a.x,y,4+f*9,4+f*7,'#afb8b9',.4*(1-f));
   }
  }
 }
 for(const v of s.cars){
  if(v.hp||!v.wreck||!visible(v.wreck.x,cam))continue;
  const t=s.time-v.wreck.t;if(t<0||t>=wreckTime)continue;
  const {x,y:y0}=v.wreck,land=ground(s.map,x);
  const y=Math.min(land,y0+445*t*t),fade=clamp((wreckTime-t)/1.25);
  const w=V[v.type].w*.43;
  c.save();c.translate(x,y);c.rotate(y===land?v.wreck.slope:t*2);
  oval(c,0,0,w*1.19,5,'#0c1116',.68*fade);
  c.globalAlpha=fade;c.fillStyle='#222529';c.beginPath();
  c.moveTo(-w,0);c.lineTo(-w*.93,-13);c.lineTo(-w*.44,-17);c.lineTo(-w*.2,-27);
  c.lineTo(w*.31,-20);c.lineTo(w*.54,-12);c.lineTo(w,-9);c.lineTo(w*.89,0);c.fill();
  for(let i=-2;i<=2;i++){
   oval(c,w*i*.33,-6,7,6,'#10151a',fade);oval(c,w*i*.33,-6,4,4,'#49423a',fade);
  }
  streak(c,-w*.32,-14,w*.21,-11,2,'#d97737',fade*.8);
  c.restore();
  smoke(c,x,y-19,s.time,v.id,3,.87,fade);
  const hit=Math.sqrt(Math.max(0,land-y0)/445);
  if(t>hit)dust(c,x,land,t-hit,78,v.id);
 }
 c.restore();
}
function muzzle(c,e,t,s){
 const spec=chassis[e.model]||aircraft[e.model]||support[e.model];
 if(!spec||t>.68)return;
 const heavy=cannon.has(e.value),life=heavy?.17:.084;
 const x=e.x+Math.cos(e.a)*spec.gun,y=e.y+Math.sin(e.a)*spec.gun;
 if(heavy){
  dust(c,e.x,ground(s.map,e.x),t,e.value==='howitzer'?125:90,e.n);
  ring(c,x,y,t*350,clamp(1-t/.23));
  for(let i=0;i<count(6);i++){
   const r=rand(i+e.n);
   oval(c,x+Math.cos(e.a)*t*(43+r*80),y+Math.sin(e.a)*t*74-32*t+(r-.5)*25,8+t*36,7+t*28,'#e7d4af',.38*(1-t/.68));
  }
 }
 if(t<life){
  const f=1-t/life,len=(heavy?64:e.value==='flak'?34:24)*(.6+.4*f);
  c.save();c.translate(x,y);c.rotate(e.a);glow(c,3,0,len*1.24,f);
  for(let j=-1;j<=1;j++)streak(c,-5,0,j?len*.66:len,j*len*.22,heavy?5:2.5,j?'#ffc351':'#fffde2',f);
  c.restore();
 }
 if(burst.has(e.value)&&t<.54){
  const dir=Math.cos(e.a)<0?-1:1;
  c.save();c.translate(e.x-dir*t*(54+rand(e.n)*50),e.y-106*t+354*t*t);
  c.rotate(t*22);c.globalAlpha=clamp((.54-t)*6);c.fillStyle='#ffc660';c.fillRect(-3,-1.4,6,2.8);
  c.fillStyle='#fff5ad';c.fillRect(-3,-1.3,1.2,2.6);c.restore();
 }
}
function explosion(c,s,e,t){
 const wreck=e.wreck,scale=wreck?120:Number(e.value)||68;
 const life=wreck?.87:scale<30?.22:.62;
 if(t>life)return;
 const f=t/life,r=scale*Math.sqrt(f),land=ground(s.map,e.x);
 if(scale>35&&land-e.y<scale)dust(c,e.x,land,t,scale,e.n);
 ring(c,e.x,e.y,r*1.08,clamp(1-f*2.1));
 if(f<.54)glow(c,e.x,e.y,scale*(.6+f),1-f*1.8);
 for(let i=0;i<count(wreck?17:10);i++){
  const a=rand(e.n+i)*TAU,d=r*(.14+rand(i+11)*.55);
  const x=e.x+Math.cos(a)*d,y=e.y+Math.sin(a)*d*.69-f*scale*.48;
  const w=scale*(.13+rand(i+31)*.14)*Math.min(1,f*6+.16);
  oval(c,x,y,w,w*1.13,f<.22?'#ffdc76':f<.45?'#ed6326':'#383435',.89*(1-f));
  if(f<.4)oval(c,x,y,w*.62,w*.69,'#fff3ac',1-f*2.4);
 }
 if(scale>30)sparks(c,e.x,e.y,t,0,e.n,true);
 if(wreck)for(let i=0;i<count(13);i++){
  const dx=(rand(i+e.n)-.5)*420,dy=-96-rand(i+54)*280;
  const x=e.x+t*dx,y=e.y+t*dy+465*t*t;
  if(y>ground(s.map,x))continue;
  c.save();c.translate(x,y);c.rotate(t*dx*.06);c.globalAlpha=clamp((1-f)*3);
  c.fillStyle='#272f35';c.fillRect(-6,-3,12,6);c.fillStyle='#b19161';c.fillRect(-6,-3,10,1.3);c.restore();
 }
}
function round(c,b,t,tracer){
 c.save();c.translate(b.x,b.y);c.rotate(Math.atan2(b.vy,b.vx));
 if(missile.has(b.type)){
  const len=23+6*Math.sin(t*75+b.id);
  glow(c,-15,0,16,.85);
  streak(c,-12,0,-len,0,4,'#ff8e37');streak(c,-12,0,-len*.81,0,2,'#fff6cd');
  c.fillStyle='#182432';c.fillRect(-14,-3.5,17,7);
  c.fillStyle=b.guide?'#64f7db':'#f4a857';c.fillRect(-5,-2.7,8,5.4);
  for(const sign of [-1,1])streak(c,-9,0,-14,6*sign,2.4,'#566674');
 }else if(b.type==='frag'){
  drawKit(c,throwable(b.kind).id,0,0,23,b.age*6);
 }else{
  const heavy=cannon.has(b.type),flak=b.type==='flak',len=heavy?54:flak?35:b.type==='auto'?27:18;
  const fx=b.type==='rifle'&&tracer&&COSMETICS_DB.tracers.find(v=>v.id===tracer);
  let tone=flak?'#ff9946':b.type==='mg'?'#ffe6ac':'#ffbd57';
  if(fx?.color){
   tone=fx.color;
   if(fx.tail){
    tone=c.createLinearGradient(-len,0,0,0);
    tone.addColorStop(0,fx.tail);tone.addColorStop(1,fx.color);
   }
  }
  streak(c,-len,0,0,0,heavy?9:4,tone,.25);
  streak(c,-len*.7,0,0,0,heavy?4:2,tone);
  streak(c,-len*.33,0,0,0,heavy?2:1,'#fffce2');
  if(heavy)oval(c,0,0,6,3.4,'#fff5ba');
 }
 c.restore();
}
export function effects(c,s,cam){
 c.save();
 for(const v of s.cars)if(v.hp&&visible(v.x,cam)){
  damaged(c,v,s.time);
 }
 for(const o of s.smokes||[])if(o.until>s.time&&visible(o.x,cam,o.r+60)){
  for(let i=0;i<count(20);i++){
   const phase=s.time*1.8+i;
   const angle=rand(i+3)*6.283,span=Math.sqrt(rand(i+31))*o.r*.78;
   const size=o.r*(.36+.045*Math.sin(phase));
   oval(c,o.x+span*Math.cos(angle),o.y+span*Math.sin(angle)+4*Math.cos(phase),size,size*.93,'#b1b7b6',.32*Math.min(1,(o.until-s.time)*3));
  }
 }
 for(const b of s.shots)if(visible(b.x,cam,80))round(c,b,s.time,s.people?.[b.owner]?.tracer);
 for(const e of s.events){
  const t=s.time-e.t;if(t<0||!visible(e.x,cam,260))continue;
  if(e.kind==='fire')muzzle(c,e,t,s);
  if(e.kind==='boom')explosion(c,s,e,t);
  if(e.kind==='metal')sparks(c,e.x,e.y,t,e.normal??-Math.PI/2,e.n);
  if(e.kind==='break'&&t<.56){
   const color=e.value==='crate'?'#c18c54':e.value==='barrier'?'#bbc7cd':'#d0af79';
   dust(c,e.x,e.y+24,t,65,e.n);
   for(let i=0;i<count(12);i++){
    const speed=rand(e.n+i);
    const x=e.x+(speed-.5)*289*t,y=e.y-(90+rand(e.n+i+18)*136)*t+516*t*t;
    if(y<ground(s.map,x))streak(c,x,y,x+7*speed,y-5,4,color,1-t/.56);
   }
  }
  if(e.kind==='smoke')for(let i=0;i<count(14);i++){
   const r=rand(i+e.n);
   oval(c,e.x+(r-.5)*210*t,e.y-t*(20+r*70),12+35*t,19+30*t,'#bac0b6',.46*(1-t));
  }
  if(e.kind==='flare'){
   for(const sign of [-1,1]){
    const x=e.x+sign*t*137,y=e.y-85*t+t*t*172;
    streak(c,e.x,e.y,x,y,5,'#ffdaa0',.58*(1-t));glow(c,x,y,31,1-t);
   }
  }
 }
 c.restore();
}
export function shake(s,p,v){
 const strength=prefs.shake/100;
 if(!strength)return 0;
 let amount=(v?.recoil||0)*4;
 for(const e of s.events){
  const t=s.time-e.t;
  if(e.kind!=='boom'||t>.34)continue;
  const near=clamp(1-Math.hypot(p.x-e.x,p.y-e.y)/460);
  amount+=near*(e.wreck?12:Math.min(8,Number(e.value)*.055||0))*(1-t/.34)**2;
 }
 return strength*Math.min(11,amount);
}
