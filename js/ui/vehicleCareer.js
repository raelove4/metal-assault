import {vehicles} from '../config/vehicles.js';
import {types,getVehicleStats} from '../shared/vehicleCareer.js';

function duration(ticks){
 if(ticks>0&&ticks<60)return '<1 秒';
 const s=Math.floor(ticks/60);
 return Math.floor(s/60)+'分'+String(s%60).padStart(2,'0')+'秒';
}
const number=n=>n.toLocaleString('zh-CN');
export function careerPanel(profile,queue,selected){
 const rows=types.map(t=>[t,getVehicleStats(profile,queue,t)]);
 const type=types.includes(selected)?selected:rows.reduce((a,b)=>b[1].aboard>a[1].aboard?b:a)[0];
 const stats=getVehicleStats(profile,queue,type);
 const data=[
  ['参战场次',stats.matches],['胜率',stats.matches?Math.round(stats.wins/stats.matches*100)+'%':'—'],
  ['在车时长',duration(stats.aboard)],['驾驶 / 操炮',duration(stats.driving)],
  ['击杀',stats.kills],['助攻',stats.assists],['车内阵亡',stats.deaths],
  ['摧毁载具',stats.destroyed],['对人伤害',number(stats.damage)],['对车伤害',number(stats.armorDamage)]
 ];
 if(type==='medic')data.push(['队友治疗量',number(stats.healing)],['有效补给',stats.supplies+' 次']);
 return `<div class="file-line">${[['match','在线匹配'],['bot','人机练习']].map(([key,label])=>
  `<button data-stab="${key}" aria-pressed="${queue===key}">${label}</button>`).join('')}</div>
 <div class="career"><nav aria-label="按车型查看战绩">${rows.map(([t,r])=>
  `<button data-model="${t}" aria-pressed="${t===type}"><span>${vehicles[t].name}</span><small>${r.matches} 场</small></button>`).join('')}</nav>
 <section><h3>${vehicles[type].name}<small>${stats.matches?stats.wins+' 胜':'暂无参战记录'}</small></h3>
 <div class="file-stats">${data.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')}</div></section></div>
 <p class="file-binding">从 V-13 开始记录。同局同车型只计一次，驾驶时长包含在车时长。训练、自定义房和提前离场不计入战绩。${type==='medic'?'救护车仅统计驾驶员为队友提供的实际治疗和补给。':''}</p>`;
}
export function vehicleDetails(record){
 const list=types.filter(t=>record.vehicles?.[t]);
 if(!list.length)return '';
 return `<details class="career-detail"><summary>载具明细 · ${list.length}</summary>${list.map(t=>{
  const r=record.vehicles[t];
  return `<p>${vehicles[t].name} · ${duration(+r.aboard)}<br>击杀 ${+r.kills}　摧毁 ${+r.destroyed}${t==='medic'?'<br>治疗 '+(+r.healing)+'　补给 '+(+r.supplies):''}</p>`;
 }).join('')}</details>`;
}
