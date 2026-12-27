import { MongoClient } from 'mongodb';

// 服务端数据库适配器（支持：memory / mongodb）
const DB_PROVIDER = process.env.DB_PROVIDER || 'memory';
const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB = process.env.MONGODB_DB || 'metal_assault';

if(DB_PROVIDER==='mongodb'&&!MONGODB_URI)throw new Error('DB_PROVIDER=mongodb 需要配置 MONGODB_URI');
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
    clientPromise = client.connect().catch(e=>{clientPromise=null;throw e});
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
    {
      const col = await getProfilesCollection();
      // 隐藏 MongoDB 自带的 _id 字段，直接返回干净的存档对象
      const doc = await col.findOne({ uid }, { projection: { _id: 0 } });
      return doc || null;
    }
  }

  return memoryStore.get(uid) || null;
}

export async function saveProfile(uid, profileData, expected) {
  if (!uid || !profileData) return false;

  // 防止前端误传 _id 导致更新冲突
  const { _id, ...cleanData } = profileData;
  const payload = {
    ...cleanData,
    uid,
    updatedAt: Date.now()
  };

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    {
      const col = await getProfilesCollection();
      // 首次迁移的旧档案没有 revision 字段。同一 uid 只允许一个写请求成功。
      const filter=expected==null?{uid}:expected===0
        ?{uid,$or:[{revision:0},{revision:{$exists:false}}]}:{uid,revision:expected};
      const result=await col.updateOne(filter,{$set:payload},{upsert:expected==null});
      return result.matchedCount===1||result.upsertedCount===1;
    }
  }

  if(expected!=null&&(memoryStore.get(uid)?.revision??0)!==expected)return false;
  memoryStore.set(uid, payload);
  return true;
}