// 正式地图在 M-02B 接入。规则只在模式初始化时读取，房间不能覆盖服务端配置。
export const HARDPOINT = {
  teamSize:5, timeLimitSec:300, targetScore:150,
  rotationSec:60, previewSec:10, pointIntervalMs:1000,
  overtime:{limitSec:60, graceMs:2000},
  pickupRpg:false
};

export function validateHardpoint(c) {
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  if(![c?.teamSize,c?.timeLimitSec,c?.targetScore,c?.rotationSec,c?.pointIntervalMs,
       c?.overtime?.limitSec].every(positive) ||
     !Number.isSafeInteger(c.previewSec)||c.previewSec<0||c.previewSec>=c.rotationSec||
     !Number.isSafeInteger(c.overtime.graceMs)||c.overtime.graceMs<0||
     c.overtime.graceMs>=c.overtime.limitSec*1000||typeof c.pickupRpg!=='boolean'||
     !Number.isSafeInteger((c.timeLimitSec+c.overtime.limitSec)*1000)||
     !Number.isSafeInteger(c.targetScore*c.pointIntervalMs)||
     !Number.isSafeInteger(c.teamSize*2)||!Number.isSafeInteger(c.rotationSec*1000))
    throw Error('热点比赛配置无效');
  return c;
}
validateHardpoint(HARDPOINT);
// 分差下限降序，概率为百分数。仅作用于尚有左右镜像分支的中间轮。
export const HOT_BALANCE=[{gap:60,percent:70},{gap:40,percent:65},{gap:20,percent:58}];

// 个人贡献不参与团队计分。夺取的两个整数池分别分配。
export const HOT_CREDIT=Object.freeze({
  stableMs:2000,syncMs:1000,otKillMs:1000,control:2,contest:1,capture:10,kill:5,assist:2,target:5,
  controlStep:5,controlXp:2,contestStep:10,contestXp:1,captureXp:3,cap:40
});
for(const [k,v] of Object.entries(HOT_CREDIT)){
  if(!Number.isSafeInteger(v)||v<(['stableMs','syncMs','controlStep','contestStep'].includes(k)?1:0))
    throw Error('热点贡献参数无效 '+k);
}
export function hotXp(r){
  const c=HOT_CREDIT;
  return Math.min(c.cap,Math.floor(r.controlMs/(1000*c.controlStep))*c.controlXp+
    Math.floor(r.contestMs/(1000*c.contestStep))*c.contestXp+r.captureXp);
}
