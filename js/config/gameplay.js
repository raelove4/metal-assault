/**
 * 全局玩法、物理与战斗数值配置表（单一数据源）
 * 供 fighter.js / world.js / renderer.js 共同读取
 */
export const GAMEPLAY_CONFIG = {
  // ==================== 1. 手雷投掷与物理 ====================
  grenade: {
    vehicleDmgMult: 1.8,
    throwSpeed: 580,         // 基础投掷初速度 (px/s)
    liftVy: -280,            // 额外向上抬升初速度 (负值向上)
    inheritVx: 0.22,         // 继承角色水平移速比例
    gravityMult: 0.75,       // 重力倍率 (相对于 fighter.gravity)
    fuse: 1.65,              // 引信爆炸时长 (秒)
    cooldown: 0.8,           // 投掷冷却 (秒)
    bounceY: -0.45,          // 撞地/撞顶垂直反弹系数
    bounceFloorX: 0.72,      // 撞地水平摩擦保留系数
    bounceWallX: -0.55,      // 撞墙水平反弹系数
    explosionRadius: 120,    // 爆炸半径 (px)
    explosionDmg: 100,        // 中心最大伤害
    explosionKnockback: 280, // 爆炸击退力度
    startCount: 2,           // 初始携带数量
    maxCount: 3,             // 最大携带上限
    previewStepDt: 0.03     // 虚线抛物线模拟步长
  },

  // ==================== 2. 角色移动与身体参数 ====================
  fighter: {
    gravity: 1580,          // px/s²，角色和投掷物共用
    scopedMoveMult: 0.45,
    castingMoveMult: 0.35,
    ladderDropSec: 0.20,    // 向下爬梯时保持穿过单向平台
    platformDropSec: 0.22,  // 下蹲跳主动穿过单向平台
    width: 26,
    height: {
      stand: 46,
      crouch: 32,
      prone: 18
    },
    speed: {
      stand: 210,
      crouch: 115,
      prone: 55,
      ladderX: 110,
      ladderY: 150
    },
    jumpVy: -585,            // 正常跳跃初速度
    ladderJumpVy: -480,      // 爬梯跳离初速度
    maxFallSpeed: 920,       // 最大下落速度
    accel: {
      ground: 1850,          // 地面加速度
      air: 1050              // 空中加速度
    },
    roll: {
      duration: 0.25,        // 翻滚无敌时长 (秒)
      speed: 360             // 翻滚速度
    },
    stamina: {
      max: 100,
      regenPerSec: 15        // 每秒耐力恢复
    },
    maxHp: 100,
    respawnTime: 4.8,        // 阵亡重生等待时间 (秒)
    invulnTime: 1.2,         // 重生无敌时间 (秒)
    combatExitTime: 4.0      // 脱战计时 (秒)
  },

 // ==================== 3. 战斗伤害与判定 ====================
  combat: {
    // 相对身体顶部上移 rise 像素。站立和蹲伏沿用身体宽度。
    headBox: {
      stand: { rise: 12, height: 24 },
      crouch: { rise: 8, height: 20 },
      prone: { rise: 4, height: 16, width: 18, overhang: 4 }
    },
    selfBlastRatio: 0.35,    // 自身爆炸伤害倍率
    meleeApDmgMult: 1.5,     // 近战破甲倍率
    maxHeadshotMult: 3.5,
    maxApDmgMult: 3,
    bulletApAbsorbRatio: 0.15, // 护甲对弹药/近战的吸收比例
    blastApAbsorbRatio: 0.15,  // 护甲对爆炸伤害的吸收比例
    blastFalloffRatio: 0.25,   // 爆炸距离衰减系数（0.5 表示最边缘衰减 50%）
    maxBlastResist: 0.5,     // 爆炸抗性上限
    assistWindowMs: 6000,     // 助攻有效时间窗口 (毫秒)
    multiKillWindow: 4.5      // 连杀判定窗口 (秒)
  },

  // ==================== 4. 场景交互物件 ====================
  interactables: {
    door: {
      triggerDist: 82,       // 自动门感应距离 (px)
      holdTime: 1.15,        // 开启后保持时间 (秒)
      openSpeed: 4.2,        // 开门速度
      closeSpeed: 2.6        // 关门速度
    },
    barrel: {
      hp: 40,                // 油桶耐久
      respawnTime: 16,       // 油桶刷新时间 (秒)
      explosionRadius: 130,  // 油桶爆炸半径
      explosionDmg: 80,      // 油桶爆炸伤害
      explosionKnockback: 320
    },
    supply: {
      respawnTime: 14,       // 补给箱刷新时间 (秒)
      healHp: 55             // 拾取回复血量
    }
  },

  // ==================== 5. 战术道具效果 ====================
  gadgets: {
    stimHeal: 40,            // 急救针回血量
    armorPlateAp: 35,        // 护甲插板回复量
    sonarRadius: 650,        // 声呐脉冲侦测半径
    sonarDuration: 4.5       // 声呐显形时长 (秒)
  },

  // ==================== 6. 相机与对局节奏 ====================
  // 雷达近距离显示规则（非 F9 可调，两个雷达共用）
  radar: { nearbyEnemyDistance: 350, firingRevealSec: 2.2 },

  camera: {
    leadX: 0.34,             // 普通视野水平前瞻系数
    leadY: 0.22,             // 普通视野垂直前瞻系数
    scopedLeadX: 1.45,       // 开镜水平前瞻系数
    scopedLeadY: 0.65,       // 开镜垂直前瞻系数
    smooth: 8.5,             // 正常跟随平滑度
    scopedSmooth: 6.5        // 开镜跟随平滑度
  },

  match: {
    countdownSec: 3.0,       // 开局倒计时
    roundCountdownSec: 3.0,  // 歼灭回合倒计时
    roundEndDelaySec: 3.0    // 回合结束展示时长
  }
};