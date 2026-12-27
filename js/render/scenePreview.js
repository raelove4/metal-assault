import * as THREE from 'three';
import { MAPS_DB } from '../config/maps.js';
import { VISUAL_CONFIG } from '../config/visualConfig.js';
import { sceneCatalog, buildSceneModule } from './assets/sceneModules.js';
import { buildStaticScene, buildGate, positionGate } from './mapDecorator.js';
import { renderConfig } from './renderConfig.js';
import { LightingRig } from './lightingRig.js';
import { StylePipeline } from './stylePipeline.js';

const $=id=>document.getElementById(id);
const stage=$('stage'),S=VISUAL_CONFIG.renderer.worldScale;
const scene=new THREE.Scene(),group=new THREE.Group();
const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,200);
let renderer;
try { renderer=new THREE.WebGLRenderer({antialias:true}); }
catch(e){stage.textContent='无法启动 WebGL，请启用硬件加速后重试。';throw e;}
renderer.setPixelRatio(Math.min(2,devicePixelRatio));
renderer.shadowMap.enabled=renderConfig.get('shadowsEnabled');
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
stage.append(renderer.domElement);
scene.add(group);
const light=new LightingRig(scene),style=new StylePipeline();
let kind='prop_mil_truck',map,panX=0,panY=0,doors=[],scale;
for(const m of Object.values(MAPS_DB)) $('map').add(new Option(m.name,m.id));
$('map').value='maginot_s';
$('wear').checked=renderConfig.get('weathering');
$('wear').onchange=()=>{renderConfig.set('weathering',$('wear').checked);draw()};
$('shade').value=renderConfig.get('shading');
const entries={map:{name:'地图总览'},...sceneCatalog};
Object.entries(entries).forEach(([key,entry],i)=>{
  const b=document.createElement('button');
  b.innerHTML='<span>'+String(i).padStart(2,'0')+'</span>'+entry.name;
  b.dataset.key=key;
  b.onclick=()=>{kind=key;rebuild()};
  document.querySelector('aside').append(b);
});
function draw(dx=0,dy=0){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return;
  const overview=kind==='map',spec=sceneCatalog[kind];
  const width=overview?map.width:spec.defaultW+32,height=overview?map.height:spec.defaultH+20;
  scale=Math.min(w/width,h/height)*$('zoom').value/100*(overview ? .98 : .76);
  camera.right=w*S/(2*scale);camera.left=-camera.right;
  camera.top=h*S/(2*scale);camera.bottom=-camera.top;
  const cx=overview?(map.width/2+panX)*S:0,cy=overview?-(map.height/2+panY)*S:0;
  camera.position.set(cx+dx*S/scale,cy+dy*S/scale,50);
  camera.updateProjectionMatrix();
  light.updateCameraFollow(cx,cy);
  for(const [mesh,d] of doors)positionGate(mesh,{...d,openAmount:$('gate').value/100});
  renderer.render(scene,camera);
}
function reset(){
  panX=panY=0;
  group.rotation.set(kind==='map'?0:.14,kind==='map'?0:-.21,0);
  $('zoom').value=100;$('gate').value=0;
  draw();
}
function rebuild(){
  for(const b of document.querySelectorAll('aside button')) b.classList.toggle('active',b.dataset.key===kind);
  style.releaseTree(group);group.clear();doors=[];
  map=MAPS_DB[$('map').value];
  renderConfig.set('lightingPreset',$('time').value);
  const tod=light.resolveTimeOfDay(map);
  light.apply(kind==='map'?map:{...map,lights:[],theme:'indoor'});
  if(kind==='map'){
    buildStaticScene(group,map,style,tod);
    for(const d of map.doors||[]){
      const mesh=buildGate(style,d,map,tod);
      group.add(mesh);doors.push([mesh,d]);
    }
    let count=0;
    group.traverse(o=>{if(o.userData.sceneModule)count++});
    $('info').textContent=map.width+' × '+map.height+' px  ·  '+count+' 个模块实例';
  }else{
    scene.background=new THREE.Color(0x192734);
    const {defaultW:w,defaultH:h,name}=sceneCatalog[kind];
    const part=buildSceneModule(style,kind,{mapId:map.id,tod});
    group.add(part);
    if(kind==='door')doors.push([part,{x:-w/2,y:-h/2,w,h}]);
    $('info').textContent=name+'  ·  '+w+' × '+h+' px';
  }
  $('gate').disabled=!doors.length;
  reset();
}
$('zoom').oninput=$('gate').oninput=()=>draw();
$('shake').onclick=()=>{
  $('shake').disabled=true;
  let i=0;
  const frames=[[3,-2],[-3,3],[2,2],[-1,-3],[3,1],[-2,0],[1,1],[0,0]];
  function step(){
    draw(...frames[i++]);
    if(i<frames.length)requestAnimationFrame(step);
    else $('shake').disabled=false;
  }
  requestAnimationFrame(step);
};
$('reset').onclick=reset;
$('shade').onchange=()=>{renderConfig.set('shading',$('shade').value);draw()};
$('map').onchange=$('time').onchange=rebuild;
stage.onpointerdown=e=>stage.setPointerCapture(e.pointerId);
stage.onpointermove=e=>{
  if(!stage.hasPointerCapture(e.pointerId))return;
  if(kind==='map'){panX-=e.movementX/scale;panY-=e.movementY/scale}
  else {group.rotation.y+=e.movementX*.01;group.rotation.x+=e.movementY*.01}
  draw();
};
stage.onwheel=e=>{e.preventDefault();$('zoom').value=Number($('zoom').value)-Math.sign(e.deltaY)*10;draw()};
function resize(){renderer.setSize(stage.clientWidth,stage.clientHeight,false);draw()}
rebuild();resize();new ResizeObserver(resize).observe(stage);
