import {rankLabel} from '../config/rankData.js';
import {unlockLevel} from '../config/ranks.js';
import {stock,slots,options,measures,replace} from '../config/vehicleMods.js';
import {vehicleSkins,skinId,displayId} from '../config/vehicleSkins.js';
import {vehicles as V} from '../config/vehicles.js';
import {drawArmor} from './armor.js';

import {readMods} from '../core/vehicleGarage.js';
export {readMods};
const fmt=x=>String(+x.toFixed(3));
export function preview(canvas,type,fit,skin,slot){
 const c=canvas.getContext('2d'),air=V[type].air;
 const z=air?1.88:type==='tank'||type==='gun'?3.05:3.55;
 const x=type==='gun'?262:type==='tank'?270:air?336:310,y=air?182:type==='gun'?200:165;
 c.clearRect(0,0,640,320);c.save();c.translate(x,y);c.scale(z,z);
 drawArmor(c,{x:0,y:0,aim:type==='gun'?-.39:air ? 0.08 : 0,team:'blue',tilt:0,fit,skin,type},.018);c.restore();
 const mount={tank:[86,-21],apc:[52,-20],jeep:[34,-18],gun:[72,-41],hawk:[23,7],apache:[64,19],medic:[-19,-30]};
 const [a,b]=[mount[type],air?[1,12]:[-4,-39],type==='gun'?[-6,-14]:type==='medic'?[20,4]:[-10,5],air?[-28,-26]:type==='medic'?[43,-2]:[-36,-3],air?[-40,-8]:[-15,-29]][slot]||[0,0];
 if(slot===5)return;
 const px=x+a*z,py=y+b*z,end=px>320?538:102,top=py<165?36:280;
 c.strokeStyle='#ffcc68';c.fillStyle='#ffcc68';c.lineWidth=2;
 c.beginPath();c.arc(px,py,11,0,Math.PI*2);c.stroke();
 c.beginPath();c.moveTo(px,py);c.lineTo((px+end)/2,top);c.lineTo(end,top);c.stroke();
 c.textAlign='center';c.font='bold 16px system-ui';c.fillText(slots(type)[slot],end,top-8);
}
function stats(type,from,to){
 const before=measures({type,fit:from}),reference=measures({type});
 return measures({type,fit:to}).map(([label,n,unit,sign],i)=>{
  const old=before[i][1],diff=n-old,pct=x=>Math.min(100,x/reference[i][1]*69);
  return '<div class="vm-stat"><span>'+label+'</span><b>'+fmt(n)+unit+'</b><em class="'+(diff===0?'neutral':diff*sign>0?'up':'down')+'">'+(diff?(diff>0?'+':'')+fmt(diff):'—')+'</em><div><i style="width:'+pct(n)+'%"></i><u style="left:'+pct(old)+'%"></u></div></div>';
 }).join('');
}
export function garage(root,type,key,skin,owned,saveSkin,{select,exit,message,initialPaint}){
 const current=readMods(key),base=current[type];
 let draft=base,paint=initialPaint&&skinId(type,initialPaint,owned)===initialPaint?initialPaint:skin,slot=initialPaint?5:0;
 const labels=[...slots(type),'迷彩涂装'];
 const allowed=id=>skinId(type,id,owned)===id;
 const paints=Object.keys(vehicleSkins).filter(id=>displayId(type,id)===id)
  .sort((a,b)=>Number(allowed(b))-Number(allowed(a))||Number(vehicleSkins[b].free)-Number(vehicleSkins[a].free));
 const hint=id=>allowed(id)?'仅改变外观':id==='laureate'?'完成载具五科训练':vehicleSkins[id].cost?'前往商店购买':rankLabel(unlockLevel('vehicleSkin',id))+' 解锁';
 const entries=i=>i===5?paints.map(id=>[vehicleSkins[id].name,hint(id)]):options(type,i);
 const pick=i=>i===5?paints.indexOf(paint):+draft[i];
 root.innerHTML='<section class="vh-panel vm"><header><button data-leave>‹ 返回大厅</button><h2>载具改装</h2><select aria-label="选择改装车型"></select><small>按车型保存　·　驾驶员配装生效</small><button data-weapons class="vh-gold">武器配装 ›</button></header><main><nav></nav><section><canvas width="640" height="320" aria-label="载具改装预览"></canvas><div class="vm-paints" aria-label="快速选择涂装" role="group"></div><div class="vm-options"></div></section><aside><h3>性能对比</h3><small>白标为已装备值　<b class="up">提升</b>　<b class="down">降低</b></small><div data-stats></div></aside></main><footer><span role="status"></span><button data-factory>恢复原厂</button><button data-undo>撤销试装</button><button class="vh-gold" data-confirm>应用配装</button></footer></section>';
 const q=k=>root.querySelector(k);
 const tabs=[],items=q('.vm-options');
 const strip=q('.vm-paints');
 const paintButtons=new Map();
 const title=document.createElement('strong');
 title.textContent='涂装';
 strip.append(title);
 for(const id of paints.filter(allowed)){
  const swatch=document.createElement('button'),def=vehicleSkins[id];
  const [light,dark]=def.paint||['#a5b4bf','#3c5063'];
  swatch.innerHTML='<i style="background:linear-gradient(120deg,'+light+' 55%,'+dark+' 55%)"></i>'+def.name;
  swatch.setAttribute('data-paint',id);
  swatch.onclick=()=>{paint=id;render()};
  strip.append(swatch);paintButtons.set(id,swatch);
 }
 function render(){
  for(const [id,button] of paintButtons)button.setAttribute('aria-pressed',id===paint);
  labels.forEach((label,i)=>{
   if(!label)return;
   tabs[i].setAttribute('aria-pressed',i===slot);
   tabs[i].innerHTML='<small>'+label+'</small><strong>'+entries(i)[pick(i)][0]+'</strong>';
  });
  preview(q('canvas'),type,draft,paint,slot);
  items.replaceChildren();
  entries(slot).forEach(([name,info],n)=>{
   const button=document.createElement('button'),isSkin=slot===5;
   if(isSkin){
    button.disabled=!allowed(paints[n])&&!vehicleSkins[paints[n]].cost;
    button.setAttribute('data-skin',paints[n]);
   }
   const installed=isSkin?paints[n]===skin:+base[slot]===n;
   button.innerHTML='<canvas width="310" height="136"></canvas><b>'+name+'</b><small>'+(installed?'已装备 · ':'')+info+'</small>';
   const c=button.firstChild.getContext('2d');
   c.translate(type==='tank'||type==='gun'?130:158,airY(type));
   const zoom=V[type].air?1:1.6;c.scale(zoom,zoom);
   drawArmor(c,{x:0,y:0,aim:type==='gun'?-.39:0,type,team:'blue',tilt:0,skin:isSkin?paints[n]:paint,fit:isSkin?draft:replace(draft,slot,n)},.018);
   button.setAttribute('aria-pressed',pick(slot)===n);
   button.onclick=()=>{if(button.disabled)return;
   if(isSkin&&!allowed(paints[n])){if(leave())exit('shop:'+paints[n]);return}
   if(isSkin)paint=paints[n];else draft=replace(draft,slot,n);render();items.children[n].focus({preventScroll:true})};
   items.append(button);
  });
  q('[data-stats]').innerHTML=stats(type,base,draft);
  const dirty=draft!==base||skin!==paint;
  q('[data-confirm]').disabled=q('[data-undo]').disabled=!dirty;
  q('[role=status]').textContent=dirty?'试装中 · '+vehicleSkins[paint].name+' · 应用配装后保存':'当前已装备 · 训练场固定使用原厂性能';
 }
 function airY(t){return V[t].air||t==='gun'?84:75}
 labels.forEach((label,i)=>{
  if(!label)return;
  const b=document.createElement('button');tabs[i]=b;q('nav').append(b);
  b.onclick=()=>{slot=i;render()};
 });
 const picker=q('select');
 for(const [id,vehicle] of Object.entries(V))picker.add(new Option(vehicle.name,id,false,id===type));
 const leave=()=>draft===base&&paint===skin||confirm('有未应用的试装，确定放弃改动吗？');
 picker.onchange=()=>{if(leave())select(picker.value);else picker.value=type};
 q('[data-leave]').onclick=()=>{if(leave())exit('lobby')};
 q('[data-weapons]').onclick=()=>{if(leave())exit('loadout')};
 root.oncancel=e=>{e.preventDefault();q('[data-leave]').click()};
 q('[data-undo]').onclick=()=>{draft=base;paint=skin;render()};
 q('[data-factory]').onclick=()=>{draft=stock;paint='stock';render()};
 q('[data-confirm]').onclick=()=>{
  if(!allowed(paint))return;
  current[type]=draft;
  let saved=saveSkin(paint);
  try{localStorage.setItem(key,JSON.stringify(current))}catch{saved=false}
  select(type,saved?'配装已保存 · '+V[type].name:'存储受限 · 本次会话已应用');
 };
 render();if(message)q('[role=status]').textContent=message;root.scrollTop=0;
}
