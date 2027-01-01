import {RELEASE,ONLINE} from './channel.js';
// Task12：集中网络连接与同步参数，客户端及服务端共同引用。
// 下面的时间均标注单位；经济、游戏规则、渲染表现不放在这里。
const apiBase = !ONLINE ? '' : 'https://api.metalassault.online';
const defaultPort = 2567;
export const NETWORK_CONFIG = {
  endpoints: {
    apiBase,                         // HTTP 账号与档案 API
    matchBase: apiBase,              // 正式匹配服务器（默认同源）
    localMatchBase: RELEASE ? null : `ws://localhost:${defaultPort}`,
    localHosts: RELEASE ? [] : ['localhost', '127.0.0.1']
  },
  server: RELEASE ? null : {
    defaultPort,                      // PORT 环境变量优先
    bindHost: '0.0.0.0',              // BIND_HOST 环境变量优先
    corsOrigins: [
      'https://www.metalassault.online',
      'https://metalassault.online',
      'https://metal-assault-server.vercel.app',
      'http://localhost:5173',
      'http://127.0.0.1:5500'
    ],
    httpJsonLimit: '2mb',
    seatReservationSec: 15,           // COLYSEUS_SEAT_RESERVATION_TIME 优先
    heartbeatIntervalMs: 3000,        // 底层 WS ping/pong（原 SDK 默认）
    heartbeatMaxRetries: 2            // 连续未应答达到上限后关闭连接
  },
  sync: {
    clientIntervalMs: 66,             // 步战输入保活；约 15Hz
    patchIntervalMs: 66,              // 服务端 Schema 补丁；约 15Hz
    simulationIntervalMs: 33,         // 服务端房间模拟；约 30Hz
    maxSimulationStepSec: 0.1,
    batchIntervalMs: 50,              // 已有批量事件发送间隔
    batchMaxEvents: 8,
    anglePrecision: 3
  },
  interpolation: {                   // 远端角色画面预测，不用于本地输入
    snapDistancePx: 420,
    catchUpDistancePx: 90,
    catchUpRate: 18,
    normalRate: 11,
    fullPredictionMs: 120,
    predictionStopMs: 260
  },
  ping: {
    displayIntervalMs: 2000,          // 应用层 RTT 的采样周期，不是断线检测
    displayMaxMs: 999
  },
  accountSync: { debounceMs: 350 }
};

// 协议约定的关闭码（不是调参项）。
export const NETWORK_CLOSE_CODE = Object.freeze({ duplicateUid: 4000 });

// 保留原优先级：?server= 仅覆盖匹配端点，不转发账号请求或登录令牌。
export function resolveMatchEndpoint(location) {
  const cfg = NETWORK_CONFIG.endpoints;
  if(RELEASE)return cfg.matchBase;
  return new URLSearchParams(location.search).get('server') ||
    (cfg.localHosts.includes(location.hostname) ? cfg.localMatchBase : cfg.matchBase);
}
