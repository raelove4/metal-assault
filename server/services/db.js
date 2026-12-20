// 服务端数据库适配器（支持无缝切换：memory -> supabase / sqlite / bilibili）
const DB_PROVIDER = process.env.DB_PROVIDER || 'memory';
const memoryStore = new Map();

export async function loadProfile(uid) {
  if (!uid) return null;

  if (DB_PROVIDER === 'memory') {
    return memoryStore.get(uid) || null;
  }

  // [预留接口] 接入 Supabase / SQLite / B站云存储时在此实现
  // if (DB_PROVIDER === 'supabase') { ... }
  return null;
}

export async function saveProfile(uid, profileData) {
  if (!uid || !profileData) return false;

  if (DB_PROVIDER === 'memory') {
    memoryStore.set(uid, { ...profileData, updatedAt: Date.now() });
    return true;
  }

  // [预留接口] 写入外部数据库
  return false;
}