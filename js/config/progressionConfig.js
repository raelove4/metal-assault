import {optics} from './collection.js';
// Task11：成长与经济数值。浏览器、账号服务共用，不依赖 DOM，不接入 F8。
// 修改源码后同步更新前后端。已有余额、解锁和已生成任务不重算。
// 等级、经验阈值为正整数；奖励、价格、等级增量、历史条数为非负整数。
export const PROGRESSION_CONFIG = {
  starting: { level: 1, xp: 0, credits: 150 },
  leveling: { firstLevelXp: 200, xpStep: 120, creditsPerLevel: 100 },
  settlement: {
    xp: { win: 120, draw: 80, loss: 60, kill: 25, assist: 10, headshot: 15 },
    credits: { win: 120, draw: 80, loss: 50, kill: 20, assist: 8 }
  },
  missionSlots: 6,       // 初始并行任务数；不多于不同任务类型数
  matchHistoryLimit: 25  // 本地与云端保留相同数量的最近战绩
};

export const DEFAULT_UNLOCKED_WEAPONS = ['m4a1', 'deagle', 'knife'];

// 配件解锁门槛仍随单武器配件定义保存在 weapons.js；不创建第二份表。
export const WEAPON_COSTS = {
  m4a1: 0,
  deagle: 0,
  knife: 0,
  lmg: 0, // Task10 未单列价格，实际一直免费。
  g18: 200,
  mp5: 250,
  m870: 350,
  akm: 350,
  vector: 400,
  svd: 450,
  awp: 500,
  rpg: 650
};

export const COSMETICS_DB = {
  tracers: [
    { id: 'default', name: '原厂弹道',   cost: 0,   color: null,      desc: '武器默认曳光颜色' },
    { id: 'cyber',   name: '激光赛博蓝', cost: 180, color: '#38bdf8', desc: '高能亮蓝曳光弹道' },
    { id: 'emerald', name: '翡翠脉冲绿', cost: 220, color: '#34d399', desc: '战术夜视荧光绿弹道' },
    { id: 'neon',    name: '霓虹幻紫',   cost: 260, color: '#c084fc', desc: '紫色等离子曳光轨迹' },
    { id: 'crimson', name: '烈焰猩红',   cost: 300, color: '#fb7185', desc: '炙热赤红高危曳光' },
    { id: 'gold',    name: '黄金荣耀',   cost: 450, color: '#facc15', desc: '尊享鎏金曳光特效' }
  ],
  visors: [
    { id: 'default', name: '标准护目镜', cost: 0,   color: null,      desc: '默认蓝队战术镜片' },
    { id: 'cyan',    name: '赛博青光',   cost: 150, color: '#22d3ee', desc: '高亮发光赛博目镜' },
    { id: 'crimson', name: '猩红扫描仪', cost: 200, color: '#f43f5e', desc: '红色热成像发光目镜' },
    { id: 'violet',  name: '幻紫夜视仪', cost: 250, color: '#a855f7', desc: '紫色特战发光目镜' },
    { id: 'gold',    name: '耀金指挥官', cost: 320, color: '#fbbf24', desc: '金色发光精英目镜' }
  ]
};

for(const type of Object.keys(optics))for(const [id,name,cost,color,tail] of optics[type]){
 COSMETICS_DB[type].push({id,name,cost,color,tail,desc:'军需商店专属外观'});
}

export const MISSION_POOL = [
  { type: 'kills',     title: '火力压制', desc: '累计击杀 {target} 名敌人',       target: 6,  xp: 120, credits: 150 },
  { type: 'headshots', title: '精准点射', desc: '累计爆头击杀 {target} 名敌人',   target: 2,  xp: 160, credits: 200 },
  { type: 'wins',      title: '战术胜利', desc: '赢得 {target} 场对局胜利',       target: 1,  xp: 150, credits: 180 },
  { type: 'blast',     title: '爆破专家', desc: '用手雷/油桶/RPG 击杀 {target} 人', target: 2, xp: 150, credits: 180 },
  { type: 'melee',     title: '近身搏杀', desc: '用战术匕首击杀 {target} 名敌人', target: 1,  xp: 180, credits: 220 }
];
