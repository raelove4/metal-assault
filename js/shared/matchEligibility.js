// 从服务端场景和最终离场状态派生，不接受客户端上传的资格开关。
export function eligibility(r){
 const training=!!(r.isPractice||r.training||r.tutorial||['practice','training','tutorial','drill'].includes(r.mode)||
   ['range_practice','drill'].includes(r.mapId));
 const custom=!!(r.custom||r.isCustomRoom||r.isPrivateRoom||r.mode==='custom'||['private','custom'].includes(r.queueType));
 const exit=r.result==='quit'||r.quit?'quit':r.result==='disconnect'||r.offline?'disconnect':null;
 const official=!training&&!custom&&!exit&&['match','bot'].includes(r.queueType);
 // 对手退出时胜者沿用个人表现防刷规则，不发常规胜利奖。
 const regular=official&&!r.forfeit;
 return {history:!training,custom,exit,stats:official,winRate:official,rank:official,coins:official,
  weapons:regular,missions:regular,activity:regular,achievements:regular,vehicles:official};
}
export function resultLabel(r){
 return ({quit:'脱战',disconnect:'断线',win:'胜利',loss:'失败',draw:'平局'})[eligibility(r).exit||r.result]||'—';
}
