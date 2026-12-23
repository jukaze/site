const THEME_KEY = 'tarefas_theme_v1';
const THEME_CYCLE = ['auto', 'light', 'dark'];
const THEME_LABELS = {
  auto: 'Automático',
  light: 'Claro',
  dark: 'Escuro',
};

class ThemeManager {
  constructor() {
    this.mode = 'auto';
    this.listeners = new Set();
    this._mediaQuery = null;
    this._onSystemChange = () => {
      if (this.mode === 'auto') {
        this._apply();
        this._notify();
      }
    };
  }

  _getMediaQuery() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: light)');
    }
    return null;
  }

  init() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'auto' || saved === 'light' || saved === 'dark') {
        this.mode = saved;
      } else {
        this.mode = 'auto';
      }
    } catch {
      this.mode = 'auto';
    }

    const mq = this._getMediaQuery();
    if (mq && mq !== this._mediaQuery) {
      if (this._mediaQuery) {
        if (typeof this._mediaQuery.removeEventListener === 'function') {
          this._mediaQuery.removeEventListener('change', this._onSystemChange);
        } else if (typeof this._mediaQuery.removeListener === 'function') {
          this._mediaQuery.removeListener(this._onSystemChange);
        }
      }
      this._mediaQuery = mq;
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', this._onSystemChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(this._onSystemChange);
      }
    }

    this._apply();
  }

  get resolvedTheme() {
    if (this.mode === 'light' || this.mode === 'dark') return this.mode;
    const mq = this._mediaQuery || this._getMediaQuery();
    return mq && mq.matches ? 'light' : 'dark';
  }

  _apply() {
    const resolved = this.resolvedTheme;
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.theme = resolved;
      const meta =
        typeof document.querySelector === 'function'
          ? document.querySelector('meta[name="theme-color"]')
          : null;
      if (meta) {
        meta.setAttribute('content', resolved === 'light' ? '#f3f0ea' : '#221f22');
      }
    }
  }

  _notify() {
    for (const fn of this.listeners) fn(this.mode);
  }

  setMode(mode) {
    if (!THEME_CYCLE.includes(mode)) return;
    this.mode = mode;
    try {
      localStorage.setItem(THEME_KEY, this.mode);
    } catch {
      // ignore storage errors
    }
    this._apply();
    this._notify();
  }

  toggle() {
    const idx = THEME_CYCLE.indexOf(this.mode);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    this.setMode(next);
    return next;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get label() {
    return THEME_LABELS[this.mode] || THEME_LABELS.auto;
  }

  get nextMode() {
    const idx = THEME_CYCLE.indexOf(this.mode);
    return THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
  }

  get nextLabel() {
    return THEME_LABELS[this.nextMode] || THEME_LABELS.auto;
  }

  get isLight() {
    return this.resolvedTheme === 'light';
  }
}

export const theme = new ThemeManager();
