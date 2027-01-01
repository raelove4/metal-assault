// 均为秒。原页面重试包含在总时限内。短暂握手不延长同一次中断。
export const recoveryPolicy={
 auto:10,stable:5,ticket:8,
 waiting:15,assembly:15,lobbyOffline:60,sweep:5,
 hold:{tdm:60,elimination:60,solo:20,arms_race:60,hardpoint:60,armor:60,combined:60,bot:60,custom:60}
};
export function scenario(r){
 const mode=r.game?(r.game.map.only?'armor':'combined'):r.state.modeId;
 if(r.botMatch||r.batch?.ai)return 'bot';
 if(r.custom||r.state?.isPrivate)return 'custom';
 return mode;
}
export const holdSeconds=r=>recoveryPolicy.hold[scenario(r)]??60;
export const abandonWarning='确定放弃本局并返回大厅？将立即释放席位，无法再返回。本局记录为「脱战」，不发放成长奖励，不计入正式胜率。';

export function wireExit(room){
 room.onMessage?.('abandon_result',d=>room.exitReply?.(d));
}
export async function requestExit(room){
 if(!room||room.abandoned||room.receivedResult||['waiting','ended'].includes(room.state?.matchState))return true;
 if(room.exitReply)return false;
 if(!room.receiptId||room.connection?.isOpen===false){alert('连接尚未就绪，请稍后重试或在大厅处理原对局。');return false}
 if(!confirm(abandonWarning))return false;
 return new Promise(resolve=>{
  const timer=setTimeout(()=>room.exitReply?.(null),3500);
  room.exitReply=d=>{
   clearTimeout(timer);delete room.exitReply;
   room.abandoned=!!d?.ok&&d.matchId===room.receiptId;
   if(!room.abandoned&&!room.receivedResult)alert('未收到放弃确认，请核对当前对局状态。');
   resolve(room.abandoned);
  };
  try{room.send('abandon',{matchId:room.receiptId})}catch{room.exitReply(null)}
 });
}
export async function reclaim(client,plan){
 const room=await client.reconnect(plan.rejoin);
 if(room.roomId!==plan.room||room.sessionId!==plan.sid){room.leave();throw Error('原席位已失效')}
 room.returning=!plan.waiting;room.receiptId=plan.waiting?null:plan.matchId;
 return room;
}
