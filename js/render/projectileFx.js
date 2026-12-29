// 长度、亮芯宽度均采用世界像素。只读取弹道，绝不参与命中计算。
import {optics} from '../config/collection.js';
const tails=Object.fromEntries(optics.tracers.map(([,,,head,tail])=>[head,tail]));
const profiles = {
  akm:[37,1.75], vector:[18,1.12], svd:[56,1.85],
  g18:[16,1.2], deagle:[26,1.9], mp5:[22,1.3], m4a1:[32,1.5],
  m870:[13,1.05], lmg:[39,1.8], awp:[72,2.1]
};

function wedge(ctx, length, radius, paint, opacity) {
  ctx.globalAlpha = opacity;
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.moveTo(-length,0);
  ctx.lineTo(-radius,-radius);
  ctx.quadraticCurveTo(0,-radius,0,0);
  ctx.quadraticCurveTo(0,radius,-radius,radius);
  ctx.closePath();
  ctx.fill();
}

function rocket(ctx, distance, tint) {
  const pulse = Math.sin(distance * 0.13);
  for (let i=0; i<10; i++) {
    const offset = 30+i*9+distance%9;
    if (offset+9>distance) break;
    ctx.globalAlpha = 0.21*(1-(offset-30)/90);
    ctx.fillStyle = '#bccbd2';
    ctx.beginPath();
    ctx.arc(-offset,Math.sin((distance-offset)*0.28)*1.8,3+i*0.6,0,Math.PI*2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(-20,0);
  wedge(ctx,24+4*pulse,4.6,tint,0.38);
  wedge(ctx,19+4*pulse,2.7,'#ff922b',1);
  wedge(ctx,11+2*pulse,1.6,'#fff4bf',1);
  ctx.restore();
  ctx.globalAlpha=1;
  ctx.strokeStyle='#121d25'; ctx.lineWidth=1.1;
  ctx.fillStyle='#75865a';
  ctx.beginPath();
  ctx.moveTo(0,0);
  for(const [x,y] of [[-6,-3.6],[-13,-3.6],[-15,-2],[-20,-4],[-20,4],[-15,2],[-13,3.6],[-6,3.6]]) ctx.lineTo(x,y);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#fbbf49'; ctx.fillRect(-9,-3,2,6);
  ctx.fillStyle='#dae3bd'; ctx.fillRect(-13,-2.6,6,1);
  ctx.fillStyle='#344433'; ctx.fillRect(-19,1,12,1.5);
}

export function drawRound(ctx, b, opacity=1, spent=false) {
  const distance = b.traveled;
  if (!(distance>0)) return;
  ctx.save();
  ctx.translate(b.x,b.y);
  ctx.rotate(Math.atan2(b.vy,b.vx));
  const tint = b.color || '#ffd166';
  if (b.explosive) {
    ctx.scale(Math.min(1,distance/50), Math.min(1,distance/18));
    rocket(ctx,distance,tint);
  } else {
    const [span,width] = profiles[b.weaponId] || profiles.m4a1;
    const length = Math.min(distance,span*(b.isCustomTracer ? 1.35 : 1));
    const r = Math.min(width,length/4);
    const gradient = ctx.createLinearGradient(-length,0,0,0);
    gradient.addColorStop(0,'transparent');
    if(tails[tint])gradient.addColorStop(.32,tails[tint]);
    gradient.addColorStop(0.72,tint);
    gradient.addColorStop(1,tint);
    wedge(ctx,length,r*2.3,gradient,opacity*0.23);
    wedge(ctx,length,r,gradient,opacity);
    wedge(ctx,length*0.69,r*0.5,'#fff9db',opacity*0.94);
    if (!spent) {
      ctx.globalAlpha=opacity;
      ctx.fillStyle='#fffef2';
      ctx.fillRect(-r*2.1,-r*0.59,r*1.9,r*1.18);
    }
  }
  ctx.restore();
}

export function drawProjectiles(ctx, bullets, trails) {
  for (const t of trails) drawRound(ctx,t,0.78*(t.fade/0.06)**2,true);
  for (const b of bullets) drawRound(ctx,b);
}
