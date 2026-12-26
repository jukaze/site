import { PALETTE, STORAGE_KEY, VALID_THEME_MODES, VALID_VIEWS } from "./constants.js";
import { idbGet, idbSet, isIndexedDBAvailable } from "./db.js";
import { els } from "./dom.js";
import {
  currentMonthKey,
  ensureDefaultCardsIfNeeded,
  genId,
  getCardById,
  isPurchaseFuture,
  isValidMonthKey,
  remainingTotalValue,
  state
} from "./state.js";
import {
  applyDateToTransaction,
  normalizeStr,
  parseDateYMD,
  requestConfirm,
  setStatus,
  showTopToast,
  timestampForFilename,
  withLoading
} from "./utils.js";
import { applyThemeMode } from "./pwa.js";
import { exportWorkbookXlsx } from "./xlsx.js";
import { hooks } from "./actions.js";

function serializeInvoicePurchase(p) {
  return {
    id: String(p.id || ""),
    item: String(p.item || "Compra"),
    category: String(p.category || "Cartão de Crédito"),
    date: typeof p.date === "string" ? p.date : "",
    currentInstallment: Math.max(1, parseInt(p.currentInstallment, 10) || 1),
    totalInstallments: Math.max(1, parseInt(p.totalInstallments, 10) || 1),
    installmentValue: Math.abs(Number(p.installmentValue) || 0)
  };
}

export function serializeTx(tx) {
  const out = {
    id: tx.id,
    isoDate: tx.isoDate || "",
    description: tx.description,
    category: tx.category,
    type: tx.type,
    amount: tx.amount
  };
  if (tx.isCreditInvoice && Array.isArray(tx.invoicePurchases)) {
    out.isCreditInvoice = true;
    out.invoiceCardId = tx.invoiceCardId || "";
    out.invoiceCardName = tx.invoiceCardName || "";
    out.invoiceCardColor = tx.invoiceCardColor || "";
    out.invoicePurchases = tx.invoicePurchases.map(serializeInvoicePurchase);
  }
  return out;
}

export function deserializeTx(item) {
  const tx = {
    id: String(item.id || genId("tx")),
    date: null,
    isoDate: "",
    dateStr: "Sem data",
    monthKey: "Sem data",
    description: String(item.description || "Sem descrição"),
    category: String(item.category || "Outros"),
    type: item.type === "income" ? "income" : "expense",
    amount: Math.abs(Number(item.amount) || 0)
  };
  if (item.isCreditInvoice && Array.isArray(item.invoicePurchases)) {
    tx.isCreditInvoice = true;
    tx.invoiceCardId = String(item.invoiceCardId || "");
    tx.invoiceCardName = String(item.invoiceCardName || "");
    tx.invoiceCardColor = /^#[0-9a-fA-F]{6}$/.test(item.invoiceCardColor)
      ? item.invoiceCardColor
      : "";
    tx.invoicePurchases = item.invoicePurchases.map(serializeInvoicePurchase);
  }
  applyDateToTransaction(tx, item.isoDate ? parseDateYMD(item.isoDate) : null);
  return tx;
}

export function deserializeCard(c, idx = 0) {
  return {
    id: String(c.id || genId("card")),
    name: String(c.name || `Cartão ${idx + 1}`),
    color: /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : PALETTE[(idx + 4) % PALETTE.length],
    dueDay: Math.min(31, Math.max(1, parseInt(c.dueDay, 10) || 10)),
    cycleMonth: isValidMonthKey(c.cycleMonth) ? c.cycleMonth : currentMonthKey()
  };
}

export function deserializeCreditPurchase(p, fallbackCardId) {
  const tot = Math.max(1, parseInt(p.totalInstallments, 10) || 1);
  const cur = Math.min(tot, Math.max(1, parseInt(p.currentInstallment, 10) || 1));
  return {
    id: String(p.id || genId("cc")),
    cardId: String(p.cardId || fallbackCardId || ""),
    item: String(p.item || "Compra sem descrição"),
    category: String(p.category || "Outros"),
    date: typeof p.date === "string" ? p.date : "",
    currentInstallment: cur,
    totalInstallments: tot,
    installmentValue: Math.abs(Number(p.installmentValue) || 0),
    finished: Boolean(p.finished),
    lastLaunchedMonth: typeof p.lastLaunchedMonth === "string" ? p.lastLaunchedMonth : "",
    startCycle: isValidMonthKey(p.startCycle) ? p.startCycle : "",
    finishedCycle: isValidMonthKey(p.finishedCycle) ? p.finishedCycle : ""
  };
}

export function deserializeSubscription(s) {
  let cardId = s.cardId ? String(s.cardId) : "";
  let method = String(s.method || "PIX / Conta");

  if (cardId && !getCardById(cardId)) {
    cardId = "";
  }
  if (!cardId && method) {
    const matchedCard = state.creditCards.find((c) => normalizeStr(c.name) === normalizeStr(method));
    if (matchedCard) {
      cardId = matchedCard.id;
      method = matchedCard.name;
    }
  }

  return {
    id: String(s.id || genId("sub")),
    name: String(s.name || "Mensalidade"),
    category: String(s.category || "Assinaturas"),
    dueDay: Math.min(31, Math.max(1, parseInt(s.dueDay, 10) || 10)),
    cardId,
    method,
    amount: Math.abs(Number(s.amount) || 0),
    paid: Boolean(s.paid),
    active: s.active !== false
  };
}

function deserializeTrashEntry(raw) {
  if (!raw || typeof raw !== "object" || !raw.data || typeof raw.data !== "object") return null;
  const kind = raw.kind;
  if (!["tx", "cc", "sub", "card"].includes(kind)) return null;

  const entry = {
    id: String(raw.id || genId("trash")),
    kind,
    deletedAt: typeof raw.deletedAt === "string" && raw.deletedAt ? raw.deletedAt : new Date().toISOString(),
    data: null
  };

  if (kind === "tx") {
    entry.data = serializeTx(deserializeTx(raw.data));
  } else if (kind === "cc") {
    entry.data = deserializeCreditPurchase(raw.data, raw.data.cardId || "");
    if (raw.cardSnapshot && typeof raw.cardSnapshot === "object") {
      entry.cardSnapshot = {
        id: String(raw.cardSnapshot.id || ""),
        name: String(raw.cardSnapshot.name || ""),
        color: /^#[0-9a-fA-F]{6}$/.test(raw.cardSnapshot.color) ? raw.cardSnapshot.color : ""
      };
    }
  } else if (kind === "sub") {
    entry.data = {
      id: String(raw.data.id || genId("sub")),
      name: String(raw.data.name || "Mensalidade"),
      category: String(raw.data.category || "Assinaturas"),
      dueDay: Math.min(31, Math.max(1, parseInt(raw.data.dueDay, 10) || 10)),
      cardId: raw.data.cardId ? String(raw.data.cardId) : "",
      method: String(raw.data.method || "PIX / Conta"),
      amount: Math.abs(Number(raw.data.amount) || 0),
      paid: Boolean(raw.data.paid),
      active: raw.data.active !== false
    };
    if (raw.cardSnapshot && typeof raw.cardSnapshot === "object") {
      entry.cardSnapshot = {
        id: String(raw.cardSnapshot.id || ""),
        name: String(raw.cardSnapshot.name || ""),
        color: /^#[0-9a-fA-F]{6}$/.test(raw.cardSnapshot.color) ? raw.cardSnapshot.color : ""
      };
    }
  } else if (kind === "card") {
    entry.data = deserializeCard(raw.data, 0);
    entry.linkedPurchases = Array.isArray(raw.linkedPurchases)
      ? raw.linkedPurchases.map((p) => deserializeCreditPurchase(p, entry.data.id))
      : [];
    entry.linkedSubIds = Array.isArray(raw.linkedSubIds)
      ? raw.linkedSubIds.filter((id) => typeof id === "string")
      : [];
  }

  return entry;
}

export function buildExportPayload() {
  return {
    app: "Finanças",
    version: 3,
    exportedAt: new Date().toISOString(),
    nextId: state.nextId,
    prefs: {
      themeMode: state.themeMode,
      theme: document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark",
      currency: els.cfgCurrency.value,
      donutMode: els.donutMode.value,
      viewMode: state.viewMode,
      modules: {
        credit: state.modules.credit !== false,
        subscriptions: state.modules.subscriptions !== false
      },
      groupTransactionsBeta: Boolean(state.groupTransactionsBeta),
      ignoredSimilarGroups: Array.isArray(state.ignoredSimilarGroups) ? state.ignoredSimilarGroups : []
    },
    transactions: state.transactions.map(serializeTx),
    creditCards: state.creditCards,
    creditPurchases: state.creditPurchases,
    subscriptions: state.subscriptions,
    trash: Array.isArray(state.trash) ? state.trash : []
  };
}

export function applyPayload(data) {
  if (data.prefs) {
    let nextThemeMode = "auto";
    if (VALID_THEME_MODES.includes(data.prefs.themeMode)) {
      nextThemeMode = data.prefs.themeMode;
    } else if (data.prefs.theme === "light" || data.prefs.theme === "dark") {
      nextThemeMode = data.prefs.theme;
    }
    applyThemeMode(nextThemeMode);
    if (["R$ ", "$ ", "€ ", "£ "].includes(data.prefs.currency)) {
      els.cfgCurrency.value = data.prefs.currency;
    }
    if (data.prefs.donutMode === "income" || data.prefs.donutMode === "expense") {
      els.donutMode.value = data.prefs.donutMode;
    }
    if (VALID_VIEWS.includes(data.prefs.viewMode)) {
      state.viewMode = data.prefs.viewMode;
    }
    state.modules = {
      credit: data.prefs.modules?.credit !== false,
      subscriptions: data.prefs.modules?.subscriptions !== false
    };
    state.groupTransactionsBeta = Boolean(data.prefs.groupTransactionsBeta);
    state.ignoredSimilarGroups = Array.isArray(data.prefs.ignoredSimilarGroups)
      ? data.prefs.ignoredSimilarGroups.filter((s) => typeof s === "string")
      : [];
  } else {
    state.modules = { credit: true, subscriptions: true };
    state.groupTransactionsBeta = false;
    state.ignoredSimilarGroups = [];
  }

  state.nextId = Math.max(1, Number(data.nextId) || 1);
  state.transactions = Array.isArray(data.transactions) ? data.transactions.map(deserializeTx) : [];
  state.creditCards = Array.isArray(data.creditCards)
    ? data.creditCards.map(deserializeCard)
    : [];

  ensureDefaultCardsIfNeeded();
  const fallbackCardId = state.creditCards[0]?.id || "";

  state.creditPurchases = Array.isArray(data.creditPurchases)
    ? data.creditPurchases.map((p) => deserializeCreditPurchase(p, fallbackCardId))
    : [];

  const validCardIds = new Set(state.creditCards.map((c) => c.id));
  state.creditPurchases.forEach((p) => {
    if (!validCardIds.has(p.cardId) && fallbackCardId) p.cardId = fallbackCardId;
  });

  state.subscriptions = Array.isArray(data.subscriptions)
    ? data.subscriptions.map(deserializeSubscription)
    : [];

  state.trash = Array.isArray(data.trash)
    ? data.trash.map(deserializeTrashEntry).filter(Boolean)
    : [];

  state.selectedCardId = "all";
  state.monthFilter = null;
  state.page = 1;
  state.compactTxPage = 1;
}

let storageWriteQueue = Promise.resolve();

function readLegacyLocalStorage(key) {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function removeLegacyLocalStorage(key) {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(key);
  } catch {}
}

export function saveToStorage() {
  const payload = buildExportPayload();
  storageWriteQueue = storageWriteQueue
    .catch(() => {})
    .then(() => idbSet(STORAGE_KEY, payload))
    .catch(() => {
      setStatus("Aviso: não foi possível gravar no armazenamento local (IndexedDB).");
    });
  return storageWriteQueue;
}

export async function loadFromStorage() {
  if (isIndexedDBAvailable()) {
    try {
      const stored = await idbGet(STORAGE_KEY);
      if (stored && typeof stored === "object") {
        applyPayload(stored);
        setStatus("Sessão restaurada automaticamente do IndexedDB.");
        return true;
      }
    } catch {
      // Tenta migração/leitura de legado abaixo se o IndexedDB falhar na abertura
    }
  }

  // Migração automática única de dados antigos do localStorage para o IndexedDB
  try {
    const legacyRaw = readLegacyLocalStorage(STORAGE_KEY);
    if (!legacyRaw) {
      ensureDefaultCardsIfNeeded();
      return false;
    }
    const legacyData = JSON.parse(legacyRaw);
    if (!legacyData || typeof legacyData !== "object") {
      ensureDefaultCardsIfNeeded();
      return false;
    }
    applyPayload(legacyData);

    if (isIndexedDBAvailable()) {
      try {
        await idbSet(STORAGE_KEY, buildExportPayload());
        removeLegacyLocalStorage(STORAGE_KEY);
        setStatus("Dados migrados automaticamente para IndexedDB.");
      } catch {
        setStatus("Sessão restaurada do armazenamento legado (falha ao migrar para IndexedDB).");
      }
    } else {
      setStatus("Sessão restaurada automaticamente do navegador.");
    }
    return true;
  } catch {
    ensureDefaultCardsIfNeeded();
    return false;
  }
}

function csvEscape(val) {
  return `"${String(val ?? "").replace(/"/g, '""')}"`;
}

function csvNumber(num) {
  return Number(num || 0).toFixed(2).replace(".", ",");
}

function buildTransactionCsvRows(list) {
  const rows = [["Data", "Descrição", "Categoria", "Tipo", "Valor"]];
  const sorted = [...list].sort((a, b) => {
    const ta = a.date ? a.date.getTime() : 0;
    const tb = b.date ? b.date.getTime() : 0;
    return tb - ta;
  });
  sorted.forEach((t) => {
    const val = t.type === "income" ? t.amount : -t.amount;
    rows.push([
      t.dateStr,
      t.description,
      t.category,
      t.type === "income" ? "Receita" : "Despesa",
      csvNumber(val)
    ]);
  });
  return rows;
}

function buildCreditCsvRows() {
  const rows = [[
    "Cartão", "Item / Descrição", "Categoria",
    "Parcela Atual", "Total Parcelas", "Valor da Parcela",
    "Restante a Pagar", "Situação"
  ]];
  state.creditPurchases.forEach((p) => {
    const card = getCardById(p.cardId);
    const statusText = p.finished
      ? "Quitada"
      : isPurchaseFuture(p)
        ? `Futura (${p.startCycle})`
        : "Ativa";
    rows.push([
      card ? card.name : "Cartão",
      p.item,
      p.category,
      p.currentInstallment,
      p.totalInstallments,
      csvNumber(p.installmentValue),
      csvNumber(p.finished ? 0 : remainingTotalValue(p)),
      statusText
    ]);
  });
  return rows;
}

function buildSubscriptionsCsvRows() {
  const rows = [[
    "Status no Mês", "Dia Vencimento", "Descrição",
    "Categoria", "Meio de Pagamento", "Valor Mensal", "Recorrência"
  ]];
  const sorted = [...state.subscriptions].sort(
    (a, b) => a.dueDay - b.dueDay || a.name.localeCompare(b.name, "pt-BR")
  );
  sorted.forEach((s) => {
    const linkedCard = s.cardId ? getCardById(s.cardId) : null;
    const statusStr = !s.active ? "Pausada" : (s.paid ? "Pago" : "Pendente");
    rows.push([
      statusStr,
      String(s.dueDay).padStart(2, "0"),
      s.name,
      s.category,
      linkedCard ? linkedCard.name : s.method,
      csvNumber(s.amount),
      s.active ? "Ativa" : "Pausada"
    ]);
  });
  return rows;
}

function importJsonFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      if (!data || typeof data !== "object") {
        throw new Error("Formato JSON inválido.");
      }
      const hasKnownKeys =
        Array.isArray(data.transactions) ||
        Array.isArray(data.creditPurchases) ||
        Array.isArray(data.subscriptions);

      if (!hasKnownKeys) {
        throw new Error("O arquivo JSON não contém dados reconhecidos da dashboard.");
      }

      const hasExisting =
        state.transactions.length > 0 ||
        state.creditPurchases.length > 0 ||
        state.subscriptions.length > 0;

      if (hasExisting) {
        const ok = await requestConfirm(
          `Importar "${file.name}" substituirá os dados atuais da dashboard. Deseja continuar?`,
          { title: "Importar backup JSON", confirmLabel: "Importar e substituir", danger: true }
        );
        if (!ok) {
          els.jsonFileInput.value = "";
          return;
        }
      }

      await withLoading("Importando backup JSON...", () => {
        applyPayload(data);
        hooks.renderAll(true);
        hooks.closeSettingsModal();
      });
      setStatus(`Dados importados com sucesso de "${file.name}".`);
      showTopToast(`Dados importados de "${file.name}".`, "success");
    } catch (err) {
      showTopToast(`Não foi possível importar o JSON: ${err.message}`, "cancel");
      setStatus(`Erro ao importar JSON: ${err.message}`);
    } finally {
      els.jsonFileInput.value = "";
    }
  };
  reader.readAsText(file, "UTF-8");
}

export function initStorageEvents() {
  els.btnExportJson.addEventListener("click", () => {
    withLoading("Gerando backup JSON...", () => {
      const payload = buildExportPayload();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `financas_backup_${timestampForFilename()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }).then(() => {
      setStatus("Backup JSON exportado com sucesso.");
      showTopToast("Backup JSON exportado com sucesso.", "success");
    });
  });

  els.btnExportCsv.addEventListener("click", () => {
    const scope = els.csvExportScope.value;

    if (scope === "transactions" && !state.transactions.length) {
      showTopToast("Não há lançamentos para exportar.", "cancel");
      return;
    }
    if (scope === "transactions_filtered" && !state.filtered.length) {
      showTopToast("Não há lançamentos filtrados para exportar.", "cancel");
      return;
    }
    if (scope === "credit" && !state.creditPurchases.length) {
      showTopToast("Não há compras no cartão para exportar.", "cancel");
      return;
    }
    if (scope === "subscriptions" && !state.subscriptions.length) {
      showTopToast("Não há mensalidades para exportar.", "cancel");
      return;
    }
    if (
      scope !== "transactions" &&
      scope !== "transactions_filtered" &&
      scope !== "credit" &&
      scope !== "subscriptions"
    ) {
      const totalAll =
        state.transactions.length +
        state.creditPurchases.length +
        state.subscriptions.length;
      if (totalAll === 0) {
        showTopToast("Não há dados cadastrados para exportar.", "cancel");
        return;
      }
    }

    withLoading("Exportando planilha CSV...", () => {
      let rows = [];
      let filePrefix = "financas";

      if (scope === "transactions") {
        rows = buildTransactionCsvRows(state.transactions);
        filePrefix = "financas_lancamentos";
      } else if (scope === "transactions_filtered") {
        rows = buildTransactionCsvRows(state.filtered);
        filePrefix = "financas_lancamentos_filtrados";
      } else if (scope === "credit") {
        rows = buildCreditCsvRows();
        filePrefix = "financas_cartao";
      } else if (scope === "subscriptions") {
        rows = buildSubscriptionsCsvRows();
        filePrefix = "financas_mensalidades";
      } else {
        rows.push(["[LANÇAMENTOS]"]);
        if (state.transactions.length) {
          rows.push(...buildTransactionCsvRows(state.transactions));
        } else {
          rows.push(["Nenhum lançamento cadastrado"]);
        }

        rows.push([""], ["[CARTÃO DE CRÉDITO]"]);
        if (state.creditPurchases.length) {
          rows.push(...buildCreditCsvRows());
        } else {
          rows.push(["Nenhuma compra no cartão cadastrada"]);
        }

        rows.push([""], ["[MENSALIDADES]"]);
        if (state.subscriptions.length) {
          rows.push(...buildSubscriptionsCsvRows());
        } else {
          rows.push(["Nenhuma mensalidade cadastrada"]);
        }

        filePrefix = "financas_completo";
      }

      const csvContent = "\uFEFF" + rows.map((r) => r.map(csvEscape).join(";")).join("\r\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filePrefix}_${timestampForFilename()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }).then(() => {
      setStatus("Planilha CSV exportada com sucesso.");
      showTopToast("Planilha CSV exportada com sucesso.", "success");
    });
  });

  if (els.btnExportExcel) {
    els.btnExportExcel.addEventListener("click", () => {
      const scope = els.csvExportScope.value;
      withLoading("Gerando planilha Excel...", () => exportWorkbookXlsx(scope)).then((result) => {
        if (!result.ok) {
          showTopToast(result.message, "cancel");
          return;
        }
        setStatus("Planilha Excel (.xlsx) exportada com sucesso.");
        showTopToast("Planilha Excel (.xlsx) exportada com sucesso.", "success");
      });
    });
  }

  els.jsonFileInput.addEventListener("change", (e) => importJsonFile(e.target.files[0]));

  els.backupDropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    els.backupDropZone.classList.add("dragover");
  });
  els.backupDropZone.addEventListener("dragleave", () => {
    els.backupDropZone.classList.remove("dragover");
  });
  els.backupDropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    els.backupDropZone.classList.remove("dragover");
    importJsonFile(e.dataTransfer.files[0]);
  });
}
