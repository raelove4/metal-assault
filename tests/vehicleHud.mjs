import assert from 'node:assert/strict';
import {view} from '../js/vehicles/view.js';
import {Battle} from '../js/vehicles/simulation.js';
import {hud} from '../js/vehicles/hud.js';
const cam=view(),input={},s=new Battle('runway'),p=s.add('me','驾驶员','blue');
p.x=2300;
function tick(v,n=100){
 for(let i=0;i<n;i++){
  cam.step(p,v,720,1/60,s.map.width);
  assert.ok(cam.left>=0&&cam.left+cam.width<=s.map.width+.001);
  cam.aim(input,973,352);
  assert.ok(Math.abs(cam.x(input.x)-973)<1e-6&&Math.abs(cam.y(input.y)-352)<1e-6);
 }
}
tick(null);
const jeep={type:'jeep',vx:290};
tick(jeep,1);assert.ok(cam.z<1&&cam.z>.91);
tick(jeep);assert.ok(cam.x(p.x)<620);
tick({...jeep,vx:-290});assert.ok(cam.x(p.x)>820);
tick(null);assert.ok(cam.z>.999);
for(const x of [0,s.map.width]){p.x=x;tick({type:'gun',vx:0});tick(null)}
const labels=[];
const c=new Proxy({fillText(t){labels.push(String(t))}},{get:(o,k)=>o[k]??(()=>{})});
for(const v of s.cars.filter(v=>v.team==='blue')){
 s.board(p,v);v.warning=2;v.from=v.x-80;v.fromY=v.y-210;v.cd[0]=.5;
 tick(v);hud(c,s,p,cam,input);v.crew[0]='';p.car=-1;
}
p.target=1;p.slot='seeker';p.lock=1;hud(c,s,p,cam,input);
for(const str of ['驾驶员','离地高度','垂直速度','已锁定','导弹逼近','∞  0.5 s','仰角','力度','补给光环'])assert.ok(labels.some(t=>t.includes(str)),str);
console.log('PASS 七类载具仪表、锁定框、缩放、前视与准星反算');
