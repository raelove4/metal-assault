import http from 'http';
import express from 'express';
import colyseus from 'colyseus';
import { MatchRoom } from './rooms/MatchRoom.js';
import { loadProfile, saveProfile } from './services/db.js';
import {
  ensureAuthIndexes,
  registerAccount,
  loginAccount,
  getSessionByToken,
  updateAccountNickname,
  updateAccountAvatar,
  syncAccountProfile,
  appendMatchRecord
} from './services/auth.js';

const { Server } = colyseus;
const PORT = Number(process.env.PORT || 2567);

const app = express();
app.use(express.json({ limit: '2mb' }));

// CORS 白名单（上线后如需严格限制可使用）
const ALLOWED_ORIGINS = [
  'https://www.metalassault.online',
  'https://metalassault.online',
  'https://metal-assault-server.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5500'
];

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
  }
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// 云平台健康检查接口（Render 保活/探针用）
app.get('/health', (_req, res) => {
  res.json({ ok: true, time: Date.now() });
});

// 必须放在 /api/profile/:uid 之前
app.post('/api/profile/sync', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = await getSessionByToken(token);
    if (!session) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });

    const profile = await syncAccountProfile(session.account.uid, req.body || {});
    res.json({ ok: true, profile });
  } catch (err) {
    console.error('[Auth] 同步存档失败:', err);
    res.status(500).json({ ok: false, error: '服务器同步存档失败' });
  }
});

// [预留接口] 云端存档读写 HTTP 路由（后续接数据库直接启用）
app.get('/api/profile/:uid', async (req, res) => {
  const data = await loadProfile(req.params.uid);
  res.json({ ok: true, data });
});

app.post('/api/account/avatar', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = await getSessionByToken(token);
    if (!session) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });

    const { avatarId, avatarUrl } = req.body || {};
    const result = await updateAccountAvatar(session.account.uid, { avatarId, avatarUrl });
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    console.error('[Auth] 更新头像失败:', err);
    res.status(500).json({ ok: false, error: '服务器更新头像失败' });
  }
});

const httpServer = http.createServer(app);
const gameServer = new Server({ server: httpServer });

gameServer.define('match', MatchRoom).filterBy(['isPrivate', 'modeId', 'mapId', 'fillBots']);

ensureAuthIndexes().catch(err => console.error('[Auth] 索引初始化失败:', err.message));

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Colyseus 联机服务器已启动: ws://0.0.0.0:${PORT}`);
});

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return res.status(401).json({ ok: false, error: '未登录' });
  getSessionByToken(token)
    .then(session => {
      if (!session) return res.status(401).json({ ok: false, error: '登录已过期' });
      req.session = session;
      next();
    })
    .catch(next);
}

app.post('/api/auth/register', async (req, res) => {
  const out = await registerAccount(req.body || {});
  res.status(out.ok ? 200 : 400).json(out);
});

app.post('/api/auth/login', async (req, res) => {
  const out = await loginAccount(req.body || {});
  res.status(out.ok ? 200 : 401).json(out);
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ ok: true, account: req.session.account, profile: req.session.profile });
});

app.post('/api/account/nickname', requireAuth, async (req, res) => {
  const nickname = await updateAccountNickname(req.session.account.uid, req.body?.nickname);
  if (!nickname) return res.status(400).json({ ok: false, error: '昵称不能为空' });
  res.json({ ok: true, nickname });
});

app.post('/api/account/avatar', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = await getSessionByToken(token);
    if (!session) return res.status(401).json({ ok: false, error: '未登录或登录已过期' });

    const { avatarId, avatarUrl } = req.body || {};
    const result = await updateAccountAvatar(session.account.uid, { avatarId, avatarUrl });
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    console.error('[Auth] 更新头像失败:', err);
    res.status(500).json({ ok: false, error: '服务器更新头像失败' });
  }
});

app.post('/api/profile/sync', requireAuth, async (req, res) => {
  const profile = await syncAccountProfile(req.session.account.uid, req.body || {});
  res.json({ ok: true, profile });
});

app.post('/api/matches/record', requireAuth, async (req, res) => {
  const out = await appendMatchRecord(req.session.account.uid, req.body || {});
  res.json({ ok: true, ...out });
});