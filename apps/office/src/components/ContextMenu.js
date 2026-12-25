// Menu de contexto (botão direito) customizado com suporte a submenus aninhados

import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/utils.js';
import { closeActiveFloating } from './UIControls.js';

let activeMenu = null;

export function closeContextMenu() {
  if (activeMenu) {
    activeMenu.cleanup();
    activeMenu.panels.forEach((p) => p.remove());
    activeMenu = null;
  }
}

export function openContextMenu(x, y, entries) {
  closeActiveFloating();
  closeContextMenu();

  const root = document.getElementById('overlay-root') || document.body;
  const panels = [];
  let closeSubTimer = null;

  const closeFromLevel = (level) => {
    while (panels.length > level) {
      const removed = panels.pop();
      removed.remove();
    }
  };

  const buildMenuPanel = (items, level, anchorRect = null, clickPos = null) => {
    closeFromLevel(level);

    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.style.visibility = 'hidden';

    let openBtn = null;

    items.forEach((entry) => {
      if (!entry) return;
      if (entry.separator) {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        menu.appendChild(sep);
        return;
      }
      if (entry.labelOnly) {
        const lbl = document.createElement('div');
        lbl.className = 'menu-group-label';
        lbl.textContent = entry.labelOnly;
        menu.appendChild(lbl);
        return;
      }

      const hasSub = Array.isArray(entry.submenu) && entry.submenu.length > 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `menu-item${entry.danger ? ' is-danger' : ''}${entry.selected ? ' is-selected' : ''}${hasSub ? ' has-submenu' : ''}`;
      btn.disabled = Boolean(entry.disabled);

      let rightSlot = '';
      if (hasSub) {
        rightSlot = `<span class="menu-sub-arrow">${icon('chevronRight', 'icon-sm')}</span>`;
      } else if (entry.shortcut) {
        rightSlot = `<span class="menu-shortcut">${escapeHtml(entry.shortcut)}</span>`;
      } else if (entry.selected) {
        rightSlot = icon('check', 'icon-sm');
      }

      btn.innerHTML = `
        <span class="menu-item-left">
          ${entry.icon ? icon(entry.icon, 'icon-sm') : ''}
          <span>${escapeHtml(entry.label)}</span>
        </span>
        ${rightSlot}
      `;

      const openSub = () => {
        clearTimeout(closeSubTimer);
        if (!hasSub || entry.disabled) {
          closeFromLevel(level + 1);
          if (openBtn) {
            openBtn.classList.remove('is-submenu-open');
            openBtn = null;
          }
          return;
        }
        if (openBtn === btn && panels.length > level + 1) return;
        if (openBtn) openBtn.classList.remove('is-submenu-open');
        openBtn = btn;
        btn.classList.add('is-submenu-open');
        buildMenuPanel(entry.submenu, level + 1, btn.getBoundingClientRect());
      };

      btn.addEventListener('mouseenter', () => {
        openSub();
      });

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (hasSub) {
          openSub();
          return;
        }
        closeContextMenu();
        entry.action?.();
      });

      menu.appendChild(btn);
    });

    menu.addEventListener('mouseenter', () => {
      clearTimeout(closeSubTimer);
    });

    root.appendChild(menu);
    panels.push(menu);

    const rect = menu.getBoundingClientRect();
    let left;
    let top;

    if (anchorRect) {
      left = anchorRect.right - 2;
      top = anchorRect.top - 4;
      if (left + rect.width > window.innerWidth - 8) {
        left = Math.max(8, anchorRect.left - rect.width + 2);
      }
      if (top + rect.height > window.innerHeight - 8) {
        top = Math.max(8, window.innerHeight - rect.height - 8);
      }
    } else {
      left = clickPos.x;
      top = clickPos.y;
      if (left + rect.width > window.innerWidth - 8) left = window.innerWidth - rect.width - 8;
      if (top + rect.height > window.innerHeight - 8) top = window.innerHeight - rect.height - 8;
      if (left < 8) left = 8;
      if (top < 8) top = 8;
    }

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.visibility = 'visible';
  };

  buildMenuPanel(entries, 0, null, { x, y });

  const onDown = (e) => {
    const inside = panels.some((p) => p.contains(e.target));
    if (!inside) closeContextMenu();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') closeContextMenu();
  };
  const onResize = () => closeContextMenu();

  setTimeout(() => {
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
  }, 0);

  activeMenu = {
    panels,
    cleanup() {
      clearTimeout(closeSubTimer);
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    },
  };
}
