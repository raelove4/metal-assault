import {hint} from '../core/preferences.js';
import {thumb} from '../render/armoryView.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {GADGETS_DB} from '../config/perks.js';
import {vehicles} from '../config/vehicles.js';

// 原节点保留设置、音频及调试开关的事件。退出时按原顺序还原。
export function panels(stage,online,kits,map,card,actions){
 const get=id=>document.getElementById(id),undo=[];
 function change(el,key,value){
  const old=el[key];undo.push(()=>el[key]=old);el[key]=value;
 }
 const menu=get('pause-menu'),back=get('ingame-back-btn'),report=get('death-report-panel'),bar=get('respawn-bar');
 for(const el of [menu,back,report,bar]){
  const mark=document.createComment(el.id);
  el.replaceWith(mark);stage.append(el);
  undo.push(()=>mark.replaceWith(el));change(el,'className','');
 }
 const fps=get('fps-monitor-badge');
 if(fps){
  const mark=document.createComment('fps');fps.replaceWith(mark);stage.append(fps);
  undo.push(()=>mark.replaceWith(fps));change(fps.style,'left','11cqw');
 }
 const list=get('respawn-presets'),body=get('dr-body');
 for(const el of [list,body]){
  const old=[...el.childNodes];undo.push(()=>el.replaceChildren(...old));el.replaceChildren();
 }
 change(back.style,'display','block');
 change(menu.querySelector('h2'),'textContent',online?'对局菜单':'游戏已暂停');
 change(menu.querySelector('.pause-sub'),'textContent',online?'在线对战 · 战局仍在继续':'本地练习 · 战局已冻结');
 change(get('btn-pause-restart').style,'display',online?'none':'block');
 for(const [id,fn] of [['ingame-back-btn',actions.pause],['btn-pause-lobby',actions.home],['btn-pause-restart',actions.again]])
  change(get(id),'onclick',fn);
 // 继续只执行恢复，避免指针与合成 click 先后触发时反向切回暂停。
 const resume=get('btn-pause-resume');
 change(resume,'onclick',actions.resume);
 const resumePress=e=>{
  if(e.button!==0)return;
  e.stopPropagation();e.preventDefault();actions.resume();
 };
 resume.addEventListener('pointerdown',resumePress,true);
 undo.push(()=>resume.removeEventListener('pointerdown',resumePress,true));
 const garage=document.createElement('button');
 garage.className='btn-secondary';garage.textContent='返回载具作战 / 改装';garage.onclick=actions.garage;
 get('btn-pause-lobby').before(garage);undo.push(()=>garage.remove());
 const toggle=get('dr-toggle-icon');
 change(toggle,'textContent','▼ 折叠');
 change(get('dr-toggle-btn'),'onclick',()=>toggle.textContent=report.classList.toggle('collapsed')?'▶ 展开':'▼ 折叠');
 const types=[...new Set(map.spawns.map(a=>a.type))];
 const titles=kits.map((kit,i)=>{
  const b=document.createElement('button'),title=document.createElement('span'),sub=document.createElement('small');
  b.className='rp-btn';b.onclick=()=>actions.select(i);b.append(title);
  if(map.only){
   const canvas=document.createElement('canvas');canvas.width=310;canvas.height=136;
   card(canvas,types[i]);b.append(canvas);sub.textContent=vehicles[types[i]].name;
  }else{
   const w=WEAPONS_DB[kit.primaryId]||WEAPONS_DB.m4a1;
   b.insertAdjacentHTML('beforeend',thumb(w));
   sub.textContent=w.short+' · '+(GADGETS_DB[kit.gadgetId]||GADGETS_DB.stim).short;
  }
  b.append(sub);list.append(b);return title;
 });
 const caption=bar.querySelector('.hint');change(caption,'textContent','');
 let death=-1;
 return {
  sync(p,time,paused,hidden,end){
   back.style.display=hidden||end?'none':'block';
   menu.classList.toggle('active',paused&&!end);
   const open=!hidden&&!end&&!paused;
   bar.classList.toggle('active',open&&(time<0||!p.hp||p.waiting));
   if(bar.classList.contains('active')){
    caption.textContent=(map.only?'选择优先车型':'选择出击配置')+(time<0?'（本次出击生效）':'（下次重生生效）');
    titles.forEach((el,i)=>{
     const str=hint('F'+(i+1))+(map.only?'  车型 ':'  配置 ')+(i+1);
     if(el.textContent!==str)el.textContent=str;
     el.parentNode.classList.toggle('active',i===p.pending);
    });
   }
   const r=p.report;
   report.classList.toggle('active',!!(open&&!p.hp&&r));
   if(r&&death!==p.deaths){
    death=p.deaths;body.replaceChildren();
    for(const [k,t] of [['killer','被 '+r.killerName+' 淘汰'],['weapon','武器　'+r.weaponName+(r.isHeadshot?' · 爆头':'')],
     ['stats','致命伤害　−'+r.damage+(r.dist?'　 /　距离 '+r.dist+' m':'')],
     ['stats',r.vehicle?'敌车耐久　'+r.vehicle:r.dist?'对方剩余　HP '+r.killerHp+' / AP '+r.killerAp:''],
     ['revenge',p.nemesis?'已标记宿敌 · 下次击杀触发复仇':'']]){
     if(!t)continue;
     const line=document.createElement('div');line.className='dr-'+k;line.textContent=t;body.append(line);
    }
   }
  },
  dispose(){for(const f of undo.reverse())f()}
 };
}
