// 构建器写入常量，禁止从查询参数或本地存档决定发布权限。
// 原生模块运行（开发与服务端）保持原有入口。Toy 联机须在身份与网络验收后接入。
export const CHANNEL = typeof __FF_TARGET__ === 'undefined' ? 'dev' : __FF_TARGET__;
export const RELEASE = CHANNEL !== 'dev';
export const TOY = CHANNEL === 'toy';
export let ONLINE = !TOY;
export function enableToyOnline(){
  if(TOY)ONLINE=true;
}
