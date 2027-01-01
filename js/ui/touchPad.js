import {touch,touchRules as rule,stick,movement,saveTouch} from '../core/touch.js';
import {roomCalls} from '../shared/radio.js';

const cap=(v,a,b)=>Math.max(a,Math.min(v,b));
const auto=()=>navigator.maxTouchPoints>0||matchMedia('(any-pointer: coarse)').matches;
const enabled=()=>touch.mode==='on'||touch.mode==='auto'&&auto();

// Layout coordinates are percentages of the safe viewport. Only legal actions are offered.
export function layout(c){
 if(c.map)return [['KeyM','收起',8,10]];
 const keys=[['pause','Ⅱ',5,8],['KeyM','地图',12,8],['Tab','战况',19,8],['edit','布局',26,8]];
 if(c.combined)for(const row of keys)row[3]=22;
 if(c.radio)keys.push(['radio','通讯',8,39]);
 if(c.training)keys.splice(1,2);
 if(c.training)keys.push(['KeyT','重练',35,8],['KeyN','跳过',43,8]);
 if(c.practice)keys.push(['KeyT','补给',8,32],['KeyB','改装',16,32]);
 if(c.dead)return [...keys,['KeyA','上一个',15,65],['KeyD','下一个',85,65]];
 if(c.move)keys.push(['move',c.flight?'飞行':'移动',14,70,2.22]);
 if(c.gun){
  keys.push(['aim',c.artillery?'落点':'瞄准',86,68,2.22],['Mouse0','开火',69,68,1.42]);
  if(c.alt)keys.push(['Mouse2',c.alt,77,43,1.12]);
 }
 if(c.car){
  if(c.brake)keys.push(['Space','制动',29,71,1.1]);
  if(c.defense)keys.push(['KeyF',c.defense,26,50]);
  if(c.autoGun)keys.push(['KeyQ','火控',36,65]);
  if(c.seat)keys.push(['KeyC','换座',89,28]);
  if(c.exit)keys.push(['KeyE','下车',96,28]);
 }else{
  keys.push(['Space','跳',95,46,1.15],['stance',c.combined?'蹲':'蹲卧',29,72],
   ['ShiftLeft','滚',26,51],['KeyQ','道具',36,60],['KeyV','近战',60,73],
   ['KeyR','换弹',86,38],['KeyG',c.throwLabel||'投掷',68,45]);
  if(c.use)keys.push(['KeyE',c.use,49,66,1.15]);
  const slots=c.slots||['主一','主二','副枪',null,null,'近战'];
  slots.forEach((label,i)=>{if(label)keys.push(['Digit'+(i+1),label,96-(5-i)*7,20])});
 }
 return keys;
}
export function mountTouch(host,adapter){
 const root=document.createElement('div');
 root.className='ff-touch';root.hidden=true;
 root.innerHTML='<div class="ff-pad"></div><div class="ff-rotate">请横屏操作</div><div class="ff-wheel" hidden></div><div class="ff-edit" hidden><span>拖动按键调整位置</span><button data-ui="reset">还原</button><button data-ui="done">完成</button></div>';
 host.append(root);
 const [pad,rotate,wheel,bar]=root.children,contacts=new Map(),controls=new Map(),latched=new Set();
 const events=new AbortController(),on=(el,type,fn)=>el.addEventListener(type,fn,{signal:events.signal});
 let editing=false,context={},signature='',active=false,angle=null,power=0,radio=-1,portrait=false;
 let dirty=true,allowed=enabled(),pending=new Set();
 function pos(el,x,y){
  el.style.left=x+'%';el.style.top=y+'%';
 }
 function place(){
  for(const [id,el] of controls){
   const [x,y]=touch.positions[context.group+':'+id]||el.home;
   const dx=50*el.offsetWidth/(pad.clientWidth||1),dy=50*el.offsetHeight/(pad.clientHeight||1);
   pos(el,cap(x,dx,100-dx),cap(y,dy,100-dy));
  }
 }
 function sync(){
  const next=new Set();
  for(const p of contacts.values())for(const k of p.actions)next.add(k);
  for(const k of latched)if(!next.has(k)){latched.delete(k);adapter.key(k,false)}
  for(const k of next)if(!latched.has(k)){latched.add(k);adapter.key(k,true)}
 }
 function cancel(){
  const engaged=contacts.size||latched.size||pending.size||angle!==null;
  for(const p of contacts.values()){clearTimeout(p.timer);p.el.classList.remove('held');p.el.firstChild.style.transform=''}
  contacts.clear();pending.clear();latched.clear();wheel.hidden=true;radio=-1;
  angle=null;power=0;
  if(engaged)adapter.clear();
 }
 function changeEdit(value){
  cancel();editing=value;bar.hidden=!value;root.classList.toggle('editing',value);
  if(value)adapter.clear();
 }
 function update(c){
  if(!allowed||!c||document.hidden){
   if(active){changeEdit(false);active=false;root.hidden=true;signature=''}
   return;
  }
  active=true;root.hidden=false;
  if(dirty){
   dirty=false;portrait=innerHeight>innerWidth;rotate.hidden=!portrait;
   root.style.setProperty('--alpha',touch.opacity/100);
   root.style.setProperty('--size',touch.scale/100);
   signature='';
  }
  if(portrait){pad.hidden=true;return}
  pad.hidden=false;
  // Proximity changes must not interrupt another finger's movement or continuous fire.
  if(context.group!==c.group){changeEdit(false);signature=''}
  context=c;
  const next=c.group+'|'+[c.combined,c.training,c.practice,c.alt,c.use,c.throwLabel,c.radio,c.autoGun,c.gun,c.slots?.join(',')].join('|');
  if(next!==signature){
   signature=next;
   const list=layout(c),ids=new Set(list.map(row=>row[0]));
   for(const [id,el] of controls)if(!ids.has(id)){
    for(const [key,p] of contacts)if(p.id===id){clearTimeout(p.timer);pending.delete(p);contacts.delete(key);sync()}
    el.remove();controls.delete(id);
   }
   for(const [id,label,x,y,size=1] of list){
    let el=controls.get(id);
    if(!el){
     el=document.createElement('button');el.type='button';el.dataset.pad=id;
     el.innerHTML='<i></i><span></span>';el.tabIndex=-1;
     el.style.setProperty('--ratio',size);pad.append(el);controls.set(id,el);
    }
    el.home=[x,y];el.lastChild.textContent=label;
   }
   place();
  }
  for(const [id,el] of controls)if(id.startsWith('Digit'))el.classList.toggle('selected',id===c.selected);
  if(angle!==null)adapter.aim(angle,power,contacts.size>0&&[...contacts.values()].some(p=>p.steering));
 }
 function move(e,p){
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  if(editing){
   const r=pad.getBoundingClientRect();
   const x=cap(e.clientX-r.left,p.w/2,r.width-p.w/2)*100/r.width;
   const y=cap(e.clientY-r.top,p.w/2,r.height-p.w/2)*100/r.height;
   pos(p.el,x,y);touch.positions[context.group+':'+p.id]=[x,y];return;
  }
  if(p.id==='radio'){
   const r=wheel.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
   radio=Math.hypot(x,y)<r.width*.16?-1:(Math.round(Math.atan2(x,-y)*4/Math.PI)+8)%8;
   [...wheel.children].forEach((b,i)=>b.classList.toggle('selected',i===radio));return;
  }
  const joy=p.id==='move'||p.id==='aim';
  if(!joy&&!['Mouse0','KeyG','Mouse2'].includes(p.id))return;
  const v=stick(dx,dy,p.w*(joy?.4:.9));
  if(joy)p.el.firstChild.style.transform='translate('+v.x*p.w*.32+'px,'+v.y*p.w*.32+'px)';
  if(p.id==='move')p.actions=movement(v,context.vertical);
  else{
   p.steering=v.angle!==null;
   if(p.steering){angle=v.angle;power=v.len;adapter.aim(angle,power,true)}
   if(p.id==='aim')p.actions=touch.dragFire&&v.len>=rule.fire&&!latched.has('KeyG')?['Mouse0']:[];
  }
  sync();
 }
 function down(e){
  const el=e.target.closest('[data-pad]');
  if(!el||!active||e.button!==0||contacts.has(e.pointerId))return;
  e.preventDefault();e.stopPropagation();
  if([...contacts.values()].some(p=>p.el===el))return;
  const id=el.dataset.pad;
  if(id==='edit'&&!editing){changeEdit(true);return}
  if(!editing&&id==='pause')return;
  if(!editing&&id==='KeyM'){cancel();adapter.clear();adapter.key(id,true);adapter.key(id,false);return}
  const r=el.getBoundingClientRect(),joy=id==='move'||id==='aim';
  const p={id,el,w:r.width,x:joy?r.left+r.width/2:e.clientX,y:joy?r.top+r.height/2:e.clientY,actions:[]};
  el.setPointerCapture(e.pointerId);contacts.set(e.pointerId,p);el.classList.add('held');
  if(editing)return;
  if(angle===null&&['Mouse0','Mouse2','KeyG'].includes(id)&&adapter.forward){angle=adapter.forward();power=1;adapter.aim(angle,power,false)}
  if(id==='radio'){
   wheel.hidden=false;wheel.replaceChildren();
   const bounds=root.getBoundingClientRect(),half=wheel.offsetWidth/2;
   wheel.style.left=cap(e.clientX-bounds.left,half,bounds.width-half)+'px';
   wheel.style.top=cap(e.clientY-bounds.top,half,bounds.height-half)+'px';
   roomCalls(context.mode,context.phase).forEach((label,i)=>{
    const b=document.createElement('span');b.textContent=label;
    pos(b,50+36*Math.sin(i*Math.PI/4),50-36*Math.cos(i*Math.PI/4));wheel.append(b);
   });return;
  }
  if(joy){move(e,p);return}
  if(id==='KeyG')for(const q of contacts.values())if(q.id==='aim')q.actions=[];
  if(id==='stance'){
   p.actions=['KeyS'];
   if(!context.combined)p.timer=setTimeout(()=>{
    p.actions=['KeyC'];sync();
   },rule.proneMs);
  }else p.actions=[id];
  sync();
 }
 function finish(e){
  const p=contacts.get(e.pointerId);
  if(!p)return;
  if(e.type!=='pointerup'){cancel();return}
  clearTimeout(p.timer);p.el.classList.remove('held');p.el.firstChild.style.transform='';
  if(editing){contacts.delete(e.pointerId);savePosition();return}
  if(p.id==='radio'){
   wheel.hidden=true;
   if(radio>=0)window.dispatchEvent(new CustomEvent('ff-radio',{detail:radio}));
   radio=-1;
  }
  // A tap shorter than one render interval still supplies one input sample.
  if(!p.sampled&&p.actions.some(k=>['Mouse0','KeyG','Space','ShiftLeft'].includes(k))){
   pending.add(p);contacts.delete(e.pointerId);contacts.set(p,p);
  }else{contacts.delete(e.pointerId);sync()}
 }
 function sampled(){
  for(const p of contacts.values())p.sampled=true;
  if(pending.size){for(const p of pending)contacts.delete(p);pending.clear();sync()}
 }
 function savePosition(){
  if(!saveTouch(false,false))bar.firstChild.textContent='存储不可用，仅本页生效';
 }
 // Wait for the complete tap before revealing the desktop pause button below.
 on(pad,'click',e=>{
  if(!editing&&active&&e.target.closest('[data-pad="pause"]')){
   e.stopPropagation();cancel();adapter.pause();
  }
 });
 on(pad,'pointerdown',down);
 on(pad,'pointermove',e=>{const p=contacts.get(e.pointerId);if(p)move(e,p)});
 for(const t of ['pointerup','pointercancel','lostpointercapture'])on(pad,t,finish);
 on(root,'contextmenu',e=>e.preventDefault());
 on(bar,'click',e=>{
  if(e.target.dataset.ui==='reset'){touch.positions={};place();savePosition()}
  if(e.target.dataset.ui==='done')changeEdit(false);
 });
 for(const t of ['blur','pagehide','clear-game-input'])on(window,t,cancel);
 on(document,'visibilitychange',cancel);
 for(const t of ['orientationchange','resize','ff-touch-change'])on(window,t,()=>{
  changeEdit(false);dirty=true;allowed=enabled();
 });
 return {update,sampled,cancel,mouse(){angle=null},get enabled(){return allowed},
  dispose(){cancel();events.abort();root.remove()}};
}
