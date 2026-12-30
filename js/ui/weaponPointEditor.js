import {validateObjectives} from '../shared/hardpoint.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {GAME_MODES,isMatchMode} from '../config/modes.js';
import {validatePoints} from '../shared/weaponPickups.js';

export function readMapJSON(text){
  // 同时接受旧剪贴板的 mapId: {...} 片段，仅解析 JSON，不执行脚本。
  const m=JSON.parse(text.replace(/^\s*[a-zA-Z0-9_-]+\s*:\s*(?=\{)/,''),(key,value)=>{
    if(['__proto__','constructor','prototype'].includes(key) ||
       (typeof value==='string'&&/[<>"]/.test(value)))throw Error('地图包含不支持的字段或字符');
    return value;
  });
  if(typeof m?.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(m.id)||m.id in Object.prototype||
    typeof m.name!=='string'||![m.width,m.height].every(n=>Number.isFinite(n)&&n>0)||
    ![m.platforms,m.spawns?.blue,m.spawns?.red].every(Array.isArray))throw Error('缺少有效的地图尺寸、平台或出生点');
  for(const k of ['doors','barrels','ladders','lights','labels','props','rooms','skyline','supplyPoints']){
    if(m[k]!=null&&!Array.isArray(m[k]))throw Error('地图集合无效 '+k);
    if(['doors','barrels','ladders'].includes(k))m[k]??=[];
  }
  for(const row of [m.spawns.blue,m.spawns.red,...['platforms','doors','barrels','ladders','lights','labels','props','rooms','skyline','supplyPoints'].map(k=>m[k]||[])].flat())
    if(!row||typeof row!=='object'||!Number.isFinite(row.x)||!Number.isFinite(row.y))throw Error('地图对象缺少坐标');
  validatePoints(m);
  validateObjectives(m);
  return m;
}

export function editPoint(box,p,change,copy){
  const panel=document.createElement('div');
  panel.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:9px';
  box.append(panel);
  function field(name,key,control){
    const label=document.createElement('label');
    label.textContent=name+' ';
    control.id='wp-'+key;
    control.style.cssText='max-width:112px;color:#f1f5f9;background:#0f172a;border:1px solid #536782;padding:3px';
    label.append(control);panel.append(label);
    return control;
  }
  const gun=field('武器','weaponId',document.createElement('select'));
  for(const w of Object.values(WEAPONS_DB))if(['primary','secondary'].includes(w.slot))
    gun.add(new Option(w.name,w.id));
  gun.value=p.weaponId;
  gun.onchange=()=>change({weaponId:gun.value,loadedAmmo:Math.min(p.loadedAmmo,WEAPONS_DB[gun.value].mag)});
  for(const [key,title] of [['loadedAmmo','装填'],['reserveAmmo','备弹'],['respawnSec','刷新（秒）']]){
    const input=field(title,key,document.createElement('input'));
    input.type='number';input.min=key==='respawnSec'?'0.001':'0';input.step=key==='respawnSec'?'any':'1';
    input.value=p[key];input.onchange=()=>change({[key]:input.valueAsNumber});
  }
  function toggle(key,title,checked,fn){
    const input=field(title,key,document.createElement('input'));
    input.type='checkbox';input.checked=checked;input.onchange=()=>fn(input.checked);
  }
  for(const [key,title] of [['enabled','启用'],['allowRefill','允许补弹']])toggle(key,title,p[key],v=>change({[key]:v}));
  for(const m of Object.values(GAME_MODES))if(isMatchMode(m))
    toggle(m.id,m.short,p.modes.includes(m.id),v=>change({modes:v?[...p.modes,m.id]:p.modes.filter(id=>id!==m.id)}));
  const b=document.createElement('button');
  b.id='wp-copy';b.textContent='复制武器点';b.onclick=copy;
  b.style.cssText='grid-column:1/-1;border:0;border-radius:4px;padding:5px;background:#0369a1;color:white;cursor:pointer';
  panel.append(b);
}
