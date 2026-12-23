import { el } from '../core/utils.js';

let regionEl = null;

function ensureRegion() {
  if (!regionEl || !document.body.contains(regionEl)) {
    regionEl = el('div', {
      className: 'toast-region',
      role: 'status',
      'aria-live': 'polite',
    });
    document.body.appendChild(regionEl);
  }
  return regionEl;
}

export function showToast(message, options = {}) {
  const { actionLabel = null, onAction = null, variant = 'default', duration = 4000 } = options;
  const region = ensureRegion();

  // Keep at most 2 visible toasts
  while (region.children.length >= 2) {
    region.firstElementChild.remove();
  }

  let dismissed = false;
  const remove = () => {
    if (dismissed) return;
    dismissed = true;
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'opacity 160ms ease, transform 160ms ease';
    setTimeout(() => toast.remove(), 170);
  };

  const actionBtn =
    actionLabel && onAction
      ? el('button', {
          type: 'button',
          className: 'toast-action',
          text: actionLabel,
          onClick: () => {
            onAction();
            remove();
          },
        })
      : null;

  const toast = el(
    'div',
    {
      className: `toast${variant !== 'default' ? ` toast--${variant}` : ''}`,
    },
    [el('span', { text: message }), actionBtn]
  );

  region.appendChild(toast);
  setTimeout(remove, duration);
}
