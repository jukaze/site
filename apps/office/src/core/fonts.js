// Gerenciador de fontes customizadas (.ttf, .otf, .woff2) persistidas em base64 no IndexedDB

import { uid, readFileAsDataUrl } from './utils.js';
import { idbPutFont, idbDeleteFont, idbPutFonts, idbReplaceAllFonts } from './idb.js';

export const SYSTEM_FONTS = [
  { id: 'sys-sans', name: 'Padrão (Sans)', family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', system: true },
  { id: 'sys-serif', name: 'Serifa', family: 'Georgia, "Liberation Serif", "Times New Roman", serif', system: true },
  { id: 'sys-mono', name: 'Monoespaçada', family: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace', system: true },
  { id: 'sys-arial', name: 'Arial', family: 'Arial, Helvetica, sans-serif', system: true },
  { id: 'sys-verdana', name: 'Verdana', family: 'Verdana, Geneva, sans-serif', system: true },
  { id: 'sys-trebuchet', name: 'Trebuchet MS', family: '"Trebuchet MS", Helvetica, sans-serif', system: true },
  { id: 'sys-georgia', name: 'Georgia', family: 'Georgia, serif', system: true },
  { id: 'sys-times', name: 'Times New Roman', family: '"Times New Roman", Times, serif', system: true },
  { id: 'sys-courier', name: 'Courier New', family: '"Courier New", Courier, monospace', system: true },
];

let customFonts = [];
const loadedFamilies = new Set();

export async function registerFontFace(fontEntry) {
  if (!fontEntry || !fontEntry.dataUrl || loadedFamilies.has(fontEntry.id)) return true;
  if (typeof FontFace === 'undefined') return false;
  try {
    const face = new FontFace(fontEntry.familyName, `url(${fontEntry.dataUrl})`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    loadedFamilies.add(fontEntry.id);
    return true;
  } catch (err) {
    console.warn('Falha ao carregar fonte customizada:', fontEntry.name, err);
    return false;
  }
}

export async function initFonts(initialFonts = null) {
  customFonts = Array.isArray(initialFonts) ? initialFonts.filter((f) => f && f.id) : [];
  await Promise.all(customFonts.map((f) => registerFontFace(f)));
}

export function getCustomFonts() {
  return [...customFonts];
}

export async function setCustomFonts(list, { replace = false } = {}) {
  if (replace) {
    customFonts = Array.isArray(list) ? list.filter((f) => f && f.id) : [];
    loadedFamilies.clear();
    await idbReplaceAllFonts(customFonts);
  } else {
    const nextList = Array.isArray(list) ? list.filter((f) => f && f.id) : [];
    const byId = new Map(customFonts.map((f) => [f.id, f]));
    for (const f of nextList) {
      byId.set(f.id, f);
    }
    customFonts = Array.from(byId.values());
    await idbPutFonts(nextList);
  }
  await Promise.all(customFonts.map((f) => registerFontFace(f)));
}

export function getAllFontOptions() {
  const custom = customFonts.map((f) => ({
    id: f.id,
    name: `${f.name} (${f.format.toUpperCase()})`,
    family: `"${f.familyName}", sans-serif`,
    system: false,
    format: f.format,
  }));
  return [...SYSTEM_FONTS, ...custom];
}

export function getCustomFontCssForExport() {
  return customFonts
    .map(
      (f) =>
        `@font-face { font-family: "${f.familyName}"; src: url("${f.dataUrl}") format("${
          f.format === 'ttf' ? 'truetype' : f.format === 'otf' ? 'opentype' : 'woff2'
        }"); font-weight: 100 900; font-style: normal; }`
    )
    .join('\n');
}

export async function importFontFile(file) {
  if (!file) return null;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['ttf', 'otf', 'woff2'].includes(ext)) {
    throw new Error('Formato não suportado. Use arquivos .TTF, .OTF ou .WOFF2.');
  }
  const baseName = file.name.replace(/\.(ttf|otf|woff2)$/i, '').trim() || 'Fonte Customizada';
  const dataUrl = await readFileAsDataUrl(file);
  const safeFamily = `CustomFont_${baseName.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now().toString(36)}`;
  const entry = {
    id: uid('font'),
    name: baseName,
    familyName: safeFamily,
    format: ext,
    size: file.size || Math.round(dataUrl.length * 0.75),
    dataUrl,
    createdAt: Date.now(),
  };

  const ok = await registerFontFace(entry);
  if (!ok) {
    throw new Error('O navegador não conseguiu interpretar este arquivo de fonte.');
  }
  customFonts.push(entry);
  try {
    await idbPutFont(entry);
  } catch {
    customFonts.pop();
    throw new Error('Não foi possível salvar esta fonte no IndexedDB.');
  }
  return entry;
}

export function removeCustomFont(id) {
  customFonts = customFonts.filter((f) => f.id !== id);
  loadedFamilies.delete(id);
  idbDeleteFont(id);
}
