// Camada de persistência IndexedDB — substitui localStorage com fila sequencial de escrita,
// múltiplas object stores ('items', 'fonts', 'meta') e migração única automática de dados legados.

const DB_NAME = 'escritorio_suite_v1_db';
const DB_VERSION = 1;

const STORE_ITEMS = 'items';
const STORE_FONTS = 'fonts';
const STORE_META = 'meta';

const LEGACY_KEYS = {
  files: 'escritorio_suite_v1_files',
  fonts: 'escritorio_suite_v1_fonts',
  theme: 'escritorio_suite_v1_theme',
  prefs: 'escritorio_suite_v1_explorer_prefs',
};

let dbPromise = null;
let writeQueue = Promise.resolve();
let onWriteError = null;

export function setStorageErrorHandler(fn) {
  onWriteError = typeof fn === 'function' ? fn : null;
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Erro na operação IndexedDB.'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Transação IndexedDB abortada.'));
    tx.onerror = () => reject(tx.error || new Error('Erro na transação IndexedDB.'));
  });
}

export function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB não disponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ITEMS)) {
        db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FONTS)) {
        db.createObjectStore(STORE_FONTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Falha ao abrir IndexedDB.'));
    };
  });
  return dbPromise;
}

export function enqueueDbWrite(taskFn) {
  const next = writeQueue.then(async () => {
    const db = await openDatabase();
    return taskFn(db);
  });
  writeQueue = next.catch((err) => {
    console.error('Erro ao persistir no IndexedDB:', err);
    onWriteError?.(err);
  });
  return next;
}

export function flushStorageWrites() {
  return writeQueue;
}

async function readStoreAll(db, storeName) {
  const tx = db.transaction(storeName, 'readonly');
  const donePromise = txDone(tx);
  const rows = await reqToPromise(tx.objectStore(storeName).getAll());
  await donePromise;
  return Array.isArray(rows) ? rows : [];
}

function consumeLegacyLocalStorage() {
  const legacy = {
    files: null,
    fonts: null,
    theme: null,
    prefs: null,
    foundAny: false,
  };
  try {
    if (typeof window === 'undefined' || !('localStorage' in window)) return legacy;
    const rawFiles = window.localStorage.getItem(LEGACY_KEYS.files);
    if (rawFiles) {
      const parsed = JSON.parse(rawFiles);
      if (Array.isArray(parsed)) {
        legacy.files = parsed;
        legacy.foundAny = true;
      }
    }
    const rawFonts = window.localStorage.getItem(LEGACY_KEYS.fonts);
    if (rawFonts) {
      const parsed = JSON.parse(rawFonts);
      if (Array.isArray(parsed)) {
        legacy.fonts = parsed;
        legacy.foundAny = true;
      }
    }
    const rawTheme = window.localStorage.getItem(LEGACY_KEYS.theme);
    if (rawTheme === 'light' || rawTheme === 'dark') {
      legacy.theme = rawTheme;
      legacy.foundAny = true;
    }
    const rawPrefs = window.localStorage.getItem(LEGACY_KEYS.prefs);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs);
      if (parsed && typeof parsed === 'object') {
        legacy.prefs = parsed;
        legacy.foundAny = true;
      }
    }
  } catch {
    // ignora localStorage indisponível ou corrompido
  }
  return legacy;
}

function clearLegacyLocalStorage() {
  try {
    if (typeof window === 'undefined' || !('localStorage' in window)) return;
    Object.values(LEGACY_KEYS).forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // noop
  }
}

export async function initIndexedDB() {
  const db = await openDatabase();
  let items = await readStoreAll(db, STORE_ITEMS);
  let fonts = await readStoreAll(db, STORE_FONTS);
  let metaRows = await readStoreAll(db, STORE_META);
  const metaMap = new Map(metaRows.map((m) => [m.key, m.value]));

  // Migração automática única caso existam dados antigos no localStorage
  if (!metaMap.get('migrated_from_localstorage')) {
    const legacy = consumeLegacyLocalStorage();
    if (legacy.foundAny) {
      const tx = db.transaction([STORE_ITEMS, STORE_FONTS, STORE_META], 'readwrite');
      if (items.length === 0 && Array.isArray(legacy.files) && legacy.files.length) {
        const st = tx.objectStore(STORE_ITEMS);
        for (const it of legacy.files) {
          if (it && it.id) st.put(it);
        }
        items = legacy.files;
      }
      if (fonts.length === 0 && Array.isArray(legacy.fonts) && legacy.fonts.length) {
        const st = tx.objectStore(STORE_FONTS);
        for (const f of legacy.fonts) {
          if (f && f.id) st.put(f);
        }
        fonts = legacy.fonts;
      }
      const metaStore = tx.objectStore(STORE_META);
      if (legacy.theme && !metaMap.has('theme')) {
        metaStore.put({ key: 'theme', value: legacy.theme });
        metaMap.set('theme', legacy.theme);
      }
      if (legacy.prefs && !metaMap.has('explorer_prefs')) {
        metaStore.put({ key: 'explorer_prefs', value: legacy.prefs });
        metaMap.set('explorer_prefs', legacy.prefs);
      }
      metaStore.put({ key: 'migrated_from_localstorage', value: true });
      metaMap.set('migrated_from_localstorage', true);
      await txDone(tx);
      clearLegacyLocalStorage();
    } else {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: 'migrated_from_localstorage', value: true });
      await txDone(tx);
      metaMap.set('migrated_from_localstorage', true);
    }
  }

  return { items, fonts, meta: metaMap };
}

// ---------- Operações em 'items' ----------

export function idbPutItem(item) {
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    tx.objectStore(STORE_ITEMS).put(item);
    await txDone(tx);
  });
}

export function idbPutItems(list) {
  if (!list || !list.length) return Promise.resolve();
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    const st = tx.objectStore(STORE_ITEMS);
    for (const item of list) {
      if (item && item.id) st.put(item);
    }
    await txDone(tx);
  });
}

export function idbDeleteItems(ids) {
  const list = Array.isArray(ids) ? ids : [ids];
  if (!list.length) return Promise.resolve();
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    const st = tx.objectStore(STORE_ITEMS);
    for (const id of list) {
      if (id) st.delete(id);
    }
    await txDone(tx);
  });
}

export function idbReplaceAllItems(list) {
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    const st = tx.objectStore(STORE_ITEMS);
    st.clear();
    for (const item of list || []) {
      if (item && item.id) st.put(item);
    }
    await txDone(tx);
  });
}

// ---------- Operações em 'fonts' ----------

export function idbPutFont(font) {
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_FONTS, 'readwrite');
    tx.objectStore(STORE_FONTS).put(font);
    await txDone(tx);
  });
}

export function idbDeleteFont(id) {
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_FONTS, 'readwrite');
    tx.objectStore(STORE_FONTS).delete(id);
    await txDone(tx);
  });
}

export function idbReplaceAllFonts(list) {
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_FONTS, 'readwrite');
    const st = tx.objectStore(STORE_FONTS);
    st.clear();
    for (const f of list || []) {
      if (f && f.id) st.put(f);
    }
    await txDone(tx);
  });
}

export function idbPutFonts(list) {
  if (!list || !list.length) return Promise.resolve();
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_FONTS, 'readwrite');
    const st = tx.objectStore(STORE_FONTS);
    for (const f of list) {
      if (f && f.id) st.put(f);
    }
    await txDone(tx);
  });
}

// ---------- Operações em 'meta' ----------

export function idbPutMeta(key, value) {
  return enqueueDbWrite(async (db) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value });
    await txDone(tx);
  });
}

export async function getBrowserStorageEstimate() {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      return await navigator.storage.estimate();
    }
  } catch {
    // noop
  }
  return null;
}
