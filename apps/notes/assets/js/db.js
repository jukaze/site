import { DB_NAME, DB_VERSION, STORES } from './constants.js';

let dbInstance = null;
let dbPromise = null;
let pendingSnapshot = null;
let pendingWaiters = [];
let isFlushing = false;

function openDatabase() {
  if (dbInstance) return Promise.resolve(dbInstance);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      dbPromise = null;
      reject(new Error('IndexedDB não suportado neste navegador.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORES.FOLDERS)) {
        db.createObjectStore(STORES.FOLDERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.NOTES)) {
        const notesStore = db.createObjectStore(STORES.NOTES, { keyPath: 'id' });
        notesStore.createIndex('folderId', 'folderId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.TRASH)) {
        db.createObjectStore(STORES.TRASH, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      dbInstance = db;
      db.onversionchange = () => {
        db.close();
        dbInstance = null;
        dbPromise = null;
      };
      db.onclose = () => {
        dbInstance = null;
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Falha ao abrir o IndexedDB.'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('Abertura do IndexedDB bloqueada por outra aba.'));
    };
  });

  return dbPromise;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Erro na operação do IndexedDB.'));
  });
}

function orderByIds(items, orderedIds) {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const ordered = [];
  for (const id of orderedIds) {
    if (byId.has(id)) {
      ordered.push(byId.get(id));
      byId.delete(id);
    }
  }
  for (const leftover of byId.values()) {
    ordered.push(leftover);
  }
  return ordered;
}

function cloneSnapshot(snapshot) {
  return JSON.parse(JSON.stringify(snapshot));
}

function writeSnapshot(db, data) {
  return new Promise((resolve, reject) => {
    const storeNames = [STORES.FOLDERS, STORES.NOTES, STORES.TRASH, STORES.META];
    const tx = db.transaction(storeNames, 'readwrite');

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao gravar no IndexedDB.'));
    tx.onabort = () => reject(tx.error || new Error('Transação abortada no IndexedDB.'));

    const foldersStore = tx.objectStore(STORES.FOLDERS);
    const notesStore = tx.objectStore(STORES.NOTES);
    const trashStore = tx.objectStore(STORES.TRASH);
    const metaStore = tx.objectStore(STORES.META);

    foldersStore.clear();
    data.folders.forEach((folder) => foldersStore.put(folder));

    notesStore.clear();
    data.notes.forEach((note) => notesStore.put(note));

    trashStore.clear();
    data.trash.forEach((item) => trashStore.put(item));

    metaStore.put({ key: 'initialized', value: true });
    metaStore.put({ key: 'activeNoteId', value: data.activeNoteId ?? null });
    metaStore.put({ key: 'viewMode', value: data.viewMode });
    metaStore.put({ key: 'theme', value: data.theme });
    metaStore.put({ key: 'folderOrder', value: data.folders.map((f) => f.id) });
    metaStore.put({ key: 'noteOrder', value: data.notes.map((n) => n.id) });
    metaStore.put({ key: 'trashOrder', value: data.trash.map((t) => t.id) });
  });
}

async function flushQueue() {
  if (isFlushing) return;
  isFlushing = true;

  try {
    while (pendingSnapshot !== null) {
      const snapshot = pendingSnapshot;
      const waiters = pendingWaiters;
      pendingSnapshot = null;
      pendingWaiters = [];

      try {
        const db = dbInstance || (await openDatabase());
        await writeSnapshot(db, snapshot);
        waiters.forEach(({ resolve }) => resolve());
      } catch (err) {
        waiters.forEach(({ reject }) => reject(err));
      }
    }
  } finally {
    isFlushing = false;
  }
}

export async function loadAppState() {
  const db = await openDatabase();
  const storeNames = [STORES.FOLDERS, STORES.NOTES, STORES.TRASH, STORES.META];
  const tx = db.transaction(storeNames, 'readonly');

  const [rawFolders, rawNotes, rawTrash, rawMeta] = await Promise.all([
    requestToPromise(tx.objectStore(STORES.FOLDERS).getAll()),
    requestToPromise(tx.objectStore(STORES.NOTES).getAll()),
    requestToPromise(tx.objectStore(STORES.TRASH).getAll()),
    requestToPromise(tx.objectStore(STORES.META).getAll())
  ]);

  const meta = new Map(rawMeta.map((entry) => [entry.key, entry.value]));
  if (!meta.get('initialized')) {
    return null;
  }

  return {
    folders: orderByIds(rawFolders, meta.get('folderOrder')),
    notes: orderByIds(rawNotes, meta.get('noteOrder')),
    trash: orderByIds(rawTrash, meta.get('trashOrder')),
    activeNoteId: meta.get('activeNoteId') ?? null,
    viewMode: meta.get('viewMode'),
    theme: meta.get('theme')
  };
}

export function saveAppState(snapshot) {
  pendingSnapshot = cloneSnapshot(snapshot);
  return new Promise((resolve, reject) => {
    pendingWaiters.push({ resolve, reject });
    flushQueue();
  });
}
