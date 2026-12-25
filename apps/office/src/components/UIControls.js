// Controles de UI 100% customizados (dropdown sem <select>, seletor de cor sem <input type="color">)

import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/utils.js';

let activeFloating = null;

export function closeActiveFloating() {
  if (activeFloating) {
    activeFloating.cleanup?.();
    activeFloating.el?.remove();
    activeFloating = null;
  }
}

export function mountFloating(el, anchorRect, { align = 'left', minWidth = 168 } = {}) {
  closeActiveFloating();
  const root = document.getElementById('overlay-root') || document.body;
  el.style.minWidth = `${minWidth}px`;
  el.style.visibility = 'hidden';
  root.appendChild(el);

  const rect = el.getBoundingClientRect();
  let left = align === 'right' ? anchorRect.right - rect.width : anchorRect.left;
  let top = anchorRect.bottom + 4;

  if (left + rect.width > window.innerWidth - 8) {
    left = window.innerWidth - rect.width - 8;
  }
  if (left < 8) left = 8;
  if (top + rect.height > window.innerHeight - 8) {
    top = Math.max(8, anchorRect.top - rect.height - 4);
  }

  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  el.style.visibility = 'visible';

  const onDown = (e) => {
    if (!el.contains(e.target)) closeActiveFloating();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeActiveFloating();
    }
  };
  const onScroll = () => closeActiveFloating();

  setTimeout(() => {
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onScroll);
  }, 0);

  activeFloating = {
    el,
    cleanup() {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onScroll);
    },
  };
}

/**
 * Cria um dropdown customizado substituindo <select> nativo.
 */
export function createCustomSelect({
  options = [],
  value = '',
  placeholder = 'Selecionar...',
  width = 'auto',
  title = '',
  onChange = () => {},
}) {
  const wrap = document.createElement('div');
  wrap.className = 'custom-select';
  if (width !== 'auto') wrap.style.width = width;

  let current = value;
  const getLabel = (v) => {
    const found = options.find((o) => String(o.value) === String(v));
    return found ? found.label : placeholder;
  };

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'custom-select-trigger';
  if (title) trigger.title = title;
  const updateTrigger = () => {
    const found = options.find((o) => String(o.value) === String(current));
    const fontStyle = found?.previewFont ? ` style="font-family:${escapeHtml(found.previewFont)}"` : '';
    trigger.innerHTML = `<span class="truncate"${fontStyle}>${escapeHtml(getLabel(current))}</span>${icon('chevronDown', 'icon-sm')}`;
  };
  updateTrigger();

  let closedByTriggerDown = false;
  trigger.addEventListener('mousedown', () => {
    closedByTriggerDown = Boolean(
      activeFloating && trigger.dataset.uid && activeFloating.el.dataset.owner === 'select-' + trigger.dataset.uid
    );
  });

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (closedByTriggerDown) {
      closedByTriggerDown = false;
      closeActiveFloating();
      return;
    }
    const isSame = activeFloating && activeFloating.el.dataset.owner === 'select-' + trigger.dataset.uid;
    if (isSame) {
      closeActiveFloating();
      return;
    }
    if (!trigger.dataset.uid) trigger.dataset.uid = Math.random().toString(36).slice(2, 9);

    const menu = document.createElement('div');
    menu.className = 'custom-select-menu';
    menu.dataset.owner = 'select-' + trigger.dataset.uid;

    options.forEach((opt) => {
      if (opt.separator) {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        menu.appendChild(sep);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      const selected = String(opt.value) === String(current);
      btn.className = `menu-item${selected ? ' is-selected' : ''}`;
      const fStyle = opt.previewFont ? ` style="font-family:${escapeHtml(opt.previewFont)}"` : '';
      btn.innerHTML = `<span class="menu-item-left"${fStyle}>${opt.icon ? icon(opt.icon, 'icon-sm') : ''}<span class="truncate">${escapeHtml(opt.label)}</span></span>${selected ? icon('check', 'icon-sm') : ''}`;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        current = opt.value;
        updateTrigger();
        closeActiveFloating();
        onChange(current, opt);
      });
      menu.appendChild(btn);
    });

    const rect = trigger.getBoundingClientRect();
    mountFloating(menu, rect, { minWidth: Math.max(rect.width, 150) });
  });

  wrap.appendChild(trigger);
  wrap.setValue = (v) => {
    current = v;
    updateTrigger();
  };
  wrap.getValue = () => current;
  return wrap;
}

const DEFAULT_SWATCHES = [
  '#221f22', '#2d2a2e', '#403e41', '#5b595c', '#939293', '#c1c0c0', '#eae2df', '#fcfcfa',
  '#ff6188', '#fc9867', '#ffd866', '#a9dc76', '#78dce8', '#ab9df2', '#cc2957', '#14748a',
  '#3e252c', '#3d2d25', '#3d3726', '#2e3927', '#26393d', '#332e42', '#faf4f2', '#transparent',
];

/**
 * Seletor de cores customizado (sem <input type="color"> nativo).
 */
export function createColorPicker({
  value = '#ffd866',
  label = '',
  title = 'Cor',
  allowTransparent = true,
  onChange = () => {},
}) {
  let current = value || '#ffd866';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'color-picker-btn';
  btn.title = title;

  const renderBtn = () => {
    const bg = current === 'transparent'
      ? 'linear-gradient(135deg, transparent 45%, #ff6188 45%, #ff6188 55%, transparent 55%)'
      : current;
    btn.innerHTML = `<span class="color-swatch-dot" style="background:${escapeHtml(bg)}"></span>${label ? `<span>${escapeHtml(label)}</span>` : ''}`;
  };
  renderBtn();

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = document.createElement('div');
    pop.className = 'custom-popover';

    const grid = document.createElement('div');
    grid.className = 'color-grid';
    DEFAULT_SWATCHES.forEach((raw) => {
      const col = raw === '#transparent' ? 'transparent' : raw;
      if (col === 'transparent' && !allowTransparent) return;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'color-cell';
      cell.title = col === 'transparent' ? 'Transparente' : col;
      cell.style.background = col === 'transparent'
        ? 'linear-gradient(135deg, #2d2a2e 45%, #ff6188 45%, #ff6188 55%, #2d2a2e 55%)'
        : col;
      cell.addEventListener('click', () => {
        current = col;
        renderBtn();
        closeActiveFloating();
        onChange(current);
      });
      grid.appendChild(cell);
    });
    pop.appendChild(grid);

    const row = document.createElement('div');
    row.className = 'color-hex-row';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'input input-sm mono';
    input.value = current === 'transparent' ? '' : current;
    input.placeholder = '#RRGGBB';
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'btn btn-sm btn-primary';
    apply.textContent = 'OK';
    const commit = () => {
      const v = input.value.trim();
      if (/^#[0-9a-fA-F]{3,8}$/.test(v)) {
        current = v;
        renderBtn();
        closeActiveFloating();
        onChange(current);
      }
    };
    apply.addEventListener('click', commit);
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') commit();
    });
    row.append(input, apply);
    pop.appendChild(row);

    mountFloating(pop, btn.getBoundingClientRect(), { minWidth: 214 });
  });

  btn.setValue = (v) => {
    current = v || 'transparent';
    renderBtn();
  };
  return btn;
}

/**
 * Checkbox customizado (sem <input type="checkbox"> nativo).
 */
export function createCustomCheckbox({ checked = false, locked = false, label = '', sub = '', onChange = () => {} }) {
  const row = document.createElement('div');
  row.className = `check-row${locked ? ' is-locked' : ''}`;
  row.setAttribute('role', 'checkbox');
  row.setAttribute('aria-checked', String(checked || locked));
  row.tabIndex = 0;

  const box = document.createElement('span');
  box.className = `check-box${locked ? ' is-locked' : checked ? ' is-checked' : ''}`;
  box.innerHTML = locked ? icon('lock', 'icon-sm') : checked ? icon('check', 'icon-sm') : '';

  const textWrap = document.createElement('div');
  textWrap.style.minWidth = '0';
  textWrap.style.flex = '1';
  textWrap.innerHTML = `<div style="font-size:12.5px;font-weight:600;color:var(--text-primary);">${escapeHtml(label)}</div>${
    sub ? `<div style="font-size:11px;color:var(--text-muted);">${escapeHtml(sub)}</div>` : ''
  }`;

  row.append(box, textWrap);

  const toggle = () => {
    if (locked) return;
    onChange(!checked);
  };
  row.addEventListener('click', toggle);
  row.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggle();
    }
  });
  return row;
}
