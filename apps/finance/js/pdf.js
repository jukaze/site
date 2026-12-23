import { PALETTE } from "./constants.js";
import {
  formatCurrency,
  formatDateBR,
  normalizeStr,
  parseDateYMD,
  timestampForFilename
} from "./utils.js";

const PAGE_W = 595.28; // A4 width (pt)
const PAGE_H = 841.89; // A4 height (pt)
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_Y = 30;
const BOTTOM_LIMIT = 54;

const WIN_ANSI_MAP = {
  0x20ac: 0x80, // €
  0x201a: 0x82, // ‚
  0x0192: 0x83, // ƒ
  0x201e: 0x84, // „
  0x2026: 0x85, // …
  0x2020: 0x86, // †
  0x2021: 0x87, // ‡
  0x02c6: 0x88, // ˆ
  0x2030: 0x89, // ‰
  0x0160: 0x8a, // Š
  0x2039: 0x8b, // ‹
  0x0152: 0x8c, // Œ
  0x017d: 0x8e, // Ž
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98, // ˜
  0x2122: 0x99, // ™
  0x0161: 0x9a, // š
  0x203a: 0x9b, // ›
  0x0153: 0x9c, // œ
  0x017e: 0x9e, // ž
  0x0178: 0x9f  // Ÿ
};

function toWinAnsiString(input) {
  const str = String(input ?? "");
  let out = "";
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x20 && cp <= 0xff) {
      out += ch;
    } else if (cp < 0x20) {
      out += " ";
    } else if (WIN_ANSI_MAP[cp] !== undefined) {
      out += String.fromCharCode(WIN_ANSI_MAP[cp]);
    } else {
      out += "?";
    }
  }
  return out;
}

function pdfEscape(input) {
  const winAnsi = toWinAnsiString(input);
  let out = "";
  for (let i = 0; i < winAnsi.length; i++) {
    const c = winAnsi[i];
    if (c === "\\" || c === "(" || c === ")") out += "\\" + c;
    else out += c;
  }
  return out;
}

function latin1ToBytes(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function approxCharWidth(ch) {
  if ("ilI.,:;!|'".includes(ch)) return 0.28;
  if ("frt()[]{}- ".includes(ch)) return 0.34;
  if ("mwMW".includes(ch)) return 0.84;
  if (ch >= "A" && ch <= "Z") return 0.67;
  if (ch >= "0" && ch <= "9") return 0.56;
  return 0.52;
}

function measureText(text, fontSize, isBold = false) {
  const str = String(text ?? "");
  let total = 0;
  for (const ch of str) {
    total += approxCharWidth(ch);
  }
  return total * fontSize * (isBold ? 1.07 : 1.0);
}

function truncateText(text, maxWidth, fontSize, isBold = false) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (measureText(clean, fontSize, isBold) <= maxWidth) return clean;
  const ellipsis = "...";
  let out = clean;
  while (out.length > 0 && measureText(out + ellipsis, fontSize, isBold) > maxWidth) {
    out = out.slice(0, -1);
  }
  return out.trimEnd() + ellipsis;
}

function fmt(n) {
  return Number(n).toFixed(2);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toISODate(dt) {
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

const MONTH_NAMES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez"
];

function formatMonthYear(dt) {
  return `${MONTH_NAMES[dt.getMonth()]}/${dt.getFullYear()}`;
}

export function getPdfPeriodRange(rangeKey, customStart = "", customEnd = "") {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  if (rangeKey === "this_month") {
    const start = new Date(y, m, 1);
    const end = new Date(y, m + 1, 0);
    return {
      ok: true,
      startIso: toISODate(start),
      endIso: toISODate(end),
      label: `Este mês (${formatMonthYear(start)})`,
      fileSlug: `este_mes_${y}-${pad2(m + 1)}`
    };
  }

  if (rangeKey === "last_month") {
    const start = new Date(y, m - 1, 1);
    const end = new Date(y, m, 0);
    return {
      ok: true,
      startIso: toISODate(start),
      endIso: toISODate(end),
      label: `Mês passado (${formatMonthYear(start)})`,
      fileSlug: `mes_passado_${start.getFullYear()}-${pad2(start.getMonth() + 1)}`
    };
  }

  if (rangeKey === "last_3" || rangeKey === "last_6" || rangeKey === "last_12") {
    const months = Number(rangeKey.split("_")[1]);
    const start = new Date(y, m - months, 1);
    const end = new Date(y, m, 0);
    return {
      ok: true,
      startIso: toISODate(start),
      endIso: toISODate(end),
      label: `Últimos ${months} meses (${formatMonthYear(start)} a ${formatMonthYear(end)})`,
      fileSlug: `ultimos_${months}_meses`
    };
  }

  if (rangeKey === "custom") {
    const dtStart = parseDateYMD(customStart);
    const dtEnd = parseDateYMD(customEnd);
    if (!dtStart || !dtEnd) {
      return { ok: false, message: "Informe a data inicial e a data final." };
    }
    if (dtStart.getTime() > dtEnd.getTime()) {
      return { ok: false, message: "A data inicial não pode ser maior que a data final." };
    }
    const startIso = toISODate(dtStart);
    const endIso = toISODate(dtEnd);
    return {
      ok: true,
      startIso,
      endIso,
      label: `Período personalizado (${formatDateBR(dtStart)} a ${formatDateBR(dtEnd)})`,
      fileSlug: `${startIso}_a_${endIso}`
    };
  }

  return { ok: false, message: "Selecione um período válido." };
}

export function filterTransactionsByRange(transactions, startIso, endIso) {
  return transactions
    .filter((t) => Boolean(t.isoDate) && t.isoDate >= startIso && t.isoDate <= endIso)
    .sort((a, b) => {
      if (a.isoDate !== b.isoDate) return b.isoDate.localeCompare(a.isoDate);
      return String(a.description).localeCompare(String(b.description), "pt-BR");
    });
}

function drawRect(cmds, x, y, w, h, fillRGB, strokeRGB = null, lineWidth = 0.6) {
  cmds.push("q");
  if (fillRGB) cmds.push(`${fillRGB} rg`);
  if (strokeRGB) {
    cmds.push(`${strokeRGB} RG`);
    cmds.push(`${fmt(lineWidth)} w`);
  }
  cmds.push(`${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re`);
  if (fillRGB && strokeRGB) cmds.push("B");
  else if (fillRGB) cmds.push("f");
  else if (strokeRGB) cmds.push("S");
  cmds.push("Q");
}

function drawLine(cmds, x1, y1, x2, y2, strokeRGB, lineWidth = 0.5) {
  cmds.push("q");
  cmds.push(`${strokeRGB} RG`);
  cmds.push(`${fmt(lineWidth)} w`);
  cmds.push(`${fmt(x1)} ${fmt(y1)} m ${fmt(x2)} ${fmt(y2)} l S`);
  cmds.push("Q");
}

function hexToPdfRGB(hex) {
  const clean = String(hex || "").replace("#", "");
  if (clean.length !== 6) return "0.500 0.500 0.500";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

function drawDonutSector(cmds, cx, cy, outerR, startAngle, endAngle, fillRGB, strokeRGB = null, strokeWidth = 1.2) {
  const span = Math.abs(endAngle - startAngle);
  if (span <= 0.0001) return;
  const steps = Math.max(8, Math.ceil((span * 180) / Math.PI / 3));
  cmds.push("q");
  cmds.push(`${fillRGB} rg`);
  if (strokeRGB) {
    cmds.push(`${strokeRGB} RG`);
    cmds.push(`${fmt(strokeWidth)} w`);
    cmds.push("1 j");
  }
  cmds.push(`${fmt(cx)} ${fmt(cy)} m`);
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + ((endAngle - startAngle) * i) / steps;
    const px = cx + Math.cos(a) * outerR;
    const py = cy + Math.sin(a) * outerR;
    cmds.push(`${fmt(px)} ${fmt(py)} l`);
  }
  cmds.push("h");
  cmds.push(strokeRGB ? "B" : "f");
  cmds.push("Q");
}

function drawFilledCircle(cmds, cx, cy, r, fillRGB) {
  const steps = 72;
  cmds.push("q");
  cmds.push(`${fillRGB} rg`);
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * 2 * i) / steps;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    cmds.push(`${fmt(px)} ${fmt(py)} ${i === 0 ? "m" : "l"}`);
  }
  cmds.push("h f Q");
}

function drawText(cmds, text, x, y, size, colorRGB, fontKey = "F1", align = "left") {
  const isBold = fontKey === "F2";
  let tx = x;
  if (align === "right") tx = x - measureText(text, size, isBold);
  else if (align === "center") tx = x - measureText(text, size, isBold) / 2;

  cmds.push("BT");
  cmds.push(`/${fontKey} ${fmt(size)} Tf`);
  cmds.push(`${colorRGB} rg`);
  cmds.push(`1 0 0 1 ${fmt(tx)} ${fmt(y)} Tm`);
  cmds.push(`(${pdfEscape(text)}) Tj`);
  cmds.push("ET");
}

function buildPdfBytes(pageStreams) {
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  // Reserve IDs: 1 = Catalog, 2 = Pages, 3 = F1 (Helvetica), 4 = F2 (Helvetica-Bold)
  addObj("");
  addObj("");
  const f1Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  const pageIds = [];
  for (const streamStr of pageStreams) {
    const contentId = addObj(
      `<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(PAGE_W)} ${fmt(PAGE_H)}] ` +
      `/Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> ` +
      `/Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const chunks = [];
  let offset = 0;
  const pushStr = (s) => {
    const b = latin1ToBytes(s);
    chunks.push(b);
    offset += b.length;
  };

  pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(offset);
    pushStr(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefOffset = offset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let i = 1; i <= objects.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export function groupTransactionsByDescription(transactions) {
  const map = new Map();
  for (const tx of transactions) {
    const cleanDesc = String(tx.description || "Sem descrição").replace(/\s+/g, " ").trim();
    const key = normalizeStr(cleanDesc) || "__sem_descricao__";
    if (!map.has(key)) {
      map.set(key, {
        key,
        name: cleanDesc,
        items: [],
        income: 0,
        expense: 0,
        net: 0
      });
    }
    const group = map.get(key);
    group.items.push(tx);
    if (tx.type === "income") group.income += tx.amount;
    else group.expense += tx.amount;
    group.net = group.income - group.expense;
  }

  const repeated = [];
  const unique = [];

  for (const group of map.values()) {
    group.items.sort((a, b) => (b.isoDate || "").localeCompare(a.isoDate || ""));
    if (group.items.length > 1) {
      repeated.push(group);
    } else {
      unique.push(group.items[0]);
    }
  }

  repeated.sort((a, b) => {
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    const diffAmt = (b.income + b.expense) - (a.income + a.expense);
    if (Math.abs(diffAmt) > 0.001) return diffAmt;
    return a.name.localeCompare(b.name, "pt-BR");
  });

  unique.sort((a, b) => {
    if (a.isoDate !== b.isoDate) return (b.isoDate || "").localeCompare(a.isoDate || "");
    return String(a.description).localeCompare(String(b.description), "pt-BR");
  });

  return { repeated, unique };
}

export function exportTransactionsPdf(transactions, period, options = {}) {
  const groupSame = Boolean(options.groupSame);
  const now = new Date();
  const generatedStr = `${formatDateBR(now)} às ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of transactions) {
    if (tx.type === "income") totalIncome += tx.amount;
    else totalExpense += tx.amount;
  }
  const balance = totalIncome - totalExpense;

  const col = {
    dateX: MARGIN_X + 8,
    descX: MARGIN_X + 74,
    descW: 194,
    catX: MARGIN_X + 276,
    catW: 100,
    typeX: MARGIN_X + 384,
    valRightX: PAGE_W - MARGIN_X - 8
  };

  const DARK = "0.176 0.165 0.180";
  const DARK_ALT = "0.220 0.208 0.227";
  const GOLD = "1.000 0.847 0.400";
  const WHITE = "1.000 1.000 1.000";
  const TEXT = "0.150 0.145 0.160";
  const MUTED = "0.430 0.415 0.450";
  const CARD_BG = "0.965 0.961 0.973";
  const ROW_ALT = "0.976 0.973 0.980";
  const BORDER = "0.870 0.860 0.885";
  const INCOME = "0.149 0.541 0.278";
  const EXPENSE = "0.788 0.165 0.294";

  const drawTableHeader = (cmds, y) => {
    const h = 22;
    drawRect(cmds, MARGIN_X, y - h, CONTENT_W, h, DARK_ALT);
    drawText(cmds, "DATA", col.dateX, y - 14.5, 7.6, WHITE, "F2");
    drawText(cmds, "DESCRIÇÃO", col.descX, y - 14.5, 7.6, WHITE, "F2");
    drawText(cmds, "CATEGORIA", col.catX, y - 14.5, 7.6, WHITE, "F2");
    drawText(cmds, "TIPO", col.typeX, y - 14.5, 7.6, WHITE, "F2");
    drawText(cmds, "VALOR", col.valRightX, y - 14.5, 7.6, WHITE, "F2", "right");
    return y - h;
  };

  const drawGroupTableHeader = (cmds, y) => {
    const h = 18;
    drawRect(cmds, MARGIN_X, y - h, CONTENT_W, h, DARK_ALT);
    drawText(cmds, "DATA", MARGIN_X + 10, y - 12, 7.2, WHITE, "F2");
    drawText(cmds, "CATEGORIA", MARGIN_X + 110, y - 12, 7.2, WHITE, "F2");
    drawText(cmds, "TIPO", MARGIN_X + 310, y - 12, 7.2, WHITE, "F2");
    drawText(cmds, "VALOR", col.valRightX, y - 12, 7.2, WHITE, "F2", "right");
    return y - h;
  };

  const SECTION_BG = "0.935 0.925 0.955";
  const ACCENT = "0.520 0.435 0.780";

  const drawGroupHeader = (cmds, y, title, countLabel, subtotalText, subtotalColor, accentColor = ACCENT) => {
    const h = 24;
    drawRect(cmds, MARGIN_X, y - h, CONTENT_W, h, SECTION_BG, BORDER, 0.6);
    drawRect(cmds, MARGIN_X, y - h, 3.2, h, accentColor);
    const maxTitleW = CONTENT_W - 220;
    drawText(cmds, truncateText(title, maxTitleW, 9.2, true), MARGIN_X + 10, y - 15.2, 9.2, TEXT, "F2");
    if (countLabel) {
      drawText(cmds, countLabel, PAGE_W - MARGIN_X - 120, y - 15, 7.6, MUTED, "F1", "right");
    }
    if (subtotalText) {
      drawText(cmds, subtotalText, col.valRightX, y - 15.2, 8.6, subtotalColor || TEXT, "F2", "right");
    }
    return y - h;
  };

  const pages = [];
  let cmds = [];
  let y = PAGE_H;

  // Page 1 header banner
  drawRect(cmds, 0, PAGE_H - 86, PAGE_W, 86, DARK);
  drawRect(cmds, 0, PAGE_H - 90, PAGE_W, 4, GOLD);
  drawText(cmds, "Finanças", MARGIN_X, PAGE_H - 36, 22, WHITE, "F2");
  drawText(
    cmds,
    groupSame ? "Relatório de Lançamentos • Agrupado por descrição" : "Relatório de Lançamentos",
    MARGIN_X,
    PAGE_H - 54,
    11,
    "0.840 0.825 0.850",
    "F1"
  );
  drawText(cmds, period.label, MARGIN_X, PAGE_H - 72, 9.2, GOLD, "F2");
  drawText(
    cmds,
    `${transactions.length} lançamento(s)`,
    PAGE_W - MARGIN_X,
    PAGE_H - 54,
    9.5,
    "0.840 0.825 0.850",
    "F1",
    "right"
  );
  drawText(
    cmds,
    `Emitido em ${generatedStr}`,
    PAGE_W - MARGIN_X,
    PAGE_H - 72,
    8.2,
    "0.720 0.705 0.735",
    "F1",
    "right"
  );

  // KPI Summary Cards
  const cardTop = PAGE_H - 108;
  const cardH = 54;
  const cardGap = 10;
  const cardW = (CONTENT_W - cardGap * 2) / 3;

  const kpis = [
    { label: "RECEITAS NO PERÍODO", value: formatCurrency(totalIncome), color: INCOME },
    { label: "DESPESAS NO PERÍODO", value: formatCurrency(totalExpense), color: EXPENSE },
    { label: "SALDO DO PERÍODO", value: formatCurrency(balance), color: balance >= 0 ? INCOME : EXPENSE }
  ];

  kpis.forEach((kpi, idx) => {
    const cx = MARGIN_X + idx * (cardW + cardGap);
    drawRect(cmds, cx, cardTop - cardH, cardW, cardH, CARD_BG, BORDER, 0.7);
    drawRect(cmds, cx, cardTop - 3, cardW, 3, kpi.color);
    drawText(cmds, kpi.label, cx + 11, cardTop - 19, 7.2, MUTED, "F2");
    drawText(cmds, kpi.value, cx + 11, cardTop - 40, 12.5, kpi.color, "F2");
  });

  y = cardTop - cardH - 18;

  const rowH = 19.5;
  const startNewPage = (withFullTableHeader = true) => {
    pages.push(cmds);
    cmds = [];
    drawRect(cmds, 0, PAGE_H - 42, PAGE_W, 42, DARK);
    drawRect(cmds, 0, PAGE_H - 45, PAGE_W, 3, GOLD);
    drawText(
      cmds,
      groupSame ? "Finanças — Lançamentos (Agrupado)" : "Finanças — Relatório de Lançamentos",
      MARGIN_X,
      PAGE_H - 27,
      11,
      WHITE,
      "F2"
    );
    drawText(cmds, period.label, PAGE_W - MARGIN_X, PAGE_H - 27, 8.5, GOLD, "F1", "right");
    y = PAGE_H - 60;
    if (withFullTableHeader) {
      y = drawTableHeader(cmds, y);
    }
  };

  const expenseTxs = transactions.filter((t) => t.type !== "income");
  const incomeTxs = transactions.filter((t) => t.type === "income");

  const renderFlatRows = (list) => {
    list.forEach((tx, idx) => {
      if (y - rowH < BOTTOM_LIMIT) {
        startNewPage(true);
      }

      const rowBottom = y - rowH;
      if (idx % 2 === 1) {
        drawRect(cmds, MARGIN_X, rowBottom, CONTENT_W, rowH, ROW_ALT);
      }
      drawLine(cmds, MARGIN_X, rowBottom, PAGE_W - MARGIN_X, rowBottom, BORDER, 0.45);

      const isIncome = tx.type === "income";
      const textY = y - 13;
      const desc = truncateText(tx.description, col.descW, 8.3);
      const cat = truncateText(tx.category, col.catW, 8.0);
      const sign = isIncome ? "+" : "-";

      drawText(cmds, tx.dateStr, col.dateX, textY, 8.1, MUTED, "F1");
      drawText(cmds, desc, col.descX, textY, 8.3, TEXT, "F1");
      drawText(cmds, cat, col.catX, textY, 8.0, MUTED, "F1");
      drawText(cmds, isIncome ? "Receita" : "Despesa", col.typeX, textY, 7.8, isIncome ? INCOME : EXPENSE, "F2");
      drawText(cmds, `${sign}${formatCurrency(tx.amount)}`, col.valRightX, textY, 8.2, isIncome ? INCOME : EXPENSE, "F2", "right");

      y = rowBottom;
    });
  };

  if (!groupSame) {
    const sections = [
      {
        title: "Despesas",
        list: expenseTxs,
        total: totalExpense,
        sign: "-",
        color: EXPENSE
      },
      {
        title: "Receitas",
        list: incomeTxs,
        total: totalIncome,
        sign: "+",
        color: INCOME
      }
    ].filter((sec) => sec.list.length > 0);

    sections.forEach((sec, sIdx) => {
      if (sIdx > 0) y -= 14;
      if (y - (24 + 22 + rowH) < BOTTOM_LIMIT) {
        startNewPage(false);
      }
      y = drawGroupHeader(
        cmds,
        y,
        sec.title,
        `${sec.list.length} lançamento${sec.list.length === 1 ? "" : "s"}`,
        `${sec.sign}${formatCurrency(sec.total)}`,
        sec.color,
        sec.color
      );
      y = drawTableHeader(cmds, y);
      renderFlatRows(sec.list);
    });

    y -= 8;
  } else {
    const typeSections = [
      {
        title: "Despesas",
        list: expenseTxs,
        total: totalExpense,
        sign: "-",
        color: EXPENSE
      },
      {
        title: "Receitas",
        list: incomeTxs,
        total: totalIncome,
        sign: "+",
        color: INCOME
      }
    ].filter((sec) => sec.list.length > 0);

    typeSections.forEach((sec, sIdx) => {
      if (sIdx > 0) y -= 16;

      const { repeated, unique } = groupTransactionsByDescription(sec.list);
      const minFirstHeight = repeated.length > 0 ? 24 + 24 + 18 + rowH : 24 + 22 + rowH;
      if (y - minFirstHeight < BOTTOM_LIMIT) {
        startNewPage(false);
      }

      y = drawGroupHeader(
        cmds,
        y,
        sec.title,
        `${sec.list.length} lançamento${sec.list.length === 1 ? "" : "s"}`,
        `${sec.sign}${formatCurrency(sec.total)}`,
        sec.color,
        sec.color
      );
      y -= 8;

      if (repeated.length > 0) {
        repeated.forEach((group, gIdx) => {
          if (gIdx > 0) y -= 12;

          if (y - (24 + 18 + rowH) < BOTTOM_LIMIT) {
            startNewPage(false);
          }

          const subLabel = `${group.items.length} lançamentos`;
          const subSign = group.net >= 0 ? "+" : "";
          const subColor = group.net >= 0 ? INCOME : EXPENSE;
          const subValueText = `${subSign}${formatCurrency(group.net)}`;

          y = drawGroupHeader(cmds, y, group.name, subLabel, subValueText, subColor);
          y = drawGroupTableHeader(cmds, y);

          group.items.forEach((tx, idx) => {
            if (y - rowH < BOTTOM_LIMIT) {
              startNewPage(false);
              y = drawGroupHeader(cmds, y, `${group.name} (cont.)`, subLabel, subValueText, subColor);
              y = drawGroupTableHeader(cmds, y);
            }

            const rowBottom = y - rowH;
            if (idx % 2 === 1) {
              drawRect(cmds, MARGIN_X, rowBottom, CONTENT_W, rowH, ROW_ALT);
            }
            drawLine(cmds, MARGIN_X, rowBottom, PAGE_W - MARGIN_X, rowBottom, BORDER, 0.45);

            const isIncome = tx.type === "income";
            const textY = y - 13;
            const cat = truncateText(tx.category, 190, 8.2);
            const sign = isIncome ? "+" : "-";

            drawText(cmds, tx.dateStr, MARGIN_X + 10, textY, 8.3, TEXT, "F1");
            drawText(cmds, cat, MARGIN_X + 110, textY, 8.2, MUTED, "F1");
            drawText(cmds, isIncome ? "Receita" : "Despesa", MARGIN_X + 310, textY, 7.9, isIncome ? INCOME : EXPENSE, "F2");
            drawText(cmds, `${sign}${formatCurrency(tx.amount)}`, col.valRightX, textY, 8.3, isIncome ? INCOME : EXPENSE, "F2", "right");

            y = rowBottom;
          });
        });
      }

      if (unique.length > 0) {
        if (repeated.length > 0) y -= 14;
        if (y - (24 + 22 + rowH) < BOTTOM_LIMIT) {
          startNewPage(false);
        }

        const uniqueNet = unique.reduce((s, t) => s + (t.type === "income" ? t.amount : -t.amount), 0);
        const uniqueTitle =
          repeated.length > 0
            ? `${sec.title} • Outros Lançamentos (Únicos)`
            : `${sec.title} • Lançamentos`;
        y = drawGroupHeader(
          cmds,
          y,
          uniqueTitle,
          `${unique.length} lançamento${unique.length === 1 ? "" : "s"}`,
          `${uniqueNet >= 0 ? "+" : ""}${formatCurrency(uniqueNet)}`,
          uniqueNet >= 0 ? INCOME : EXPENSE
        );
        y = drawTableHeader(cmds, y);
        renderFlatRows(unique);
      }
    });

    y -= 8;
  }

  // Totals row
  if (y - 26 < BOTTOM_LIMIT) {
    startNewPage(!groupSame);
  }
  const totalBottom = y - 24;
  drawRect(cmds, MARGIN_X, totalBottom, CONTENT_W, 24, CARD_BG, BORDER, 0.7);
  drawText(
    cmds,
    `Total líquido (${transactions.length} lançamento${transactions.length === 1 ? "" : "s"})`,
    col.dateX,
    y - 15.5,
    8.5,
    TEXT,
    "F2"
  );
  drawText(
    cmds,
    formatCurrency(balance),
    col.valRightX,
    y - 15.5,
    9.2,
    balance >= 0 ? INCOME : EXPENSE,
    "F2",
    "right"
  );

  pages.push(cmds);

  // Final pages: Despesas por Categoria e Receitas por Categoria (gráficos de rosca + detalhamento)
  const renderCategoryChartPages = ({
    txType,
    headerTitle,
    cardTitle,
    totalCenterLabel,
    emptyMessage,
    accentColor
  }) => {
    const byCat = new Map();
    for (const tx of transactions) {
      if (tx.type !== txType) continue;
      const cat = String(tx.category || "Outros").trim() || "Outros";
      const cur = byCat.get(cat) || { name: cat, value: 0, count: 0 };
      cur.value += tx.amount;
      cur.count += 1;
      byCat.set(cat, cur);
    }

    const catEntries = Array.from(byCat.values()).sort((a, b) => b.value - a.value);
    const catTotal = catEntries.reduce((s, e) => s + e.value, 0);

    const startChartPage = (titleSuffix = "") => {
      const c = [];
      drawRect(c, 0, PAGE_H - 42, PAGE_W, 42, DARK);
      drawRect(c, 0, PAGE_H - 45, PAGE_W, 3, GOLD);
      drawText(
        c,
        `Finanças — ${headerTitle}${titleSuffix}`,
        MARGIN_X,
        PAGE_H - 27,
        11,
        WHITE,
        "F2"
      );
      drawText(c, period.label, PAGE_W - MARGIN_X, PAGE_H - 27, 8.5, GOLD, "F1", "right");
      return c;
    };

    let chartCmds = startChartPage();
    let cy = PAGE_H - 62;

    if (!catEntries.length || catTotal <= 0) {
      drawRect(chartCmds, MARGIN_X, cy - 86, CONTENT_W, 86, CARD_BG, BORDER, 0.7);
      drawRect(chartCmds, MARGIN_X, cy - 3, CONTENT_W, 3, accentColor);
      drawText(chartCmds, headerTitle, MARGIN_X + 16, cy - 28, 12, TEXT, "F2");
      drawText(chartCmds, emptyMessage, MARGIN_X + 16, cy - 52, 9.2, MUTED, "F1");
      pages.push(chartCmds);
      return;
    }

    const chartBoxH = 264;
    const chartBoxBottom = cy - chartBoxH;
    drawRect(chartCmds, MARGIN_X, chartBoxBottom, CONTENT_W, chartBoxH, CARD_BG, BORDER, 0.7);
    drawRect(chartCmds, MARGIN_X, cy - 3, CONTENT_W, 3, accentColor);
    drawText(chartCmds, cardTitle, MARGIN_X + 16, cy - 24, 11.5, TEXT, "F2");
    drawText(
      chartCmds,
      `${catEntries.length} categoria(s) • Total: ${formatCurrency(catTotal)}`,
      PAGE_W - MARGIN_X - 16,
      cy - 24,
      8.5,
      MUTED,
      "F1",
      "right"
    );

    const donutCx = MARGIN_X + 124;
    const donutCy = chartBoxBottom + 116;
    const outerR = 84;
    const innerR = 52;

    // PDF angles go counter-clockwise; negative sweep keeps clockwise order starting at 12h (PI/2)
    let angle = Math.PI / 2;
    catEntries.forEach((item, idx) => {
      const sliceSpan = (item.value / catTotal) * Math.PI * 2;
      const colorRGB = hexToPdfRGB(PALETTE[idx % PALETTE.length]);
      if (sliceSpan >= Math.PI * 2 - 0.001) {
        drawFilledCircle(chartCmds, donutCx, donutCy, outerR, colorRGB);
      } else {
        drawDonutSector(
          chartCmds,
          donutCx,
          donutCy,
          outerR,
          angle,
          angle - sliceSpan,
          colorRGB,
          catEntries.length > 1 ? CARD_BG : null,
          1.4
        );
      }
      angle -= sliceSpan;
    });

    drawFilledCircle(chartCmds, donutCx, donutCy, innerR, CARD_BG);
    drawText(chartCmds, totalCenterLabel, donutCx, donutCy + 8, 6.8, MUTED, "F2", "center");
    drawText(
      chartCmds,
      truncateText(formatCurrency(catTotal), innerR * 1.8, 10.5, true),
      donutCx,
      donutCy - 9,
      10.5,
      accentColor,
      "F2",
      "center"
    );

    // Legend on the right of the donut
    const legX = MARGIN_X + 240;
    const legRight = PAGE_W - MARGIN_X - 16;
    const maxLegendRows = 10;
    const visibleLegend = catEntries.slice(0, maxLegendRows);
    let ly = cy - 52;

    visibleLegend.forEach((item, idx) => {
      const colorRGB = hexToPdfRGB(PALETTE[idx % PALETTE.length]);
      const pct = ((item.value / catTotal) * 100).toFixed(1);
      drawRect(chartCmds, legX, ly - 8, 8, 8, colorRGB);
      drawText(
        chartCmds,
        truncateText(`${item.name} (${pct}%)`, 155, 8.2),
        legX + 14,
        ly - 7,
        8.2,
        TEXT,
        "F1"
      );
      drawText(
        chartCmds,
        formatCurrency(item.value),
        legRight,
        ly - 7,
        8.2,
        TEXT,
        "F2",
        "right"
      );
      ly -= 19;
    });

    if (catEntries.length > maxLegendRows) {
      drawText(
        chartCmds,
        `+ ${catEntries.length - maxLegendRows} outra(s) categoria(s) listada(s) abaixo`,
        legX,
        ly - 4,
        7.5,
        MUTED,
        "F1"
      );
    }

    // Detailed bar breakdown below the chart card
    cy = chartBoxBottom - 20;
    const drawCatBreakdownHeader = () => {
      drawRect(chartCmds, MARGIN_X, cy - 22, CONTENT_W, 22, DARK_ALT);
      drawText(chartCmds, "CATEGORIA", MARGIN_X + 10, cy - 14.5, 7.6, WHITE, "F2");
      drawText(chartCmds, "PARTICIPAÇÃO", MARGIN_X + 220, cy - 14.5, 7.6, WHITE, "F2");
      drawText(chartCmds, "QTD", PAGE_W - MARGIN_X - 118, cy - 14.5, 7.6, WHITE, "F2", "right");
      drawText(chartCmds, "TOTAL", col.valRightX, cy - 14.5, 7.6, WHITE, "F2", "right");
      cy -= 22;
    };

    drawCatBreakdownHeader();

    const barRowH = 22;
    const barMaxW = 148;
    const barX = MARGIN_X + 220;

    catEntries.forEach((item, idx) => {
      if (cy - barRowH < BOTTOM_LIMIT) {
        pages.push(chartCmds);
        chartCmds = startChartPage(" (cont.)");
        cy = PAGE_H - 62;
        drawCatBreakdownHeader();
      }

      const rowBottom = cy - barRowH;
      if (idx % 2 === 1) {
        drawRect(chartCmds, MARGIN_X, rowBottom, CONTENT_W, barRowH, ROW_ALT);
      }
      drawLine(chartCmds, MARGIN_X, rowBottom, PAGE_W - MARGIN_X, rowBottom, BORDER, 0.45);

      const colorRGB = hexToPdfRGB(PALETTE[idx % PALETTE.length]);
      const ratio = catTotal > 0 ? item.value / catTotal : 0;
      const pctStr = `${(ratio * 100).toFixed(1)}%`;
      const fillW = Math.max(2, ratio * barMaxW);

      drawRect(chartCmds, MARGIN_X + 10, cy - 14.5, 7, 7, colorRGB);
      drawText(
        chartCmds,
        truncateText(item.name, 190, 8.3),
        MARGIN_X + 22,
        cy - 14,
        8.3,
        TEXT,
        "F1"
      );

      // Horizontal percentage bar
      drawRect(chartCmds, barX, cy - 14, barMaxW, 6.5, CARD_BG, BORDER, 0.4);
      drawRect(chartCmds, barX, cy - 14, fillW, 6.5, colorRGB);
      drawText(chartCmds, pctStr, barX + barMaxW + 8, cy - 14, 7.8, MUTED, "F2");

      drawText(
        chartCmds,
        String(item.count),
        PAGE_W - MARGIN_X - 118,
        cy - 14,
        8.0,
        MUTED,
        "F1",
        "right"
      );
      drawText(
        chartCmds,
        formatCurrency(item.value),
        col.valRightX,
        cy - 14,
        8.3,
        accentColor,
        "F2",
        "right"
      );

      cy = rowBottom;
    });

    pages.push(chartCmds);
  };

  renderCategoryChartPages({
    txType: "expense",
    headerTitle: "Despesas por Categoria",
    cardTitle: "Distribuição de Despesas por Categoria",
    totalCenterLabel: "TOTAL DESPESAS",
    emptyMessage: "Nenhuma despesa registrada no período selecionado.",
    accentColor: EXPENSE
  });

  renderCategoryChartPages({
    txType: "income",
    headerTitle: "Receitas por Categoria",
    cardTitle: "Distribuição de Receitas por Categoria",
    totalCenterLabel: "TOTAL RECEITAS",
    emptyMessage: "Nenhuma receita registrada no período selecionado.",
    accentColor: INCOME
  });

  // Add footer with page numbers to every page
  const totalPages = pages.length;
  const pageStreams = pages.map((pageCmds, i) => {
    drawLine(pageCmds, MARGIN_X, FOOTER_Y + 14, PAGE_W - MARGIN_X, FOOTER_Y + 14, BORDER, 0.5);
    drawText(pageCmds, `Finanças • Gerado em ${generatedStr}`, MARGIN_X, FOOTER_Y + 2, 7.5, MUTED, "F1");
    drawText(
      pageCmds,
      `Página ${i + 1} de ${totalPages}`,
      PAGE_W - MARGIN_X,
      FOOTER_Y + 2,
      7.5,
      MUTED,
      "F1",
      "right"
    );
    return pageCmds.join("\n");
  });

  const pdfBytes = buildPdfBytes(pageStreams);
  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const suffix = groupSame ? "_agrupado" : "";
  a.download = `financas_lancamentos_${period.fileSlug}${suffix}_${timestampForFilename()}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
