import type { OneLinerItem } from '../types/medical.ts';

const DB_NAME = 'medsurge_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'fcps1_oneliners';
const CACHE_KEY = 'all_items_v1';
const META_KEY = 'medsurge_fcps1_oneliner_offline_meta_v1';
const LEGACY_STORAGE_KEY = 'medsurge_fcps1_oneliner_offline_v1';

export interface OfflineOneLinerSnapshot {
  syncedAt: string;
  count: number;
  items: OneLinerItem[];
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveOfflineOneLinersToCache(
  items: OneLinerItem[],
  syncedAt: string
): Promise<void> {
  const payload: OfflineOneLinerSnapshot = {
    syncedAt,
    count: items.length,
    items,
  };

  try {
    localStorage.setItem(META_KEY, JSON.stringify({ syncedAt, count: items.length }));
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    /* ignore quota limits for compact metadata */
  }

  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(payload, CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
    });
    db.close();
  } catch {
    // Graceful fallback: store a compact subset if IndexedDB is blocked in private mode
    try {
      const compactSubset = items.slice(0, 500);
      localStorage.setItem(
        LEGACY_STORAGE_KEY,
        JSON.stringify({ syncedAt, count: compactSubset.length, items: compactSubset })
      );
    } catch {
      /* ignore */
    }
  }
}

export async function loadOfflineOneLinersFromCache(): Promise<OfflineOneLinerSnapshot | null> {
  try {
    const db = await openOfflineDb();
    const result = await new Promise<OfflineOneLinerSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CACHE_KEY);
      req.onsuccess = () => resolve((req.result as OfflineOneLinerSnapshot) || null);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
    });
    db.close();
    if (result && Array.isArray(result.items) && result.items.length > 0) {
      return result;
    }
  } catch {
    /* fall through to legacy localStorage check */
  }

  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineOneLinerSnapshot>;
    if (Array.isArray(parsed.items) && parsed.items.length > 0) {
      return {
        syncedAt: parsed.syncedAt || '',
        count: parsed.items.length,
        items: parsed.items,
      };
    }
  } catch {
    /* ignore */
  }

  return null;
}
