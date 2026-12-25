import { els } from "./dom.js";
import { state } from "./state.js";
import { PALETTE } from "./constants.js";
import {
  escapeHTML,
  formatCurrency,
  formatDateBR,
  setStatus,
  showTopToast,
  syncBodyModalLock,
  timestampForFilename,
  withLoading
} from "./utils.js";
import { exportRetrospectivePdf } from "./pdf.js";

const MONTH_FULL_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

const MONTH_SHORT_NAMES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez"
];

let pickerMode = "month";
let activeReport = null;
let stageTimers = [];
let currentStage = "intro";

function getActiveStages() {
  return activeReport?.mode === "year"
    ? ["intro", "categories", "bars", "months", "summary"]
    : ["intro", "categories", "bars", "summary"];
}

function getNextStageLabel(stage) {
  if (stage === "intro") return "Ver categorias";
  if (stage === "categories") return "Ver participação";
  if (stage === "bars") return activeReport?.mode === "year" ? "Ver meses" : "Ver resumo";
  if (stage === "months") return "Ver resumo";
  return "Avançar";
}

function getCategoryTypeMeta(cat) {
  const hasIncome = (Number(cat?.income) || 0) > 0;
  const hasExpense = (Number(cat?.expense) || 0) > 0;
  if (hasIncome && hasExpense) return { label: "Misto", cls: "type-mixed" };
  if (hasIncome) return { label: "Receita", cls: "type-income" };
  return { label: "Despesa", cls: "type-expense" };
}

function clearStageTimers() {
  stageTimers.forEach((id) => clearTimeout(id));
  stageTimers = [];
}

function scheduleTimer(fn, delayMs) {
  const id = setTimeout(() => {
    stageTimers = stageTimers.filter((t) => t !== id);
    fn();
  }, delayMs);
  stageTimers.push(id);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function formatMonthLong(ym) {
  const [y, m] = String(ym || "").split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_FULL_NAMES[m - 1]} de ${y}`;
}

function formatPct(pct) {
  return `${Number(pct || 0).toFixed(1).replace(".", ",")}%`;
}

function getPeriodOptions(mode) {
  const map = new Map();
  state.transactions.forEach((tx) => {
    if (!tx.isoDate || tx.isoDate.length < 7) return;
    const key = mode === "year" ? tx.isoDate.slice(0, 4) : tx.isoDate.slice(0, 7);
    if (!map.has(key)) {
      map.set(key, { key, count: 0, income: 0, expense: 0 });
    }
    const bucket = map.get(key);
    bucket.count += 1;
    if (tx.type === "income") bucket.income += Number(tx.amount) || 0;
    else bucket.expense += Number(tx.amount) || 0;
  });

  return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
}

function renderPickerList() {
  if (!els.retroPeriodList) return;
  const options = getPeriodOptions(pickerMode);

  if (els.retroModeMonthBtn) {
    const isMonth = pickerMode === "month";
    els.retroModeMonthBtn.classList.toggle("active", isMonth);
    els.retroModeMonthBtn.setAttribute("aria-selected", String(isMonth));
  }
  if (els.retroModeYearBtn) {
    const isYear = pickerMode === "year";
    els.retroModeYearBtn.classList.toggle("active", isYear);
    els.retroModeYearBtn.setAttribute("aria-selected", String(isYear));
  }

  els.retroPeriodList.innerHTML = "";

  if (!options.length) {
    els.retroPeriodList.innerHTML = `
      <div class="empty-state retro-picker-empty">
        Nenhum lançamento com data encontrado ainda. Adicione lançamentos para ver sua retrospectiva.
      </div>
    `;
    if (els.retroPickerHint) {
      els.retroPickerHint.textContent = "Assim que você registrar lançamentos, os meses e anos aparecerão aqui.";
    }
    return;
  }

  if (els.retroPickerHint) {
    els.retroPickerHint.textContent =
      pickerMode === "month"
        ? "Toque em um mês para iniciar a retrospectiva animada."
        : "Toque em um ano para iniciar a retrospectiva animada.";
  }

  options.forEach((opt) => {
    const net = opt.income - opt.expense;
    const isPos = net >= 0;
    const label = pickerMode === "year" ? `Ano de ${opt.key}` : formatMonthLong(opt.key);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "retro-period-item";
    btn.setAttribute("role", "listitem");
    btn.innerHTML = `
      <div class="retro-period-main">
        <span class="retro-period-title">${escapeHTML(label)}</span>
        <span class="retro-period-meta">${opt.count} lançamento${opt.count === 1 ? "" : "s"}</span>
      </div>
      <div class="retro-period-right">
        <span class="retro-period-balance tabular ${isPos ? "text-income" : "text-expense"}">
          ${isPos ? "+" : "-"}${formatCurrency(Math.abs(net))}
        </span>
        <span class="compact-chevron" aria-hidden="true">›</span>
      </div>
    `;
    btn.addEventListener("click", () => {
      closeRetroPickerModal();
      openRetroPage(pickerMode, opt.key);
    });
    els.retroPeriodList.appendChild(btn);
  });
}

export function openRetroPickerModal() {
  if (!els.retroPickerModal) return;
  renderPickerList();
  els.retroPickerModal.classList.remove("hidden");
  syncBodyModalLock();
}

export function closeRetroPickerModal() {
  if (!els.retroPickerModal || els.retroPickerModal.classList.contains("hidden")) return;
  els.retroPickerModal.classList.add("hidden");
  syncBodyModalLock();
}

export function buildRetrospectiveReport(mode, value) {
  const isYear = mode === "year";
  const periodTxs = state.transactions.filter((tx) => {
    if (!tx.isoDate) return false;
    return isYear ? tx.isoDate.startsWith(`${value}-`) : tx.isoDate.startsWith(value);
  });

  let startIso = "";
  let endIso = "";
  if (isYear) {
    startIso = `${value}-01-01`;
    endIso = `${value}-12-31`;
  } else {
    const [y, m] = value.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    startIso = `${value}-01`;
    endIso = `${value}-${pad2(lastDay)}`;
  }

  const fmtIso = (iso) => iso.split("-").reverse().join("/");
  const dateRangeLabel = `${fmtIso(startIso)} a ${fmtIso(endIso)}`;
  const periodLabel = isYear ? `Ano de ${value}` : formatMonthLong(value);
  const fileSlug = isYear ? `ano_${value}` : `mes_${value}`;

  let totalIncome = 0;
  let totalExpense = 0;
  let biggestExpenseTx = null;
  let biggestIncomeTx = null;

  const expMap = new Map();
  const incMap = new Map();
  const combMap = new Map();

  periodTxs.forEach((tx) => {
    const amt = Math.abs(Number(tx.amount) || 0);
    const cat = String(tx.category || "Outros").trim() || "Outros";
    const isInc = tx.type === "income";

    if (isInc) {
      totalIncome += amt;
      if (!biggestIncomeTx || amt > biggestIncomeTx.amount) biggestIncomeTx = tx;
      const cur = incMap.get(cat) || { name: cat, value: 0, count: 0 };
      cur.value += amt;
      cur.count += 1;
      incMap.set(cat, cur);
    } else {
      totalExpense += amt;
      if (!biggestExpenseTx || amt > biggestExpenseTx.amount) biggestExpenseTx = tx;
      const cur = expMap.get(cat) || { name: cat, value: 0, count: 0 };
      cur.value += amt;
      cur.count += 1;
      expMap.set(cat, cur);
    }

    const comb = combMap.get(cat) || { name: cat, income: 0, expense: 0, total: 0, count: 0 };
    if (isInc) comb.income += amt;
    else comb.expense += amt;
    comb.total += amt;
    comb.count += 1;
    combMap.set(cat, comb);
  });

  const combinedVolume = totalIncome + totalExpense;
  const combinedCategories = Array.from(combMap.values())
    .sort((a, b) => b.total - a.total)
    .map((item, idx) => ({
      ...item,
      sharePct: combinedVolume > 0 ? (item.total / combinedVolume) * 100 : 0,
      color: PALETTE[idx % PALETTE.length]
    }));

  const expenseCategories = Array.from(expMap.values())
    .sort((a, b) => b.value - a.value)
    .map((item, idx) => ({
      ...item,
      sharePct: totalExpense > 0 ? (item.value / totalExpense) * 100 : 0,
      color: PALETTE[(idx + 2) % PALETTE.length]
    }));

  const incomeCategories = Array.from(incMap.values())
    .sort((a, b) => b.value - a.value)
    .map((item, idx) => ({
      ...item,
      sharePct: totalIncome > 0 ? (item.value / totalIncome) * 100 : 0,
      color: PALETTE[(idx + 1) % PALETTE.length]
    }));

  const balance = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? (balance / totalIncome) * 100 : 0;

  let monthlyBreakdown = [];
  let topMonthByVolume = null;
  let topExpenseMonth = null;
  let topIncomeMonth = null;

  if (isYear) {
    const months = Array.from({ length: 12 }, (_, idx) => ({
      monthIndex: idx,
      monthKey: `${value}-${pad2(idx + 1)}`,
      shortLabel: MONTH_SHORT_NAMES[idx],
      fullLabel: MONTH_FULL_NAMES[idx],
      income: 0,
      expense: 0,
      total: 0,
      balance: 0,
      count: 0,
      sharePct: 0,
      expenseSharePct: 0,
      incomeSharePct: 0
    }));

    periodTxs.forEach((tx) => {
      const mNum = Number(String(tx.isoDate || "").slice(5, 7));
      if (!mNum || mNum < 1 || mNum > 12) return;
      const bucket = months[mNum - 1];
      const amt = Math.abs(Number(tx.amount) || 0);
      if (tx.type === "income") bucket.income += amt;
      else bucket.expense += amt;
      bucket.total += amt;
      bucket.balance = bucket.income - bucket.expense;
      bucket.count += 1;
    });

    months.forEach((b) => {
      b.sharePct = combinedVolume > 0 ? (b.total / combinedVolume) * 100 : 0;
      b.expenseSharePct = totalExpense > 0 ? (b.expense / totalExpense) * 100 : 0;
      b.incomeSharePct = totalIncome > 0 ? (b.income / totalIncome) * 100 : 0;
      if (b.total > 0 && (!topMonthByVolume || b.total > topMonthByVolume.total)) {
        topMonthByVolume = b;
      }
      if (b.expense > 0 && (!topExpenseMonth || b.expense > topExpenseMonth.expense)) {
        topExpenseMonth = b;
      }
      if (b.income > 0 && (!topIncomeMonth || b.income > topIncomeMonth.income)) {
        topIncomeMonth = b;
      }
    });

    monthlyBreakdown = months;
  }

  return {
    mode,
    value,
    periodLabel,
    dateRangeLabel,
    fileSlug,
    txCount: periodTxs.length,
    totalIncome,
    totalExpense,
    combinedVolume,
    balance,
    savingsRate,
    combinedCategories,
    expenseCategories,
    incomeCategories,
    topExpenseCat: expenseCategories[0] || null,
    topIncomeCat: incomeCategories[0] || null,
    biggestExpenseTx,
    biggestIncomeTx,
    monthlyBreakdown,
    topMonthByVolume,
    topExpenseMonth,
    topIncomeMonth
  };
}

function buildMonthsCardHTML(report) {
  const months = Array.isArray(report?.monthlyBreakdown) ? report.monthlyBreakdown : [];
  if (!months.length || report.combinedVolume <= 0) {
    return `<div class="empty-state">Nenhuma movimentação mensal encontrada neste ano.</div>`;
  }

  const maxTotal = Math.max(...months.map((m) => m.total), 1);
  const topVol = report.topMonthByVolume;
  const topExp = report.topExpenseMonth;
  const topInc = report.topIncomeMonth;

  const highlightsHtml = `
    <div class="retro-months-highlights">
      <div class="retro-highlight-card" style="--hl-accent:var(--primary);">
        <span class="retro-highlight-label">Maior movimentação</span>
        <strong class="retro-highlight-title">${topVol ? escapeHTML(topVol.fullLabel) : "—"}</strong>
        <span class="retro-highlight-meta tabular">${topVol ? `${formatPct(topVol.sharePct)} do ano • ${formatCurrency(topVol.total)}` : "Sem dados"}</span>
      </div>
      <div class="retro-highlight-card" style="--hl-accent:var(--expense);">
        <span class="retro-highlight-label">Maior despesa</span>
        <strong class="retro-highlight-title">${topExp ? escapeHTML(topExp.fullLabel) : "—"}</strong>
        <span class="retro-highlight-meta tabular">${topExp ? `${formatPct(topExp.expenseSharePct)} das despesas • ${formatCurrency(topExp.expense)}` : "Sem despesas"}</span>
      </div>
      <div class="retro-highlight-card" style="--hl-accent:var(--income);">
        <span class="retro-highlight-label">Maior receita</span>
        <strong class="retro-highlight-title">${topInc ? escapeHTML(topInc.fullLabel) : "—"}</strong>
        <span class="retro-highlight-meta tabular">${topInc ? `${formatPct(topInc.incomeSharePct)} das receitas • ${formatCurrency(topInc.income)}` : "Sem receitas"}</span>
      </div>
    </div>
  `;

  const towersHtml = months.map((m) => {
    const isTopVol = Boolean(topVol && m.monthKey === topVol.monthKey);
    const isTopExp = Boolean(topExp && m.monthKey === topExp.monthKey);
    const isTopInc = Boolean(topInc && m.monthKey === topInc.monthKey);
    const isEmpty = m.total <= 0;
    const heightPct = isEmpty ? 0 : Math.max(4, (m.total / maxTotal) * 100);
    const isHighlighted = isTopVol || isTopExp || isTopInc;

    const colClasses = [
      "retro-tower-col",
      isEmpty ? "is-empty" : "",
      isTopVol ? "is-top-volume" : "",
      !isTopVol && isTopExp ? "is-top-expense" : "",
      !isTopVol && !isTopExp && isTopInc ? "is-top-income" : ""
    ].filter(Boolean).join(" ");

    const barColor = isTopVol
      ? "var(--primary)"
      : isTopExp
        ? "var(--expense)"
        : isTopInc
          ? "var(--income)"
          : "var(--border-strong)";

    const tags = [];
    if (isTopVol) tags.push("Maior");
    if (isTopExp) tags.push("Maior desp.");
    if (isTopInc) tags.push("Maior rec.");

    const tooltipLines = [
      `${m.fullLabel}: ${formatCurrency(m.total)} (${formatPct(m.sharePct)})`,
      m.income > 0 ? `Receitas: ${formatCurrency(m.income)}` : null,
      m.expense > 0 ? `Despesas: ${formatCurrency(m.expense)}` : null,
      tags.length ? tags.join(" • ") : null
    ].filter(Boolean).join(" — ");

    const pctLabel = isEmpty ? "—" : `${m.sharePct >= 10 ? m.sharePct.toFixed(0) : m.sharePct.toFixed(1).replace(".", ",")}%`;

    return `
      <div class="${colClasses}" title="${escapeHTML(tooltipLines)}">
        <span class="retro-tower-pct tabular">${escapeHTML(pctLabel)}</span>
        <div class="retro-tower-slot">
          <div class="retro-tower-bar" style="height:${heightPct.toFixed(2)}%; background:${barColor};"></div>
        </div>
        <span class="retro-tower-month">${escapeHTML(m.shortLabel)}</span>
        <span class="retro-tower-tag ${isHighlighted ? "is-visible" : ""}">${escapeHTML(isTopVol ? "Maior" : isTopExp ? "Desp." : isTopInc ? "Rec." : "")}</span>
      </div>
    `;
  }).join("");

  const legendHtml = `
    <div class="retro-tower-legend">
      <span class="retro-tower-legend-item"><span class="retro-color-dot" style="background:var(--primary);"></span>Maior movimentação</span>
      <span class="retro-tower-legend-item"><span class="retro-color-dot" style="background:var(--expense);"></span>Maior despesa</span>
      <span class="retro-tower-legend-item"><span class="retro-color-dot" style="background:var(--income);"></span>Maior receita</span>
      <span class="retro-tower-legend-item"><span class="retro-color-dot" style="background:var(--border-strong);"></span>Demais meses</span>
    </div>
  `;

  return `
    ${highlightsHtml}
    <div class="retro-tower-scroll">
      <div class="retro-tower-chart" role="img" aria-label="Gráfico de torres da participação dos meses no ano">
        <div class="retro-tower-gridlines" aria-hidden="true">
          <span></span><span></span><span></span><span></span>
        </div>
        <div class="retro-tower-cols">
          ${towersHtml}
        </div>
      </div>
    </div>
    ${legendHtml}
  `;
}

function renderRetroContent(report) {
  if (!report) return;

  els.retroHeroEyebrow.textContent = report.mode === "year" ? "Retrospectiva do ano" : "Retrospectiva do mês";
  els.retroHeroTitle.textContent = report.periodLabel;
  els.retroHeroSubtitle.textContent = `${report.txCount} lançamento${report.txCount === 1 ? "" : "s"} • ${report.dateRangeLabel}`;

  // Categories stage (top 9 + Outras if many)
  const cats = report.combinedCategories;
  const maxAnimCats = 10;
  let animCats = cats;
  if (cats.length > maxAnimCats) {
    const head = cats.slice(0, maxAnimCats - 1);
    const tail = cats.slice(maxAnimCats - 1);
    const otherTotal = tail.reduce((s, c) => s + c.total, 0);
    const otherIncome = tail.reduce((s, c) => s + (c.income || 0), 0);
    const otherExpense = tail.reduce((s, c) => s + (c.expense || 0), 0);
    const otherCount = tail.reduce((s, c) => s + c.count, 0);
    animCats = [
      ...head,
      {
        name: `Outras (${tail.length})`,
        income: otherIncome,
        expense: otherExpense,
        total: otherTotal,
        count: otherCount,
        sharePct: report.combinedVolume > 0 ? (otherTotal / report.combinedVolume) * 100 : 0,
        color: "#939293"
      }
    ];
  }

  if (els.retroCatStageHeading) {
    els.retroCatStageHeading.textContent = animCats.length
      ? `${cats.length} categoria${cats.length === 1 ? "" : "s"} movimentada${cats.length === 1 ? "" : "s"}`
      : "Sem categorias neste período";
  }

  els.retroCatList.innerHTML = "";
  if (!animCats.length) {
    els.retroCatList.innerHTML = `<div class="empty-state">Nenhum lançamento encontrado para este período.</div>`;
  } else {
    animCats.forEach((cat, idx) => {
      const typeMeta = getCategoryTypeMeta(cat);
      const row = document.createElement("div");
      row.className = "retro-cat-row";
      row.style.setProperty("--bar-pct", `${Math.max(2, Math.min(100, cat.sharePct)).toFixed(2)}%`);
      row.style.setProperty("--cat-color", cat.color);
      row.style.setProperty("--row-delay", `${idx * 45}ms`);
      row.innerHTML = `
        <div class="retro-cat-row-top">
          <div class="retro-cat-name-wrap">
            <span class="retro-color-dot" style="background:${escapeHTML(cat.color)};"></span>
            <span class="retro-cat-name">${escapeHTML(cat.name)}</span>
            <span class="type-pill ${typeMeta.cls} retro-cat-type-pill">${typeMeta.label}</span>
            <span class="retro-cat-count">${cat.count} lanç.</span>
          </div>
          <div class="retro-cat-values tabular">
            <span class="retro-cat-pct">${formatPct(cat.sharePct)}</span>
            <strong class="retro-cat-total">${formatCurrency(cat.total)}</strong>
          </div>
        </div>
        <div class="retro-cat-bar-track">
          <div class="retro-cat-bar-fill"></div>
        </div>
      `;
      els.retroCatList.appendChild(row);
    });
  }

  // Monthly participation card (year mode only)
  const isYear = report.mode === "year";
  if (els.retroMonthsDot) els.retroMonthsDot.classList.toggle("hidden", !isYear);
  if (els.retroSummaryMonthsSection) els.retroSummaryMonthsSection.classList.toggle("hidden", !isYear);
  if (isYear) {
    const monthsHtml = buildMonthsCardHTML(report);
    if (els.retroMonthsCard) els.retroMonthsCard.innerHTML = monthsHtml;
    if (els.retroSummaryMonthsCard) els.retroSummaryMonthsCard.innerHTML = monthsHtml;
  } else {
    if (els.retroMonthsCard) els.retroMonthsCard.innerHTML = "";
    if (els.retroSummaryMonthsCard) els.retroSummaryMonthsCard.innerHTML = "";
  }

  // Summary KPIs
  const isPos = report.balance >= 0;
  const savingsText = report.totalIncome > 0 ? formatPct(report.savingsRate) : "—";
  els.retroSummaryKpis.innerHTML = `
    <div class="retro-kpi-card retro-kpi-income">
      <span class="retro-kpi-label">Receitas</span>
      <strong class="retro-kpi-value tabular text-income">${formatCurrency(report.totalIncome)}</strong>
    </div>
    <div class="retro-kpi-card retro-kpi-expense">
      <span class="retro-kpi-label">Despesas</span>
      <strong class="retro-kpi-value tabular text-expense">${formatCurrency(report.totalExpense)}</strong>
    </div>
    <div class="retro-kpi-card ${isPos ? "retro-kpi-income" : "retro-kpi-expense"}">
      <span class="retro-kpi-label">Saldo do período</span>
      <strong class="retro-kpi-value tabular ${isPos ? "text-income" : "text-expense"}">${isPos ? "+" : "-"}${formatCurrency(Math.abs(report.balance))}</strong>
    </div>
    <div class="retro-kpi-card retro-kpi-cyan">
      <span class="retro-kpi-label">Taxa de economia</span>
      <strong class="retro-kpi-value tabular" style="color:var(--cyan);">${savingsText}</strong>
    </div>
  `;

  // Highlights Grid
  const hlItems = [
    {
      label: "Maior categoria de despesa",
      title: report.topExpenseCat ? report.topExpenseCat.name : "Sem despesas",
      meta: report.topExpenseCat
        ? `${formatPct(report.topExpenseCat.sharePct)} das despesas • ${formatCurrency(report.topExpenseCat.value)}`
        : "Nenhuma despesa no período",
      accent: "var(--expense)"
    },
    {
      label: "Maior categoria de receita",
      title: report.topIncomeCat ? report.topIncomeCat.name : "Sem receitas",
      meta: report.topIncomeCat
        ? `${formatPct(report.topIncomeCat.sharePct)} das receitas • ${formatCurrency(report.topIncomeCat.value)}`
        : "Nenhuma receita no período",
      accent: "var(--income)"
    },
    {
      label: "Maior lançamento de despesa",
      title: report.biggestExpenseTx ? report.biggestExpenseTx.description : "—",
      meta: report.biggestExpenseTx
        ? `${report.biggestExpenseTx.dateStr} • ${formatCurrency(report.biggestExpenseTx.amount)}`
        : "Nenhuma despesa registrada",
      accent: "var(--purple)"
    },
    {
      label: "Maior lançamento de receita",
      title: report.biggestIncomeTx ? report.biggestIncomeTx.description : "—",
      meta: report.biggestIncomeTx
        ? `${report.biggestIncomeTx.dateStr} • ${formatCurrency(report.biggestIncomeTx.amount)}`
        : "Nenhuma receita registrada",
      accent: "var(--cyan)"
    }
  ];

  els.retroHighlightsGrid.innerHTML = hlItems.map((h) => `
    <div class="retro-highlight-card" style="--hl-accent:${h.accent};">
      <span class="retro-highlight-label">${escapeHTML(h.label)}</span>
      <strong class="retro-highlight-title">${escapeHTML(h.title)}</strong>
      <span class="retro-highlight-meta tabular">${escapeHTML(h.meta)}</span>
    </div>
  `).join("");

  // Full category participation summary list
  els.retroSummaryCatList.innerHTML = "";
  if (!cats.length) {
    els.retroSummaryCatList.innerHTML = `<div class="empty-state">Nenhuma categoria movimentada.</div>`;
  } else {
    cats.forEach((cat) => {
      const typeMeta = getCategoryTypeMeta(cat);
      const row = document.createElement("div");
      row.className = "retro-summary-cat-row";
      row.innerHTML = `
        <div class="retro-cat-row-top">
          <div class="retro-cat-name-wrap">
            <span class="retro-color-dot" style="background:${escapeHTML(cat.color)};"></span>
            <span class="retro-cat-name">${escapeHTML(cat.name)}</span>
            <span class="type-pill ${typeMeta.cls} retro-cat-type-pill">${typeMeta.label}</span>
            <span class="retro-cat-count">${cat.count} lanç.</span>
          </div>
          <div class="retro-cat-values tabular">
            <span class="retro-cat-pct">${formatPct(cat.sharePct)}</span>
            <strong class="retro-cat-total">${formatCurrency(cat.total)}</strong>
          </div>
        </div>
        <div class="retro-cat-bar-track is-static">
          <div class="retro-cat-bar-fill" style="width:${Math.max(2, Math.min(100, cat.sharePct)).toFixed(2)}%; background:${escapeHTML(cat.color)};"></div>
        </div>
      `;
      els.retroSummaryCatList.appendChild(row);
    });
  }
}

function setStage(stage, options = {}) {
  if (!els.retroPage) return;
  const { animateCategories = false } = options;
  clearStageTimers();

  currentStage = stage;
  els.retroPage.dataset.stage = stage;

  const isSummary = stage === "summary";
  if (els.btnRetroSkip) els.btnRetroSkip.classList.toggle("hidden", isSummary);
  if (els.btnRetroReplay) els.btnRetroReplay.classList.toggle("hidden", stage === "intro");

  if (els.btnRetroNextFab) {
    els.btnRetroNextFab.classList.toggle("hidden", isSummary);
    const label = getNextStageLabel(stage);
    if (els.btnRetroNextFabLabel) els.btnRetroNextFabLabel.textContent = label;
    els.btnRetroNextFab.title = `${label} (→)`;
  }

  const activeStages = getActiveStages();
  const stageIdx = activeStages.indexOf(stage);
  if (els.retroStageDots) {
    els.retroStageDots.querySelectorAll(".retro-dot").forEach((dot) => {
      const dotStage = dot.dataset.retroStageBtn;
      const dotIdx = activeStages.indexOf(dotStage);
      dot.classList.toggle("active", dotIdx === stageIdx);
      dot.classList.toggle("done", dotIdx !== -1 && dotIdx < stageIdx);
    });
  }

  const rows = Array.from(els.retroCatList.querySelectorAll(".retro-cat-row"));
  if (stage === "categories") {
    if (animateCategories && !prefersReducedMotion() && rows.length > 0) {
      rows.forEach((r) => r.classList.remove("is-visible"));
      const staggerMs = Math.max(95, Math.min(180, Math.floor(1400 / rows.length)));
      scheduleTimer(() => {
        rows.forEach((row, idx) => {
          scheduleTimer(() => {
            row.classList.add("is-visible");
          }, idx * staggerMs);
        });
      }, 280);
    } else {
      rows.forEach((r) => r.classList.add("is-visible"));
    }
  } else if (stage === "bars") {
    rows.forEach((r) => r.classList.add("is-visible"));
  } else if (stage === "intro") {
    rows.forEach((r) => r.classList.remove("is-visible"));
  }

  const scrollShell = els.retroPage.querySelector(".retro-scroll-shell");
  if (scrollShell) scrollShell.scrollTop = 0;
}

function advanceRetroStage() {
  const activeStages = getActiveStages();
  const idx = activeStages.indexOf(currentStage);
  if (idx < 0 || idx >= activeStages.length - 1) return;
  const next = activeStages[idx + 1];
  setStage(next, { animateCategories: next === "categories" });
}

function stepBackRetroStage() {
  const activeStages = getActiveStages();
  const idx = activeStages.indexOf(currentStage);
  if (idx <= 0) return;
  const prev = activeStages[idx - 1];
  setStage(prev, { animateCategories: false });
}

function runChoreography() {
  clearStageTimers();
  if (prefersReducedMotion()) {
    setStage("summary");
    return;
  }
  setStage("intro");
}

export function openRetroPage(mode, value) {
  if (!els.retroPage) return;
  activeReport = buildRetrospectiveReport(mode, value);
  renderRetroContent(activeReport);

  state.retroOpen = true;
  els.retroPage.classList.remove("hidden");
  syncBodyModalLock();
  runChoreography();
}

export function closeRetroPage() {
  if (!els.retroPage || els.retroPage.classList.contains("hidden")) return;
  clearStageTimers();
  state.retroOpen = false;
  els.retroPage.classList.add("hidden");
  syncBodyModalLock();
}

export function handleRetroEscape() {
  if (els.retroPage && !els.retroPage.classList.contains("hidden")) {
    closeRetroPage();
    return true;
  }
  if (els.retroPickerModal && !els.retroPickerModal.classList.contains("hidden")) {
    closeRetroPickerModal();
    return true;
  }
  return false;
}

function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function truncateCanvasText(ctx, text, maxWidth) {
  const str = String(text ?? "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 0 && ctx.measureText(out + "...").width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out.trimEnd() + "...";
}

function exportRetrospectivePng(report) {
  if (!report) return;
  const isDark = document.documentElement.dataset.theme === "dark";
  const theme = isDark
    ? {
        bg: "#221f22",
        headerBg: "#19181a",
        card: "#2d2a2e",
        cardAlt: "#363337",
        border: "#403e41",
        text: "#fcfcfa",
        muted: "#939293",
        gold: "#ffd866",
        income: "#a9dc76",
        expense: "#ff6188",
        cyan: "#78dce8",
        purple: "#ab9df2"
      }
    : {
        bg: "#faf4f2",
        headerBg: "#29242a",
        card: "#ffffff",
        cardAlt: "#ede7e5",
        border: "#e0d8d5",
        text: "#29242a",
        muted: "#726d73",
        gold: "#ffd866",
        income: "#4e8a26",
        expense: "#d93860",
        cyan: "#0e8a9c",
        purple: "#7653b8"
      };

  const W = 1080;
  const pad = 56;
  const contentW = W - pad * 2;
  const catRows = report.combinedCategories.slice(0, 10);
  const catSectionH = catRows.length ? 86 + catRows.length * 52 : 120;
  const hasMonths = report.mode === "year" && Array.isArray(report.monthlyBreakdown) && report.monthlyBreakdown.length > 0;
  const monthsSectionH = hasMonths ? 510 : 0;
  const H = 528 + (hasMonths ? monthsSectionH + 28 : 0) + catSectionH + 76;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Header band
  ctx.fillStyle = theme.headerBg;
  ctx.fillRect(0, 0, W, 152);
  ctx.fillStyle = theme.gold;
  ctx.fillRect(0, 152, W, 6);

  ctx.fillStyle = theme.gold;
  ctx.font = "700 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("RETROSPECTIVA FINANCEIRA", pad, 56);

  ctx.fillStyle = "#fcfcfa";
  ctx.font = "800 44px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(truncateCanvasText(ctx, report.periodLabel, contentW - 220), pad, 108);

  ctx.fillStyle = "#c9c6cb";
  ctx.font = "500 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(`${report.txCount} lançamento(s) • ${report.dateRangeLabel}`, pad, 134);

  const fontStack = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  let y = 186;

  // 4 KPI Cards
  const kpiGap = 16;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 104;
  const savingsStr = report.totalIncome > 0 ? formatPct(report.savingsRate) : "—";
  const kpis = [
    { label: "RECEITAS", value: formatCurrency(report.totalIncome), color: theme.income },
    { label: "DESPESAS", value: formatCurrency(report.totalExpense), color: theme.expense },
    {
      label: "SALDO",
      value: `${report.balance >= 0 ? "+" : "-"}${formatCurrency(Math.abs(report.balance))}`,
      color: report.balance >= 0 ? theme.income : theme.expense
    },
    { label: "ECONOMIA", value: savingsStr, color: theme.cyan }
  ];

  kpis.forEach((k, i) => {
    const x = pad + i * (kpiW + kpiGap);
    drawRoundedRect(ctx, x, y, kpiW, kpiH, 14, theme.card, theme.border, 1.5);
    ctx.fillStyle = k.color;
    ctx.fillRect(x + 14, y, kpiW - 28, 4);
    ctx.fillStyle = theme.muted;
    ctx.font = `700 14px ${fontStack}`;
    ctx.fillText(k.label, x + 18, y + 36);
    ctx.fillStyle = k.color;
    ctx.font = `800 26px ${fontStack}`;
    ctx.fillText(truncateCanvasText(ctx, k.value, kpiW - 34), x + 18, y + 76);
  });

  y += kpiH + 34;

  // Highlights 2x2
  ctx.fillStyle = theme.muted;
  ctx.font = `700 14px ${fontStack}`;
  ctx.fillText("MAIORES DESTAQUES", pad, y);
  y += 14;

  const hlGap = 16;
  const hlW = (contentW - hlGap) / 2;
  const hlH = 74;
  const highlights = [
    {
      label: "MAIOR CATEGORIA DE DESPESA",
      title: report.topExpenseCat ? report.topExpenseCat.name : "Sem despesas",
      meta: report.topExpenseCat ? `${formatPct(report.topExpenseCat.sharePct)} • ${formatCurrency(report.topExpenseCat.value)}` : "—",
      color: theme.expense
    },
    {
      label: "MAIOR CATEGORIA DE RECEITA",
      title: report.topIncomeCat ? report.topIncomeCat.name : "Sem receitas",
      meta: report.topIncomeCat ? `${formatPct(report.topIncomeCat.sharePct)} • ${formatCurrency(report.topIncomeCat.value)}` : "—",
      color: theme.income
    }
  ];
  const singleHighlights = [
    {
      label: "MAIOR LANÇAMENTO DE DESPESA",
      title: report.biggestExpenseTx ? report.biggestExpenseTx.description : "—",
      meta: report.biggestExpenseTx ? `${report.biggestExpenseTx.dateStr} • ${formatCurrency(report.biggestExpenseTx.amount)}` : "—",
      color: theme.purple
    },
    {
      label: "MAIOR LANÇAMENTO DE RECEITA",
      title: report.biggestIncomeTx ? report.biggestIncomeTx.description : "—",
      meta: report.biggestIncomeTx ? `${report.biggestIncomeTx.dateStr} • ${formatCurrency(report.biggestIncomeTx.amount)}` : "—",
      color: theme.cyan
    }
  ];

  [...highlights, ...singleHighlights].forEach((h, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = pad + col * (hlW + hlGap);
    const hy = y + row * (hlH + 12);
    drawRoundedRect(ctx, x, hy, hlW, hlH, 12, theme.card, theme.border, 1.5);
    ctx.fillStyle = h.color;
    ctx.fillRect(x, hy + 12, 5, hlH - 24);
    ctx.fillStyle = theme.muted;
    ctx.font = `700 11px ${fontStack}`;
    ctx.fillText(h.label, x + 18, hy + 24);
    ctx.fillStyle = theme.text;
    ctx.font = `700 19px ${fontStack}`;
    ctx.fillText(truncateCanvasText(ctx, h.title, hlW - 190), x + 18, hy + 52);
    ctx.textAlign = "right";
    ctx.fillStyle = h.color;
    ctx.font = `700 14px ${fontStack}`;
    ctx.fillText(truncateCanvasText(ctx, h.meta, 180), x + hlW - 18, hy + 51);
    ctx.textAlign = "left";
  });

  y += hlH * 2 + 12 + 30;

  // Monthly Participation Section (year mode)
  if (hasMonths) {
    drawRoundedRect(ctx, pad, y, contentW, monthsSectionH, 16, theme.card, theme.border, 1.5);
    ctx.fillStyle = theme.text;
    ctx.font = `800 21px ${fontStack}`;
    ctx.fillText("Participação dos meses", pad + 24, y + 40);
    ctx.fillStyle = theme.muted;
    ctx.font = `500 14px ${fontStack}`;
    ctx.fillText("Comparativo mensal e maiores destaques do ano", pad + 24, y + 62);

    const mHlGap = 12;
    const mHlW = (contentW - 48 - mHlGap * 2) / 3;
    const mHlY = y + 78;
    const mHighlights = [
      {
        label: "MAIOR MOVIMENTAÇÃO",
        title: report.topMonthByVolume ? report.topMonthByVolume.fullLabel : "—",
        meta: report.topMonthByVolume ? `${formatPct(report.topMonthByVolume.sharePct)} • ${formatCurrency(report.topMonthByVolume.total)}` : "—",
        color: theme.gold
      },
      {
        label: "MAIOR DESPESA",
        title: report.topExpenseMonth ? report.topExpenseMonth.fullLabel : "—",
        meta: report.topExpenseMonth ? `${formatPct(report.topExpenseMonth.expenseSharePct)} • ${formatCurrency(report.topExpenseMonth.expense)}` : "—",
        color: theme.expense
      },
      {
        label: "MAIOR RECEITA",
        title: report.topIncomeMonth ? report.topIncomeMonth.fullLabel : "—",
        meta: report.topIncomeMonth ? `${formatPct(report.topIncomeMonth.incomeSharePct)} • ${formatCurrency(report.topIncomeMonth.income)}` : "—",
        color: theme.income
      }
    ];
    mHighlights.forEach((h, idx) => {
      const hx = pad + 24 + idx * (mHlW + mHlGap);
      drawRoundedRect(ctx, hx, mHlY, mHlW, 66, 10, theme.cardAlt, theme.border, 1);
      ctx.fillStyle = h.color;
      ctx.fillRect(hx, mHlY + 10, 4, 46);
      ctx.fillStyle = theme.muted;
      ctx.font = `700 10px ${fontStack}`;
      ctx.fillText(h.label, hx + 14, mHlY + 21);
      ctx.fillStyle = theme.text;
      ctx.font = `700 16px ${fontStack}`;
      ctx.fillText(truncateCanvasText(ctx, h.title, mHlW - 24), hx + 14, mHlY + 41);
      ctx.fillStyle = h.color;
      ctx.font = `600 12px ${fontStack}`;
      ctx.fillText(truncateCanvasText(ctx, h.meta, mHlW - 24), hx + 14, mHlY + 58);
    });

    const maxMonthTotal = Math.max(...report.monthlyBreakdown.map((m) => m.total), 1);
    const chartLeft = pad + 32;
    const chartW = contentW - 64;
    const chartTop = mHlY + 104;
    const chartH = 216;
    const chartBottom = chartTop + chartH;

    // Horizontal grid lines
    for (let g = 0; g <= 4; g++) {
      const gy = chartTop + (chartH * g) / 4;
      ctx.strokeStyle = g === 4 ? theme.muted : theme.border;
      ctx.lineWidth = g === 4 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(chartLeft, gy);
      ctx.lineTo(chartLeft + chartW, gy);
      ctx.stroke();
    }

    const colStep = chartW / 12;
    const towerW = Math.min(44, colStep * 0.62);

    report.monthlyBreakdown.forEach((m, idx) => {
      const isTopVol = Boolean(report.topMonthByVolume && m.monthKey === report.topMonthByVolume.monthKey);
      const isTopExp = Boolean(report.topExpenseMonth && m.monthKey === report.topExpenseMonth.monthKey);
      const isTopInc = Boolean(report.topIncomeMonth && m.monthKey === report.topIncomeMonth.monthKey);
      const barColor = isTopVol ? theme.gold : isTopExp ? theme.expense : isTopInc ? theme.income : theme.border;
      const cx = chartLeft + colStep * idx + colStep / 2;
      const bx = cx - towerW / 2;

      if (m.total > 0) {
        const bh = Math.max(8, (m.total / maxMonthTotal) * (chartH - 12));
        drawRoundedRect(ctx, bx, chartBottom - bh, towerW, bh, 4, barColor);
        ctx.fillStyle = isTopVol || isTopExp || isTopInc ? theme.text : theme.muted;
        ctx.font = `${isTopVol || isTopExp || isTopInc ? "700" : "600"} 12px ${fontStack}`;
        ctx.textAlign = "center";
        const pctTxt = `${m.sharePct >= 10 ? m.sharePct.toFixed(0) : m.sharePct.toFixed(1).replace(".", ",")}%`;
        ctx.fillText(pctTxt, cx, chartBottom - bh - 9);
      } else {
        ctx.fillStyle = theme.muted;
        ctx.font = `500 12px ${fontStack}`;
        ctx.textAlign = "center";
        ctx.fillText("—", cx, chartBottom - 8);
      }

      ctx.fillStyle = isTopVol || isTopExp || isTopInc ? theme.text : theme.muted;
      ctx.font = `${isTopVol || isTopExp || isTopInc ? "700" : "600"} 14px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.fillText(m.shortLabel, cx, chartBottom + 24);

      if (isTopVol || isTopExp || isTopInc) {
        ctx.fillStyle = isTopVol ? (isDark ? theme.gold : theme.purple) : isTopExp ? theme.expense : theme.income;
        ctx.font = `700 10px ${fontStack}`;
        ctx.fillText(isTopVol ? "MAIOR" : isTopExp ? "DESP." : "REC.", cx, chartBottom + 41);
      }
    });
    ctx.textAlign = "left";

    // Legend row
    const legItems = [
      { label: "Maior movimentação", color: theme.gold },
      { label: "Maior despesa", color: theme.expense },
      { label: "Maior receita", color: theme.income },
      { label: "Demais meses", color: theme.border }
    ];
    let lx = pad + 32;
    const ly = chartBottom + 74;
    legItems.forEach((li) => {
      ctx.fillStyle = li.color;
      ctx.fillRect(lx, ly - 10, 11, 11);
      ctx.fillStyle = theme.muted;
      ctx.font = `600 13px ${fontStack}`;
      ctx.fillText(li.label, lx + 18, ly);
      lx += ctx.measureText(li.label).width + 48;
    });

    y += monthsSectionH + 28;
  }

  // Category Participation Section
  drawRoundedRect(ctx, pad, y, contentW, catSectionH, 16, theme.card, theme.border, 1.5);
  ctx.fillStyle = theme.text;
  ctx.font = `800 21px ${fontStack}`;
  ctx.fillText("Participação por categoria", pad + 24, y + 40);
  ctx.fillStyle = theme.muted;
  ctx.font = `500 14px ${fontStack}`;
  ctx.fillText("Volume total movimentado (receitas + despesas)", pad + 24, y + 62);

  if (!catRows.length) {
    ctx.fillStyle = theme.muted;
    ctx.font = `500 16px ${fontStack}`;
    ctx.fillText("Nenhuma categoria movimentada neste período.", pad + 24, y + 92);
  } else {
    let ry = y + 92;
    catRows.forEach((cat) => {
      ctx.fillStyle = cat.color;
      ctx.fillRect(pad + 24, ry - 11, 10, 10);
      ctx.fillStyle = theme.text;
      ctx.font = `600 16px ${fontStack}`;
      ctx.fillText(truncateCanvasText(ctx, cat.name, 480), pad + 44, ry);

      ctx.textAlign = "right";
      ctx.fillStyle = theme.muted;
      ctx.font = `600 14px ${fontStack}`;
      ctx.fillText(formatPct(cat.sharePct), pad + contentW - 180, ry);
      ctx.fillStyle = theme.text;
      ctx.font = `700 16px ${fontStack}`;
      ctx.fillText(formatCurrency(cat.total), pad + contentW - 24, ry);
      ctx.textAlign = "left";

      // Bar
      const barX = pad + 24;
      const barY = ry + 10;
      const barW = contentW - 48;
      drawRoundedRect(ctx, barX, barY, barW, 8, 4, theme.cardAlt);
      const fillW = Math.max(8, (Math.min(100, cat.sharePct) / 100) * barW);
      drawRoundedRect(ctx, barX, barY, fillW, 8, 4, cat.color);
      ry += 52;
    });
  }

  // Footer
  const now = new Date();
  const gen = `${formatDateBR(now)} às ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  ctx.fillStyle = theme.muted;
  ctx.font = `500 14px ${fontStack}`;
  ctx.textAlign = "center";
  ctx.fillText(`Finanças • Retrospectiva gerada em ${gen}`, W / 2, H - 34);

  canvas.toBlob((blob) => {
    if (!blob) {
      showTopToast("Não foi possível gerar a imagem PNG.", "cancel");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `retrospectiva_${report.fileSlug}_${timestampForFilename()}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showTopToast("Imagem PNG da retrospectiva baixada.", "success");
    setStatus(`Retrospectiva PNG exportada: ${report.periodLabel}.`);
  }, "image/png");
}

export function initRetrospectiveEvents() {
  if (els.btnOpenRetroPicker) {
    els.btnOpenRetroPicker.addEventListener("click", openRetroPickerModal);
  }
  if (els.btnCloseRetroPicker) {
    els.btnCloseRetroPicker.addEventListener("click", closeRetroPickerModal);
  }
  document.querySelectorAll("[data-close-retro-picker]").forEach((btn) => {
    btn.addEventListener("click", closeRetroPickerModal);
  });
  if (els.retroPickerModal) {
    els.retroPickerModal.addEventListener("click", (e) => {
      if (e.target === els.retroPickerModal) closeRetroPickerModal();
    });
  }

  [els.retroModeMonthBtn, els.retroModeYearBtn].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener("click", () => {
      pickerMode = btn.dataset.retroMode === "year" ? "year" : "month";
      renderPickerList();
    });
  });

  if (els.btnCloseRetroPage) {
    els.btnCloseRetroPage.addEventListener("click", closeRetroPage);
  }
  if (els.btnRetroDone) {
    els.btnRetroDone.addEventListener("click", closeRetroPage);
  }
  if (els.btnRetroSkip) {
    els.btnRetroSkip.addEventListener("click", () => {
      setStage("summary");
    });
  }
  if (els.btnRetroNextFab) {
    els.btnRetroNextFab.addEventListener("click", advanceRetroStage);
  }
  if (els.btnRetroReplay) {
    els.btnRetroReplay.addEventListener("click", runChoreography);
  }
  if (els.btnRetroReplayBottom) {
    els.btnRetroReplayBottom.addEventListener("click", runChoreography);
  }
  if (els.btnRetroChangePeriod) {
    els.btnRetroChangePeriod.addEventListener("click", () => {
      closeRetroPage();
      openRetroPickerModal();
    });
  }

  if (els.retroStageDots) {
    els.retroStageDots.querySelectorAll(".retro-dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        const target = dot.dataset.retroStageBtn;
        if (!target) return;
        setStage(target, { animateCategories: target === "categories" });
      });
    });
  }

  document.addEventListener("keydown", (e) => {
    if (!els.retroPage || els.retroPage.classList.contains("hidden")) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      advanceRetroStage();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepBackRetroStage();
    }
  });

  if (els.btnRetroExportPdf) {
    els.btnRetroExportPdf.addEventListener("click", () => {
      if (!activeReport) return;
      withLoading("Gerando PDF da retrospectiva...", () => {
        exportRetrospectivePdf(activeReport);
      }).then(() => {
        showTopToast("PDF da retrospectiva baixado.", "success");
        setStatus(`Retrospectiva PDF exportada: ${activeReport.periodLabel}.`);
      });
    });
  }

  if (els.btnRetroExportPng) {
    els.btnRetroExportPng.addEventListener("click", () => {
      if (!activeReport) return;
      exportRetrospectivePng(activeReport);
    });
  }
}
