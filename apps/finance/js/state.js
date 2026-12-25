export const state = {
  activeTab: "overview",
  settingsOpen: false,
  trashOpen: false,
  retroOpen: false,
  viewMode: "simples",
  themeMode: "auto",
  modules: {
    credit: true,
    subscriptions: true
  },
  transactions: [],
  filtered: [],
  creditCards: [],
  creditPurchases: [],
  subscriptions: [],
  trash: [],
  selectedCardId: "all",
  nextId: 1,
  sortKey: "date",
  sortAsc: false,
  page: 1,
  pageSize: 25,
  compactTxPage: 1,
  compactTxPageSize: 14,
  monthFilter: null,
  monthlyHitBoxes: [],
  donutHitArcs: [],
  ccProjHitBoxes: [],
  deferredInstallPrompt: null,
  toastTimer: null,
  marqueeFrame: null,
  editing: null,
  viewingInvoiceTxId: null,
  groupTransactionsBeta: false,
  viewingTxGroupKey: null,
  viewingTxGroupDesc: "",
  ignoredSimilarGroups: []
};

export function genId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${state.nextId++}`;
}

export function getCardById(id) {
  return state.creditCards.find((c) => c.id === id) || null;
}

export function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function isValidMonthKey(val) {
  return typeof val === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(val);
}

export function monthKeyToIndex(ym) {
  const safe = isValidMonthKey(ym) ? ym : currentMonthKey();
  const [y, m] = safe.split("-").map(Number);
  return y * 12 + (m - 1);
}

export function indexToMonthKey(idx) {
  const y = Math.floor(idx / 12);
  const m = (((idx % 12) + 12) % 12) + 1;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`;
}

export function shiftMonthKey(ym, delta) {
  return indexToMonthKey(monthKeyToIndex(ym) + (Number(delta) || 0));
}

export function monthKeyDiff(fromYm, toYm) {
  return monthKeyToIndex(toYm) - monthKeyToIndex(fromYm);
}

export function getCardCycleMonth(cardOrId) {
  const card = typeof cardOrId === "string" ? getCardById(cardOrId) : cardOrId;
  if (card && isValidMonthKey(card.cycleMonth)) return card.cycleMonth;
  return currentMonthKey();
}

export function isPurchaseFuture(p) {
  if (!p || p.finished) return false;
  if (!isValidMonthKey(p.startCycle)) return false;
  return p.startCycle > getCardCycleMonth(p.cardId);
}

export function isPurchaseLaunchedThisMonth(p) {
  if (!p) return false;
  return Boolean(p.lastLaunchedMonth && p.lastLaunchedMonth === getCardCycleMonth(p.cardId));
}

export function isPurchaseActiveInCurrentMonth(p) {
  if (!p || p.finished) return false;
  if (isPurchaseFuture(p)) return false;
  if (isPurchaseLaunchedThisMonth(p)) return false;
  return true;
}

export function ensureDefaultCardsIfNeeded() {
  if (state.creditCards.length === 0) {
    const curMonth = currentMonthKey();
    state.creditCards = [
      { id: "card-nubank", name: "Nubank", color: "#ab9df2", dueDay: 10, cycleMonth: curMonth },
      { id: "card-mercadopago", name: "Mercado Pago", color: "#78dce8", dueDay: 15, cycleMonth: curMonth }
    ];
  } else {
    const curMonth = currentMonthKey();
    state.creditCards.forEach((c) => {
      if (!isValidMonthKey(c.cycleMonth)) c.cycleMonth = curMonth;
    });
  }
}

export function remainingInstallmentsCount(p) {
  if (p.finished) return 0;
  const totalRem = Math.max(0, p.totalInstallments - p.currentInstallment + 1);
  return isPurchaseLaunchedThisMonth(p) ? Math.max(0, totalRem - 1) : totalRem;
}

export function remainingTotalValue(p) {
  return remainingInstallmentsCount(p) * p.installmentValue;
}
