const DB_NAME = 'tarefas_pwa_db';
const DB_VERSION = 1;

export const STORE_TASKS = 'tasks';
export const STORE_TAGS = 'tags';
export const STORE_META = 'meta';

export const META_STATE_INIT = 'state_initialized';
export const META_MIGRATED = 'migrated_from_localstorage_v1';
export const META_THEME = 'theme';
export const META_NOTIFICATIONS = 'notifications';
export const META_WELCOMED = 'welcomed';

let dbPromise = null;
let writeChain = Promise.resolve();

export function isIndexedDbAvailable() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

function reqDone(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

function enqueueWrite(taskFn) {
  const next = writeChain.then(taskFn, taskFn);
  writeChain = next.catch(() => {});
  return next;
}

export function openAppDb() {
  if (!isIndexedDbAvailable()) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        db.createObjectStore(STORE_TASKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TAGS)) {
        db.createObjectStore(STORE_TAGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB'));
    };

    req.onblocked = () => {
      // Wait for other tabs to close older connection
    };
  });

  return dbPromise;
}

export async function getMeta(key, fallback = null) {
  try {
    const db = await openAppDb();
    if (!db) return fallback;
    const tx = db.transaction(STORE_META, 'readonly');
    const record = await reqDone(tx.objectStore(STORE_META).get(key));
    return record && 'value' in record ? record.value : fallback;
  } catch {
    return fallback;
  }
}

export async function setMeta(key, value) {
  let snapshot;
  try {
    snapshot = value === undefined ? null : JSON.parse(JSON.stringify(value));
  } catch {
    snapshot = value;
  }
  return enqueueWrite(async () => {
    try {
      const db = await openAppDb();
      if (!db) return false;
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value: snapshot });
      await txDone(tx);
      return true;
    } catch {
      return false;
    }
  });
}

export async function loadAppState() {
  try {
    const db = await openAppDb();
    if (!db) return { initialized: false, tasks: [], tags: [] };

    const tx = db.transaction([STORE_TASKS, STORE_TAGS, STORE_META], 'readonly');
    const [tasks, tags, initRecord] = await Promise.all([
      reqDone(tx.objectStore(STORE_TASKS).getAll()),
      reqDone(tx.objectStore(STORE_TAGS).getAll()),
      reqDone(tx.objectStore(STORE_META).get(META_STATE_INIT)),
    ]);

    const initialized = Boolean(initRecord && initRecord.value) ||
      (Array.isArray(tasks) && tasks.length > 0) ||
      (Array.isArray(tags) && tags.length > 0);

    return {
      initialized,
      tasks: Array.isArray(tasks) ? tasks : [],
      tags: Array.isArray(tags) ? tags : [],
    };
  } catch {
    return { initialized: false, tasks: [], tags: [] };
  }
}

export function saveAppState(data) {
  // Snapshot synchronously so queued writes always reflect the exact state at emit time
  let tasksSnapshot = [];
  let tagsSnapshot = [];
  try {
    tasksSnapshot = JSON.parse(JSON.stringify(Array.isArray(data?.tasks) ? data.tasks : []));
    tagsSnapshot = JSON.parse(JSON.stringify(Array.isArray(data?.tags) ? data.tags : []));
  } catch {
    tasksSnapshot = Array.isArray(data?.tasks) ? data.tasks.map((t) => ({ ...t })) : [];
    tagsSnapshot = Array.isArray(data?.tags) ? data.tags.map((t) => ({ ...t })) : [];
  }

  return enqueueWrite(async () => {
    try {
      const db = await openAppDb();
      if (!db) return false;
      const tx = db.transaction([STORE_TASKS, STORE_TAGS, STORE_META], 'readwrite');
      const taskStore = tx.objectStore(STORE_TASKS);
      const tagStore = tx.objectStore(STORE_TAGS);
      const metaStore = tx.objectStore(STORE_META);

      taskStore.clear();
      for (const task of tasksSnapshot) {
        if (task && typeof task.id === 'string' && task.id) {
          taskStore.put(task);
        }
      }

      tagStore.clear();
      for (const tag of tagsSnapshot) {
        if (tag && typeof tag.id === 'string' && tag.id) {
          tagStore.put(tag);
        }
      }

      metaStore.put({ key: META_STATE_INIT, value: true });
      await txDone(tx);
      return true;
    } catch {
      return false;
    }
  });
}

function readLegacyLocalStorage(key) {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function removeLegacyLocalStorage(key) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/**
 * One-time atomic migration from legacy localStorage keys into IndexedDB.
 * Legacy keys are only deleted after the IndexedDB transaction commits successfully.
 */
export async function migrateLegacyLocalStorage({
  stateKey,
  notificationsKey,
  themeKey,
  welcomedKey,
}) {
  if (!isIndexedDbAvailable()) return { migrated: false };

  return enqueueWrite(async () => {
    try {
      const db = await openAppDb();
      if (!db) return { migrated: false };

      const checkTx = db.transaction([STORE_META, STORE_TASKS, STORE_TAGS], 'readonly');
      const [migratedRec, initRec, taskCount, tagCount] = await Promise.all([
        reqDone(checkTx.objectStore(STORE_META).get(META_MIGRATED)),
        reqDone(checkTx.objectStore(STORE_META).get(META_STATE_INIT)),
        reqDone(checkTx.objectStore(STORE_TASKS).count()),
        reqDone(checkTx.objectStore(STORE_TAGS).count()),
      ]);

      if (migratedRec && migratedRec.value) {
        return { migrated: false, alreadyMigrated: true };
      }

      const rawState = stateKey ? readLegacyLocalStorage(stateKey) : null;
      const rawNotifs = notificationsKey ? readLegacyLocalStorage(notificationsKey) : null;
      const rawTheme = themeKey ? readLegacyLocalStorage(themeKey) : null;
      const rawWelcomed = welcomedKey ? readLegacyLocalStorage(welcomedKey) : null;

      let parsedState = null;
      if (rawState) {
        try {
          const obj = JSON.parse(rawState);
          if (obj && Array.isArray(obj.tasks) && Array.isArray(obj.tags)) {
            parsedState = obj;
          }
        } catch {
          // malformed legacy state
        }
      }

      let parsedNotifs = null;
      if (rawNotifs) {
        try {
          const obj = JSON.parse(rawNotifs);
          if (obj && typeof obj === 'object') {
            parsedNotifs = obj;
          }
        } catch {
          // malformed legacy prefs
        }
      }

      const dbIsEmpty = !(initRec && initRec.value) && taskCount === 0 && tagCount === 0;
      const writeTx = db.transaction([STORE_TASKS, STORE_TAGS, STORE_META], 'readwrite');
      const taskStore = writeTx.objectStore(STORE_TASKS);
      const tagStore = writeTx.objectStore(STORE_TAGS);
      const metaStore = writeTx.objectStore(STORE_META);

      let migratedState = false;
      if (parsedState && dbIsEmpty) {
        for (const task of parsedState.tasks) {
          if (task && typeof task.id === 'string' && task.id) {
            taskStore.put(task);
          }
        }
        for (const tag of parsedState.tags) {
          if (tag && typeof tag.id === 'string' && tag.id) {
            tagStore.put(tag);
          }
        }
        metaStore.put({ key: META_STATE_INIT, value: true });
        migratedState = true;
      }

      if (parsedNotifs) {
        metaStore.put({ key: META_NOTIFICATIONS, value: parsedNotifs });
      }

      if (rawTheme === 'auto' || rawTheme === 'light' || rawTheme === 'dark') {
        metaStore.put({ key: META_THEME, value: rawTheme });
      }

      if (rawWelcomed === 'true') {
        metaStore.put({ key: META_WELCOMED, value: true });
      }

      metaStore.put({
        key: META_MIGRATED,
        value: {
          at: new Date().toISOString(),
          migratedState,
        },
      });

      await txDone(writeTx);

      // Remove legacy localStorage keys only after successful IndexedDB commit
      if (stateKey && rawState !== null) removeLegacyLocalStorage(stateKey);
      if (notificationsKey && rawNotifs !== null) removeLegacyLocalStorage(notificationsKey);
      if (themeKey && rawTheme !== null) removeLegacyLocalStorage(themeKey);
      if (welcomedKey && rawWelcomed !== null) removeLegacyLocalStorage(welcomedKey);

      return { migrated: true, migratedState };
    } catch {
      return { migrated: false };
    }
  });
}

export function flushPendingWrites() {
  return writeChain;
}
