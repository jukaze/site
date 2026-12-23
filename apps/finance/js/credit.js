import { els } from "./dom.js";
import {
  currentMonthKey,
  ensureDefaultCardsIfNeeded,
  genId,
  getCardById,
  getCardCycleMonth,
  isPurchaseActiveInCurrentMonth,
  isPurchaseFuture,
  isPurchaseLaunchedThisMonth,
  isValidMonthKey,
  remainingInstallmentsCount,
  remainingTotalValue,
  shiftMonthKey,
  state
} from "./state.js";
import {
  applyDateToTransaction,
  escapeHTML,
  formatCurrency,
  monthLabel,
  normalizeStr,
  parseNumber,
  requestConfirm,
  setStatus,
  showFeedback,
  showTopToast,
  startInlineEdit
} from "./utils.js";
import { renderCCProjectionChart } from "./charts.js";
import { updateCardMarquees } from "./marquee.js";
import { hooks } from "./actions.js";

export function syncPurchaseStartCycleSelect(cardSelectEl, modeSelectEl, monthInputEl, monthWrapEl = null) {
  if (!modeSelectEl) return;
  const cardId = cardSelectEl ? cardSelectEl.value : "";
  const cycle = getCardCycleMonth(cardId);
  const optCur = modeSelectEl.querySelector('option[value="current"]');
  const optNext = modeSelectEl.querySelector('option[value="next"]');
  const optPlus2 = modeSelectEl.querySelector('option[value="plus2"]');
  if (optCur) optCur.textContent = `Ciclo atual (${monthLabel(cycle)})`;
  if (optNext) optNext.textContent = `Próximo ciclo (${monthLabel(shiftMonthKey(cycle, 1))})`;
  if (optPlus2) optPlus2.textContent = `Daqui a 2 ciclos (${monthLabel(shiftMonthKey(cycle, 2))})`;

  const isCustom = modeSelectEl.value === "custom";
  if (monthWrapEl) {
    monthWrapEl.classList.toggle("hidden", !isCustom);
  } else if (monthInputEl) {
    monthInputEl.classList.toggle("hidden", !isCustom);
  }
  if (monthInputEl && !isValidMonthKey(monthInputEl.value)) {
    monthInputEl.value = shiftMonthKey(cycle, 1);
  }
}

export function resolveStartCycleFromMode(mode, customMonth, cardId) {
  const cycle = getCardCycleMonth(cardId);
  if (mode === "next") return shiftMonthKey(cycle, 1);
  if (mode === "plus2") return shiftMonthKey(cycle, 2);
  if (mode === "custom") {
    return isValidMonthKey(customMonth) ? customMonth : shiftMonthKey(cycle, 1);
  }
  return "";
}

export function createCreditCardRecord({ name, color, dueDay }) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return { ok: false, message: "Informe o nome do cartão." };

  const card = {
    id: genId("card"),
    name: cleanName,
    color: color || "#ab9df2",
    dueDay: Math.min(31, Math.max(1, parseInt(dueDay, 10) || 10)),
    cycleMonth: currentMonthKey()
  };
  state.creditCards.push(card);
  hooks.renderAll(true);
  els.ccCardSelect.value = card.id;
  els.mCcCardSelect.value = card.id;
  syncPurchaseStartCycleSelect(els.ccCardSelect, els.ccStartMode, els.ccStartMonth, els.ccStartMonthWrap);
  syncPurchaseStartCycleSelect(els.mCcCardSelect, els.mCcStartMode, els.mCcStartMonth);
  setStatus(`Cartão "${card.name}" criado.`);
  return { ok: true, card, message: `Cartão "${card.name}" adicionado com sucesso.` };
}

export function createCreditPurchaseRecord({
  cardId,
  item,
  category,
  date,
  curInst,
  totInst,
  rawVal,
  startCycle = ""
}) {
  const cleanItem = String(item || "").trim();
  const cleanCat = String(category || "").trim() || "Cartão de Crédito";
  const cur = Math.max(1, parseInt(curInst, 10) || 1);
  const tot = Math.max(cur, parseInt(totInst, 10) || 1);
  const val = parseNumber(rawVal);
  const validStart = isValidMonthKey(startCycle) ? startCycle : "";

  if (!cleanItem) return { ok: false, message: "Informe o item ou descrição da compra." };
  if (isNaN(val) || val <= 0) {
    return { ok: false, message: "Informe um valor de parcela maior que zero." };
  }

  const purchase = {
    id: genId("cc"),
    cardId,
    item: cleanItem,
    category: cleanCat,
    date: date || "",
    currentInstallment: cur,
    totalInstallments: tot,
    installmentValue: Math.abs(val),
    finished: false,
    lastLaunchedMonth: "",
    startCycle: validStart,
    finishedCycle: ""
  };
  state.creditPurchases.push(purchase);
  hooks.renderAll(true);
  const card = getCardById(cardId);
  const isFuture = isPurchaseFuture(purchase);
  setStatus(
    isFuture
      ? `Compra futura adicionada no cartão (${monthLabel(validStart)}): ${cleanItem}`
      : `Compra adicionada no cartão: ${cleanItem}`
  );
  return {
    ok: true,
    message: isFuture
      ? `"${cleanItem}" (${cur}/${tot}) agendada para ${monthLabel(validStart)} no cartão ${card ? card.name : ""}.`
      : `"${cleanItem}" (${cur}/${tot}) adicionado ao cartão ${card ? card.name : ""}.`
  };
}

export async function undoInvoiceLaunch(tx) {
  if (!tx || !tx.isCreditInvoice || !Array.isArray(tx.invoicePurchases)) return false;

  const ok = await requestConfirm(
    `Desfazer o lançamento de "${tx.description}" (${formatCurrency(tx.amount)})?\n\nAs ${tx.invoicePurchases.length} compra(s) voltarão para o mês atual na aba Cartão de Crédito.`,
    {
      title: "Desfazer lançamento da fatura",
      confirmLabel: "Desfazer e devolver",
      danger: false
    }
  );
  if (!ok) return false;

  ensureDefaultCardsIfNeeded();
  const fallbackCardId =
    (tx.invoiceCardId && getCardById(tx.invoiceCardId) ? tx.invoiceCardId : "") ||
    state.creditCards[0]?.id ||
    "";

  let restoredCount = 0;
  tx.invoicePurchases.forEach((snap) => {
    const existing = snap.id
      ? state.creditPurchases.find((p) => p.id === snap.id)
      : null;

    if (existing) {
      existing.lastLaunchedMonth = "";
      existing.finished = false;
      existing.finishedCycle = "";
      restoredCount++;
    } else if (fallbackCardId) {
      state.creditPurchases.push({
        id: snap.id || genId("cc"),
        cardId: fallbackCardId,
        item: String(snap.item || "Compra"),
        category: String(snap.category || "Cartão de Crédito"),
        date: typeof snap.date === "string" ? snap.date : "",
        currentInstallment: Math.max(1, parseInt(snap.currentInstallment, 10) || 1),
        totalInstallments: Math.max(1, parseInt(snap.totalInstallments, 10) || 1),
        installmentValue: Math.abs(Number(snap.installmentValue) || 0),
        finished: false,
        lastLaunchedMonth: "",
        startCycle: "",
        finishedCycle: ""
      });
      restoredCount++;
    }
  });

  state.transactions = state.transactions.filter((t) => t.id !== tx.id);
  hooks.renderAll(true);
  showTopToast(
    `Lançamento desfeito: ${restoredCount} compra(s) devolvida(s) para Cartão de Crédito.`,
    "success"
  );
  setStatus(
    `Fatura "${tx.description}" desfeita — ${restoredCount} compra(s) retornada(s) ao mês atual no Cartão de Crédito.`
  );
  return true;
}

export function populateCCCardSelect() {
  [els.ccCardSelect, els.mCcCardSelect, els.eCcCardSelect].forEach((sel) => {
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = "";
    state.creditCards.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
    if (state.creditCards.some((c) => c.id === prev)) {
      sel.value = prev;
    }
  });
}

export function stepCardCycle(cardId, delta, { silent = false } = {}) {
  const card = getCardById(cardId);
  if (!card || (delta !== 1 && delta !== -1)) return false;

  const oldCycle = getCardCycleMonth(card);
  const newCycle = shiftMonthKey(oldCycle, delta);
  card.cycleMonth = newCycle;

  state.creditPurchases.forEach((p) => {
    if (p.cardId !== card.id) return;
    const hasStart = isValidMonthKey(p.startCycle);

    if (delta > 0) {
      if (p.finished) return;
      if (!hasStart || p.startCycle <= oldCycle) {
        if (p.lastLaunchedMonth === oldCycle) {
          p.lastLaunchedMonth = "";
        }
        if (p.currentInstallment >= p.totalInstallments) {
          p.finished = true;
          p.finishedCycle = newCycle;
        } else {
          p.currentInstallment += 1;
        }
      }
    } else {
      if (p.finished) {
        if (p.finishedCycle === oldCycle) {
          p.finished = false;
          p.finishedCycle = "";
          if (p.lastLaunchedMonth > newCycle) {
            p.lastLaunchedMonth = "";
          }
        }
      } else {
        if (p.lastLaunchedMonth && p.lastLaunchedMonth > newCycle) {
          p.lastLaunchedMonth = "";
        }
        if ((!hasStart || p.startCycle <= newCycle) && p.currentInstallment > 1) {
          p.currentInstallment -= 1;
        }
      }
    }
  });

  if (!silent) {
    hooks.renderAll(true);
    const dirLabel = delta > 0 ? "avançado" : "retornado";
    showTopToast(`Ciclo de "${card.name}" ${dirLabel} para ${monthLabel(newCycle)}.`, "success");
    setStatus(`Ciclo do cartão "${card.name}" ${dirLabel} para ${monthLabel(newCycle)}.`);
  }
  return true;
}

export function setCardCycleManual(cardId, newCycleMonth) {
  const card = getCardById(cardId);
  if (!card || !isValidMonthKey(newCycleMonth)) return false;
  if (newCycleMonth === getCardCycleMonth(card)) return false;

  card.cycleMonth = newCycleMonth;
  hooks.renderAll(true);
  showTopToast(
    `Ciclo de "${card.name}" definido manualmente para ${monthLabel(newCycleMonth)} (compras mantidas).`,
    "success"
  );
  setStatus(
    `Ciclo do cartão "${card.name}" definido manualmente para ${monthLabel(newCycleMonth)} sem alterar compras.`
  );
  return true;
}

function renderCCDeck(activeItems) {
  els.ccDeck.innerHTML = "";

  const allCard = document.createElement("div");
  const allSum = activeItems.reduce((s, p) => s + p.installmentValue, 0);
  const allFutureCount = state.creditPurchases.filter((p) => isPurchaseFuture(p)).length;
  allCard.className = `cc-wallet-card ${state.selectedCardId === "all" ? "selected" : ""}`;
  allCard.innerHTML = `
    <div class="cc-wallet-top">
      <span class="cc-wallet-name">
        <span class="cc-color-dot" style="background:var(--primary)"></span>
        <span class="card-marquee-viewport"><span class="card-marquee-track">Todos os Cartões</span></span>
      </span>
      <span class="tab-badge tabular">${activeItems.length}</span>
    </div>
    <div class="cc-wallet-amount tabular card-marquee-viewport"><span class="card-marquee-track">${formatCurrency(allSum)}</span></div>
    <div class="cc-wallet-meta card-marquee-viewport">
      <div class="card-marquee-track cc-wallet-meta-track">
        <span>Soma geral das faturas</span>
        <span>${state.creditCards.length} cartões${allFutureCount ? ` • ${allFutureCount} futura(s)` : ""}</span>
      </div>
    </div>
  `;
  allCard.addEventListener("click", () => {
    state.selectedCardId = "all";
    renderCreditSection();
  });
  els.ccDeck.appendChild(allCard);

  state.creditCards.forEach((card) => {
    const cardCycle = getCardCycleMonth(card);
    const cardItems = activeItems.filter((p) => p.cardId === card.id);
    const cardSum = cardItems.reduce((s, p) => s + p.installmentValue, 0);
    const cardRemaining = state.creditPurchases
      .filter((p) => p.cardId === card.id && !p.finished)
      .reduce((s, p) => s + remainingTotalValue(p), 0);
    const cardFutureCount = state.creditPurchases.filter(
      (p) => p.cardId === card.id && isPurchaseFuture(p)
    ).length;
    const isSelected = state.selectedCardId === card.id;

    const div = document.createElement("div");
    div.className = `cc-wallet-card ${isSelected ? "selected" : ""}`;
    div.innerHTML = `
      <div class="cc-wallet-top">
        <span class="cc-wallet-name">
          <span class="cc-color-dot" style="background:${escapeHTML(card.color)}"></span>
          <span class="card-marquee-viewport"><span class="card-marquee-track">${escapeHTML(card.name)}</span></span>
        </span>
        <span class="tab-badge tabular">${cardItems.length} item(ns)</span>
      </div>
      <div class="cc-wallet-amount tabular card-marquee-viewport"><span class="card-marquee-track">${formatCurrency(cardSum)}</span></div>
      <div class="cc-wallet-meta card-marquee-viewport">
        <div class="card-marquee-track cc-wallet-meta-track">
          <span>Venc. dia ${card.dueDay}</span>
          <span class="tabular">Restante: ${formatCurrency(cardRemaining)}${cardFutureCount ? ` • ${cardFutureCount} futura(s)` : ""}</span>
        </div>
      </div>
      <div class="cc-cycle-bar" title="Controle de ciclo independente deste cartão">
        <button type="button" class="cc-cycle-btn btn-cycle-prev" title="Voltar 1 ciclo" aria-label="Voltar 1 ciclo">‹</button>
        <button type="button" class="cc-cycle-current btn-cycle-manual" title="Definir ciclo manualmente (sem afetar as compras presentes)">
          <span>Ciclo: <strong>${escapeHTML(monthLabel(cardCycle))}</strong></span>
          <span class="cc-cycle-edit-icon" aria-hidden="true">✎</span>
        </button>
        <button type="button" class="cc-cycle-btn btn-cycle-next" title="Avançar 1 ciclo" aria-label="Avançar 1 ciclo">›</button>
      </div>
      <div class="cc-wallet-actions">
        <button type="button" class="btn btn-xs btn-income btn-launch-card" title="Criar uma despesa nos Lançamentos com o total desta fatura">Lançar Fatura</button>
        ${state.creditCards.length > 1 ? `<button type="button" class="btn btn-xs btn-ghost-danger btn-del-card" title="Remover cartão">Excluir</button>` : ""}
      </div>
    `;

    div.addEventListener("click", (e) => {
      if (e.target.closest("button, input, .cc-cycle-bar")) return;
      state.selectedCardId = isSelected ? "all" : card.id;
      renderCreditSection();
    });

    const cycleBar = div.querySelector(".cc-cycle-bar");
    const bindCycleBarEvents = () => {
      const prevBtn = cycleBar.querySelector(".btn-cycle-prev");
      const nextBtn = cycleBar.querySelector(".btn-cycle-next");
      const manualBtn = cycleBar.querySelector(".btn-cycle-manual");

      if (prevBtn) {
        prevBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          stepCardCycle(card.id, -1);
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          stepCardCycle(card.id, 1);
        });
      }
      if (manualBtn) {
        manualBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          cycleBar.innerHTML = `
            <input type="month" class="cc-cycle-month-input" value="${cardCycle}" aria-label="Definir ciclo manualmente" />
            <button type="button" class="cc-cycle-btn btn-cycle-apply" title="Aplicar ciclo manualmente">✓</button>
            <button type="button" class="cc-cycle-btn btn-cycle-cancel" title="Cancelar">✕</button>
          `;
          const inp = cycleBar.querySelector(".cc-cycle-month-input");
          const applyBtn = cycleBar.querySelector(".btn-cycle-apply");
          const cancelBtn = cycleBar.querySelector(".btn-cycle-cancel");
          let done = false;

          const restoreBar = () => {
            if (done) return;
            done = true;
            renderCreditSection();
          };
          const commitManual = () => {
            if (done) return;
            const val = inp.value;
            if (!isValidMonthKey(val) || val === cardCycle) {
              restoreBar();
              return;
            }
            done = true;
            setCardCycleManual(card.id, val);
          };

          applyBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            commitManual();
          });
          cancelBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            restoreBar();
          });
          inp.addEventListener("change", commitManual);
          inp.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter") {
              ev.preventDefault();
              commitManual();
            } else if (ev.key === "Escape") {
              ev.preventDefault();
              restoreBar();
            }
          });
          inp.focus();
        });
      }
    };
    bindCycleBarEvents();

    div.querySelector(".btn-launch-card").addEventListener("click", () => {
      if (cardSum <= 0 || !cardItems.length) {
        showTopToast(`A fatura do cartão "${card.name}" (${monthLabel(cardCycle)}) está zerada.`, "cancel");
        setStatus(`A fatura do cartão "${card.name}" está zerada.`);
        return;
      }

      const invoicePurchases = cardItems.map((p) => ({
        id: p.id,
        item: p.item,
        category: p.category,
        date: p.date || "",
        currentInstallment: p.currentInstallment,
        totalInstallments: p.totalInstallments,
        installmentValue: p.installmentValue
      }));

      const tx = {
        id: genId("tx"),
        date: null,
        isoDate: "",
        dateStr: "Sem data",
        monthKey: "Sem data",
        description: `Fatura Cartão ${card.name} (${monthLabel(cardCycle)})`,
        category: "Cartão de Crédito",
        type: "expense",
        amount: cardSum,
        isCreditInvoice: true,
        invoiceCardId: card.id,
        invoiceCardName: card.name,
        invoiceCardColor: card.color,
        invoicePurchases
      };
      applyDateToTransaction(tx, new Date());
      state.transactions.push(tx);

      // Oculta as compras lançadas do ciclo atual do cartão
      cardItems.forEach((p) => {
        p.lastLaunchedMonth = cardCycle;
        if (p.currentInstallment >= p.totalInstallments) {
          p.finished = true;
          p.finishedCycle = cardCycle;
        }
      });

      hooks.renderAll(true);
      showTopToast(`Fatura "${card.name}" (${formatCurrency(cardSum)}) lançada em Despesas.`, "success");
      setStatus(`Fatura "${card.name}" (${formatCurrency(cardSum)}) lançada com ${invoicePurchases.length} compra(s) e ocultada do ciclo ${monthLabel(cardCycle)}.`);
    });

    const delBtn = div.querySelector(".btn-del-card");
    if (delBtn) {
      delBtn.addEventListener("click", async () => {
        const count = state.creditPurchases.filter((p) => p.cardId === card.id).length;
        const subCount = state.subscriptions.filter((s) => s.cardId === card.id).length;
        let msg = `Excluir o cartão "${card.name}"?`;
        if (count > 0 || subCount > 0) {
          msg = `Excluir o cartão "${card.name}" removerá ${count} compra(s) deste cartão e desvinculará ${subCount} mensalidade(s) para "PIX / Conta". Continuar?`;
        }
        const ok = await requestConfirm(msg, {
          title: "Excluir cartão",
          confirmLabel: "Excluir",
          danger: true
        });
        if (!ok) return;
        state.creditCards = state.creditCards.filter((c) => c.id !== card.id);
        state.creditPurchases = state.creditPurchases.filter((p) => p.cardId !== card.id);
        state.subscriptions.forEach((s) => {
          if (s.cardId === card.id) {
            s.cardId = "";
            s.method = "PIX / Conta";
          }
        });
        if (state.selectedCardId === card.id) state.selectedCardId = "all";
        hooks.renderAll(true);
        showTopToast(`Cartão "${card.name}" excluído.`, "success");
        setStatus(`Cartão "${card.name}" removido.`);
      });
    }

    els.ccDeck.appendChild(div);
  });

  updateCardMarquees();
}

function renderCCBreakdown(activeItems, total) {
  els.ccBreakdownList.innerHTML = "";
  if (total === 0) {
    els.ccBreakdownList.innerHTML = `<div class="empty-state" style="padding:28px;">Nenhuma compra ativa nos cartões.</div>`;
    return;
  }

  state.creditCards.forEach((card) => {
    const sum = activeItems
      .filter((p) => p.cardId === card.id)
      .reduce((s, p) => s + p.installmentValue, 0);
    const pct = total > 0 ? ((sum / total) * 100).toFixed(1) : "0.0";

    const row = document.createElement("div");
    row.innerHTML = `
      <div style="display:flex; justify-content:space-between; margin-bottom:5px; font-size:0.84rem;">
        <span style="display:flex; align-items:center; gap:7px; font-weight:600;">
          <span class="cc-color-dot" style="background:${escapeHTML(card.color)}"></span>
          ${escapeHTML(card.name)}
        </span>
        <span class="tabular"><strong>${formatCurrency(sum)}</strong> <span class="card-subtitle">(${pct}%)</span></span>
      </div>
      <div style="height:8px; border-radius:999px; background:var(--surface-alt); overflow:hidden; border:1px solid var(--border);">
        <div style="height:100%; width:${pct}%; background:${escapeHTML(card.color)}; border-radius:999px;"></div>
      </div>
    `;
    els.ccBreakdownList.appendChild(row);
  });
}

function renderCompactCCList() {
  const statusFilter = els.compactCCStatusFilter.value;
  const list = state.creditPurchases.filter((p) => {
    if (statusFilter === "active" && !isPurchaseActiveInCurrentMonth(p)) return false;
    if (statusFilter === "future" && !isPurchaseFuture(p)) return false;
    if (state.selectedCardId !== "all" && p.cardId !== state.selectedCardId) return false;
    return true;
  });

  els.compactCCList.innerHTML = "";
  if (!list.length) {
    const emptyMsg =
      statusFilter === "future"
        ? "Nenhuma compra futura agendada."
        : "Nenhuma compra pendente neste ciclo. Use <strong>+ Nova Compra</strong> acima para adicionar.";
    els.compactCCList.innerHTML = `<div class="empty-state">${emptyMsg}</div>`;
    return;
  }

  list.forEach((p) => {
    const card = getCardById(p.cardId) || { name: "Cartão", color: "#939293" };
    const future = !p.finished && isPurchaseFuture(p);
    const launchedThisMonth = !p.finished && !future && isPurchaseLaunchedThisMonth(p);
    let instLabel = "";
    if (p.finished) {
      instLabel = `<span class="installment-badge done">Quitada</span>`;
    } else if (future) {
      instLabel = `<span class="installment-badge future">Futura (${escapeHTML(monthLabel(p.startCycle))}) • ${p.currentInstallment}/${p.totalInstallments}</span>`;
    } else if (launchedThisMonth) {
      instLabel = `<span class="installment-badge launched">Lançada (${p.currentInstallment}/${p.totalInstallments})</span>`;
    } else if (p.totalInstallments === 1) {
      instLabel = `<span class="installment-badge single">À vista (1/1)</span>`;
    } else {
      instLabel = `<span class="installment-badge">${p.currentInstallment}/${p.totalInstallments}</span>`;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `compact-item ${p.finished || launchedThisMonth ? "is-muted" : ""}`;
    btn.innerHTML = `
      <div class="compact-item-main">
        <span class="compact-item-title">${escapeHTML(p.item)}</span>
        <span class="compact-item-meta">
          <span class="cc-color-dot" style="background:${escapeHTML(card.color)}; width:8px; height:8px;"></span>
          <span>${escapeHTML(card.name)}</span>
          <span>•</span>
          <span>${escapeHTML(p.category)}</span>
          ${instLabel}
        </span>
      </div>
      <div class="compact-item-right">
        <span class="compact-item-val tabular text-expense">${formatCurrency(p.installmentValue)}</span>
        <span class="compact-chevron" aria-hidden="true">›</span>
      </div>
    `;
    btn.addEventListener("click", () => hooks.openEditModal("cc", p.id));
    els.compactCCList.appendChild(btn);
  });
}

function renderCCTable() {
  const search = normalizeStr(els.ccSearch.value);
  const statusFilter = els.ccStatusFilter.value;

  const list = state.creditPurchases.filter((p) => {
    if (statusFilter === "active" && !isPurchaseActiveInCurrentMonth(p)) return false;
    if (statusFilter === "future" && !isPurchaseFuture(p)) return false;
    if (state.selectedCardId !== "all" && p.cardId !== state.selectedCardId) return false;
    if (search) {
      const card = getCardById(p.cardId);
      const hay = normalizeStr(`${p.item} ${p.category} ${card ? card.name : ""}`);
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  els.ccTableBody.innerHTML = "";
  if (!list.length) {
    els.ccTableBody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhuma compra no cartão encontrada para este filtro.</td></tr>`;
    return;
  }

  list.forEach((p) => {
    const card = getCardById(p.cardId) || { name: "Cartão", color: "#939293" };
    const remVal = remainingTotalValue(p);
    const remCount = remainingInstallmentsCount(p);
    const future = !p.finished && isPurchaseFuture(p);
    const launchedThisMonth = !p.finished && !future && isPurchaseLaunchedThisMonth(p);

    let badgeHTML = "";
    if (p.finished) {
      badgeHTML = `<span class="installment-badge done">Quitada</span>`;
    } else if (future) {
      badgeHTML = `<span class="installment-badge future">Futura (${escapeHTML(monthLabel(p.startCycle))}) • ${p.currentInstallment}/${p.totalInstallments}</span>`;
    } else if (launchedThisMonth) {
      badgeHTML = `<span class="installment-badge launched">Lançada (${p.currentInstallment}/${p.totalInstallments})</span>`;
    } else if (p.totalInstallments === 1) {
      badgeHTML = `<span class="installment-badge single">À vista (1/1)</span>`;
    } else {
      badgeHTML = `<span class="installment-badge">${p.currentInstallment}/${p.totalInstallments}</span>`;
    }

    const tr = document.createElement("tr");
    if (p.finished || launchedThisMonth) tr.className = "row-muted";

    tr.innerHTML = `
      <td>
        <span class="editable-cell edit-cc-card" title="Clique para alterar cartão">
          <span class="card-chip">
            <span class="cc-color-dot" style="background:${escapeHTML(card.color)}"></span>
            ${escapeHTML(card.name)}
          </span>
        </span>
      </td>
      <td><span class="editable-cell edit-cc-item" title="Clique para editar item">${escapeHTML(p.item)}</span></td>
      <td><span class="editable-cell edit-cc-cat" title="Clique para editar categoria">${escapeHTML(p.category)}</span></td>
      <td><span class="editable-cell edit-cc-inst" title="Clique para editar parcelas (ex: 10/18)">${badgeHTML}</span></td>
      <td class="tabular text-expense" style="text-align:right; font-weight:650;">
        <span class="editable-cell edit-cc-val" title="Clique para editar valor da parcela">${formatCurrency(p.installmentValue)}</span>
      </td>
      <td class="tabular" style="text-align:right; color:var(--text-muted);">
        ${p.finished ? formatCurrency(0) : `${formatCurrency(remVal)} <small>(${remCount}x)</small>`}
      </td>
      <td style="text-align:center; white-space:nowrap;">
        <button type="button" class="btn btn-xs btn-toggle-finish" title="${p.finished ? "Reativar compra" : "Marcar como quitada"}">${p.finished ? "Reativar" : "Quitar"}</button>
        <button type="button" class="btn-icon btn-del-cc" title="Excluir compra">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
        </button>
      </td>
    `;

    tr.children[0].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-cc-card")) return;
      const sel = document.createElement("select");
      sel.className = "inline-edit-input";
      state.creditCards.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = c.name;
        sel.appendChild(opt);
      });
      sel.value = p.cardId;
      startInlineEdit(tr.children[0], sel, (val) => {
        if (!val || val === p.cardId) return false;
        p.cardId = val;
        hooks.renderAll(true);
        return true;
      });
    });

    tr.children[1].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-cc-item")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "inline-edit-input";
      inp.value = p.item;
      startInlineEdit(tr.children[1], inp, (val) => {
        const novo = val.trim();
        if (!novo || novo === p.item) return false;
        p.item = novo;
        hooks.renderAll(true);
        return true;
      });
    });

    tr.children[2].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-cc-cat")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.setAttribute("list", "categorySuggestions");
      inp.className = "inline-edit-input";
      inp.value = p.category;
      startInlineEdit(tr.children[2], inp, (val) => {
        const novo = val.trim();
        if (!novo || novo === p.category) return false;
        p.category = novo;
        hooks.renderAll(true);
        return true;
      });
    });

    tr.children[3].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-cc-inst")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "inline-edit-input";
      inp.placeholder = "Ex: 10/18";
      inp.value = `${p.currentInstallment}/${p.totalInstallments}`;
      startInlineEdit(tr.children[3], inp, (val) => {
        const m = /^\s*(\d+)\s*(?:\/\s*(\d+))?\s*$/.exec(val);
        if (!m) return false;
        const cur = Math.max(1, parseInt(m[1], 10));
        const tot = Math.max(cur, parseInt(m[2] || m[1], 10));
        p.currentInstallment = cur;
        p.totalInstallments = tot;
        p.finished = false;
        p.finishedCycle = "";
        hooks.renderAll(true);
        return true;
      });
    });

    tr.children[4].addEventListener("click", (e) => {
      if (!e.target.closest(".edit-cc-val")) return;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "inline-edit-input tabular";
      inp.style.textAlign = "right";
      inp.value = p.installmentValue.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      startInlineEdit(tr.children[4], inp, (val) => {
        const parsed = parseNumber(val);
        if (isNaN(parsed) || parsed <= 0) return false;
        p.installmentValue = Math.abs(parsed);
        hooks.renderAll(true);
        return true;
      });
    });

    tr.querySelector(".btn-toggle-finish").addEventListener("click", () => {
      p.finished = !p.finished;
      p.finishedCycle = "";
      hooks.renderAll(true);
      setStatus(`Compra "${p.item}" marcada como ${p.finished ? "quitada" : "ativa"}.`);
    });

    tr.querySelector(".btn-del-cc").addEventListener("click", () => {
      state.creditPurchases = state.creditPurchases.filter((x) => x.id !== p.id);
      hooks.renderAll(true);
      setStatus(`Compra "${p.item}" removida do cartão.`);
    });

    els.ccTableBody.appendChild(tr);
  });
}

export function renderCreditSection() {
  ensureDefaultCardsIfNeeded();
  populateCCCardSelect();
  syncPurchaseStartCycleSelect(els.ccCardSelect, els.ccStartMode, els.ccStartMonth, els.ccStartMonthWrap);

  const activeItems = state.creditPurchases.filter((p) => isPurchaseActiveInCurrentMonth(p));
  const futureItems = state.creditPurchases.filter((p) => isPurchaseFuture(p));
  const finishedItems = state.creditPurchases.filter((p) => p.finished);
  const monthlyTotal = activeItems.reduce((s, p) => s + p.installmentValue, 0);

  const parceladoItems = state.creditPurchases.filter(
    (p) => !p.finished && p.totalInstallments > 1 && remainingInstallmentsCount(p) > 0
  );
  const remainingDebt = parceladoItems.reduce((s, p) => s + remainingTotalValue(p), 0);

  const avulsaItems = activeItems.filter((p) => p.totalInstallments === 1);
  const avulsaTotal = avulsaItems.reduce((s, p) => s + p.installmentValue, 0);

  const finishingItems = activeItems.filter((p) => p.totalInstallments > 1 && p.currentInstallment === p.totalInstallments);
  const finishingTotal = finishingItems.reduce((s, p) => s + p.installmentValue, 0);

  els.ccKpiMonthlyTotal.textContent = formatCurrency(monthlyTotal);
  els.ccKpiActiveCount.textContent =
    `${activeItems.length} ativa(s) em ${state.creditCards.length} cartão(ões)` +
    (futureItems.length ? ` • ${futureItems.length} futura(s)` : "");
  els.ccKpiRemainingDebt.textContent = formatCurrency(remainingDebt);
  els.ccKpiRemainingSub.textContent = `${parceladoItems.length} compra(s) parcelada(s) em aberto`;
  els.ccKpiAvulsaTotal.textContent = formatCurrency(avulsaTotal);
  els.ccKpiAvulsaSub.textContent = `${avulsaItems.length} item(ns) à vista (1/1) neste ciclo`;
  els.ccKpiFinishing.textContent = formatCurrency(finishingTotal);
  els.ccKpiFinishingSub.textContent = `${finishingItems.length} última(s) parcela(s) neste ciclo`;

  els.btnClearFinishedCC.classList.toggle("hidden", finishedItems.length === 0);

  renderCCDeck(activeItems);
  renderCCBreakdown(activeItems, monthlyTotal);
  renderCompactCCList();
  renderCCTable();
  if (state.activeTab === "credit" && state.viewMode !== "minima") {
    renderCCProjectionChart();
  }
}

export function initCreditEvents() {
  els.compactCCStatusFilter.addEventListener("change", renderCompactCCList);

  if (els.ccCardSelect) {
    els.ccCardSelect.addEventListener("change", () =>
      syncPurchaseStartCycleSelect(els.ccCardSelect, els.ccStartMode, els.ccStartMonth, els.ccStartMonthWrap)
    );
  }
  if (els.ccStartMode) {
    els.ccStartMode.addEventListener("change", () =>
      syncPurchaseStartCycleSelect(els.ccCardSelect, els.ccStartMode, els.ccStartMonth, els.ccStartMonthWrap)
    );
  }
  if (els.mCcCardSelect) {
    els.mCcCardSelect.addEventListener("change", () =>
      syncPurchaseStartCycleSelect(els.mCcCardSelect, els.mCcStartMode, els.mCcStartMonth)
    );
  }
  if (els.mCcStartMode) {
    els.mCcStartMode.addEventListener("change", () =>
      syncPurchaseStartCycleSelect(els.mCcCardSelect, els.mCcStartMode, els.mCcStartMonth)
    );
  }

  els.btnToggleNewCard.addEventListener("click", () => {
    els.newCardForm.classList.toggle("hidden");
    if (!els.newCardForm.classList.contains("hidden")) els.newCardName.focus();
  });

  els.newCardForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = createCreditCardRecord({
      name: els.newCardName.value,
      color: els.newCardColor.value,
      dueDay: els.newCardDueDay.value
    });
    if (res.ok) {
      els.newCardName.value = "";
      els.newCardForm.classList.add("hidden");
    }
  });

  els.mCCCardForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = createCreditCardRecord({
      name: els.mCardName.value,
      color: els.mCardColor.value,
      dueDay: els.mCardDueDay.value
    });
    if (res.ok) {
      els.mCardName.value = "";
      hooks.closeQuickAddModal(false);
      showTopToast(`Inserção concluída: ${res.message}`, "success");
    } else {
      showFeedback(els.mCardFeedback, res.message, true);
    }
  });

  els.ccPurchaseForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const startCycle = els.ccStartMode
      ? resolveStartCycleFromMode(els.ccStartMode.value, els.ccStartMonth?.value, els.ccCardSelect.value)
      : "";
    const res = createCreditPurchaseRecord({
      cardId: els.ccCardSelect.value,
      item: els.ccItem.value,
      category: els.ccCategory.value,
      date: els.ccPurchaseDate.value,
      curInst: els.ccCurInst.value,
      totInst: els.ccTotInst.value,
      rawVal: els.ccInstallmentVal.value,
      startCycle
    });
    showFeedback(els.ccFeedback, res.message, !res.ok);
    if (res.ok) {
      els.ccItem.value = "";
      els.ccInstallmentVal.value = "";
      els.ccCurInst.value = "1";
      els.ccTotInst.value = "1";
      if (els.ccStartMode) els.ccStartMode.value = "current";
      syncPurchaseStartCycleSelect(els.ccCardSelect, els.ccStartMode, els.ccStartMonth, els.ccStartMonthWrap);
      els.ccItem.focus();
    }
  });

  els.mCCPurchaseForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const startCycle = els.mCcStartMode
      ? resolveStartCycleFromMode(els.mCcStartMode.value, els.mCcStartMonth?.value, els.mCcCardSelect.value)
      : "";
    const res = createCreditPurchaseRecord({
      cardId: els.mCcCardSelect.value,
      item: els.mCcItem.value,
      category: els.mCcCategory.value,
      date: els.mCcDate.value,
      curInst: els.mCcCurInst.value,
      totInst: els.mCcTotInst.value,
      rawVal: els.mCcVal.value,
      startCycle
    });
    if (res.ok) {
      els.mCcItem.value = "";
      els.mCcCategory.value = "";
      els.mCcVal.value = "";
      els.mCcCurInst.value = "1";
      els.mCcTotInst.value = "1";
      if (els.mCcStartMode) els.mCcStartMode.value = "current";
      syncPurchaseStartCycleSelect(els.mCcCardSelect, els.mCcStartMode, els.mCcStartMonth);
      hooks.closeQuickAddModal(false);
      showTopToast(`Inserção concluída: ${res.message}`, "success");
    } else {
      showFeedback(els.mCCFeedback, res.message, true);
    }
  });

  els.btnAdvanceCCMonth.addEventListener("click", async () => {
    if (!state.creditCards.length) return;
    const ok = await requestConfirm(
      "Avançar o ciclo de todos os cartões em +1 mês? Compras ativas avançam +1 parcela e compras na última parcela ou à vista (1/1) serão marcadas como quitadas.",
      { title: "Avançar faturas (+1 ciclo)", confirmLabel: "Avançar" }
    );
    if (!ok) {
      return;
    }
    state.creditCards.forEach((card) => stepCardCycle(card.id, 1, { silent: true }));
    hooks.renderAll(true);
    setStatus("Ciclo de todos os cartões avançado em +1 mês.");
  });

  els.btnClearFinishedCC.addEventListener("click", async () => {
    const count = state.creditPurchases.filter((p) => p.finished).length;
    if (!count) return;
    const ok = await requestConfirm(`Remover permanentemente ${count} compra(s) já quitada(s)?`, {
      title: "Limpar compras quitadas",
      confirmLabel: "Remover",
      danger: true
    });
    if (!ok) return;
    state.creditPurchases = state.creditPurchases.filter((p) => !p.finished);
    hooks.renderAll(true);
    setStatus(`${count} compra(s) quitada(s) removida(s).`);
  });

  [els.ccSearch, els.ccStatusFilter].forEach((el) => {
    el.addEventListener(el.tagName === "INPUT" ? "input" : "change", renderCCTable);
  });
}
