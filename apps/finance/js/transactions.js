import { els } from "./dom.js";
import { genId, state } from "./state.js";
import {
  applyDateToTransaction,
  escapeHTML,
  formatCurrency,
  monthLabel,
  normalizeStr,
  parseDateYMD,
  parseNumber,
  setStatus,
  showFeedback,
  showTopToast,
  startInlineEdit
} from "./utils.js";
import { renderDonutChart, renderMonthlyChart } from "./charts.js";
import { updateCardMarquees } from "./marquee.js";
import { hooks } from "./actions.js";

export function createTransactionRecord({ rawDate, description, category, type, rawAmount }) {
  const desc = String(description || "").trim();
  const cat = String(category || "").trim() || "Outros";
  const parsedAmount = parseNumber(rawAmount);

  if (!desc) return { ok: false, message: "Informe uma descrição para o lançamento." };
  if (isNaN(parsedAmount) || parsedAmount <= 0) {
    return { ok: false, message: "Informe um valor numérico maior que zero." };
  }

  const dt = rawDate ? parseDateYMD(rawDate) : new Date();
  const tx = {
    id: genId("tx"),
    date: null,
    isoDate: "",
    dateStr: "Sem data",
    monthKey: "Sem data",
    description: desc,
    category: cat,
    type: type === "income" ? "income" : "expense",
    amount: Math.abs(parsedAmount)
  };
  applyDateToTransaction(tx, dt);
  state.transactions.push(tx);
  hooks.renderAll(true);
  setStatus(`Lançamento adicionado: ${desc}`);
  return { ok: true, message: `"${desc}" (${formatCurrency(tx.amount)}) adicionado e salvo.` };
}

export function deleteTransaction(tx) {
  state.transactions = state.transactions.filter((t) => t.id !== tx.id);
  hooks.renderAll(true);
  setStatus(`Lançamento removido: ${tx.description}`);
}

function sortFiltered() {
  const key = state.sortKey;
  const dir = state.sortAsc ? 1 : -1;
  state.filtered.sort((a, b) => {
    if (key === "date") {
      const ta = a.date ? a.date.getTime() : 0;
      const tb = b.date ? b.date.getTime() : 0;
      return (ta - tb) * dir;
    }
    if (key === "amount") {
      const va = a.type === "income" ? a.amount : -a.amount;
      const vb = b.type === "income" ? b.amount : -b.amount;
      return (va - vb) * dir;
    }
    return String(a[key]).localeCompare(String(b[key]), "pt-BR") * dir;
  });
}

function renderActivePills() {
  const pills = [];
  if (els.filterSearch.value.trim()) {
    pills.push({
      label: `Busca: "${els.filterSearch.value.trim()}"`,
      clear: () => { els.filterSearch.value = ""; }
    });
  }
  if (state.monthFilter) {
    pills.push({
      label: `Mês: ${monthLabel(state.monthFilter)}`,
      clear: () => { state.monthFilter = null; }
    });
  }
  if (els.filterCategory.value !== "all") {
    pills.push({
      label: `Categoria: ${els.filterCategory.value}`,
      clear: () => { els.filterCategory.value = "all"; }
    });
  }
  if (els.filterType.value !== "all") {
    pills.push({
      label: `Tipo: ${els.filterType.value === "income" ? "Receitas" : "Despesas"}`,
      clear: () => { els.filterType.value = "all"; }
    });
  }
  if (els.filterStart.value) {
    pills.push({
      label: `De: ${els.filterStart.value.split("-").reverse().join("/")}`,
      clear: () => { els.filterStart.value = ""; }
    });
  }
  if (els.filterEnd.value) {
    pills.push({
      label: `Até: ${els.filterEnd.value.split("-").reverse().join("/")}`,
      clear: () => { els.filterEnd.value = ""; }
    });
  }

  if (els.filterCountBadge) {
    els.filterCountBadge.textContent = String(pills.length);
    els.filterCountBadge.classList.toggle("hidden", pills.length === 0);
  }
  if (els.btnOpenFilterModal) {
    els.btnOpenFilterModal.classList.toggle("has-active-filter", pills.length > 0);
  }

  els.activePills.innerHTML = "";
  pills.forEach((p) => {
    const span = document.createElement("span");
    span.className = "pill";
    span.innerHTML = `${escapeHTML(p.label)} <button title="Remover filtro">&times;</button>`;
    span.querySelector("button").addEventListener("click", () => {
      p.clear();
      state.page = 1;
      state.compactTxPage = 1;
      applyFiltersAndRender();
    });
    els.activePills.appendChild(span);
  });
}

function renderKPIs() {
  let income = 0, expense = 0, inCount = 0, outCount = 0;
  for (const t of state.filtered) {
    if (t.type === "income") {
      income += t.amount;
      inCount++;
    } else {
      expense += t.amount;
      outCount++;
    }
  }
  const balance = income - expense;
  const savings = income > 0 ? ((balance / income) * 100).toFixed(1) : "0.0";
  const avgExp = outCount > 0 ? expense / outCount : 0;

  els.kpiIncome.textContent = formatCurrency(income);
  els.kpiIncomeSub.textContent = `${inCount} lançamento(s)`;
  els.kpiExpense.textContent = formatCurrency(expense);
  els.kpiExpenseSub.textContent = `${outCount} lançamento(s)`;
  els.kpiBalance.textContent = formatCurrency(balance);
  els.kpiBalance.className = `kpi-value tabular ${balance >= 0 ? "text-income" : "text-expense"}`;
  els.kpiSavingsSub.textContent = `Taxa de economia: ${savings}%`;
  els.kpiAvgExpense.textContent = formatCurrency(avgExp);
  els.kpiTotalCount.textContent = `${state.filtered.length} transações filtradas`;
  updateCardMarquees();
}

export function renderCompactTxList() {
  const total = state.filtered.length;
  const maxPage = Math.max(1, Math.ceil(total / state.compactTxPageSize));
  if (state.compactTxPage > maxPage) state.compactTxPage = maxPage;

  const start = (state.compactTxPage - 1) * state.compactTxPageSize;
  const slice = state.filtered.slice(start, start + state.compactTxPageSize);
  els.compactTxList.innerHTML = "";

  if (!slice.length) {
    els.compactTxList.innerHTML = `<div class="empty-state">Nenhum lançamento encontrado. Use <strong>+ Novo Lançamento</strong> acima para adicionar.</div>`;
  } else {
    slice.forEach((tx) => {
      const isIncome = tx.type === "income";
      const isInvoice = Boolean(tx.isCreditInvoice && Array.isArray(tx.invoicePurchases));
      const sign = isIncome ? "+" : "-";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `compact-item ${isInvoice ? "is-invoice-item" : ""}`;
      const invoiceBadge = isInvoice
        ? `<span class="installment-badge invoice-tx-badge">Fatura • ${tx.invoicePurchases.length} item(ns)</span>`
        : "";
      btn.innerHTML = `
        <div class="compact-item-main">
          <span class="compact-item-title">${escapeHTML(tx.description)}</span>
          <span class="compact-item-meta">
            <span class="tabular">${escapeHTML(tx.dateStr)}</span>
            <span>•</span>
            <span>${escapeHTML(tx.category)}</span>
            ${invoiceBadge}
          </span>
        </div>
        <div class="compact-item-right">
          <span class="compact-item-val tabular ${isIncome ? "text-income" : "text-expense"}">${sign}${formatCurrency(tx.amount)}</span>
          <span class="compact-chevron" aria-hidden="true">›</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        if (isInvoice) hooks.openInvoiceModal(tx.id);
        else hooks.openEditModal("tx", tx.id);
      });
      els.compactTxList.appendChild(btn);
    });
  }

  const end = Math.min(total, start + state.compactTxPageSize);
  els.compactTxPageInfo.textContent = total
    ? `Mostrando ${start + 1}–${end} de ${total}`
    : "0 lançamentos";
  els.btnCompactTxPrev.disabled = state.compactTxPage <= 1;
  els.btnCompactTxNext.disabled = state.compactTxPage >= maxPage;
  els.compactTxPagination.classList.toggle("hidden", total === 0);
}

export function renderTable() {
  const total = state.filtered.length;
  const maxPage = Math.max(1, Math.ceil(total / state.pageSize));
  if (state.page > maxPage) state.page = maxPage;

  const start = (state.page - 1) * state.pageSize;
  const slice = state.filtered.slice(start, start + state.pageSize);
  els.tableBody.innerHTML = "";

  if (!slice.length) {
    els.tableBody.innerHTML = `<tr><td colspan="6" class="empty-state">Nenhum lançamento encontrado. Adicione um lançamento acima ou importe um arquivo JSON.</td></tr>`;
  } else {
    slice.forEach((tx) => {
      const tr = document.createElement("tr");
      const isIncome = tx.type === "income";
      const isInvoice = Boolean(tx.isCreditInvoice && Array.isArray(tx.invoicePurchases));
      const sign = isIncome ? "+" : "-";

      if (isInvoice) {
        tr.className = "row-invoice-tx";
        tr.title = "Clique para ver todas as compras desta fatura";
        const dotColor = tx.invoiceCardColor || "var(--purple)";
        tr.innerHTML = `
          <td class="tabular">${escapeHTML(tx.dateStr)}</td>
          <td>
            <span class="invoice-row-title">
              <span class="cc-color-dot" style="background:${escapeHTML(dotColor)}"></span>
              <span>${escapeHTML(tx.description)}</span>
              <span class="installment-badge invoice-tx-badge">${tx.invoicePurchases.length} item(ns)</span>
            </span>
          </td>
          <td>${escapeHTML(tx.category)}</td>
          <td><span class="type-pill type-expense">Despesa</span></td>
          <td class="tabular text-expense" style="text-align:right; font-weight:650;">${sign}${formatCurrency(tx.amount)}</td>
          <td style="text-align:center;">
            <button type="button" class="btn-icon btn-undo-invoice" title="Desfazer lançamento da fatura e voltar para Cartão de Crédito">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>
            </button>
          </td>
        `;
        tr.addEventListener("click", (e) => {
          if (e.target.closest(".btn-undo-invoice")) return;
          hooks.openInvoiceModal(tx.id);
        });
        tr.querySelector(".btn-undo-invoice").addEventListener("click", () => {
          hooks.undoInvoiceLaunch(tx);
        });
        els.tableBody.appendChild(tr);
        return;
      }

      tr.innerHTML = `
        <td class="tabular"><span class="editable-cell edit-date" title="Clique para editar data">${escapeHTML(tx.dateStr)}</span></td>
        <td><span class="editable-cell edit-desc" title="Clique para editar descrição">${escapeHTML(tx.description)}</span></td>
        <td><span class="editable-cell edit-cat" title="Clique para editar categoria">${escapeHTML(tx.category)}</span></td>
        <td><span class="editable-cell edit-type type-pill ${isIncome ? "type-income" : "type-expense"}" title="Clique para alterar tipo">${isIncome ? "Receita" : "Despesa"}</span></td>
        <td class="tabular ${isIncome ? "text-income" : "text-expense"}" style="text-align:right; font-weight:650;">
          <span class="editable-cell edit-amount" title="Clique para editar valor">${sign}${formatCurrency(tx.amount)}</span>
        </td>
        <td style="text-align:center;">
          <button type="button" class="btn-icon btn-del" title="Excluir lançamento">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </td>
      `;

      tr.children[0].addEventListener("click", (e) => {
        if (!e.target.closest(".edit-date")) return;
        const inp = document.createElement("input");
        inp.type = "date";
        inp.className = "inline-edit-input";
        inp.value = tx.isoDate || "";
        startInlineEdit(tr.children[0], inp, (val) => {
          if (!val || val === tx.isoDate) return false;
          const dt = parseDateYMD(val);
          if (!dt) return false;
          applyDateToTransaction(tx, dt);
          hooks.renderAll(true);
          setStatus(`Data atualizada para ${tx.dateStr}.`);
          return true;
        });
      });

      tr.children[1].addEventListener("click", (e) => {
        if (!e.target.closest(".edit-desc")) return;
        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "inline-edit-input";
        inp.value = tx.description;
        startInlineEdit(tr.children[1], inp, (val) => {
          const novo = val.trim();
          if (!novo || novo === tx.description) return false;
          tx.description = novo;
          hooks.renderAll(true);
          setStatus(`Descrição atualizada: ${tx.description}`);
          return true;
        });
      });

      tr.children[2].addEventListener("click", (e) => {
        if (!e.target.closest(".edit-cat")) return;
        const inp = document.createElement("input");
        inp.type = "text";
        inp.setAttribute("list", "categorySuggestions");
        inp.className = "inline-edit-input";
        inp.value = tx.category;
        startInlineEdit(tr.children[2], inp, (val) => {
          const novo = val.trim();
          if (!novo || novo === tx.category) return false;
          tx.category = novo;
          hooks.renderAll(true);
          setStatus(`Categoria atualizada para "${tx.category}".`);
          return true;
        });
      });

      tr.children[3].addEventListener("click", (e) => {
        if (!e.target.closest(".edit-type")) return;
        const sel = document.createElement("select");
        sel.className = "inline-edit-input";
        sel.innerHTML = `<option value="expense">Despesa</option><option value="income">Receita</option>`;
        sel.value = tx.type;
        startInlineEdit(tr.children[3], sel, (val) => {
          if ((val !== "income" && val !== "expense") || val === tx.type) return false;
          tx.type = val;
          hooks.renderAll(true);
          setStatus(`Tipo alterado para ${val === "income" ? "Receita" : "Despesa"}.`);
          return true;
        });
      });

      tr.children[4].addEventListener("click", (e) => {
        if (!e.target.closest(".edit-amount")) return;
        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "inline-edit-input tabular";
        inp.style.textAlign = "right";
        inp.value = tx.amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        startInlineEdit(tr.children[4], inp, (val) => {
          const parsed = parseNumber(val);
          if (isNaN(parsed) || parsed <= 0) return false;
          const novo = Math.abs(parsed);
          if (Math.abs(novo - tx.amount) < 0.0001) return false;
          tx.amount = novo;
          hooks.renderAll(true);
          setStatus(`Valor atualizado para ${formatCurrency(tx.amount)}.`);
          return true;
        });
      });

      tr.querySelector(".btn-del").addEventListener("click", () => deleteTransaction(tx));
      els.tableBody.appendChild(tr);
    });
  }

  const end = Math.min(total, start + state.pageSize);
  els.pageInfo.textContent = total
    ? `Mostrando ${start + 1}–${end} de ${total} lançamentos (Página ${state.page}/${maxPage})`
    : "0 lançamentos";
  els.btnPrevPage.disabled = state.page <= 1;
  els.btnNextPage.disabled = state.page >= maxPage;
}

export function applyFiltersAndRender() {
  const search = normalizeStr(els.filterSearch.value);
  const typeFilter = els.filterType.value;
  const catFilter = els.filterCategory.value;
  const start = els.filterStart.value;
  const end = els.filterEnd.value;

  state.filtered = state.transactions.filter((t) => {
    if (typeFilter !== "all" && t.type !== typeFilter) return false;
    if (catFilter !== "all" && t.category !== catFilter) return false;
    if (state.monthFilter && t.monthKey !== state.monthFilter) return false;
    if (start && t.isoDate && t.isoDate < start) return false;
    if (end && t.isoDate && t.isoDate > end) return false;
    if ((start || end) && !t.isoDate) return false;
    if (search) {
      const hay = normalizeStr(`${t.description} ${t.category}`);
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  sortFiltered();
  renderActivePills();
  renderKPIs();
  renderCompactTxList();
  renderTable();
  if (state.activeTab === "overview" && state.viewMode !== "minima") {
    renderMonthlyChart();
    renderDonutChart();
  }
}

export function initTransactionEvents() {
  els.manualEntryForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = createTransactionRecord({
      rawDate: els.newDate.value,
      description: els.newDesc.value,
      category: els.newCategory.value,
      type: els.newType.value,
      rawAmount: els.newAmount.value
    });
    showFeedback(els.manualFeedback, res.message, !res.ok);
    if (res.ok) {
      els.newDesc.value = "";
      els.newAmount.value = "";
      els.newDesc.focus();
    }
  });

  els.mTxForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = createTransactionRecord({
      rawDate: els.mNewDate.value,
      description: els.mNewDesc.value,
      category: els.mNewCategory.value,
      type: els.mNewType.value,
      rawAmount: els.mNewAmount.value
    });
    if (res.ok) {
      els.mNewDesc.value = "";
      els.mNewCategory.value = "";
      els.mNewAmount.value = "";
      hooks.closeQuickAddModal(false);
      showTopToast(`Inserção concluída: ${res.message}`, "success");
    } else {
      showFeedback(els.mTxFeedback, res.message, true);
    }
  });

  els.btnCompactTxPrev.addEventListener("click", () => {
    if (state.compactTxPage > 1) {
      state.compactTxPage--;
      renderCompactTxList();
    }
  });
  els.btnCompactTxNext.addEventListener("click", () => {
    state.compactTxPage++;
    renderCompactTxList();
  });

  els.btnPrevPage.addEventListener("click", () => {
    if (state.page > 1) {
      state.page--;
      renderTable();
    }
  });
  els.btnNextPage.addEventListener("click", () => {
    state.page++;
    renderTable();
  });
}
