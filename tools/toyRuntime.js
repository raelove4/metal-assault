// 由构建器注入当前作品的模块作用域，不改写宿主全局 API。
const prefix='findFlame:toy:';
export const localStorage = {
  getItem:key=>globalThis.localStorage.getItem(prefix+key),
  setItem:(key,value)=>globalThis.localStorage.setItem(prefix+key,value),
  removeItem:key=>globalThis.localStorage.removeItem(prefix+key)
};
export async function fetch(){throw Error('平台网络服务尚未开通')}
export class Client {constructor(){throw Error('平台联机尚未开通')}}
