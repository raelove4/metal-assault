import {launchers,courseKey,courseRecords,required,normalizeLauncher} from '../config/antiArmor.js';
import {vehicleSkins,skinId,skinLoadout} from '../config/vehicleSkins.js';
import {armored} from './armor.js';
import {makeTrails,shake as impactShake} from "./combatFx.js";
import {Battle,clean,clamp} from './simulation.js';
import {background,scene,paintCar} from './art.js';
import {obstacle} from './scenery.js';
import {view} from './view.js';
import {hud} from './hud.js';
import {lessons} from './course.js';
import {layer} from './infantry.js';
import {vehicles as V,arenas} from '../config/vehicles.js';
import {state} from '../state.js';
import {loadLook,ownerKey} from '../core/localLook.js';
import {getSavedNickname,getSavedAccount} from '../net/authAdapter.js';
import {resolveMatchEndpoint} from '../config/networkConfig.js';
import {PROTOCOL} from '../shared/version.js';
import {unlockAudio,playShoot,playExplosion,playHit,playGadget,playRoundEnd} from '../core/audio.js';
import {Client} from 'https://esm.sh/colyseus.js@0.15';

const root=document.createElement('dialog');
root.id='vehicle-hub';document.body.append(root);
const query=q=>root.querySelector(q);
let arena='runway',choice='tank',closeGame,task,session=0,records;
const storage=()=>courseKey(getSavedAccount()?.uid);
const skinKey=()=>'ma_h5_vehicle_skins_v1:'+(getSavedAccount()?.uid||'guest');
const memory=new Map();
function readSkins(){
 const key=skinKey();
 if(memory.has(key))return memory.get(key);
 let raw;
 try{raw=JSON.parse(localStorage.getItem(key))}catch{}
 const skins=skinLoadout(raw);memory.set(key,skins);return skins;
}
function drawCard(canvas,type,skin){
 const c=canvas.getContext('2d');
 c.clearRect(0,0,canvas.width,canvas.height);c.save();
 if(armored(type)){c.translate(type==='tank'?132:151,77);c.scale(1.65,1.65)}
 else if(V[type].air){c.translate(168,84);c.scale(1.01,1.01)}
 else if(type==='gun'){c.translate(125,89);c.scale(1.65,1.65)}
 else {c.translate(155,68);c.scale(1.9,1.9)}
 paintCar(c,{x:0,y:0,aim:V[type].air ? .08 : type==='gun' ? -.39 : 0,type,team:'blue',tilt:0,skin},.018);
 c.restore();
}
function save(){
 try{localStorage.setItem(storage(),JSON.stringify(records));return true}catch{return false}
}
function stop(){
 session++;closeGame?.();closeGame=null;
}
function menu(course,error=''){
 stop();
 records=courseRecords(getSavedAccount()?.uid);

 task=course;
 root.innerHTML='<section class="vh-panel"><header><h2>'+(course?'载具操作训练':'载具作战')+'</h2><button data-toggle>'+(course?'载具作战':'操作训练')+'</button><button data-back>返回大厅</button></header><main></main><footer></footer></section>';
 query('[data-back]').onclick=()=>root.close();
 query('[data-toggle]').onclick=()=>menu(!course);
 const main=query('main'),footer=query('footer');
 if(course){
  main.innerHTML='<p>独立训练场　 /　完成 '+lessons.filter((_,i)=>records[i]).length+' / 5　 ·　N 跳过　T 重练　Esc 返回</p>'+lessons.map(([name],i)=>'<button class="vh-course" data-i="'+i+'"><strong>0'+(i+1)+'　'+name+'</strong>  '+['坦克 · 悍马 · 防空装甲车','阿帕奇 · 黑鹰 · 空降','仰角 · 力度 · 越障射击','治疗 · 弹药 · 护甲','驾束 · 软锁 · 干扰弹'][i]+'<b>'+(records[i]?'已通过　重练':'开始训练 ›')+'</b></button>').join('');
  for(const b of main.querySelectorAll('button'))b.onclick=()=>start(+b.dataset.i);
  footer.textContent=error||'各科目可以单独重玩。跳过不计通过，进度保存在本机。';
 }else{
  main.innerHTML='<div class="vh-tabs">'+['runway','bridge','armor'].map(id=>'<button data-map="'+id+'" aria-pressed="'+(arena===id)+'">'+arenas[id].name+'　'+(arenas[id].only?'纯载具':'联合')+'</button>').join('')+'</div><canvas width="1120" height="175"></canvas><p>'+(arenas[arena].only?'纯载具　/　选择优先车型，已占用时分配空车。全程锁定载具，阵亡后重新配车。':'步坦协同　/　E 登乘或脱离　C 换座　F 干扰　1 主枪　2 RPG　3 / 4 补给台领弹')+'</p><div class="vh-fleet"></div><p id="vh-info"></p>';
  const map=arenas[arena],bg=background(map),ctx=bg.getContext('2d');
  for(const wall of map.walls)obstacle(ctx,wall);
  query('canvas').getContext('2d').drawImage(bg,0,0,1120,175);
  main.querySelector('p').textContent=map.brief+'　/　'+(map.only?'优先车型 · 阵亡自动配车':'W / S 爬梯　E 登乘　F 干扰　3 / 4 补给');
  for(const b of main.querySelectorAll('[data-map]'))b.onclick=()=>{arena=b.dataset.map;menu(false)};
  const fleet=query('.vh-fleet'),skins=readSkins();
  const rack=document.createElement('div');rack.className='vh-rack';main.append(rack);
  function showSkins(type,canvas){
   rack.replaceChildren();
   const title=document.createElement('b');title.textContent='载具涂装';rack.append(title);
   const status=document.createElement('small');status.textContent='按车型保存在本机 · 驾驶时生效';
   for(const [id,def] of Object.entries(vehicleSkins)){
    if(skinId(type,id)!==id)continue;
    const b=document.createElement('button');b.textContent=def.name;
    b.setAttribute('aria-pressed',skins[type]===id);
    if(def.paint)b.style.setProperty('--coat','linear-gradient(120deg,'+def.paint[0]+' 50%,'+def.paint[1]+' 50%)');
    b.onclick=()=>{
     skins[type]=id;
     for(const a of rack.querySelectorAll('button'))a.setAttribute('aria-pressed',a===b);
     drawCard(canvas,type,id);
     try{localStorage.setItem(skinKey(),JSON.stringify(skins));status.textContent=V[type].name+' · 已保存至本机'}
     catch{status.textContent='存储不可用 · 本次会话生效'}
    };
    rack.append(b);
   }
   rack.append(status);
  }
  const types=[...new Set(arenas[arena].spawns.map(s=>s.type))];
  if(!types.includes(choice))choice=types[0];
  for(const type of types){
   const b=document.createElement('button');b.innerHTML='<canvas width="310" height="136"></canvas>'+V[type].name;
   drawCard(b.firstChild,type,skins[type]);
   b.onclick=()=>{
    choice=type;showSkins(type,b.firstChild);
    for(const a of fleet.children)a.setAttribute('aria-pressed',a===b);
    const d=V[type];query('#vh-info').textContent=d.hp+' 耐久　 /　'+d.seats+' 座　 /　'+['主炮破障，右键同轴机枪','左键航炮，右键火箭，W / S 升降','第二座控制舱门机枪，E 空降','大仰角速射，对空增伤','高速突袭，重机枪压制','鼠标调仰角，距离控制力度','停稳治疗并补充弹药'][Object.keys(V).indexOf(type)];
   };fleet.append(b);
  }
  fleet.children[types.indexOf(choice)].click();
  footer.innerHTML='<span></span><button data-local>人机对战</button><button class="vh-gold" data-net>在线作战 ›</button>';
  const chosen=state.presets[state.activePresetIdx].launcher;
  const title=required(chosen,records).length?'本机尚未解锁 · 使用标准 RPG':launchers[normalizeLauncher(chosen).type].title;
  footer.firstChild.textContent=error||'5v5 · 7 分钟 · 先达 20 击杀 · '+(arenas[arena].only?'空位由 Bot 补齐':title);
  query('[data-local]').onclick=()=>start(null);
  query('[data-net]').onclick=()=>start(null,true);
 }
}
export function open(course){
 if(!root.open)root.showModal();
 menu(course);
}
root.oncancel=e=>{e.preventDefault();if(closeGame)menu(task);else root.close()};
root.onclose=stop;
async function start(i,online=false){
 stop();const token=session;unlockAudio();
 const training=i!=null,level=training?'drill':arena,look=loadLook(ownerKey(getSavedAccount())),preset=state.presets[state.activePresetIdx];
 const kit={primaryId:preset.primaryId,attachments:preset.attachments,launcher:normalizeLauncher(required(preset.launcher,records).length?null:preset.launcher)};
 const name=getSavedNickname()||'驾驶员';
 let id='me',s,room,raf,done=false,dt=0,prev=performance.now(),lastSend=0,lastBeep=0,heard=0,acc=0;
 const ctrl=new AbortController(),listen=(el,t,fn)=>el.addEventListener(t,fn,{capture:true,signal:ctrl.signal});
 root.innerHTML='<div class="vh-stage"><canvas width="1440" height="810"></canvas><button class="vh-quit">Esc　返回</button><div class="vh-note">准备战场…</div></div>';
 query('.vh-quit').onclick=()=>menu(training);
 const canvas=query('canvas'),c=canvas.getContext('2d'),note=query('.vh-note');
 let back,models;
 const trails=makeTrails(),cam=view();
 closeGame=()=>{ctrl.abort();cancelAnimationFrame(raf);room?.leave();models?.dispose()};
 if(online){
  try{
   const client=new Client(resolveMatchEndpoint(location));
   room=await client.joinOrCreate('combined',{arena,choice,skins:readSkins(),protocol:PROTOCOL,name,kit,look});
   if(token!==session){room.leave();return}
   id=room.sessionId;
   room.onMessage('frame',data=>{if(token===session){s={...data,map:arenas[level]}}});
   room.onLeave(()=>{if(token===session&&!done)menu(false,'载具房间连接已断开')});
  }catch{if(token===session)menu(false,'连接失败，请确认服务器已更新到 P03-02V-06');return}
 }else{
  s=new Battle(level,i);
  if(training){s.people.me.appearance=look;s.setSkins(s.people.me,readSkins())}
  else{
   const p=s.add('me',name,'blue',kit,false,look,readSkins());
   if(s.map.only){s.leave(p,true);p.choice=choice;s.assign(p)}
   for(let j=1;j<10;j++)s.add('b'+j,'支援 '+j,j<5?'blue':'red',{},true);
  }
 }
 back=background(s?.map||arenas[level]);models=layer();
 let input=clean({x:740,y:570}),mx=740,my=570;
 const send=()=>{
  if(!room||done)return;
  room.send('drive',input);lastSend=performance.now();
  for(const k of ['use','seat','jump','flare','frag','slot','reload'])input[k]=false;
 };
 const move=e=>{const r=canvas.getBoundingClientRect();mx=(e.clientX-r.left)*1440/r.width;my=(e.clientY-r.top)*810/r.height;cam.aim(input,mx,my)};
 listen(canvas,'pointermove',move);
 listen(canvas,'pointerdown',e=>{move(e);canvas.setPointerCapture(e.pointerId);input[e.button===2?'alt':'fire']=true;send()});
 listen(window,'mouseup',e=>{input[e.button===2?'alt':'fire']=false;send()});
 listen(canvas,'mousedown',e=>{input[e.button===2?'alt':'fire']=true;send()});
 listen(canvas,'contextmenu',e=>e.preventDefault());
 listen(window,'blur',()=>{input=clean();send()});
 function end(skip=false){
  done=true;playRoundEnd(!skip&&(!s.over||s.over===(s.people[id].team==='blue'?'蓝队胜利':'红队胜利')));
  let title=s.over,info='';
  if(training){
   if(!skip)records[i]=true;
   title=skip?'已跳过 · '+lessons[i][0]:lessons.every((_,n)=>records[n])?'五科通过 · 载具训练完成':lessons[i][0]+' · 通过';
   info=save()?'训练进度 '+lessons.filter((_,n)=>records[n]).length+' / 5':'当前浏览器无法保存进度';
  }else info='蓝队 '+s.score.blue+'　 /　红队 '+s.score.red+'　 ·　击杀 '+s.people[id].score+'　阵亡 '+s.people[id].deaths;
  note.hidden=false;note.innerHTML='<h2>'+title+'</h2><p>'+info+'</p><button data-home>返回</button> <button data-redo>重玩</button>'+(training&&i<4?' <button class="vh-gold" data-next>下一科 ›</button>':'');
  query('[data-home]').onclick=()=>menu(training);query('[data-redo]').onclick=()=>start(i,online);
  if(query('[data-next]'))query('[data-next]').onclick=()=>start(i+1);
 }
 for(const type of ['keydown','keyup'])listen(window,type,e=>{
  e.stopImmediatePropagation();e.preventDefault();
  const down=type==='keydown',k=e.code;
  if(down&&k==='Escape'){menu(training);return}
  if(e.repeat||done)return;
  if(training&&down&&k==='KeyT'){start(i);return}
  if(training&&down&&k==='KeyN'){end(true);return}
  if(k==='Space')input.brake=down;
  if(/^Key[WASD]$/.test(k))input[k[3].toLowerCase()]=down;
  if(down){
   const action={KeyE:'use',KeyC:'seat',KeyF:'flare',Space:'jump',KeyG:'frag',KeyR:'reload'}[k];
   if(action)input[action]=true;
   if(/^Digit[1-4]$/.test(k))input.slot=['rifle','rpg','beam','seeker'][Number(k[5])-1];
  }
  send();
 });
 function frame(now){
  if(done||session!==token)return;
  raf=requestAnimationFrame(frame);
  dt=Math.min(.08,(now-prev)/1000);prev=now;
  if(!s?.people[id])return;
  note.hidden=true;const p=s.people[id];
  if(online){if(now-lastSend>=33)send()}
  else{acc+=dt;s.inputs.set(id,input);while(acc>=1/60){s.step();acc-=1/60}}
  const v=s.cars[p.car];
  cam.step(p,v,mx,dt,s.map.width);cam.aim(input,mx,my);
  for(const e of s.events)if(e.n>heard){
   heard=e.n;
   const volume=clamp(1-Math.abs(p.x-e.x)/950,0,1);
   if(!volume)continue;
   if(e.kind==='boom')playExplosion(volume*(e.wreck?1:clamp(Number(e.value||90)/95,.1,1)));
   if(e.kind==='fire')playShoot(['howitzer','rocket','shell','beam','seeker'].includes(e.value)?'rpg':e.value,false,volume*.57);
   if(['metal','hit'].includes(e.kind)&&e.id===id)playHit(false);
  }
  const alarm=v?.warning||v&&v.hp<V[v.type].hp*.3;
  if((alarm||p.lock)&&now>lastBeep){playGadget('sonar_pulse');lastBeep=now+(alarm?240:Math.round(590-455*p.lock))}
  const magnitude=impactShake(s,p,v),offset=clamp(cam.left+Math.sin(now*.097)*magnitude/cam.z,0,s.map.width-cam.width);
  c.save();
  c.translate(0,cam.top);c.scale(cam.z,cam.z);
  const pad=cam.top/cam.z;
  if(pad){
   c.drawImage(back,offset,0,cam.width,1,0,-pad,cam.width,pad+1);
   c.drawImage(back,offset,809,cam.width,1,0,809,cam.width,pad+1);
  }
  scene(c,s,offset,back,()=>models.draw(c,s,offset,dt,cam.width),models.hardware,trails);
  c.restore();hud(c,s,p,cam,input);
  if(s.over||s.course?.done)end();
 }
 raf=requestAnimationFrame(frame);
}
