import { el } from './dom.js';
import { state, saveState } from './state.js';

/* =========================================================
   TEMA AUTOMÁTICO / CLARO / ESCURO (MONOKAI PRO DARK & LIGHT)
   ========================================================= */
const THEME_CYCLE = ['auto', 'light', 'dark'];

const THEME_LABELS = {
  auto: 'Automático',
  light: 'Claro',
  dark: 'Escuro'
};

const THEME_ICONS = {
  auto: `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
      <line x1="8" y1="21" x2="16" y2="21"/>
      <line x1="12" y1="17" x2="12" y2="21"/>
    </svg>`,
  light: `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="5"/>
      <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
      <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
    </svg>`,
  dark: `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
    </svg>`
};

const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

export function resolveEffectiveTheme(themePref) {
  if (themePref === 'light') return 'light';
  if (themePref === 'dark') return 'dark';
  return systemDarkQuery.matches ? 'dark' : 'light';
}

export function applyTheme(themePref) {
  const mode = THEME_CYCLE.includes(themePref) ? themePref : 'auto';
  const resolved = resolveEffectiveTheme(mode);

  state.theme = mode;
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-mode', mode);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'light' ? '#F1EDE6' : '#221F22');
  }

  if (el.cycleThemeBtn) {
    el.cycleThemeBtn.innerHTML = `${THEME_ICONS[mode]}<span>${THEME_LABELS[mode]}</span>`;
    const nextMode = THEME_CYCLE[(THEME_CYCLE.indexOf(mode) + 1) % THEME_CYCLE.length];
    el.cycleThemeBtn.title = `Clique para alternar para ${THEME_LABELS[nextMode]}`;
  }

  if (el.themeStatusText) {
    if (mode === 'auto') {
      el.themeStatusText.textContent = `Seguindo o dispositivo (${THEME_LABELS[resolved]})`;
    } else if (mode === 'light') {
      el.themeStatusText.textContent = 'Sempre claro (Monokai Pro Light)';
    } else {
      el.themeStatusText.textContent = 'Sempre escuro (Monokai Pro Dark)';
    }
  }
}

export function cycleTheme() {
  const currentIdx = THEME_CYCLE.indexOf(state.theme);
  const nextMode = THEME_CYCLE[(currentIdx + 1) % THEME_CYCLE.length];
  applyTheme(nextMode);
  saveState();
}

export function setupSystemThemeListener() {
  systemDarkQuery.addEventListener('change', () => {
    if (state.theme === 'auto') {
      applyTheme('auto');
    }
  });
}
