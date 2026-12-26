import {damageText} from '../shared/damage.js';

// 单机和网络回执、旧房间血量差均使用这一个入口。每个目标独立错开同时出现的数字。
export function pushDamageFloat(list,target,loss,ap,head=false){
  if(!Number.isFinite(loss)||loss<0.05)return;
  const x=target.cx;
  let y=target.y-11;
  for(let i=list.length-1;i>=0;i--){
    const prev=list[i];
    if(prev.damageTarget!==target.id || Math.abs(prev.x-x)>46)continue;
    if(Math.abs(prev.y-y)<16)prev.y=y-16;
    y=prev.y;
  }
  list.push({damageTarget:target.id,x,y:target.y-11,vy:-55,
    text:damageText(loss,head),color:head?'#ff4d6d':ap>0?'#93c5fd':'#ffffff',life:.75});
}
