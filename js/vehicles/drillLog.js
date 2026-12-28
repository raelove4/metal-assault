// 只记录输入，服务端逐步重建训练场。连续相同输入按帧数合并。
const buttons=['a','d','w','s','fire','alt','brake','use','seat','flare','jump','frag','reload','roll','gadget','throwing','melee'];
export const maxTicks=18000;
export function record(log,u){
 const bits=buttons.reduce((n,k,i)=>n|(u[k]?1<<i:0),0),prev=log.at(-1);
 if(prev&&prev[1]===bits&&prev[2]===u.x&&prev[3]===u.y&&prev[4]===(u.slot||''))prev[0]++;
 else log.push([1,bits,u.x,u.y,u.slot||'']);
}
export function unpack([,bits,x,y,slot]){
 const u={x,y,slot};
 buttons.forEach((k,i)=>u[k]=!!(bits&(1<<i)));return u;
}
