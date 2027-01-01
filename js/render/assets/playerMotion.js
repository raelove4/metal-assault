import {gadgetPose,castHand} from '../../shared/gadgetPose.js';
import {slashPose,guardHand} from '../../shared/meleePose.js';
import * as T from 'three';
import {link} from './rigCore.js';
import {GAMEPLAY_CONFIG} from '../../config/gameplay.js';

const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>x*x*(3-2*x);
const mix=(a,b,t)=>a+(b-a)*t;
const tau=2*Math.PI, duration=GAMEPLAY_CONFIG.fighter.roll.duration;
const floor={stand:-.5336,crouch:-.3712,prone:-.16};

// 所有坐标相对脚底插值。碰撞盒切换会立即移动 cy，根节点的反向补偿保持支撑脚着地。
export function bindPlayerMotion({root,body,team,gun,head,torso,legs,arms,setLens}){
  const muzzle=new T.Vector2();
  const pose={root,team,gun,head,torso,legs,arms,muzzle,update,rolling:false,reset:()=>{ready=false;}};
  let reload=0, ready=false,stance,fromC,fromP,crouch,prone,time,span;
  let cycle,breath,run,air,ladder,landing,fall,wasAir,roll,rollDir,rollingFlag,climbPhase;
  function update(f,dt=0,tint=null){
    const want=Object.hasOwn(floor,f.stance)?f.stance:'stand';
    const remote=f.isRemote&&f.motionFlags>0;
    const climbing=remote?!!(f.motionFlags&2):!!f.onLadder;
    const flying=!climbing&&(remote?!!(f.motionFlags&4):f.onGround===false);
    const vx=f.vx||0,vy=f.vy||0, speed=Math.abs(vx);
    const a=f.aimAngle||0,face=Math.cos(a)>=0?1:-1;
    const snap=!ready||dt<=0;
    dt=Math.min(.05,Math.max(0,dt));
    if(snap){
      ready=true;reload=0;stance=want;
      fromC=crouch=+(want==='crouch');fromP=prone=+(want==='prone');
      time=span=1;cycle=breath=run=landing=fall=climbPhase=0;
      air=+flying;ladder=+climbing;wasAir=flying;roll=0;rollingFlag=false;
    }
    if(want!==stance){
      fromC=crouch;fromP=prone;time=0;
      span=(want==='prone'||prone>.01) ? .21 : .135;
      stance=want;
    }
    time+=dt;
    const blend=smooth(clamp(time/span));
    crouch=mix(fromC,+(want==='crouch'),blend);
    prone=mix(fromP,+(want==='prone'),blend);
    reload=mix(reload,+(remote?!!(f.motionFlags&32):f.reloadTimer>0),1-Math.exp(-dt*18));
    const moving=clamp((speed-6)/55)*+(!climbing&&!flying);
    const damp=1-Math.exp(-dt*24);
    run=mix(run,moving,damp);
    air=mix(air,+flying,damp);ladder=mix(ladder,+climbing,damp);
    if(flying)fall=Math.max(fall,vy);
    if(wasAir&&!flying){landing=climbing?0:clamp(fall/550);fall=0;}
    wasAir=flying;
    landing*=Math.exp(-dt*13);
    cycle=(cycle+dt*vx*face*(.063+.021*crouch+.047*prone))%tau;
    climbPhase=(climbPhase+dt*vy*.085)%tau;
    breath=(breath+dt*2.75)%tau;
    if(remote){
      const active=!!(f.motionFlags&8);
      if(active&&!rollingFlag){roll=duration;rollDir=f.motionFlags&16?-1:1;}
      else roll=Math.max(0,roll-dt);
      rollingFlag=active;
    }else{
      roll=Math.min(duration,Math.max(0,f.rollTimer||0));
      rollDir=f.rollDir||Math.sign(vx)||face;
    }
    const progress=1-roll/duration,tuck=roll>0?Math.sin(progress*Math.PI):0;
    pose.rolling=roll>0;
    const P=prone,C=crouch+(1-prone-crouch)*tuck,S=1-P-C;
    const base=floor[want],support=S*floor.stand+C*floor.crouch+P*floor.prone;
    body.position.y=base-support+.046*tuck;
    body.rotation.z=roll>0?-rollDir*tau*smooth(progress):0;
    body.scale.x=face;
    setLens(tint);
    const gait=run*(1-tuck),step=Math.sin(cycle),swing=Math.cos(cycle);
    const bob=(.009*Math.sin(breath)*(1-run)*(1-air)*(1-ladder)+
      .024*gait*swing*swing-.069*landing-.028*air)*(1-.7*P);
    const lean=(vx*face/210)*.072*gait*(1-P);
    const recoil=Math.min(.105,(f.recoilOffset||0)*.012);
    torso.position.set(-.185*P+lean*.34,.064*S-.101*C+.002*P+bob,0);
    torso.rotation.z=-.09*S-.25*C-Math.PI/2*P-lean-.36*tuck+.19*recoil;
    head.position.set(.027*S+.061*C+.137*P+lean-.2*recoil+.039*tuck,
      .375*S+.196*C+.159*P+bob-.047*tuck,0);

    // 枪口、双手和激光取同一个武器变换；射击仅沿枪管方向回缩。
    const item=gun.userData.weaponProfile;
    const tip=item?.tip??.9135;
    const slash=slashPose(item?.blade&&f.meleeSlashTimer,item?.id);
    const use=gadgetPose(f),aim=Math.atan2(-Math.sin(a),Math.abs(Math.cos(a)))+slash.angle;
    const angle=aim+((-.64+.56*Number(prone))-aim)*(use?.w||0);
    torso.rotation.z-=.19*slash.weight;
    const c=Math.cos(angle),s=Math.sin(angle);
    head.rotation.z=-.22*(use?.w||0)+angle*.1-lean*.3;
    const reach=(1-.16*P)*(1-.39*tuck);
    gun.rotation.z=angle;
    gun.scale.setScalar(reach);
    gun.position.set(.02+(item?.short ? .14 : 0)+slash.x+.254*P+lean*.51-recoil*c-.18*tuck-.065*reload,
      .08*S-.056*C+.077*P+bob*.86-recoil*s+slash.y+.036*reload,.238);
    const mx=face*(gun.position.x+reach*(tip*c-.02125*s));
    const my=gun.position.y+reach*(tip*s+.02125*c);
    const cr=Math.cos(body.rotation.z),sr=Math.sin(body.rotation.z);
    muzzle.set(mx*cr-my*sr,body.position.y+mx*sr+my*cr);

    for(const {side,thigh,shin,boot} of legs){
      const z=side*.082;
      const lift=Math.max(0,side*swing)*gait;
      const rung=side*Math.sin(climbPhase)*ladder;
      const jump=air*clamp(.6-vy/1000);
      const travel=side*swing>0?step:Math.asin(step)*2/Math.PI;
      const x=-side*(.126*S+.155*C)*(1-.86*gait)+(-.68+side*.053)*P+
        side*travel*gait*(.224*S+.145*C+.067*P)+side*.062*jump+.093*ladder;
      const y=support+lift*(.109*S+.065*C+.036*P)+
        (.06+.11*(side<0?jump:air*.2))*air+.154*ladder+.12*rung+.056*tuck;
      boot.position.set(x,y,z);
      const hipX=-.305*P,hipY=torso.position.y-.15*(1-P);
      const ankle=y+.096;
      const dx=x-hipX,dy=ankle-hipY;
      const dist=Math.max(.001,Math.hypot(dx,dy));
      const bend=Math.sqrt(Math.max(.001,.198**2-dist*dist*.25));
      const kx=S*((hipX+x)*.5-dy/dist*bend)+
        C*mix(side>0?-.003:.192,.126+side*travel*.08,gait)+P*(-.48+side*.035+step*gait*side*.045);
      const ky=S*((hipY+ankle)*.5+dx/dist*bend)+
        C*((side>0?-.277:-.15)+.042*lift)+P*(-.067+.025*lift);
      link(thigh,hipX,hipY,z,kx,ky,z);
      link(shin,kx,ky,z,x,ankle,z,.15);
    }
    for(const {upper,lower,hand,near} of arms){
      // 非持枪手滑向弹匣，枪管方向始终服从准星。
      if(near&&hand.parent===gun){
        hand.position.x=.093;hand.position.y=item?.blade ? -.015 : -.091;
      }
      if(!near&&hand.parent===gun){
        const grip=ladder*(1-reload);
        const handX=(item?.grip??470)/1000, handY=(item?.y??-54)/1000;
        const rx=.215-gun.position.x,ry=.30+.125*Math.sin(climbPhase)-gun.position.y;
        hand.position.x=mix(mix(handX,(item?.mag??290)/1000,reload),(c*rx+s*ry)/reach,grip);
        hand.position.y=mix(mix(handY,-.163,reload),(c*ry-s*rx)/reach,grip);
      }
      if(!near&&slash.weight)guardHand(hand,gun,c,s,reach,slash.weight);
      if(!near&&use)castHand(hand,gun,c,s,reach,use,torso);
      const hx=gun.position.x+reach*(c*hand.position.x-s*hand.position.y);
      const hy=gun.position.y+reach*(s*hand.position.x+c*hand.position.y);
      const hz=gun.position.z+reach*hand.position.z;
      const sx=mix(near ? -.062 : .074,.028,P)+lean*.6;
      const sy=torso.position.y+mix(.079,.024,P);
      const ex=near?sx-.094+.22*hx:(sx+hx)*.5;
      const ey=mix(Math.min(sy-.09,(sy+hy)*.5-.134),-.059,P);
      const ez=near ? .32 : .099;
      link(upper,sx,sy,near ? .316 : -.136,ex,ey,ez);
      link(lower,ex,ey,ez,hx,hy,hz);
    }
  }
  return pose;
}
