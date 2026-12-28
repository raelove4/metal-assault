// 全服采用固定 UTC 偏移，不跟随宿主机时区。周一为 1，周日为 7。
// 修改周期规则时同步调整 version，并在全服同时生效。
export const WORLD_TIME=Object.freeze({
 version:1,offsetMinutes:480,resetHour:5,resetMinute:0,weekStart:1,
 // 自定义活动可用 UTC 毫秒时间戳，左闭右开。仅提供时间接口。
 windows:[] // [{id:'season1',start:Date.UTC(2027,0,1),end:Date.UTC(2027,3,1)}]
});
