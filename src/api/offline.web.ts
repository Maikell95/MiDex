// Versión web/escritorio de offline.ts: misma estrategia, pero la caché vive en IndexedDB
// (expo-file-system no existe fuera de Android/iOS).

const TTL_MS = 24 * 60 * 60 * 1000;
const DB_NAME = 'midex';
const STORE = 'pkdxdata';

type Entry = { t: number; data: unknown };

let dbP: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbP) {
    dbP = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbP;
}

async function getEntry(key: string): Promise<Entry | null> {
  try {
    const d = await db();
    return await new Promise((resolve, reject) => {
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as Entry) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function putEntry(key: string, data: unknown) {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ t: Date.now(), data }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* si no se puede guardar, seguimos igualmente */
  }
}

const refreshing = new Set<string>();
function backgroundRefresh<T>(key: string, fetchFresh: () => Promise<T>, staleOrMissing: boolean) {
  if (!staleOrMissing || refreshing.has(key)) return;
  refreshing.add(key);
  fetchFresh()
    .then((data) => putEntry(key, data))
    .catch(() => {})
    .finally(() => refreshing.delete(key));
}

export async function offlineJson<T>(
  key: string,
  bundled: () => T,
  fetchFresh: () => Promise<T>,
): Promise<T> {
  const e = await getEntry(key);
  const stale = !e || Date.now() - e.t > TTL_MS;
  backgroundRefresh(key, fetchFresh, stale);
  return (e?.data as T) ?? bundled();
}

const memCache: Record<string, Promise<unknown>> = {};
export function cachedJson<T>(key: string, fetchFresh: () => Promise<T>): Promise<T> {
  if (key in memCache) return memCache[key] as Promise<T>;
  const k = 'comp_' + key.replace(/[^a-z0-9]+/gi, '_');

  const p = (async () => {
    const e = await getEntry(k);
    if (e) {
      backgroundRefresh(k, fetchFresh, Date.now() - e.t > TTL_MS);
      return e.data as T;
    }
    const fresh = await fetchFresh();
    await putEntry(k, fresh);
    return fresh;
  })();

  memCache[key] = p;
  p.catch(() => delete memCache[key]);
  return p as Promise<T>;
}

// Guarda `data` bajo la misma clave que usa cachedJson (para cachés que se actualizan desde la app).
export async function saveCachedJson(key: string, data: unknown): Promise<void> {
  await putEntry('comp_' + key.replace(/[^a-z0-9]+/gi, '_'), data);
}
