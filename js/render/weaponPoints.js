import {hint} from '../core/preferences.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {overlapsPoint,pickupSlot} from '../shared/weaponPickups.js';

export function nearbyWeapon(s){
  const f=s.player;
  if(!s.isOnline||s.matchState!=='playing'||!f?.alive||f.awaitingKit)return;
  const candidates=(s.weaponPoints||[]).filter(p=>overlapsPoint(f,p));
  let first;
  for(const point of candidates){
    const {reason}=pickupSlot(f.weapons,point.weaponId);
    const row={point,reason:point.until?'刷新中':reason};
    if(!row.reason)return row;
    first??=row;
  }
  return first;
}

const seconds=p=>Math.max(0,Math.ceil((p.until-performance.now())/1000));
export function drawWeaponPoints(c,s){
  if(!s.weaponPoints?.length)return;
  const near=nearbyWeapon(s);
  c.save();
  c.textAlign='center';c.textBaseline='middle';c.font='bold 12px sans-serif';
  for(const p of s.weaponPoints){
    const x=p.x+p.w/2,y=p.y+p.h-12;
    const color=p.until?'#a6b2bf':'#ffd071';
    const w=WEAPONS_DB[p.weaponId];
    const text=p.until?seconds(p)+'s':w.short;
    c.fillStyle='#081321e8';c.strokeStyle=color;
    c.fillRect(x-25,y-10,50,20);c.strokeRect(x-25,y-10,50,20);
    c.fillStyle=color;c.fillText(text,x,y,46);
    if(near?.point===p){
      const msg=near.reason||( '['+hint('KeyE')+'] 拾取 '+w.short+' · '+(p.loadedAmmo+p.reserveAmmo)+' 发');
      const width=c.measureText(msg).width+18;
      c.fillStyle='#081321f2';c.fillRect(x-width/2,y-69,width,22);
      c.fillStyle=color;c.fillText(msg,x,y-58);
    }
  }
  c.restore();
}

export function drawPointMap(c,s,x,y,sx,sy,large){
  if(!s.weaponPoints?.length)return;
  c.save();
  for(const p of s.weaponPoints){
    const cx=x+(p.x+p.w/2)*sx,cy=y+(p.y+p.h/2)*sy;
    c.fillStyle=p.until?'#8996a4':'#ffc258';
    c.save();c.translate(cx,cy);c.rotate(Math.PI/4);
    const r=large?4:2.4;c.fillRect(-r,-r,2*r,2*r);c.restore();
    if(!large&&p.until){
      c.font='bold 10px sans-serif';c.textAlign='center';
      c.fillStyle='#f3f7ff';c.fillText(seconds(p)+'s',cx,cy-5);
    }
    if(large){
      c.font='bold 12px sans-serif';c.textAlign='center';
      c.fillText(WEAPONS_DB[p.weaponId].short+(p.until?' '+seconds(p)+'s':''),cx,cy-8);
    }
  }
  c.restore();
}
