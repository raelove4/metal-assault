import {installObjectives} from './objectiveZones.js';
import {installWeaponPoints} from './weaponPoints.js';
import {frontlines} from './frontlines.js';
export const MAPS_DB = {

  range_practice: {
    id: 'range_practice',
    name: '战术靶场 / Firing Range',
    tag: '练习 · 靶场',
    desc: '独立测试靶场：6 个不同距离的满血满甲假人，击杀后 2.5 秒重生。',
    hiddenFromMatch: true,
    theme: 'indoor',
    timeOfDay: 'day',
    width: 2200,
    height: 640,
    groundY: 590,
    navPoints: [400, 1100, 1800],
    labels: [
      { text: '20M',  x: 420,  y: 490 },
      { text: '40M',  x: 680,  y: 490 },
      { text: '60M',  x: 960,  y: 360 },
      { text: '80M',  x: 1240, y: 490 },
      { text: '100M', x: 1560, y: 300 },
      { text: '125M', x: 1900, y: 490 }
    ],
    rooms: [
      { x: 0, y: 36, w: 2200, h: 554, type: 'cargo1F' }
    ],
    platforms: [
      { x: 0, y: 0, w: 2200, h: 36, type: 'solid' },
      { x: 0, y: 590, w: 2200, h: 50, type: 'solid' },
      { x: -40, y: 0, w: 40, h: 640, type: 'solid' },
      { x: 2200, y: 0, w: 40, h: 640, type: 'solid' },
      // 两个高低台，方便测试仰角射击与手雷抛物线
      { x: 880,  y: 470, w: 180, h: 14, type: 'oneWay' },
      { x: 1480, y: 410, w: 180, h: 14, type: 'oneWay' }
    ],
    doors: [],
    ladders: [],
    barrels: [
      { x: 540, y: 546, w: 24, h: 44, variant: 'barrel_explosive' },
      { x: 1100, y: 546, w: 24, h: 44, variant: 'barrel_explosive' }
    ],
    supplyPoint: { x: 200, y: 556, w: 36, h: 34 },
    supplyPoints: [{ x: 200, y: 556, w: 36, h: 34 }],
    spawns: {
      blue: [{ x: 100, y: 540 }],
      red:  [{ x: 1900, y: 540 }]
    },
    // 6 个固定假人点位（平地 + 高低台，由近到远）
    dummySpawns: [
      { x: 420,  y: 544, label: '假人 20M' },
      { x: 680,  y: 544, label: '假人 40M' },
      { x: 960,  y: 424, label: '假人 60M' },
      { x: 1240, y: 544, label: '假人 80M' },
      { x: 1560, y: 364, label: '假人 100M' },
      { x: 1900, y: 544, label: '假人 125M' }
    ]
  },

  port_s: {
    id: 'port_s',
    name: '港口【小】 / 赫兹港 S',
    tag: '室内 CQB · 均衡',
    desc: '经典三层室内货舱结构，防爆门与竖梯交错，适合全武器对抗。',
    theme: 'indoor', 
    timeOfDay: 'night',
    width: 2400,
    height: 640,
    groundY: 590,
    navPoints: [430, 775, 1625, 1970],
    labels: [
      { text: '1F 货舱区', x: 1200, y: 520 },
      { text: '2F 主走廊', x: 1200, y: 330 },
      { text: '3F 制高点', x: 1200, y: 140 }
    ],
    rooms: [
      { x: 0, y: 36, w: 340, h: 554, type: 'blueBase' },
      { x: 2060, y: 36, w: 340, h: 554, type: 'redBase' },
      { x: 340, y: 36, w: 180, h: 554, type: 'stairwell' },
      { x: 1880, y: 36, w: 180, h: 554, type: 'stairwell' },
      { x: 520, y: 421, w: 1360, h: 169, type: 'cargo1F' },
      { x: 520, y: 236, w: 420, h: 169, type: 'corridor2F' },
      { x: 1460, y: 236, w: 420, h: 169, type: 'corridor2F' },
      { x: 940, y: 36, w: 520, h: 369, type: 'atrium' },
      { x: 520, y: 36, w: 420, h: 184, type: 'bunker3F' },
      { x: 1460, y: 36, w: 420, h: 184, type: 'bunker3F' }
    ],
    platforms: [
      { x: 0, y: 0, w: 2400, h: 36, type: 'solid' },
      { x: 0, y: 590, w: 2400, h: 60, type: 'solid' },
      { x: -40, y: 0, w: 40, h: 640, type: 'solid' },
      { x: 2400, y: 0, w: 40, h: 640, type: 'solid' },
      { x: 0, y: 405, w: 340, h: 16, type: 'solid' },
      { x: 520, y: 405, w: 225, h: 16, type: 'solid' },
      { x: 745, y: 405, w: 60, h: 10, type: 'oneWay' },
      { x: 805, y: 405, w: 790, h: 16, type: 'solid' },
      { x: 1595, y: 405, w: 60, h: 10, type: 'oneWay' },
      { x: 1655, y: 405, w: 225, h: 16, type: 'solid' },
      { x: 2060, y: 405, w: 340, h: 16, type: 'solid' },
      { x: 0, y: 220, w: 340, h: 16, type: 'solid' },
      { x: 520, y: 220, w: 420, h: 16, type: 'solid' },
      { x: 1040, y: 220, w: 320, h: 12, type: 'oneWay' },
      { x: 1460, y: 220, w: 420, h: 16, type: 'solid' },
      { x: 2060, y: 220, w: 340, h: 16, type: 'solid' },
      { x: 850, y: 421, w: 18, h: 73, type: 'solid' },
      { x: 1532, y: 421, w: 18, h: 73, type: 'solid' },
      { x: 680, y: 236, w: 18, h: 73, type: 'solid' },
      { x: 1702, y: 236, w: 18, h: 73, type: 'solid' },
      { x: 600, y: 36, w: 18, h: 88, type: 'solid' },
      { x: 1782, y: 36, w: 18, h: 88, type: 'solid' },
      { x: 344, y: 526, w: 86, h: 10, type: 'oneWay' },
      { x: 432, y: 465, w: 84, h: 10, type: 'oneWay' },
      { x: 344, y: 342, w: 86, h: 10, type: 'oneWay' },
      { x: 432, y: 280, w: 84, h: 10, type: 'oneWay' },
      { x: 1970, y: 526, w: 86, h: 10, type: 'oneWay' },
      { x: 1884, y: 465, w: 84, h: 10, type: 'oneWay' },
      { x: 1970, y: 342, w: 86, h: 10, type: 'oneWay' },
      { x: 1884, y: 280, w: 84, h: 10, type: 'oneWay' },
      { x: 260, y: 548, w: 42, h: 42, type: 'solid' },
      { x: 2098, y: 548, w: 42, h: 42, type: 'solid' },
      { x: 1030, y: 546, w: 48, h: 44, type: 'solid' },
      { x: 1322, y: 546, w: 48, h: 44, type: 'solid' },
      { x: 960, y: 365, w: 44, h: 40, type: 'solid' },
      { x: 1396, y: 365, w: 44, h: 40, type: 'solid' },
      { x: 1170, y: 371, w: 60, h: 34, type: 'solid' },
      { x: 914, y: 184, w: 26, h: 36, type: 'solid' },
      { x: 1460, y: 184, w: 26, h: 36, type: 'solid' }
    ],
    doors: [
      { id: 'd1L', x: 850, y: 494, w: 18, h: 96 },
      { id: 'd1R', x: 1532, y: 494, w: 18, h: 96 },
      { id: 'd2L', x: 680, y: 309, w: 18, h: 96 },
      { id: 'd2R', x: 1702, y: 309, w: 18, h: 96 },
      { id: 'd3L', x: 600, y: 124, w: 18, h: 96 },
      { id: 'd3R', x: 1782, y: 124, w: 18, h: 96 }
    ],
    ladders: [
      { x: 760, y: 405, w: 30, h: 185 },
      { x: 1610, y: 405, w: 30, h: 185 }
    ],
    barrels: [
      { x: 960, y: 546, w: 24, h: 44 },
      { x: 1416, y: 546, w: 24, h: 44 },
      { x: 1090, y: 361, w: 24, h: 44 },
      { x: 1286, y: 361, w: 24, h: 44 }
    ],
    supplyPoint: { x: 1182, y: 556, w: 36, h: 34 },
    spawns: {
      blue: [{ x: 70, y: 540 }, { x: 160, y: 540 }, { x: 110, y: 355 }],
      red:  [{ x: 2300, y: 540 }, { x: 2210, y: 540 }, { x: 2260, y: 355 }]
    },
  },

  twin_towers: {
    id: 'twin_towers',
    name: '双塔天桥 / 狙击高台',
    tag: '超长视距 · 狙击专场',
    desc: '双侧 3F 狙击堡垒隔空对架，2F 露天长桥直面火力，1F 地下隧道可潜行绕后。',
    theme: 'outdoor',
    timeOfDay: 'day',
    width: 2800,
    height: 680,
    groundY: 630,
    navPoints: [500, 950, 1257, 1543, 1850, 2300],
    labels: [
      { text: '1F 地下绕后隧道', x: 1400, y: 560 },
      { text: '2F 露天狙击长桥', x: 1400, y: 365 },
      { text: '3F 绝命狙击空域', x: 1400, y: 155 }
    ],
    rooms: [
      { x: 0, y: 36, w: 700, h: 594, type: 'blueBase' },
      { x: 2100, y: 36, w: 700, h: 594, type: 'redBase' },
      { x: 700, y: 36, w: 1400, h: 409, type: 'sky' },
      { x: 700, y: 461, w: 1400, h: 169, type: 'cargo1F' }
    ],
    platforms: [
      // 边界与地面
      { x: 0, y: 0, w: 2800, h: 36, type: 'solid' },
      { x: 0, y: 630, w: 2800, h: 50, type: 'solid' },
      { x: -40, y: 0, w: 40, h: 680, type: 'solid' },
      { x: 2800, y: 0, w: 40, h: 680, type: 'solid' },

      // 2F 平台与露天长桥 (y = 445)
      { x: 0, y: 445, w: 420, h: 16, type: 'solid' },
      { x: 580, y: 445, w: 340, h: 16, type: 'solid' },
      { x: 920, y: 445, w: 60, h: 10, type: 'oneWay' },
      { x: 980, y: 445, w: 840, h: 16, type: 'solid' },
      { x: 1820, y: 445, w: 60, h: 10, type: 'oneWay' },
      { x: 1880, y: 445, w: 340, h: 16, type: 'solid' },
      { x: 2380, y: 445, w: 420, h: 16, type: 'solid' },

      // 3F 狙击双塔 (y = 260) —— 中间 700~2100 留出 1400px 超长狙击线
      { x: 0, y: 260, w: 440, h: 16, type: 'solid' },
      { x: 440, y: 260, w: 120, h: 10, type: 'oneWay' },
      { x: 560, y: 260, w: 140, h: 16, type: 'solid' },
      { x: 1240, y: 270, w: 320, h: 12, type: 'oneWay' }, // 中央空中悬桥
      { x: 2100, y: 260, w: 140, h: 16, type: 'solid' },
      { x: 2240, y: 260, w: 120, h: 10, type: 'oneWay' },
      { x: 2360, y: 260, w: 440, h: 16, type: 'solid' },

      // 1F 隧道防爆门上梁
      { x: 1080, y: 461, w: 18, h: 73, type: 'solid' },
      { x: 1702, y: 461, w: 18, h: 73, type: 'solid' },

      // 双塔内部楼梯间跳台
      { x: 424, y: 568, w: 76, h: 10, type: 'oneWay' },
      { x: 502, y: 506, w: 74, h: 10, type: 'oneWay' },
      { x: 424, y: 384, w: 76, h: 10, type: 'oneWay' },
      { x: 502, y: 322, w: 74, h: 10, type: 'oneWay' },
      { x: 2300, y: 568, w: 76, h: 10, type: 'oneWay' },
      { x: 2224, y: 506, w: 74, h: 10, type: 'oneWay' },
      { x: 2300, y: 384, w: 76, h: 10, type: 'oneWay' },
      { x: 2224, y: 322, w: 74, h: 10, type: 'oneWay' },

      // 3F 狙击女墙（蹲下全遮挡，站立可架枪）
      { x: 672, y: 228, w: 26, h: 32, type: 'solid' },
      { x: 2102, y: 228, w: 26, h: 32, type: 'solid' },
      // 2F 长桥低矮战术掩体
      { x: 840, y: 409, w: 38, h: 36, type: 'solid' },
      { x: 1180, y: 413, w: 46, h: 32, type: 'solid' },
      { x: 1574, y: 413, w: 46, h: 32, type: 'solid' },
      { x: 1922, y: 409, w: 38, h: 36, type: 'solid' },
      // 1F 隧道掩体
      { x: 1260, y: 586, w: 46, h: 44, type: 'solid' },
      { x: 1494, y: 586, w: 46, h: 44, type: 'solid' }
    ],
    doors: [
      { id: 'td1L', x: 1080, y: 534, w: 18, h: 96 },
      { id: 'td1R', x: 1702, y: 534, w: 18, h: 96 }
    ],
    ladders: [
      { x: 935, y: 445, w: 30, h: 185 },
      { x: 1835, y: 445, w: 30, h: 185 },
      { x: 1242, y: 270, w: 30, h: 175 }, // 中央悬桥左侧楼梯
      { x: 1528, y: 270, w: 30, h: 175 }  // 中央悬桥右侧楼梯
    ],
    barrels: [
      { x: 1040, y: 401, w: 24, h: 44 },
      { x: 1736, y: 401, w: 24, h: 44 },
      { x: 1388, y: 586, w: 24, h: 44 }
    ],
    supplyPoint: { x: 1382, y: 411, w: 36, h: 34 }, // 放在 2F 桥中央，狙击手绝佳诱饵
    spawns: {
      blue: [{ x: 80, y: 575 }, { x: 180, y: 575 }, { x: 120, y: 390 }, { x: 160, y: 205 }],
      red:  [{ x: 2680, y: 575 }, { x: 2580, y: 575 }, { x: 2640, y: 390 }, { x: 2600, y: 205 }]
    }
  },

  maginot_s: {
    id: 'maginot_s',
    name: '马奇诺防线 S / Maginot Line S',
    tag: '原版复刻 · 地下走廊+高塔',
    desc: '1F 混凝土地下掩体走廊，2F 沙袋铁丝网丘陵地表，双侧矗立带长竖梯的瞭望高塔。',
    theme: 'outdoor',
    timeOfDay: 'day',
    width: 2400,
    height: 680,
    groundY: 630,
    navPoints: [420, 820, 1200, 1580, 1980],
    labels: [
      { text: '1F 地下掩体走廊', x: 1200, y: 560 },
      { text: '2F 丘陵沙袋阵地', x: 1200, y: 380 },
      { text: '3F 瞭望塔狙击位', x: 1200, y: 155 }
    ],
    rooms: [
      { x: 0, y: 36, w: 2400, h: 414, type: 'sky' },
      { x: 0, y: 466, w: 360, h: 164, type: 'blueBase' },
      { x: 2040, y: 466, w: 360, h: 164, type: 'redBase' },
      { x: 360, y: 466, w: 1680, h: 164, type: 'cargo1F' },
      { x: 420, y: 220, w: 160, h: 230, type: 'bunker3F' },
      { x: 1820, y: 220, w: 160, h: 230, type: 'bunker3F' }
    ],
    platforms: [
      // 边界与地下走廊地面
      { x: 0, y: 0, w: 2400, h: 36, type: 'solid' },
      { x: 0, y: 630, w: 2400, h: 50, type: 'solid' },
      { x: -40, y: 0, w: 40, h: 680, type: 'solid' },
      { x: 2400, y: 0, w: 40, h: 680, type: 'solid' },

      // 2F 地表混凝土顶板（留出通往地下走廊的竖井口）
      { x: 0, y: 450, w: 380, h: 16, type: 'solid' },
      { x: 380, y: 450, w: 60, h: 10, type: 'oneWay' },
      { x: 440, y: 450, w: 540, h: 16, type: 'solid' },
      { x: 980, y: 450, w: 70, h: 10, type: 'oneWay' },
      { x: 1050, y: 450, w: 300, h: 16, type: 'solid' },
      { x: 1350, y: 450, w: 70, h: 10, type: 'oneWay' },
      { x: 1420, y: 450, w: 540, h: 16, type: 'solid' },
      { x: 1960, y: 450, w: 60, h: 10, type: 'oneWay' },
      { x: 2020, y: 450, w: 380, h: 16, type: 'solid' },

      // 2F 丘陵起伏坡地与沙袋掩体
      { x: 760, y: 418, w: 180, h: 32, type: 'solid' },
      { x: 1460, y: 418, w: 180, h: 32, type: 'solid' },
      { x: 1120, y: 418, w: 34, h: 32, type: 'solid' },
      { x: 1246, y: 418, w: 34, h: 32, type: 'solid' },

      // 3F 混凝土瞭望塔（中层平台 + 塔顶狙击位 + 女墙沙袋）
      { x: 420, y: 335, w: 160, h: 12, type: 'oneWay' },
      { x: 420, y: 220, w: 160, h: 16, type: 'solid' },
      { x: 556, y: 188, w: 24, h: 32, type: 'solid' },

      { x: 1820, y: 335, w: 160, h: 12, type: 'oneWay' },
      { x: 1820, y: 220, w: 160, h: 16, type: 'solid' },
      { x: 1820, y: 188, w: 24, h: 32, type: 'solid' },

      // 1F 地下走廊防爆门上梁与掩体柱
      { x: 820, y: 466, w: 18, h: 68, type: 'solid' },
      { x: 1562, y: 466, w: 18, h: 68, type: 'solid' },
      { x: 640, y: 586, w: 42, h: 44, type: 'solid' },
      { x: 1175, y: 584, w: 50, h: 46, type: 'solid' },
      { x: 1718, y: 586, w: 42, h: 44, type: 'solid' }
    ],
    doors: [
      { id: 'ms_d1', x: 820, y: 534, w: 18, h: 96 },
      { id: 'ms_d2', x: 1562, y: 534, w: 18, h: 96 }
    ],
    ladders: [
      // 地下 ↔ 地表竖梯
      { x: 395, y: 450, w: 30, h: 180 },
      { x: 1000, y: 450, w: 30, h: 180 },
      { x: 1370, y: 450, w: 30, h: 180 },
      { x: 1975, y: 450, w: 30, h: 180 },
      // 地表 ↔ 瞭望塔顶长竖梯
      { x: 485, y: 220, w: 30, h: 230 },
      { x: 1885, y: 220, w: 30, h: 230 }
    ],
    barrels: [
      { x: 920, y: 586, w: 24, h: 44 },
      { x: 1456, y: 586, w: 24, h: 44 },
      { x: 680, y: 406, w: 24, h: 44 },
      { x: 1696, y: 406, w: 24, h: 44 }
    ],
    supplyPoint: { x: 1182, y: 416, w: 36, h: 34 },
    spawns: {
      blue: [{ x: 80, y: 575 }, { x: 180, y: 575 }, { x: 120, y: 395 }],
      red:  [{ x: 2300, y: 575 }, { x: 2200, y: 575 }, { x: 2260, y: 395 }]
    }
  },

    maginot_m: {
  "id": "maginot_m",
  "name": "马奇诺防线 M / Maginot Line M",
  "tag": "原版复刻 · 雪山据点攻防",
  "desc": "雪山松林背景，中央为双层混凝土据点建筑，侧翼阶梯直通屋顶沙袋阵地。",
  "theme": "outdoor",
  "timeOfDay": "day",
  "width": 2800,
  "height": 680,
  "groundY": 630,
  "navPoints": [
    460,
    820,
    1400,
    1980,
    2340
  ],
  "labels": [
    {
      "text": "1F 混凝土据点大厅",
      "x": 1400,
      "y": 555
    },
    {
      "text": "2F 屋顶沙袋阵地",
      "x": 1400,
      "y": 360
    },
    {
      "text": "3F 据点指挥顶台",
      "x": 1400,
      "y": 190
    }
  ],
  "rooms": [
    {
      "x": 0,
      "y": 36,
      "w": 2800,
      "h": 594,
      "type": "sky"
    },
    {
      "x": 880,
      "y": 446,
      "w": 1040,
      "h": 184,
      "type": "cargo1F"
    },
    {
      "x": 0,
      "y": 446,
      "w": 340,
      "h": 184,
      "type": "blueBase"
    },
    {
      "x": 2460,
      "y": 446,
      "w": 340,
      "h": 184,
      "type": "redBase"
    }
  ],
  "platforms": [
    {
      "x": 0,
      "y": 0,
      "w": 2800,
      "h": 36,
      "type": "solid"
    },
    {
      "x": 0,
      "y": 630,
      "w": 2800,
      "h": 50,
      "type": "solid"
    },
    {
      "x": -40,
      "y": 0,
      "w": 40,
      "h": 680,
      "type": "solid"
    },
    {
      "x": 2800,
      "y": 0,
      "w": 40,
      "h": 680,
      "type": "solid"
    },
    {
      "x": 880,
      "y": 430,
      "w": 340,
      "h": 16,
      "type": "solid"
    },
    {
      "x": 1220,
      "y": 430,
      "w": 60,
      "h": 10,
      "type": "oneWay"
    },
    {
      "x": 1280,
      "y": 430,
      "w": 240,
      "h": 16,
      "type": "solid"
    },
    {
      "x": 1520,
      "y": 430,
      "w": 60,
      "h": 10,
      "type": "oneWay"
    },
    {
      "x": 1580,
      "y": 430,
      "w": 340,
      "h": 16,
      "type": "solid"
    },
    {
      "x": 880,
      "y": 446,
      "w": 18,
      "h": 88,
      "type": "solid"
    },
    {
      "x": 1902,
      "y": 446,
      "w": 18,
      "h": 88,
      "type": "solid"
    },
    {
      "x": 640,
      "y": 565,
      "w": 90,
      "h": 10,
      "type": "oneWay"
    },
    {
      "x": 750,
      "y": 500,
      "w": 90,
      "h": 10,
      "type": "oneWay"
    },
    {
      "x": 2070,
      "y": 565,
      "w": 90,
      "h": 10,
      "type": "oneWay"
    },
    {
      "x": 1960,
      "y": 500,
      "w": 90,
      "h": 10,
      "type": "oneWay"
    },
    {
      "x": 1200,
      "y": 260,
      "w": 400,
      "h": 14,
      "type": "oneWay"
    },
    {
      "x": 1200,
      "y": 228,
      "w": 26,
      "h": 32,
      "type": "solid"
    },
    {
      "x": 1574,
      "y": 228,
      "w": 26,
      "h": 32,
      "type": "solid"
    },
    {
      "x": 900,
      "y": 396,
      "w": 32,
      "h": 34,
      "type": "solid"
    },
    {
      "x": 1868,
      "y": 396,
      "w": 32,
      "h": 34,
      "type": "solid"
    },
    {
      "x": 460,
      "y": 586,
      "w": 46,
      "h": 44,
      "type": "solid"
    },
    {
      "x": 1120,
      "y": 586,
      "w": 48,
      "h": 44,
      "type": "solid"
    },
    {
      "x": 1376,
      "y": 586,
      "w": 48,
      "h": 44,
      "type": "solid"
    },
    {
      "x": 1632,
      "y": 586,
      "w": 48,
      "h": 44,
      "type": "solid"
    },
    {
      "x": 2294,
      "y": 586,
      "w": 46,
      "h": 44,
      "type": "solid"
    }
  ],
  "doors": [
    {
      "id": "mm_d1",
      "x": 880,
      "y": 534,
      "w": 18,
      "h": 96
    },
    {
      "id": "mm_d2",
      "x": 1902,
      "y": 534,
      "w": 18,
      "h": 96
    }
  ],
  "ladders": [
    {
      "x": 1235,
      "y": 430,
      "w": 30,
      "h": 200
    },
    {
      "x": 1535,
      "y": 430,
      "w": 30,
      "h": 200
    },
    {
      "x": 1215,
      "y": 260,
      "w": 30,
      "h": 170
    },
    {
      "x": 1555,
      "y": 260,
      "w": 30,
      "h": 170
    }
  ],
  "barrels": [
    {
      "x": 1020,
      "y": 586,
      "w": 24,
      "h": 44,
      "variant": "barrel_toxic"
    },
    {
      "x": 1120,
      "y": 386,
      "w": 24,
      "h": 44,
      "variant": "barrel_toxic"
    },
    {
      "x": 1656,
      "y": 386,
      "w": 24,
      "h": 44,
      "variant": "barrel_toxic"
    },
    {
      "x": 1756,
      "y": 586,
      "w": 24,
      "h": 44,
      "variant": "barrel_toxic"
    }
  ],
  "supplyPoint": {
    "x": 1382,
    "y": 396,
    "w": 36,
    "h": 34
  },
  "spawns": {
    "blue": [
      {
        "x": 90,
        "y": 575
      },
      {
        "x": 190,
        "y": 575
      },
      {
        "x": 290,
        "y": 575
      }
    ],
    "red": [
      {
        "x": 2690,
        "y": 575
      },
      {
        "x": 2590,
        "y": 575
      },
      {
        "x": 2490,
        "y": 575
      }
    ]
  },
  "skyline": [
    {
      "type": "sky_snow_peak",
      "x": 150,
      "y": 630,
      "scale": 0.9
    },
    {
      "type": "sky_snow_peak",
      "x": 570,
      "y": 630,
      "scale": 0.9
    },
    {
      "type": "sky_snow_peak",
      "x": 990,
      "y": 630,
      "scale": 0.9
    },
    {
      "type": "sky_snow_peak",
      "x": 1410,
      "y": 630,
      "scale": 0.9
    },
    {
      "type": "sky_snow_peak",
      "x": 1830,
      "y": 630,
      "scale": 0.9
    },
    {
      "type": "sky_snow_peak",
      "x": 2250,
      "y": 630,
      "scale": 0.9
    },
    {
      "type": "sky_snow_peak",
      "x": 2670,
      "y": 630,
      "scale": 0.9
    }
  ],
  "props": [
    {
      "type": "prop_steel_pillar",
      "x": 1020,
      "y": 630,
      "h": 184
    },
    {
      "type": "prop_steel_pillar",
      "x": 1300,
      "y": 630,
      "h": 184
    },
    {
      "type": "prop_steel_pillar",
      "x": 1580,
      "y": 630,
      "h": 184
    },
    {
      "type": "prop_steel_pillar",
      "x": 140,
      "y": 630,
      "h": 184
    },
    {
      "type": "prop_steel_pillar",
      "x": 2600,
      "y": 630,
      "h": 184
    },
    {
      "type": "prop_snow_pine",
      "x": 130,
      "y": 630
    },
    {
      "type": "prop_mil_truck",
      "x": 530,
      "y": 630
    },
    {
      "type": "prop_sandbag",
      "x": 930,
      "y": 630
    },
    {
      "type": "prop_crate_mil",
      "x": 1330,
      "y": 630
    },
    {
      "type": "prop_snow_pine",
      "x": 1730,
      "y": 630
    },
    {
      "type": "prop_mil_truck",
      "x": 2130,
      "y": 630
    },
    {
      "type": "prop_sandbag",
      "x": 2530,
      "y": 630
    },
    {
      "type": "prop_crate_mil",
      "x": 1010,
      "y": 430
    },
    {
      "type": "prop_snow_pine",
      "x": 1710,
      "y": 430
    }
  ],
  "lights": [
    {
      "type": "light_moon_fill",
      "x": 260,
      "y": 470
    },
    {
      "type": "light_moon_fill",
      "x": 820,
      "y": 470
    },
    {
      "type": "light_moon_fill",
      "x": 1380,
      "y": 470
    },
    {
      "type": "light_moon_fill",
      "x": 1940,
      "y": 470
    },
    {
      "type": "light_moon_fill",
      "x": 2500,
      "y": 470
    }
  ],
  "supplyPoints": [
    {
      "x": 1382,
      "y": 396,
      "w": 36,
      "h": 34
    }
  ]
},

  ...frontlines,
  memory_forest: {
    id: 'memory_forest',
    name: '记忆森林 / Memory Forest',
    tag: '原版复刻 · 野外坡地混战',
    desc: '纯野外密林地形，无封闭房门，以起伏草坡、倒木掩体与树梢单向高台构成快节奏对枪场。',
    theme: 'outdoor',
    timeOfDay: 'night',
    width: 2400,
    height: 640,
    groundY: 590,
    navPoints: [420, 860, 1200, 1540, 1980],
    labels: [
      { text: '林间草坡高地', x: 1200, y: 465 },
      { text: '树梢狙击枝干', x: 1200, y: 250 }
    ],
    rooms: [
      { x: 0, y: 36, w: 2400, h: 554, type: 'sky' }
    ],
    platforms: [
      // 边界与森林地面
      { x: 0, y: 0, w: 2400, h: 36, type: 'solid' },
      { x: 0, y: 590, w: 2400, h: 50, type: 'solid' },
      { x: -40, y: 0, w: 40, h: 640, type: 'solid' },
      { x: 2400, y: 0, w: 40, h: 640, type: 'solid' },

      // 起伏草坡阶梯地形（单级高差 40px，可直接跳跃攀爬）
      { x: 560, y: 550, w: 1280, h: 40, type: 'solid' },
      { x: 860, y: 510, w: 680, h: 40, type: 'solid' },

      // 倒木与岩石掩体
      { x: 340, y: 552, w: 48, h: 38, type: 'solid' },
      { x: 720, y: 514, w: 44, h: 36, type: 'solid' },
      { x: 1040, y: 474, w: 42, h: 36, type: 'solid' },
      { x: 1318, y: 474, w: 42, h: 36, type: 'solid' },
      { x: 1636, y: 514, w: 44, h: 36, type: 'solid' },
      { x: 2012, y: 552, w: 48, h: 38, type: 'solid' },

      // 林间树梢单向平台（上下立体游击）
      { x: 360, y: 410, w: 220, h: 12, type: 'oneWay' },
      { x: 680, y: 340, w: 260, h: 12, type: 'oneWay' },
      { x: 1050, y: 280, w: 300, h: 12, type: 'oneWay' },
      { x: 1460, y: 340, w: 260, h: 12, type: 'oneWay' },
      { x: 1820, y: 410, w: 220, h: 12, type: 'oneWay' }
    ],
    doors: [],
    ladders: [
      { x: 455, y: 410, w: 30, h: 180 },
      { x: 795, y: 340, w: 30, h: 210 },
      { x: 1575, y: 340, w: 30, h: 210 },
      { x: 1915, y: 410, w: 30, h: 180 }
    ],
    barrels: [
      { x: 620, y: 506, w: 24, h: 44 },
      { x: 1756, y: 506, w: 24, h: 44 },
      { x: 1188, y: 236, w: 24, h: 44 }
    ],
    supplyPoint: { x: 1182, y: 476, w: 36, h: 34 },
    spawns: {
      blue: [{ x: 80, y: 535 }, { x: 180, y: 535 }, { x: 260, y: 535 }],
      red:  [{ x: 2300, y: 535 }, { x: 2200, y: 535 }, { x: 2120, y: 535 }]
    }
  }
};



// ==================== 统一初始化默认装饰物与点光源（单一数据源） ====================
// ==================== 统一初始化默认视觉 Item（单一数据源） ====================
function hydrateMapVisuals(map) {
  if (!map) return;

  if (map.skyline === undefined) {
    map.skyline = [];
    if (map.id === 'maginot_m') {
      for (let x = 150; x < map.width; x += 420) {
        map.skyline.push({ type: 'sky_snow_peak', x, y: map.groundY, scale: 0.9 + (x % 3) * 0.15 });
      }
    } else if (map.id === 'memory_forest') {
      for (let x = 60; x < map.width; x += 160) {
        map.skyline.push({ type: 'sky_forest_tree', x, y: map.groundY, scale: 0.85 + ((x * 7) % 4) * 0.15 });
      }
    } else if (map.id === 'twin_towers') {
      for (let x = 160; x < map.width; x += 320) {
        map.skyline.push({ type: 'sky_city_tower', x, y: map.groundY, scale: 0.85 + ((x * 13) % 5) * 0.12 });
      }
    } else if (map.theme === 'outdoor') {
      for (let x = 160; x < map.width; x += 480) {
        map.skyline.push({ type: (x % 960 < 480) ? 'sky_hill' : 'sky_hangar', x, y: map.groundY, scale: 1 });
      }
    }
  }

  if (map.props === undefined) {
    map.props = [];
    // 室内承重钢柱写入 props
    for (const r of (map.rooms || [])) {
      if (r.type === 'sky') continue;
      for (let px = r.x + 140; px < r.x + r.w - 60; px += 280) {
        map.props.push({ type: 'prop_steel_pillar', x: px, y: r.y + r.h, h: r.h });
      }
    }
    // 主题装饰写入 props
    const themeProps = {
      port_s:        ['prop_container', 'prop_blast_door', 'prop_crate_mil', 'prop_console'],
      twin_towers:   ['prop_sandbag', 'prop_console', 'prop_crate_mil'],
      maginot_s:     ['prop_mil_truck', 'prop_blast_door', 'prop_sandbag', 'prop_barbed'],
      maginot_m:     ['prop_snow_pine', 'prop_mil_truck', 'prop_sandbag', 'prop_crate_mil'],
      memory_forest: ['prop_pine_tree', 'prop_rock', 'prop_crate_mil']
    };
    const pool = themeProps[map.id] || ['prop_crate_mil', 'prop_sandbag'];
    const ladders = map.ladders || [];
    let seed = 0;

    for (const p of (map.platforms || [])) {
      if (p.y <= 0 || p.x < 0 || p.x >= map.width) continue;
      if (p.type === 'solid' && p.w >= 260 && p.h <= 65) {
        for (let ox = 130; ox < p.w - 130; ox += 400) {
          const worldPx = p.x + ox;
          if (ladders.some(l => Math.abs(l.x - worldPx) < 80)) continue;
          map.props.push({ type: pool[seed % pool.length], x: worldPx, y: p.y });
          seed++;
        }
      }
    }
  }

  if (map.lights === undefined) {
    map.lights = [];
    const isOutdoor = map.theme === 'outdoor';
    const isNight = (map.timeOfDay || (isOutdoor ? 'day' : 'night')) === 'night';
    const step = Math.max(420, Math.floor(map.width / 5));
    for (let x = 260; x < map.width - 160; x += step) {
      const type = isOutdoor
        ? (isNight ? 'light_lamp_cold' : 'light_moon_fill')
        : (x % 840 < 420 ? 'light_lamp_warm' : 'light_beacon_red');
      const y = isOutdoor ? (map.groundY - 160) : 54;
      map.lights.push({ type, x, y });
    }
  }
}

installWeaponPoints(MAPS_DB);
installObjectives(MAPS_DB);
Object.values(MAPS_DB).forEach(hydrateMapVisuals);

export const MAP_DATA = MAPS_DB.port_s;
export function getMapData(mapId) {
  return MAPS_DB[mapId] || MAPS_DB.port_s;
}
