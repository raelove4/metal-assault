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
