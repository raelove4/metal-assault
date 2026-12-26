import * as T from 'three';
import {StylePipeline} from './stylePipeline.js';
import {createRig} from './assets/fighterFactory.js';
import {WEAPONS_DB,getWeaponAttachments} from '../config/weapons.js';
const $=s=>document.querySelector(s);
const canvas=$('canvas');
let renderer;
try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});}
catch(e){$('#caption').textContent='需要支持 WebGL 的浏览器';throw e;}
const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.1,12);
const light=new T.DirectionalLight(0xfff8ea,2);
light.position.set(4,8,5);
const rig=createRig(new StylePipeline(),{team:'blue',appearance:{preset:'field'}});
scene.add(rig.root,light,new T.HemisphereLight(0xffffff,0xe4e9ff,1.7));
let id='m4a1',view=0,left=false,ridge=false,laser=false,silence=false;
const titles=['武器特写','站立','蹲伏','卧姿'];
const detail=['镂空枪托 · 蓝灰护木','短机匣 · 弧形弹匣','胡桃木枪托 · 泵动护木','提把 · 箱式供弹','长枪管 · 高倍率瞄具','扩口尾管 · 橄榄色筒身','银色套筒 · 重型轮廓','深色套筒 · 加长弹匣','锯齿握柄 · 双面刃线'];
function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const close=view===0;
  const att=getWeaponAttachments(id);
  const canS=att.muzzle?.some(x=>x.id==='suppressor'),canL=att.underbarrel?.some(x=>x.id==='laser');
  $('#silence').disabled=!canS;$('#laser').disabled=!canL;
  $('#silence').setAttribute('aria-pressed',!!canS&&silence);
  $('#laser').setAttribute('aria-pressed',!!canL&&laser);
  $('#change').textContent=(ridge?'山地侦察':'野战突击')+' ⇄';
  $('#change').disabled=close;
  $('input').disabled=close;
  const a=close?0:-$('input').value*Math.PI/180;
  const weapon={id,hasLaser:laser&&canL,silentRadar:silence&&canS};
  rig.update({weapon,stance:['stand','stand','crouch','prone'][view],aimAngle:left?Math.PI-a:a},0);
  for(const o of rig.head.parent.children)o.visible=o===rig.gun||!close;
  for(const {hand} of rig.arms)hand.visible=!close;
  const bounds=new T.Box3().setFromObject(close?rig.weapon:rig.root);
  const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
  const H=Math.max(size.y*1.46,size.x*h/w*1.22,close?.59:1.35);
  cam.left=-H*w/h/2;cam.right=-cam.left;cam.top=H/2;cam.bottom=-cam.top;
  cam.position.set(center.x,center.y,6);cam.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.setSize(w,h,false);
  renderer.render(scene,cam);
  const index=Object.keys(WEAPONS_DB).indexOf(id);
  $('output').textContent='0'+(index+1)+' / 09　'+WEAPONS_DB[id].name;
  $('#caption').textContent=detail[index];
  $('aside').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',index===i));
  $('#views').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',view===i));
}
Object.values(WEAPONS_DB).forEach((item,i)=>{
  const b=document.createElement('button');b.innerHTML='<span>0'+(i+1)+'</span>'+item.name;
  b.onclick=()=>{id=item.id;draw();};$('aside').append(b);
});
titles.forEach((title,i)=>{
  const b=document.createElement('button');b.textContent=title;
  b.onclick=()=>{view=i;draw();};$('#views').append(b);
});
$('#flip').onclick=()=>{left=!left;draw();};
$('#change').onclick=()=>{ridge=!ridge;rig.setAppearance({preset:ridge?'ridge':'field'});draw();};
$('#silence').onclick=()=>{silence=!silence;draw();};
$('#laser').onclick=()=>{laser=!laser;draw();};
$('input').oninput=e=>{$('label b').textContent=e.target.value+'°';draw();};
new ResizeObserver(draw).observe(canvas);draw();
