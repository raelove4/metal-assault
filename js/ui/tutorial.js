import {throwable} from '../shared/tactical.js';
import {state} from '../state.js';
import {getCurrentAccount,isGuestSession} from '../core/authClient.js';
import {createCourse,lessons,readCourse} from '../core/tutorial.js';
import {hint} from '../core/preferences.js';

const key=()=> 'ma_course_v1:'+(isGuestSession()?'guest':'uid:'+(getCurrentAccount()?.uid||'guest'));
const titles={move:'左右移动',jump:'原地起跳',roll:'翻滚闪避',hit:'瞄准射击',reload:'更换弹匣',knife:'近战命中',grenade:'投掷手雷',supply:'靶场补给',board:'查看战绩',map:'查看战术地图'};
const el=id=>document.getElementById(id);
const k=id=>'<kbd>'+hint(id)+'</kbd>';
function prompt(id,p){
  switch(id){
    case 'move':return '按住 '+k('KeyA')+' 或 '+k('KeyD')+' 移动一小段。金色标记指向你控制的角色。';
    case 'jump':return '落地后按 '+k('Space')+' 或 '+k('KeyW')+' 起跳。按住 '+k('KeyS')+' 再跳可向下穿过薄平台。';
    case 'roll':return '朝移动方向按 '+k('ShiftLeft')+' 翻滚。翻滚会消耗耐力，注意下方黄色耐力条。';
    case 'hit':return '用 '+k('Digit1')+' 切回主武器，鼠标瞄准标记的假人，按 '+k('Mouse0')+' 命中一次。任意假人均可。';
    case 'reload':return p.reloadTimer>0?'正在装填，等弹药入膛后再切枪。':
      '用 '+k('Digit1')+' 选主武器，先开几枪，再按 '+k('KeyR')+' 完成换弹。备弹不足可按 '+k('KeyT')+' 补给。';
    case 'knife':return '靠近假人，在地面朝它按 '+k('KeyV')+' 快速近战，或按 '+k('Digit6')+' 持械后攻击。空挥不计入。';
    case 'grenade':return throwable(p.throwableId).contact&&p.grenades?'站在地面按 '+k('KeyG')+' 原地布设。':p.grenades<1?'按 '+k('KeyT')+' 补充手雷，再按住 '+k('KeyG')+' 瞄准。':
      '按住 '+k('KeyG')+' 查看抛物线，朝远处松开投掷。'+k('Mouse2')+' 取消，注意避开爆炸。';
    case 'supply':return '按 '+k('KeyT')+' 补满弹药与血甲。靶场还可以用 '+k('KeyB')+' 试装枪械，不会覆盖大厅配装。';
    case 'board':return '按住 '+k('Tab')+' 查看双方的击杀、阵亡和助攻，松开返回。';
    case 'map':return '按 '+k('KeyM')+' 打开战术地图，找到自己的黄色标记，再按一次关闭。';
  }
}
export function infantryProgress(){
  const done=readCourse(key());
  return lessons.map(id=>({title:titles[id],passed:done.includes(id)}));
}
export let beginInfantry;
let last='';
export function stopCourse(){
  state.tutorial=null;last='';
  el('course').hidden=true;
}
export function startCourse(repeat=false){
  state.tutorial=createCourse(key(),repeat);
  last='';
  prepareTrainingWeapon();
}
function prepareTrainingWeapon(){
  // 只修改本场角色上的武器槽，避免新手带着单发火箭筒进入换弹课。
  state.player.equipSlot(0,'m4a1');
  state.player.weaponIdx=0;
  state.tutorial.actor=state.player;
}
export function initCourse({enter,lobby,restart}){
  beginInfantry=()=>{enter();startCourse()};
  el('course').onclick=e=>{
    const course=state.tutorial;
    if(!course)return;
    switch(e.target.dataset.do){
      case 'skip':course.time=0;course.next();break;
      case 'resume':course.start();break;
      case 'again':restart();startCourse(true);break;
      case 'free':stopCourse();break;
      case 'exit':lobby();break;
    }
  };
  window.addEventListener('bindings-changed',()=>{last=''});
}
export function syncCourse(dt){
  const c=state.tutorial;
  if(!c)return;
  const panel=el('course'),p=state.player;
  if(c.actor!==p){c.start();prepareTrainingWeapon();last=''}
  if(!state.isPaused)c.tick(state,dt);
  panel.hidden=state.isPaused||!p.alive||state.showTacticalMap||!!state.keys.Tab||
    el('practice-armory-modal')?.style.display!=='none';
  if(panel.hidden)return;
  const id=c.current,n=c.done.size,total=lessons.length;
  if(id==='move'&&panel.querySelector('meter'))panel.querySelector('meter').value=c.distance;
  const signature=[id,n,c.time>0,c.saved,p.reloadTimer>0,p.grenades<1].join('/');
  if(last===signature)return;
  last=signature;
  const full=n===total;
  const bars=lessons.map(item=>'<i class="'+(c.done.has(item)?'passed':id===item?'current':'')+'"></i>').join('');
  const msg=c.time>0?'✓ '+titles[c.flash]+' 完成':'新手教学';
  const body=id?prompt(id,p):full?'已掌握基础操作。可以留在靶场练习，或从大厅「开始游戏」进入人机练习。':'还有 '+(total-n)+' 项未完成。可以继续补练，或稍后从大厅回来。';
  const title=id?titles[id]:full?'基础训练完成':'本轮练习结束';
  const buttons=id?'<button data-do="skip">跳过本项</button>':
    (full?'<button data-do="again">重新训练</button>':'<button data-do="resume">补练未完成项</button>')+
    '<button data-do="free">自由练习</button>';
  panel.innerHTML=`<header><strong>${msg}</strong><span>${n} / ${total}</span></header>
    <div class="course-bars">${bars}</div><h3>${title}</h3><p>${body}</p>
    ${id==='move'?'<meter min="0" max="65" value="'+c.distance+'"></meter>':''}
    ${c.saved?'':'<small>浏览器未能保存进度，本次仍可继续。</small>'}
    <footer>${buttons}<button data-do="exit">返回大厅</button></footer>`;
}
