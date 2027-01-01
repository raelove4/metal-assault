import {toyPath} from '../js/shared/toyAccess.js';
import {toyOnline,approved,guardTransport} from './services/toyPolicy.js';
import {mountToyIdentity} from './services/toyIdentity.js';
import {renameEnabled} from '../js/config/outfits.js';
import {issue,available} from './services/queue.js';
import {Dispatch as QueueRoom} from './services/queue.js';
import {socialChat} from './services/chat.js';
import {party,partyBadge} from './services/party.js';
import {publicCard,friendBadge,listFriends,changeFriend} from './services/friends.js';
import {CAREER_SCHEMA} from './services/careerMigration.js';
import {startRecovery} from './services/matchResults.js';
import {heartbeat,presence} from './services/sessions.js';
import {purchaseHistory} from '../js/shared/purchases.js';
import {worldTime} from './services/worldTime.js';
import {verifyCourse} from './services/vehicleRules.js';
import { VehicleRoom } from './rooms/VehicleRoom.js';
import http from 'http';
import {BUILD,PROTOCOL} from '../js/shared/version.js';
import { NETWORK_CONFIG } from '../js/config/networkConfig.js';
import express from 'express';
import colyseus from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { MatchRoom } from './rooms/MatchRoom.js';
import {
  markVehicleCourse,
  ensureAuthIndexes,
  registerAccount,
  loginAccount,
  getSessionByToken,
  updateAccountAppearance,
  updateAccountNickname,
  updateAccountAvatar,
  syncAccountProfile,purchaseForAccount,accountWishes,
  recoverRewards, revokeSession
} from './services/auth.js';

const { Server } = colyseus;
const net = NETWORK_CONFIG.server;
const PORT = Number(process.env.PORT || net.defaultPort);

const app = express();
app.use(express.json({ limit: net.httpJsonLimit }));

// CORS 白名单（上线后如需严格限制可使用）
mountToyIdentity(app);
const ALLOWED_ORIGINS = toyOnline?[process.env.TOY_ORIGIN]:net.corsOrigins;

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if(toyOnline)res.vary('Origin').set('Cache-Control','no-store');
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
  }
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  if(toyOnline&&req.path!=='/health'&&!toyPath(req.path))
    return res.status(403).json({ok:false,error:'本平台未开放此功能'});
  next();
});

// 云平台健康检查接口（Render 保活/探针用）
app.get('/api/world-time', (_req,res)=>{
  res.set('Cache-Control','no-store').json({ok:true,...worldTime()});
});

// 目标仅供展示，房间胜负仍按服务端模式配置判定。
import {GAME_MODES as goalModes,goalField,isMatchMode} from '../js/config/modes.js';
import {rules as vehicleGoals} from '../js/config/vehicles.js';
app.get('/api/mode-goals',(_req,res)=>{
  const goals={combined:vehicleGoals.score,armor:vehicleGoals.score};
  for(const m of Object.values(goalModes)){
    if(isMatchMode(m))goals[m.id]=m[goalField(m)];
  }
  res.set('Cache-Control','no-store').json(goals);
});

app.get('/health', (_req, res) => {
  res.set('Cache-Control','no-store');
  res.json({ ok: true, build:BUILD,protocol:PROTOCOL,queue:1,chat:2,party:1,friends:1,careerSchema:CAREER_SCHEMA,vehicleAuthority:1,botAuthority:1,footSimulation:1,infantryActions:1,matchSettlement:1,sessionIdentity:1,profileRevision:1,coinPurchase:1,time: Date.now(), appearanceApi: 1, roomAppearance: 1, damageFloat: 1, combatSync: 2, playerMotion: 1, weaponModels: 1, movementFix: 1, armory: 1, vehicles: 1, vehicleSkins: 1, vehiclePhysics: 1, vehicleFx: 1, vehicleCombat: 1, vehicleSync: 1, vehicleBots: 1, vehicleTraining: 1, vehicleMods: 1, vehicleCareer: 1, vehicleFlow: 1 });
});

const httpServer = http.createServer(app);
const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer,
  ...(toyOnline?{verifyClient:(info,done)=>done(approved(info.req),403)}:{}),
  pingInterval: net.heartbeatIntervalMs, pingMaxRetries: net.heartbeatMaxRetries }) });

guardTransport(httpServer,getSessionByToken);
gameServer.define('dispatch', QueueRoom);
gameServer.define('combined_bot', VehicleRoom);
gameServer.define('match_bot', class BotMatchRoom extends MatchRoom {get botMatch(){return true}});
gameServer.define('combined', VehicleRoom).filterBy(['arena','fillBots']);
gameServer.define('combined_private', VehicleRoom);
gameServer.define('match', MatchRoom).filterBy(['isPrivate', 'modeId', 'mapId', 'fillBots']);

// Express 4 不会自动转发异步回调抛出的异常。
function route(handler) {
  return (req, res, next) => Promise.resolve().then(() => handler(req, res, next)).catch(next);
}

const requireAuth = route(async (req, res, next) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const session = token && await getSessionByToken(token,req.path.startsWith('/api/players/')||req.path==='/api/chat'||req.path==='/api/party'||req.path==='/api/friends'||req.path==='/api/presence'||req.path==='/api/auth/logout');
  if (!session) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });
  req.session = session;
  next();
});

app.post('/api/auth/register', route(async (req, res) => {
  const out = await registerAccount(req.body || {});
  res.status(out.ok ? 200 : 400).json(out);
}));

app.post('/api/auth/login', route(async (req, res) => {
  const out = await loginAccount(req.body || {});
  res.status(out.ok ? 200 : 401).json(out);
}));

app.post('/api/auth/logout',requireAuth,route(async(req,res)=>{
  await revokeSession(req.session.account.uid,req.headers.authorization.slice(7).trim());
  res.json({ok:true});
}));
app.post('/api/presence',requireAuth,(req,res)=>{
  const uid=req.session.account.uid;
  if(!heartbeat(uid,req.body?.connection,req.body?.phase))return res.status(400).json({ok:false});
  res.json({ok:true,state:presence(uid)});
});

app.get('/api/auth/me', requireAuth, route(async (req, res) => {
  res.json({ ok: true, account: req.session.account, profile: await recoverRewards(req.session.account.uid) });
}));

for(const method of ['get','post'])app[method]('/api/chat',requireAuth,route(async(req,res)=>{
 const send=method==='post';
 const result=await socialChat(req.session,send?req.body:req.query,send);
 res.set('Cache-Control','no-store').json({ok:true,...result});
}));

for(const method of ['get','post'])app[method]('/api/party',requireAuth,route(async(req,res)=>{
  res.set('Cache-Control','no-store').json({ok:true,party:await party(req.session,method==='post'?req.body:null)});
}));

app.get('/api/players/:uid',requireAuth,route(async(req,res)=>{
 res.set('Cache-Control','no-store').json({ok:true,player:await publicCard(req.session,req.params.uid)});
}));

app.get('/api/friends',requireAuth,route(async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(req.query.badge==='1')return res.json({ok:true,count:await friendBadge(req.session)+partyBadge(req.session.account.uid)});
  const players=await listFriends(req.session,req.query.q);
  res.json({ok:true,players,party:await party(req.session),count:partyBadge(req.session.account.uid)+players.filter(p=>p.state==='incoming'||p.invite).length});
}));
app.post('/api/friends',requireAuth,route(async(req,res)=>{
  if(req.body?.action==='enter'){
    const uid=req.session.account.uid;
    if(!available(uid)||presence(uid)!=='LOBBY')return res.status(409).json({ok:false,error:'请先结束匹配或退出小队'});
    const invite=(await listFriends(req.session)).find(p=>p.uid===req.body.target)?.invite;
    if(!invite||invite.ticket!==req.body.ticket)return res.status(409).json({ok:false,error:'邀请已失效'});
    await changeFriend(req.session,{...req.body,action:'dismiss'});
    return res.set('Cache-Control','no-store').json({ok:true,visit:issue(uid,invite.id)});
  }
  await changeFriend(req.session,req.body);
  res.set('Cache-Control','no-store').json({ok:true});
}));

const reviewing=new Set();
app.post('/api/account/vehicle-course', requireAuth, route(async (req,res)=>{
  const {uid,vehicleCourses}=req.session.account,{i,log}=req.body||{};
  if(![0,1,2,3,4].includes(i))return res.status(400).json({ok:false});
  if(vehicleCourses[i])return res.json({ok:true});
  if(reviewing.has(uid)||reviewing.size>=4)return res.status(429).json({ok:false});
  reviewing.add(uid);
  try{
    const ok=await verifyCourse(i,log)&&await markVehicleCourse(uid,i);
    res.status(ok?200:422).json({ok});
  }finally{reviewing.delete(uid)}
}));

app.post('/api/account/appearance', requireAuth, route(async (req, res) => {
  const uid = req.session.account.uid;
  if (req.body?.uid !== uid) return res.status(409).json({ ok: false, error: '账号已切换，请刷新' });
  const result = await updateAccountAppearance(uid, req.body.appearance);
  res.status(result.ok ? 200 : 400).json(result);
}));

app.post('/api/account/nickname', requireAuth, route(async (req, res) => {
  if(!renameEnabled)return res.status(403).json({ok:false,error:'暂未开放修改昵称'});
  const nickname = await updateAccountNickname(req.session.account.uid, req.body?.nickname);
  if (!nickname) return res.status(400).json({ ok: false, error: '昵称不能为空' });
  res.json({ ok: true, nickname });
}));

app.post('/api/account/avatar', requireAuth, route(async (req, res) => {
  const result = await updateAccountAvatar(req.session.account.uid, req.body || {});
  res.status(result.ok ? 200 : 400).json(result);
}));

// 旧版客户端仍可按 UID 读取自己的存档，保留原有 data 响应字段。
app.get('/api/profile/:uid', requireAuth, (req, res) => {
  if (req.params.uid !== req.session.account.uid) {
    return res.status(403).json({ ok: false, error: '只能读取自己的存档' });
  }
  res.json({ ok: true, data: req.session.profile });
});

app.get('/api/shop/wishes',requireAuth,route(async(req,res)=>{
  res.set('Cache-Control','no-store').json({ok:true,wishes:await accountWishes(req.session.account.uid)});
}));
app.post('/api/shop/wishes',requireAuth,route(async(req,res)=>{
  const wishes=await accountWishes(req.session.account.uid,req.body??{});
  res.set('Cache-Control','no-store').json({ok:true,wishes});
}));
app.get('/api/purchases',requireAuth,(req,res)=>{
  res.set('Cache-Control','no-store').json({ok:true,purchases:purchaseHistory(req.session.profile)});
});
app.post('/api/purchases',requireAuth,route(async(req,res)=>{
  const {profile,receipt,replayed}=await purchaseForAccount(req.session.account.uid,req.body);
  res.json({ok:true,profile,receipt,replayed});
}));

// 明确列出客户端可写操作，累计战绩、永久授权和余额不属于普通同步。
const writable=new Set(['revision','requestId','presets','vehicleGarage','equippedTracer','equippedVisor',
  'claimId','rerollId','claimAll','claimActivity','equipTitle','equipGunSkin']);
function writeProfile(){
 return route(async(req,res)=>{
  const data=req.body;
  if(data?.revision===undefined)return res.status(409).json({ok:false,error:'请刷新客户端'});
  if(!Number.isSafeInteger(data.revision)||Object.keys(data).some(k=>!writable.has(k)))
    return res.status(400).json({ok:false,error:'请使用新版存档接口'});
  const profile=await syncAccountProfile(req.session.account.uid,data,req.session.account.vehicleCourses);
  res.json({ok:true,profile});
 });
}
app.post('/api/profile/sync',requireAuth,writeProfile());
app.post('/api/matches/bot/sync',requireAuth,(_req,res)=>res.status(410).json({ok:false,error:'正式人机请进入服务器房间'}));
app.post('/api/matches/record',requireAuth,(_req,res)=>res.status(410).json({ok:false,error:'旧战报写入已停用'}));
app.get('/api/matches/:id',requireAuth,(req,res)=>{
  res.set('Cache-Control','no-store');
  const profile=req.session.profile;
  const entry=profile.matchHistory?.find(r=>r.id===req.params.id&&r.summary);
  if(!entry)return res.status(404).json({ok:false});
  res.json({ok:true,entry,profile});
});
startRecovery();

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if(err.chatError||err.friendError)return res.status(err.status).json({ok:false,error:err.message});
  if(err.purchaseError)return res.status(err.status).json({ok:false,code:err.code,error:err.message});
  if(err.status===409)return res.status(409).json({ok:false,error:err.message});
  const status = err.status === 400 || err.status === 413 ? err.status : 500;
  if (status === 500) console.error('[API]', req.path, err.message);
  res.status(status).json({ ok: false, error: status === 500 ? '服务器处理请求失败' : '请求数据无效或过大' });
});

ensureAuthIndexes().catch(err => console.error('[Auth] 索引初始化失败:', err.message));
const host = process.env.BIND_HOST || net.bindHost;
httpServer.listen(PORT, host, () => {
  console.log('Colyseus 联机服务器已启动: ws://' + host + ':' + httpServer.address().port);
});
