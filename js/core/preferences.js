export const actions={
  KeyA:['向左 / 上个观战目标','ArrowLeft'],KeyD:['向右 / 下个观战目标','ArrowRight'],
  KeyW:['上梯 / 跳跃','ArrowUp'],KeyS:['蹲下 / 下梯','ArrowDown'],Space:['跳跃'],KeyC:['切换卧倒'],ShiftLeft:['翻滚','ShiftRight'],
  Mouse0:['射击'],Mouse2:['开镜'],KeyR:['换弹'],KeyG:['按住瞄准 · 松开投掷 / 按下布设'],KeyQ:['使用战术道具'],
  Digit1:['主武器 I'],Digit2:['主武器 II'],Digit3:['副武器 / 箱旁领取追光'],Digit4:['追光 / 箱旁领取猎空'],Digit6:['近战武器'],KeyV:['快速近战'],
  KeyE:['拾取武器 / 载具登乘与脱离'],KeyF:['载具 · 干扰'],Digit5:['猎空 · 软锁'],KeyN:['载具训练 · 跳过'],
  KeyM:['战术地图'],Tab:['按住查看计分板'],KeyB:['靶场改装'],KeyT:['靶场补给'],
  F1:['出击配置 1'],F2:['出击配置 2'],F3:['出击配置 3'],F4:['出击配置 4'],F5:['出击配置 5']
};
export const colors=['#4ade80','#64dcff','#ffca65','#ff6487','#ffffff'];
export const defaults={quality:'ultra',adaptive:false,fps:true,noRadio:false,shake:100,color:colors[0],size:100,wheel:true,invert:false};
export const defaultBindings=()=>Object.fromEntries(Object.entries(actions).map(([id,[,alt]])=>[id,[id,alt||'']]));
export const prefs={...defaults,keys:defaultBindings()};
const labels={Mouse0:'左键',Mouse1:'中键',Mouse2:'右键',Mouse3:'侧键1',Mouse4:'侧键2',ShiftLeft:'左Shift',ShiftRight:'右Shift',
  ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',Space:'空格',Tab:'Tab',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',
  Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',Backslash:'\\'};
export const allowed=code=>typeof code==='string'&&(Object.hasOwn(labels,code)||/^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F[1-5])$/.test(code));
export const keyName=code=>labels[code]||code.replace(/^(Key|Digit)/,'').replace('Numpad','小键');
export const hint=id=>keyName(prefs.keys[id][0]);
export const presetHint=()=>[1,2,3,4,5].map(i=>hint('F'+i)).join(' / ');
const lookup=new Map();
export function setBindings(keys){
  const next=new Map();
  for(const id of Object.keys(actions)){
    const pair=keys?.[id];
    if(!Array.isArray(pair)||pair.length!==2||!pair[0])return false;
    for(const code of pair){
      if(code==='')continue;
      if(!allowed(code)||next.has(code))return false;
      next.set(code,id);
    }
  }
  prefs.keys=keys;
  lookup.clear();next.forEach((v,k)=>lookup.set(k,v));
  return true;
}
setBindings(prefs.keys);
export const actionFor=code=>lookup.get(code);
export function bind(id,index,code,swap=false){
  const owner=actionFor(code),before=prefs.keys[id][index];
  if(!allowed(code)&&!(index===1&&code===''))return false;
  if(code===before)return true;
  if(owner&&!swap)return false;
  const keys={...prefs.keys,[id]:[...prefs.keys[id]]};
  if(owner){
    const slot=keys[owner].indexOf(code);
    if(!before&&slot===0)return false;
    keys[owner]=[...keys[owner]];
    keys[owner][slot]=before;
  }
  keys[id][index]=code;
  return setBindings(keys);
}
export function restore(data){
  if(!data||typeof data!=='object')return;
  if(data.keys){
    const keys={...data.keys};
    delete keys.Digit7;
    const used=new Set(Object.values(keys).flat());
    for(const id of ['KeyE','KeyF','Digit5','KeyV','KeyN','Digit6'])if(!keys[id]){
      const code=[id,...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').map(c=>/\d/.test(c)?'Digit'+c:'Key'+c),...Array.from({length:10},(_,i)=>'Numpad'+i)].find(k=>!used.has(k));
      keys[id]=[code,''];used.add(code);
    }
    setBindings(keys);
  }
  if(['low','medium','high','ultra'].includes(data.quality))prefs.quality=data.quality;
  if(colors.includes(data.color))prefs.color=data.color;
  for(const k of ['wheel','invert','adaptive','fps','noRadio'])if(typeof data[k]==='boolean')prefs[k]=data[k];
  for(const [k,min,max] of [['shake',0,100],['size',60,160]])
    if(Number.isFinite(data[k]))prefs[k]=Math.min(max,Math.max(min,data[k]));
}
