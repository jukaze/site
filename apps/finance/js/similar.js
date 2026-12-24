import { els } from "./dom.js";
import { state } from "./state.js";
import {
  escapeHTML,
  formatCurrency,
  isAppLoading,
  normalizeStr,
  setStatus,
  showTopToast,
  syncBodyModalLock,
  withLoading
} from "./utils.js";
import { hooks } from "./actions.js";

const NOISE_WORDS = new Set([
  "de", "da", "do", "dos", "das", "em", "no", "na", "nos", "nas",
  "para", "por", "pelo", "pela", "com", "sem",
  "pix", "ted", "doc", "boleto", "pago", "pag", "pagto", "pagamento",
  "transf", "transferencia", "enviado", "enviada", "recebido", "recebida",
  "debito", "credito", "compra", "fatura", "mensal", "mensalidade",
  "ref", "referente", "parcela", "valor", "avulso"
]);

const CHECK_SVG = `<svg class="pwa-select-check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

let currentGroups = [];
let activeGroup = null;
let selectedMergeName = "";

function cleanForCompare(raw) {
  return normalizeStr(raw)
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

function getCoreTokens(cleaned) {
  if (!cleaned) return [];
  return cleaned
    .split(" ")
    .filter((tok) => tok && !/^\d+$/.test(tok) && !NOISE_WORDS.has(tok));
}

function isTypoMatch(a, b) {
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen < 4 || maxLen < 5) return false;
  if (Math.abs(a.length - b.length) > 2) return false;
  // Evita falsos positivos em palavras curtas diferentes (ex: "carro" vs "barro")
  if (maxLen <= 6 && a[0] !== b[0]) return false;

  const dist = damerauLevenshtein(a, b);
  if (dist === 0) return true;
  if (dist === 1 && maxLen >= 5 && Math.abs(a.length - b.length) <= 1) {
    return true;
  }
  if (dist === 2 && maxLen >= 9 && 1 - dist / maxLen >= 0.8) {
    return true;
  }
  return false;
}

function areDescriptionsSimilar(rawA, rawB) {
  const a = cleanForCompare(rawA);
  const b = cleanForCompare(rawB);
  if (!a || !b) return false;

  // 1) Mesma descrição ignorando maiúsculas, acentos, pontuação e espaços extras
  if (a === b) return true;

  // 2) Texto contínuo equivalente (ex: "i food" vs "ifood")
  const compactA = a.replace(/\s+/g, "");
  const compactB = b.replace(/\s+/g, "");
  if (compactA === compactB) return true;

  // 3) Erro de digitação na descrição inteira (Damerau-Levenshtein rigoroso)
  if (isTypoMatch(compactA, compactB)) return true;

  // 4) Núcleo idêntico após remover apenas conectores, números e termos de pagamento
  // Ex: "OZEAS" <-> "PIX Ozeas" <-> "Pagamento Ozeas" <-> "Ozeas 02"
  const coreTokensA = getCoreTokens(a);
  const coreTokensB = getCoreTokens(b);
  if (!coreTokensA.length || !coreTokensB.length) return false;

  const coreA = coreTokensA.join(" ");
  const coreB = coreTokensB.join(" ");
  if (coreA === coreB) return true;

  // Erro de digitação no núcleo quando ambas têm uma única palavra relevante (ex: "PIX Oseas" <-> "OZEAS")
  if (
    coreTokensA.length === 1 &&
    coreTokensB.length === 1 &&
    coreTokensA[0].length >= 4 &&
    coreTokensB[0].length >= 4 &&
    isTypoMatch(coreTokensA[0], coreTokensB[0])
  ) {
    return true;
  }

  // 5) Prefixo exato por palavra inteira com no máximo 1 palavra extra
  // Ex: "OZEAS" <-> "Ozeas Silva", "Uber" <-> "Uber Trip"
  // Não agrupa "PIX Joao" <-> "Restaurante do Joao"
  const [shortTokens, longTokens] =
    coreTokensA.length <= coreTokensB.length
      ? [coreTokensA, coreTokensB]
      : [coreTokensB, coreTokensA];

  if (
    shortTokens.length >= 1 &&
    longTokens.length === shortTokens.length + 1 &&
    shortTokens[0].length >= 4 &&
    shortTokens.every((tok, idx) => tok === longTokens[idx])
  ) {
    return true;
  }

  return false;
}

function buildGroupSignature(variants) {
  return variants
    .map((v) => v.name.trim().toLowerCase())
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .join("||");
}

export function findSimilarGroups({ includeIgnored = false } = {}) {
  const variantMap = new Map();

  state.transactions.forEach((tx) => {
    if (tx.isCreditInvoice && Array.isArray(tx.invoicePurchases)) return;
    const rawName = String(tx.description || "").trim();
    if (!rawName) return;

    let entry = variantMap.get(rawName);
    if (!entry) {
      entry = {
        name: rawName,
        txs: [],
        count: 0,
        totalAmount: 0,
        latestTime: 0,
        latestDateStr: "Sem data"
      };
      variantMap.set(rawName, entry);
    }
    entry.txs.push(tx);
    entry.count += 1;
    entry.totalAmount += Math.abs(Number(tx.amount) || 0);
    const t = tx.date ? tx.date.getTime() : 0;
    if (t >= entry.latestTime) {
      entry.latestTime = t;
      entry.latestDateStr = tx.dateStr || "Sem data";
    }
  });

  const variants = Array.from(variantMap.values());
  if (variants.length < 2) return { groups: [], ignoredCount: 0 };

  // Ordena candidatos a âncora por frequência e recência (evita encadeamento transitivo)
  variants.sort(
    (a, b) =>
      b.count - a.count ||
      b.latestTime - a.latestTime ||
      a.name.length - b.name.length
  );

  const used = new Set();
  const rawClusters = [];

  for (let i = 0; i < variants.length; i++) {
    if (used.has(i)) continue;
    const anchor = variants[i];
    const cluster = [anchor];

    for (let j = i + 1; j < variants.length; j++) {
      if (used.has(j)) continue;
      if (areDescriptionsSimilar(anchor.name, variants[j].name)) {
        cluster.push(variants[j]);
        used.add(j);
      }
    }

    if (cluster.length >= 2) {
      used.add(i);
      rawClusters.push(cluster);
    }
  }

  const ignoredSet = new Set(Array.isArray(state.ignoredSimilarGroups) ? state.ignoredSimilarGroups : []);
  const groups = [];
  let ignoredCount = 0;

  rawClusters.forEach((items) => {
    items.sort((a, b) => b.count - a.count || b.latestTime - a.latestTime || a.name.length - b.name.length);
    const signature = buildGroupSignature(items);
    const isIgnored = ignoredSet.has(signature);
    if (isIgnored) {
      ignoredCount += 1;
      if (!includeIgnored) return;
    }
    const totalTx = items.reduce((sum, it) => sum + it.count, 0);
    groups.push({
      signature,
      primaryName: items[0].name,
      variants: items,
      totalTx,
      isIgnored
    });
  });

  groups.sort((a, b) => b.totalTx - a.totalTx || a.primaryName.localeCompare(b.primaryName, "pt-BR"));
  return { groups, ignoredCount };
}

function hideAllModalsOnly() {
  if (els.similarListModal) els.similarListModal.classList.add("hidden");
  if (els.similarDetailModal) els.similarDetailModal.classList.add("hidden");
  if (els.similarMergeModal) els.similarMergeModal.classList.add("hidden");
}

export function isAnySimilarModalOpen() {
  return Boolean(
    (els.similarListModal && !els.similarListModal.classList.contains("hidden")) ||
    (els.similarDetailModal && !els.similarDetailModal.classList.contains("hidden")) ||
    (els.similarMergeModal && !els.similarMergeModal.classList.contains("hidden"))
  );
}

export function closeAllSimilarModals() {
  hideAllModalsOnly();
  activeGroup = null;
  selectedMergeName = "";
  syncBodyModalLock();
}

function renderSimilarList() {
  const { groups, ignoredCount } = findSimilarGroups();
  currentGroups = groups;

  els.similarGroupsList.innerHTML = "";

  if (els.btnResetIgnoredSimilar) {
    els.btnResetIgnoredSimilar.classList.toggle("hidden", ignoredCount === 0);
    els.btnResetIgnoredSimilar.textContent = `Mostrar ignorados (${ignoredCount})`;
  }

  if (!groups.length) {
    els.similarListSubtitle.textContent = "Tudo organizado por aqui";
    els.similarGroupsList.innerHTML = `
      <div class="empty-state">
        Nenhum grupo de descrições similares encontrado${ignoredCount ? ` (${ignoredCount} ignorado(s))` : ""}.
      </div>
    `;
    return;
  }

  els.similarListSubtitle.textContent = `${groups.length} grupo(s) encontrado(s) • Toque em um item para revisar`;

  groups.forEach((group) => {
    const others = group.variants
      .filter((v) => v.name !== group.primaryName)
      .map((v) => v.name)
      .slice(0, 3)
      .join(", ");
    const extraCount = Math.max(0, group.variants.length - 4);
    const preview = extraCount > 0 ? `${others} +${extraCount}` : others;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "compact-item similar-group-btn";
    btn.innerHTML = `
      <div class="compact-item-main">
        <span class="compact-item-title">${escapeHTML(group.primaryName)}</span>
        <span class="compact-item-meta">
          <span>${group.variants.length} descrições</span>
          <span>•</span>
          <span>${group.totalTx} lançamento(s)</span>
        </span>
        <span class="similar-preview">${escapeHTML(preview)}</span>
      </div>
      <div class="compact-item-right">
        <span class="compact-chevron" aria-hidden="true">›</span>
      </div>
    `;
    btn.addEventListener("click", () => openSimilarDetailModal(group));
    els.similarGroupsList.appendChild(btn);
  });
}

export function openSimilarListModal() {
  if (!els.similarListModal) return;
  hideAllModalsOnly();
  activeGroup = null;
  renderSimilarList();
  els.similarListModal.classList.remove("hidden");
  syncBodyModalLock();
}

function openSimilarDetailModal(group) {
  if (!els.similarDetailModal || !group) return;
  activeGroup = group;
  hideAllModalsOnly();

  els.similarDetailModalTitle.textContent = group.primaryName;
  els.similarDetailSubtitle.textContent = "Itens com descrições similares a este grupo";
  els.similarDetailCount.textContent = `${group.variants.length} descrições similares`;
  els.similarDetailTotalTx.textContent = `${group.totalTx} lançamento(s)`;

  els.similarDetailItems.innerHTML = "";
  group.variants.forEach((v) => {
    const row = document.createElement("div");
    row.className = "invoice-purchase-row similar-variant-row";
    row.innerHTML = `
      <div class="compact-item-main">
        <span class="compact-item-title">${escapeHTML(v.name)}</span>
        <span class="compact-item-meta">
          <span>${v.count} lançamento(s)</span>
          <span>•</span>
          <span class="tabular">Último: ${escapeHTML(v.latestDateStr)}</span>
        </span>
      </div>
      <div class="compact-item-right">
        <span class="compact-item-val tabular">${formatCurrency(v.totalAmount)}</span>
      </div>
    `;
    els.similarDetailItems.appendChild(row);
  });

  els.similarDetailModal.classList.remove("hidden");
  syncBodyModalLock();
}

function openSimilarMergeModal() {
  if (!els.similarMergeModal || !activeGroup) return;
  hideAllModalsOnly();
  selectedMergeName = activeGroup.primaryName;

  const renderOptions = () => {
    els.similarMergeOptions.innerHTML = "";
    activeGroup.variants.forEach((v) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pwa-select-option similar-merge-option";
      const isSelected = v.name === selectedMergeName;
      if (isSelected) btn.classList.add("is-selected");
      btn.innerHTML = `
        <span class="similar-merge-option-text">
          <strong class="pwa-select-option-label">${escapeHTML(v.name)}</strong>
          <span class="card-subtitle">${v.count} lançamento(s) • ${formatCurrency(v.totalAmount)}</span>
        </span>
        ${isSelected ? CHECK_SVG : ""}
      `;
      btn.addEventListener("click", () => {
        selectedMergeName = v.name;
        renderOptions();
      });
      els.similarMergeOptions.appendChild(btn);
    });
  };

  renderOptions();
  els.similarMergeModal.classList.remove("hidden");
  syncBodyModalLock();
}

async function ignoreActiveGroup() {
  if (isAppLoading() || !activeGroup) return;
  const groupToIgnore = activeGroup;
  const container = els.similarDetailModal?.querySelector(".similar-dialog") || null;

  await withLoading(
    "Salvando preferência...",
    () => {
      if (!Array.isArray(state.ignoredSimilarGroups)) {
        state.ignoredSimilarGroups = [];
      }
      if (!state.ignoredSimilarGroups.includes(groupToIgnore.signature)) {
        state.ignoredSimilarGroups.push(groupToIgnore.signature);
      }
      activeGroup = null;
      hooks.renderAll(true);
      setStatus(`Grupo "${groupToIgnore.primaryName}" mantido como está.`);
    },
    { container, minMs: 300 }
  );

  openSimilarListModal();
}

async function confirmMergeActiveGroup() {
  if (isAppLoading() || !activeGroup || !selectedMergeName) return;

  const groupToMerge = activeGroup;
  const finalName = selectedMergeName;
  const container = els.similarMergeModal?.querySelector(".similar-dialog") || null;
  let updatedCount = 0;

  try {
    await withLoading(
      "Mesclando lançamentos...",
      () => {
        const targetNames = new Set(groupToMerge.variants.map((v) => v.name));
        state.transactions.forEach((tx) => {
          if (tx.isCreditInvoice && Array.isArray(tx.invoicePurchases)) return;
          const raw = String(tx.description || "").trim();
          if (targetNames.has(raw) && raw !== finalName) {
            tx.description = finalName;
            updatedCount += 1;
          }
        });

        if (Array.isArray(state.ignoredSimilarGroups)) {
          state.ignoredSimilarGroups = state.ignoredSimilarGroups.filter(
            (sig) => sig !== groupToMerge.signature
          );
        }

        hooks.renderAll(true);
      },
      { container, minMs: 420 }
    );

    activeGroup = null;
    selectedMergeName = "";
    showTopToast(`${updatedCount} lançamento(s) mesclado(s) para "${finalName}".`, "success");
    setStatus(`Lançamentos mesclados para "${finalName}".`);
    openSimilarListModal();
  } catch {
    showTopToast("Não foi possível concluir a mesclagem.", "cancel");
    setStatus("Erro ao mesclar lançamentos.");
  }
}

export function handleSimilarEscape() {
  if (isAppLoading()) return true;
  if (els.similarMergeModal && !els.similarMergeModal.classList.contains("hidden")) {
    if (activeGroup) openSimilarDetailModal(activeGroup);
    else openSimilarListModal();
    return true;
  }
  if (els.similarDetailModal && !els.similarDetailModal.classList.contains("hidden")) {
    openSimilarListModal();
    return true;
  }
  if (els.similarListModal && !els.similarListModal.classList.contains("hidden")) {
    closeAllSimilarModals();
    return true;
  }
  return false;
}

export function initSimilarEvents() {
  if (els.btnOpenSimilarCheck) {
    els.btnOpenSimilarCheck.addEventListener("click", () => {
      if (isAppLoading()) return;
      withLoading("Verificando lançamentos similares...", () => {
        openSimilarListModal();
      });
    });
  }

  if (els.btnCloseSimilarListModal) {
    els.btnCloseSimilarListModal.addEventListener("click", () => {
      if (isAppLoading()) return;
      closeAllSimilarModals();
    });
  }
  document.querySelectorAll("[data-close-similar-list]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isAppLoading()) return;
      closeAllSimilarModals();
    });
  });
  if (els.similarListModal) {
    els.similarListModal.addEventListener("click", (e) => {
      if (isAppLoading()) return;
      if (e.target === els.similarListModal) closeAllSimilarModals();
    });
  }
  if (els.btnResetIgnoredSimilar) {
    els.btnResetIgnoredSimilar.addEventListener("click", () => {
      if (isAppLoading()) return;
      const container = els.similarListModal?.querySelector(".similar-dialog") || null;
      withLoading(
        "Atualizando grupos...",
        () => {
          state.ignoredSimilarGroups = [];
          hooks.renderAll(true);
          renderSimilarList();
          setStatus("Grupos ignorados restaurados para verificação.");
        },
        { container, minMs: 320 }
      );
    });
  }

  if (els.btnCloseSimilarDetailModal) {
    els.btnCloseSimilarDetailModal.addEventListener("click", () => {
      if (isAppLoading()) return;
      openSimilarListModal();
    });
  }
  if (els.similarDetailModal) {
    els.similarDetailModal.addEventListener("click", (e) => {
      if (isAppLoading()) return;
      if (e.target === els.similarDetailModal) openSimilarListModal();
    });
  }
  if (els.btnSimilarIgnore) {
    els.btnSimilarIgnore.addEventListener("click", ignoreActiveGroup);
  }
  if (els.btnSimilarMerge) {
    els.btnSimilarMerge.addEventListener("click", openSimilarMergeModal);
  }

  if (els.btnCloseSimilarMergeModal) {
    els.btnCloseSimilarMergeModal.addEventListener("click", () => {
      if (isAppLoading()) return;
      if (activeGroup) openSimilarDetailModal(activeGroup);
      else openSimilarListModal();
    });
  }
  if (els.btnSimilarMergeBack) {
    els.btnSimilarMergeBack.addEventListener("click", () => {
      if (isAppLoading()) return;
      if (activeGroup) openSimilarDetailModal(activeGroup);
      else openSimilarListModal();
    });
  }
  if (els.similarMergeModal) {
    els.similarMergeModal.addEventListener("click", (e) => {
      if (isAppLoading()) return;
      if (e.target === els.similarMergeModal) {
        if (activeGroup) openSimilarDetailModal(activeGroup);
        else openSimilarListModal();
      }
    });
  }
  if (els.btnSimilarMergeConfirm) {
    els.btnSimilarMergeConfirm.addEventListener("click", confirmMergeActiveGroup);
  }
}
