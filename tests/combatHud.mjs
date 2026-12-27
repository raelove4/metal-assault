import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {ammoInfo,clock,fraction,boardOpen,onRadar,rankedTeam} from '../js/render/combatInfo.js';
import {GAMEPLAY_CONFIG as cfg} from '../js/config/gameplay.js';
import {VISUAL_CONFIG,VIEW_CONFIG} from '../js/config/visualConfig.js';
import {WEAPONS_DB,computeWeaponStats} from '../js/config/weapons.js';

assert.equal(clock(125),'02:05');
assert.equal(clock(.01),'00:01');
assert.equal(clock(-.2),'00:00');
assert.deepEqual([fraction(6,0),fraction(-2,8),fraction(4,8),fraction(9,8)],[0,0,.5,1]);
const tab={keys:{Tab:true}};
assert(boardOpen(tab));
assert(!boardOpen({...tab,showTacticalMap:true}));
assert(!boardOpen({...tab,isPaused:true}));
const distance=cfg.radar.nearbyEnemyDistance;
for(const team of ['red','blue']){
 const me={team,alive:true,cx:0,cy:0};
 const other={...me,team:team==='red'?'blue':'red',cx:distance+1};
 assert(!onRadar(me,other));
 assert(onRadar(me,{...other,cx:distance}));
 assert(onRadar(me,{...other,team}));
 assert(onRadar(me,{...other,radarRevealTimer:.01}));
 assert(!onRadar(me,{...other,team,alive:false}));
 assert(!onRadar(me,{...other,disconnected:true,radarRevealTimer:2}));
}
const members=[{team:'red',kills:3,deaths:2},{team:'blue',kills:10},{team:'red',kills:3,deaths:1}];
const copy=structuredClone(members);
assert.deepEqual(rankedTeam(members,'red'),[members[2],members[0]]);
assert.deepEqual(members,copy);
const p={weapon:WEAPONS_DB.m4a1,weaponIdx:1,ammo:[10,3],reserveAmmo:[3,42]};
assert(ammoInfo(p).low);
assert.equal(ammoInfo(p).reserve,42);
assert.equal(ammoInfo({...p,reloadTimer:.75,reloadTotal:1.5}).progress,.5);
assert.match(ammoInfo({...p,weapon:WEAPONS_DB.m870,reloadTimer:.2,reloadTotal:.4}).hint,/打断/);
assert.match(ammoInfo({...p,ammo:[],reserveAmmo:[]}).hint,/耗尽/);
assert(!ammoInfo({...p,weapon:WEAPONS_DB.knife}).low);
assert.equal(ammoInfo({...p,gadgetCastTimer:.75,gadgetCastTotal:1,gadget:{short:'急救针'}}).progress,.25);
const b=VISUAL_CONFIG.hud.bottom;
assert(VIEW_CONFIG.width-2*b.marginX-6*(b.slotSize+b.slotGap)-3*b.statWidth-2*b.statGap-47>=250);

registerHooks({resolve(id,c,next){
 return id==='three'?{shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href}:next(id,c);
}});
const {weaponCanvas}=await import('../js/render/armoryView.js');
globalThis.document={createElement(){
 const canvas={};
 const noop=()=>{};
 canvas.getContext=()=>({canvas,clearRect:noop,save:noop,translate:noop,scale:noop,beginPath:noop,moveTo:noop,lineTo:noop,closePath:noop,fill:noop,stroke:noop,restore:noop});
 return canvas;
}};
for(const id of Object.keys(WEAPONS_DB)){
 const weapon=computeWeaponStats(id);
 const icon=weaponCanvas(weapon);
 assert.equal(icon.width,340);
 assert.equal(icon,weaponCanvas(weapon));
}
assert.notEqual(weaponCanvas(computeWeaponStats('m4a1')),weaponCanvas(computeWeaponStats('m4a1',{muzzle:'suppressor'})));
console.log('PASS HUD 双队雷达、面板互斥、排序、计时、武器图缓存及弹药状态');
