import {gunnerOf} from './tactics.js';
import {advance,slew} from './physics.js';
import {pitch,presentFoot} from './simulation.js';
import {vehicles} from '../config/vehicles.js';
import {decode} from './snapshot.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const near=(a,b)=>a&&b&&a.hp&&b.hp&&Math.hypot(a.x-b.x,a.y-b.y)<125;
function interpolate(old,v,f){
 if(!near(old,v))return v;
 const r={...v};
 for(const k of ['x','y','tilt','recoil','yaw'])if(Number.isFinite(old[k])&&Number.isFinite(v[k]))r[k]=mix(old[k],v[k],f);
 r.aim=angle(old.aim,v.aim,f);
 return r;
}
export function networkView(id,maps){
 let received=0,frames=[],pending=[],last=null,rendered,clock=0,serial=0;
 return {
  send(u,now){
   const cmd={...u,seq:++serial};
   pending.push({cmd,now});if(pending.length>16)pending.shift();
   return cmd;
  },
  receive(packet,now){
   if(last&&packet.seq<last.seq)return null;
   const data=decode(packet,last);
   if(!data)return null;
   received=now;last=data;
   const ack=data.people[id]?.ack||0;
   serial=Math.max(serial,ack);
   pending=pending.filter(a=>a.cmd.seq>ack&&now-a.now<180);
   frames.push(data);if(frames.length>6)frames.shift();
   if(frames.length===1)clock=data.time;
   return data;
  },
  reset(){frames=[];pending=[];last=rendered=null},
  draw(u,now,dt){
   if(!last)return null;
   const s={...last,map:maps[last.arena],people:{...last.people},cars:last.cars.slice()};
   if(s.over||s.time<0)return s;
   const me=s.people[id];if(!me)return s;
   clock=Math.max(frames[0].time,Math.min(last.time,clock+dt+(last.time-.075-clock)*Math.min(1,dt*10)));
   const i=frames.findIndex(a=>a.time>=clock),b=frames[Math.max(i,0)],a=frames[Math.max(i-1,0)];
   const f=clamp((clock-a.time)/(b.time-a.time||1));
   s.time=clock;
   for(const v of last.cars){
    if(!v.hp)continue;
    const driver=v.crew[0]===id,gunner=gunnerOf(v,s.people)===id;
    let r=near(b.cars[v.id],v)?{...interpolate(a.cars[v.id],b.cars[v.id],f)}:{...v};
    // 最新权威帧立即决定乘员、损伤、武器和冷却，延迟只作用于姿态。
    r={...v,x:r.x,y:r.y,tilt:r.tilt,aim:r.aim,yaw:r.yaw,recoil:r.recoil};
    if(driver||gunner){
     const target={...v};
     const world={map:s.map,walls:s.walls,blocked:(x,y,w,h)=>s.walls.some(t=>t.hp&&x+w>t.x&&x-w<t.x+t.w&&y+h>t.y&&y-h<t.y+t.h)};
     const start=Math.max(now-130,pending[0]?.now??now-dt*1000);
     let j=0;
     for(let t=start;t<now;t+=1000/60){
      while(j+1<pending.length&&pending[j+1].now<=t)j++;
      const input=t+1000/60>=now?u:pending[j]?.cmd||u;
      const step=Math.min(1/60,(now-t)/1000);
      if(driver){
       target.drive=+input.d-+input.a;target.lift=+input.s-+input.w;target.brake=input.brake;
       advance(world,target,step);
      }
      if(gunner&&vehicles[v.type].guns.length)slew(target,pitch(target,input.x,input.y),step);
     }
     const old=rendered?.cars[v.id],blend=1-Math.exp(-dt*26);
     if(driver){
      const smooth=near(old,v)&&old.crew[0]===id&&Math.hypot(old.x-target.x,old.y-target.y)<54;
      for(const k of ['x','y','tilt'])r[k]=smooth?mix(old[k],target[k],blend):target[k];
     }
     if(gunner){r.aim=target.aim;r.yaw=target.yaw;r.recoil=v.recoil}
    }
    s.cars[v.id]=r;
   }
   for(const [key,p] of Object.entries(s.people)){
    const car=s.cars[p.car],prev=a.people[key],next=b.people[key];
    if(car)s.people[key]={...p,x:car.x,y:car.y,aim:car.aim};
    else if(key===id)s.people[key]=presentFoot(s,p,u,(now-received)/1000);
    else if(key!==id&&prev?.car<0&&next?.car<0&&near(prev,next)&&near(next,p))
     s.people[key]={...p,x:mix(prev.x,next.x,f),y:mix(prev.y,next.y,f),aim:angle(prev.aim,next.aim,f)};
   }
   rendered=s;return s;
  }
 };
}
