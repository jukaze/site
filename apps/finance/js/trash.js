import { els } from "./dom.js";
import { genId, getCardById, state } from "./state.js";
import {
  escapeHTML,
  formatCurrency,
  normalizeStr,
  requestConfirm,
  setStatus,
  showTopToast,
  withLoading
} from "./utils.js";
import { hooks } from "./actions.js";
import {
  deserializeCard,
  deserializeCreditPurchase,
  deserializeTx,
  serializeTx
} from "./storage.js";

function getCardSnapshot(cardId) {
  const card = cardId ? getCardById(cardId) : null;
  if (!card) return null;
  return {
    id: card.id,
    name: card.name,
    color: card.color
  };
}

function formatDeletedAt(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return "";
  const dd = String(dt.getDate()).padStart(2, "0");
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const hh = String(dt.getHours()).padStart(2, "0");
  const min = String(dt.getMinutes()).padStart(2, "0");
  return `${dd}/${mm} às ${hh}:${min}`;
}

export function moveTransactionToTrash(tx, { silent = false } = {}) {
  if (!tx) return;
  const entry = {
    id: genId("trash"),
    kind: "tx",
    deletedAt: new Date().toISOString(),
    data: serializeTx(tx)
  };
  state.trash.unshift(entry);
  state.transactions = state.transactions.filter((t) => t.id !== tx.id);
  hooks.renderAll(true);
  if (!silent) {
    showTopToast(`Lançamento "${tx.description}" movido para a lixeira.`, "success");
    setStatus(`Lançamento "${tx.description}" movido para a lixeira.`);
  }
}

export function moveCreditPurchaseToTrash(purchase, { silent = false } = {}) {
  if (!purchase) return;
  const cardSnapshot = getCardSnapshot(purchase.cardId);
  const entry = {
    id: genId("trash"),
    kind: "cc",
    deletedAt: new Date().toISOString(),
    data: { ...purchase },
    ...(cardSnapshot ? { cardSnapshot } : {})
  };
  state.trash.unshift(entry);
  state.creditPurchases = state.creditPurchases.filter((p) => p.id !== purchase.id);
  hooks.renderAll(true);
  if (!silent) {
    showTopToast(`Compra "${purchase.item}" movida para a lixeira.`, "success");
    setStatus(`Compra "${purchase.item}" movida para a lixeira.`);
  }
}

export function moveFinishedPurchasesToTrash() {
  const finished = state.creditPurchases.filter((p) => p.finished);
  if (!finished.length) return 0;

  const nowIso = new Date().toISOString();
  for (let i = finished.length - 1; i >= 0; i--) {
    const p = finished[i];
    const cardSnapshot = getCardSnapshot(p.cardId);
    state.trash.unshift({
      id: genId("trash"),
      kind: "cc",
      deletedAt: nowIso,
      data: { ...p },
      ...(cardSnapshot ? { cardSnapshot } : {})
    });
  }

  state.creditPurchases = state.creditPurchases.filter((p) => !p.finished);
  hooks.renderAll(true);
  return finished.length;
}

export function moveSubscriptionToTrash(sub, { silent = false } = {}) {
  if (!sub) return;
  const cardSnapshot = sub.cardId ? getCardSnapshot(sub.cardId) : null;
  const entry = {
    id: genId("trash"),
    kind: "sub",
    deletedAt: new Date().toISOString(),
    data: { ...sub },
    ...(cardSnapshot ? { cardSnapshot } : {})
  };
  state.trash.unshift(entry);
  state.subscriptions = state.subscriptions.filter((s) => s.id !== sub.id);
  hooks.renderAll(true);
  if (!silent) {
    showTopToast(`Mensalidade "${sub.name}" movida para a lixeira.`, "success");
    setStatus(`Mensalidade "${sub.name}" movida para a lixeira.`);
  }
}

export function moveCardToTrash(card) {
  if (!card) return;
  const linkedPurchases = state.creditPurchases
    .filter((p) => p.cardId === card.id)
    .map((p) => ({ ...p }));
  const linkedSubIds = state.subscriptions
    .filter((s) => s.cardId === card.id)
    .map((s) => s.id);

  const entry = {
    id: genId("trash"),
    kind: "card",
    deletedAt: new Date().toISOString(),
    data: { ...card },
    linkedPurchases,
    linkedSubIds
  };

  state.trash.unshift(entry);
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
}

function resolveRestorableCardId(preferredCardId, cardSnapshot) {
  if (preferredCardId && getCardById(preferredCardId)) return preferredCardId;
  if (cardSnapshot?.name) {
    const byName = state.creditCards.find(
      (c) => normalizeStr(c.name) === normalizeStr(cardSnapshot.name)
    );
    if (byName) return byName.id;
  }
  return state.creditCards[0]?.id || "";
}

function restoreEntryRecord(entry) {
  if (!entry || !entry.data) return { ok: false, label: "" };

  if (entry.kind === "tx") {
    const tx = deserializeTx(entry.data);
    if (state.transactions.some((t) => t.id === tx.id)) {
      tx.id = genId("tx");
    }
    state.transactions.push(tx);
    return { ok: true, label: tx.description };
  }

  if (entry.kind === "cc") {
    const targetCardId = resolveRestorableCardId(entry.data.cardId, entry.cardSnapshot);
    const p = deserializeCreditPurchase(entry.data, targetCardId);
    p.cardId = targetCardId;
    if (state.creditPurchases.some((item) => item.id === p.id)) {
      p.id = genId("cc");
    }
    state.creditPurchases.push(p);
    return { ok: true, label: p.item };
  }

  if (entry.kind === "sub") {
    let cardId = "";
    let method = String(entry.data.method || "PIX / Conta");
    if (entry.data.cardId || entry.cardSnapshot?.name) {
      const matched = resolveRestorableCardId(entry.data.cardId, entry.cardSnapshot);
      const card =
        (entry.data.cardId && getCardById(entry.data.cardId)) ||
        (entry.cardSnapshot?.name
          ? state.creditCards.find(
              (c) => normalizeStr(c.name) === normalizeStr(entry.cardSnapshot.name)
            )
          : null);
      if (card) {
        cardId = card.id;
        method = card.name;
      } else if (entry.data.cardId && matched) {
        // Cartão original não existe mais: volta para PIX / Conta com segurança
        cardId = "";
        method = "PIX / Conta";
      }
    }

    const sub = {
      id: String(entry.data.id || genId("sub")),
      name: String(entry.data.name || "Mensalidade"),
      category: String(entry.data.category || "Assinaturas"),
      dueDay: Math.min(31, Math.max(1, parseInt(entry.data.dueDay, 10) || 10)),
      cardId,
      method,
      amount: Math.abs(Number(entry.data.amount) || 0),
      paid: Boolean(entry.data.paid),
      active: entry.data.active !== false
    };
    if (state.subscriptions.some((item) => item.id === sub.id)) {
      sub.id = genId("sub");
    }
    state.subscriptions.push(sub);
    return { ok: true, label: sub.name };
  }

  if (entry.kind === "card") {
    const card = deserializeCard(entry.data, state.creditCards.length);
    if (state.creditCards.some((c) => c.id === card.id)) {
      card.id = genId("card");
    }
    state.creditCards.push(card);

    if (Array.isArray(entry.linkedPurchases)) {
      entry.linkedPurchases.forEach((rawP) => {
        const p = deserializeCreditPurchase(rawP, card.id);
        p.cardId = card.id;
        if (state.creditPurchases.some((item) => item.id === p.id)) {
          p.id = genId("cc");
        }
        state.creditPurchases.push(p);
      });
    }

    if (Array.isArray(entry.linkedSubIds) && entry.linkedSubIds.length) {
      const subIdSet = new Set(entry.linkedSubIds);
      state.subscriptions.forEach((s) => {
        if (subIdSet.has(s.id) && !s.cardId) {
          s.cardId = card.id;
          s.method = card.name;
        }
      });
    }

    return { ok: true, label: card.name };
  }

  return { ok: false, label: "" };
}

export function restoreTrashItem(trashId) {
  const entry = state.trash.find((item) => item.id === trashId);
  if (!entry) return;
  const res = restoreEntryRecord(entry);
  if (!res.ok) return;

  state.trash = state.trash.filter((item) => item.id !== trashId);
  hooks.renderAll(true);
  showTopToast(`"${res.label}" restaurado da lixeira.`, "success");
  setStatus(`Item restaurado da lixeira: ${res.label}.`);
}

export async function restoreAllTrash() {
  if (!state.trash.length) return;
  const count = state.trash.length;
  const run = () => {
    // Restaura cartões antes para que compras e mensalidades reestabeleçam o vínculo
    const ordered = [
      ...state.trash.filter((e) => e.kind === "card"),
      ...state.trash.filter((e) => e.kind !== "card")
    ];
    ordered.forEach((entry) => restoreEntryRecord(entry));
    state.trash = [];
    hooks.renderAll(true);
  };

  if (count > 2) {
    await withLoading("Restaurando itens da lixeira...", run);
  } else {
    run();
  }
  showTopToast(`${count} item(ns) restaurado(s) da lixeira.`, "success");
  setStatus(`${count} item(ns) restaurado(s) da lixeira.`);
}

export async function permanentlyDeleteTrashItem(trashId) {
  const entry = state.trash.find((item) => item.id === trashId);
  if (!entry) return;
  const title = getTrashEntryTitle(entry);
  const ok = await requestConfirm(
    `Excluir permanentemente "${title}"? Essa ação não pode ser desfeita.`,
    {
      title: "Excluir permanentemente",
      confirmLabel: "Excluir",
      danger: true
    }
  );
  if (!ok) return;

  state.trash = state.trash.filter((item) => item.id !== trashId);
  hooks.renderAll(true);
  showTopToast(`"${title}" excluído permanentemente.`, "success");
  setStatus(`"${title}" excluído permanentemente da lixeira.`);
}

export async function emptyTrash() {
  const count = state.trash.length;
  if (!count) return;
  const ok = await requestConfirm(
    `Esvaziar a lixeira e excluir permanentemente ${count} item(ns)? Essa ação não pode ser desfeita.`,
    {
      title: "Esvaziar lixeira",
      confirmLabel: "Esvaziar",
      danger: true
    }
  );
  if (!ok) return;

  await withLoading("Esvaziando lixeira...", () => {
    state.trash = [];
    hooks.renderAll(true);
  });
  showTopToast("Lixeira esvaziada.", "success");
  setStatus(`${count} item(ns) removido(s) permanentemente da lixeira.`);
}

function getTrashEntryTitle(entry) {
  if (!entry || !entry.data) return "Item";
  if (entry.kind === "tx") return entry.data.description || "Lançamento";
  if (entry.kind === "cc") return entry.data.item || "Compra no cartão";
  if (entry.kind === "sub") return entry.data.name || "Mensalidade";
  if (entry.kind === "card") return entry.data.name || "Cartão";
  return "Item";
}

function getTrashEntryBadge(entry) {
  switch (entry.kind) {
    case "tx":
      return { label: "Lançamento", cls: "trash-kind-tx" };
    case "cc":
      return { label: "Cartão", cls: "trash-kind-cc" };
    case "sub":
      return { label: "Mensalidade", cls: "trash-kind-sub" };
    case "card":
      return { label: "Cartão de Crédito", cls: "trash-kind-card" };
    default:
      return { label: "Item", cls: "trash-kind-tx" };
  }
}

function getTrashEntryMeta(entry) {
  const parts = [];
  const d = entry.data || {};
  const when = formatDeletedAt(entry.deletedAt);

  if (entry.kind === "tx") {
    const sign = d.type === "income" ? "+" : "-";
    parts.push(`${sign}${formatCurrency(Math.abs(Number(d.amount) || 0))}`);
    if (d.category) parts.push(d.category);
    if (d.isoDate) parts.push(d.isoDate.split("-").reverse().join("/"));
  } else if (entry.kind === "cc") {
    parts.push(formatCurrency(Math.abs(Number(d.installmentValue) || 0)));
    const tot = Number(d.totalInstallments) || 1;
    if (tot > 1) parts.push(`${d.currentInstallment || 1}/${tot}`);
    const cardName = getCardById(d.cardId)?.name || entry.cardSnapshot?.name;
    if (cardName) parts.push(cardName);
  } else if (entry.kind === "sub") {
    parts.push(formatCurrency(Math.abs(Number(d.amount) || 0)));
    parts.push(`Dia ${String(d.dueDay || 10).padStart(2, "0")}`);
    if (d.method) parts.push(d.method);
  } else if (entry.kind === "card") {
    const count = Array.isArray(entry.linkedPurchases) ? entry.linkedPurchases.length : 0;
    parts.push(`Venc. dia ${String(d.dueDay || 10).padStart(2, "0")}`);
    parts.push(`${count} compra(s)`);
  }

  if (when) parts.push(`Excluído ${when}`);
  return parts.join(" • ");
}

export function openTrashPage() {
  if (!els.trashPage) return;
  state.settingsOpen = false;
  if (els.settingsModal) els.settingsModal.classList.add("hidden");
  state.trashOpen = true;
  renderTrashSection();

  if (els.tabOverview) els.tabOverview.classList.add("hidden");
  if (els.tabCredit) els.tabCredit.classList.add("hidden");
  if (els.tabSubscriptions) els.tabSubscriptions.classList.add("hidden");

  els.trashPage.classList.remove("hidden");
  if (els.btnSettingsModal) {
    els.btnSettingsModal.classList.add("is-active");
    els.btnSettingsModal.setAttribute("aria-expanded", "true");
  }
  hooks.syncHeaderNav();
  window.scrollTo({ top: 0, behavior: "instant" });
}

export function closeTrashPage(returnToSettings = true) {
  if (!state.trashOpen) return;
  state.trashOpen = false;
  if (els.trashPage) els.trashPage.classList.add("hidden");
  if (returnToSettings) {
    hooks.openSettingsModal();
  }
}

export function renderTrashSection() {
  const rawItems = Array.isArray(state.trash) ? state.trash : [];
  const items = [...rawItems].sort((a, b) => {
    const ta = a.deletedAt ? new Date(a.deletedAt).getTime() : 0;
    const tb = b.deletedAt ? new Date(b.deletedAt).getTime() : 0;
    if (ta !== tb) return tb - ta;
    return String(b.id || "").localeCompare(String(a.id || ""));
  });
  const count = items.length;
  const summary = count
    ? `${count} item(ns) na lixeira`
    : "Nenhum item na lixeira";

  if (els.trashSummaryText) {
    els.trashSummaryText.textContent = summary;
  }
  if (els.trashPageSummaryText) {
    els.trashPageSummaryText.textContent = count
      ? `${count} item(ns) aguardando restauração ou exclusão definitiva`
      : "Nenhum item na lixeira";
  }
  if (els.btnRestoreAllTrash) {
    els.btnRestoreAllTrash.classList.toggle("hidden", count === 0);
  }
  if (els.btnEmptyTrash) {
    els.btnEmptyTrash.classList.toggle("hidden", count === 0);
  }

  if (!els.trashList) return;
  els.trashList.innerHTML = "";
  if (!count) {
    els.trashList.innerHTML =
      `<div class="empty-state trash-empty-state">Itens excluídos aparecerão aqui para restauração.</div>`;
    return;
  }

  items.forEach((entry) => {
    const title = getTrashEntryTitle(entry);
    const badge = getTrashEntryBadge(entry);
    const meta = getTrashEntryMeta(entry);

    const row = document.createElement("div");
    row.className = "trash-item";
    row.innerHTML = `
      <div class="trash-item-info">
        <div class="trash-item-top">
          <span class="trash-type-badge ${badge.cls}">${escapeHTML(badge.label)}</span>
          <strong class="trash-item-title">${escapeHTML(title)}</strong>
        </div>
        <span class="trash-item-meta">${escapeHTML(meta)}</span>
      </div>
      <div class="trash-item-actions">
        <button type="button" class="btn btn-xs btn-restore-trash" title="Restaurar item">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
          Restaurar
        </button>
        <button type="button" class="btn-icon btn-del-trash-permanent" title="Excluir permanentemente">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
        </button>
      </div>
    `;

    row.querySelector(".btn-restore-trash").addEventListener("click", () => {
      restoreTrashItem(entry.id);
    });
    row.querySelector(".btn-del-trash-permanent").addEventListener("click", () => {
      permanentlyDeleteTrashItem(entry.id);
    });

    els.trashList.appendChild(row);
  });
}

export function initTrashEvents() {
  if (els.btnOpenTrashPage) {
    els.btnOpenTrashPage.addEventListener("click", () => {
      openTrashPage();
    });
  }
  if (els.btnCloseTrashPage) {
    els.btnCloseTrashPage.addEventListener("click", () => {
      closeTrashPage(true);
    });
  }
  if (els.btnRestoreAllTrash) {
    els.btnRestoreAllTrash.addEventListener("click", () => {
      restoreAllTrash();
    });
  }
  if (els.btnEmptyTrash) {
    els.btnEmptyTrash.addEventListener("click", () => {
      emptyTrash();
    });
  }
}
