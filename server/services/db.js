import { MongoClient } from 'mongodb';

// 服务端数据库适配器（支持：memory / mongodb）
const DB_PROVIDER = process.env.DB_PROVIDER || 'memory';
const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB = process.env.MONGODB_DB || 'metal_assault';

const memoryStore = new Map();

let clientPromise = null;
let profilesCol = null;

async function getProfilesCollection() {
  if (profilesCol) return profilesCol;
  if (!MONGODB_URI) {
    throw new Error('未配置环境变量 MONGODB_URI');
  }

  if (!clientPromise) {
    const client = new MongoClient(MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000
    });
    clientPromise = client.connect();
  }

  const connectedClient = await clientPromise;
  const db = connectedClient.db(MONGODB_DB);
  profilesCol = db.collection('profiles');

  // 为 uid 建立唯一索引，保证查询速度且不重复
  await profilesCol.createIndex({ uid: 1 }, { unique: true });
  return profilesCol;
}

export async function loadProfile(uid) {
  if (!uid) return null;

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    try {
      const col = await getProfilesCollection();
      // 隐藏 MongoDB 自带的 _id 字段，直接返回干净的存档对象
      const doc = await col.findOne({ uid }, { projection: { _id: 0 } });
      return doc || null;
    } catch (err) {
      console.error('[DB] loadProfile 失败:', err.message);
      return null;
    }
  }

  return memoryStore.get(uid) || null;
}

export async function saveProfile(uid, profileData) {
  if (!uid || !profileData) return false;

  // 防止前端误传 _id 导致更新冲突
  const { _id, ...cleanData } = profileData;
  const payload = {
    ...cleanData,
    uid,
    updatedAt: Date.now()
  };

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    try {
      const col = await getProfilesCollection();
      await col.updateOne(
        { uid },
        { $set: payload },
        { upsert: true }
      );
      return true;
    } catch (err) {
      console.error('[DB] saveProfile 失败:', err.message);
      return false;
    }
  }

  memoryStore.set(uid, payload);
  return true;
}