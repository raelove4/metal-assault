// 每天的槽位数由 progressionConfig.js 的 missionSlots 控制。
// 任务实例生成时保存目标、奖励快照。后续改表只影响新抽取的任务。
export const DAILY={
 rerolls:1,vehicleLimit:1,activity:20,
 modes:['tdm','arms_race','hardpoint','elimination','solo','联合战场','纯载具'],
 vehicles:['联合战场','纯载具'],
 queues:{match:1,bot:1,pve:0},
 // 人机日上限按有效对局数计，null 表示不限。时长、退出和挂机使用战报字段。
 maxBotMatches:null,minSeconds:0,countQuit:false,countIdle:false,humanKillsOnly:false
};
export const DAILY_POOL=[
 // 优先填入两项通用出勤目标；其余按权重抽取，不重复。
 ['first','每日出击','完成 {target} 场有效对局',1,60,60,1,'fixed'],
 ['matches','战场常客','完成 {target} 场有效对局',3,100,120,1,'fixed'],
 ['kills','火力压制','累计击杀 {target} 名敌人',15,120,150,3],
 ['assists','协同作战','累计完成 {target} 次助攻',5,120,150,3],
 ['wins','战术胜利','赢得 {target} 场对局',1,150,180,3],
 ['headshots','精准射击','累计爆头击杀 {target} 名敌人',3,160,200,2],
 ['throwKills','战术专家','用投掷物击杀 {target} 人',2,150,180,2],
 ['blast','爆破专家','爆炸物累计击杀 {target} 人',2,150,180,2],
 ['melee','近身搏杀','使用近战武器击杀 {target} 人',1,180,220,1],
 ['vehicleMatches','联合作战','完成 {target} 场载具战',2,120,150,1,'vehicle'],
 ['vehicleKills','装甲突击','使用载具击杀 {target} 人',5,150,180,1,'vehicle'],
 ['vehicleDamage','钢铁洪流','使用载具造成 {target} 伤害',1500,150,180,1,'vehicle'],
 ['airKills','空中优势','使用直升机击杀 {target} 人',3,160,200,1,'vehicle'],
 ['destroyed','反装甲专家','摧毁 {target} 辆敌方载具',2,160,200,1,'vehicle'],
 ['healing','战地保障','用救护车治疗友军 {target} 点',300,150,180,1,'vehicle']
].map(([type,title,desc,target,xp,credits,weight,group='common'])=>({type,title,desc,target,xp,credits,weight,group}));
