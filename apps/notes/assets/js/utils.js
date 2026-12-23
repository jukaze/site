import { el } from './dom.js';

/* =========================================================
   UTILITÁRIOS
   ========================================================= */
export function uid(prefix = 'id') {
  if (window.crypto && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeUrl(url) {
  const trimmed = url.trim();
  if (/^(https?:|mailto:|\/|#)/i.test(trimmed)) {
    return trimmed;
  }
  return '#';
}

export function formatRelativeTime(ts) {
  if (!ts) return '';
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 10) return 'agora';
  if (diff < 60) return `há ${diff}s`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `há ${hours}h`;
  return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast${isError ? ' is-error' : ''}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

/* =========================================================
   NAVEGAÇÃO MOBILE
   ========================================================= */
export function openMobileEditorView() {
  el.app.classList.remove('mobile-view-list');
  el.app.classList.add('mobile-view-editor');
}

export function openMobileListView() {
  el.app.classList.remove('mobile-view-editor');
  el.app.classList.add('mobile-view-list');
}
