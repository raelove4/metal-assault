import {vehicles} from '../config/vehicles.js';
// 世界投影与鼠标反算共享稳定镜头。冲击只偏移画面，不参与输入。
const bound=(x,max)=>Math.min(max,Math.max(0,x));
export function view(){
 let center,lead=0,look=0;
 return {
  left:0,z:1,top:0,width:1440,
  step(p,v,mx,dt,mapWidth){
   if(this.focus!==p.id){this.focus=p.id;center=undefined;lead=look=0}
   const target=v?(v.type==='gun'?.84:['apache','hawk'].includes(v.type)?.86:.91):1;
   const mix=1-Math.exp(-dt*6);
   this.z+=(target-this.z)*(v?mix:1-Math.exp(-dt*16));
   if(Math.abs(target-this.z)<.0005)this.z=target;
   this.width=1440/this.z;
   this.top=405*(1-this.z);
   lead+=(Math.sign(v?.vx||0)*Math.min(165,Math.max(0,Math.abs(v?.vx||0)-45)*.7)-lead)*mix;
   const half=this.width/2;
   if(!v){
    // 只过滤鼠标前视，步行位移与角色同帧。回到 1:1 后使用整像素投影。
    look+=((mx-720)*.18-look)*(1-Math.exp(-dt*24));
    lead=0;
    const left=p.x+look-half;
    this.left=bound(this.z===1?Math.round(left):left,mapWidth-this.width);
    center=this.left+half;
    return;
   }
   const pan=v.type==='gun'?Math.min(1,Math.max(-1,(mx-720)/720))*vehicles.gun.previewDistance:(mx-720)*.29/this.z;
   const goal=half+bound(p.x+pan+lead-half,mapWidth-this.width);
   center=center==null?goal:center+(goal-center)*(1-Math.exp(-dt*8));
   this.left=bound(center-half,mapWidth-this.width);
   center=this.left+half;
  },
  aim(input,x,y){input.x=this.left+x/this.z;input.y=(y-this.top)/this.z},
  x(world){return (world-this.left)*this.z},
  y(world){return this.top+world*this.z}
 };
}
