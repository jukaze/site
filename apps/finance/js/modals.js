import { WELCOME_SEEN_KEY } from "./constants.js";
import { idbGet, idbSet, isIndexedDBAvailable } from "./db.js";
import { els } from "./dom.js";
import {
  getCardById,
  getCardCycleMonth,
  isValidMonthKey,
  shiftMonthKey,
  state
} from "./state.js";
import {
  applyDateToTransaction,
  escapeHTML,
  formatCurrency,
  isAppLoading,
  monthLabel,
  normalizeStr,
  parseDateYMD,
  parseNumber,
  requestConfirm,
  resolveActiveConfirm,
  setStatus,
  showTopToast,
  syncBodyModalLock,
  todayISO,
  withLoading
} from "./utils.js";
import { populateCCCardSelect, syncPurchaseStartCycleSelect } from "./credit.js";
import {
  applySubMethodValue,
  getSubMethodValue,
  launchSubscription,
  populateSubMethodSelect
} from "./subscriptions.js";
import {
  exportTransactionsPdf,
  filterTransactionsByRange,
  getPdfPeriodRange,
  groupTransactionsByDescription
} from "./pdf.js";
import { applyModulesVisibility, switchTab, syncDesktopHeaderNavLayout } from "./ui.js";
import { hooks } from "./actions.js";
import { closeActivePicker, isPickerOpen } from "./pickers.js";
import { createTransactionRecord } from "./transactions.js";
import { handleSimilarEscape } from "./similar.js";
import { handleRetroEscape } from "./retrospective.js";
import {
  moveCreditPurchaseToTrash,
  moveSubscriptionToTrash,
  moveTransactionToTrash,
  renderTrashSection
} from "./trash.js";

let returnToTxGroup = null;
let welcomeSeenCache = null;

export async function hasSeenWelcome() {
  if (welcomeSeenCache === true) return true;

  if (isIndexedDBAvailable()) {
    try {
      const seen = await idbGet(WELCOME_SEEN_KEY);
      if (seen === true || seen === "1") {
        welcomeSeenCache = true;
        return true;
      }
    } catch {}
  }

  // Migração única da flag antiga no localStorage
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem(WELCOME_SEEN_KEY) === "1") {
      welcomeSeenCache = true;
      if (isIndexedDBAvailable()) {
        try {
          await idbSet(WELCOME_SEEN_KEY, true);
          localStorage.removeItem(WELCOME_SEEN_KEY);
        } catch {}
      }
      return true;
    }
  } catch {}

  welcomeSeenCache = false;
  return false;
}

export function markWelcomeSeen() {
  welcomeSeenCache = true;
  if (isIndexedDBAvailable()) {
    idbSet(WELCOME_SEEN_KEY, true).catch(() => {});
  }
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(WELCOME_SEEN_KEY);
  } catch {}
}

export function openWelcomeModal() {
  if (!els.welcomeModal) return;
  els.welcomeModal.classList.remove("hidden");
  syncBodyModalLock();
}

export function closeWelcomeModal() {
  if (!els.welcomeModal || els.welcomeModal.classList.contains("hidden")) return;
  markWelcomeSeen();
  els.welcomeModal.classList.add("hidden");
  syncBodyModalLock();
}

export function openSettingsModal() {
  if (state.settingsOpen) {
    closeSettingsModal();
    return;
  }
  if (state.trashOpen) {
    state.trashOpen = false;
    if (els.trashPage) els.trashPage.classList.add("hidden");
  }
  state.settingsOpen = true;
  els.backupSummaryText.textContent =
    `${state.transactions.length} lançamento(s) • ${state.creditPurchases.length} compra(s) no cartão • ${state.subscriptions.length} mensalidade(s)`;
  els.backupDropZone.classList.remove("dragover");
  hooks.syncThemeUI();
  renderTrashSection();

  syncDesktopHeaderNavLayout();
  els.tabOverview.classList.add("hidden");
  els.tabCredit.classList.add("hidden");
  els.tabSubscriptions.classList.add("hidden");

  els.settingsModal.classList.remove("hidden");
  if (els.btnSettingsModal) {
    els.btnSettingsModal.classList.add("is-active");
    els.btnSettingsModal.setAttribute("aria-expanded", "true");
  }
  window.scrollTo({ top: 0, behavior: "instant" });
}

export function closeSettingsModal() {
  if (!state.settingsOpen) return;
  state.settingsOpen = false;
  els.settingsModal.classList.add("hidden");
  els.backupDropZone.classList.remove("dragover");
  if (els.btnSettingsModal) {
    els.btnSettingsModal.classList.remove("is-active");
    els.btnSettingsModal.setAttribute("aria-expanded", "false");
  }
  applyModulesVisibility();
  switchTab(state.activeTab);
}

export function openFilterModal() {
  // Sincroniza categorias e valores atuais
  els.mFilterCategory.innerHTML = els.filterCategory.innerHTML;
  els.mFilterSearch.value = els.filterSearch.value;
  els.mFilterType.value = els.filterType.value;
  els.mFilterCategory.value = els.filterCategory.value;
  els.mFilterStart.value = els.filterStart.value;
  els.mFilterEnd.value = els.filterEnd.value;
  els.filterModal.classList.remove("hidden");
  syncBodyModalLock();
}

export function closeFilterModal() {
  if (els.filterModal.classList.contains("hidden")) return;
  els.filterModal.classList.add("hidden");
  syncBodyModalLock();
}

export function openInvoiceModal(txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx || !tx.isCreditInvoice || !Array.isArray(tx.invoicePurchases)) return;
  state.viewingInvoiceTxId = tx.id;

  els.invoiceModalTitle.textContent = tx.description;
  els.invoiceModalSubtitle.textContent = `Lançada em ${tx.dateStr} • ${tx.category}`;
  if (els.invoiceModalCardDot) {
    els.invoiceModalCardDot.style.background = tx.invoiceCardColor || "var(--purple)";
  }
  els.invoiceModalTotal.textContent = formatCurrency(tx.amount);
  els.invoiceModalCount.textContent = `${tx.invoicePurchases.length} compra(s) incluída(s)`;

  els.invoicePurchasesList.innerHTML = "";
  if (!tx.invoicePurchases.length) {
    els.invoicePurchasesList.innerHTML = `<div class="empty-state">Nenhuma compra registrada nesta fatura.</div>`;
  } else {
    const sortedPurchases = [...tx.invoicePurchases].sort((a, b) => {
      const ta = a.date ? (parseDateYMD(a.date)?.getTime() || 0) : 0;
      const tb = b.date ? (parseDateYMD(b.date)?.getTime() || 0) : 0;
      if (ta !== tb) return tb - ta;
      return String(b.id || "").localeCompare(String(a.id || ""));
    });
    sortedPurchases.forEach((p) => {
      const row = document.createElement("div");
      row.className = "invoice-purchase-row";
      const isSingle = p.totalInstallments <= 1;
      const instBadge = isSingle
        ? `<span class="installment-badge single">À vista (1/1)</span>`
        : `<span class="installment-badge">${p.currentInstallment}/${p.totalInstallments}</span>`;
      const dateMeta = p.date
        ? `<span>•</span><span class="tabular">${escapeHTML(p.date.split("-").reverse().join("/"))}</span>`
        : "";
      row.innerHTML = `
        <div class="compact-item-main">
          <span class="compact-item-title">${escapeHTML(p.item)}</span>
          <span class="compact-item-meta">
            <span>${escapeHTML(p.category || "Cartão de Crédito")}</span>
            ${dateMeta}
            ${instBadge}
          </span>
        </div>
        <div class="compact-item-right">
          <span class="compact-item-val tabular text-expense">${formatCurrency(p.installmentValue)}</span>
        </div>
      `;
      els.invoicePurchasesList.appendChild(row);
    });
  }

  els.invoiceDetailModal.classList.remove("hidden");
  syncBodyModalLock();
}

export function closeInvoiceModal() {
  if (els.invoiceDetailModal.classList.contains("hidden")) return;
  els.invoiceDetailModal.classList.add("hidden");
  state.viewingInvoiceTxId = null;
  syncBodyModalLock();
}

function getGroupTransactions(groupKey) {
  return state.transactions
    .filter((tx) => {
      if (tx.isCreditInvoice && Array.isArray(tx.invoicePurchases)) return false;
      const key = normalizeStr(tx.description) || tx.id;
      return key === groupKey;
    })
    .sort((a, b) => {
      const ta = a.date ? a.date.getTime() : 0;
      const tb = b.date ? b.date.getTime() : 0;
      if (ta !== tb) return tb - ta;
      return String(b.id || "").localeCompare(String(a.id || ""));
    });
}

function renderTxGroupContent(groupKey, fallbackDesc = "") {
  const items = getGroupTransactions(groupKey);
  const title = items[0]?.description || fallbackDesc || "Lançamento";
  state.viewingTxGroupDesc = title;

  let incomeTotal = 0;
  let expenseTotal = 0;
  items.forEach((tx) => {
    if (tx.type === "income") incomeTotal += tx.amount;
    else expenseTotal += tx.amount;
  });
  const hasIncome = items.some((t) => t.type === "income");
  const hasExpense = items.some((t) => t.type === "expense");
  const isMixed = hasIncome && hasExpense;
  const net = incomeTotal - expenseTotal;
  const isPositive = isMixed ? net >= 0 : hasIncome;
  const totalDisplay = isMixed ? Math.abs(net) : (hasIncome ? incomeTotal : expenseTotal);
  const sign = totalDisplay === 0 ? "" : (isPositive ? "+" : "-");

  els.txGroupModalTitle.textContent = title;
  els.txGroupModalSubtitle.textContent = isMixed
    ? `Receitas: ${formatCurrency(incomeTotal)} • Despesas: ${formatCurrency(expenseTotal)}`
    : "Histórico de lançamentos com esta descrição (toque para editar)";
  els.txGroupCount.textContent = `${items.length} lançamento(s) anterior(es)`;
  els.txGroupTotal.textContent = `${sign}${formatCurrency(totalDisplay)}`;
  els.txGroupTotal.className = `tabular ${isPositive ? "text-income" : "text-expense"}`;

  els.txGroupHistoryList.innerHTML = "";
  if (!items.length) {
    els.txGroupHistoryList.innerHTML = `<div class="empty-state">Nenhum lançamento encontrado neste grupo.</div>`;
  } else {
    items.forEach((tx) => {
      const isInc = tx.type === "income";
      const row = document.createElement("button");
      row.type = "button";
      row.className = "compact-item tx-group-history-item";
      row.innerHTML = `
        <div class="compact-item-main">
          <span class="compact-item-meta">
            <span class="tabular" style="font-weight: 600; color: var(--text);">${escapeHTML(tx.dateStr)}</span>
            <span>•</span>
            <span>${escapeHTML(tx.category || "Outros")}</span>
            <span class="type-pill ${isInc ? "type-income" : "type-expense"}">${isInc ? "Receita" : "Despesa"}</span>
          </span>
        </div>
        <div class="compact-item-right">
          <span class="compact-item-val tabular ${isInc ? "text-income" : "text-expense"}">${isInc ? "+" : "-"}${formatCurrency(tx.amount)}</span>
          <span class="compact-chevron" aria-hidden="true">›</span>
        </div>
      `;
      row.addEventListener("click", () => {
        const returnContext = {
          groupKey,
          fallbackDesc: title,
          editedTxId: tx.id
        };
        closeTxGroupModal();
        openEditModal("tx", tx.id, { returnToTxGroup: returnContext });
      });
      els.txGroupHistoryList.appendChild(row);
    });
  }
}

export function openTxGroupModal(groupKey, fallbackDesc = "") {
  if (!els.txGroupModal) return;
  state.viewingTxGroupKey = groupKey;
  renderTxGroupContent(groupKey, fallbackDesc);

  const items = getGroupTransactions(groupKey);
  const latest = items[0];
  els.txGroupNewDate.value = todayISO();
  els.txGroupNewAmount.value = "";
  els.txGroupNewCategory.value = latest?.category || "Outros";
  els.txGroupNewType.value = latest?.type === "income" ? "income" : "expense";

  els.txGroupModal.classList.remove("hidden");
  syncBodyModalLock();
}

export function closeTxGroupModal() {
  if (!els.txGroupModal || els.txGroupModal.classList.contains("hidden")) return;
  els.txGroupModal.classList.add("hidden");
  state.viewingTxGroupKey = null;
  state.viewingTxGroupDesc = "";
  syncBodyModalLock();
}

function getSelectedPdfRange() {
  const checked = els.pdfRangeOptions.querySelector('input[name="pdfRange"]:checked');
  return checked ? checked.value : "this_month";
}

function updatePdfModalHintsAndPreview() {
  const rangeKey = getSelectedPdfRange();
  els.pdfCustomDates.classList.toggle("hidden", rangeKey !== "custom");

  ["this_month", "last_month", "last_3", "last_6", "last_12"].forEach((key) => {
    const hintEl = els.pdfRangeOptions.querySelector(`[data-pdf-range-hint="${key}"]`);
    if (!hintEl) return;
    const period = getPdfPeriodRange(key);
    if (!period.ok) return;
    const count = filterTransactionsByRange(state.transactions, period.startIso, period.endIso).length;
    hintEl.textContent = `${period.label} • ${count} lançamento(s)`;
  });

  const period = getPdfPeriodRange(rangeKey, els.pdfCustomStart.value, els.pdfCustomEnd.value);
  if (!period.ok) {
    els.pdfPreviewInfo.textContent = period.message;
    return;
  }

  const matches = filterTransactionsByRange(state.transactions, period.startIso, period.endIso);
  let income = 0;
  let expense = 0;
  matches.forEach((t) => {
    if (t.type === "income") income += t.amount;
    else expense += t.amount;
  });
  if (!matches.length) {
    els.pdfPreviewInfo.textContent = `Nenhum lançamento encontrado em: ${period.label}.`;
    return;
  }

  let preview = `${matches.length} lançamento(s) • Receitas: ${formatCurrency(income)} • Despesas: ${formatCurrency(expense)}`;
  if (els.pdfGroupSame && els.pdfGroupSame.checked) {
    const { repeated } = groupTransactionsByDescription(matches);
    preview += repeated.length
      ? ` • ${repeated.length} grupo(s) repetido(s)`
      : " • Nenhum lançamento repetido";
  }
  els.pdfPreviewInfo.textContent = preview;
}

export function openPdfModal() {
  if (!els.pdfCustomStart.value || !els.pdfCustomEnd.value) {
    const current = getPdfPeriodRange("this_month");
    if (!els.pdfCustomStart.value) els.pdfCustomStart.value = current.startIso;
    if (!els.pdfCustomEnd.value) els.pdfCustomEnd.value = current.endIso;
  }
  updatePdfModalHintsAndPreview();
  els.pdfExportModal.classList.remove("hidden");
  syncBodyModalLock();
}

export function closePdfModal() {
  if (els.pdfExportModal.classList.contains("hidden")) return;
  els.pdfExportModal.classList.add("hidden");
  syncBodyModalLock();
}

function switchModalPanel(panelName) {
  els.modalTabBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.modalPanel === panelName);
  });
  els.modalPanels.forEach((form) => {
    form.classList.toggle("hidden", form.dataset.panel !== panelName);
  });
}

export function openQuickAddModal(panelName = "tx") {
  if (!els.mNewDate.value) els.mNewDate.value = todayISO();
  populateCCCardSelect();
  populateSubMethodSelect();
  if (els.mCcStartMode) els.mCcStartMode.value = "current";
  syncPurchaseStartCycleSelect(els.mCcCardSelect, els.mCcStartMode, els.mCcStartMonth);
  els.quickAddModal.classList.remove("hidden");
  syncBodyModalLock();
  switchModalPanel(panelName);
}

export function closeQuickAddModal(canceled = false) {
  if (els.quickAddModal.classList.contains("hidden")) return;
  els.quickAddModal.classList.add("hidden");
  syncBodyModalLock();
  if (canceled) {
    showTopToast("Inserção cancelada.", "cancel");
    setStatus("Inserção cancelada.");
  }
}

function updateEditCCRemainingHint() {
  const finished = els.eCcFinished.value === "1";
  if (finished) {
    els.eCcRemainingHint.textContent = "Situação: Compra quitada (não entra na fatura atual).";
    return;
  }
  const cur = Math.max(1, parseInt(els.eCcCurInst.value, 10) || 1);
  const tot = Math.max(cur, parseInt(els.eCcTotInst.value, 10) || 1);
  const val = parseNumber(els.eCcVal.value);
  const remCount = Math.max(0, tot - cur + 1);
  const remVal = !isNaN(val) && val > 0 ? remCount * Math.abs(val) : 0;

  let futureNote = "";
  if (els.eCcStartMode && els.eCcStartMode.value === "custom") {
    const startVal = els.eCcStartCycle?.value;
    const cardCycle = getCardCycleMonth(els.eCcCardSelect.value);
    if (isValidMonthKey(startVal) && startVal > cardCycle) {
      futureNote = ` • Futura: inicia em ${monthLabel(startVal)}`;
    }
  }

  els.eCcRemainingHint.textContent =
    (tot === 1
      ? `Compra à vista (1/1) • Total na fatura: ${formatCurrency(remVal)}`
      : `Restante a pagar: ${formatCurrency(remVal)} (${remCount} parcela${remCount === 1 ? "" : "s"} restante${remCount === 1 ? "" : "s"})`) +
    futureNote;
}

export function openEditModal(type, id, options = {}) {
  returnToTxGroup = null;
  populateCCCardSelect();
  populateSubMethodSelect();

  els.editPanels.forEach((form) => {
    form.classList.toggle("hidden", form.dataset.editPanel !== type);
  });

  if (type === "tx") {
    const tx = state.transactions.find((t) => t.id === id);
    if (!tx) return;
    state.editing = { type: "tx", id: tx.id };
    const isInvoice = Boolean(tx.isCreditInvoice && Array.isArray(tx.invoicePurchases));
    els.editModalTitle.textContent = isInvoice ? "Editar Fatura Lançada" : "Editar Lançamento";
    els.editModalSubtitle.textContent = `${tx.dateStr} • ${tx.category}`;
    if (els.btnDeleteCurrentTx) {
      els.btnDeleteCurrentTx.textContent = isInvoice
        ? "Desfazer Lançamento"
        : "Excluir Lançamento";
      els.btnDeleteCurrentTx.className = isInvoice
        ? "btn btn-sm"
        : "btn btn-sm btn-ghost-danger";
    }
    els.eTxDesc.value = tx.description;
    els.eTxDate.value = tx.isoDate || todayISO();
    els.eTxType.value = tx.type;
    els.eTxCategory.value = tx.category;
    els.eTxAmount.value = tx.amount.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  } else if (type === "cc") {
    const p = state.creditPurchases.find((item) => item.id === id);
    if (!p) return;
    state.editing = { type: "cc", id: p.id };
    const card = getCardById(p.cardId);
    els.editModalTitle.textContent = "Editar Compra no Cartão";
    els.editModalSubtitle.textContent = `${card ? card.name : "Cartão"} • ${p.category}`;
    els.eCcItem.value = p.item;
    els.eCcCardSelect.value = p.cardId;
    els.eCcCategory.value = p.category;
    els.eCcCurInst.value = p.currentInstallment;
    els.eCcTotInst.value = p.totalInstallments;
    els.eCcVal.value = p.installmentValue.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    els.eCcFinished.value = p.finished ? "1" : "0";
    if (els.eCcStartMode && els.eCcStartCycle) {
      const hasCustomStart = isValidMonthKey(p.startCycle);
      els.eCcStartMode.value = hasCustomStart ? "custom" : "current";
      els.eCcStartCycle.value = hasCustomStart
        ? p.startCycle
        : shiftMonthKey(getCardCycleMonth(p.cardId), 1);
      els.eCcStartCycle.classList.toggle("hidden", !hasCustomStart);
    }
    updateEditCCRemainingHint();
  } else if (type === "sub") {
    const s = state.subscriptions.find((item) => item.id === id);
    if (!s) return;
    state.editing = { type: "sub", id: s.id };
    els.editModalTitle.textContent = "Editar Mensalidade";
    els.editModalSubtitle.textContent = `Vencimento Dia ${String(s.dueDay).padStart(2, "0")} • ${s.category}`;
    els.eSubName.value = s.name;
    els.eSubCategory.value = s.category;
    els.eSubDay.value = s.dueDay;
    els.eSubMethod.value = getSubMethodValue(s);
    els.eSubAmount.value = s.amount.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    els.eSubPaid.value = s.paid ? "1" : "0";
    els.eSubActive.value = s.active ? "1" : "0";
  } else {
    return;
  }

  returnToTxGroup = type === "tx" && options.returnToTxGroup
    ? { ...options.returnToTxGroup }
    : null;
  els.editEntryModal.classList.remove("hidden");
  syncBodyModalLock();
}

export function closeEditModal(canceled = false) {
  if (els.editEntryModal.classList.contains("hidden")) return;
  const txGroupToRestore = returnToTxGroup;
  returnToTxGroup = null;
  els.editEntryModal.classList.add("hidden");
  state.editing = null;

  if (txGroupToRestore) {
    if (getGroupTransactions(txGroupToRestore.groupKey).length > 0) {
      openTxGroupModal(txGroupToRestore.groupKey, txGroupToRestore.fallbackDesc);
    } else {
      const editedTx = state.transactions.find((t) => t.id === txGroupToRestore.editedTxId);
      if (editedTx && !(editedTx.isCreditInvoice && Array.isArray(editedTx.invoicePurchases))) {
        const nextKey = normalizeStr(editedTx.description) || editedTx.id;
        openTxGroupModal(nextKey, editedTx.description);
      } else {
        syncBodyModalLock();
      }
    }
  } else {
    syncBodyModalLock();
  }

  if (canceled) {
    showTopToast("Edição cancelada.", "cancel");
    setStatus("Edição cancelada.");
  }
}

function applyEditedSubscriptionValues(sub) {
  const name = els.eSubName.value.trim();
  const cat = els.eSubCategory.value.trim() || "Assinaturas";
  const day = Math.min(31, Math.max(1, parseInt(els.eSubDay.value, 10) || 10));
  const val = parseNumber(els.eSubAmount.value);

  if (!name) {
    showTopToast("Informe a descrição da mensalidade.", "cancel");
    return false;
  }
  if (isNaN(val) || val <= 0) {
    showTopToast("Informe um valor mensal maior que zero.", "cancel");
    return false;
  }

  sub.name = name;
  sub.category = cat;
  sub.dueDay = day;
  sub.amount = Math.abs(val);
  sub.paid = els.eSubPaid.value === "1";
  sub.active = els.eSubActive.value === "1";
  applySubMethodValue(sub, els.eSubMethod.value);
  return true;
}

export function initModalEvents() {
  // Welcome Modal
  if (els.btnOpenWelcomeModal) {
    els.btnOpenWelcomeModal.addEventListener("click", openWelcomeModal);
  }
  if (els.btnCloseWelcomeModal) {
    els.btnCloseWelcomeModal.addEventListener("click", closeWelcomeModal);
  }
  if (els.btnWelcomeStart) {
    els.btnWelcomeStart.addEventListener("click", closeWelcomeModal);
  }
  if (els.btnWelcomeSettings) {
    els.btnWelcomeSettings.addEventListener("click", () => {
      closeWelcomeModal();
      openSettingsModal();
    });
  }
  if (els.welcomeModal) {
    els.welcomeModal.addEventListener("click", (e) => {
      if (e.target === els.welcomeModal) closeWelcomeModal();
    });
  }

  // Settings Page
  els.btnSettingsModal.addEventListener("click", openSettingsModal);
  els.btnCloseSettingsModal.addEventListener("click", closeSettingsModal);

  // Filter Modal (Mínima / Simples)
  if (els.btnOpenFilterModal) {
    els.btnOpenFilterModal.addEventListener("click", openFilterModal);
  }
  els.btnCloseFilterModal.addEventListener("click", closeFilterModal);
  document.querySelectorAll("[data-close-filter-modal]").forEach((btn) => {
    btn.addEventListener("click", closeFilterModal);
  });
  els.filterModal.addEventListener("click", (e) => {
    if (e.target === els.filterModal) closeFilterModal();
  });
  els.filterModalForm.addEventListener("submit", (e) => {
    e.preventDefault();
    els.filterSearch.value = els.mFilterSearch.value;
    els.filterType.value = els.mFilterType.value;
    els.filterCategory.value = els.mFilterCategory.value;
    els.filterStart.value = els.mFilterStart.value;
    els.filterEnd.value = els.mFilterEnd.value;
    state.page = 1;
    state.compactTxPage = 1;
    hooks.applyFiltersAndRender();
    closeFilterModal();
    setStatus("Filtros aplicados.");
  });
  els.btnClearModalFilters.addEventListener("click", () => {
    els.mFilterSearch.value = "";
    els.mFilterType.value = "all";
    els.mFilterCategory.value = "all";
    els.mFilterStart.value = "";
    els.mFilterEnd.value = "";
    els.filterSearch.value = "";
    els.filterType.value = "all";
    els.filterCategory.value = "all";
    els.filterStart.value = "";
    els.filterEnd.value = "";
    state.monthFilter = null;
    state.page = 1;
    state.compactTxPage = 1;
    hooks.applyFiltersAndRender();
    setStatus("Filtros limpos.");
  });

  // Invoice Detail Modal
  els.btnCloseInvoiceModal.addEventListener("click", closeInvoiceModal);
  document.querySelectorAll("[data-close-invoice-modal]").forEach((btn) => {
    btn.addEventListener("click", closeInvoiceModal);
  });
  els.invoiceDetailModal.addEventListener("click", (e) => {
    if (e.target === els.invoiceDetailModal) closeInvoiceModal();
  });
  els.btnUndoInvoiceTx.addEventListener("click", async () => {
    const txId = state.viewingInvoiceTxId;
    if (!txId) return;
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    const undone = await hooks.undoInvoiceLaunch(tx);
    if (undone) closeInvoiceModal();
  });
  els.btnEditInvoiceTx.addEventListener("click", () => {
    const txId = state.viewingInvoiceTxId;
    closeInvoiceModal();
    if (txId) openEditModal("tx", txId);
  });

  // TX Group Modal (Beta)
  if (els.btnCloseTxGroupModal) {
    els.btnCloseTxGroupModal.addEventListener("click", closeTxGroupModal);
  }
  document.querySelectorAll("[data-close-tx-group-modal]").forEach((btn) => {
    btn.addEventListener("click", closeTxGroupModal);
  });
  if (els.txGroupModal) {
    els.txGroupModal.addEventListener("click", (e) => {
      if (e.target === els.txGroupModal) closeTxGroupModal();
    });
  }
  if (els.txGroupAddForm) {
    els.txGroupAddForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const groupKey = state.viewingTxGroupKey;
      const lockedDesc = state.viewingTxGroupDesc || els.txGroupModalTitle.textContent.trim();
      if (!groupKey || !lockedDesc) return;

      const res = createTransactionRecord({
        rawDate: els.txGroupNewDate.value,
        description: lockedDesc,
        category: els.txGroupNewCategory.value,
        type: els.txGroupNewType.value,
        rawAmount: els.txGroupNewAmount.value
      });

      if (res.ok) {
        els.txGroupNewAmount.value = "";
        renderTxGroupContent(groupKey, lockedDesc);
        showTopToast(`Adicionado em "${lockedDesc}".`, "success");
      } else {
        showTopToast(res.message, "cancel");
      }
    });
  }

  // Quick-Add Modal
  document.querySelectorAll("[data-open-modal]").forEach((btn) => {
    btn.addEventListener("click", () => openQuickAddModal(btn.dataset.openModal));
  });
  els.modalTabBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchModalPanel(btn.dataset.modalPanel));
  });
  els.btnCloseModal.addEventListener("click", () => closeQuickAddModal(true));
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeQuickAddModal(true));
  });
  els.quickAddModal.addEventListener("click", (e) => {
    if (e.target === els.quickAddModal) closeQuickAddModal(true);
  });

  // Edit / Detail Modal
  [els.eCcCurInst, els.eCcTotInst, els.eCcVal, els.eCcFinished, els.eCcCardSelect].forEach((el) => {
    if (!el) return;
    el.addEventListener(el.tagName === "SELECT" ? "change" : "input", updateEditCCRemainingHint);
  });
  if (els.eCcStartMode) {
    els.eCcStartMode.addEventListener("change", () => {
      const isCustom = els.eCcStartMode.value === "custom";
      if (els.eCcStartCycle) {
        els.eCcStartCycle.classList.toggle("hidden", !isCustom);
        if (isCustom && !isValidMonthKey(els.eCcStartCycle.value)) {
          els.eCcStartCycle.value = shiftMonthKey(getCardCycleMonth(els.eCcCardSelect.value), 1);
        }
      }
      updateEditCCRemainingHint();
    });
  }
  if (els.eCcStartCycle) {
    els.eCcStartCycle.addEventListener("change", updateEditCCRemainingHint);
  }

  els.btnBackEditModal.addEventListener("click", () => closeEditModal(true));
  els.btnCloseEditModal.addEventListener("click", () => closeEditModal(true));
  document.querySelectorAll("[data-close-edit-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeEditModal(true));
  });
  els.editEntryModal.addEventListener("click", (e) => {
    if (e.target === els.editEntryModal) closeEditModal(true);
  });

  // Confirm Modal
  if (els.btnCloseConfirmModal) {
    els.btnCloseConfirmModal.addEventListener("click", () => resolveActiveConfirm(false));
  }
  if (els.btnConfirmCancel) {
    els.btnConfirmCancel.addEventListener("click", () => resolveActiveConfirm(false));
  }
  if (els.btnConfirmAccept) {
    els.btnConfirmAccept.addEventListener("click", () => resolveActiveConfirm(true));
  }
  if (els.confirmModal) {
    els.confirmModal.addEventListener("click", (e) => {
      if (e.target === els.confirmModal) resolveActiveConfirm(false);
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (isAppLoading()) return;
    if (isPickerOpen()) {
      closeActivePicker();
    } else if (els.confirmModal && !els.confirmModal.classList.contains("hidden")) {
      resolveActiveConfirm(false);
    } else if (handleSimilarEscape()) {
      return;
    } else if (handleRetroEscape()) {
      return;
    } else if (els.txGroupModal && !els.txGroupModal.classList.contains("hidden")) {
      closeTxGroupModal();
    } else if (!els.invoiceDetailModal.classList.contains("hidden")) {
      closeInvoiceModal();
    } else if (!els.editEntryModal.classList.contains("hidden")) {
      closeEditModal(true);
    } else if (!els.quickAddModal.classList.contains("hidden")) {
      closeQuickAddModal(true);
    } else if (!els.filterModal.classList.contains("hidden")) {
      closeFilterModal();
    } else if (!els.pdfExportModal.classList.contains("hidden")) {
      closePdfModal();
    } else if (els.welcomeModal && !els.welcomeModal.classList.contains("hidden")) {
      closeWelcomeModal();
    } else if (state.trashOpen) {
      hooks.closeTrashPage(true);
    } else if (state.settingsOpen) {
      closeSettingsModal();
    }
  });

  // PDF Export Modal
  document.querySelectorAll("[data-open-pdf-modal]").forEach((btn) => {
    btn.addEventListener("click", openPdfModal);
  });
  els.btnClosePdfModal.addEventListener("click", closePdfModal);
  document.querySelectorAll("[data-close-pdf-modal]").forEach((btn) => {
    btn.addEventListener("click", closePdfModal);
  });
  els.pdfExportModal.addEventListener("click", (e) => {
    if (e.target === els.pdfExportModal) closePdfModal();
  });
  els.pdfRangeOptions.addEventListener("change", updatePdfModalHintsAndPreview);
  els.pdfCustomStart.addEventListener("change", updatePdfModalHintsAndPreview);
  els.pdfCustomEnd.addEventListener("change", updatePdfModalHintsAndPreview);
  els.pdfGroupSame.addEventListener("change", updatePdfModalHintsAndPreview);

  els.pdfExportForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const rangeKey = getSelectedPdfRange();
    const period = getPdfPeriodRange(rangeKey, els.pdfCustomStart.value, els.pdfCustomEnd.value);
    if (!period.ok) {
      showTopToast(period.message, "cancel");
      return;
    }

    const list = filterTransactionsByRange(state.transactions, period.startIso, period.endIso);
    if (!list.length) {
      showTopToast("Nenhum lançamento encontrado no período selecionado.", "cancel");
      return;
    }

    const groupSame = Boolean(els.pdfGroupSame.checked);
    const pdfDialog = els.pdfExportModal.querySelector(".modal-dialog");
    withLoading(
      "Gerando relatório PDF...",
      () => {
        exportTransactionsPdf(list, period, { groupSame });
      },
      { container: pdfDialog }
    ).then(() => {
      closePdfModal();
      const modeLabel = groupSame ? " (agrupado)" : "";
      setStatus(`Relatório PDF${modeLabel} exportado: ${period.label} (${list.length} lançamento(s)).`);
      showTopToast(`PDF${modeLabel} exportado com ${list.length} lançamento(s).`, "success");
    });
  });

  // Salvar edição: Lançamento
  els.editTxForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.editing || state.editing.type !== "tx") return;
    const tx = state.transactions.find((t) => t.id === state.editing.id);
    if (!tx) return;

    const desc = els.eTxDesc.value.trim();
    const cat = els.eTxCategory.value.trim() || "Outros";
    const type = els.eTxType.value === "income" ? "income" : "expense";
    const dt = parseDateYMD(els.eTxDate.value);
    const val = parseNumber(els.eTxAmount.value);

    if (!desc) {
      showTopToast("Informe uma descrição válida.", "cancel");
      return;
    }
    if (!dt) {
      showTopToast("Informe uma data válida.", "cancel");
      return;
    }
    if (isNaN(val) || val <= 0) {
      showTopToast("Informe um valor maior que zero.", "cancel");
      return;
    }

    tx.description = desc;
    tx.category = cat;
    tx.type = type;
    tx.amount = Math.abs(val);
    applyDateToTransaction(tx, dt);

    hooks.renderAll(true);
    closeEditModal(false);
    showTopToast(`Lançamento "${tx.description}" atualizado.`, "success");
    setStatus(`Lançamento atualizado: ${tx.description}`);
  });

  // Salvar edição: Compra no Cartão
  els.editCCForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.editing || state.editing.type !== "cc") return;
    const p = state.creditPurchases.find((item) => item.id === state.editing.id);
    if (!p) return;

    const item = els.eCcItem.value.trim();
    const cardId = els.eCcCardSelect.value;
    const cat = els.eCcCategory.value.trim() || "Cartão de Crédito";
    const cur = Math.max(1, parseInt(els.eCcCurInst.value, 10) || 1);
    const tot = Math.max(cur, parseInt(els.eCcTotInst.value, 10) || 1);
    const val = parseNumber(els.eCcVal.value);
    const finished = els.eCcFinished.value === "1";

    if (!item) {
      showTopToast("Informe o item ou descrição da compra.", "cancel");
      return;
    }
    if (isNaN(val) || val <= 0) {
      showTopToast("Informe um valor de parcela maior que zero.", "cancel");
      return;
    }

    p.item = item;
    p.cardId = cardId;
    p.category = cat;
    p.currentInstallment = cur;
    p.totalInstallments = tot;
    p.installmentValue = Math.abs(val);
    p.finished = finished;
    if (!finished) p.finishedCycle = "";
    if (els.eCcStartMode) {
      p.startCycle =
        els.eCcStartMode.value === "custom" && isValidMonthKey(els.eCcStartCycle?.value)
          ? els.eCcStartCycle.value
          : "";
    }

    hooks.renderAll(true);
    closeEditModal(false);
    showTopToast(`Compra "${p.item}" atualizada.`, "success");
    setStatus(`Compra no cartão atualizada: ${p.item}`);
  });

  // Salvar edição: Mensalidade
  els.editSubForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.editing || state.editing.type !== "sub") return;
    const s = state.subscriptions.find((item) => item.id === state.editing.id);
    if (!s) return;

    if (!applyEditedSubscriptionValues(s)) return;

    hooks.renderAll(true);
    closeEditModal(false);
    showTopToast(`Mensalidade "${s.name}" atualizada.`, "success");
    setStatus(`Mensalidade atualizada: ${s.name}`);
  });

  // Lançar mensalidade direto do modal de edição
  els.btnLaunchSubFromEdit.addEventListener("click", () => {
    if (!state.editing || state.editing.type !== "sub") return;
    const s = state.subscriptions.find((item) => item.id === state.editing.id);
    if (!s) return;

    if (!applyEditedSubscriptionValues(s)) return;

    const res = launchSubscription(s);
    hooks.renderAll(true);
    closeEditModal(false);

    if (res.target === "credit") {
      showTopToast(`"${s.name}" lançada no cartão ${res.cardName} e marcada como paga.`, "success");
      setStatus(`Mensalidade "${s.name}" enviada para o cartão ${res.cardName} e marcada como paga.`);
    } else {
      showTopToast(`"${s.name}" lançada em Despesas e marcada como paga.`, "success");
      setStatus(`Mensalidade "${s.name}" enviada para Lançamentos (Despesa) e marcada como paga.`);
    }
  });

  // Excluir registro atual pelo modal de edição
  document.querySelectorAll("[data-delete-current]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!state.editing) return;
      const { type, id } = state.editing;

      if (type === "tx") {
        const tx = state.transactions.find((t) => t.id === id);
        if (!tx) return;
        if (tx.isCreditInvoice && Array.isArray(tx.invoicePurchases)) {
          const undone = await hooks.undoInvoiceLaunch(tx);
          if (undone) closeEditModal(false);
          return;
        }
        const ok = await requestConfirm(
          `Enviar o lançamento "${tx.description}" para a lixeira? Você poderá restaurá-lo nas Configurações.`,
          {
            title: "Mover para a lixeira",
            confirmLabel: "Mover para lixeira",
            danger: true
          }
        );
        if (!ok) return;
        moveTransactionToTrash(tx);
        closeEditModal(false);
      } else if (type === "cc") {
        const p = state.creditPurchases.find((item) => item.id === id);
        if (!p) return;
        const ok = await requestConfirm(
          `Enviar a compra "${p.item}" para a lixeira? Você poderá restaurá-la nas Configurações.`,
          {
            title: "Mover para a lixeira",
            confirmLabel: "Mover para lixeira",
            danger: true
          }
        );
        if (!ok) return;
        moveCreditPurchaseToTrash(p);
        closeEditModal(false);
      } else if (type === "sub") {
        const s = state.subscriptions.find((item) => item.id === id);
        if (!s) return;
        const ok = await requestConfirm(
          `Enviar a mensalidade "${s.name}" para a lixeira? Você poderá restaurá-la nas Configurações.`,
          {
            title: "Mover para a lixeira",
            confirmLabel: "Mover para lixeira",
            danger: true
          }
        );
        if (!ok) return;
        moveSubscriptionToTrash(s);
        closeEditModal(false);
      }
    });
  });
}
