import * as T from 'three';
import {StylePipeline} from './stylePipeline.js';
import {createRig} from './assets/fighterFactory.js';

// 大厅与衣柜复用同一个画布。仅外观、视角和尺寸变化时绘制。
export function makeLobbyModel(canvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  const scene=new T.Scene(),style=new StylePipeline();
  const key=new T.DirectionalLight(0xfff8ea,2);
  key.position.set(4,8,5);
  scene.add(key,new T.HemisphereLight(0xffffff,0xe4e9ff,1.7));
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,12);
  // 复用角色渲染器与枪体网格，静态缩略图不额外创建 WebGL 上下文。
  const thumb=document.getElementById('kit-weapon');
  const display=new T.Scene();
  display.add(new T.HemisphereLight(0xffffff,0xdce7ff,2.7),key.clone());
  let rig,last,previousMesh;
  function drawWeapon(mesh){
    if(!thumb||!mesh||mesh===previousMesh)return;
    const ctx=thumb.getContext('2d');
    if(!ctx)return;
    const item=new T.Mesh(mesh.geometry,mesh.material);
    const bounds=new T.Box3().setFromObject(item);
    item.position.copy(bounds.getCenter(new T.Vector3())).negate();
    const size=bounds.getSize(new T.Vector3()),aspect=thumb.width/thumb.height;
    const dy=Math.max(size.y,size.x/aspect)*.54;
    const lens=new T.OrthographicCamera(-dy*aspect,dy*aspect,dy,-dy,.1,12);
    lens.position.z=6;
    display.add(item);
    try{
      renderer.setSize(thumb.width/2,thumb.height/2,false);
      renderer.render(display,lens);
      ctx.clearRect(0,0,thumb.width,thumb.height);
      ctx.drawImage(canvas,0,0,thumb.width,thumb.height);
      previousMesh=mesh;
    }finally{display.remove(item);}
  }
  return (appearance,{team,left,armed,zoom},tint,weapon)=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h||renderer.getContext().isContextLost())return;
    if(!rig||rig.team!==team){
      if(rig){scene.remove(rig.root);style.releaseTree(rig.root);rig=null;}
      rig=createRig(style,{team,appearance});
      scene.add(rig.root);
      for(const {hand} of rig.arms)hand.userData.grip=hand.position.clone();
    }else if(last!==appearance)rig.setAppearance(appearance);
    last=appearance;
    if(armed)for(const {hand} of rig.arms){
      if(hand.parent!==rig.gun)rig.gun.add(hand);
      hand.position.copy(hand.userData.grip);
    }
    rig.update({weapon,stance:'stand',aimAngle:left?Math.PI:0},0,tint);
    rig.weapon.visible=armed;
    drawWeapon(rig.weapon.children[0]);
    for(const {upper,lower,hand,near} of rig.arms){
      if(!armed){
        const x=near?-.062:.074,z=near ? .206:-.206;
        if(hand.parent!==rig.head.parent)rig.head.parent.add(hand);
        upper.position.set(x,.14,z);
        lower.position.set(x,-.06,z);
        hand.position.set(x,-.249,z);
        upper.quaternion.identity();
        lower.quaternion.identity();
        upper.scale.y=lower.scale.y=1;
      }
    }
    const end=rig.weapon.userData.profile.tip;
    const height=zoom?Math.max(.56,.56*h/w):Math.max(1.30,(armed?end+.64:.88)*h/w);
    camera.top=height/2;camera.bottom=-camera.top;
    camera.right=camera.top*w/h;camera.left=-camera.right;
    camera.position.set((left?-1:1)*(zoom ? .023 : armed ? (end-.34)*.5 : 0),zoom ? .38:.012,6);
    camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);
    renderer.render(scene,camera);
  };
}
