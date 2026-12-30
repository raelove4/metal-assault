// 阶段表从 initialStage 起连续编号。时间区间与武器池共用同一行。
const stage = (name, weaponPool, killsRequired = 3) => ({
  name, weaponPool, killsRequired, randomAttachments: false, attachmentCount: 0
});

export const ARMS_RACE = {
  initialStage: 1,
  timeDivision: 'equal',
  maxStageKillsRequired: 5,
  stages: [
    stage('轻装出击', ['deagle','g18']),
    stage('近距离突击', ['mp5','vector','m870']),
    stage('标准步兵', ['m4a1','akm','mp5']),
    stage('专业作战', ['akm','vector','svd','m870']),
    stage('重火力支援', ['lmg','awp','svd','akm']),
    stage('精锐军备', ['m4a1','akm','vector','lmg','awp','svd'])
  ]
};
