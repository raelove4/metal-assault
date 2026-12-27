import {vehicles as V,ground,arms as A,rules as R} from '../config/vehicles.js';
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
 const bridge=m.scene==='bridge',g=c.createLinearGradient(0,0,0,720);
 g.addColorStop(0,bridge?'#5c607a':'#37648b');g.addColorStop(.65,bridge?'#eda073':'#acd5dc');g.addColorStop(1,'#ffdfa3');rect(0,0,m.width,810,g);
 disc(m.width*.5-230,220,73,'#fff4ceab');
 for(let i=0;i<3;i++)for(let x=-300;x<m.width;x+=181){
  const y=350+i*90+90*Math.sin(x*3.11+i);
  shape(['#92a4ac','#738697','#526977'][i],x-250,730,x,y,x+75,y+77,x+126,y+60,x+302,730);
 }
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
 rect(0,0,m.width,810,'#12213432');
 for(const d of m.decks){
  const x=d.ladder;rect(x-14,d.y,4,728-d.y,'#3e4950');rect(x+10,d.y,4,728-d.y,'#3e4950');
  for(let y=d.y;y<728;y+=14)rect(x-12,y,24,3,'#b9c3b2');
  truss(d.x,d.y+27,Math.round(d.w/50),d.w/Math.round(d.w/50),'#29333f');
  rect(d.x,d.y,d.w,d.h,'#323f4b');rect(d.x,d.y,d.w,4,'#c2bda1');
  for(let i=0;i<d.w;i+=23)rect(d.x+i,d.y+5,9,5,'#e5ac4b');
 }
 for(let x=0;x<m.width;x+=2){
  const y=ground(m,x);rect(x,y,2,810-y,'#263543');rect(x,y,2,4,'#e4d1a4');rect(x,y+5,2,10,'#53606e');
  if(x%64<36)rect(x,y+10,2,3,gold);
 }
 truss(0,789,Math.ceil(m.width/94),94,'#121e2a');
 for(const x of m.stations){
  rect(x-35,680,70,48,ink);rect(x-31,684,62,37,'#435950');rect(x-23,692,46,6,teal);
  label(c,'AT  /  3 · 4',x,674,teal,14);
 }
 return out;
}
function wheel(x,y,r,t){
 disc(x,y,r,ink,'#080c0f');disc(x,y,r*.67,'#596268','#283342');disc(x,y,r*.31,'#1b2228');
 for(let i=0;i<5;i++)disc(x+Math.cos(t+i*1.257)*r*.48,y+Math.sin(t+i*1.257)*r*.48,1.25,'#c6c7ac');
}
export function paintCar(ctx,v,time){
 c=ctx;
 const k=v.type,d=V[k],w=d.w/2,h=d.h/2,flip=Math.cos(v.aim)<0?-1:1;
 const base=({apache:'#525a45',hawk:'#424f59',tank:'#998865',apc:'#758475',medic:'#c8c6ad',jeep:'#a98254',gun:'#596851'})[k],accent=teams[v.team];
 c.save();c.translate(v.x,v.y);c.rotate(v.tilt);c.scale(flip,1);
 if(d.air){
  const cargo=k==='hawk';
  shape(base,-31,3,-119,-9,-138,-36,-123,-37,-103,-21,-17,-19);
  disc(-119,-20,5,ink);
  const t=time*28;
  line('#17232c',2,-119+Math.cos(t)*19,-20+Math.sin(t)*19,-119-Math.cos(t)*19,-20-Math.sin(t)*19);
  shape(base,-69,-17,-39,-31,28,-29,54,-15,73,6,56,20,-37,19,-62,5);
  shape('#193344',17,-26,33,-23,61,0,18,-2);
  line('#84c8d8',3,22,-21,33,-18,50,-5);
  shape('#263947',-6,-25,12,-26,12,-2,-6,-5);
  shape('#313e38',-54,-33,-39,-42,3,-42,16,-31);
  rect(-15,-54,6,16,ink);rect(-25,-52,27,5,ink);
  line('#12203377',3,-146,-51,119,-51);
  const span=126*Math.sin(time*32);
  line(ink,4,-13-span,-51,-13+span,-51);
  rect(-39,-19,28,30,cargo?'#101922':'#323b35');
  if(cargo)rect(-35,-16,19,13,'#4d7382');
  else for(let j=0;j<3;j++)disc(-37+j*10,11,5,ink,'#90978b');
  for(const x of [-43,40]){line(ink,3,x,11,x-6,h-5);wheel(x-6,h-5,6,0)}
 }else if(k==='gun'){
  shape(base,-55,23,-17,-10,22,-8,55,21,42,24,0,10,-43,25);
  wheel(-9,10,14,0);rect(-24,-13,42,13,base);
 }else{
  if(k==='tank'){
   shape(ink,-61,5,62,5,52,29,-49,29);
   for(let i=-2;i<=2;i++)wheel(i*21,17,11,v.x/11);
   shape(base,-62,5,-51,-10,33,-13,67,2,60,13,-60,13);
   shape('#716347',-36,-9,-25,-29,14,-33,39,-20,35,-8);
   rect(-23,-37,20,6,ink);line(ink,1,-31,-22,-37,-56);
  }else{
   const ambulance=k==='medic',apc=k==='apc';
   shape(base,-w,10,-w,-h+6,w-31,-h+6,w-15,-9,w,-4,w,12,-w+6,16);
   shape('#1e3440',w-35,-h+9,w-30,-h+9,w-16,-7,w-35,-7);
   rect(w-32,-h+10,5,11,'#75afba');
   if(ambulance){
    rect(-w+5,-h+10,48,31,'#eee6cd');rect(-35,-18,10,23,'#d34639');rect(-42,-11,24,9,'#d34639');
    rect(13,-h,14,6,Math.sin(time*10)>0?red:teal);
   }else{
    rect(-27,-h+12,32,13,apc?'#3f5148':'#2f4a5b');rect(-14,-h-5,26,13,ink);
   }
   for(const x of apc?[-40,-13,13,40]:[-w+18,w-18])wheel(x,h-13,13,v.x/13);
  }
  if(k!=='medic'){
   for(let i=0;i<5;i++)rect(-w+8+i*6,-5,3,11,'#373b37');
   shape('#22291977',-14,-6,3,-6,12,7,-7,7);
  }
  rect(-w+4,9,w*2-10,3,'#111923');rect(w-8,1,7,5,'#ffdf90');
 }
 rect(-w*.68,-9,6,15,accent);rect(-w*.68+9,-9,3,15,accent);
 c.restore();
 if(d.guns.length){
  c.save();c.translate(v.x,v.y-d.h*.34);c.rotate(v.aim);
  const len=(k==='gun'?88:k==='tank'?92:d.air?41:52)-(v.recoil||0)*11;
  const r=k==='tank'||k==='gun'?5:3;
  rect(-4,-r,len,r*2,ink);rect(1,-r+1,len-6,r,'#83908c');rect(len-13,-r-2,12,2*r+4,ink);
  disc(0,0,8,base,ink);disc(0,0,3,'#b2b198');
  if(v.recoil>.19)shape('#ffce70',len,0,len+13,-7,len+32,0,len+11,5);
  c.restore();
 }
}
export function scene(ctx,s,cam,back,players){
 c=ctx;c.drawImage(back,-cam,0);c.save();c.translate(-cam,0);
 for(const r of s.walls)if(r.hp){
  rect(r.x,r.y,r.w,r.h,ink);
  for(let y=r.y;y<728;y+=16)rect(r.x+2,y+1,r.w-4,14,y%32<16?'#a58d62':'#7e704e');
 }
 for(const v of s.cars){
  if(!v.hp){if(!v.target)label(c,Math.ceil(v.tick)+'s',v.x,v.y,gold);continue}
  const cfg=V[v.type],t=s.time;
  if(v.active)disc(v.x,v.y,cfg.aura,'#35ef9922',teal);
  if(v.shield)disc(v.x,v.y,95,'#ffe49835',gold);
  paintCar(c,v,t);
  if(v.hp<cfg.hp*R.critical)for(let i=0;i<9;i++){
   const f=(t+i/9)%1;disc(v.x-15-f*42+Math.sin(f*13)*9,v.y-12-f*110,6+21*f,'rgba(18,22,26,'+(.81-f*.79)+')');
  }
  const y=v.y-(cfg.air?84:63);
  label(c,(v.target?'靶标':cfg.name)+' '+Math.ceil(v.hp),v.x,y,teams[v.team],14);
  rect(v.x-42,y+4,84,5,ink);rect(v.x-42,y+4,84*v.hp/cfg.hp,5,v.hp/cfg.hp<.3?red:teams[v.team]);
  if(v.crew.some(Boolean))label(c,v.crew.filter(Boolean).map(id=>s.people[id]?.name).join(' / ').slice(0,27),v.x,y-18,white,13);
 }
 players();
 for(const p of Object.values(s.people))if(!p.waiting&&p.hp&&(p.car<0||V[s.cars[p.car].type].exposed)){
  if(p.chute){shape(teal,p.x-50,p.y-71,p.x-36,p.y-95,p.x,p.y-104,p.x+36,p.y-95,p.x+50,p.y-71);line(white,1,p.x-50,p.y-71,p.x,p.y,p.x+50,p.y-71)}
  label(c,p.name,p.x,p.y-39,teams[p.team],14);
  rect(p.x-22,p.y-35,44,4,ink);rect(p.x-22,p.y-35,p.hp*.44,4,teal);
 }
 for(const b of s.shots){
  c.save();c.translate(b.x,b.y);c.rotate(Math.atan2(b.vy,b.vx));
  const big=A[b.type]?.r>30;
  line(b.guide?teal:gold,big?5:2,-(big?37:18),0,0,0);
  if(big){rect(-13,-4,15,8,ink);rect(0,-3,6,6,red)}
  c.restore();
 }
 for(const e of s.events){
  const f=(s.time-e.t)/.9;
  c.globalAlpha=Math.max(0,1-f);
  if(e.kind==='boom'||e.kind==='flare'){
   const r=(Number(e.value)||113)*Math.sqrt(f);
   disc(e.x,e.y,r,'#ff88393a',gold);
   for(let i=0;i<9;i++)disc(e.x+r*.56*Math.cos(i*7),e.y+r*.53*Math.sin(i*7),r*.42,i%2?'#ff872d95':'#ffdd8577');
  }
  if(e.kind==='metal')for(let j=0;j<8;j++)line(gold,2,e.x+Math.cos(j)*f*99,e.y+Math.sin(j)*f*99,e.x+Math.cos(j)*f*113,e.y+Math.sin(j)*f*113);
  if(['hit','metal','heal'].includes(e.kind))label(c,e.kind==='heal'?e.value:'−'+e.value,e.x+Math.sin(e.n)*24,e.y-32-f*67,e.kind==='heal'?teal:gold,20);
  c.globalAlpha=1;
 }
 c.restore();
}
