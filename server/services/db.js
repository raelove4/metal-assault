import {migrateParts} from '../../js/shared/items.js';
import {rankIndex,normalizeRank} from '../../js/config/rankData.js';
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

// 好友及申请只批量读取公开军衔，不返回其他存档内容。
export async function publicRanks(ids){
  if(!ids.length)return new Map();
  const rows=DB_PROVIDER==='mongodb'&&MONGODB_URI?
    await (await getProfilesCollection()).find({uid:{$in:ids}},{projection:{_id:0,uid:1,level:1}}).toArray():
    ids.map(uid=>({uid,level:memoryStore.get(uid)?.level}));
  return new Map(rows.map(p=>[p.uid,rankIndex(p.level)]));
}

export async function loadProfile(uid) {
  if (!uid) return null;

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    {
      const col = await getProfilesCollection();
      // 隐藏 MongoDB 自带的 _id 字段，直接返回干净的存档对象
      const doc = await col.findOne({ uid }, { projection: { _id: 0 } });
      return migrateParts(normalizeRank(doc)) || null;
    }
  }

  return migrateParts(normalizeRank(memoryStore.get(uid))) || null;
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
// 先持久化整场结果，再分别提交账号。完成标记可重试，经济去重始终依赖账号内的 paid。
const games=new Map();
let collection;
async function results(){
  if(!collection){
    await getProfilesCollection();
    const c=(await clientPromise).db(MONGODB_DB).collection('matchResults');
    await c.createIndex({open:1,_id:1});
    await c.createIndex({expiresAt:1},{expireAfterSeconds:0});
    collection=c;
  }
  return collection;
}
export async function rememberGame(doc){
  if(DB_PROVIDER==='mongodb'){
    const c=await results();
    await c.updateOne({_id:doc._id},{$setOnInsert:{...doc,open:true}},{upsert:true});
    return c.findOne({_id:doc._id});
  }
  if(!games.has(doc._id))games.set(doc._id,structuredClone(doc));
  return structuredClone(games.get(doc._id));
}
let lastChecked;
export async function pendingGames(){
  if(DB_PROVIDER==='mongodb'){
    const filter=lastChecked?{open:true,_id:{$gt:lastChecked}}:{open:true};
    const batch=await (await results()).find(filter).sort({_id:1}).limit(100).toArray();
    lastChecked=batch.length===100?batch.at(-1)._id:null;
    return batch;
  }
  const pending=[];
  for(const [key,g] of games){
    if(g.expiresAt<=Date.now())games.delete(key);
    else if(g.pending.length)pending.push(structuredClone(g));
  }
  return pending;
}
export async function markSettled(id,uid){
  const expiresAt=new Date(Date.now()+30*86400000);
  if(DB_PROVIDER==='mongodb'){
    const c=await results();
    await c.updateOne({_id:id,pending:uid},[
      {$set:{pending:{$setDifference:['$pending',[uid]]}}},
      {$set:{open:{$ne:['$pending',[]]},expiresAt:{$cond:[{$eq:['$pending',[]]},expiresAt,'$$REMOVE']}}}
    ]);
  }else{
    const g=games.get(id);
    g.pending=g.pending.filter(x=>x!==uid);
    if(!g.pending.length)g.expiresAt=expiresAt;
  }
}
