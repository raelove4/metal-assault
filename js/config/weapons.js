export const ATTACHMENT_SLOTS = [
  { key: 'muzzle',      label: '枪口 (Muzzle)',       active: true },
  { key: 'underbarrel', label: '下挂/握把 (Grip)',    active: true },
  { key: 'magazine',    label: '弹匣 (Magazine)',     active: true },
  { key: 'ammo',        label: '弹药 (Ammo)',         active: true },
  { key: 'optic',       label: '瞄具 (Optic)',        active: false },
  { key: 'barrel',      label: '枪管 (Barrel)',       active: false },
  { key: 'stock',       label: '枪托 (Stock)',        active: false }
];

// 每把武器完全独立的配件池与解锁条件（互不通用）
// unlock 支持任意组合：{ kills: 击杀数, headshots: 爆头数, wins: 携带胜场 }，不写则默认解锁
function fieldKit(muzzle,grip,mag,ammo){
  const slot=(name,options)=>[{id:'none',name,desc:'无加成',mods:{}},...options];
  return {muzzle:slot('原厂枪口',muzzle),underbarrel:slot('标准护木',grip),
    magazine:slot('标准弹匣',mag),ammo:slot('标准弹药',ammo)};
}
export const WEAPON_ATTACHMENTS_DB = {
  akm:fieldKit(
    [{id:'comp',name:'斜切制退器',desc:'后坐力 −22% / 连射扩散 −12%',mods:{recoilMult:.78,bloomMult:.88},unlock:{kills:3}}],
    [{id:'grip',name:'突击握把',desc:'连射扩散 −25% / 移速 −4%',mods:{bloomMult:.75,moveMult:.96},unlock:{wins:1}}],
    [{id:'fast_mag',name:'快拔弹匣',desc:'换弹 −22% / 弹容 −10%',mods:{reloadMult:.78,magMult:.9},unlock:{kills:6}}],
    [{id:'ap_rounds',name:'钢芯弹',desc:'破甲 ×1.8 / 后坐力 +15%',mods:{apDmgMult:1.8,recoilMult:1.15},unlock:{headshots:4}}]),
  vector:fieldKit(
    [{id:'suppressor',name:'紧凑消音管',desc:'开火不露雷达 / 伤害 −8%',mods:{silentRadar:true,dmgMult:.92},unlock:{kills:5}}],
    [{id:'laser',name:'近战激光',desc:'激光指示 / 基础散布 −24%',mods:{hasLaser:true,spreadMult:.76},unlock:{kills:3}}],
    [{id:'ext_mag',name:'长直弹匣',desc:'弹容 +50% / 换弹 +25%',mods:{magMult:1.5,reloadMult:1.25},unlock:{wins:2}}],
    [{id:'ap_rounds',name:'轻型破甲弹',desc:'破甲 ×1.6 / 射程 −10%',mods:{apDmgMult:1.6,rangeMult:.9},unlock:{headshots:4}}]),
  svd:fieldKit(
    [{id:'suppressor',name:'精确消音器',desc:'开火不露雷达 / 伤害 −10%',mods:{silentRadar:true,dmgMult:.9},unlock:{headshots:3}},
     {id:'comp',name:'重型制退器',desc:'后坐力 −25% / 移速 −3%',mods:{recoilMult:.75,moveMult:.97},unlock:{kills:3}}],
    [{id:'grip',name:'稳定握把',desc:'基础散布 −20% / 连射扩散 −20%',mods:{spreadMult:.8,bloomMult:.8},unlock:{wins:1}}],
    [{id:'fast_mag',name:'快拔短匣',desc:'换弹 −25% / 弹容 −20%',mods:{reloadMult:.75,magMult:.8},unlock:{kills:6}}],
    [{id:'ap_rounds',name:'精确穿甲弹',desc:'破甲 ×2 / 后坐力 +20%',mods:{apDmgMult:2,recoilMult:1.2},unlock:{headshots:5}}]),
  m4a1: {
    muzzle: [
      { id: 'none',       name: '原厂枪口',   desc: '无加成', mods: {} },
      { id: 'comp',       name: '制退器',     desc: '连射扩散-20% / 后坐力-15%', mods: { bloomMult: 0.8, recoilMult: 0.85 }, unlock: { kills: 3 } },
      { id: 'suppressor', name: '战术消音器', desc: '开火不露雷达 / 伤害-10%',   mods: { dmgMult: 0.9, silentRadar: true },  unlock: { headshots: 3 } }
    ],
    underbarrel: [
      { id: 'none',  name: '标准护木', desc: '无加成', mods: {} },
      { id: 'laser', name: '战术激光', desc: '开启激光瞄准 / 腰射精准+20% / 移速+3%', mods: { spreadMult: 0.8, moveMult: 1.03, hasLaser: true }, unlock: { kills: 10 } },
      { id: 'grip',  name: '垂直握把', desc: '基础散布-25% 连射稳 / 移速-3%', mods: { spreadMult: 0.75, bloomMult: 0.78, moveMult: 0.97 }, unlock: { wins: 1 } }
    ],
    magazine: [
      { id: 'none',     name: '标准弹匣', desc: '均衡换弹', mods: {} },
      { id: 'fast_mag', name: '快拔弹匣', desc: '换弹-25% / 弹容-15%', mods: { magMult: 0.85, reloadMult: 0.75 }, unlock: { kills: 6 } },
      { id: 'ext_mag',  name: '扩容弹匣', desc: '弹容+40% / 换弹+20%', mods: { magMult: 1.4, reloadMult: 1.2 },   unlock: { wins: 2 } }
    ],
    ammo: [
      { id: 'none',      name: '标准弹药', desc: '常规弹头', mods: {} },
      { id: 'ap_rounds', name: '穿甲弹',   desc: '对护甲 AP 造成 2 倍破坏', mods: { apDmgMult: 2.0, recoilMult: 1.15 }, unlock: { headshots: 5, wins: 2 } }
    ]
  },

  mp5: {
    muzzle: [
      { id: 'none',       name: '原厂枪口',   desc: '无加成', mods: {} },
      { id: 'comp',       name: '微冲制退器', desc: '连射扩散-20% / 后坐力-15%', mods: { bloomMult: 0.8, recoilMult: 0.85 }, unlock: { kills: 3 } },
      { id: 'suppressor', name: '一体消音管', desc: '开火不露雷达 / 伤害-8%',    mods: { dmgMult: 0.92, silentRadar: true }, unlock: { kills: 6 } }
    ],
    underbarrel: [
      { id: 'none',  name: '标准护木', desc: '无加成', mods: {} },
      { id: 'laser', name: '近战激光', desc: '开启激光瞄准 / 腰射精准+25% / 移速+4%', mods: { spreadMult: 0.75, moveMult: 1.04, hasLaser: true }, unlock: { kills: 10 } }
    ],
    magazine: [
      { id: 'none',     name: '标准弹匣', desc: '均衡换弹', mods: {} },
      { id: 'fast_mag', name: '并联快拔', desc: '换弹-30% / 弹容-10%', mods: { magMult: 0.9, reloadMult: 0.7 },  unlock: { wins: 1 } },
      { id: 'ext_mag',  name: '加长弹匣', desc: '弹容+35% / 换弹+15%', mods: { magMult: 1.35, reloadMult: 1.15 }, unlock: { kills: 8 } }
    ],
    ammo: [
      { id: 'none',      name: '标准弹药', desc: '常规弹头', mods: {} },
      { id: 'ap_rounds', name: '破甲弹',   desc: '对护甲 AP 造成 1.8 倍破坏', mods: { apDmgMult: 1.8, recoilMult: 1.1 }, unlock: { headshots: 4 } }
    ]
  },

  m870: {
    muzzle: [
      { id: 'none', name: '原厂枪口', desc: '无加成', mods: {} },
      { id: 'comp', name: '收束器',   desc: '基础散布-18% / 后坐力-10%', mods: { spreadMult: 0.82, recoilMult: 0.9 }, unlock: { kills: 4 } }
    ],
    underbarrel: [
      { id: 'none',  name: '标准护木', desc: '无加成', mods: {} },
      { id: 'laser', name: '战术激光', desc: '开启激光瞄准 / 腰射精准+20% / 移速+3%', mods: { spreadMult: 0.8, moveMult: 1.03, hasLaser: true }, unlock: { kills: 7 } }
    ],
    magazine: [
      { id: 'none',    name: '标准弹仓', desc: '6发弹仓', mods: {} },
      { id: 'ext_mag', name: '加长弹仓', desc: '弹容+35% / 装填+15%', mods: { magMult: 1.35, reloadMult: 1.15 }, unlock: { wins: 1 } }
    ],
    ammo: [
      { id: 'none',      name: '标准鹿弹', desc: '常规霰弹', mods: {} },
      { id: 'ap_rounds', name: '重型独头弹', desc: '对护甲 AP 造成 2 倍破坏', mods: { apDmgMult: 2.0, recoilMult: 1.15 }, unlock: { kills: 8, wins: 1 } }
    ]
  },

  lmg: {
    muzzle: [
      { id: 'none', name: '原厂枪口', desc: '无加成', mods: {} },
      { id: 'comp', name: '重型制退器', desc: '连射扩散-25% / 后坐力-20%', mods: { bloomMult: 0.75, recoilMult: 0.8 }, unlock: { kills: 5 } }
    ],
    underbarrel: [
      { id: 'none', name: '标准护木', desc: '无加成', mods: {} },
      { id: 'grip', name: '重型握把', desc: '基础散布-25% / 连射稳', mods: { spreadMult: 0.75, bloomMult: 0.78, moveMult: 0.96 }, unlock: { kills: 6 } },
      { id: 'laser', name: '战术激光', desc: '开启激光瞄准 / 腰射精准+20% / 移速+3%', mods: { spreadMult: 0.8, moveMult: 1.03, hasLaser: true }, unlock: { kills: 10 } }
    ],
    magazine: [
      { id: 'none',     name: '标准弹链箱', desc: '60发弹箱', mods: {} },
      { id: 'fast_mag', name: '轻量化弹袋', desc: '换弹-25% / 弹容-20%', mods: { magMult: 0.8, reloadMult: 0.75 }, unlock: { wins: 1 } },
      { id: 'ext_mag',  name: '扩容弹链箱', desc: '弹容+40% / 换弹+20%', mods: { magMult: 1.4, reloadMult: 1.2 },  unlock: { wins: 2 } }
    ],
    ammo: [
      { id: 'none',      name: '标准弹药', desc: '常规弹头', mods: {} },
      { id: 'ap_rounds', name: '穿甲弹链', desc: '对护甲 AP 造成 2 倍破坏', mods: { apDmgMult: 2.0, recoilMult: 1.15 }, unlock: { kills: 10 } }
    ]
  },

  awp: {
    muzzle: [
      { id: 'none',       name: '原厂枪口',   desc: '无加成', mods: {} },
      { id: 'comp',       name: '狙击制退器', desc: '后坐力-25%', mods: { recoilMult: 0.75 }, unlock: { headshots: 2 } },
      { id: 'suppressor', name: '狙击消音器', desc: '开火不露雷达 / 伤害-8%', mods: { dmgMult: 0.92, silentRadar: true }, unlock: { headshots: 5 } }
    ],
    magazine: [
      { id: 'none',     name: '标准弹匣', desc: '5发弹匣', mods: {} },
      { id: 'fast_mag', name: '快拔弹匣', desc: '换弹-25%', mods: { reloadMult: 0.75 }, unlock: { kills: 5 } },
      { id: 'ext_mag',  name: '扩容弹匣', desc: '弹容+40% / 换弹+15%', mods: { magMult: 1.4, reloadMult: 1.15 }, unlock: { headshots: 4 } }
    ],
    ammo: [
      { id: 'none',      name: '标准弹药',   desc: '常规弹头', mods: {} },
      { id: 'ap_rounds', name: '重型穿甲弹', desc: '对护甲 AP 造成 2.5 倍破坏', mods: { apDmgMult: 2.5 }, unlock: { wins: 2 } }
    ]
  },

  rpg: {
    magazine: [
      { id: 'none',     name: '标准装填', desc: '常规装填速度', mods: {} },
      { id: 'fast_mag', name: '快速装填器', desc: '换弹-20%', mods: { reloadMult: 0.8 }, unlock: { kills: 5, wins: 1 } }
    ]
  },

  deagle: {
    muzzle: [
      { id: 'none', name: '原厂枪口', desc: '无加成', mods: {} },
      { id: 'comp', name: '手枪制退器', desc: '后坐力-20%', mods: { recoilMult: 0.8 }, unlock: { headshots: 2 } }
    ],
    magazine: [
      { id: 'none',    name: '标准弹匣', desc: '7发弹匣', mods: {} },
      { id: 'ext_mag', name: '扩容弹匣', desc: '弹容+30% / 换弹+15%', mods: { magMult: 1.3, reloadMult: 1.15 }, unlock: { kills: 5 } }
    ],
    ammo: [
      { id: 'none',      name: '标准弹药', desc: '常规弹头', mods: {} },
      { id: 'ap_rounds', name: '穿甲弹',   desc: '对护甲 AP 造成 2 倍破坏', mods: { apDmgMult: 2.0, recoilMult: 1.15 }, unlock: { headshots: 4 } }
    ]
  },

  g18: {
    muzzle: [
      { id: 'none',       name: '原厂枪口', desc: '无加成', mods: {} },
      { id: 'suppressor', name: '手枪消音器', desc: '开火不露雷达 / 伤害-10%', mods: { dmgMult: 0.9, silentRadar: true }, unlock: { kills: 4 } }
    ],
    magazine: [
      { id: 'none',    name: '标准弹匣', desc: '18发弹匣', mods: {} },
      { id: 'ext_mag', name: '加长弹匣', desc: '弹容+40% / 换弹+20%', mods: { magMult: 1.4, reloadMult: 1.2 }, unlock: { kills: 6 } }
    ]
  }
};

// 同系列弹药各枪独立解锁。仍占弹药槽，不能与穿甲弹叠加。
function addAmmo(ids,id,name,desc,mods,kills){
 for(const key of ids){
  const pool=WEAPON_ATTACHMENTS_DB[key];
  pool.ammo??=[{id:'none',name:'标准弹药',desc:'常规弹头',mods:{}}];
  pool.ammo.push({id,name,desc,mods:{...mods},unlock:{kills}});
 }
}
addAmmo(['m4a1','akm','lmg'],'breaker','破障弹','载具伤害系数 ×1.8 / 基础伤害 −8% / 后坐力 +12%',
 {vehicleMult:1.8,dmgMult:.92,recoilMult:1.12},8);
addAmmo(['mp5','vector','g18','deagle'],'compact','近战低压弹','连射扩散 −28% / 后坐力 −15% / 射程 −20%',
 {bloomMult:.72,recoilMult:.85,rangeMult:.8},5);
addAmmo(['m870','svd','awp'],'match_grade','精密弹','基础散布 −15% / 射程 +18% / 备弹 −20%',
 {spreadMult:.85,rangeMult:1.18,bulletLifeMult:1.18,reserveMult:.8},7);

export function getWeaponAttachments(weaponId, slotKey = null) {
  const pool = WEAPON_ATTACHMENTS_DB[weaponId] || {};
  if (slotKey) return pool[slotKey] || [];
  return pool;
}

export function findWeaponAttachment(weaponId, slotKey, attId) {
  return getWeaponAttachments(weaponId, slotKey).find(a => a.id === attId) || null;
}

export const WEAPONS_DB = {
  m4a1: {
    id: 'm4a1', slot: 'primary', vehicleDmgMult:1, name: 'M4A1 步枪', short: '步枪',
    dmg: 11, fireRate: 0.13, mag: 30, maxReserve: 60, maxRange: 600, bulletLife: 0.95, headshotMult: 1.3,
    reload: 1.5, speed: 1020,
    baseSpread: 0.015, bloomPerShot: 0.02, maxSpread: 0.15,
    pellets: 1, auto: true, knockback: 45, shake: 2.0, color: '#ffd166', recoil: 3.5, len: 30, moveMult: 1.0,
  },
  mp5: {
    id: 'mp5', slot: 'primary', vehicleDmgMult:1, name: 'MP5 冲锋枪', short: '冲锋枪',
    dmg: 8.5, fireRate: 0.085, mag: 32, maxReserve: 90, maxRange: 420, bulletLife: 0.75, headshotMult: 1.5,
    reload: 1.25, speed: 1150,
    baseSpread: 0.028, bloomPerShot: 0.018, maxSpread: 0.18,
    pellets: 1, auto: true, knockback: 30, shake: 1.5, color: '#a3e635', recoil: 2.5, len: 24, moveMult: 1.08,
  },
  m870: {
    id: 'm870', slot: 'primary', vehicleDmgMult:1, name: 'M870 散弹', short: '散弹',
    dmg: 10, fireRate: 0.78, mag: 6, maxReserve: 16, maxRange: 270, bulletLife: 0.38, headshotMult: 1.3,
    reload: 1.85, reloadType: 'shell', shellReload: 0.42, speed: 920,
    baseSpread: 0.14, bloomPerShot: 0.06, maxSpread: 0.28,
    pellets: 6, auto: false, knockback: 140, shake: 6.5, color: '#ff9f1c', recoil: 8, len: 28, moveMult: 0.98,
  },
  lmg: {
    id: 'lmg', slot: 'primary', vehicleDmgMult:1, name: 'M249 轻机枪', short: '机枪',
    dmg: 18, fireRate: 0.095, mag: 60, maxReserve: 120, maxRange: 550, bulletLife: 0.9, headshotMult: 1.4,
    reload: 3.1, speed: 1100,
    baseSpread: 0.045, bloomPerShot: 0.012, maxSpread: 0.16,
    pellets: 1, auto: true, knockback: 45, shake: 2.8, color: '#f59e0b', recoil: 5, len: 28, moveMult: 0.82,
  },
  awp: {
    id: 'awp', slot: 'primary', vehicleDmgMult:1, name: 'AWP 狙击', short: '狙击',
    dmg: 80, fireRate: 1.25, mag: 5, maxReserve: 10, maxRange: 1500, bulletLife: 1.5, headshotMult: 2.0,
    reload: 2.2, speed: 2050,
    baseSpread: 0.025, bloomPerShot: 0.08, maxSpread: 0.16,
    pellets: 1, auto: false, knockback: 200, shake: 9, color: '#4cc9f0', recoil: 11, len: 38,
    pierce: true, hasScope: true, moveMult: 0.92
  },
  rpg: {
    id: 'rpg', slot: 'primary', vehicleDmgMult:2, name: 'RPG 火箭筒', short: '火箭筒',
    dmg: 100, fireRate: 1.7, mag: 2, maxReserve: 4, maxRange: 1600, bulletLife: 2, headshotMult: 1.0,
    reload: 2.5, speed: 1500,
    baseSpread: 0.01, bloomPerShot: 0.04, maxSpread: 0.08,
    pellets: 1, auto: false, knockback: 280, shake: 12, color: '#ff4d6d', recoil: 12, len: 34,
    explosive: true, splashRadius: 95, moveMult: 0.85
  },
  akm: {
    id:'akm',slot:'primary',vehicleDmgMult:1,name:'AKM 突击步枪',short:'AKM',role:'中距重击 · 短点射',
    dmg:16,fireRate:.17,mag:30,maxReserve:60,maxRange:670,bulletLife:1,headshotMult:1.4,
    reload:1.85,speed:1060,baseSpread:.019,bloomPerShot:.032,maxSpread:.21,
    pellets:1,auto:true,knockback:56,shake:3,color:'#ff9949',recoil:5.6,len:32,moveMult:.97
  },
  vector: {
    id:'vector',slot:'primary',vehicleDmgMult:1,name:'Vector 冲锋枪',short:'Vector',role:'贴身突袭 · 高射速',
    dmg:6.5,fireRate:.06,mag:24,maxReserve:96,maxRange:340,bulletLife:.6,headshotMult:1.35,
    reload:1.4,speed:1120,baseSpread:.032,bloomPerShot:.014,maxSpread:.19,
    pellets:1,auto:true,knockback:21,shake:1.15,color:'#61ead7',recoil:1.9,len:23,moveMult:1.1
  },
  svd: {
    id:'svd',slot:'primary',vehicleDmgMult:1,name:'SVD 精确步枪',short:'SVD',role:'远距架点 · 半自动',
    dmg:38,fireRate:.48,mag:10,maxReserve:30,maxRange:1100,bulletLife:1,headshotMult:1.65,
    reload:2.05,speed:1760,baseSpread:.012,bloomPerShot:.065,maxSpread:.14,
    pellets:1,auto:false,knockback:95,shake:4.8,color:'#ffe6a3',recoil:7.5,len:37,moveMult:.94,hasScope:true
  },
  deagle: {
    id: 'deagle', slot: 'secondary', vehicleDmgMult:1, name: '沙漠之鹰', short: '沙鹰',
    dmg: 22, fireRate: 0.36, mag: 7, maxReserve: 20, maxRange: 480, bulletLife: 0.75, headshotMult: 1.5,
    reload: 1.2, speed: 950,
    baseSpread: 0.014, bloomPerShot: 0.045, maxSpread: 0.14,
    pellets: 1, auto: false, knockback: 85, shake: 4.5, color: '#e2e8f0', recoil: 6, len: 18, moveMult: 1.05
  },
  g18: {
    id: 'g18', slot: 'secondary', vehicleDmgMult:1, name: 'G18 连发手枪', short: 'G18',
    dmg: 7.5, fireRate: 0.095, mag: 18, maxReserve: 20, maxRange: 400, bulletLife: 0.725, headshotMult: 1.3,
    reload: 1.15, speed: 1000,
    baseSpread: 0.035, bloomPerShot: 0.022, maxSpread: 0.2,
    pellets: 1, auto: true, knockback: 25, shake: 1.4, color: '#cbd5e1', recoil: 2.5, len: 16, moveMult: 1.07
  },
  knife: {
    id: 'knife', slot: 'melee', name: '战术匕首', short: '战术刀',
    dmg: 45, fireRate: 0.42, mag: 0, maxReserve: 0, maxRange: 0, bulletLife: 0, headshotMult: 1.5,
    reload: 0, speed: 0,
    baseSpread: 0, bloomPerShot: 0, maxSpread: 0,
    pellets: 0, auto: false, knockback: 140, shake: 3, color: '#38bdf8', recoil: 0, len: 16,
    isMelee: true, meleeRange: 54, moveMult: 1.15
  }
};

export const ARMORS_DB = {
  light:    { id: 'light',    name: '轻型背心',   desc: 'AP 25 | 移速 +8%',          ap: 25, moveMult: 1.08, blastResist: 0 },
  standard: { id: 'standard', name: '标准防弹衣', desc: 'AP 50 | 均衡防护',          ap: 50, moveMult: 1.00, blastResist: 0.1 },
  heavy:    { id: 'heavy',    name: '重型防爆甲', desc: 'AP 80 | 抗爆25% 移速-12%',  ap: 80, moveMult: 0.88, blastResist: 0.25 }
};

export const DEFAULT_PRESETS = [
  {
    name: '配置 1 (突击)', primaryId: 'm4a1', primary2Id: 'mp5', secondaryId: 'deagle', armorId: 'standard', gadgetId: 'stim',
    attachments: { muzzle: 'comp', underbarrel: 'grip', magazine: 'none', ammo: 'none' },
    perks: { slot1: 'marathon', slot2: 'sleight_of_hand', slot3: 'quick_fix' }
  },
  {
    name: '配置 2 (潜行)', primaryId: 'mp5', primary2Id: 'm870', secondaryId: 'g18', armorId: 'light', gadgetId: 'sonar_pulse',
    attachments: { muzzle: 'suppressor', underbarrel: 'laser', magazine: 'fast_mag', ammo: 'none' },
    perks: { slot1: 'ghost', slot2: 'steady_aim', slot3: 'hardline' }
  },
  {
    name: '配置 3 (狙击)', primaryId: 'awp', primary2Id: 'mp5', secondaryId: 'g18', armorId: 'light', gadgetId: 'armor_plate',
    attachments: { muzzle: 'none', underbarrel: 'none', magazine: 'none', ammo: 'ap_rounds' },
    perks: { slot1: 'ghost', slot2: 'sleight_of_hand', slot3: 'quick_fix' }
  },
  {
    name: '配置 4 (破点)', primaryId: 'm870', primary2Id: 'm4a1', secondaryId: 'deagle', armorId: 'standard', gadgetId: 'stim',
    attachments: { muzzle: 'none', underbarrel: 'laser', magazine: 'ext_mag', ammo: 'none' },
    perks: { slot1: 'parkour', slot2: 'scavenger', slot3: 'flak_jacket' }
  },
  {
    name: '配置 5 (重装)', primaryId: 'rpg', primary2Id: 'm4a1', secondaryId: 'deagle', armorId: 'heavy', gadgetId: 'ammo_pack',
    attachments: { muzzle: 'none', underbarrel: 'none', magazine: 'none', ammo: 'none' },
    perks: { slot1: 'marathon', slot2: 'scavenger', slot3: 'flak_jacket' }
  }
];

// 只传递外观。消音器和激光继续复用原有联机字段。
export const PART_FLAGS=Object.freeze({comp:1,grip:2,fast_mag:4,ext_mag:8,ap_rounds:16,breaker:32,compact:64,match_grade:128});
export function computeWeaponStats(weaponId, attachmentIds = {}, gameMode = 'pvp', pveData = null, extraMods = null) {
  const base = WEAPONS_DB[weaponId];
  const res = {
    ...base,
    reloadType: base.reloadType || 'mag',
    soundMult: 1.0,
    apDmgMult: 1.0,
    silentRadar: false,
    visualParts: 0,
    hasLaser: false
  };

  let reserveMult = 1.0;
  let reserveAdd = 0;

  for (const slot of ATTACHMENT_SLOTS) {
    if (!slot.active) continue;
    const attId = attachmentIds[slot.key];
    const att = findWeaponAttachment(weaponId, slot.key, attId);
    if (!att || !att.mods) continue;
    const m = att.mods;
    res.visualParts |= PART_FLAGS[att.id] || 0;
    if (m.vehicleMult) res.vehicleDmgMult = (res.vehicleDmgMult ?? 1)*m.vehicleMult;
    if (m.dmgMult) res.dmg *= m.dmgMult;
    if (m.fireRateMult) res.fireRate *= m.fireRateMult;
    if (m.spreadMult) res.baseSpread *= m.spreadMult;
    if (m.bloomMult) res.bloomPerShot *= m.bloomMult;
    if (m.magMult) res.mag = Math.max(1, Math.round(res.mag * m.magMult));
    if (m.reloadMult) {
      res.reload *= m.reloadMult;
      if (res.shellReload) res.shellReload *= m.reloadMult;
    }
    if (m.soundMult) res.soundMult *= m.soundMult;
    if (m.apDmgMult) res.apDmgMult *= m.apDmgMult;
    if (m.moveMult) res.moveMult *= m.moveMult;
    if (m.recoilMult) res.recoil *= m.recoilMult;
    if (m.silentRadar) res.silentRadar = true;
    if (m.hasLaser) res.hasLaser = true;
    // 配件备弹/射程扩展接口
    if (m.reserveMult) reserveMult *= m.reserveMult;
    if (m.reserveAdd) reserveAdd += m.reserveAdd;
    if (m.rangeMult && res.maxRange) res.maxRange = Math.round(res.maxRange * m.rangeMult);
    if (m.bulletLifeMult && res.bulletLife) res.bulletLife *= m.bulletLifeMult;
  }

  if (gameMode === 'pve' && pveData) {
    res.dmg *= (1 + (pveData.enhanceLevel || 0) * 0.08);
    if (pveData.reserveMult) reserveMult *= pveData.reserveMult;
    if (pveData.reserveAdd) reserveAdd += pveData.reserveAdd;
  }

  if (extraMods) {
    if (extraMods.reserveMult) reserveMult *= extraMods.reserveMult;
    if (extraMods.reserveAdd) reserveAdd += extraMods.reserveAdd;
  }

  // 最终备弹、射程与生命周期结算
  res.maxReserve = res.isMelee
    ? 0
    : Math.max(0, Math.round((res.maxReserve ?? res.mag * 3) * reserveMult + reserveAdd));
  res.maxRange = res.isMelee ? 0 : (res.maxRange ?? (res.hasScope ? 1850 : 950));
  res.bulletLife = res.isMelee ? 0 : (res.bulletLife ?? (res.hasScope ? 2.0 : 1.1));

  return res;
}