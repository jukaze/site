// Gerenciamento de tema Monokai Pro Dark / Light persistido no IndexedDB

import { idbPutMeta } from './idb.js';

let currentTheme = 'dark';

export function getTheme() {
  return currentTheme;
}

export function applyTheme(theme, { persist = true } = {}) {
  const next = theme === 'light' ? 'light' : 'dark';
  currentTheme = next;
  document.documentElement.setAttribute('data-theme', next);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', next === 'light' ? '#f0e9e6' : '#221f22');
  }
  if (persist) {
    idbPutMeta('theme', next);
  }
  return next;
}

export function toggleTheme() {
  return applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
}

export function initTheme(metaMap = null) {
  const saved = metaMap instanceof Map ? metaMap.get('theme') : null;
  const initial = saved === 'light' || saved === 'dark' ? saved : 'dark';
  return applyTheme(initial, { persist: false });
}
