// id 是永久解锁键，发布后不得复用。title 为可穿戴称号，rare 只控制展示。
export const ACHIEVEMENTS=[
 ['deploy','生涯','初次出击','matches',1,'完成 1 场对战','新兵报到'],
 ['front','生涯','坚守前线','matches',30,'完成 30 场对战','前线老兵'],
 ['century','生涯','百战不退','matches',100,'完成 100 场对战','百战先锋',true],
 ['victory','生涯','胜利号角','wins',10,'累计获胜 10 场','破阵者'],
 ['ace','生涯','决胜时刻','onlineWins',50,'在线匹配获胜 50 场','常胜王牌',true],
 ['first','战斗','首个战果','kills',1,'累计击杀 1 人','突击手'],
 ['line','战斗','突破封锁','kills',100,'累计击杀 100 人','火力尖兵'],
 ['elite','战斗','千人斩','kills',1000,'累计击杀 1000 人','战场传奇',true],
 ['aim','战斗','精确射击','headshots',20,'累计爆头击杀 20 人','神射手'],
 ['close_quarters','战斗','短兵相接','meleeKills',10,'累计使用近战武器击杀 10 人','近战专家'],
 ['cover','战斗','交叉掩护','assists',50,'累计助攻 50 次','最佳拍档'],
 ['squad','战斗','无间协作','assists',300,'累计助攻 300 次','战术核心',true],
 ['crew','载具','装甲出击','vehicleKills',10,'使用载具击杀 10 人','装甲先锋'],
 ['hunter','载具','重装猎手','destroyed',10,'载具战中摧毁 10 辆敌方载具','钢铁猎手'],
 ['pilot','载具','制空权','airKills',50,'驾驶或搭乘直升机击杀 50 人','长空王牌',true],
 ['rescue','载具','火线救援','healing',1000,'使用救护车累计治疗 1000 点','战地天使',true]
].map(([id,group,name,stat,target,desc,title,rare=false])=>({id,group,name,stat,target,desc,title,rare}));
