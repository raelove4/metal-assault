import assert from 'node:assert/strict';
import {Battle,clean,presentFoot} from '../js/vehicles/simulation.js';
import {capture,encode,decode} from '../js/vehicles/snapshot.js';
import {rules,arms,vehicles} from '../js/config/vehicles.js';
import {throwableVehicleRow,compareKits} from '../js/core/armoryStats.js';
import {DEFAULT_PRESETS} from '../js/config/weapons.js';
import {view} from '../js/vehicles/view.js';
const s=new Battle('runway'),p=s.add('me','驾驶','blue'),v=s.cars[0];
s.board(p,v);
const before=capture(s,false);
s.input(p,clean({flare:true}));
const after=capture(s,false),cloud=s.smokes[0];
assert.equal(decode(encode(after,before,2),decode(encode(before,null,1))).smokes.length,1);
assert.equal(rules.smokeDodge,.05);
v.x+=cloud.r+1;
s.smokes.push({...cloud});
const shot={type:'rifle',team:'red',pen:1};
const random=Math.random;
try{
 let n=0;
 Math.random=()=>{n++;return .049};
 for(const type of Object.keys(vehicles)){
  const target={...v,type,x:cloud.x,hp:200};
  s.damage(target,30,shot);assert.equal(target.hp,200);
 }
 assert.equal(n,Object.keys(vehicles).length);
 const hp=v.hp;s.damage(v,30,shot);assert.equal(v.hp,hp-30);
 Math.random=()=>.05;
 v.x=cloud.x;s.damage(v,30,shot);assert.equal(v.hp,hp-60);
}finally{Math.random=random}
s.time=cloud.until;s.step();assert.equal(s.smokes.length,0);
assert.deepEqual(decode(encode(capture(s,false),after,3),{...after,seq:2}).smokes,[]);
for(const type of ['rpg','frag','beam','seeker','shell']){
 const g=arms[type],hp=v.hp;
 s.damage(v,10,{type,team:'red'});
 assert.ok(Math.abs(hp-v.hp-10*(1-vehicles.tank.armor*(1-g.pen))*g.vehicleDmgMult)<1e-6);
}
const hp=v.hp;s.damage(v,12,{...shot,vehicleDmgMult:0});assert.equal(hp,v.hp);
assert.equal(throwableVehicleRow().value,arms.frag.vehicleDmgMult);
const kit=DEFAULT_PRESETS[0];
assert.equal(compareKits(kit,{...kit,primaryId:'rpg'},0).find(r=>r.key==='vehicleDmgMult').value,2);
function splash(type,dx){
 const game=new Battle('runway'),q=game.add('enemy','目标','red');
 Object.assign(q,{immune:0,x:1200+dx,y:380});
 game.smokes=[{x:q.x,y:q.y,until:2,r:110}];
 game.impact({type,team:'blue',x:1200,y:380},dx?null:q);
 return [q.hp,q.ap,q.vx];
}
for(const x of [0,20,72,96])for(const type of ['beam','seeker'])assert.deepEqual(splash(type,x),splash('rpg',x));
const b=new Battle('runway'),a=b.add('me','甲','blue',{primaryId:'beam',secondaryId:'seeker'});
assert.deepEqual(a.loadout,['rifle','backup','side']);
const u=clean({d:true});b.input(a,u);
const x=a.x,preview=presentFoot(b,a,u,.03);
assert.ok(preview.x>x);assert.equal(a.x,x);
const cam=view();
for(const x of [1730,1746,1710]){cam.step({x,id:'me'},null,720,1/60,4800);assert.equal(cam.x(x),720)}
const t=b.add('target','乙','red');t.immune=0;t.hp=1;t.ap=0;
b.hurt(t,100,{type:'beam',team:'blue',owner:a.id,x:t.x});
const q=b.add('driver','丙','red'),car=b.cars[1];b.board(q,car);car.hp=1;
b.damage(car,50,{type:'seeker',gun:'seeker',owner:a.id,team:'blue'});
globalThis.localStorage={getItem:()=>null,setItem(){}};
globalThis.window={location:{hostname:'localhost',search:''},dispatchEvent(){}};
globalThis.document={getElementById:()=>null};
const {settleMatch,getWeaponStats}=await import('../js/core/progression.js');
settleMatch({winner:'blue',split:{me:{humanKills:2,botKills:0}}},{...a,kills:a.score},{online:true,stats:a.stats,mapId:'runway',mode:'联合战场',score:b.score});
for(const k of ['beam','seeker'])assert.deepEqual(getWeaponStats(k),{kills:1,headshots:0,headshotRate:'0%',matches:1,wins:1,winRate:'100%'});
