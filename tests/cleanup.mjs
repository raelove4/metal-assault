// Node.js 24+，项目根目录执行 node tests/cleanup.mjs。
// 使用独立进程、随机本机端口和内存数据库，不读取线上账号。
import {BUILD,PROTOCOL} from '../js/shared/version.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import * as maps from '../js/config/maps.js';
import * as weapons from '../js/config/weapons.js';
import * as legacyMaps from '../server/config/maps.js';
import * as legacyWeapons from '../server/config/weapons.js';

for (const [current, legacy] of [[maps, legacyMaps], [weapons, legacyWeapons]]) {
  assert.deepEqual(Object.keys(legacy), Object.keys(current));
  for (const key of Object.keys(current)) assert.equal(legacy[key], current[key], key);
}
const entry = new URL('../server/index.js', import.meta.url);
const source = await readFile(entry, 'utf8');
const routes = [...source.matchAll(/app\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g)]
  .map(([,method,path]) => method + ' ' + path);
assert.equal(new Set(routes).size, routes.length, '重复 HTTP 路由');
console.log('PASS 新旧配置同源，HTTP 路由无重复');

function seed(uid,data){
 return new Promise(resolve=>{child.once('message',resolve);child.send({uid,data})});
}
const child = spawn(process.execPath, [fileURLToPath(new URL('./fixtures/seedServer.mjs',import.meta.url))], {
  env: {...process.env, PORT:'0', BIND_HOST:'127.0.0.1', DB_PROVIDER:'memory', MONGODB_URI:''},
  stdio:['ignore','pipe','inherit','ipc']
});
const exited = once(child, 'exit');
try {
  const base = await new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(Error('测试服务器启动超时')),10000);
    let log = '';
    child.stdout.on('data', chunk => {
      log += chunk;
      const match = log.match(/ws:\/\/127\.0\.0\.1:(\d+)\s/);
      if (match) {
        clearTimeout(timer);
        resolve('http://127.0.0.1:' + match[1]);
      }
    });
    child.once('error', reject);
    child.once('exit', () => { clearTimeout(timer); reject(Error(log)); });
  });
  async function request(path, body, token, status = 200) {
    const headers = {'Content-Type':'application/json'};
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers, body:JSON.stringify(body), signal:AbortSignal.timeout(5000)
    });
    const data = await res.json();
    assert.equal(res.status,status,path);
    assert.equal(data.ok,status===200,path);
    return data;
  }

  const clock=await request('/api/world-time');
  assert.ok(clock.nextDailyReset>clock.serverTime&&clock.nextWeeklyReset>=clock.nextDailyReset);
  const health=await request('/health');
  assert.equal(health.protocol,PROTOCOL);
  assert.equal(health.vehicleAuthority,1);
  assert.equal(health.botAuthority,1);
  assert.equal(health.footSimulation,1);
  assert.equal(health.infantryActions,1);
  assert.equal(health.build,BUILD);
  assert.equal(health.friends,1);
  assert.equal(health.party,1);
  assert.equal(health.queue,1);
  assert.equal(health.chat,2);
  assert.equal(health.careerSchema,1);
  const avatar = '/api/account/avatar', sync = '/api/profile/sync';
  for (const path of [avatar,sync]) {
    await request(path,{},null,401);
    await request(path,{},'expired',401);
  }
  const account = {username:'local_test',password:'local_test_only',nickname:'本机测试'};
  const {token, account:{uid}} = await request('/api/auth/register',account);
  assert(token && uid);
  assert.equal(health.vehicleTraining,1);
  assert.equal(health.vehicleFlow,1);
  const course='/api/account/vehicle-course';
  await request(course,{i:0,log:[[1,0,0,0,'']]},token,422);
  const drill={i:3,log:[[1,128,0,0,''],[215,2,0,0,''],[500,64,0,0,'']]};
  await request(course,drill,token);
  await request(course,drill,token);
  await request(avatar,{avatarUrl:'invalid'},token,400);
  const updated = await request(avatar,{avatarId:'reaper',avatarUrl:''},token);
  assert.equal(updated.account.avatarId,'reaper');
  assert.equal(updated.account.uid,uid);
  assert(!('passwordHash' in updated.account));
  const stats = {m4a1:{kills:3,headshots:1,wins:1,matches:2}};
  await request(sync,{revision:0,credits:234,weaponStats:stats},token,400);
  await request(sync,{revision:0,credits:120,weaponStats:stats},token,400);
  await request(sync,{revision:0,credits:150,weaponStats:stats},token,400);
  const raw=await request(sync,{revision:0},token);
  assert.deepEqual(raw.profile.weaponStats,{});
  const records=[
    {id:'gun1',mode:'tdm',queueType:'match',result:'win',kills:2,assists:0,deaths:0,xpGained:170,creditsGained:160,gunStats:{m4a1:{kills:2,headshots:0}}},
    {id:'gun2',mode:'tdm',queueType:'bot',result:'loss',kills:1,assists:0,deaths:1,xpGained:100,creditsGained:70,gunStats:{m4a1:{kills:1,headshots:1}}}
  ];
  await request(sync,{revision:1,records},token,400);
  await request('/api/matches/bot/sync',{revision:1,records},token,410);
  for(const r of records)Object.assign(r,{queueType:'bot',id:'bot_0000'+r.id,mapId:'port_s',seconds:30,scoreBlue:0,scoreRed:0,
    headshots:r.gunStats.m4a1.headshots,humanKills:0,botKills:r.kills,creditsGained:999999,xpGained:999999});
  await request('/api/matches/bot/sync',{revision:1,records},token,410);
  records.forEach((r,i)=>Object.assign(r,{creditsGained:i?70:160,xpGained:i?100:170}));
  const saved=await seed(uid,{revision:1,records,equipGunSkin:{id:'m4a1',key:'tide'}});
  assert.equal(saved.profile.revision,2);
  await request(sync,{revision:0},token,409);
  await request(sync,{revision:2,credits:999999},token,400);
  await request(sync,{revision:2,level:-1},token,400);
  await request(sync,{credits:99},token,409);
  assert.deepEqual(saved.profile.weaponStats,stats);
  await request('/api/matches/record',{mode:'practice',mapId:'range_practice',kills:3,result:'win'},token,410);
  await request('/api/matches/record',{kills:3,result:'win'},token,410);
  const login = await request('/api/auth/login',account);
  const me = await request('/api/auth/me',undefined,login.token);
  assert.equal(me.account.vehicleCourses[3],true);
  assert.equal(me.account.avatarId,'reaper');
  assert.equal(me.profile.credits,480);
  assert.equal(me.profile.matchHistory.length,2);
  assert.deepEqual(me.profile.weaponStats,stats);
  assert.equal(me.profile.gunSkins.m4a1,'tide');
  const legacyPath = '/api/profile/' + uid;
  await request(legacyPath,undefined,null,401);
  await request('/api/profile/other',undefined,login.token,403);
  const legacy = await request(legacyPath,undefined,login.token);
  assert.deepEqual(legacy.data,me.profile);
  const path='/api/purchases';
  const order={sku:'visors:violet',expectedPrice:250,revision:me.profile.revision,requestId:'http_test_order'};
  await request(path,order,null,401);
  for(const sku of ['weapon:mp5','weapon:awp','weapon:rpg']){
   assert.equal((await request(path,{...order,sku},login.token,400)).code,'UNAVAILABLE');
   await request('/api/shop/wishes',{sku,saved:true},login.token,400);
  }
  assert.deepEqual((await request(path,undefined,login.token)).purchases,[]);
  await request(path,undefined,null,401);
  const other=await request('/api/auth/register',{...account,username:'another_account'});
  const wish='/api/shop/wishes';
  await request(wish,undefined,null,401);
  await request(wish,{sku:'visors:violet',saved:true},null,401);
  for(const sku of ['__proto__','weapon:knife','outfit:polar',{},null]){
    await request(wish,{sku,saved:true},login.token,400);
  }
  await request(wish,{sku:'visors:crimson',saved:1},login.token,400);
  for(let i=0;i<2;i++)assert.deepEqual((await request(wish,{uid,sku:'visors:crimson',saved:true},other.token)).wishes,['visors:crimson']);
  assert.deepEqual((await request(wish,undefined,login.token)).wishes,[]);
  assert.deepEqual((await request(wish,{sku:'visors:crimson',saved:false},other.token)).wishes,[]);
  console.log('PASS 心愿单鉴权、非法商品、账号隔离、幂等添加与删除');
  await request(path,{...order,revision:0,uid},other.token,400);
  assert.equal((await request(path,{...order,expectedPrice:1},login.token,409)).code,'PRICE_CHANGED');
  const bought=await request(path,order,login.token);
  assert.equal(bought.profile.credits,230);
  assert.deepEqual((await request(path,order,login.token)).receipt,bought.receipt);
  assert.deepEqual((await request(path,undefined,login.token)).purchases,[bought.receipt]);
  assert.deepEqual((await request(path,undefined,other.token)).purchases,[]);
  console.log('PASS 本机 HTTP 订单身份、核价、重复提交及流水隔离');
  console.log('PASS 本机 HTTP 注册、登录、头像、档案同步、战绩、旧版读取和登录校验');
} finally {
  if (child.exitCode === null) child.kill('SIGKILL');
  await exited;
}
