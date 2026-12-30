import {HARDPOINT} from '../../js/config/hardpoint.js';
import {validatePoints,overlapsPoint,pickupSlot} from '../../js/shared/weaponPickups.js';
import {computeWeaponStats} from '../../js/config/weapons.js';

export class WeaponPoints {
  constructor(map,mode){
    this.points=validatePoints(map).filter(p=>p.enabled&&p.modes.includes(mode)&&
        (mode!=='hardpoint'||p.weaponId!=='rpg'||HARDPOINT.pickupRpg))
      .map(p=>({...structuredClone(p),generation:1,readyAt:0}));
  }

  sync(room,client,now=Date.now()){
    if(!this.points.length)return;
    this.revision=(this.revision||0)+1;
    const rows=this.points.map(({readyAt,...p})=>({...p,revision:this.revision,left:Math.max(0,readyAt-now)}));
    if(client)client.send('weapon_points',rows);
    else room.broadcast('weapon_points',rows);
  }

  tick(room,now=Date.now()){
    let changed=false;
    for(const point of this.points)if(point.readyAt && point.readyAt<=now){
      point.readyAt=0;
      point.generation++;
      changed=true;
    }
    if(changed)this.sync(room,null,now);
  }

  take(room,p,c,data,now=Date.now()){
    if(room.state.matchState!=='playing'||!p.alive||!c||!data||data.life!==p.deaths)return;
    const point=this.points.find(q=>q.id===data.id);
    if(!point||point.generation!==data.generation||point.readyAt||!overlapsPoint(p,point))return;
    const {slot,reason}=pickupSlot(c.guns,point.weaponId);
    if(reason)return {reason};
    const gun=computeWeaponStats(point.weaponId,{},'pvp');
    // 同步处理，无异步间隙。保留原 kit，避免重生沿用临时枪。
    point.readyAt=now+Math.round(point.respawnSec*1000);
    c.guns[slot]=gun;
    c.ammo[slot]=point.loadedAmmo;
    c.maxReserve[slot]=c.reserve[slot]=point.reserveAmmo;
    (c.temporary??=[]).push({slot,id:gun.id,allowRefill:point.allowRefill,reserve:point.reserveAmmo});
    if(slot===0)p.primaryId=gun.id;
    this.sync(room,null,now);
    return {slot,id:gun.id};
  }
}
