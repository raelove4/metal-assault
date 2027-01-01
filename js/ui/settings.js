import {actions,actionFor,allowed,bind,colors,defaults,defaultBindings,hint,keyName,prefs,restore,setBindings} from '../core/preferences.js';
import {getAudioMix,setAudioLevel,setSoundEnabled} from '../core/audio.js';
import {renderConfig} from '../render/renderConfig.js';
import {state} from '../state.js';

import {chooseQuality,tier} from '../render/performance.js';
import {touchSettings,saveTouch} from '../core/touch.js';
const storage='ma_settings_v1';
function hints(){
  const rows=[
    [['KeyA','KeyD'],'移动'],[['KeyW','Space'],'跳跃 / 爬梯'],[['KeyS'],'蹲下'],[['KeyC'],'卧倒'],
    [['ShiftLeft'],'翻滚'],[['Mouse0'],'射击'],[['Mouse2'],'开镜'],[['KeyR'],'换弹'],
    [['KeyG'],'投掷 / 布设'],[['KeyQ'],'道具'],[['Digit1','Digit2','Digit3'],'武器'],[['Digit6'],'近战武器'],[['KeyV'],'快速近战'],
    [['KeyM'],'战术地图'],[['Tab'],'计分板']
  ];
  document.getElementById('controls-bar').innerHTML=rows.map(([keys,text])=>
    '<span><b>'+keys.map(hint).join(' / ')+'</b> '+text+'</span>').join('');
  window.dispatchEvent(new Event('bindings-changed'));
}
export function initSettings(clear){
  let unavailable=false;
  try{
    const data=JSON.parse(localStorage.getItem(storage)||'{}');
    restore(data);
    for(const [key,n] of Object.entries(data?.mix||{}))setAudioLevel(key,n);
    if(data?.sound===false)setSoundEnabled(false);
  }catch{unavailable=true}
  function apply(){
    chooseQuality(prefs.quality,prefs.adaptive);
    renderConfig.set('showFps',prefs.fps);
  }
  apply();
  const panel=document.createElement('dialog');
  panel.id='settings';
  panel.setAttribute('aria-labelledby','settings-title');
  document.body.append(panel);
  const q=selector=>panel.querySelector(selector);
  let tab='keys',listening=null,conflict=null;
  panel.innerHTML=`
    <header><h2 id="settings-title">游戏设置</h2><small>SETTINGS</small><button data-close>关闭　×</button></header>
    <nav><button data-page="keys">按键绑定</button><button data-page="visual">画面与准星</button><button data-page="touch">触屏</button><button data-page="sound">声音</button></nav>
    <main></main>
    <footer><span role="status"></span><button data-swap hidden>交换按键</button><button data-cancel hidden>取消</button><button data-reset>恢复本页默认</button><button data-done>完成</button></footer>`;
  const body=q('main');
  function status(msg){
    q('[role=status]').textContent=msg||(unavailable?'无法读取本机设置，修改后将尝试保存':'更改即时生效 · 保存在本机浏览器');
  }
  function save(){
    try{
      localStorage.setItem(storage,JSON.stringify({...prefs,mix:getAudioMix(),sound:state.soundEnabled}));
      unavailable=false;status('已保存到本机');
    }catch{unavailable=true;status('本机存储不可用，仅本次有效')}
  }
  function stop(){
    listening=conflict=null;
    q('[data-swap]').hidden=q('[data-cancel]').hidden=true;
    q('[data-reset]').hidden=false;
    q('.listening')?.classList.remove('listening');
    status();
  }
  function paintKeys(){
    const scroll=body.scrollTop;
    body.innerHTML='<p>选择键位后按新键。鼠标请点击下方录入区。Esc 取消，退格清除备用键。暂停和结算保留 Esc 与 Enter。</p>'+
      '<div class="key-grid">'+Object.entries(actions).map(([id,[name]],i)=>
      ([0,7,16,20].includes(i)?'<h3>'+({0:'移动与姿态',7:'武器与装备',16:'界面与靶场',20:'出击配置'})[i]+'<small>主键　 /　 备用键</small></h3>':'')+
      '<div class="key-row"><span>'+name+'</span>'+prefs.keys[id].map((code,n)=>
        `<button data-id="${id}" data-slot="${n}" aria-label="${name} ${n?'备用键':'主键'} ${keyName(code)}">${keyName(code)||'＋'}</button>`).join('')+'</div>').join('')+'</div>'+
      '<div class="wheel"><label><input type="checkbox" data-pref="wheel"> 滚轮切换武器</label><label><input type="checkbox" data-pref="invert"> 反转滚轮方向</label></div>';
    for(const el of body.querySelectorAll('input'))el.checked=prefs[el.dataset.pref];
    q('[data-pref=invert]').disabled=!prefs.wheel;
    body.scrollTop=scroll;
  }
  function assign(code,confirmed=false){
    const {id,index}=listening;
    if(code==='Backspace'&&index===1)code='';
    if(!allowed(code)&&!(index===1&&code===''))return status('该键保留或不支持，请换一个键');
    const owner=actionFor(code);
    if(owner&&code!==prefs.keys[id][index]&&!confirmed){
      if(!prefs.keys[id][index]&&prefs.keys[owner][0]===code)return status('该键是「'+actions[owner][0]+'」主键，请先为它更换主键');
      conflict=code;q('[data-swap]').hidden=false;
      status(keyName(code)+' 已用于「'+actions[owner][0]+'」，是否交换？');
      return;
    }
    if(!bind(id,index,code,confirmed))return status('请选择其他按键');
    stop();paintKeys();hints();save();
    q(`[data-id="${id}"][data-slot="${index}"]`).focus({preventScroll:true});
  }
  function visual(){
    body.innerHTML=`<h3>画面表现</h3>
      <div class="levels">${Object.entries({low:'流畅',medium:'均衡',high:'精细',ultra:'极致'}).map(([key,label])=>
        `<button data-quality="${key}" aria-pressed="${prefs.quality===key}">${label}</button>`).join('')}</div>
      <p>当前生效 ${tier().name}。低档降低分辨率和装饰密度，保留战斗提示。自动降档以所选档位为上限，重新选择可恢复。</p>
      <label><input type="checkbox" data-pref="adaptive"> 持续低帧时自动降档</label>
      <label><input type="checkbox" data-pref="fps"> 显示帧率</label>
      <label><input type="checkbox" data-pref="noRadio"> 关闭游戏内通讯</label>
      <label class="range">镜头震动<input type="range" min="0" max="100" step="5" data-pref="shake"><output></output></label>
      <h3>常规准星</h3>
      <div class="aim"><div><div class="swatches">${colors.map((color,i)=>`<button aria-label="${['绿','蓝','金','红','白'][i]}色" data-color="${color}" style="--swatch:${color}" aria-pressed="${prefs.color===color}"></button>`).join('')}</div>
      <label class="range">线条大小<input type="range" min="60" max="160" step="5" data-pref="size"><output></output></label></div>
      <div class="target"><i></i></div></div>`;
    q('[data-pref=adaptive]').checked=prefs.adaptive;
    q('[data-pref=fps]').checked=prefs.fps;
    q('[data-pref=noRadio]').checked=prefs.noRadio;
    for(const el of body.querySelectorAll('input[type=range]')){
      el.value=prefs[el.dataset.pref];el.nextElementSibling.value=el.value+'%';
    }
    sample();
  }
  function sample(){
    const el=q('.target i');
    el.style.color=prefs.color;el.style.transform='scale('+prefs.size/100+')';
  }
  function page(name){
    stop();tab=name;body.scrollTop=0;
    for(const b of panel.querySelectorAll('[data-page]'))b.setAttribute('aria-pressed',b.dataset.page===tab);
    body.hidden=tab==='sound';q('.sound').hidden=tab!=='sound';
    if(tab==='keys')paintKeys();
    if(tab==='touch')touchSettings(body);
    if(tab==='visual')visual();
    if(tab==='sound')body.replaceChildren();
  }
  function mountAudio(){
    if(!q('.sound')){
      const section=document.createElement('section');section.className='sound';
      body.after(section);
      const mix=document.getElementById('audio-mix');mix.open=true;
      section.append(document.getElementById('btn-pause-sound'),mix);
      section.addEventListener('input',save);
      section.addEventListener('click',e=>{if(e.target.closest('button'))save()});
    }
  }
  function open(){
    clear();page(tab);panel.showModal();
  }
  for(const id of ['lobby-settings','pause-settings'])document.getElementById(id).onclick=open;
  function close(){stop();panel.close();clear()}
  panel.addEventListener('cancel',e=>{e.preventDefault();listening?stop():close()});
  panel.addEventListener('keydown',e=>e.stopPropagation());
  window.addEventListener('keydown',e=>{
    if(!panel.open)return;
    if(!listening&&e.code!=='Escape'&&!['F7','F8','F9'].includes(e.code))return;
    e.stopImmediatePropagation();e.preventDefault();
    if(e.repeat)return;
    if(e.code==='Escape')return listening?stop():close();
    if(listening){
      conflict=null;q('[data-swap]').hidden=true;
      if(e.ctrlKey||e.altKey||e.metaKey)return status('请选择单一按键');
      assign(e.code);
    }
  },true);
  const pad=q('[role=status]');
  pad.oncontextmenu=e=>e.preventDefault();
  pad.onmousedown=e=>{
    if(!listening)return;
    e.preventDefault();conflict=null;q('[data-swap]').hidden=true;assign('Mouse'+e.button);
  };
  body.oninput=e=>{
    if(listening)stop();
    const el=e.target,k=el.dataset.pref;
    if(!k)return;
    prefs[k]=el.type==='checkbox'?el.checked:el.valueAsNumber;
    if(k==='noRadio')window.dispatchEvent(new Event('ma:radio-options'));
    if(k==='adaptive'){apply();visual()}
    if(k==='fps')renderConfig.set('showFps',prefs.fps);
    if(k==='wheel')q('[data-pref=invert]').disabled=!prefs.wheel;
    if(el.type==='range'){el.nextElementSibling.value=el.value+'%';sample()}
    save();
  };
  panel.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const d=b.dataset;
    if('close' in d||'done' in d)return close();
    if(d.page)return page(d.page);
    if('cancel' in d)return stop();
    if('swap' in d&&conflict)return assign(conflict,true);
    if(d.id){
      stop();listening={id:d.id,index:Number(d.slot)};
      b.classList.add('listening');q('[data-cancel]').hidden=false;q('[data-reset]').hidden=true;
      status('按新键，或在此录入鼠标按键');return;
    }
    if(d.quality){prefs.quality=d.quality;apply();visual();save()}
    if(d.color){prefs.color=d.color;visual();save()}
    if('reset' in d){
      if(tab==='touch'){saveTouch(true);page(tab);return}
      if(tab==='keys'){setBindings(defaultBindings());prefs.wheel=true;prefs.invert=false;hints()}
      if(tab==='visual'){
        for(const k of ['quality','adaptive','fps','shake','color','size','noRadio'])prefs[k]=defaults[k];
        apply();window.dispatchEvent(new Event("ma:radio-options"));
      }
      if(tab==='sound'){
        if(!state.soundEnabled)q('#btn-pause-sound').click();
        q('#audio-mix button').click();
      }
      page(tab);save();
    }
  };
  return ()=>{mountAudio();hints()};
}
