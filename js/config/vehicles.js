import {GAMEPLAY_CONFIG as cfg} from './gameplay.js';
import {WEAPONS_DB} from './weapons.js';
import {battlefield} from './vehicleMaps.js';
// 坐标以车身中心计，射角相对车体，时间单位为秒。
export const vehicles={
 tank:{name:'主战坦克',w:132,h:61,hp:780,armor:.88,speed:116,seats:2,up:29,down:12,guns:['shell','mg'],defense:18},
 apache:{name:'阿帕奇',socket:[40,17],w:142,h:55,hp:390,armor:.56,speed:265,air:true,lift:198,seats:2,guns:['auto','rocket'],defense:15},
 hawk:{name:'UH-60 黑鹰',socket:[-9,5],w:156,h:64,hp:495,armor:.61,speed:230,air:true,lift:174,seats:5,guns:['mg'],door:true},
 apc:{name:'防空装甲车',w:119,h:59,hp:540,armor:.76,speed:174,seats:3,up:86,down:19,guns:['flak']},
 jeep:{name:'悍马',w:104,h:52,hp:310,armor:.48,speed:292,seats:2,up:84,down:21,guns:['heavy']},
 gun:{name:'阵地榴弹炮',previewDistance:720,w:102,h:48,hp:420,armor:.64,speed:0,seats:1,up:79,down:-12,guns:['howitzer'],exposed:true},
 medic:{name:'野战救护车',w:111,h:63,hp:370,armor:.53,speed:194,seats:3,guns:[],aura:175,heal:10,resupply:5}
};
// 渲染与模拟共用挂点。这里只计算炮座位置，后坐仅作用于显示。
export function gunSocket(v){
 const d=vehicles[v.type];
 if(!d.socket)return {x:0,y:-d.h*.34};
 const x=d.socket[0]*(v.team==='red'?-1:1),y=d.socket[1],a=v.tilt||0;
 return {x:x*Math.cos(a)-y*Math.sin(a),y:x*Math.sin(a)+y*Math.cos(a)};
}
export const arms={
 shell:{name:'加农炮',speed:825,cd:2.4,dmg:119,r:108,vehicleDmgMult:2.25,pen:.87,kick:310},
 mg:{vehicleDmgMult:1,name:'机枪',speed:1080,cd:.096,dmg:13,kick:24},
 auto:{vehicleDmgMult:1,name:'航炮',speed:1120,cd:.11,dmg:16,r:12,pen:.28},
 flak:{vehicleDmgMult:1,name:'高射机炮',speed:1240,cd:.16,dmg:20,r:21,pen:.48,vsAir:2.1},
 heavy:{vehicleDmgMult:1,name:'重机枪',speed:1090,cd:.082,dmg:11,r:9,pen:.23},
 rocket:{name:'机载火箭',speed:675,cd:2.1,dmg:80,r:69,vehicleDmgMult:2.65,pen:.85},
 howitzer:{name:'高爆榴弹',lifetime:6,speed:1070,min:460,cd:3.6,dmg:164,r:156,gravity:410,vehicleDmgMult:2.45,pen:.96,kick:370},
 frag:{name:'手雷',speed:cfg.grenade.throwSpeed,cd:cfg.grenade.cooldown,dmg:cfg.grenade.explosionDmg,r:cfg.grenade.explosionRadius,gravity:cfg.fighter.gravity*cfg.grenade.gravityMult,vehicleDmgMult:cfg.grenade.vehicleDmgMult,pen:.74,kick:cfg.grenade.explosionKnockback},
 rpg:{name:'RPG',speed:1500,cd:1.7,dmg:WEAPONS_DB.rpg.dmg,r:WEAPONS_DB.rpg.splashRadius,vehicleDmgMult:WEAPONS_DB.rpg.vehicleDmgMult,pen:.72,kick:WEAPONS_DB.rpg.knockback,range:1600,ammo:6},
 beam:{name:'追光 · 驾束',guide:'beam',speed:496,boost:.16,turn:2.35,cd:3.35,dmg:38,r:38,vehicleDmgMult:10.5,pen:.96,ammo:4,slow:.42},
 seeker:{name:'猎空 · 软锁',guide:'lock',speed:560,boost:.13,turn:1.95,cone:1.05,duration:2.6,lock:1,ring:85,lockOnly:true,cd:3.8,dmg:34,r:32,vehicleDmgMult:9.4,vsAir:1.6,pen:.93,ammo:3}
};
export const rules={smokeRadius:110,smokeDodge:.05,atCooldown:15,board:103,abandon:48,critical:.3,blast:128,blastDmg:172,ceiling:78,score:20,seconds:420};
const names=['tank','jeep','apc','apache','hawk','medic','gun'];
function arena(name,width,scene,types,only=false){
 const mirror=x=>width-x;
 const spawns=types.flatMap((type,i)=>['blue','red'].map(team=>{
   const x=only&&i===5?968:180+163*i;
   return {type,team,x:team==='blue'?x:mirror(x),y:728-vehicles[type].h/2,respawn:type==='tank'?23:15};
 }));
 const map={name,width,scene,only,spawns,...battlefield(scene,width)};
 for(const p of spawns)p.y=ground(map,p.x)-vehicles[p.type].h/2;
 return map;
}
export const arenas={
 runway:arena('西风机场',4800,'air',names),
 bridge:arena('锚湾钢桥',5200,'bridge',['apache','tank','apc','jeep','hawk','medic','gun']),
 armor:arena('钢铁盆地',4400,'armor',['tank','apc','apache','gun','jeep','tank'],true),
 drill:{training:true,name:'联合兵种训练场',width:3000,scene:'air',spawns:[],decks:[],stations:[],walls:[],hills:[]}
};
export function ground(m,x){
 for(const [start,w,h,flat=0] of m.hills)if(x>=start&&x<=start+w){
  return 728-h*Math.min(1,2*Math.min(x-start,start+w-x)/(w-flat));
 }
 return 728;
}
