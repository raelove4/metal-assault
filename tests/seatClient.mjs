import assert from 'node:assert/strict';
export async function abandon(r){
 const request=(ack,type,data)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error(type+' timeout')),1800);
  r.onMessage(ack,d=>{clearTimeout(timer);resolve(d)});
  r.send(type,data);
 });
 const {matchId}=await request('seat_status','seat_status',{});
 assert(matchId);
 const ok=await request('abandon_result','abandon',{matchId});
 assert.equal(ok.ok,true);assert.equal(ok.matchId,matchId);
 await r.leave();
}
