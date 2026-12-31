// 编号与文本共同用于两个房间和客户端，已有编号不可重排。
export const calls=Object.freeze(['需要支援！','一起进攻！','守住这里！','请求救援！','小心侧翼！','收到！','需要补给！','发现敌方载具！']);

// 沿用 0–7 线上的编号，热点房双方用同一份文案，公共短语保持不变。
const hot=Object.freeze(['热点需要支援！','进攻热点！','守住热点！',...calls.slice(3,7),'提前转移到下一热点！']);
const final=Object.freeze([...hot.slice(0,7),'守住最终热点！']);
export function roomCalls(mode,phase){
  return mode==='hardpoint'?(phase==='overtime'?final:hot):calls;
}
