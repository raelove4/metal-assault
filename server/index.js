import http from 'http';
import express from 'express';
import colyseus from 'colyseus';
import { MatchRoom } from './rooms/MatchRoom.js';
import { loadProfile, saveProfile } from './services/db.js';

const { Server } = colyseus;
const PORT = Number(process.env.PORT || 2567);

const app = express();
app.use(express.json());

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

// [预留接口] 云端存档读写 HTTP 路由（后续接数据库直接启用）
app.get('/api/profile/:uid', async (req, res) => {
  const data = await loadProfile(req.params.uid);
  res.json({ ok: true, data });
});

app.post('/api/profile/:uid', async (req, res) => {
  const ok = await saveProfile(req.params.uid, req.body);
  res.json({ ok });
});

const httpServer = http.createServer(app);
const gameServer = new Server({ server: httpServer });

gameServer.define('match', MatchRoom);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Colyseus 联机服务器已启动: ws://0.0.0.0:${PORT}`);
});