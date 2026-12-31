import {owns,unlockHint} from '../shared/items.js';
import {gunProgress,gunSkin,skinOwned,skinCatalog,GUN_XP} from '../config/weaponLevels.js';
import {getWeaponAttachments} from '../config/weapons.js';
import {launchers} from '../config/antiArmor.js';

export function careerPanel(p,id,open,preview,busy){
 const held=k=>owns(p,'weaponSkin:'+id+':'+k);
 const locked=!owns(p,'weapon:'+id);
 const GUN_SKINS=skinCatalog(id);
 const s=gunProgress(p,id),equipped=gunSkin(p,id),key=preview||equipped;
 const start=GUN_XP.thresholds[s.level-1];
 const width=s.next?100*(s.xp-start)/(s.next-start):100;
 const top='<button class="gun-level" data-act="career"><b>枪械 Lv.'+s.level+'</b><span>'+(open?'返回性能对比':'成长与皮肤')+' ›</span></button>';
 if(!open)return top;
 const parts=Object.values(getWeaponAttachments(id)).flat().filter(a=>a.unlock).map(a=>[a.unlock.level,a.name]);
 for(const a of Object.values(launchers[id]?.mods||{}))parts.push([a.level,a.name]);
 for(const skin of Object.values(GUN_SKINS))if(skin.level)parts.push([skin.level,skin.name+' · 皮肤']);
 const rows=parts.sort((a,b)=>a[0]-b[0]).map(([lv,name])=>'<div class="gun-prize"><b>Lv.'+lv+'</b>'+name+'<small>'+(s.level>=lv?'已解锁':'未解锁')+'</small></div>').join('');
 const selected=GUN_SKINS[key]||GUN_SKINS.stock;
 const hint=v=>v.cost?'军需商店':v.level?'Lv.'+v.level:v.challenge?'满级 · '+Object.entries(v.challenge).map(([k,n])=>(k==='kills'?'击杀 ':'有效胜场 ')+n).join(' · '):'原厂';
 const cards=Object.entries(GUN_SKINS).map(([k,v])=>{
  const state=locked&&held(k)?'已持有 · '+unlockHint(id):k===equipped?'已装备':skinOwned(p,id,k)?'可装备':v.cost?'商店':v.level?'Lv.'+v.level:v.exclusive?'专属':'精通';
  return '<button data-paint="'+k+'" data-grade="'+v.rarity+'" aria-pressed="'+(k===key)+'"><i style="background:linear-gradient(115deg,'+v.colors.join(',')+')"></i><b>'+v.name+'</b><small>'+v.rarity+' · '+state+'</small></button>';
 }).join('');
 const detail='<div class="gun-detail"><b>'+selected.name+' · '+selected.rarity+'</b><small>'+(selected.style||'经典系列')+'　'+hint(selected)+'</small></div>';
 const challenges=Object.values(GUN_SKINS).filter(o=>o.challenge).map(o=>'<p>'+o.name+' · '+(o.exclusive?'专属皮肤':'精通皮肤')+'</p><small>'+
 Object.entries(o.challenge).map(([k,n])=>(k==='kills'?'击杀 ':'有效胜场 ')+Math.min(s[k],n)+' / '+n).join('　')+'</small>').join('');
 return top+'<section class="gun-career"><strong>'+s.xp+' XP'+(s.next?' / '+s.next+' XP':' · 满级')+'</strong><div class="ar-bar"><i style="width:'+width+'%"></i></div>'+
 '<small>击杀 +'+GUN_XP.kill+'　爆头额外 +'+GUN_XP.headshot+'　有效胜场 +'+GUN_XP.win+'<br>该枪有击杀的胜局计为有效胜场。</small>'+
 '<h3>枪械皮肤 · '+Object.keys(GUN_SKINS).filter(held).length+'/'+Object.keys(GUN_SKINS).length+'</h3><div class="gun-paints">'+cards+'</div>'+detail+(selected.cost&&!held(key)?'<button data-shop="weaponSkin:'+id+':depot">前往商店购买</button>':'')+'<button data-act="paint" '+(busy||key===equipped||!skinOwned(p,id,key)?'disabled':'')+'>'+
 (busy?'保存中…':locked?unlockHint(id):key===equipped?'当前已装备':skinOwned(p,id,key)?'装备皮肤 · 全配置生效':'未解锁 · 仅预览')+'</button>'+
 '<h3>精通挑战</h3><small>达到 Lv.'+s.max+' 后发放，历史进度计入。</small>'+challenges+'<h3>等级奖励</h3>'+rows+'</section>';
}
