// Store central — persistência em IndexedDB, árvore de arquivos, lixeira 30 dias,
// dependências cruzadas e backup JSON seletivo com resolução automática de dependências.

import { uid, deepClone } from './utils.js';
import { buildSeedItems } from './seed.js';
import { getCustomFonts, setCustomFonts } from './fonts.js';
import { createDefaultSvgModel } from './svgModel.js';
import {
  idbPutItem,
  idbPutItems,
  idbDeleteItems,
  idbReplaceAllItems,
  idbPutMeta,
  getBrowserStorageEstimate,
} from './idb.js';

const TRASH_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

let items = [];
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => fn(items));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function estimateSize(item) {
  if (item.type === 'folder') return 0;
  try {
    return new Blob([JSON.stringify(item.content || '')]).size;
  } catch {
    return JSON.stringify(item.content || '').length;
  }
}

function extractReferences(item) {
  const refs = [];
  const seen = new Set();
  const push = (ref) => {
    if (!ref || !ref.targetId) return;
    const key = `${ref.type}:${ref.targetId}:${ref.kind || ''}:${ref.chartId || ''}:${ref.range || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    refs.push(ref);
  };

  if (item.type === 'doc' && item.content?.html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = item.content.html;
    tpl.content.querySelectorAll('[data-ref-id]').forEach((el) => {
      const targetId = el.getAttribute('data-ref-id');
      const rType = el.getAttribute('data-ref-type') || '';
      const target = getItemById(targetId);
      push({
        type: target?.type || (rType.startsWith('sheet') ? 'sheet' : rType),
        targetId,
        kind: rType,
        sheetId: el.getAttribute('data-ref-sheet') || undefined,
        range: el.getAttribute('data-ref-range') || undefined,
        chartId: el.getAttribute('data-ref-chart') || undefined,
      });
    });
    tpl.content.querySelectorAll('[data-asset-id]').forEach((el) => {
      const targetId = el.getAttribute('data-asset-id');
      const target = getItemById(targetId);
      push({
        type: target?.type || 'image',
        targetId,
        kind: 'asset',
      });
    });
    if (item.content.fontFamily && item.content.fontFamily.startsWith('font_')) {
      push({ type: 'font', targetId: item.content.fontFamily, kind: 'font' });
    }
    tpl.content.querySelectorAll('[data-font-id]').forEach((el) => {
      const fid = el.getAttribute('data-font-id');
      if (fid && fid.startsWith('font_')) {
        push({ type: 'font', targetId: fid, kind: 'font' });
      }
    });
  } else if (item.type === 'slide' && Array.isArray(item.content?.slides)) {
    for (const slide of item.content.slides) {
      for (const el of slide.elements || []) {
        if (el.refId) {
          const target = getItemById(el.refId);
          push({
            type: target?.type || (el.type === 'sheet-chart' || el.type === 'sheet-table' ? 'sheet' : el.type),
            targetId: el.refId,
            kind: el.type,
            chartId: el.chartId,
            range: el.range,
          });
        }
        if (el.fontFamily && el.fontFamily.startsWith('font_')) {
          push({ type: 'font', targetId: el.fontFamily, kind: 'font' });
        }
      }
    }
  } else if (item.type === 'svg' && Array.isArray(item.content?.layers)) {
    for (const layer of item.content.layers) {
      for (const el of layer.elements || []) {
        if (el.fontFamily && el.fontFamily.startsWith('font_')) {
          push({ type: 'font', targetId: el.fontFamily, kind: 'font' });
        }
      }
    }
  }

  return refs;
}

export async function initStore(initialItems = null, metaMap = null) {
  const alreadySeeded = metaMap instanceof Map ? Boolean(metaMap.get('seeded_v1')) : false;
  if (Array.isArray(initialItems) && initialItems.length > 0) {
    items = initialItems;
    if (!alreadySeeded) {
      await idbPutMeta('seeded_v1', true);
    }
  } else if (!alreadySeeded) {
    items = buildSeedItems();
    await idbPutItems(items);
    await idbPutMeta('seeded_v1', true);
  } else {
    items = [];
  }

  // Limpeza automática de itens na lixeira há mais de 30 dias
  const cutoff = Date.now() - TRASH_MAX_AGE_MS;
  const expiredIds = [];
  items = items.filter((it) => {
    if (it.trashedAt && it.trashedAt <= cutoff) {
      expiredIds.push(it.id);
      return false;
    }
    return true;
  });
  if (expiredIds.length) {
    await idbDeleteItems(expiredIds);
  }
}

export function getAllItems() {
  return items;
}

export function getActiveItems() {
  return items.filter((it) => !it.trashedAt);
}

export function getTrashedItems() {
  return items.filter((it) => Boolean(it.trashedAt));
}

export function getItemById(id) {
  return items.find((it) => it.id === id) || null;
}

export function getFolders() {
  return items.filter((it) => it.type === 'folder' && !it.trashedAt);
}

export function getChildren(parentId) {
  return items.filter((it) => !it.trashedAt && (it.parentId || null) === (parentId || null));
}

export function getFolderPath(folderId) {
  const path = [];
  let cur = folderId ? getItemById(folderId) : null;
  const guard = new Set();
  while (cur && !guard.has(cur.id)) {
    guard.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? getItemById(cur.parentId) : null;
  }
  return path;
}

export function getDescendantIds(folderId) {
  const ids = new Set([folderId]);
  let added = true;
  while (added) {
    added = false;
    for (const it of items) {
      if (it.parentId && ids.has(it.parentId) && !ids.has(it.id)) {
        ids.add(it.id);
        added = true;
      }
    }
  }
  return ids;
}

export function createDefaultContent(type) {
  if (type === 'doc') {
    return {
      fontFamily: 'sys-sans',
      html: '<h1>Sem título</h1><p>Comece a escrever seu documento aqui. Use a barra superior para formatar, inserir símbolos matemáticos ou referenciar dados de planilhas.</p>',
    };
  }
  if (type === 'sheet') {
    return {
      activeSheetId: 'aba_1',
      sheets: [
        {
          id: 'aba_1',
          name: 'Planilha 1',
          rows: 30,
          cols: 12,
          cells: {},
          filters: [],
          filterMatch: 'all',
        },
      ],
      charts: [],
      pivot: {
        sheetId: 'aba_1',
        rowField: '0',
        colField: '',
        valField: '1',
        agg: 'SUM',
      },
    };
  }
  if (type === 'slide') {
    return {
      activeSlideId: 'sl_1',
      slides: [
        {
          id: 'sl_1',
          background: '#221f22',
          transition: 'fade',
          elements: [
            {
              id: uid('el'),
              type: 'text',
              x: 80,
              y: 180,
              w: 800,
              h: 96,
              text: 'Título da Apresentação',
              color: '#fcfcfa',
              bg: 'transparent',
              fontSize: 46,
              fontWeight: '700',
              fontFamily: 'sys-sans',
              align: 'center',
              opacity: 1,
              rotation: 0,
              animation: null,
            },
            {
              id: uid('el'),
              type: 'text',
              x: 160,
              y: 290,
              w: 640,
              h: 48,
              text: 'Clique duas vezes para editar o subtítulo',
              color: '#c1c0c0',
              bg: 'transparent',
              fontSize: 20,
              fontWeight: '400',
              fontFamily: 'sys-sans',
              align: 'center',
              opacity: 1,
              rotation: 0,
              animation: null,
            },
          ],
        },
      ],
    };
  }
  if (type === 'svg') {
    return createDefaultSvgModel();
  }
  return null;
}

export function createItem({ name, type, parentId = null, content = null }) {
  const now = Date.now();
  const item = {
    id: uid(type === 'folder' ? 'dir' : 'file'),
    name: String(name || 'Sem título').trim() || 'Sem título',
    type,
    parentId: parentId || null,
    createdAt: now,
    updatedAt: now,
    favorite: false,
    trashedAt: null,
    size: 0,
    content: content !== null ? content : createDefaultContent(type),
    references: [],
  };
  item.size = estimateSize(item);
  item.references = extractReferences(item);
  items.push(item);
  idbPutItem(deepClone(item));
  notify();
  return item;
}

export function updateItem(id, patch) {
  const idx = items.findIndex((it) => it.id === id);
  if (idx === -1) return null;
  const prev = items[idx];
  const next = {
    ...prev,
    ...patch,
    updatedAt: patch.updatedAt ?? Date.now(),
  };
  if (patch.content !== undefined) {
    next.size = estimateSize(next);
    next.references = extractReferences(next);
  }
  items[idx] = next;
  idbPutItem(deepClone(next));
  notify();
  return next;
}

export function renameItem(id, newName) {
  const clean = String(newName || '').trim();
  if (!clean) return null;
  return updateItem(id, { name: clean });
}

export function toggleFavorite(id) {
  const it = getItemById(id);
  if (!it) return null;
  return updateItem(id, { favorite: !it.favorite, updatedAt: it.updatedAt });
}

export function moveItem(id, targetFolderId) {
  const it = getItemById(id);
  if (!it) return false;
  if (it.type === 'folder' && targetFolderId) {
    const desc = getDescendantIds(id);
    if (desc.has(targetFolderId)) return false;
  }
  updateItem(id, { parentId: targetFolderId || null });
  return true;
}

export function duplicateItem(id, targetFolderId = undefined) {
  const src = getItemById(id);
  if (!src || src.type === 'folder') return null;
  return createItem({
    name: `${src.name} (cópia)`,
    type: src.type,
    parentId: targetFolderId === undefined ? src.parentId : targetFolderId,
    content: deepClone(src.content),
  });
}

export function trashItem(id) {
  const it = getItemById(id);
  if (!it) return [];
  const affected = it.type === 'folder' ? Array.from(getDescendantIds(id)) : [id];
  const affectedSet = new Set(affected);
  const now = Date.now();
  const changed = [];
  items = items.map((x) => {
    if (affectedSet.has(x.id)) {
      const next = { ...x, trashedAt: now };
      changed.push(next);
      return next;
    }
    return x;
  });
  idbPutItems(deepClone(changed));
  notify();
  return affected;
}

export function restoreItems(ids) {
  const idSet = new Set(Array.isArray(ids) ? ids : [ids]);
  const changed = [];
  items = items.map((x) => {
    if (!idSet.has(x.id)) return x;
    const parent = x.parentId ? getItemById(x.parentId) : null;
    const next = {
      ...x,
      trashedAt: null,
      parentId: parent && !parent.trashedAt ? x.parentId : null,
    };
    changed.push(next);
    return next;
  });
  idbPutItems(deepClone(changed));
  notify();
}

export function deletePermanently(ids) {
  const list = Array.isArray(ids) ? ids : [ids];
  const toDelete = new Set();
  for (const id of list) {
    const it = getItemById(id);
    if (!it) continue;
    if (it.type === 'folder') {
      getDescendantIds(id).forEach((d) => toDelete.add(d));
    } else {
      toDelete.add(id);
    }
  }
  items = items.filter((x) => !toDelete.has(x.id));
  idbDeleteItems(Array.from(toDelete));
  notify();
}

export function emptyTrash() {
  const removedIds = items.filter((x) => x.trashedAt).map((x) => x.id);
  items = items.filter((x) => !x.trashedAt);
  idbDeleteItems(removedIds);
  notify();
}

export function getStorageStats() {
  let totalBytes = 0;
  try {
    totalBytes += new Blob([JSON.stringify(items), JSON.stringify(getCustomFonts())]).size;
  } catch {
    totalBytes += JSON.stringify(items).length;
  }
  return {
    bytes: totalBytes,
    engine: 'IndexedDB',
  };
}

export async function getDetailedStorageStats() {
  const base = getStorageStats();
  const est = await getBrowserStorageEstimate();
  return {
    ...base,
    quota: est?.quota || null,
    browserUsage: est?.usage || null,
  };
}

// ==========================================================================
// Backup JSON seletivo com detecção e obrigação de dependências cruzadas
// ==========================================================================

export function getCategoryForType(type) {
  if (type === 'doc') return 'doc';
  if (type === 'sheet') return 'sheet';
  if (type === 'slide') return 'slide';
  if (type === 'image' || type === 'svg') return 'assets';
  if (type === 'font') return 'fonts';
  return 'folders';
}

export function analyzeBackupDependencies(selectedCategories) {
  const sel = new Set(selectedCategories);
  const active = getActiveItems();
  const required = new Set();
  const reasons = [];

  for (const it of active) {
    const cat = getCategoryForType(it.type);
    if (!sel.has(cat)) continue;
    const refs = extractReferences(it);
    for (const ref of refs) {
      const target = ref.type === 'font' ? null : getItemById(ref.targetId);
      const depCat = ref.type === 'font' ? 'fonts' : getCategoryForType(target?.type || ref.type);
      if (depCat !== 'folders' && depCat !== cat && !sel.has(depCat)) {
        required.add(depCat);
        reasons.push({
          fromName: it.name,
          fromCat: cat,
          depCat,
          depName: target?.name || ref.targetId,
        });
      }
    }
  }

  return { required: Array.from(required), reasons };
}

export function buildBackupPayload(selectedCategories) {
  const requested = new Set(selectedCategories);
  const { required } = analyzeBackupDependencies(Array.from(requested));
  required.forEach((c) => requested.add(c));

  const exportedItems = items.filter((it) => {
    if (it.trashedAt) return false;
    if (it.type === 'folder') return true;
    return requested.has(getCategoryForType(it.type));
  });

  const neededFolders = new Set();
  for (const it of exportedItems) {
    if (it.type !== 'folder' && it.parentId) {
      getFolderPath(it.parentId).forEach((f) => neededFolders.add(f.id));
    }
  }

  const finalItems = exportedItems.filter(
    (it) => it.type !== 'folder' || neededFolders.has(it.id) || requested.size >= 4
  );

  return {
    app: 'escritorio-suite-pwa',
    version: 1,
    exportedAt: new Date().toISOString(),
    includedCategories: Array.from(requested),
    items: finalItems,
    fonts: requested.has('fonts') ? getCustomFonts() : [],
  };
}

export async function importBackupPayload(payload, { mode = 'merge' } = {}) {
  if (!payload || payload.app !== 'escritorio-suite-pwa' || !Array.isArray(payload.items)) {
    throw new Error('Arquivo JSON inválido ou incompatível com a suíte Escritório.');
  }

  const importedItems = payload.items.map((it) => ({
    ...it,
    trashedAt: null,
  }));

  if (mode === 'replace') {
    items = importedItems;
    await idbReplaceAllItems(deepClone(items));
    await setCustomFonts(payload.fonts || [], { replace: true });
  } else {
    const byId = new Map(items.map((x) => [x.id, x]));
    for (const it of importedItems) {
      byId.set(it.id, it);
    }
    items = Array.from(byId.values());
    await idbPutItems(deepClone(importedItems));
    if (Array.isArray(payload.fonts) && payload.fonts.length) {
      await setCustomFonts(payload.fonts, { replace: false });
    }
  }

  notify();
  return { itemCount: importedItems.length, fontCount: (payload.fonts || []).length };
}
