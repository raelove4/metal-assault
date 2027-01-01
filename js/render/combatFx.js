import {drawKit} from './kitArt.js';
import {throwable} from '../shared/tactical.js';
import {meleeWeapons,duration} from '../config/melee.js';
import {slashPose} from '../shared/meleePose.js';
const tau=2*Math.PI;
function circle(c,r){
  c.beginPath();c.arc(0,0,r,0,tau);c.stroke();
}
export function drawFrag(c,x,y,rotation=0,scale=1){
  c.save();c.translate(x,y);c.rotate(rotation);c.scale(scale,scale);
  c.fillStyle='#111b19';c.fillRect(-3,-10,6,5);
  c.beginPath();c.ellipse(0,0,7.4,8,0,0,tau);c.fill();
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    c.fillStyle=['#a0b16b','#758749','#506338'][i+1];
    c.fillRect(j*(i?3.5:4.4)-1.55,4.55*i-1.8,3.1,3.6);
  }
  c.fillStyle='#ffc24e';c.fillRect(-5,-5,10,1.6);
  c.strokeStyle='#c8d5dc';c.lineWidth=2;c.beginPath();c.moveTo(-5,-10);c.lineTo(4,-10);c.lineTo(8,4);c.stroke();
  c.translate(-5.5,-8);c.lineWidth=1.4;circle(c,2.65);c.restore();
}
function grip(c,f){
  c.scale(Math.cos(f.aimAngle)<0?-1:1,1);
  c.translate(f.stance==='prone'?14:1,f.stance==='crouch'?3:-4);
  return Math.atan2(Math.sin(f.aimAngle),Math.abs(Math.cos(f.aimAngle)));
}
export function drawKnife(c,f){
  const a=grip(c,f),pose=slashPose(f.meleeSlashTimer,f.meleeId);
  c.translate(pose.x*50,-pose.y*50);c.rotate(a-pose.angle);
  drawBlade(c,f.meleeId);
}
export function drawBlade(c,id){
  c.fillStyle='#111d26';c.fillRect(-2,-3,12,6);c.fillRect(8,-6,3,12);
  if(id==='hammer'||id==='axe'){
    const x=id==='axe'?25:32;
    c.fillStyle='#a37548';c.fillRect(9,-2,x-8,4);
    c.fillStyle='#45596a';c.fillRect(x,-8,9,16);
    c.fillStyle='#dae5ef';
    if(id==='axe'){c.beginPath();c.moveTo(x,2);c.lineTo(x-5,12);c.lineTo(x+9,11);c.lineTo(x+7,2);c.fill()}
    else for(const y of [-10,8])c.fillRect(x-1,y,11,3);
    return;
  }
  if(id==='baton'){c.fillStyle='#293843';c.fillRect(7,-2,30,4);c.fillRect(13,0,3,9);c.fillStyle='#66dfbf';c.fillRect(11,-2,2,4);return}
  if(id==='saber')c.transform(2,0,0,1,-10,0);
  c.fillStyle='#ecfaff';c.beginPath();c.moveTo(11,-3);c.lineTo(26,-2);c.lineTo(20,2);c.lineTo(11,3);c.fill();
  c.fillStyle='#8ca6b9';c.fillRect(11,-2,10,2);
}
function trail(c,f){
  const w=meleeWeapons[f.meleeId]||meleeWeapons.knife,total=duration(w);
  const t=1-f.meleeSlashTimer/total;
  if(t<=.19||t>=.89)return;
  c.save();c.translate(f.cx,f.cy);
  const a=grip(c,f),end=Math.min(.62,t),start=Math.max(.19,t-.38);
  c.globalAlpha*=Math.min(1,(.89-t)/.27);
  // 沿刀尖之前的轨迹逐段变窄，左右朝向共用同一姿态曲线。
  const reach=(f.stance==='prone'?.4:.48)*w.meleeRange;
  let lastX,lastY;
  c.lineCap='round';
  for(let i=0;i<=18;i++){
    const u=i/18,pose=slashPose(total*(1-start-u*(end-start)),w.id);
    const x=50*pose.x+reach*Math.cos(a-pose.angle);
    const y=-50*pose.y+reach*Math.sin(a-pose.angle);
    if(i){
      c.beginPath();c.moveTo(lastX,lastY);c.lineTo(x,y);
      c.strokeStyle=f.team==='blue'?'#37b9eb99':'#f98054aa';c.lineWidth=1+6*u;c.stroke();
      c.strokeStyle='#f3ffff';c.lineWidth=2.4*u;c.stroke();
    }
    lastX=x;lastY=y;
  }
  c.restore();
}
export function drawWorldFx(c,s,use3D){
  for(const f of s.fighters)if(f.alive&&f.meleeSlashTimer>0)trail(c,f);
  for(const g of s.grenades){
    drawKit(c,throwable(g.kind).id,g.x,g.y,23,g.spin||0);
    c.save();c.translate(g.x,g.y);
    const hot=g.kind!=='fire'&&g.fuse<.6;
    c.strokeStyle=hot?'#ff6343':throwable(g.kind).color;c.lineWidth=hot?2:1;
    c.globalAlpha*=hot?.74+.26*Math.cos(g.fuse*33):.6;
    circle(c,hot?14+1.5*Math.cos(g.fuse*33):13);c.restore();
  }
  for(const fx of s.highlights?.flashes||[]){
    const t=fx.age/.38,r=10+32*(1-(1-t)**3);
    c.save();c.translate(fx.x,fx.y);c.globalAlpha*=1-t;c.strokeStyle=fx.color;
    c.lineWidth=2*(1-t)+.4;circle(c,r*.69);
    for(let i=0;i<12;i++){
      c.rotate(tau/12);c.fillStyle=i%2?fx.color:'#fff';
      c.fillRect(r,0,(i%2?14:7)*(1-t),1.65);
    }
    c.restore();
  }
}
export function drawKill(c,h,x,y){
  const k=h?.ribbon;
  if(!k)return;
  c.save();c.globalAlpha*=Math.min(1,(1.65-k.age)*4);
  c.translate(x,y+10*Math.max(0,1-k.age*9)**2);
  const g=c.createLinearGradient(-170,0,170,0);
  for(const n of [0,.22,.78,1])g.addColorStop(n,n===0||n===1?'#08152000':'#081520f5');
  c.fillStyle=g;c.fillRect(-170,-22,340,44);
  c.fillStyle=k.color;c.fillRect(-108,-22,216,1);
  c.save();c.translate(-94,0);c.rotate(Math.PI/4);
  c.strokeStyle=k.color;c.lineWidth=2;c.strokeRect(-10,-10,20,20);
  c.rotate(-Math.PI/4);
  if(k.kind==='近战'){
    c.rotate(.73);c.fillRect(-1,2,2,7);c.fillRect(-5,1,10,2);
    c.beginPath();c.moveTo(-2,0);c.lineTo(-2,-11);c.lineTo(2,-6);c.lineTo(2,0);c.fill();
  }else if(k.kind==='爆破'){
    drawFrag(c,0,1,.3,.82);
  }else if(k.kind==='爆头'){
    circle(c,5);
    for(let i=0;i<4;i++){c.rotate(Math.PI/2);c.fillRect(4,-1,10,2)}
  }else{
    c.beginPath();c.moveTo(-6,0);c.lineTo(-2,4);c.lineTo(6,-4);c.stroke();
  }
  c.restore();
  c.textBaseline='middle';c.textAlign='left';c.font='bold 15px sans-serif';
  c.fillText(k.kind+'击杀',-68,-7);c.fillStyle='#fff';c.fillText(k.name||'敌方',4,-7,115);
  c.fillStyle=k.color;c.font='bold 12px sans-serif';c.fillText(k.detail,-68,10,190);c.restore();
}
