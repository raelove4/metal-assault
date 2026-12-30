import {VISUAL_CONFIG} from '../config/visualConfig.js';
import {drawKit} from './kitArt.js';
import {flashTime,inside} from '../shared/tactical.js';
// 缓存循环的热流纹理。噪声沿纵轴上卷，近景火舌与背景烟柱错相。
const frames=[],noise=new Float32Array(256);
let seed=171;
for(let i=0;i<256;i++){seed=seed*16807%2147483647;noise[i]=seed/2147483647}
function turbulence(x,y){
 const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;
 const s=u*u*(3-2*u),t=v*v*(3-2*v),i=(a&15),j=(a+1)&15,k=(b&15)*16,l=((b+1)&15)*16;
 return (noise[k+i]*(1-s)+noise[k+j]*s)*(1-t)+(noise[l+i]*(1-s)+noise[l+j]*s)*t;
}
const sat=n=>Math.min(1,Math.max(0,n));
function plume(frame){
 if(frames[frame])return frames[frame];
 const canvas=document.createElement('canvas');canvas.width=128;canvas.height=80;
 const ctx=canvas.getContext('2d'),image=ctx.createImageData(128,80),data=image.data;
 const time=frame/48*16;
 for(let j=0,i=0;j<80;j++)for(let k=0;k<128;k++,i+=4){
  const x=k/64-1,h=(72-j)/72,drift=turbulence(x*4+4,h*4-time)-.5;
  const a=x*8+8+drift*(1+h*2),b=h*4-time;
  const n=turbulence(a,b)*.55+turbulence(a*2,b*2)*.3+turbulence(a*4,b*4)*.15;
  const edge=sat((1-x*x)*5)*sat((h+.08+drift*.12)*14);
  const heat=sat((n-.16-h*.72-x*x*.24)*2.1);
  const smoke=sat((n-.3)*2)*sat(1-h)*sat(h*4);
  const flame=sat(heat*5);
  data[i]=44+flame*211;data[i+1]=37+heat*210;data[i+2]=35+heat**3*145;
  data[i+3]=edge*Math.max(100*smoke,250*flame)*sat((1-h)*6);
 }
 ctx.putImageData(image,0,0);return frames[frame]=canvas;
}
function fire(c,z){
 const {x,y,r,age:t,bases}=z,frame=Math.floor(t*24);
 const fade=c.globalAlpha;
 // 每处火源独立起伏，前景短焰与后排主焰错开。
 for(const i of [-4,3,-2,5,0,-5,1,-3,4,-1,2]){
  const dy=bases?bases[i+5]:0;
  if(dy==null)continue;
  const size=[1,.55,.74,.97,.51,.35][Math.abs(i)];
  const h=(54+size*50+12*Math.sin(t*5+i*7.4))*size;
  const w=(29+size*23)*(1+.09*Math.sin(t*7+i));
  const f=(frame+17*(i+5))%48;
  c.save();c.translate(x+i*r/5,y+dy);
  c.beginPath();c.rect(-w,-130,w*2,130);c.clip();
  c.globalAlpha=fade*.86;
  c.drawImage(plume(f),-w/2,-h,w,h/.9);
  c.globalCompositeOperation='lighter';c.globalAlpha=fade*.73;
  const halo=c.createRadialGradient(0,0,0,0,0,w*.82);
  halo.addColorStop(0,'#ff871bc4');halo.addColorStop(.55,'#ec44102a');halo.addColorStop(1,'#ff460000');
  c.fillStyle=halo;c.fillRect(-w,-w,w*2,w);
  c.drawImage(plume((f+19)%48),-w*.39,-h*.57,w*.78,h*.64);
  for(let k=0;k<3;k++){
   const phase=(t*(.88+.14*k)+(i+5)*.617+k*.312)%1;
   c.globalAlpha=fade*(1-phase)*.92;c.fillStyle=k===1?'#fff6b0':'#ff9b33';
   c.fillRect((k-1)*7+phase*13*Math.sin(i+t*4+k),-phase*h*1.23,1.6,2+phase*1.8);
  }
  c.restore();
 }
}
export function drawShield(c,z){
 if(!z.hp)return;
 c.save();c.translate(z.x,z.y);c.fillStyle='#101d29';c.fillRect(-1,0,16,56);
 const steel=c.createLinearGradient(0,0,14,0);
 ['#a8bfca','#495e69','#213643','#72858c'].forEach((color,i)=>steel.addColorStop(i/3,color));
 c.fillStyle=steel;c.fillRect(1,2,12,52);c.fillStyle='#101e2a';c.fillRect(1,8,12,10);
 c.fillStyle='#7bdcef';c.fillRect(2,10,10,5);
 c.fillStyle='#ffc44a';for(let i=0;i<3;i++)c.fillRect(2,38+4*i,10,2);
 c.fillStyle='#071722';c.fillRect(-6,-6,26,4);c.fillStyle='#63e7c0';c.fillRect(-5,-5,24*z.hp/z.maxHp,2);c.restore();
}
function device(c,z){
 const closed=z.caught!=null,size=closed?38:z.kind==='claymore'?29:36;
 const base=closed||z.kind==='trap'?45:z.kind==='claymore'?45:39;
 c.save();c.globalAlpha=1;
 drawKit(c,closed?'closed':z.kind,z.x,z.y-(base-24)*size/48,size);
 c.fillStyle=z.team==='red'?'#ff5959':'#63cbff';c.fillRect(z.x-3,z.y-4,6,3);c.restore();
}
import {throws} from '../shared/tactical.js';
export function drawFields(c,zones,p){
 if(!zones?.length)return;
 c.save();
 for(const z of zones){
  if(z.kind==='shield'){c.globalAlpha=1;drawShield(c,z);continue}
  if(throws[z.kind]?.contact){c.globalAlpha=1;device(c,z);continue}
  const {x,y,r,age:t}=z,s=throws[z.kind];
  c.globalAlpha=Math.min(1,z.left*3);
  if(z.kind==='smoke'){
   if(p&&inside(z,p.cx??p.x,p.cy??p.y))c.globalAlpha*=VISUAL_CONFIG.smokeInsideAlpha;
   const a=r*Math.min(1,.22+t*3);
   for(let i=0;i<12;i++){
    const phase=i*2.4+t*.24,d=i===0?0:a*.58;
    const px=x+Math.sin(phase)*d,py=y+Math.cos(phase)*d;
    const g=c.createRadialGradient(px,py,0,px,py,a*.71);
    g.addColorStop(0,i%2?'#718390':'#526573');g.addColorStop(.52,'#627685ec');g.addColorStop(1,'#8497a500');
    c.fillStyle=g;c.beginPath();c.arc(px,py,a*.71,0,7);c.fill();
   }
  }else if(z.kind==='fire'){
   fire(c,z);
  }else if(t<.36){
   c.globalAlpha=1-t/.36;c.strokeStyle=s.color;c.lineWidth=3;c.beginPath();c.arc(x,y,r*t/.36,0,7);c.stroke();
  }
 }
 c.restore();
}
export function tacticalOverlay(c,zones,p,w,h){
 if(!p||p.hp<=0||p.alive===false)return;
 let fade=0;
 for(const z of zones||[])if(z.kind==='flash'&&z.targets.includes(p.id))fade=Math.max(fade,flashTime(z,p.id)/(throws.flash.duration*(p.id===z.owner?throws.flash.selfScale:1)));
 if(!fade&&!p.boost&&!p.trapped)return;
 c.save();
 if(fade){
  c.globalAlpha=.92*Math.sqrt(fade);c.fillStyle='#e1e5dd';c.fillRect(0,0,w,h);
  c.globalAlpha=1;c.fillStyle='#263649';c.textAlign='center';c.font='bold 18px sans-serif';c.fillText('视野受扰',w/2,h*.38);
 }
 if(p.trapped>0){
  c.fillStyle='#311c14ed';c.fillRect(w/2-82,h-151,164,26);c.textAlign='center';
  c.fillStyle='#ffcd81';c.font='bold 14px sans-serif';c.fillText('陷阱夹 · 定身 '+p.trapped.toFixed(1)+' s',w/2,h-133);
 }
 if(p.boost>0&&!(p.car>=0)){
  c.fillStyle='#08202ded';c.fillRect(w/2-69,h-116,138,26);
  c.fillStyle='#74ebd5';c.textAlign='center';c.font='bold 14px sans-serif';c.fillText('强心针  '+p.boost.toFixed(1)+' s',w/2,h-98);
 }
 c.restore();
}
