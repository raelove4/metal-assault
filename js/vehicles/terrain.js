import {panorama} from '../render/assets/frontlineArt.js';
import {drawSurfaceWear,surfaceRandom} from '../render/assets/surfaceWear.js';
import {ground} from '../config/vehicles.js';

function paint(c){
 const box=(x,y,w,h,k)=>{c.fillStyle=k;c.fillRect(x,y,w,h)};
 const beam=(x,y,a,b,color,t=1)=>{
  c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle=color;c.lineWidth=t;c.stroke();
 };
 const shade=(y,h,a,b)=>{const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g};
 return {box,beam,shade};
}
export function sky(c,m){
 const {box,beam,shade}=paint(c),rng=surfaceRandom(m.width),w=m.width;
 if(m.scene==='armor'){
  c.drawImage(panorama({width:w,height:810,backdrop:'dust_relay'}),0,0);
  box(0,0,w,810,shade(0,680,'#a0573114','#e1ac7180'));
  return;
 }
 const port=m.scene==='bridge';
 box(0,0,w,810,shade(0,515,port?'#525e83':'#598db3',port?'#ffd19a':'#f4eed9'));
 const x=w*.42,y=178,g=c.createRadialGradient(x,y,17,x,y,310);
 g.addColorStop(0,'#fff6caef');g.addColorStop(.21,'#fff3bc66');g.addColorStop(1,'#ffe8bd00');
 box(x-310,y-310,620,620,g);
 for(let i=0;i<68;i++){
  const x=rng()*w,y=rng()*295+28;
  for(let j=0;j<9;j++)box(x+rng()*105,y+rng()*18,32+rng()*140,1+rng()*6,'#fff3db19');
 }
 for(let i=0;i<3;i++){
  c.beginPath();c.moveTo(0,730);
  for(let x=0;x<w+160;x+=80+rng()*60)c.lineTo(x,362+83*i+43*Math.sin(x*.008+i)+rng()*60);
  c.lineTo(w,730);c.closePath();c.fillStyle=(port?['#aa8c89','#877b82','#606779']:['#b0bec1','#90a6b0','#748c9a'])[i];c.fill();
 }
 if(port){
  c.save();c.globalAlpha=.48;
  c.drawImage(panorama({backdrop:'port',width:w,height:810}),0,270,w,430);c.restore();
 }else{
  for(let x=25;x<w;x+=316){
   const y=500+rng()*50;
   box(x,y,303,211,'#556a7c');box(x-6,y,315,6,'#374f61');
   for(let i=0;i<13;i++)box(x+8+22*i,y+16,17,21,i%4?'#84969b':'#d9bd8c');
   box(x+39,y-98,4,98,'#495768');
   for(let i=-2;i<3;i++)box(x+17+i*10,y-89,5,4,'#ffe1a7');
   beam(x+39,y-89,x-25,y,'#546073');
  }
 }
 box(0,292,w,397,shade(292,397,'#f9deb200','#fce7c449'));
}

// 背板与梯道同源定位。磨损与阴影只烘焙一次，不随相机震动重采样。
export function finishTerrain(c,m){
 const {box,beam,shade}=paint(c),rng=surfaceRandom(m.width),ink='#142330',rim='#9aa9af';
 const tile=document.createElement('canvas');tile.width=tile.height=384;
 drawSurfaceWear(tile.getContext('2d'),384,true,true,false);
 const wear=c.createPattern(tile,'repeat');
 function weather(x,y,w,h){
  c.save();c.globalCompositeOperation='multiply';box(x,y,w,h,wear);c.restore();
 }
 function panel(x,y,w,h,i){
  box(x,y,w,h,ink);box(x+3,y+4,w-6,h-5,shade(y,h,'#526373','#30404c'));
  box(x+5,y+6,w-10,4,'#829398');
  for(const dx of [7,w-18]){
   box(x+dx,y+6,11,h-8,'#213443');box(x+dx,y+6,4,h-8,'#667681');
   for(let a=y+12;a<y+h-6;a+=39)box(x+dx+4,a,3,3,'#0d1823');
  }
  for(let j=0;j<5;j++)box(x+27,y+22+5*j,42,3,ink);
  box(x+w-80,y+19,50,9,ink);box(x+w-78,y+21,46,3,'#f8cf86');
  c.font='bold 29px monospace';c.textAlign='right';c.fillStyle='#bbc7c663';
  c.fillText('0'+i,x+w-25,y+h-19);
  c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);c.lineTo(x+w,y+21);c.lineTo(x+38,y+21);c.lineTo(x,y+h-3);c.fillStyle='#08152655';c.fill();
  weather(x,y,w,h);
 }
 if(m.scene==='armor'){
  for(let x=35,i=1;x<m.width;x+=530,i++){
   const y=ground(m,x)-110;
   panel(x,y,225,145,i);
   box(x-5,y-7,235,8,'#b29669');
   for(let j=0;j<7;j++)box(x+6+j*31,y-5,20,4,'#503e30');
   beam(x+198,y,x+198,y-103,ink,3);box(x+195,y-107,6,5,'#ff8752');
   beam(x+198,y-95,x+143,y,ink);beam(x+198,y-95,x+245,y,ink);
  }
 }else if(m.scene==='bridge'){
  for(let x=0;x<m.width;x+=480){
   box(x,393,41,333,shade(394,336,'#697a89','#253e51'));
   box(x+4,393,7,333,rim);box(x+14,395,21,330,'#253a47');
   for(let y=397;y<720;y+=93){
    box(x-6,y,53,17,'#465869');box(x-6,y,53,3,rim);
    for(let j=0;j<4;j++)box(x+j*12,y+6,4,4,ink);
   }
   weather(x,396,40,327);
   for(const h of [0,9]){
    c.beginPath();c.moveTo(x+20,412+h);c.quadraticCurveTo(x+260,570+h,x+500,412+h);
    c.strokeStyle='#293b49';c.lineWidth=2;c.stroke();
   }
   for(let j=0;j<5;j++)box(x+44+87*j,701,76,6,j%2?'#293c48':'#738996');
  }
  for(const d of m.decks.filter(d=>d.kind==='crane')){
   const x=d.x+d.w/2;
   for(let y=261;y<713;y+=62){
    box(x-58,y,117,9,'#422c25');box(x-58,y,117,3,'#dcaa6a');
    for(const i of [-53,-45,42,50])box(x+i,y+3,4,4,'#bbb3a0');
   }
   for(let i=-27;i<50;i+=31)beam(x+i+2,225,x+i+15,200,'#c5e4e875',5);
   weather(x-47,186,113,79);
  }
 }else{
  for(const x of [265,m.width/2,m.width-265]){
   for(let i=0;i<3;i++)panel(x-228+i*152,540,151,183,i+1);
   weather(x-225,442,450,100);
  }
 }
 for(const [i,d] of m.decks.entries()){
  const {x,y,w,h,ladder:l}=d;
  if(d.kind==='gantry'||d.kind==='truss')panel(x,y+17,w,104,i+1);
  if(d.kind==='container'){
   box(x+3,y+5,w-6,h-9,'#873e30');
   for(let j=7;j<w-9;j+=14){box(x+j,y+6,9,h-12,'#ad5239');box(x+j,y+6,2,h-12,'#d5855e')}
   box(x+16,y+30,110,25,'#662f26');c.fillStyle='#edddc2';c.font='bold 14px monospace';c.textAlign='left';c.fillText('MA / 24-07',x+22,y+47);
   weather(x,y,w,h);
  }
  box(x,y,w,17,ink);box(x+2,y+2,w-4,11,'#506071');box(x,y,w,3,'#d3d1bb');
  for(let j=3;j<w-10;j+=57){
   box(x+j,y+3,4,12,ink);box(x+j+8,y+6,3,3,rim);
   box(x+j+13,y+7,Math.max(0,Math.min(33,w-j-14)),3,'#ffbd51');
  }
  box(x,y+16,w,17,shade(y+16,17,'#08142473','#08142400'));
  for(const dx of [-15,10]){
   box(l+dx,y,6,728-y,ink);box(l+dx+1,y,2,728-y,rim);
  }
  for(let j=y;j<725;j+=14){box(l-11,j,22,5,'#283944');box(l-11,j,22,2,j===y?gold:rim)}
  weather(x,y,w,15);
 }
 for(let x=0;x<m.width;x+=2){
  const y=ground(m,x),j=x%126;
  box(x,y+16,2,810-y-16,j<6?ink:'#344554');box(x,y+16,2,10,'#172434');
  if(j===10||j===114)box(x,y+29,4,4,rim);
  if(j>25&&j<99)for(let a=0;a<4;a++)box(x,y+35+5*a,2,3,ink);
  if(rng()<.15)box(x,y+4,2,9,'#1018205a');
  if(j===0)weather(x,y+26,126,810-y-26);

 }
}
const gold='#ffc55d';
