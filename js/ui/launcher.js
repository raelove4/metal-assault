import {unlockHint,owns} from '../shared/items.js';
import {paintGun} from '../config/weaponLevels.js';
import {arms} from '../config/vehicles.js';
import {launchers,normalizeLauncher,launcherStats} from '../config/antiArmor.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {thumb} from '../render/armoryView.js';
const model=({type,mod})=>({...WEAPONS_DB.rpg,variant:type,launcherMod:mod});
const pressed=v=>'aria-pressed="'+v+'"';
export function supplyCards(profile={}){
 return Object.entries(launchers).filter(([id])=>arms[id].guide).map(([type,item])=>
  `<button data-launcher="${type}">${thumb(paintGun(profile,model({type,mod:'stock'})))}<b>${item.title}</b><small>AT 箱限定 · 查看改装与战绩</small></button>`).join('');
}
export function launcherPanel(raw,profile){
 const kit=normalizeLauncher(raw),{type,mod}=kit,item=launchers[type],gun=launcherStats(kit),base=launcherStats({type});
 const choices=Object.entries(launchers).map(([id,o])=>{

  return `<button data-launcher="${id}" ${pressed(type===id)}>${thumb(paintGun(profile,model({type:id,mod:'stock'})))}${o.title}<small>${id==='rpg'?(owns(profile,'weapon:rpg')?'主武器':unlockHint(id)):'仅补给箱领取'}</small></button>`;
 }).join('');
 const mods=Object.entries({stock:{name:'原厂',hint:'标准参数'},...item.mods}).map(([id,o])=>
  `<button data-module="${id}" ${pressed(mod===id)}>${o.name}<small>${o.level?"Lv."+o.level+" · ":""}${o.hint}</small></button>`).join('');
 const center=`<div class="ar-model"><header><div><small>联合战场　/　补给武器改装</small><h2>${item.title}</h2></div><button data-view>放大</button></header>
 <canvas width="1160" height="386" aria-label="拖动查看发射器"></canvas><small class="ar-hint">${item.hint}</small></div>
 <div class="ar-choices weapons">${choices}</div><div class="ar-choices">${mods}</div>`;
 const rows=[['ammo','携弹量',' 枚',6],['cd','装填',' s',5],['vehicleDmgMult','载具伤害系数',' ×',12],['pen','装甲穿透','%',1],['r','对载具溅射半径',' px',100],['turn','转向上限',' °/s',180],['slow','引导移速','%',1],['lock','锁定时间',' s',1.5],['ring','捕获半径',' px',100]];
 const bars=rows.filter(([k])=>gun[k]!=null).map(([k,label,unit,max])=>{
  const value=n=>+(n*(unit==='%'?100:k==='turn'?180/Math.PI:1)).toFixed(2);
  const width=n=>Math.min(100,100*(k==='turn'?value(n):n)/max);
  const delta=(gun[k]-base[k])*(k==='cd'||k==='lock'?-1:1);
  return `<div class="ar-stat ${delta>0?'gain':delta<0?'loss':''}"><div>${label}<span>${delta?'<s>'+value(base[k])+unit+'</s>':''}<b>${value(gun[k])}${unit}</b></span></div>
  <div class="ar-bar"><i style="width:${width(gun[k])}%"></i><u style="left:${width(base[k])}%"></u></div></div>`;
 }).join('');
 const right=`<h3>反载具性能</h3><div class="ar-key">对比原厂　<span>提升</span><em>降低</em></div><div id="gunsmith-stats">${bars}</div>
 <p class="ar-desc">对步兵 · ${arms.rpg.dmg} 伤害 / ${arms.rpg.r} px 溅射。仅联合战场生效。普通 RPG 需装备在主武器栏。制导弹在 AT 箱手动领取，所选型号应用改装，另一款为原厂。阵亡清空备弹。</p>`;
 return {center,right,weapon:model(kit)};
}
