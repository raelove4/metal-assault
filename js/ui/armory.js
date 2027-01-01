import {meleeWeapons} from '../config/melee.js';
import {COSMETICS_DB} from '../config/progressionConfig.js';
import {isCosmeticUnlocked,buyOrEquipCosmetic} from '../core/progression.js';
import {unlockHint} from '../shared/items.js';
import {careerPanel} from './weaponCareer.js';
import {paintGun,skinOwned} from '../config/weaponLevels.js';
import {setGunSkin} from '../shared/weaponCareer.js';
import {throws,throwable} from '../shared/tactical.js';
import {throwableVehicleRow} from '../core/armoryStats.js';
import {launcherPanel,supplyCards} from './launcher.js';
import {required,normalizeLauncher} from '../config/antiArmor.js';

import {state,savePresets} from '../state.js';
import {WEAPONS_DB,ARMORS_DB,ATTACHMENT_SLOTS,getWeaponAttachments,computeWeaponStats} from '../config/weapons.js';
import {PERK_SLOTS,PERKS_DB,GADGETS_DB} from '../config/perks.js';
import {saveProfile,getProfile,getWeaponStats,sanitizePreset,isWeaponUnlocked,isAttachmentUnlocked,getAttachmentUnlockText} from '../core/progression.js';

import {isGuestSession,syncAccountProfileToCloud} from '../core/authClient.js';
import {slots,weaponFor,compareKits} from '../core/armoryStats.js';
import {mountView,thumb} from '../render/armoryView.js';
import {badge,partIcon} from './armoryIcons.js';

const $=id=>document.getElementById(id);
const labels={muzzle:'枪口',underbarrel:'下挂',magazine:'弹匣',ammo:'弹药'};
const pages={attachments:'枪械改装',perks:'战斗天赋',gear:'战术装备',launcher:'反载具'};
const fmt=v=>String(+v.toFixed(3));
const pressed=b=>'aria-pressed="'+Boolean(b)+'"';
const clone=p=>structuredClone(p);
const stat=(title,v)=>`<div><small>${title}</small><strong>${v}</strong></div>`;

export function openArmory(exit,selection=null){
  const weaponId=selection?.weapon||selection?.key||selection;
  const root=$('loadout-screen');
  let career=false,paint='',paintBusy=false;

  let base,draft,slot,focus,page,comparison=0,notice='',gear='armorId';
  function select(i){
    state.activePresetIdx=state.pendingPresetIdx=state.editingPresetIdx=i;
    base=sanitizePreset(state.presets[i]);
    base.launcher=normalizeLauncher(base.launcher);
    for(const [id,key] of slots){
      for(const k of Object.keys(getWeaponAttachments(base[id])))base[key][k] ||= 'none';
    }
    draft=clone(base);
    slot=0;focus='muzzle';page='attachments';notice='';comparison=0;
    render();
  }
  const dirty=()=>JSON.stringify(draft)!==JSON.stringify(base);
  const leave=()=>!dirty()||window.confirm('有未应用的试装，确定放弃改动吗？');
  function lockInfo(){
    const need=required(draft.launcher,getProfile());
    if(need.length&&(page==='launcher'||JSON.stringify(draft.launcher)!==JSON.stringify(base.launcher)))return '反载具改装 · '+need.join('、');
    for(const [id,key,label] of slots){
      const w=draft[id];
      if(!w)continue;
      if(!isWeaponUnlocked(w))return label+' · '+WEAPONS_DB[w].name+' · '+unlockHint(w);
      for(const [k,v] of Object.entries(draft[key])){
        if(!isAttachmentUnlocked(w,v,k))return '未解锁 · '+label+' · '+labels[k]+'　'+getAttachmentUnlockText(w,k,v);
      }
    }
    return '';
  }
  function details(){
    const w=weaponFor(draft,slot);
    const key=slots[slot][1];
    const mode=page==='attachments'?comparison:comparison%2;
    const baseline=mode===2?{...draft,[key]:{...draft[key],[focus]:'none'}}:
      mode===1?{...draft,[key]:{},perks:{},armorId:'standard'}:base;
    const compare=compareKits(weaponFor(baseline,slot)?baseline:{...draft,[key]:{}},draft,slot);
    const order=page==='perks'||page==='gear'
      ? ['mobility','stealth','regen','criticalRegen','roll','swap','reload','emptyReload','charges','spread','bloom','ap','blast','cooldown','grenades','loot','heal','radar']
      : ['damage','rpm','mag','reload','spread','bloom','recoil','mobility','apDamage','radar','range','reserve','laser','vehicleDmgMult'];
    if(page==='gear'){
      const r=throwableVehicleRow(throwable(draft.throwableId),throwable(baseline.throwableId));
      compare.push({...r,key:'throwMult',label:'投掷物载具伤害系数',max:2});
      order.unshift('throwMult');
    }
    const rank=r=>(r.delta?0:100)+(order.includes(r.key)?order.indexOf(r.key):50);
    const rows=compare.filter(r=>r.delta||order.includes(r.key)).sort((a,b)=>rank(a)-rank(b));

    const bars=rows.map(r=>{
      const color=r.delta?(r.benefit?'gain':'loss'):'';
      const label=r.key==='reload'&&w.reloadType==='shell'?'逐发装填':r.key==='damage'&&w.pellets>1?'全弹命中':r.label;
      const format=v=>r.key==='laser'?(v?'开启':'关闭'):fmt(v)+r.unit;
      const delta=r.delta?`<em>${r.delta>0?'+':''}${fmt(r.delta)}</em>`:'';
      const length=v=>Math.min(100,100*v/r.max);
      return `<div class="ar-stat ${color}" data-stat="${r.key}" title="${label}　${format(r.before)} → ${format(r.value)}">
        <div>${label}<span>${r.delta?'<s>'+format(r.before)+'</s>':''}<b>${format(r.value)}</b>${delta}</span></div>
        <div class="ar-bar"><i style="width:${length(r.value)}%"></i><u style="left:${length(r.before)}%"></u></div>
      </div>`;
    }).join('');
    return `<h3>性能对比 <button data-act="base">对比${['已装备','原厂','单槽'][mode]} ⇄</button></h3>
      <div class="ar-key">${['同配置已装备方案','原厂配件 · 无天赋 · 标准甲','仅移除'+labels[focus]+'配件作对比'][mode]}<span>提升</span><em>降低</em></div>
      <div id="gunsmith-stats">${bars}</div>
      ${weaponRecord(w.id)}`;
  }
  function weaponRecord(id){
    const stats=getWeaponStats(id);
    return `<details class="ar-record"><summary>枪械战绩　${stats.kills} 击杀</summary>
      <div>${stat('爆头',stats.headshots)}${stat('爆头率',stats.headshotRate)}${stat('场次',stats.matches)}${stat('胜场',stats.wins)}${stat('胜率',stats.winRate)}</div></details>`;
  }
  function equipment(){
    return `<h3>随身装备</h3>`+slots.map(([id,parts,label],i)=>{
      const w=weaponFor(draft,i);
      return `<button class="ar-kit" data-slot="${i}" ${pressed(slot===i&&['attachments','weapons'].includes(page))}>
        <small>${label} <span>更换 ⇄</span></small>${w?thumb(paintGun(getProfile(),w)):''}<b>${w?.name||'未装备'}</b></button>`;
    }).join('')+['armorId','gadgetId'].map(k=>{
      const armor=k==='armorId',item=armor?ARMORS_DB[draft[k]]:GADGETS_DB[draft[k]]||GADGETS_DB.stim;
      return `<button class="ar-gear-link" data-gear="${k}" ${pressed(page==='gear'&&gear===k)}>
        ${badge(armor?'armor':item.id)}<span><small>${armor?'护甲':'Q 道具 · G '+throwable(draft.throwableId).short}</small>${item.name}</span></button>`;
    }).join('');
  }
  function weaponList(){
    const [id]=slots[slot];
    return `<div class="ar-choices weapons">`+Object.values(WEAPONS_DB).filter(w=>w.slot===(slot===2?'secondary':'primary')).map(w=>{

      const used=slot<2&&draft[slots[1-slot][0]]===w.id;
      return `<button data-weapon="${w.id}" ${pressed(w.id===draft[id])} ${used?'disabled':''}>
        ${thumb(paintGun(getProfile(),computeWeaponStats(w.id)))}<b>${w.name}</b><small>${used?'另一主武器已装备':isWeaponUnlocked(w.id)?'已解锁':unlockHint(w.id)}</small></button>`;
    }).join('')+(slot<2?supplyCards(getProfile()):'')+'</div>';
  }
  function workshop(w,available){
    const a=draft[slots[slot][1]];
    const list=getWeaponAttachments(w.id,focus);
    const selected=list.find(o=>o.id===a[focus])||list[0];
    const locked=!isWeaponUnlocked(w.id);
    const controls=page==='weapons'?weaponList():`
      <div class="ar-rail">${available.map(s=>{
        const choices=getWeaponAttachments(w.id,s.key);
        const current=choices.find(o=>o.id===a[s.key])||choices[0];
        return `<button data-socket="${s.key}" ${pressed(focus===s.key)}><small>${labels[s.key]}</small>${current.name}</button>`;
      }).join('')}</div>
      <div class="ar-choices parts">${list.map(o=>{
        const ok=isAttachmentUnlocked(w.id,o.id,focus);
        return `<button data-part="${o.id}" ${pressed(selected===o)}>
          ${partIcon(focus,o.id,w.id)}<b>${o.name}</b><small>${ok?(o.id===(base[slots[slot][1]][focus]||'none')&&w.id===base[slots[slot][0]]?'已装备':'可装备'):getAttachmentUnlockText(w.id,focus,o.id)+' · 可试装'}</small>
        </button>`;
      }).join('')}</div><div class="ar-desc">${selected.desc}</div>`;
    return `<div class="ar-model">
      <header><div><small>${slots[slot][2]}　/　${w.auto?'全自动':'单发'}　${w.pellets>1?w.pellets+' 弹丸':w.role||''}</small>
      <h2>${w.name}</h2></div><button data-view>放大</button></header>
      <canvas width="1160" height="386" aria-label="${w.name}，拖动查看，双击复位"></canvas>
      <small class="ar-hint">拖动查看　·　点击圆点改装</small></div>
      <div class="ar-sub"><b>${page==='weapons'?'选择武器':'配件槽位'}</b>
      ${locked?'<span>'+unlockHint(w.id)+'</span>':''}
      <button data-act="picker">${page==='weapons'?'改装此枪 →':'更换武器 ⇄'}</button></div>${controls}`;
  }
  function perks(){
    return `<div class="ar-perks">`+PERK_SLOTS.filter(s=>s.active).map(s=>`
      <section style="--team:${s.color}"><h3>${s.label} <small>单选</small></h3>
      <div>${PERKS_DB[s.key].map(o=>`<button data-perk="${o.id}" data-group="${s.key}" ${pressed(o.id===draft.perks[s.key])}>
        ${badge(o.id)}<b>${o.name}</b><small>${o.id==='sleight_of_hand'?'换弹用时 −25% / 切枪用时 −30%':o.desc}</small>
      </button>`).join('')}</div></section>`).join('')+'</div>';
  }
  function equipmentPage(){
    const melee=`<section style="--team:#ffb976"><h3>近战武器 <small>主动持械 / 快速近战共用</small></h3><div>${Object.values(meleeWeapons).map(w=>{
      const ok=isWeaponUnlocked(w.id);
      return `<button data-equipment="${w.id}" data-group="meleeId" ${pressed(draft.meleeId===w.id)} ${ok?'':'disabled'}>
       ${thumb(w)}<b>${w.name} · ${w.role}</b><small>伤害 ${w.dmg} · ${w.meleeRange}px · ${w.fireRate}s<br>${ok?'前摇 '+w.windup+'s · '+w.arc+'° · '+getWeaponStats(w.id).kills+' 击杀':unlockHint(w.id)}</small></button>`;
    }).join('')}</div></section>`;
    const ordnance=`<section style="--team:#ffc55d"><h3>投掷物 G <small>单选 · 投掷或原地布设</small></h3><div>${Object.values(throws).map(o=>
      `<button data-equipment="${o.id}" data-group="throwableId" style="--team:${o.color}" ${pressed(draft.throwableId===o.id)}>
       ${badge(o.id)}<b>${o.name}</b><small>${o.desc}<br>${o.radius}px · ${o.contact?'原地布设':o.duration?o.duration+'s':'瞬发'}</small></button>`).join('')}</div></section>`;
    return `<div class="ar-perks gear">${melee}${ordnance}`+['armorId','gadgetId'].map(k=>{
      const armor=k==='armorId';
      return `<section style="--team:${armor?'#88c9ea':'#90dfa9'}"><h3>${armor?'防护方案':'战术道具 Q'}</h3>
        <div>${Object.values(armor?ARMORS_DB:GADGETS_DB).map(o=>`<button data-equipment="${o.id}" data-group="${k}" ${pressed(draft[k]===o.id)}>
        ${badge(armor?'armor':o.id)}<b>${o.name}</b><small>${o.desc}</small></button>`).join('')}</div></section>`;
    }).join('')+'</div>';
  }
  function render(){
    if(!weaponFor(draft,slot)&&page!=='weapons')slot=0;
    const empty=!weaponFor(draft,slot);
    const w=weaponFor(draft,slot)||weaponFor(draft,0);
    const available=ATTACHMENT_SLOTS.filter(s=>s.active&&getWeaponAttachments(w.id,s.key).length);
    if(!available.some(s=>s.key===focus))focus=available[0].key;
    const lock=lockInfo();
    const preview=dirty();
    $('gunsmith-credits').textContent=getProfile().credits+' 金币';
    $('preset-tabs').innerHTML=state.presets.map((p,i)=>`<button data-preset="${i}" ${pressed(i===state.editingPresetIdx)}>配置 ${i+1}</button>`).join('');
    $('ar-left').innerHTML=equipment();
    $('ar-tabs').innerHTML=Object.entries(pages).map(([id,name])=>`<button id="tab-${id}" data-page="${id}" ${pressed(page===id||(id==='attachments'&&page==='weapons'))}>${name}</button>`).join('');
    const anti=page==='launcher'?launcherPanel(draft.launcher,getProfile()):null;
    const scroll=$('ar-center').querySelector('.ar-perks.gear')?.scrollTop||0;
    $('ar-center').innerHTML=empty?'<h3>主武器 II · 未装备</h3>'+weaponList():anti?anti.center:page==='perks'?perks():page==='gear'?equipmentPage():workshop(w,available);
    if(scroll&&page==='gear')$('ar-center').querySelector('.ar-perks.gear').scrollTop=scroll;
    if(page==='weapons'){
      const list=$('ar-center').querySelector('.ar-choices.weapons');
      const item=list.querySelector('[aria-pressed=true]');
      if(item)list.scrollTop=Math.max(0,item.getBoundingClientRect().bottom-list.getBoundingClientRect().bottom);
    }
    if(page!=='attachments'&&comparison===2)comparison=0;
    const wid=anti?draft.launcher.type:w.id;
    const visible=!empty&&page!=='gear'&&page!=='perks';
    const panel=visible?careerPanel(getProfile(),wid,career,paint,paintBusy):'';
    const previousScroll=$('ar-right').scrollTop;
    $('ar-right').innerHTML=empty?'<p>选择其他主武器查看详情，达到对应军衔后可装备。</p>':panel+(visible&&career?weaponRecord(wid):anti?anti.right+weaponRecord(wid):details());
    $('ar-right').scrollTop=career&&paint?previousScroll:0;
    $('ar-message').textContent=notice||lock||(preview?'试装中 · 确认应用后生效':'已装备 · 选择配件或天赋可试装');
    $('ar-message').className=lock?'warn':'';
    $('ar-apply').disabled=!!lock||!preview;
    $('ar-revert').disabled=!preview;
    const stage=root.querySelector('.ar-model');
    const display=paintGun(getProfile(),anti?anti.weapon:w);
    if(career&&paint)display.gunSkin=paint;
    if(stage)mountView(stage,display,anti||career?[]:available,focus,k=>{notice='';focus=k;page='attachments';render()});
  }
  root.onclick=async e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled)return;
    const d=b.dataset;
    const [id,key]=slots[slot];
    notice='';
    const wid=page==='launcher'?draft.launcher.type:draft[id];
    if(b.hasAttribute('data-effects')){
      const panel=$('ar-effects');
      panel.innerHTML='<h3>已解锁外观 · 全配置生效</h3>'+['tracers','visors'].map(type=>{
        const active=getProfile()[type==='tracers'?'equippedTracer':'equippedVisor'];
        return `<h4>${type==='tracers'?'曳光弹':'战斗镜片 · 需佩戴护目镜'}</h4>`+
         COSMETICS_DB[type].filter(x=>isCosmeticUnlocked(type,x.id)).map(x=>
          `<button data-effect="${type}" data-value="${x.id}" ${pressed(x.id===active)}>${x.name}</button>`).join('');
      }).join('')+'<p role="status"></p><button data-close-effects>返回</button>';
      if(!panel.open)panel.showModal();
      return;
    }
    if(b.hasAttribute('data-close-effects')){$('ar-effects').close();return}
    if(d.effect){
      const panel=$('ar-effects');
      if(panel.inert||!isCosmeticUnlocked(d.effect,d.value))return;
      panel.inert=true;
      let ok=false;
      try{
       ok=isGuestSession()?buyOrEquipCosmetic(d.effect,d.value):
        await syncAccountProfileToCloud({immediate:true,effect:{type:d.effect,key:d.value}});
      }catch{}finally{panel.inert=false}
      if(panel.open){
       if(ok)root.querySelector('[data-effects]').click();
       panel.querySelector('p').textContent=ok?'已应用':'保存失败，请重新核对';
      }
      return;
    }
    if(d.shop){if(leave())exit('shop',d.shop);return}
    if(d.act==='career'){career=!career;paint='';render();return}
    if(d.paint){paint=d.paint;render();return}
    if(d.act==='paint'){
      if(paintBusy||!paint||!skinOwned(getProfile(),wid,paint))return;
      if(paint==='depot'&&!isWeaponUnlocked(wid)){notice='请先解锁对应武器';render();return}
      const key=paint;
      paintBusy=true;render();
      try{
        let ok=true;
        if(isGuestSession()){setGunSkin(getProfile(),wid,key);saveProfile()}
        else ok=await syncAccountProfileToCloud({immediate:true,equipGunSkin:{id:wid,key}});
        notice=ok?'皮肤已装备 · 该枪所有配置生效':'未确认保存，请检查连接';
      }finally{paintBusy=false;if(root.onclick===handler)render()}
      return;
    }
    if(d.slot!=null||d.weapon||d.page||d.launcher||d.preset!=null||d.gear||d.act==='revert')paint='';
    if(d.exit){if(leave())exit(d.exit);return}
    if(d.preset!=null){if(+d.preset!==state.editingPresetIdx&&leave())select(+d.preset);return}
    if(d.slot!=null){slot=+d.slot;page='weapons'}
    else if(d.page)page=d.page;
    else if(d.gear){page='gear';gear=d.gear}
    else if(d.socket)focus=d.socket;
    else if(d.launcher){page='launcher';if(d.launcher!==draft.launcher.type)draft.launcher=d.launcher===base.launcher.type?clone(base.launcher):normalizeLauncher({type:d.launcher});}
    else if(d.module)draft.launcher=normalizeLauncher({type:draft.launcher.type,mod:d.module});
    else if(d.part)draft[key][focus]=d.part;
    else if(d.weapon){
      if(draft[id]!==d.weapon){
        draft[id]=d.weapon;
        draft[key]=d.weapon===base[id]?clone(base[key]):Object.fromEntries(Object.keys(getWeaponAttachments(d.weapon)).map(k=>[k,'none']));
      }
    }else if(d.perk)draft.perks[d.group]=d.perk;
    else if(d.equipment){draft[d.group]=d.equipment;gear=d.group}
    else if(d.act==='picker')page=page==='weapons'?'attachments':'weapons';
    else if(d.act==='base')comparison=(comparison+1)%(page==='attachments'?3:2);
    else if(d.act==='revert'){draft=clone(base);page=page==='weapons'?'attachments':page}
    else if(d.act==='apply'){
      if(lockInfo()||!dirty())return;
      base=sanitizePreset(draft);
      state.presets[state.editingPresetIdx]=base;
      draft=clone(base);
      savePresets();syncAccountProfileToCloud();notice='配置 '+(state.editingPresetIdx+1)+' 已应用';
    }else return;
    render();
  };
  const handler=root.onclick;
  select(state.activePresetIdx);
  // 商店只定位到待应用的草稿，不改已保存的五套配装。
  if(typeof weaponId==='string'&&Object.hasOwn(WEAPONS_DB,weaponId)&&isWeaponUnlocked(weaponId)){
    slot=WEAPONS_DB[weaponId].slot==='secondary'?2:draft.primary2Id===weaponId?1:0;
    const [field,parts]=slots[slot];
    if(draft[field]!==weaponId){
      draft[field]=weaponId;
      draft[parts]=Object.fromEntries(Object.keys(getWeaponAttachments(weaponId)).map(k=>[k,'none']));
      notice='试装中 · 点击应用配置后生效';
    }else notice='当前配置已装备';
    if(selection?.type==='weaponSkin'){career=true;paint='depot';notice='军需皮肤试装 · 选择装备皮肤后生效'}
    render();
  }
}
