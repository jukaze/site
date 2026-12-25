// Sistema de notificações toast com ação de desfazer

import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/utils.js';

export function showToast(message, { type = 'info', actionLabel = null, onAction = null, duration = 3800 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const el = document.createElement('div');
  el.className = `toast is-${type}`;
  el.innerHTML = `
    <span class="toast-msg">${escapeHtml(message)}</span>
    ${actionLabel ? `<button type="button" class="btn btn-sm" data-toast-action>${escapeHtml(actionLabel)}</button>` : ''}
    <button type="button" class="btn-icon btn-sm" data-toast-close aria-label="Fechar">${icon('close', 'icon-sm')}</button>
  `;

  let timer = null;
  const dismiss = () => {
    clearTimeout(timer);
    el.remove();
  };

  el.querySelector('[data-toast-close]')?.addEventListener('click', dismiss);
  el.querySelector('[data-toast-action]')?.addEventListener('click', () => {
    onAction?.();
    dismiss();
  });

  root.appendChild(el);
  if (duration > 0) {
    timer = setTimeout(dismiss, duration);
  }
}
