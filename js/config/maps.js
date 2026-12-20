export const MAPS_DB = {
  port_s: {
    id: 'port_s',
    name: '港口【小】 / 赫兹港 S',
    tag: '室内 CQB · 均衡',
    desc: '经典三层室内货舱结构，防爆门与竖梯交错，适合全武器对抗。',
    theme: 'indoor',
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
    }
  },

  twin_towers: {
    id: 'twin_towers',
    name: '双塔天桥 / 狙击高台',
    tag: '超长视距 · 狙击专场',
    desc: '双侧 3F 狙击堡垒隔空对架，2F 露天长桥直面火力，1F 地下隧道可潜行绕后。',
    theme: 'outdoor',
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
  }
};

export const MAP_DATA = MAPS_DB.port_s;
export function getMapData(mapId) {
  return MAPS_DB[mapId] || MAPS_DB.port_s;
}