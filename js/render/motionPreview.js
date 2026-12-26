import * as T from 'three';
import {StylePipeline} from './stylePipeline.js';
import {createRig} from './assets/fighterFactory.js';
const $=s=>document.querySelector(s);
const canvas=$('canvas');
let renderer;
try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});}
catch(e){$('#msg').textContent='需要支持 WebGL 的浏览器才能预览 3D 动作';throw e;}
const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.1,12);
const light=new T.DirectionalLight(0xfff8ea,2);
light.position.set(4,8,5);
const rig=createRig(new StylePipeline(),{team:'blue',appearance:{preset:'field'}});
scene.add(rig.root,light,new T.HemisphereLight(0xffffff,0xe4e9ff,1.7));
let left=false,playing=true,slow=false,time=0,mode=0,previous=0;
const labels=['连续演示','待机','跑动','蹲行','卧姿匍匐','跳跃落地','翻滚','攀梯','射击','换弹'];
function resize(){
  const w=canvas.clientWidth,h=canvas.clientHeight,H=Math.max(1.82,2.48*h/w);
  cam.left=-H*w/h/2;cam.right=-cam.left;cam.top=H*.86;cam.bottom=-H*.14;
  cam.position.set(0,0,6);cam.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setSize(w,h,false);
}
function draw(dt){
  const id=mode||1+Math.floor(time/1.8)%9;
  const t=time%1.8,dir=left?-1:1;
  const stance=id===3?'crouch':id===4?'prone':'stand';
  const jump=id===5?Math.max(0,1-((t-.75)/.48)**2):0;
  const roll=id===6&&t>.55&&t<.8?.8-t:0;
  const angle=-Number($('input').value)*Math.PI/180;
  const f={stance,aimAngle:left?Math.PI-angle:angle,
    vx:dir*(roll?360:id===2?210:id===3?115:id===4?55:0),
    vy:jump?(t-.75)*1200:id===7?-150:0,onLadder:id===7,onGround:!jump&&id!==7,
    rollDir:dir,rollTimer:roll,reloadTimer:id===9&&t>.27&&t<1.38?1:0,
    recoilOffset:id===8?Math.max(0,6-(t%.25)*45):0};
  $('output').textContent='0'+id+'　/　'+labels[id];
  rig.root.position.set(-.11*dir,(stance==='stand'?.5336:stance==='crouch'?.3712:.16)+jump*.32,0);
  rig.update(f,dt);
  renderer.render(scene,cam);
}
function loop(now){
  const dt=Math.min(.05,(now-previous)/1000)*(slow?.35:1);
  previous=now;
  if(playing){time+=dt;draw(dt);}
  requestAnimationFrame(loop);
}
labels.forEach((text,i)=>{
  const b=document.createElement('button');
  b.textContent=text;b.setAttribute('aria-pressed',i===mode);
  b.onclick=()=>{
    mode=i;time=0;
    $('main>nav').querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',n===b));
    if(!playing)$('#pause').click();
  };
  $('main>nav').append(b);
});
$('#flip').onclick=()=>{left=!left;draw(.00001);};
$('#preset').onclick=e=>{
  const ridge=rig.look.preset==='field';
  rig.setAppearance({preset:ridge?'ridge':'field'});
  e.target.textContent=(ridge?'山地侦察':'野战突击')+' ⇄';draw(.00001);
};
$('#pause').onclick=e=>{playing=!playing;e.target.textContent=playing?'暂停':'继续';};
$('#slow').onclick=e=>{slow=!slow;e.target.setAttribute('aria-pressed',slow);};
$('input').oninput=e=>{$('label b').textContent=e.target.value+'°';draw(.00001);};
new ResizeObserver(()=>{resize();draw(.00001);}).observe(canvas);
resize();draw(0);requestAnimationFrame(loop);
