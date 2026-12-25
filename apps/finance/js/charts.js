import { PALETTE } from "./constants.js";
import { els } from "./dom.js";
import {
  currentMonthKey,
  getCardCycleMonth,
  isPurchaseLaunchedThisMonth,
  isValidMonthKey,
  monthKeyDiff,
  shiftMonthKey,
  state
} from "./state.js";
import { escapeHTML, formatCurrency, getCSSVar, monthLabel } from "./utils.js";
import { hooks } from "./actions.js";

function setupCanvas(canvas, container) {
  const rect = container.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const dpr = window.devicePixelRatio || 1;
  const w = rect.width;
  const h = rect.height;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  return { ctx, w, h };
}

function drawRoundedTopBar(ctx, x, y, w, h, r) {
  if (h <= 0) return;
  const rad = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
}

const chartRafIds = {
  monthly: 0,
  donut: 0,
  ccProj: 0
};

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function runChartAnimation(key, durationMs, shouldAnimate, drawFrame) {
  if (chartRafIds[key]) {
    cancelAnimationFrame(chartRafIds[key]);
    chartRafIds[key] = 0;
  }
  if (!shouldAnimate || prefersReducedMotion() || durationMs <= 0) {
    drawFrame(1);
    return;
  }
  const start = performance.now();
  const tick = (now) => {
    const raw = Math.min(1, (now - start) / durationMs);
    const eased = easeOutCubic(raw);
    drawFrame(eased);
    if (raw < 1) {
      chartRafIds[key] = requestAnimationFrame(tick);
    } else {
      chartRafIds[key] = 0;
    }
  };
  chartRafIds[key] = requestAnimationFrame(tick);
}

export function renderMonthlyChart(options = {}) {
  const { animate = true } = options;
  const setup = setupCanvas(els.monthlyCanvas, els.monthlyBox);
  if (!setup) return;
  const { ctx, w, h } = setup;
  ctx.clearRect(0, 0, w, h);
  state.monthlyHitBoxes = [];

  const map = new Map();
  for (const t of state.filtered) {
    if (!map.has(t.monthKey)) map.set(t.monthKey, { income: 0, expense: 0 });
    const entry = map.get(t.monthKey);
    if (t.type === "income") entry.income += t.amount;
    else entry.expense += t.amount;
  }

  const keys = Array.from(map.keys()).sort();
  if (!keys.length) {
    ctx.fillStyle = getCSSVar("--text-muted");
    ctx.font = "13px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Adicione lançamentos para visualizar o fluxo mensal", w / 2, h / 2);
    return;
  }

  const pad = { top: 24, right: 16, bottom: 38, left: 64 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const maxVal = Math.max(10, ...keys.map((k) => Math.max(map.get(k).income, map.get(k).expense)));

  const textMuted = getCSSVar("--text-muted");
  const borderCol = getCSSVar("--border");
  const incomeCol = getCSSVar("--income");
  const expenseCol = getCSSVar("--expense");
  const lineCol = getCSSVar("--cyan");
  const primaryCol = getCSSVar("--primary");
  const surfaceCol = getCSSVar("--surface");

  const drawGridAndAxes = () => {
    const steps = 4;
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= steps; i++) {
      const val = (maxVal / steps) * i;
      const y = pad.top + plotH - (plotH / steps) * i;
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1;
      ctx.setLineDash(i === 0 ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = textMuted;
      const compact = val >= 1000 ? (val / 1000).toFixed(1) + "k" : val.toFixed(0);
      ctx.fillText(compact, pad.left - 10, y);
    }
  };

  const groupW = plotW / keys.length;
  const barW = Math.min(26, Math.max(7, groupW * 0.28));
  const skip = keys.length > 12 ? Math.ceil(keys.length / 10) : 1;
  state.monthlyHitBoxes = keys.map((k, idx) => {
    const { income, expense } = map.get(k);
    const balance = income - expense;
    return {
      x: pad.left + groupW * idx,
      y: pad.top,
      w: groupW,
      h: plotH,
      monthKey: k,
      income,
      expense,
      balance
    };
  });

  runChartAnimation("monthly", 360, animate, (progress) => {
    ctx.clearRect(0, 0, w, h);
    drawGridAndAxes();

    const linePoints = [];
    keys.forEach((k, idx) => {
      const { income, expense } = map.get(k);
      const balance = income - expense;
      const cx = pad.left + groupW * idx + groupW / 2;
      const inH = (income / maxVal) * plotH * progress;
      const outH = (expense / maxVal) * plotH * progress;

      const isSelected = state.monthFilter === k;
      const alpha = state.monthFilter && !isSelected ? 0.3 : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = incomeCol;
      drawRoundedTopBar(ctx, cx - barW - 2.5, pad.top + plotH - inH, barW, inH, 5);
      ctx.fillStyle = expenseCol;
      drawRoundedTopBar(ctx, cx + 2.5, pad.top + plotH - outH, barW, outH, 5);
      ctx.restore();

      if (idx % skip === 0) {
        ctx.fillStyle = isSelected ? primaryCol : textMuted;
        ctx.font = isSelected ? "600 11px Inter, sans-serif" : "11px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(monthLabel(k), cx, pad.top + plotH + 10);
      }

      const balRatio = Math.max(0, Math.min(1, balance / maxVal));
      linePoints.push({ x: cx, y: pad.top + plotH - balRatio * plotH * progress });
    });

    const lineAlpha = Math.max(0, Math.min(1, (progress - 0.15) / 0.6));
    if (linePoints.length > 1 && lineAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = lineAlpha;
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      linePoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }
    if (lineAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = lineAlpha;
      linePoints.forEach((p) => {
        ctx.fillStyle = surfaceCol;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });
      ctx.restore();
    }
  });
}

export function renderDonutChart(options = {}) {
  const { animate = true } = options;
  const setup = setupCanvas(els.donutCanvas, els.donutBox);
  if (!setup) return;
  const { ctx, w, h } = setup;
  ctx.clearRect(0, 0, w, h);
  state.donutHitArcs = [];

  const targetType = els.donutMode.value;
  const catMap = new Map();
  for (const t of state.filtered) {
    if (t.type !== targetType) continue;
    catMap.set(t.category, (catMap.get(t.category) || 0) + t.amount);
  }

  const entries = Array.from(catMap.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  const total = entries.reduce((acc, e) => acc + e.value, 0);

  if (!entries.length || total === 0) {
    ctx.fillStyle = getCSSVar("--text-muted");
    ctx.font = "13px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Sem dados", w / 2, h / 2);
    els.donutLegend.innerHTML = '<div class="card-subtitle">Nenhuma categoria encontrada.</div>';
    return;
  }

  const surfaceCol = getCSSVar("--surface");
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) * 0.43;
  const innerRadius = radius * 0.62;
  let angle = -Math.PI / 2;

  els.donutLegend.innerHTML = "";

  const textMutedCol = getCSSVar("--text-muted");
  const textCol = getCSSVar("--text");

  entries.forEach((item, idx) => {
    const sliceAngle = (item.value / total) * Math.PI * 2;
    const color = PALETTE[idx % PALETTE.length];
    const pct = ((item.value / total) * 100).toFixed(1);

    state.donutHitArcs.push({
      cx,
      cy,
      innerRadius,
      radius,
      start: angle,
      end: angle + sliceAngle,
      name: item.name,
      value: item.value,
      pct
    });

    angle += sliceAngle;

    const div = document.createElement("div");
    div.className = "legend-item";
    div.innerHTML = `
      <div class="legend-left">
        <span class="legend-dot" style="background:${color}"></span>
        <span class="legend-name" title="${escapeHTML(item.name)}">${escapeHTML(item.name)} (${pct}%)</span>
      </div>
      <span class="legend-val tabular">${formatCurrency(item.value)}</span>
    `;
    div.addEventListener("click", () => {
      els.filterCategory.value = els.filterCategory.value === item.name ? "all" : item.name;
      state.page = 1;
      state.compactTxPage = 1;
      hooks.applyFiltersAndRender();
    });
    els.donutLegend.appendChild(div);
  });

  const labelSize = Math.max(9.5, Math.min(11, innerRadius * 0.2));
  const valueSize = Math.max(11, Math.min(14, innerRadius * 0.25));
  const maxTextW = innerRadius * 1.8;

  runChartAnimation("donut", 380, animate, (progress) => {
    ctx.clearRect(0, 0, w, h);
    const maxEnd = -Math.PI / 2 + Math.PI * 2 * progress;
    let curAngle = -Math.PI / 2;

    entries.forEach((item, idx) => {
      const sliceAngle = (item.value / total) * Math.PI * 2;
      const drawEnd = Math.min(curAngle + sliceAngle, maxEnd);
      if (drawEnd > curAngle + 0.0005) {
        const color = PALETTE[idx % PALETTE.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, curAngle, drawEnd);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = surfaceCol;
        ctx.lineWidth = entries.length > 1 ? 2 : 0;
        ctx.stroke();
      }
      curAngle += sliceAngle;
    });

    ctx.beginPath();
    ctx.arc(cx, cy, innerRadius, 0, Math.PI * 2);
    ctx.fillStyle = surfaceCol;
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = Math.max(0.2, Math.min(1, progress * 1.35));
    ctx.fillStyle = textMutedCol;
    ctx.font = `${labelSize}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(targetType === "expense" ? "Total Despesas" : "Total Receitas", cx, cy - 3, maxTextW);

    ctx.fillStyle = textCol;
    ctx.font = `bold ${valueSize}px Inter, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(formatCurrency(total), cx, cy + 4, maxTextW);
    ctx.restore();
  });
}

export function renderCCProjectionChart(options = {}) {
  const { animate = true } = options;
  const visibleCards = state.creditCards.filter(
    (card) => state.selectedCardId === "all" || card.id === state.selectedCardId
  );

  if (els.ccProjCycleBadges) {
    if (!visibleCards.length) {
      els.ccProjCycleBadges.innerHTML = "";
    } else {
      els.ccProjCycleBadges.innerHTML =
        `<span class="cc-proj-cycles-title">Ciclo atual:</span>` +
        visibleCards
          .map((card) => {
            const cyc = getCardCycleMonth(card);
            return `
              <span class="cc-proj-cycle-chip">
                <span class="cc-color-dot" style="background:${escapeHTML(card.color)}"></span>
                <span>${escapeHTML(card.name)}</span>
                <strong class="tabular">${escapeHTML(monthLabel(cyc))}</strong>
              </span>
            `;
          })
          .join("");
    }
  }

  const setup = setupCanvas(els.ccProjCanvas, els.ccProjBox);
  if (!setup) return;
  const { ctx, w, h } = setup;
  ctx.clearRect(0, 0, w, h);
  state.ccProjHitBoxes = [];

  const activeItems = state.creditPurchases.filter(
    (p) => !p.finished && (state.selectedCardId === "all" || p.cardId === state.selectedCardId)
  );

  const cardCycles = visibleCards.map((c) => getCardCycleMonth(c));
  const baseMonthKey = cardCycles.length
    ? cardCycles.reduce((min, m) => (m < min ? m : min), cardCycles[0])
    : currentMonthKey();

  const monthsCount = 8;
  const buckets = [];

  for (let offset = 0; offset < monthsCount; offset++) {
    const mKey = shiftMonthKey(baseMonthKey, offset);
    let total = 0;
    const byCard = [];
    const currentCards = [];

    visibleCards.forEach((card) => {
      const cardCycle = getCardCycleMonth(card);
      const isCurrentCycle = mKey === cardCycle;
      if (isCurrentCycle) {
        currentCards.push({ id: card.id, name: card.name, color: card.color });
      }
      if (mKey < cardCycle) return;

      const cardSum = activeItems
        .filter((p) => {
          if (p.cardId !== card.id) return false;
          const effectiveStart =
            isValidMonthKey(p.startCycle) && p.startCycle > cardCycle ? p.startCycle : cardCycle;
          if (mKey < effectiveStart) return false;
          if (isCurrentCycle && isPurchaseLaunchedThisMonth(p)) return false;
          const k = monthKeyDiff(effectiveStart, mKey);
          return p.currentInstallment + k <= p.totalInstallments;
        })
        .reduce((s, p) => s + p.installmentValue, 0);

      if (cardSum > 0) {
        byCard.push({
          id: card.id,
          name: card.name,
          color: card.color,
          value: cardSum,
          isCurrentCycle
        });
        total += cardSum;
      }
    });

    buckets.push({
      mKey,
      label: monthLabel(mKey),
      total,
      byCard,
      currentCards
    });
  }

  const maxVal = Math.max(10, ...buckets.map((b) => b.total));
  if (buckets.every((b) => b.total === 0)) {
    ctx.fillStyle = getCSSVar("--text-muted");
    ctx.font = "13px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Sem parcelas futuras para projetar", w / 2, h / 2);
    return;
  }

  const pad = { top: 22, right: 14, bottom: 44, left: 60 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const textMuted = getCSSVar("--text-muted");
  const borderCol = getCSSVar("--border");
  const primaryCol = getCSSVar("--primary");

  const primarySoftCol = getCSSVar("--primary-soft");
  const groupW = plotW / buckets.length;
  const barW = Math.min(44, Math.max(16, groupW * 0.56));

  state.ccProjHitBoxes = buckets.map((b, idx) => ({
    x: pad.left + groupW * idx,
    y: pad.top,
    w: groupW,
    h: plotH,
    bucket: b
  }));

  runChartAnimation("ccProj", 360, animate, (progress) => {
    ctx.clearRect(0, 0, w, h);

    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) {
      const val = (maxVal / 4) * i;
      const y = pad.top + plotH - (plotH / 4) * i;
      ctx.strokeStyle = borderCol;
      ctx.setLineDash(i === 0 ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = textMuted;
      ctx.fillText(val >= 1000 ? (val / 1000).toFixed(1) + "k" : val.toFixed(0), pad.left - 8, y);
    }

    buckets.forEach((b, idx) => {
      const cx = pad.left + groupW * idx + groupW / 2;
      const x = cx - barW / 2;
      let currentBottom = pad.top + plotH;

      if (b.currentCards.length > 0) {
        ctx.fillStyle = primarySoftCol;
        ctx.fillRect(x - 4, pad.top, barW + 8, plotH);
      }

      b.byCard.forEach((seg, segIdx) => {
        const segH = (seg.value / maxVal) * plotH * progress;
        const y = currentBottom - segH;
        ctx.fillStyle = seg.color;
        if (segIdx === b.byCard.length - 1) {
          drawRoundedTopBar(ctx, x, y, barW, segH, 5);
        } else {
          ctx.fillRect(x, y, barW, segH);
        }
        currentBottom = y;
      });

      const hasCurrent = b.currentCards.length > 0;
      ctx.fillStyle = hasCurrent ? primaryCol : textMuted;
      ctx.font = hasCurrent ? "700 10.5px Inter, sans-serif" : "10.5px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(b.label, cx, pad.top + plotH + 7);

      if (hasCurrent) {
        const dotR = 3.2;
        const dotGap = 8;
        const tagText = "Atual";
        ctx.font = "600 9.5px Inter, sans-serif";
        const tagW = ctx.measureText(tagText).width;
        const dotsW = b.currentCards.length * dotGap;
        const totalMarkerW = dotsW + 3 + tagW;
        let startX = cx - totalMarkerW / 2;
        const markerY = pad.top + plotH + 25;

        b.currentCards.forEach((c) => {
          ctx.beginPath();
          ctx.arc(startX + dotR, markerY + 4.5, dotR, 0, Math.PI * 2);
          ctx.fillStyle = c.color;
          ctx.fill();
          startX += dotGap;
        });

        ctx.fillStyle = primaryCol;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(tagText, startX + 2, markerY);
      }
    });
  });
}

function findDonutSlice(mx, my) {
  for (const arc of state.donutHitArcs) {
    const dx = mx - arc.cx;
    const dy = my - arc.cy;
    const dist = Math.hypot(dx, dy);
    if (dist < arc.innerRadius || dist > arc.radius) continue;
    let ang = Math.atan2(dy, dx);
    if (ang < -Math.PI / 2) ang += Math.PI * 2;
    if (ang >= arc.start && ang <= arc.end) return arc;
  }
  return null;
}

export function initChartEvents() {
  els.monthlyCanvas.addEventListener("mousemove", (e) => {
    const rect = els.monthlyCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = state.monthlyHitBoxes.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
    if (hit) {
      els.monthlyCanvas.style.cursor = "pointer";
      els.monthlyTooltip.style.opacity = "1";
      els.monthlyTooltip.innerHTML = `
        <strong>${escapeHTML(monthLabel(hit.monthKey))}</strong><br/>
        Receitas: ${formatCurrency(hit.income)}<br/>
        Despesas: ${formatCurrency(hit.expense)}<br/>
        Saldo: ${formatCurrency(hit.balance)}
      `;
      els.monthlyTooltip.style.left = `${Math.min(rect.width - 170, Math.max(8, mx + 12))}px`;
      els.monthlyTooltip.style.top = `${Math.max(8, my - 40)}px`;
    } else {
      els.monthlyCanvas.style.cursor = "default";
      els.monthlyTooltip.style.opacity = "0";
    }
  });

  els.monthlyCanvas.addEventListener("mouseleave", () => {
    els.monthlyTooltip.style.opacity = "0";
  });

  els.monthlyCanvas.addEventListener("click", (e) => {
    const rect = els.monthlyCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = state.monthlyHitBoxes.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
    if (hit) {
      state.monthFilter = state.monthFilter === hit.monthKey ? null : hit.monthKey;
      state.page = 1;
      state.compactTxPage = 1;
      hooks.applyFiltersAndRender();
    }
  });

  els.donutCanvas.addEventListener("mousemove", (e) => {
    const rect = els.donutCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = findDonutSlice(mx, my);
    if (hit) {
      els.donutCanvas.style.cursor = "pointer";
      els.donutTooltip.style.opacity = "1";
      els.donutTooltip.innerHTML = `<strong>${escapeHTML(hit.name)}</strong><br/>${formatCurrency(hit.value)} (${hit.pct}%)`;
      els.donutTooltip.style.left = `${Math.min(rect.width - 140, Math.max(4, mx + 10))}px`;
      els.donutTooltip.style.top = `${Math.max(4, my - 32)}px`;
    } else {
      els.donutCanvas.style.cursor = "default";
      els.donutTooltip.style.opacity = "0";
    }
  });

  els.donutCanvas.addEventListener("mouseleave", () => {
    els.donutTooltip.style.opacity = "0";
  });

  els.donutCanvas.addEventListener("click", (e) => {
    const rect = els.donutCanvas.getBoundingClientRect();
    const hit = findDonutSlice(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      els.filterCategory.value = els.filterCategory.value === hit.name ? "all" : hit.name;
      state.page = 1;
      state.compactTxPage = 1;
      hooks.applyFiltersAndRender();
    }
  });

  els.ccProjCanvas.addEventListener("mousemove", (e) => {
    const rect = els.ccProjCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = state.ccProjHitBoxes.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
    if (hit && (hit.bucket.total > 0 || hit.bucket.currentCards.length > 0)) {
      const currentNote = hit.bucket.currentCards.length
        ? `<div style="color:var(--primary); font-size:0.72rem; font-weight:600;">Ciclo atual: ${hit.bucket.currentCards
            .map((c) => escapeHTML(c.name))
            .join(", ")}</div>`
        : "";
      const lines = hit.bucket.byCard
        .map(
          (c) =>
            `${escapeHTML(c.name)}: ${formatCurrency(c.value)}${
              c.isCurrentCycle ? ' <span style="color:var(--primary)">(Ciclo atual)</span>' : ""
            }`
        )
        .join("<br/>");
      els.ccProjTooltip.style.opacity = "1";
      els.ccProjTooltip.innerHTML =
        `<strong>${escapeHTML(hit.bucket.label)}</strong>` +
        currentNote +
        (lines ? `<br/>${lines}` : "") +
        `<br/><strong>Total: ${formatCurrency(hit.bucket.total)}</strong>`;
      els.ccProjTooltip.style.left = `${Math.min(rect.width - 195, Math.max(8, mx + 10))}px`;
      els.ccProjTooltip.style.top = `${Math.max(8, my - 45)}px`;
    } else {
      els.ccProjTooltip.style.opacity = "0";
    }
  });

  els.ccProjCanvas.addEventListener("mouseleave", () => {
    els.ccProjTooltip.style.opacity = "0";
  });
}
