import {arenas,vehicles} from '../config/vehicles.js';
import {background} from '../vehicles/art.js';
import {obstacle} from '../vehicles/scenery.js';
import {lessons} from '../vehicles/course.js';
import {courseRecords} from '../config/antiArmor.js';
import {getSavedAccount} from '../net/authAdapter.js';
import {infantryProgress,beginInfantry} from './tutorial.js';

export const vehiclePool=Object.keys(arenas).filter(id=>!arenas[id].training);
const pictures=new Map();
export function battlefieldImage(id){
 if(!pictures.has(id)){
  const map=arenas[id],bg=background(map),ctx=bg.getContext('2d');
  for(const wall of map.walls)obstacle(ctx,wall);
  const image=document.createElement('canvas');
  image.width=1600;image.height=Math.round(810*1600/map.width);
  image.getContext('2d').drawImage(bg,0,0,image.width,image.height);
  pictures.set(id,image.toDataURL('image/webp',.88));
  bg.width=0;
 }
 return pictures.get(id);
}
export function inventory(map){
 const counts=new Map();
 for(const {type} of map.spawns)counts.set(type,(counts.get(type)||0)+1);
 return counts;
}
export function fleetBrief(chosen,preferred){
 const maps=chosen?[chosen]:vehiclePool.map(k=>arenas[k]);
 return '<section class="op-fleet" tabindex="0" aria-label="双方载具数量"><h3>战场载具<small>双方合计'+(chosen?.only?' · 点击选择优先车型':'')+'</small></h3>'+
 maps.map(map=>{
  const units=[...inventory(map)].map(([type,n])=>{
   const label=vehicles[type].name+' × '+n;
   return chosen?.only?'<button data-priority="'+type+'" aria-pressed="'+(preferred===type)+'">'+label+'</button>':'<span>'+label+'</span>';
  });
  return (chosen?'':'<strong>'+map.name+'</strong>')+'<div>'+units.join('')+'</div>';
 }).join('')+'</section>';
}

let selected=0,vehicle=false;
export function trainingPage(box,launch){
 const progress=infantryProgress(),completed=courseRecords(getSavedAccount()?.uid);
 const topics=vehicle?lessons.map(([title],i)=>({title,passed:!!completed[i]})):progress;
 const category=(label,count,active)=>`<button data-school aria-pressed="${active}"><span>${label}<small>${count} 个科目</small></span></button>`;
 const help=['驾驶、越坡、主副武器与紧急脱离','升降、悬停、对地攻击与空降','调整仰角与射程，隔墙曲射','停车治疗友军并补充弹药','驾束引导、软锁防空与干扰规避'];
 box.innerHTML=`<main class="op-select">
  <h3>训练类别</h3><div class="op-modes school-types">${category('基础步兵教程',progress.length,!vehicle)}${category('载具操作训练',lessons.length,vehicle)}</div>
  <h3>训练科目<small>已通过 ${topics.filter(t=>t.passed).length} / ${topics.length}</small></h3>
  <div class="school-grid">${topics.map((t,i)=>`<${vehicle?'button':'div'} class="school-row" ${vehicle?'data-lesson="'+i+'" aria-pressed="'+(selected===i)+'"':''}><small>${String(i+1).padStart(2,'0')}</small><b>${t.title}</b><small>${t.passed?'已通过':'待训练'}</small></${vehicle?'button':'div'}>`).join('')}</div>
 </main>
 <aside class="op-brief"><h3>训练简报</h3>
 <div class="op-pan"><img alt="" src="${vehicle?battlefieldImage('drill'):'./assets/maps/iron_works.webp'}"></div>
 <h2>${vehicle?topics[selected].title:'基础步兵教程'}</h2>
 <p>${vehicle?help[selected]:'在战术靶场跟随引导完成移动、射击、补给与战场信息训练。'}</p>
 <div class="op-rule">独立进度 · 跳过不计通过</div>
 <section id="op-action"><p>${vehicle?'可单独重练任一科目。完成五科解锁「金翼教官」涂装。':'按顺序练习，可随时跳过或重练。'}</p>
 <button class="btn-primary" data-train>${vehicle?'开始本科训练':'开始步兵教程'}　›</button></section></aside>`;
 box.querySelectorAll('[data-school]').forEach((btn,i)=>btn.onclick=()=>{vehicle=!!i;trainingPage(box,launch)});
 box.querySelectorAll('[data-lesson]').forEach((btn,i)=>btn.onclick=()=>{selected=i;trainingPage(box,launch);box.querySelector('[data-lesson="'+i+'"]').focus()});
 box.querySelector('[data-train]').onclick=()=>vehicle?launch(selected):beginInfantry();
}
