// 仅供内存回归夹具使用；通过父进程 IPC 构造历史档，无 HTTP 写入入口。
import assert from 'node:assert/strict';
assert(process.send&&process.env.DB_PROVIDER==='memory'&&!process.env.MONGODB_URI);
const {syncAccountProfile}=await import('../../server/services/auth.js');
process.on('message',async({uid,data})=>{
 const profile=await syncAccountProfile(uid,data);
 process.send({profile});
});
await import('../../server/index.js');
