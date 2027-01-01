import {isMelee} from '../config/melee.js';
// 每场一份，跨回合保留。只消费已确认归属自己的击杀，不参与发奖。
export function newHighlights(){
  return {heads:0,blasts:0,knives:0,revenge:0,multi:0,streak:0,weapons:new Map(),
    leader:null,flashes:[],ribbon:null,endAge:0,reportDelay:0};
}
export function creditKill(h,player,name,revenge,{source,headshot,victim}={}){
  const knife=isMelee(source?.id),blast=source?.blast;
  if(headshot)h.heads++;
  if(blast)h.blasts++;
  if(knife)h.knives++;
  if(revenge)h.revenge++;
  h.multi=Math.max(h.multi,player.multiKill);
  h.streak=Math.max(h.streak,player.streak);
  if(source?.id){
    const count=(h.weapons.get(source.id)||0)+1;
    h.weapons.set(source.id,count);
    if(count>(h.leader?.count||0))h.leader={name:source.name,count};
  }
  const kind=knife?'近战':blast?'爆破':headshot?'爆头':'确认';
  const color=knife?'#75ffee':blast?'#ff9655':headshot?'#ffcd66':'#85d6ff';
  const tags=[];
  if(revenge)tags.push('复仇');
  if(player.multiKill>1)tags.push(player.multiKill+' 连杀');
  if(player.streak>=3)tags.push('连续存活 '+player.streak+' 杀');
  if(!tags.length&&source?.short)tags.push(source.short);
  h.ribbon={kind,color,name,detail:tags.join('   /   '),age:0};
  if(Number.isFinite(victim?.cx)&&Number.isFinite(victim.cy)){
    h.flashes.push({x:victim.cx,y:victim.cy,color,age:0});
    if(h.flashes.length>6)h.flashes.shift();
  }
}
export function tickHighlights(h,dt,ended){
  if(!h)return;
  if(ended){
    if(h.endAge===0&&h.ribbon)h.reportDelay=Math.max(0,.48-h.ribbon.age);
    h.endAge=Math.min(1,h.endAge+dt);
  }
  if(h.ribbon&&(h.ribbon.age+=dt)>1.65)h.ribbon=null;
  for(let i=h.flashes.length-1;i>=0;i--)if((h.flashes[i].age+=dt)>=.38)h.flashes.splice(i,1);
}
