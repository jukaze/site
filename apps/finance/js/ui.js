import { DEFAULT_CATEGORIES, VALID_VIEWS } from "./constants.js";
import { els } from "./dom.js";
import {
  ensureDefaultCardsIfNeeded,
  isPurchaseActiveInCurrentMonth,
  state
} from "./state.js";
import { formatCurrency, requestConfirm, setStatus } from "./utils.js";
import { renderCCProjectionChart, renderDonutChart, renderMonthlyChart } from "./charts.js";
import { updateCardMarquees } from "./marquee.js";
import { cycleThemeMode, getSystemTheme } from "./pwa.js";
import { saveToStorage } from "./storage.js";
import { applyFiltersAndRender } from "./transactions.js";
import { renderCreditSection } from "./credit.js";
import { renderSubscriptionsSection } from "./subscriptions.js";
import { hooks } from "./actions.js";

const THEME_ICONS = {
  auto: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`,
  light: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  dark: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
};

export function syncThemeUI() {
  const mode = state.themeMode || "auto";
  const labels = { auto: "Automático", light: "Claro", dark: "Escuro" };
  if (els.btnThemeIcon) {
    els.btnThemeIcon.innerHTML = THEME_ICONS[mode] || THEME_ICONS.auto;
  }
  if (els.btnThemeLabel) {
    els.btnThemeLabel.textContent = labels[mode] || "Automático";
  }
  if (els.themeModeHint) {
    if (mode === "auto") {
      const sys = getSystemTheme() === "dark" ? "Escuro" : "Claro";
      els.themeModeHint.textContent = `Seguindo o tema do dispositivo (${sys}). Clique para alternar.`;
    } else if (mode === "light") {
      els.themeModeHint.textContent = "Usando Monokai Pro Light (fixo). Clique para alternar.";
    } else {
      els.themeModeHint.textContent = "Usando Monokai Pro Escuro (fixo). Clique para alternar.";
    }
  }
}

export function rerenderVisibleCharts() {
  if (state.settingsOpen) return;
  if (state.viewMode !== "minima") {
    if (state.activeTab === "overview") {
      renderMonthlyChart();
      renderDonutChart();
    } else if (state.activeTab === "credit") {
      renderCCProjectionChart();
    }
  }
}

export function applyViewMode(mode, shouldSave = false) {
  if (!VALID_VIEWS.includes(mode)) mode = "simples";
  state.viewMode = mode;
  document.body.setAttribute("data-view", mode);

  els.viewBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.viewMode === mode);
  });

  if (!state.settingsOpen) {
    if (mode !== "minima") {
      if (state.activeTab === "overview") {
        renderMonthlyChart();
        renderDonutChart();
      } else if (state.activeTab === "credit") {
        renderCCProjectionChart();
      }
    }
    updateCardMarquees();
  }

  if (shouldSave) {
    saveToStorage();
    const labels = { minima: "Mínima", simples: "Simples", detalhada: "Detalhada" };
    setStatus(`Visualização ${labels[mode]} ativada.`);
  }
}

export function applyModulesVisibility() {
  const creditEnabled = state.modules.credit !== false;
  const subsEnabled = state.modules.subscriptions !== false;

  if (els.cfgModuleCredit) els.cfgModuleCredit.checked = creditEnabled;
  if (els.cfgModuleSubs) els.cfgModuleSubs.checked = subsEnabled;

  if (els.navTabCredit) els.navTabCredit.classList.toggle("hidden", !creditEnabled);
  if (els.navTabSubs) els.navTabSubs.classList.toggle("hidden", !subsEnabled);
  if (els.navShell) {
    els.navShell.classList.toggle("hidden", state.settingsOpen || (!creditEnabled && !subsEnabled));
  }

  if (
    (state.activeTab === "credit" && !creditEnabled) ||
    (state.activeTab === "subscriptions" && !subsEnabled)
  ) {
    if (state.settingsOpen) {
      state.activeTab = "overview";
    } else {
      switchTab("overview");
    }
  }
}

export function switchTab(tabName) {
  if (tabName === "credit" && state.modules.credit === false) tabName = "overview";
  if (tabName === "subscriptions" && state.modules.subscriptions === false) tabName = "overview";

  state.settingsOpen = false;
  if (els.settingsModal) els.settingsModal.classList.add("hidden");
  if (els.btnSettingsModal) {
    els.btnSettingsModal.classList.remove("is-active");
    els.btnSettingsModal.setAttribute("aria-expanded", "false");
  }
  if (els.navShell) {
    els.navShell.classList.toggle(
      "hidden",
      state.modules.credit === false && state.modules.subscriptions === false
    );
  }

  state.activeTab = tabName;
  els.navTabs.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  els.tabOverview.classList.toggle("hidden", tabName !== "overview");
  els.tabCredit.classList.toggle("hidden", tabName !== "credit");
  els.tabSubscriptions.classList.toggle("hidden", tabName !== "subscriptions");

  if (state.viewMode !== "minima") {
    if (tabName === "overview") {
      renderMonthlyChart();
      renderDonutChart();
    } else if (tabName === "credit") {
      renderCCProjectionChart();
    }
  }
  updateCardMarquees();
}

function populateCategoryLists() {
  const prevFilter = els.filterCategory.value;
  const txCats = state.transactions.map((t) => t.category);
  const ccCats = state.creditPurchases.map((p) => p.category);
  const subCats = state.subscriptions.map((s) => s.category);

  const uniqueTxCats = Array.from(new Set(txCats)).sort((a, b) => a.localeCompare(b, "pt-BR"));
  [els.filterCategory, els.mFilterCategory].forEach((sel) => {
    if (!sel) return;
    sel.innerHTML = '<option value="all">Todas</option>';
    uniqueTxCats.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = c;
      sel.appendChild(opt);
    });
    if (uniqueTxCats.includes(prevFilter)) sel.value = prevFilter;
  });

  const allSuggestions = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...txCats, ...ccCats, ...subCats])
  ).sort((a, b) => a.localeCompare(b, "pt-BR"));

  els.categorySuggestions.innerHTML = "";
  allSuggestions.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c;
    els.categorySuggestions.appendChild(opt);
  });
}

function updateBadgesAndSummary() {
  const activeCC = state.creditPurchases.filter((p) => isPurchaseActiveInCurrentMonth(p));
  const ccTotal = activeCC.reduce((s, p) => s + p.installmentValue, 0);

  const activeSubs = state.subscriptions.filter((s) => s.active);
  const subsTotal = activeSubs.reduce((s, x) => s + x.amount, 0);

  els.badgeOverview.textContent = state.transactions.length;
  els.badgeCredit.textContent = formatCurrency(ccTotal);
  els.badgeSubs.textContent = formatCurrency(subsTotal);

  els.statusTotal.textContent = `Lançamentos: ${state.transactions.length} • Cartão: ${activeCC.length} • Mensalidades: ${activeSubs.length}`;
}

export function renderAll(shouldSave = false) {
  syncThemeUI();
  applyModulesVisibility();
  applyViewMode(state.viewMode, false);
  populateCategoryLists();
  applyFiltersAndRender();
  renderCreditSection();
  renderSubscriptionsSection();
  updateBadgesAndSummary();
  updateCardMarquees();
  if (shouldSave) saveToStorage();
}

export function initUIEvents() {
  els.viewBtns.forEach((btn) => {
    btn.addEventListener("click", () => applyViewMode(btn.dataset.viewMode, true));
  });

  els.navTabs.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-goto]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.goto));
  });

  [els.filterSearch, els.filterType, els.filterCategory, els.filterStart, els.filterEnd].forEach((el) => {
    const evt = el.tagName === "INPUT" && el.type === "text" ? "input" : "change";
    el.addEventListener(evt, () => {
      state.page = 1;
      state.compactTxPage = 1;
      applyFiltersAndRender();
    });
  });

  els.btnClearFilters.addEventListener("click", () => {
    els.filterSearch.value = "";
    els.filterType.value = "all";
    els.filterCategory.value = "all";
    els.filterStart.value = "";
    els.filterEnd.value = "";
    state.monthFilter = null;
    state.page = 1;
    state.compactTxPage = 1;
    applyFiltersAndRender();
  });

  els.donutMode.addEventListener("change", () => {
    renderDonutChart();
    saveToStorage();
  });

  els.cfgCurrency.addEventListener("change", () => {
    renderAll(true);
  });

  if (els.cfgModuleCredit) {
    els.cfgModuleCredit.addEventListener("change", () => {
      state.modules.credit = els.cfgModuleCredit.checked;
      applyModulesVisibility();
      saveToStorage();
      setStatus(
        state.modules.credit
          ? "Módulo Cartão de Crédito ativado."
          : "Módulo Cartão de Crédito ocultado."
      );
    });
  }

  if (els.cfgModuleSubs) {
    els.cfgModuleSubs.addEventListener("change", () => {
      state.modules.subscriptions = els.cfgModuleSubs.checked;
      applyModulesVisibility();
      saveToStorage();
      setStatus(
        state.modules.subscriptions
          ? "Módulo Mensalidades ativado."
          : "Módulo Mensalidades ocultado."
      );
    });
  }

  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.sortKey === key) state.sortAsc = !state.sortAsc;
      else {
        state.sortKey = key;
        state.sortAsc = key !== "date";
      }
      applyFiltersAndRender();
    });
  });

  els.btnTheme.addEventListener("click", () => {
    const { mode, effective } = cycleThemeMode();
    rerenderVisibleCharts();
    saveToStorage();
    const msgMap = {
      auto: `Tema Automático ativado (${effective === "dark" ? "Escuro" : "Claro"} do dispositivo).`,
      light: "Tema Claro (Monokai Pro Light) ativado.",
      dark: "Tema Escuro (Monokai Pro) ativado."
    };
    setStatus(msgMap[mode]);
  });

  window.addEventListener("resize", () => {
    if (state.settingsOpen) return;
    if (state.viewMode !== "minima") {
      if (state.activeTab === "overview") {
        renderMonthlyChart();
        renderDonutChart();
      } else if (state.activeTab === "credit") {
        renderCCProjectionChart();
      }
    } else {
      updateCardMarquees();
    }
  });

  els.btnClearAll.addEventListener("click", async () => {
    const ok = await requestConfirm(
      "Deseja apagar todos os lançamentos, compras no cartão, mensalidades e dados salvos?",
      {
        title: "Zerar todos os dados",
        confirmLabel: "Zerar Tudo",
        danger: true
      }
    );
    if (!ok) return;
    state.transactions = [];
    state.creditPurchases = [];
    state.subscriptions = [];
    state.creditCards = [];
    ensureDefaultCardsIfNeeded();
    state.selectedCardId = "all";
    state.monthFilter = null;
    state.page = 1;
    state.compactTxPage = 1;
    els.manualFeedback.textContent = "";
    els.ccFeedback.textContent = "";
    els.subFeedback.textContent = "";
    renderAll(true);
    hooks.closeSettingsModal();
    setStatus("Todos os dados foram apagados.");
  });
}
