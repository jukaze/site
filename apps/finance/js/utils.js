import { els } from "./dom.js";
import { state } from "./state.js";

export function escapeHTML(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function normalizeStr(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function formatCurrency(val) {
  const symbol = els.cfgCurrency.value;
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return (val < 0 ? "-" : "") + symbol + formatted;
}

export function parseNumber(raw) {
  if (raw === null || raw === undefined) return NaN;
  if (typeof raw === "number") return raw;
  let s = String(raw).trim();
  if (!s) return NaN;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.includes("-")) negative = true;

  s = s.replace(/[^\d.,]/g, "");
  if (!s) return NaN;

  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let fmt = "us";
  if (lastDot > -1 && lastComma > -1) {
    fmt = lastComma > lastDot ? "br" : "us";
  } else if (lastComma > -1) {
    const after = s.length - lastComma - 1;
    const commaCount = (s.match(/,/g) || []).length;
    fmt = commaCount > 1 ? "us" : (after === 3 && s.length > 4 ? "us" : "br");
  }

  s = fmt === "br" ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const num = parseFloat(s);
  if (isNaN(num)) return NaN;
  return negative ? -Math.abs(num) : num;
}

export function parseDateYMD(raw) {
  if (!raw) return null;
  const s = String(raw).trim().split(/[T\s]/)[0];
  const parts = s.split(/[/\-.]/);
  if (parts.length !== 3) return null;

  let y, m, d;
  if (parts[0].length === 4) {
    y = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10);
    d = parseInt(parts[2], 10);
  } else {
    d = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10);
    y = parseInt(parts[2], 10);
  }
  if ([y, m, d].some(isNaN)) return null;
  if (y < 100) y += 2000;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

export function formatDateBR(date) {
  if (!date || isNaN(date.getTime())) return "Sem data";
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

export function todayISO() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
}

export function timestampForFilename() {
  const now = new Date();
  const timePart = [
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0")
  ].join("");
  return `${todayISO()}-${timePart}`;
}

export function monthLabel(monthKey) {
  if (!monthKey || monthKey === "Sem data") return "Sem data";
  const [y, m] = monthKey.split("-");
  const names = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  return `${names[Number(m) - 1] || m}/${y.slice(2)}`;
}

export function applyDateToTransaction(tx, dt) {
  tx.date = dt;
  if (dt && !isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    tx.monthKey = `${y}-${m}`;
    tx.isoDate = `${y}-${m}-${d}`;
    tx.dateStr = formatDateBR(dt);
  } else {
    tx.monthKey = "Sem data";
    tx.isoDate = "";
    tx.dateStr = "Sem data";
  }
}

export function setStatus(msg) {
  els.statusMsg.textContent = msg;
}

export function showFeedback(el, msg, isError = false) {
  el.className = `form-feedback ${isError ? "text-expense" : "text-income"}`;
  el.textContent = msg;
}

export function showTopToast(message, variant = "success") {
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }
  els.topToast.className = `top-toast toast-${variant}`;
  els.topToastIcon.textContent = variant === "cancel" ? "✕" : "✓";
  els.topToastText.textContent = message;

  void els.topToast.offsetWidth;
  els.topToast.classList.add("visible");

  state.toastTimer = setTimeout(() => {
    els.topToast.classList.remove("visible");
    state.toastTimer = null;
  }, 3600);
}

export function initToastEvents() {
  els.topToast.addEventListener("click", () => {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    els.topToast.classList.remove("visible");
  });
}

export function syncBodyModalLock() {
  const anyOpen =
    !els.quickAddModal.classList.contains("hidden") ||
    !els.editEntryModal.classList.contains("hidden") ||
    (els.welcomeModal && !els.welcomeModal.classList.contains("hidden")) ||
    !els.pdfExportModal.classList.contains("hidden") ||
    !els.filterModal.classList.contains("hidden") ||
    !els.invoiceDetailModal.classList.contains("hidden") ||
    (els.txGroupModal && !els.txGroupModal.classList.contains("hidden")) ||
    (els.similarListModal && !els.similarListModal.classList.contains("hidden")) ||
    (els.similarDetailModal && !els.similarDetailModal.classList.contains("hidden")) ||
    (els.similarMergeModal && !els.similarMergeModal.classList.contains("hidden")) ||
    (els.confirmModal && !els.confirmModal.classList.contains("hidden"));
  document.body.classList.toggle("modal-open", anyOpen);
}

let activeConfirmResolver = null;

export function resolveActiveConfirm(result) {
  if (!els.confirmModal || els.confirmModal.classList.contains("hidden")) return;
  els.confirmModal.classList.add("hidden");
  syncBodyModalLock();
  if (activeConfirmResolver) {
    const resolve = activeConfirmResolver;
    activeConfirmResolver = null;
    resolve(Boolean(result));
  }
}

export function requestConfirm(message, options = {}) {
  const {
    title = "Confirmar ação",
    confirmLabel = "Confirmar",
    cancelLabel = "Cancelar",
    danger = false
  } = options;

  if (!els.confirmModal) {
    return Promise.resolve(false);
  }

  if (activeConfirmResolver) {
    activeConfirmResolver(false);
    activeConfirmResolver = null;
  }

  els.confirmModalTitle.textContent = title;
  els.confirmModalMessage.textContent = message;
  els.btnConfirmCancel.textContent = cancelLabel;
  els.btnConfirmAccept.textContent = confirmLabel;
  els.btnConfirmAccept.className = danger
    ? "btn btn-sm btn-danger-solid"
    : "btn btn-sm btn-primary";

  els.confirmModal.classList.remove("hidden");
  syncBodyModalLock();

  return new Promise((resolve) => {
    activeConfirmResolver = resolve;
    setTimeout(() => els.btnConfirmAccept.focus(), 20);
  });
}

export function getCSSVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function startInlineEdit(td, editorEl, onCommit) {
  if (td.dataset.editing === "1") return;
  td.dataset.editing = "1";
  const originalHTML = td.innerHTML;
  td.innerHTML = "";
  td.appendChild(editorEl);
  editorEl.focus();
  if (typeof editorEl.select === "function" && (editorEl.type === "text" || editorEl.type === "number")) {
    editorEl.select();
  }

  let finished = false;
  const cancel = () => {
    if (finished) return;
    finished = true;
    delete td.dataset.editing;
    td.innerHTML = originalHTML;
  };
  const commit = () => {
    if (finished) return;
    finished = true;
    delete td.dataset.editing;
    const changed = onCommit(editorEl.value);
    if (!changed) td.innerHTML = originalHTML;
  };

  editorEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); commit(); }
    else if (e.key === "Escape") { e.preventDefault(); cancel(); }
  });
  editorEl.addEventListener("blur", commit);
  if (editorEl.tagName === "SELECT") editorEl.addEventListener("change", commit);
}

let loadingDepth = 0;

export function isAppLoading() {
  return loadingDepth > 0;
}

function nextPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function getOrCreateScopedOverlay(container) {
  let overlay = container.querySelector(":scope > .app-loading-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "app-loading-overlay is-scoped hidden";
    overlay.setAttribute("role", "status");
    overlay.setAttribute("aria-live", "polite");
    overlay.innerHTML =
      `<span class="app-loading-spinner" aria-hidden="true"></span>` +
      `<span class="app-loading-text"></span>`;
    container.appendChild(overlay);
  }
  return overlay;
}

export async function withLoading(message, task, options = {}) {
  const { container = null, minMs = 380 } = options;
  const scoped = container && typeof container.querySelector === "function";
  const overlay = scoped ? getOrCreateScopedOverlay(container) : els.appLoadingOverlay;
  const textEl = overlay ? overlay.querySelector(".app-loading-text") : null;

  if (textEl) textEl.textContent = message || "Carregando...";
  if (scoped) container.classList.add("loading-host");
  if (overlay) overlay.classList.remove("hidden");

  loadingDepth += 1;
  const startTime = performance.now();

  try {
    await nextPaint();
    const result = await task();
    const elapsed = performance.now() - startTime;
    if (elapsed < minMs) {
      await new Promise((resolve) => setTimeout(resolve, minMs - elapsed));
    }
    return result;
  } finally {
    loadingDepth = Math.max(0, loadingDepth - 1);
    if (overlay) overlay.classList.add("hidden");
    if (scoped && !container.querySelector(":scope > .app-loading-overlay:not(.hidden)")) {
      container.classList.remove("loading-host");
    }
  }
}
