// Physical controls and touch both feed the same logical actions. No gameplay state is stored here.
import {blinded,obscured} from '../shared/tactical.js';
export const touchRules=Object.freeze({dead:.17,move:.34,fire:.62,proneMs:420,cone:6,correction:1.5,range:420});
const defaults={mode:'auto',dragFire:false,assist:false,scale:100,opacity:78};
const storage='findFlame_touch_v1';
export const touch={...defaults,positions:{}};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
export function restoreTouch(data){
 const value={...defaults,positions:{}};
 if(['auto','on','off'].includes(data?.mode))value.mode=data.mode;
 for(const k of ['assist','dragFire'])if(typeof data?.[k]==='boolean')value[k]=data[k];
 for(const [k,min,max] of [['scale',80,125],['opacity',30,100]])
  if(Number.isFinite(data?.[k]))value[k]=clamp(data[k],min,max);
 for(const [k,xy] of Object.entries(data?.positions||{})){
  if(/^[a-zA-Z0-9-]+:[a-zA-Z0-9-]+$/.test(k)&&Array.isArray(xy)&&xy.length===2&&xy.every(Number.isFinite))
   value.positions[k]=xy.map(n=>clamp(n,0,100));
 }
 return value;
}
try{Object.assign(touch,restoreTouch(JSON.parse(localStorage.getItem(storage))))}catch{}
export function saveTouch(reset=false,notify=true){
 if(reset)Object.assign(touch,restoreTouch({}));
 if(notify)window.dispatchEvent(new Event('ff-touch-change'));
 try{localStorage.setItem(storage,JSON.stringify(touch));return true}catch{return false}
}
export function touchSettings(node){
 node.innerHTML=`<div class="touch-settings">
 <label>触屏操作<select data-touch="mode"><option value="auto">自动检测</option><option value="on">始终开启</option><option value="off">关闭</option></select></label>
 <label>右摇杆外推开火<input type="checkbox" data-touch="dragFire"></label>
 <label>步战辅助瞄准<input type="checkbox" data-touch="assist"></label>
 <label>按键大小<input data-touch="scale" type="range" min="80" max="125"><output></output></label>
 <label>按键透明度<input data-touch="opacity" type="range" min="30" max="100"><output></output></label>
 <p>左杆移动，右杆瞄准。按住开火键可拖动瞄准。按住蹲下，长按切换卧倒。投掷按住预瞄、松手投出，布设类按下即生效。</p>
 <p>战斗中点「布局」可逐个拖动触控键。战斗在线时不会暂停。辅助瞄准仅微调步战方向，不自动开火。</p>
 <p role="status"></p></div>`;
 for(const el of node.querySelectorAll('[data-touch]')){
  const k=el.dataset.touch;
  const show=()=>{if(el.type==='range')el.nextElementSibling.value=touch[k]+'%'};
  if(el.type==='checkbox')el.checked=touch[k];else el.value=touch[k];
  show();
  el.oninput=()=>{
   touch[k]=el.type==='checkbox'?el.checked:el.type==='range'?el.valueAsNumber:el.value;
   show();
   node.querySelector('[role=status]').textContent=saveTouch()?'已保存':'存储不可用，仅本页生效';
  };
 }
}
export function stick(x,y,r){
 const n=Math.hypot(x,y),len=Math.min(1,n/r),m=n?len/n:0;
 return {x:x*m,y:y*m,len,angle:len<touchRules.dead?null:Math.atan2(y,x)};
}
export function movement({x,y},vertical){
 const a=[];
 if(Math.abs(x)>touchRules.move)a.push(x<0?'KeyA':'KeyD');
 if(vertical&&Math.abs(y)>touchRules.move)a.push(y<0?(vertical==='ladder'?'Climb':'KeyW'):'KeyS');
 return a;
}
export function assistAngle(angle,s,ray,visible){
 const p=s.player;
 if(!p?.alive||p.isAimingGrenade||p.weaponIdx===3||blinded(s.fields,p.id))return angle;
 const rad=Math.PI/180;
 let best=touchRules.cone*rad,offset=0;
 for(const f of s.fighters){
  if(!f.alive||f.team===p.team||f===p||f.invulnTimer>0||f.disconnected||!visible(f))continue;
  const dx=f.cx-p.cx,dy=f.cy-p.cy,d=Math.hypot(dx,dy);
  if(d>touchRules.range||d<1)continue;
  const a=Math.atan2(dy,dx),delta=Math.atan2(Math.sin(a-angle),Math.cos(a-angle));
  if(Math.abs(delta)>=best||obscured(s.fields,p.cx,p.cy,f.cx,f.cy))continue;
  const hit=ray(p.cx,p.cy,a,d);
  if(Math.hypot(hit.x-p.cx,hit.y-p.cy)<d-.01)continue;
  best=Math.abs(delta);offset=delta*.35;
 }
 return angle+clamp(offset,-touchRules.correction*rad,touchRules.correction*rad);
}
