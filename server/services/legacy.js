// 仅在显式启动的回环临时端口兼容性测试中开放旧房间创建接口。
export const legacyRooms=process.env.MA_ROOM_FIXTURE==='1'&&process.env.BIND_HOST==='127.0.0.1'&&process.env.PORT==='0';
