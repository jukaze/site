import { OTHER_PAYMENT_METHODS, PALETTE } from "./constants.js";
import { els } from "./dom.js";
import { genId, getCardById, state } from "./state.js";
import {
  applyDateToTransaction,
  escapeHTML,
  formatCurrency,
  normalizeStr,
  parseNumber,
  requestConfirm,
  setStatus,
  showTopToast,
  startInlineEdit,
  withLoading
} from "./utils.js";
import { updateCardMarquees } from "./marquee.js";
import { hooks } from "./actions.js";
import { openDayOfMonthPicker, openSelectPicker } from "./pickers.js";
import { moveSubscriptionToTrash } from "./trash.js";

function buildSubMethodOptions(selectEl, selectedValue) {
  selectEl.innerHTML = "";

  const grpOther = document.createElement("optgroup");
  grpOther.label = "Conta / Outros (envia para Lançamentos)";
  OTHER_PAYMENT_METHODS.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = `other:${m}`;
    opt.textContent = m;
    grpOther.appendChild(opt);
  });
  selectEl.appendChild(grpOther);

  if (state.creditCards.length > 0) {
    const grpCards = document.createElement("optgroup");
    grpCards.label = "Cartão de Crédito (envia para Cartão de Crédito)";
    state.creditCards.forEach((card) => {
      const opt = document.createElement("option");
      opt.value = `card:${card.id}`;
      opt.textContent = card.name;
      opt.dataset.pwaIcon = "card";
      grpCards.appendChild(opt);
    });
    selectEl.appendChild(grpCards);
  }

  if (selectedValue && Array.from(selectEl.options).some((o) => o.value === selectedValue)) {
    selectEl.value = selectedValue;
  }
}

export function getSubMethodValue(sub) {
  if (sub.cardId && getCardById(sub.cardId)) {
    return `card:${sub.cardId}`;
  }
  const matched = OTHER_PAYMENT_METHODS.find((m) => m === sub.method);
  return `other:${matched || OTHER_PAYMENT_METHODS[0]}`;
}

export function applySubMethodValue(sub, encodedValue) {
  if (encodedValue.startsWith("card:")) {
    const cardId = encodedValue.slice(5);
    const card = getCardById(cardId);
    if (card) {
      sub.cardId = card.id;
      sub.method = card.name;
      return;
    }
  }
  sub.cardId = "";
  sub.method = encodedValue.startsWith("other:") ? encodedValue.slice(6) : encodedValue;
}

export function populateSubMethodSelect() {
  [els.subMethod, els.mSubMethod, els.eSubMethod].forEach((sel) => {
    if (!sel) return;
    const prev = sel.value;
    buildSubMethodOptions(sel, prev);
  });
}

export function createSubscriptionRecord({ name, category, dueDay, encodedMethod, rawVal }) {
  const cleanName = String(name || "").trim();
  const cleanCat = String(category || "").trim() || "Assinaturas";
  const day = Math.min(31, Math.max(1, parseInt(dueDay, 10) || 10));
  const val = parseNumber(rawVal);

  if (!cleanName) return { ok: false, message: "Informe a descrição da mensalidade." };
  if (isNaN(val) || val <= 0) {
    return { ok: false, message: "Informe um valor mensal maior que zero." };
  }

  const sub = {
    id: genId("sub"),
    name: cleanName,
    category: cleanCat,
    dueDay: day,
    cardId: "",
    method: "PIX / Conta",
    amount: Math.abs(val),
    paid: false,
    active: true
  };
  applySubMethodValue(sub, encodedMethod);
  state.subscriptions.unshift(sub);
  hooks.renderAll(true);
  setStatus(`Mensalidade adicionada: ${cleanName}`);
  return {
    ok: true,
    message: `Mensalidade "${cleanName}" (${formatCurrency(sub.amount)}) adicionada.`
  };
}

export function launchSubscription(sub) {
  const now = new Date();
  const maxDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dt = new Date(now.getFullYear(), now.getMonth(), Math.min(sub.dueDay, maxDay));
  const isoDate = [
    dt.getFullYear(),
    String(dt.getMonth() + 1).padStart(2, "0"),
    String(dt.getDate()).padStart(2, "0")
  ].join("-");

  const linkedCard = sub.cardId ? getCardById(sub.cardId) : null;

  if (linkedCard) {
    state.creditPurchases.unshift({
      id: genId("cc"),
      cardId: linkedCard.id,
      item: sub.name,
      category: sub.category,
      date: isoDate,
      currentInstallment: 1,
      totalInstallments: 1,
      installmentValue: sub.amount,
      finished: false,
      lastLaunchedMonth: "",
      startCycle: "",
      finishedCycle: ""
    });
    sub.paid = true;
    return { target: "credit", cardName: linkedCard.name };
  }

  const tx = {
    id: genId("tx"),
    date: null,
    isoDate: "",
    dateStr: "Sem data",
    monthKey: "Sem data",
    description: sub.name,
    category: sub.category,
    type: "expense",
    amount: sub.amount
  };
  applyDateToTransaction(tx, dt);
  state.transactions.unshift(tx);
  sub.paid = true;
  return { target: "overview" };
}

function renderSubsSimpleVisuals(active, totalActive, totalPaid, totalPending) {
  els.subCategoryBreakdown.innerHTML = "";
  if (!active.length || totalActive === 0) {
    els.subCategoryBreakdown.innerHTML = `<div class="empty-state" style="padding:20px;">Nenhuma mensalidade ativa cadastrada.</div>`;
  } else {
    const catMap = new Map();
    active.forEach((s) => {
      catMap.set(s.category, (catMap.get(s.category) || 0) + s.amount);
    });
    const entries = Array.from(catMap.entries())
      .map(([name, val]) => ({ name, val }))
      .sort((a, b) => b.val - a.val);

    entries.forEach((item, idx) => {
      const pct = ((item.val / totalActive) * 100).toFixed(1);
      const color = PALETTE[idx % PALETTE.length];
      const row = document.createElement("div");
      row.innerHTML = `
        <div style="display:flex; justify-content:space-between; margin-bottom:5px; font-size:0.84rem;">
          <span style="display:flex; align-items:center; gap:7px; font-weight:600;">
            <span class="cc-color-dot" style="background:${color}"></span>
            ${escapeHTML(item.name)}
          </span>
          <span class="tabular"><strong>${formatCurrency(item.val)}</strong> <span class="card-subtitle">(${pct}%)</span></span>
        </div>
        <div style="height:8px; border-radius:999px; background:var(--surface-alt); overflow:hidden; border:1px solid var(--border);">
          <div style="height:100%; width:${pct}%; background:${color}; border-radius:999px;"></div>
        </div>
      `;
      els.subCategoryBreakdown.appendChild(row);
    });
  }

  const paidPct = totalActive > 0 ? ((totalPaid / totalActive) * 100).toFixed(1) : "0.0";
  const pendPct = totalActive > 0 ? ((totalPending / totalActive) * 100).toFixed(1) : "0.0";
  els.subPaymentProgress.innerHTML = `
    <div>
      <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:0.84rem;">
        <span class="text-income" style="font-weight:600;">Pago (${paidPct}%)</span>
        <span class="tabular text-income" style="font-weight:700;">${formatCurrency(totalPaid)}</span>
      </div>
      <div style="height:10px; border-radius:999px; background:var(--surface-alt); overflow:hidden; border:1px solid var(--border);">
        <div style="height:100%; width:${paidPct}%; background:var(--income); border-radius:999px;"></div>
      </div>
    </div>
    <div>
      <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:0.84rem;">
        <span class="text-warning" style="font-weight:600;">Pendente (${pendPct}%)</span>
        <span class="tabular text-warning" style="font-weight:700;">${formatCurrency(totalPending)}</span>
      </div>
      <div style="height:10px; border-radius:999px; background:var(--surface-alt); overflow:hidden; border:1px solid var(--border);">
        <div style="height:100%; width:${pendPct}%; background:var(--warning); border-radius:999px;"></div>
      </div>
    </div>
  `;
}

function renderCompactSubList() {
  const list = [...state.subscriptions].sort(
    (a, b) => a.dueDay - b.dueDay || String(b.id || "").localeCompare(String(a.id || ""))
  );

  els.compactSubList.innerHTML = "";
  if (!list.length) {
    els.compactSubList.innerHTML = `<div class="empty-state">Nenhuma mensalidade cadastrada. Use <strong>+ Nova Mensalidade</strong> acima para adicionar.</div>`;
    return;
  }

  list.forEach((s) => {
    const linkedCard = s.cardId ? getCardById(s.cardId) : null;
    let statusBadge = "";
    if (!s.active) {
      statusBadge = `<span class="status-pill status-paused" style="padding:2px 8px; font-size:0.7rem;">Pausada</span>`;
    } else if (s.paid) {
      statusBadge = `<span class="status-pill status-paid" style="padding:2px 8px; font-size:0.7rem;">✓ Pago</span>`;
    } else {
      statusBadge = `<span class="status-pill status-pending" style="padding:2px 8px; font-size:0.7rem;">• Pendente</span>`;
    }

    let methodHTML = "";
    if (linkedCard) {
      const cardColor = linkedCard.color || "var(--primary)";
      const cardSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`;
      methodHTML = `<span class="status-pill sub-card-pill" style="--sub-card-color:${escapeHTML(cardColor)};">${cardSvg}<span>${escapeHTML(linkedCard.name)}</span></span>`;
    } else {
      methodHTML = `<span>${escapeHTML(s.method)}</span>`;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `compact-item ${!s.active ? "is-muted" : ""}`;
    btn.innerHTML = `
      <div class="compact-item-main">
        <span class="compact-item-title">${escapeHTML(s.name)}</span>
        <span class="compact-item-meta">
          ${statusBadge}
          <span class="tabular">Dia ${String(s.dueDay).padStart(2, "0")}</span>
          <span>•</span>
          <span>${escapeHTML(s.category)}</span>
          <span>•</span>
          ${methodHTML}
        </span>
      </div>
      <div class="compact-item-right">
        <span class="compact-item-val tabular text-expense">${formatCurrency(s.amount)}</span>
        <span class="compact-chevron" aria-hidden="true">›</span>
      </div>
    `;
    btn.addEventListener("click", () => hooks.openEditModal("sub", s.id));
    els.compactSubList.appendChild(btn);
  });
}

function renderSubsTable() {
  const search = normalizeStr(els.subSearch.value);
  const list = [...state.subscriptions]
    .filter((s) => {
      if (!search) return true;
      const card = s.cardId ? getCardById(s.cardId) : null;
      const methodLabel = card ? card.name : s.method;
      return normalizeStr(`${s.name} ${s.category} ${methodLabel}`).includes(search);
    })
    .sort((a, b) => a.dueDay - b.dueDay || String(b.id || "").localeCompare(String(a.id || "")));

  els.subTableBody.innerHTML = "";
  if (!list.length) {
    els.subTableBody.innerHTML = `<tr><td colspan="8" class="empty-state">Nenhuma mensalidade cadastrada ainda.</td></tr>`;
    return;
  }

  list.forEach((s) => {
    const tr = document.createElement("tr");
    if (!s.active) tr.className = "row-muted";

    const linkedCard = s.cardId ? getCardById(s.cardId) : null;
    let methodHTML = "";
    if (linkedCard) {
      methodHTML = `
        <span class="card-chip">
          <span class="cc-color-dot" style="background:${escapeHTML(linkedCard.color)}"></span>
          ${escapeHTML(linkedCard.name)}
        </span>
        <span class="route-hint" title="Ao lançar, será enviado para Cartão de Crédito">→ Cartão</span>
      `;
    } else {
      methodHTML = `
        <span>${escapeHTML(s.method)}</span>
        <span class="route-hint" title="Ao lançar, será enviado para Lançamentos">→ Lançamentos</span>
      `;
    }

    let statusBtnHTML = "";
    if (!s.active) {
      statusBtnHTML = `<span class="status-pill status-paused">Pausada</span>`;
    } else if (s.paid) {
      statusBtnHTML = `<button type="button" class="status-pill status-paid btn-toggle-paid" title="Clique para marcar como pendente">✓ Pago</button>`;
    } else {
      statusBtnHTML = `<button type="button" class="status-pill status-pending btn-toggle-paid" title="Clique para marcar como pago">• Pendente</button>`;
    }

    const launchTitle = linkedCard
      ? `Enviar "${s.name}" para a fatura do cartão ${linkedCard.name} e marcar como paga`
      : `Enviar "${s.name}" como despesa para Lançamentos e marcar como paga`;

    tr.innerHTML = `
      <td>${statusBtnHTML}</td>
      <td class="tabular"><span class="editable-cell edit-sub-day" title="Clique para editar dia">Dia ${String(s.dueDay).padStart(2, "0")}</span></td>
      <td><span class="editable-cell edit-sub-name" title="Clique para editar descrição"><span class="table-marquee-viewport"><span class="table-marquee-track">${escapeHTML(s.name)}</span></span></span></td>
      <td><span class="editable-cell edit-sub-cat" title="Clique para editar categoria">${escapeHTML(s.category)}</span></td>
      <td><span class="editable-cell edit-sub-method" title="Clique para selecionar meio de pagamento ou cartão">${methodHTML}</span></td>
      <td class="tabular text-expense" style="text-align:right; font-weight:650;">
        <span class="editable-cell edit-sub-val" title="Clique para editar valor">${formatCurrency(s.amount)}</span>
      </td>
      <td style="text-align:center;">
        <input type="checkbox" class="chk-sub-active" ${s.active ? "checked" : ""} title="Ativar/pausar mensalidade" style="width:16px; height:16px; accent-color:var(--primary); cursor:pointer;" />
      </td>
      <td style="text-align:center; white-space:nowrap;">
        <div class="table-actions">
          <button type="button" class="btn btn-xs btn-income btn-launch-sub" title="${escapeHTML(launchTitle)}">Lançar</button>
          <button type="button" class="btn-icon btn-del-sub" title="Excluir mensalidade">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </td>
    `;

    const paidBtn = tr.querySelector(".btn-toggle-paid");
    if (paidBtn) {
      paidBtn.addEventListener("click", () => {
        s.paid = !s.paid;
        hooks.renderAll(true);
        setStatus(`Mensalidade "${s.name}" marcada como ${s.paid ? "paga" : "pendente"}.`);
      });
    }

    tr.children[1].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-sub-day")) return;
      openDayOfMonthPicker({
        title: `Vencimento — ${s.name}`,
        value: s.dueDay,
        onSelect: (d) => {
          if (isNaN(d) || d < 1 || d > 31 || d === s.dueDay) return;
          s.dueDay = d;
          hooks.renderAll(true);
        }
      });
    });

    tr.children[2].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-sub-name")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "inline-edit-input";
      inp.value = s.name;
      startInlineEdit(tr.children[2], inp, (val) => {
        const novo = val.trim();
        if (!novo || novo === s.name) return false;
        s.name = novo;
        hooks.renderAll(true);
        return true;
      });
    });

    tr.children[3].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-sub-cat")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.setAttribute("list", "categorySuggestions");
      inp.className = "inline-edit-input";
      inp.value = s.category;
      startInlineEdit(tr.children[3], inp, (val) => {
        const novo = val.trim();
        if (!novo || novo === s.category) return false;
        s.category = novo;
        hooks.renderAll(true);
        return true;
      });
    });

    tr.children[4].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-sub-method")) return;
      const currentVal = getSubMethodValue(s);
      const groups = [
        {
          label: "Conta / Outros (envia para Lançamentos)",
          options: OTHER_PAYMENT_METHODS.map((m) => ({
            value: `other:${m}`,
            label: m
          }))
        }
      ];
      if (state.creditCards.length) {
        groups.push({
          label: "Cartão de Crédito (envia para Cartão de Crédito)",
          options: state.creditCards.map((c) => ({
            value: `card:${c.id}`,
            label: c.name,
            icon: "card"
          }))
        });
      }
      openSelectPicker({
        title: "Meio de pagamento",
        groups,
        value: currentVal,
        onSelect: (val) => {
          if (!val || val === currentVal) return;
          applySubMethodValue(s, val);
          hooks.renderAll(true);
          const card = s.cardId ? getCardById(s.cardId) : null;
          setStatus(
            card
              ? `Meio de pagamento de "${s.name}" definido para cartão ${card.name}.`
              : `Meio de pagamento de "${s.name}" definido para ${s.method}.`
          );
        }
      });
    });

    tr.children[5].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-sub-val")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "inline-edit-input tabular";
      inp.style.textAlign = "right";
      inp.value = s.amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      startInlineEdit(tr.children[5], inp, (val) => {
        const parsed = parseNumber(val);
        if (isNaN(parsed) || parsed <= 0) return false;
        s.amount = Math.abs(parsed);
        hooks.renderAll(true);
        return true;
      });
    });

    tr.querySelector(".chk-sub-active").addEventListener("change", (e) => {
      s.active = e.target.checked;
      hooks.renderAll(true);
      setStatus(`Mensalidade "${s.name}" ${s.active ? "ativada" : "pausada"}.`);
    });

    tr.querySelector(".btn-launch-sub").addEventListener("click", () => {
      const res = launchSubscription(s);
      hooks.renderAll(true);
      if (res.target === "credit") {
        setStatus(`Mensalidade "${s.name}" enviada para o cartão ${res.cardName} (Cartão de Crédito) e marcada como paga.`);
      } else {
        setStatus(`Mensalidade "${s.name}" enviada para Lançamentos (Despesa) e marcada como paga.`);
      }
    });

    tr.querySelector(".btn-del-sub").addEventListener("click", () => {
      moveSubscriptionToTrash(s);
    });

    els.subTableBody.appendChild(tr);
  });
  updateCardMarquees();
}

export function renderSubscriptionsSection() {
  populateSubMethodSelect();

  const active = state.subscriptions.filter((s) => s.active);
  const paid = active.filter((s) => s.paid);
  const pending = active.filter((s) => !s.paid);

  const totalActive = active.reduce((acc, s) => acc + s.amount, 0);
  const totalPaid = paid.reduce((acc, s) => acc + s.amount, 0);
  const totalPending = pending.reduce((acc, s) => acc + s.amount, 0);

  els.subKpiTotal.textContent = formatCurrency(totalActive);
  els.subKpiActiveCount.textContent = `${active.length} ativa(s) de ${state.subscriptions.length} cadastrada(s)`;
  els.subKpiPaid.textContent = formatCurrency(totalPaid);
  els.subKpiPaidCount.textContent = `${paid.length} paga(s) neste mês`;
  els.subKpiPending.textContent = formatCurrency(totalPending);
  els.subKpiPendingCount.textContent = `${pending.length} aguardando pagamento`;
  els.subKpiAnnual.textContent = formatCurrency(totalActive * 12);

  renderSubsSimpleVisuals(active, totalActive, totalPaid, totalPending);
  renderCompactSubList();
  renderSubsTable();
  updateCardMarquees();
}

export function initSubscriptionEvents() {
  els.subForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = createSubscriptionRecord({
      name: els.subName.value,
      category: els.subCategory.value,
      dueDay: els.subDay.value,
      encodedMethod: els.subMethod.value,
      rawVal: els.subAmount.value
    });
    showTopToast(res.ok ? `Inserção concluída: ${res.message}` : res.message, res.ok ? "success" : "cancel");
    if (res.ok) {
      els.subName.value = "";
      els.subAmount.value = "";
    }
  });

  els.mSubForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = createSubscriptionRecord({
      name: els.mSubName.value,
      category: els.mSubCategory.value,
      dueDay: els.mSubDay.value,
      encodedMethod: els.mSubMethod.value,
      rawVal: els.mSubAmount.value
    });
    if (res.ok) {
      els.mSubName.value = "";
      els.mSubCategory.value = "";
      els.mSubAmount.value = "";
      hooks.closeQuickAddModal(false);
      showTopToast(`Inserção concluída: ${res.message}`, "success");
    } else {
      showTopToast(res.message, "cancel");
    }
  });

  els.subSearch.addEventListener("input", renderSubsTable);

  els.btnLaunchPendingSubs.addEventListener("click", async () => {
    const pending = state.subscriptions.filter((s) => s.active && !s.paid);
    if (!pending.length) {
      showTopToast("Não há mensalidades ativas pendentes neste mês.", "cancel");
      setStatus("Não há mensalidades ativas pendentes neste mês.");
      return;
    }

    const cardCount = pending.filter((s) => s.cardId && getCardById(s.cardId)).length;
    const txCount = pending.length - cardCount;

    const ok = await requestConfirm(
      `Lançar ${pending.length} mensalidade(s) pendente(s) e marcá-las como pagas?\n\n` +
      `• Para Cartão de Crédito: ${cardCount}\n` +
      `• Para Lançamentos (Despesas): ${txCount}`,
      { title: "Lançar mensalidades pendentes", confirmLabel: "Lançar" }
    );
    if (!ok) {
      return;
    }

    await withLoading("Lançando mensalidades...", () => {
      pending.forEach(launchSubscription);
      hooks.renderAll(true);
    });
    setStatus(`Mensalidades lançadas: ${cardCount} em Cartão de Crédito e ${txCount} em Lançamentos.`);
  });

  els.btnResetSubsMonth.addEventListener("click", async () => {
    const active = state.subscriptions.filter((s) => s.active);
    if (!active.length) return;
    const ok = await requestConfirm(
      "Marcar todas as mensalidades ativas como Pendentes para iniciar um novo mês?",
      { title: "Iniciar novo mês", confirmLabel: "Reiniciar" }
    );
    if (!ok) return;
    await withLoading("Reiniciando mensalidades...", () => {
      active.forEach((s) => { s.paid = false; });
      hooks.renderAll(true);
    });
    setStatus("Pagamentos das mensalidades reiniciados para o novo mês.");
  });
}
