import {throws} from '../shared/tactical.js';
export function drawFields(c,zones){
 if(!zones?.length)return;
 c.save();
 for(const z of zones){
  const {x,y,r,age:t}=z,s=throws[z.kind];
  c.globalAlpha=Math.min(1,z.left*3);
  if(z.kind==='smoke'){
   const a=r*Math.min(1,.22+t*3);
   for(let i=0;i<12;i++){
    const phase=i*2.4+t*.24,d=i===0?0:a*.58;
    const px=x+Math.sin(phase)*d,py=y+Math.cos(phase)*d;
    const g=c.createRadialGradient(px,py,0,px,py,a*.71);
    g.addColorStop(0,i%2?'#718390':'#526573');g.addColorStop(.52,'#627685ec');g.addColorStop(1,'#8497a500');
    c.fillStyle=g;c.beginPath();c.arc(px,py,a*.71,0,7);c.fill();
   }
  }else if(z.kind==='fire'){
   c.fillStyle='#ff602442';c.strokeStyle='#ffa853';c.beginPath();c.ellipse(x,y,r,45,0,0,7);c.fill();c.stroke();
   for(let i=0;i<24;i++){
    const dx=(i/23*2-1)*r,base=y+17*Math.sin(i*13),h=(18+12*Math.sin(t*9+i))*Math.sqrt(1-(dx/r)**2);
    c.fillStyle=i%2?'#ff7229da':'#ffd56bc9';c.beginPath();c.moveTo(x+dx-6,base);c.quadraticCurveTo(x+dx-12,base-h*.5,x+dx+7*Math.sin(i+t*5),base-h);c.lineTo(x+dx+6,base);c.fill();
   }
  }else if(t<.36){
   c.globalAlpha=1-t/.36;c.strokeStyle=s.color;c.lineWidth=3;c.beginPath();c.arc(x,y,r*t/.36,0,7);c.stroke();
  }
 }
 c.restore();
}
export function tacticalOverlay(c,zones,p,w,h){
 if(!p||p.hp<=0||p.alive===false)return;
 let fade=0;
 for(const z of zones||[])if(z.kind==='flash'&&z.targets.includes(p.id))fade=Math.max(fade,z.left/throws.flash.duration);
 if(!fade&&!p.boost)return;
 c.save();
 if(fade){
  c.globalAlpha=.92*Math.sqrt(fade);c.fillStyle='#e1e5dd';c.fillRect(0,0,w,h);
  c.globalAlpha=1;c.fillStyle='#263649';c.textAlign='center';c.font='bold 18px sans-serif';c.fillText('视野受扰',w/2,h*.38);
 }
 if(p.boost>0&&!(p.car>=0)){
  c.fillStyle='#08202ded';c.fillRect(w/2-69,h-116,138,26);
  c.fillStyle='#74ebd5';c.textAlign='center';c.font='bold 14px sans-serif';c.fillText('强心针  '+p.boost.toFixed(1)+' s',w/2,h-98);
 }
 c.restore();
}
