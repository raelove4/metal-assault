import {drawBlade} from '../render/combatFx.js';
import {slashPose} from '../shared/meleePose.js';
import {COSMETICS_DB} from '../config/progressionConfig.js';
import {paintGun} from '../config/weaponLevels.js';
import {drawCast} from '../shared/gadgetPose.js';
import {firearm} from './soldier.js';
import {fleetLayer} from './armorRig.js';
import * as T from 'three';
import {StylePipeline} from '../render/stylePipeline.js';
import {createRig} from '../render/assets/fighterFactory.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {vehicles} from '../config/vehicles.js';
import {bufferScale} from '../render/performance.js';
export function layer(){
 const rigs=new Map(),world=new T.Scene(),style=new StylePipeline();
 const camera=new T.OrthographicCamera(0,28.8,0,-16.2,.1,20);camera.position.z=6;
 const sun=new T.DirectionalLight(0xfff8ea,2);sun.position.set(4,8,5);
 world.add(sun,new T.HemisphereLight(0xffffff,0xe4e9ff,1.7));
 let renderer;
 try{renderer=new T.WebGLRenderer({alpha:true,antialias:true});renderer.setSize(1440,810,false)}catch{}
 const fleet=fleetLayer(style,world);
 const release=r=>{world.remove(r.root);style.releaseTree(r.root)};
 return {
  get stats(){return this.hardware?renderer.info.render:null},
  get hardware(){return !!renderer&&!renderer.getContext().isContextLost()},
  draw(c,s,cam,dt,width=1440,localId,profile){
   if(this.hardware)fleet.update(s.cars,cam,s.time,width);
   for(const [id,r] of rigs)if(!s.people[id]){release(r);rigs.delete(id)}else r.root.visible=false;
   for(const p of Object.values(s.people)){
    if(p.waiting||!p.hp||p.car>=0&&!vehicles[s.cars[p.car].type].exposed)continue;
    if(!this.hardware){
     c.save();c.translate(p.x,p.y);c.fillStyle='#223544';c.fillRect(-11,-17,22,32);
     c.fillStyle=p.team==='blue'?'#498fff':'#e25b51';c.fillRect(-11,-21,22,9);
     c.fillStyle='#162333';c.fillRect(-10,15,8,8);c.fillRect(3,15,8,8);if(drawCast(c,p)){c.restore();continue}
     c.rotate(p.aim);if(p.meleeSlashTimer>0||p.slot==='melee'){c.rotate(-slashPose(p.meleeSlashTimer,p.meleeId).angle);drawBlade(c,p.meleeId)}else c.fillRect(0,-4,35,8);c.restore();continue;
    }
    const f={...p,reloadTimer:p.loading,stance:p.landing>0||p.crouch?'crouch':'stand',aimAngle:p.aim,onGround:p.grounded,isBot:p.bot,alive:true,
     weapon:firearm(p.slot)?(p.w||{...WEAPONS_DB[p.key],visualParts:p.parts,hasLaser:p.laser,silentRadar:p.quiet}):p.slot==='melee'?WEAPONS_DB[p.meleeId]:{...WEAPONS_DB.rpg,variant:p.slot,launcherMod:p.launcher?.type===p.slot?p.launcher.mod:null}};
    if(p.id===localId)f.weapon=paintGun(profile,f.weapon);
    else if(p.gunSkins)f.weapon={...f.weapon,gunSkin:p.gunSkins[f.weapon.variant||f.weapon.id]};
    if(!rigs.has(p.id)){const r=createRig(style,f);world.add(r.root);rigs.set(p.id,r)}
    const r=rigs.get(p.id);r.root.visible=true;r.root.position.set(Math.round(p.x)*.02,-Math.round(p.y)*.02,.25);r.update(f,dt,COSMETICS_DB.visors.find(v=>v.id===p.visor)?.color??null);
   }
   if(this.hardware){camera.position.x=cam*.02;
    if(camera.right!==width*.02){camera.right=width*.02;camera.updateProjectionMatrix()}
    const scale=bufferScale(window.devicePixelRatio);
    if(renderer.getPixelRatio()!==scale)renderer.setPixelRatio(scale);
    renderer.render(world,camera);c.drawImage(renderer.domElement,cam,0,width,810)}
  },
  dispose(){fleet.dispose();for(const r of rigs.values())release(r);rigs.clear();style.dispose();renderer?.dispose();renderer?.forceContextLoss()}
 };
}
