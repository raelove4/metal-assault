import * as T from 'three';
import { StylePipeline } from './stylePipeline.js';
import { createRig } from './assets/fighterFactory.js';
import { options } from './assets/wardrobe.js';

const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas');
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(2,devicePixelRatio));
const style=new StylePipeline(), scene=new T.Scene();
const camera=new T.OrthographicCamera(-1,1,1,-1,.1,20);
camera.position.z=6;
const key=new T.DirectionalLight(0xfff8ea,2);
key.position.set(4,8,5);
scene.add(key,new T.HemisphereLight(0xffffff,0xe4e9ff,1.7));
let team='blue',rig,run=false,left=false,gun=true,closeup=false;
const controls=new Map();
const names={broad:'宽肩',lean:'轻型',honey:'小麦',ivory:'象牙',umber:'深棕',square:'方脸',sharp:'尖脸',
  spike:'短刺',bob:'齐颈短发',crop:'短碎发',black:'黑色',chestnut:'栗色',silver:'银灰',none:'无',beret:'贝雷帽',
  cap:'军帽',tape:'创可贴',paint:'油彩',amber:'琥珀',smoke:'烟灰',tank:'背心',jacket:'立领夹克',
  rig:'双袋胸挂',sling:'斜挎包',radio:'电台',field:'行军包',tan:'棕褐',sand:'沙色',olive:'军绿',guard:'硬壳',brown:'棕色'};
for(const [slot,[title,...values]] of Object.entries(options)){
  const label=document.createElement('label'),select=document.createElement('select');
  label.textContent=title;
  select.id='kit-'+slot;
  for(const v of values) select.add(new Option(names[v],v));
  label.append(select);
  $('slots').append(label);
  controls.set(slot,select);
  select.onchange=()=>rig.equip({[slot]:select.value});
}
function refresh(){
  $('closeup').setAttribute('aria-pressed',closeup);
  for(const [slot,select] of controls) select.value=rig.look[slot];
  for(const id of ['field','ridge']) $(id).setAttribute('aria-pressed',rig.look.preset===id);
  $('team').textContent=team==='blue'?'蓝队':'红队';
  $('team').style.color=team==='blue'?'#80ccff':'#ff8c78';
  $('run').setAttribute('aria-pressed',run);
  $('gun').setAttribute('aria-pressed',gun);
  rig.weapon.visible=gun;
  if(!gun){
    run=false;
    $('stance').value='stand';
    $('run').setAttribute('aria-pressed',false);
  }
  $('angle').disabled=$('stance').disabled=!gun;
  for(const {hand,near} of rig.arms){
    if(gun && hand.parent!==rig.gun) {
      rig.gun.add(hand);
      hand.position.copy(hand.userData.grip);
    } else if(!gun && hand.parent===rig.gun){
      hand.userData.grip=hand.position.clone();
      rig.head.parent.add(hand);
    }
  }
  $('run').disabled=!gun||$('stance').value==='prone';
}
function spawn(){
  const previous=rig?.look;
  if(rig){scene.remove(rig.root);style.releaseTree(rig.root);}
  rig=createRig(style,{team,appearance:previous});
  scene.add(rig.root);
  refresh();
}
for(const preset of ['field','ridge']) $(preset).onclick=()=>{rig.setAppearance({preset});refresh();};
$('team').onclick=()=>{team=team==='blue'?'red':'blue';spawn();};
$('run').onclick=()=>{run=!run;refresh();};
$('flip').onclick=()=>{left=!left;};
$('gun').onclick=()=>{gun=!gun;refresh();};
$('stance').onchange=()=>{run=false;refresh();};
$('closeup').onclick=()=>{closeup=!closeup;refresh();};
$('reset').onclick=()=>{closeup=run=left=false;gun=true;$('angle').value=0;$('stance').value='stand';refresh();};
spawn();
let last=0;
renderer.setAnimationLoop(time=>{
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h) return;
  if(renderer.domElement.width!==Math.floor(w*renderer.getPixelRatio())||
     renderer.domElement.height!==Math.floor(h*renderer.getPixelRatio())) renderer.setSize(w,h,false);
  const a=gun?Number($('angle').value)*Math.PI/180:0;
  const stance=$('stance').value;
  rig.update({stance,aimAngle:left?Math.PI-a:a,vx:run?210:0},Math.min(.05,(time-last)/1000));
  last=time;
  if(!gun) {
    for(const {upper,lower,hand,near} of rig.arms){
      const x=near?-.062:.074,z=near?.206:-.206;
      upper.position.set(x,.14,z);
      lower.position.set(x,-.06,z);
      hand.position.set(x,-.249,z);
      upper.quaternion.identity();
      lower.quaternion.identity();
      upper.scale.y=lower.scale.y=1;
    }
  }
  // 依据姿势和瞄准角确定取景范围，忽略步态的周期摆动。
  const prone=stance==='prone';
  const reach=gun?Math.cos(a):0;
  const height=closeup ? Math.max(.53,.57*h/w) : Math.max(1.42,gun?1.25+Math.abs(Math.sin(a))*.86:0,
    (prone?1.39+.82*reach:.94+.75*reach)*h/w);
  camera.top=height/2; camera.bottom=-camera.top;
  camera.right=camera.top*w/h; camera.left=-camera.right;
  camera.position.x=(left?-1:1)*(prone?-.24+.38*reach:.28*reach);
  camera.position.y=(prone ? .05:.018)-Math.sin(a)*.19;
  if(closeup){
    camera.position.x=(left?-1:1)*rig.head.position.x;
    camera.position.y=rig.head.position.y+.008;
  }
  camera.updateProjectionMatrix();
  renderer.render(scene,camera);
});
