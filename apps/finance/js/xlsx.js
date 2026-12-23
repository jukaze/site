import { PALETTE } from "./constants.js";
import { els } from "./dom.js";
import {
  getCardById,
  isPurchaseActiveInCurrentMonth,
  isPurchaseFuture,
  isPurchaseLaunchedThisMonth,
  remainingInstallmentsCount,
  remainingTotalValue,
  state
} from "./state.js";
import {
  formatDateBR,
  monthLabel,
  normalizeStr,
  parseDateYMD,
  timestampForFilename
} from "./utils.js";

/* =====================================================================
 * XML & ZIP (STORE + CRC-32) helpers — zero external dependencies
 * ===================================================================== */
const utf8Encoder = new TextEncoder();

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBytes(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    Math.floor(now.getSeconds() / 2);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = utf8Encoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === "string" ? utf8Encoder.encode(entry.content) : entry.content;
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, dataBytes);

    // Central directory header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    centralParts.push(cdh);
    offset += lfh.length + size;
  }

  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

function xmlEscape(val) {
  return String(val ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(colIdx1) {
  let n = colIdx1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function cellRef(colIdx1, rowIdx1) {
  return `${colLetter(colIdx1)}${rowIdx1}`;
}

function dateToExcelSerial(isoDate) {
  if (!isoDate) return null;
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const epoch = Date.UTC(1899, 11, 30);
  return (utc - epoch) / 86400000;
}

function hexNoHash(hex) {
  return String(hex || "#856FC7").replace("#", "").toUpperCase();
}

function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/* =====================================================================
 * Cell builders (inlineStr avoids sharedStrings index bugs)
 * ===================================================================== */
function cStr(col, row, value, style = 0) {
  const s = style ? ` s="${style}"` : "";
  return `<c r="${cellRef(col, row)}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(
    value
  )}</t></is></c>`;
}

function cNum(col, row, value, style = 0) {
  const s = style ? ` s="${style}"` : "";
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `<c r="${cellRef(col, row)}"${s}><v>${num}</v></c>`;
}

function cFormula(col, row, formula, cachedValue, style = 0) {
  const s = style ? ` s="${style}"` : "";
  const num = Number.isFinite(Number(cachedValue)) ? Number(cachedValue) : 0;
  return `<c r="${cellRef(col, row)}"${s}><f>${xmlEscape(formula)}</f><v>${num}</v></c>`;
}

function cEmpty(col, row, style = 0) {
  const s = style ? ` s="${style}"` : "";
  return `<c r="${cellRef(col, row)}"${s}/>`;
}

function cDate(col, row, isoDate, fallbackDisplay, style = 0) {
  const serial = dateToExcelSerial(isoDate);
  if (serial !== null) return cNum(col, row, serial, style);
  return cStr(col, row, fallbackDisplay || formatDateBR(isoDate) || "-", style);
}

function rowXml(rowIdx, cells, height = null, custom = true) {
  const ht = height !== null ? ` ht="${height}"${custom ? ' customHeight="1"' : ""}` : "";
  return `<row r="${rowIdx}"${ht}>${cells.join("")}</row>`;
}

/* =====================================================================
 * Stylesheet — mirrors js/pdf.js Monokai-inspired light report palette
 * ===================================================================== */
const S = {
  DEFAULT: 0,
  BANNER: 1, // Dark banner #2D2A2E, white bold 15pt
  BANNER_SUB: 2, // Dark banner #2D2A2E, muted-light #D1CED4 9.5pt
  KPI_LABEL: 3, // Card bg #F6F5F8, muted bold 8.5pt, top+sides border
  KPI_INCOME: 4, // Card bg, green bold 12pt, currency
  KPI_EXPENSE: 5, // Card bg, red bold 12pt, currency
  KPI_BALANCE_POS: 6, // Card bg, green bold 12pt, currency
  KPI_BALANCE_NEG: 7, // Card bg, red bold 12pt, currency
  KPI_COUNT: 8, // Card bg, dark bold 12pt, integer
  KPI_WARNING: 9, // Card bg, amber bold 12pt, currency
  KPI_CYAN: 10, // Card bg, cyan bold 12pt, currency
  TH_LEFT: 11, // Dark alt #38353A, white bold 9pt, left
  TH_CENTER: 12, // Dark alt #38353A, white bold 9pt, center
  TH_RIGHT: 13, // Dark alt #38353A, white bold 9pt, right
  DATA_TEXT: 14, // White bg, thin bottom border, left
  DATA_TEXT_ALT: 15, // Row alt #F9F8FA, left
  DATA_DATE: 16, // White bg, dd/mm/yyyy center
  DATA_DATE_ALT: 17, // Row alt, dd/mm/yyyy center
  DATA_CENTER: 18, // White bg, center
  DATA_CENTER_ALT: 19, // Row alt, center
  DATA_CAT: 20, // White bg, muted left
  DATA_CAT_ALT: 21, // Row alt, muted left
  DATA_INC_TAG: 22, // White bg, green bold center
  DATA_INC_TAG_ALT: 23, // Row alt, green bold center
  DATA_EXP_TAG: 24, // White bg, red bold center
  DATA_EXP_TAG_ALT: 25, // Row alt, red bold center
  DATA_INC_VAL: 26, // White bg, green bold currency right
  DATA_INC_VAL_ALT: 27, // Row alt, green bold currency right
  DATA_EXP_VAL: 28, // White bg, red bold currency right
  DATA_EXP_VAL_ALT: 29, // Row alt, red bold currency right
  DATA_VAL: 30, // White bg, dark currency right
  DATA_VAL_ALT: 31, // Row alt, dark currency right
  DATA_PCT: 32, // White bg, 0.0% right
  DATA_PCT_ALT: 33, // Row alt, 0.0% right
  DATA_WARN_TAG: 34, // White bg, amber bold center
  DATA_WARN_TAG_ALT: 35, // Row alt, amber bold center
  TOTAL_LABEL: 36, // Section bg #EEECF4, purple-accent top border, bold left
  TOTAL_VAL_POS: 37, // Section bg, green bold currency right
  TOTAL_VAL_NEG: 38, // Section bg, red bold currency right
  TOTAL_VAL_NEUTRAL: 39, // Section bg, dark bold currency right
  TOTAL_INT: 40, // Section bg, dark bold integer center
  EMPTY_MSG: 41, // Card bg, muted italic left
  SECTION_SUB: 42 // Section bg #EEECF4, bold #262529 left
};

function buildStylesXml(currencySymbol) {
  const sym = String(currencySymbol || "R$ ").trim();
  const currFmt = xmlEscape(`"${sym} "#,##0.00;-"${sym} "#,##0.00;"${sym} "0.00`);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="${currFmt}"/>
    <numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>
    <numFmt numFmtId="166" formatCode="0.0%"/>
  </numFmts>
  <fonts count="12">
    <font><sz val="10"/><color rgb="FF262529"/><name val="Calibri"/></font>
    <font><b/><sz val="15"/><color rgb="FFFFD866"/><name val="Calibri"/></font>
    <font><sz val="9.5"/><color rgb="FFD6D3DB"/><name val="Calibri"/></font>
    <font><b/><sz val="8"/><color rgb="FF6E6A73"/><name val="Calibri"/></font>
    <font><b/><sz val="12"/><color rgb="FF268A47"/><name val="Calibri"/></font>
    <font><b/><sz val="12"/><color rgb="FFC92A4B"/><name val="Calibri"/></font>
    <font><b/><sz val="12"/><color rgb="FF262529"/><name val="Calibri"/></font>
    <font><b/><sz val="12"/><color rgb="FFC85E24"/><name val="Calibri"/></font>
    <font><b/><sz val="12"/><color rgb="FF0E8A9C"/><name val="Calibri"/></font>
    <font><b/><sz val="9"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="9.5"/><color rgb="FF268A47"/><name val="Calibri"/></font>
    <font><b/><sz val="9.5"/><color rgb="FFC92A4B"/><name val="Calibri"/></font>
  </fonts>
  <fills count="7">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF2D2A2E"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF38353A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF6F5F8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF9F8FA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEECF4"/></patternFill></fill>
  </fills>
  <borders count="6">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left/><right/><top/><bottom style="medium"><color rgb="FFFFD866"/></bottom><diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FFDEDBE2"/></left>
      <right style="thin"><color rgb="FFDEDBE2"/></right>
      <top style="thin"><color rgb="FFDEDBE2"/></top>
      <bottom/>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FFDEDBE2"/></left>
      <right style="thin"><color rgb="FFDEDBE2"/></right>
      <top/>
      <bottom style="thin"><color rgb="FFDEDBE2"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/><right/><top/><bottom style="thin"><color rgb="FFE6E3EA"/></bottom><diagonal/>
    </border>
    <border>
      <left/><right/>
      <top style="medium"><color rgb="FF856FC7"/></top>
      <bottom style="thin"><color rgb="FFDEDBE2"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="43">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="4" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="5" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="4" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="5" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="3" fontId="6" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="7" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="8" fillId="4" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="9" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="9" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="9" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="4" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="4" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1" wrapText="1"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="4" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="5" borderId="4" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="4" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="4" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="4" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="4" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="10" fillId="0" borderId="4" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="10" fillId="5" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="11" fillId="0" borderId="4" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="11" fillId="5" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="10" fillId="0" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="10" fillId="5" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="11" fillId="0" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="11" fillId="5" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="4" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="5" borderId="4" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="4" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="166" fontId="0" fillId="5" borderId="4" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="4" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="5" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="6" borderId="5" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="10" fillId="6" borderId="5" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="11" fillId="6" borderId="5" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="6" fillId="6" borderId="5" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>
    <xf numFmtId="3" fontId="6" fillId="6" borderId="5" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="9" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

/* =====================================================================
 * Worksheet XML builder
 * ===================================================================== */
function buildWorksheetXml({
  rows,
  colWidths,
  merges = [],
  showGridLines = false,
  hasDrawing = false,
  landscape = true
}) {
  const colsXml = colWidths
    .map(
      (w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
    )
    .join("");
  const mergesXml = merges.length
    ? `<mergeCells count="${merges.length}">${merges
        .map((m) => `<mergeCell ref="${m}"/>`)
        .join("")}</mergeCells>`
    : "";
  const drawingXml = hasDrawing ? `<drawing r:id="rId1"/>` : "";
  const orientation = landscape ? "landscape" : "portrait";

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews>
    <sheetView workbookViewId="0" showGridLines="${showGridLines ? "1" : "0"}"/>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  <cols>${colsXml}</cols>
  <sheetData>${rows.join("")}</sheetData>
  ${mergesXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
  <pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="0"/>
  ${drawingXml}
</worksheet>`;
}

/* =====================================================================
 * OOXML Native Charts XML (Doughnut + Clustered Column)
 * ===================================================================== */
function chartTitleXml(text) {
  return `<c:title>
    <c:tx>
      <c:rich>
        <a:bodyPr/>
        <a:lstStyle/>
        <a:p>
          <a:pPr><a:defRPr sz="1150" b="1"><a:solidFill><a:srgbClr val="262529"/></a:solidFill></a:defRPr></a:pPr>
          <a:r>
            <a:rPr lang="pt-BR" sz="1150" b="1"><a:solidFill><a:srgbClr val="262529"/></a:solidFill></a:rPr>
            <a:t>${xmlEscape(text)}</a:t>
          </a:r>
        </a:p>
      </c:rich>
    </c:tx>
    <c:overlay val="0"/>
  </c:title>`;
}

function buildDoughnutChartXml({
  title,
  sheetRef,
  catRange,
  valRange,
  entries,
  numFmtCode
}) {
  const safeEntries = entries.length ? entries : [{ name: "Sem dados", value: 0 }];
  const ptCount = safeEntries.length;

  const dPts = safeEntries
    .map((item, idx) => {
      const color = hexNoHash(entries.length ? PALETTE[idx % PALETTE.length] : "#D8D4DF");
      return `<c:dPt>
        <c:idx val="${idx}"/>
        <c:bubble3D val="0"/>
        <c:spPr>
          <a:solidFill><a:srgbClr val="${color}"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln>
        </c:spPr>
      </c:dPt>`;
    })
    .join("");

  const strPts = safeEntries
    .map((item, idx) => `<c:pt idx="${idx}"><c:v>${xmlEscape(item.name)}</c:v></c:pt>`)
    .join("");

  const numPts = safeEntries
    .map((item, idx) => `<c:pt idx="${idx}"><c:v>${roundMoney(item.value)}</c:v></c:pt>`)
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:lang val="pt-BR"/>
  <c:roundedCorners val="1"/>
  <c:chart>
    ${chartTitleXml(title)}
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:doughnutChart>
        <c:varyColors val="1"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          ${dPts}
          <c:dLbls>
            <c:showLegendKey val="0"/>
            <c:showVal val="0"/>
            <c:showCatName val="0"/>
            <c:showSerName val="0"/>
            <c:showPercent val="1"/>
            <c:showLeaderLines val="1"/>
          </c:dLbls>
          <c:cat>
            <c:strRef>
              <c:f>${sheetRef}!${catRange}</c:f>
              <c:strCache>
                <c:ptCount val="${ptCount}"/>
                ${strPts}
              </c:strCache>
            </c:strRef>
          </c:cat>
          <c:val>
            <c:numRef>
              <c:f>${sheetRef}!${valRange}</c:f>
              <c:numCache>
                <c:formatCode>${numFmtCode}</c:formatCode>
                <c:ptCount val="${ptCount}"/>
                ${numPts}
              </c:numCache>
            </c:numRef>
          </c:val>
        </c:ser>
        <c:firstSliceAng val="0"/>
        <c:holeSize val="56"/>
      </c:doughnutChart>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="r"/>
      <c:overlay val="0"/>
      <c:txPr>
        <a:bodyPr/>
        <a:lstStyle/>
        <a:p><a:pPr><a:defRPr sz="850"><a:solidFill><a:srgbClr val="262529"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="pt-BR"/></a:p>
      </c:txPr>
    </c:legend>
    <c:plotVisOnly val="0"/>
    <c:dispBlanksAs val="zero"/>
  </c:chart>
  <c:spPr>
    <a:solidFill><a:srgbClr val="F6F5F8"/></a:solidFill>
    <a:ln w="9525"><a:solidFill><a:srgbClr val="DEDBE2"/></a:solidFill></a:ln>
  </c:spPr>
</c:chartSpace>`;
}

function buildMonthlyBarChartXml({
  title,
  sheetRef,
  catRange,
  incHeaderRef,
  incValRange,
  expHeaderRef,
  expValRange,
  buckets,
  numFmtCode
}) {
  const safeBuckets = buckets.length ? buckets : [{ label: "Sem dados", income: 0, expense: 0 }];
  const ptCount = safeBuckets.length;

  const strPts = safeBuckets
    .map((b, idx) => `<c:pt idx="${idx}"><c:v>${xmlEscape(b.label)}</c:v></c:pt>`)
    .join("");
  const incPts = safeBuckets
    .map((b, idx) => `<c:pt idx="${idx}"><c:v>${roundMoney(b.income)}</c:v></c:pt>`)
    .join("");
  const expPts = safeBuckets
    .map((b, idx) => `<c:pt idx="${idx}"><c:v>${roundMoney(b.expense)}</c:v></c:pt>`)
    .join("");

  const catAxisId = 1001;
  const valAxisId = 1002;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:lang val="pt-BR"/>
  <c:roundedCorners val="1"/>
  <c:chart>
    ${chartTitleXml(title)}
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:barChart>
        <c:barDir val="col"/>
        <c:grouping val="clustered"/>
        <c:varyColors val="0"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          <c:tx>
            <c:strRef>
              <c:f>${sheetRef}!${incHeaderRef}</c:f>
              <c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Receitas</c:v></c:pt></c:strCache>
            </c:strRef>
          </c:tx>
          <c:spPr>
            <a:solidFill><a:srgbClr val="268A47"/></a:solidFill>
            <a:ln><a:noFill/></a:ln>
          </c:spPr>
          <c:invertIfNegative val="0"/>
          <c:cat>
            <c:strRef>
              <c:f>${sheetRef}!${catRange}</c:f>
              <c:strCache>
                <c:ptCount val="${ptCount}"/>
                ${strPts}
              </c:strCache>
            </c:strRef>
          </c:cat>
          <c:val>
            <c:numRef>
              <c:f>${sheetRef}!${incValRange}</c:f>
              <c:numCache>
                <c:formatCode>${numFmtCode}</c:formatCode>
                <c:ptCount val="${ptCount}"/>
                ${incPts}
              </c:numCache>
            </c:numRef>
          </c:val>
        </c:ser>
        <c:ser>
          <c:idx val="1"/>
          <c:order val="1"/>
          <c:tx>
            <c:strRef>
              <c:f>${sheetRef}!${expHeaderRef}</c:f>
              <c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Despesas</c:v></c:pt></c:strCache>
            </c:strRef>
          </c:tx>
          <c:spPr>
            <a:solidFill><a:srgbClr val="C92A4B"/></a:solidFill>
            <a:ln><a:noFill/></a:ln>
          </c:spPr>
          <c:invertIfNegative val="0"/>
          <c:cat>
            <c:strRef>
              <c:f>${sheetRef}!${catRange}</c:f>
              <c:strCache>
                <c:ptCount val="${ptCount}"/>
                ${strPts}
              </c:strCache>
            </c:strRef>
          </c:cat>
          <c:val>
            <c:numRef>
              <c:f>${sheetRef}!${expValRange}</c:f>
              <c:numCache>
                <c:formatCode>${numFmtCode}</c:formatCode>
                <c:ptCount val="${ptCount}"/>
                ${expPts}
              </c:numCache>
            </c:numRef>
          </c:val>
        </c:ser>
        <c:gapWidth val="120"/>
        <c:overlap val="-15"/>
        <c:axId val="${catAxisId}"/>
        <c:axId val="${valAxisId}"/>
      </c:barChart>
      <c:catAx>
        <c:axId val="${catAxisId}"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="b"/>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:txPr>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p><a:pPr><a:defRPr sz="850"><a:solidFill><a:srgbClr val="6E6A73"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="pt-BR"/></a:p>
        </c:txPr>
        <c:crossAx val="${valAxisId}"/>
        <c:crosses val="autoZero"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="${valAxisId}"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="l"/>
        <c:majorGridlines>
          <c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="DEDBE2"/></a:solidFill></a:ln></c:spPr>
        </c:majorGridlines>
        <c:numFmt formatCode="${numFmtCode}" sourceLinked="0"/>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:txPr>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p><a:pPr><a:defRPr sz="800"><a:solidFill><a:srgbClr val="6E6A73"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="pt-BR"/></a:p>
        </c:txPr>
        <c:crossAx val="${catAxisId}"/>
        <c:crosses val="autoZero"/>
        <c:crossBetween val="between"/>
      </c:valAx>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="b"/>
      <c:overlay val="0"/>
      <c:txPr>
        <a:bodyPr/>
        <a:lstStyle/>
        <a:p><a:pPr><a:defRPr sz="850"><a:solidFill><a:srgbClr val="262529"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="pt-BR"/></a:p>
      </c:txPr>
    </c:legend>
    <c:plotVisOnly val="0"/>
    <c:dispBlanksAs val="zero"/>
  </c:chart>
  <c:spPr>
    <a:solidFill><a:srgbClr val="F6F5F8"/></a:solidFill>
    <a:ln w="9525"><a:solidFill><a:srgbClr val="DEDBE2"/></a:solidFill></a:ln>
  </c:spPr>
</c:chartSpace>`;
}

function buildDrawingXml(anchors) {
  const frames = anchors
    .map(
      (a, idx) => `<xdr:twoCellAnchor>
    <xdr:from>
      <xdr:col>${a.fromCol}</xdr:col>
      <xdr:colOff>0</xdr:colOff>
      <xdr:row>${a.fromRow}</xdr:row>
      <xdr:rowOff>0</xdr:rowOff>
    </xdr:from>
    <xdr:to>
      <xdr:col>${a.toCol}</xdr:col>
      <xdr:colOff>0</xdr:colOff>
      <xdr:row>${a.toRow}</xdr:row>
      <xdr:rowOff>0</xdr:rowOff>
    </xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr>
        <xdr:cNvPr id="${idx + 2}" name="${xmlEscape(a.name)}"/>
        <xdr:cNvGraphicFramePr/>
      </xdr:nvGraphicFramePr>
      <xdr:xfrm>
        <a:off x="0" y="0"/>
        <a:ext cx="0" cy="0"/>
      </xdr:xfrm>
      <a:graphic>
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
          <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${idx + 1}"/>
        </a:graphicData>
      </a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>`
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  ${frames}
</xdr:wsDr>`;
}

/* =====================================================================
 * Sheet Data Builders
 * ===================================================================== */
function aggregateByCategory(txs, type) {
  const map = new Map();
  for (const t of txs) {
    if (t.type !== type) continue;
    const cat = String(t.category || "Sem categoria").trim() || "Sem categoria";
    map.set(cat, (map.get(cat) || 0) + (Number(t.amount) || 0));
  }
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value: roundMoney(value) }))
    .filter((e) => e.value > 0)
    .sort((a, b) => b.value - a.value);
}

function aggregateByMonth(txs) {
  const map = new Map();
  for (const t of txs) {
    const key = t.monthKey || (t.isoDate ? String(t.isoDate).slice(0, 7) : "");
    if (!key) continue;
    if (!map.has(key)) map.set(key, { key, income: 0, expense: 0 });
    const entry = map.get(key);
    if (t.type === "income") entry.income += Number(t.amount) || 0;
    else entry.expense += Number(t.amount) || 0;
  }
  return Array.from(map.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((b) => ({
      label: monthLabel(b.key),
      income: roundMoney(b.income),
      expense: roundMoney(b.expense)
    }));
}

function buildGeneratedTimestamp() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

function buildMovimentacoesSheet(transactions, subtitleExtra) {
  const sorted = [...transactions].sort((a, b) => {
    const ta = a.isoDate ? parseDateYMD(a.isoDate)?.getTime() || 0 : 0;
    const tb = b.isoDate ? parseDateYMD(b.isoDate)?.getTime() || 0 : 0;
    if (tb !== ta) return tb - ta;
    return normalizeStr(a.description).localeCompare(normalizeStr(b.description));
  });

  let totalIncome = 0;
  let totalExpense = 0;
  sorted.forEach((t) => {
    if (t.type === "income") totalIncome += Number(t.amount) || 0;
    else totalExpense += Number(t.amount) || 0;
  });
  totalIncome = roundMoney(totalIncome);
  totalExpense = roundMoney(totalExpense);
  const balance = roundMoney(totalIncome - totalExpense);

  const rows = [];
  const merges = ["A1:E1", "A2:E2", "D4:E4", "D5:E5"];

  rows.push(
    rowXml(
      1,
      [
        cStr(1, 1, "FINANÇAS • MOVIMENTAÇÕES", S.BANNER),
        cEmpty(2, 1, S.BANNER),
        cEmpty(3, 1, S.BANNER),
        cEmpty(4, 1, S.BANNER),
        cEmpty(5, 1, S.BANNER)
      ],
      30
    )
  );
  rows.push(
    rowXml(
      2,
      [
        cStr(
          1,
          2,
          `${subtitleExtra}  •  Gerado em ${buildGeneratedTimestamp()}`,
          S.BANNER_SUB
        ),
        cEmpty(2, 2, S.BANNER_SUB),
        cEmpty(3, 2, S.BANNER_SUB),
        cEmpty(4, 2, S.BANNER_SUB),
        cEmpty(5, 2, S.BANNER_SUB)
      ],
      20
    )
  );
  rows.push(rowXml(3, [], 10));

  // KPI cards (Row 4 labels, Row 5 values)
  rows.push(
    rowXml(
      4,
      [
        cStr(1, 4, "RECEITAS TOTAIS", S.KPI_LABEL),
        cStr(2, 4, "DESPESAS TOTAIS", S.KPI_LABEL),
        cStr(3, 4, "SALDO LÍQUIDO", S.KPI_LABEL),
        cStr(4, 4, "LANÇAMENTOS", S.KPI_LABEL),
        cEmpty(5, 4, S.KPI_LABEL)
      ],
      17
    )
  );
  rows.push(
    rowXml(
      5,
      [
        cNum(1, 5, totalIncome, S.KPI_INCOME),
        cNum(2, 5, totalExpense, S.KPI_EXPENSE),
        cNum(3, 5, balance, balance >= 0 ? S.KPI_BALANCE_POS : S.KPI_BALANCE_NEG),
        cNum(4, 5, sorted.length, S.KPI_COUNT),
        cEmpty(5, 5, S.KPI_COUNT)
      ],
      26
    )
  );
  rows.push(rowXml(6, [], 12));

  // Table header
  rows.push(
    rowXml(
      7,
      [
        cStr(1, 7, "DATA", S.TH_CENTER),
        cStr(2, 7, "DESCRIÇÃO", S.TH_LEFT),
        cStr(3, 7, "CATEGORIA", S.TH_LEFT),
        cStr(4, 7, "TIPO", S.TH_CENTER),
        cStr(5, 7, "VALOR", S.TH_RIGHT)
      ],
      22
    )
  );

  if (!sorted.length) {
    merges.push("A8:E8");
    rows.push(
      rowXml(
        8,
        [
          cStr(1, 8, "Nenhuma movimentação encontrada para o período selecionado.", S.EMPTY_MSG),
          cEmpty(2, 8, S.EMPTY_MSG),
          cEmpty(3, 8, S.EMPTY_MSG),
          cEmpty(4, 8, S.EMPTY_MSG),
          cEmpty(5, 8, S.EMPTY_MSG)
        ],
        28
      )
    );
  } else {
    sorted.forEach((t, idx) => {
      const r = 8 + idx;
      const alt = idx % 2 === 1;
      const isInc = t.type === "income";
      const val = roundMoney(t.amount);
      rows.push(
        rowXml(
          r,
          [
            cDate(1, r, t.isoDate, t.dateText, alt ? S.DATA_DATE_ALT : S.DATA_DATE),
            cStr(2, r, t.description, alt ? S.DATA_TEXT_ALT : S.DATA_TEXT),
            cStr(3, r, t.category || "Sem categoria", alt ? S.DATA_CAT_ALT : S.DATA_CAT),
            cStr(
              4,
              r,
              isInc ? "Receita" : "Despesa",
              isInc
                ? alt ? S.DATA_INC_TAG_ALT : S.DATA_INC_TAG
                : alt ? S.DATA_EXP_TAG_ALT : S.DATA_EXP_TAG
            ),
            cNum(
              5,
              r,
              isInc ? val : -val,
              isInc
                ? alt ? S.DATA_INC_VAL_ALT : S.DATA_INC_VAL
                : alt ? S.DATA_EXP_VAL_ALT : S.DATA_EXP_VAL
            )
          ],
          19
        )
      );
    });

    const lastDataRow = 7 + sorted.length;
    const totalRow = lastDataRow + 1;
    merges.push(`A${totalRow}:C${totalRow}`);
    rows.push(
      rowXml(
        totalRow,
        [
          cStr(1, totalRow, "SALDO DO PERÍODO (RECEITAS - DESPESAS)", S.TOTAL_LABEL),
          cEmpty(2, totalRow, S.TOTAL_LABEL),
          cEmpty(3, totalRow, S.TOTAL_LABEL),
          cFormula(4, totalRow, `COUNTA(B8:B${lastDataRow})`, sorted.length, S.TOTAL_INT),
          cFormula(
            5,
            totalRow,
            `SUM(E8:E${lastDataRow})`,
            balance,
            balance >= 0 ? S.TOTAL_VAL_POS : S.TOTAL_VAL_NEG
          )
        ],
        22
      )
    );
  }

  // Columns A-E (table), F (gap), G-N (reserved space for the 3 stacked charts)
  const colWidths = [16, 36, 22, 13, 18, 3, 12, 12, 12, 12, 12, 12, 12, 12];

  return {
    name: "Movimentações",
    xml: buildWorksheetXml({
      rows,
      colWidths,
      merges,
      showGridLines: false,
      hasDrawing: true,
      landscape: true
    }),
    expenseCats: aggregateByCategory(sorted, "expense"),
    incomeCats: aggregateByCategory(sorted, "income"),
    monthlyBuckets: aggregateByMonth(sorted)
  };
}

function buildCreditSheet() {
  const activeItems = state.creditPurchases.filter((p) => isPurchaseActiveInCurrentMonth(p));
  const currentTotal = roundMoney(activeItems.reduce((s, p) => s + p.installmentValue, 0));
  const futureTotal = roundMoney(
    state.creditPurchases
      .filter((p) => !p.finished)
      .reduce((s, p) => s + remainingTotalValue(p), 0)
  );

  const rows = [];
  const merges = ["A1:H1", "A2:H2", "A4:B4", "A5:B5", "C4:D4", "C5:D5", "E4:F4", "E5:F5", "G4:H4", "G5:H5"];

  rows.push(
    rowXml(
      1,
      [
        cStr(1, 1, "FINANÇAS • CARTÃO DE CRÉDITO", S.BANNER),
        ...Array.from({ length: 7 }, (_, i) => cEmpty(i + 2, 1, S.BANNER))
      ],
      30
    )
  );
  rows.push(
    rowXml(
      2,
      [
        cStr(
          1,
          2,
          `Faturas, compras parceladas e saldo restante  •  Gerado em ${buildGeneratedTimestamp()}`,
          S.BANNER_SUB
        ),
        ...Array.from({ length: 7 }, (_, i) => cEmpty(i + 2, 2, S.BANNER_SUB))
      ],
      20
    )
  );
  rows.push(rowXml(3, [], 10));

  rows.push(
    rowXml(
      4,
      [
        cStr(1, 4, "FATURA ATUAL (ATIVAS)", S.KPI_LABEL),
        cEmpty(2, 4, S.KPI_LABEL),
        cStr(3, 4, "TOTAL RESTANTE", S.KPI_LABEL),
        cEmpty(4, 4, S.KPI_LABEL),
        cStr(5, 4, "CARTÕES CADASTRADOS", S.KPI_LABEL),
        cEmpty(6, 4, S.KPI_LABEL),
        cStr(7, 4, "COMPRAS REGISTRADAS", S.KPI_LABEL),
        cEmpty(8, 4, S.KPI_LABEL)
      ],
      17
    )
  );
  rows.push(
    rowXml(
      5,
      [
        cNum(1, 5, currentTotal, S.KPI_EXPENSE),
        cEmpty(2, 5, S.KPI_EXPENSE),
        cNum(3, 5, futureTotal, S.KPI_WARNING),
        cEmpty(4, 5, S.KPI_WARNING),
        cNum(5, 5, state.creditCards.length, S.KPI_COUNT),
        cEmpty(6, 5, S.KPI_COUNT),
        cNum(7, 5, state.creditPurchases.length, S.KPI_COUNT),
        cEmpty(8, 5, S.KPI_COUNT)
      ],
      26
    )
  );
  rows.push(rowXml(6, [], 12));

  // Purchases table
  rows.push(
    rowXml(
      7,
      [
        cStr(1, 7, "CARTÃO", S.TH_LEFT),
        cStr(2, 7, "ITEM / DESCRIÇÃO", S.TH_LEFT),
        cStr(3, 7, "CATEGORIA", S.TH_LEFT),
        cStr(4, 7, "PARCELA", S.TH_CENTER),
        cStr(5, 7, "VALOR PARCELA", S.TH_RIGHT),
        cStr(6, 7, "RESTANTES", S.TH_CENTER),
        cStr(7, 7, "TOTAL RESTANTE", S.TH_RIGHT),
        cStr(8, 7, "STATUS", S.TH_CENTER)
      ],
      22
    )
  );

  const sortedPurchases = [...state.creditPurchases].sort((a, b) => {
    const ca = (getCardById(a.cardId)?.name || "").localeCompare(
      getCardById(b.cardId)?.name || "",
      "pt-BR"
    );
    if (ca !== 0) return ca;
    return String(a.item || a.description || "").localeCompare(
      String(b.item || b.description || ""),
      "pt-BR"
    );
  });

  sortedPurchases.forEach((p, idx) => {
    const r = 8 + idx;
    const alt = idx % 2 === 1;
    const card = getCardById(p.cardId);
    const future = !p.finished && isPurchaseFuture(p);
    const launched = !p.finished && !future && isPurchaseLaunchedThisMonth(p);
    const statusText = p.finished
      ? "Quitada"
      : future
        ? `Futura (${monthLabel(p.startCycle)})`
        : launched
          ? "Lançada no ciclo"
          : "Ativa";
    const statusStyle = p.finished
      ? alt ? S.DATA_INC_TAG_ALT : S.DATA_INC_TAG
      : future || launched
        ? alt ? S.DATA_CENTER_ALT : S.DATA_CENTER
        : alt ? S.DATA_WARN_TAG_ALT : S.DATA_WARN_TAG;
    const remCount = remainingInstallmentsCount(p);
    const remVal = roundMoney(remainingTotalValue(p));

    rows.push(
      rowXml(
        r,
        [
          cStr(1, r, card ? card.name : "Cartão", alt ? S.DATA_CAT_ALT : S.DATA_CAT),
          cStr(2, r, p.item || p.description || "", alt ? S.DATA_TEXT_ALT : S.DATA_TEXT),
          cStr(3, r, p.category || "Sem categoria", alt ? S.DATA_CAT_ALT : S.DATA_CAT),
          cStr(4, r, `${p.currentInstallment}/${p.totalInstallments}`, alt ? S.DATA_CENTER_ALT : S.DATA_CENTER),
          cNum(5, r, roundMoney(p.installmentValue), alt ? S.DATA_EXP_VAL_ALT : S.DATA_EXP_VAL),
          cNum(6, r, remCount, alt ? S.DATA_CENTER_ALT : S.DATA_CENTER),
          cNum(7, r, remVal, alt ? S.DATA_VAL_ALT : S.DATA_VAL),
          cStr(8, r, statusText, statusStyle)
        ],
        19
      )
    );
  });

  const lastDataRow = 7 + sortedPurchases.length;
  const totalRow = lastDataRow + 1;
  merges.push(`A${totalRow}:D${totalRow}`);
  rows.push(
    rowXml(
      totalRow,
      [
        cStr(1, totalRow, "TOTAIS", S.TOTAL_LABEL),
        cEmpty(2, totalRow, S.TOTAL_LABEL),
        cEmpty(3, totalRow, S.TOTAL_LABEL),
        cEmpty(4, totalRow, S.TOTAL_LABEL),
        cFormula(
          5,
          totalRow,
          `SUM(E8:E${lastDataRow})`,
          roundMoney(sortedPurchases.reduce((s, p) => s + p.installmentValue, 0)),
          S.TOTAL_VAL_NEG
        ),
        cFormula(
          6,
          totalRow,
          `SUM(F8:F${lastDataRow})`,
          sortedPurchases.reduce((s, p) => s + remainingInstallmentsCount(p), 0),
          S.TOTAL_INT
        ),
        cFormula(7, totalRow, `SUM(G8:G${lastDataRow})`, futureTotal, S.TOTAL_VAL_NEUTRAL),
        cEmpty(8, totalRow, S.TOTAL_LABEL)
      ],
      22
    )
  );

  // Breakdown by card below table
  const brkTitleRow = totalRow + 2;
  merges.push(`A${brkTitleRow}:E${brkTitleRow}`);
  rows.push(
    rowXml(
      brkTitleRow,
      [
        cStr(1, brkTitleRow, "RESUMO POR CARTÃO (FATURA ATUAL)", S.SECTION_SUB),
        ...Array.from({ length: 4 }, (_, i) => cEmpty(i + 2, brkTitleRow, S.SECTION_SUB))
      ],
      22
    )
  );

  state.creditCards.forEach((card, idx) => {
    const r = brkTitleRow + 1 + idx;
    const alt = idx % 2 === 1;
    const cardSum = roundMoney(
      activeItems
        .filter((p) => p.cardId === card.id)
        .reduce((s, p) => s + p.installmentValue, 0)
    );
    const pct = currentTotal > 0 ? cardSum / currentTotal : 0;
    merges.push(`A${r}:B${r}`);
    rows.push(
      rowXml(
        r,
        [
          cStr(1, r, card.name, alt ? S.DATA_TEXT_ALT : S.DATA_TEXT),
          cEmpty(2, r, alt ? S.DATA_TEXT_ALT : S.DATA_TEXT),
          cStr(3, r, `Venc. dia ${card.dueDay}`, alt ? S.DATA_CENTER_ALT : S.DATA_CENTER),
          cNum(4, r, pct, alt ? S.DATA_PCT_ALT : S.DATA_PCT),
          cNum(5, r, cardSum, alt ? S.DATA_VAL_ALT : S.DATA_VAL)
        ],
        19
      )
    );
  });

  return {
    name: "Cartão de Crédito",
    xml: buildWorksheetXml({
      rows,
      colWidths: [18, 34, 20, 11, 18, 12, 18, 16],
      merges,
      showGridLines: false,
      landscape: true
    })
  };
}

function buildSubscriptionsSheet() {
  const activeSubs = state.subscriptions.filter((s) => s.active);
  const totalActive = roundMoney(activeSubs.reduce((s, x) => s + x.amount, 0));
  const totalPaid = roundMoney(activeSubs.filter((s) => s.paid).reduce((s, x) => s + x.amount, 0));
  const totalPending = roundMoney(totalActive - totalPaid);
  const annualTotal = roundMoney(totalActive * 12);

  const rows = [];
  const merges = ["A1:F1", "A2:F2", "A4:B4", "A5:B5", "E4:F4", "E5:F5"];

  rows.push(
    rowXml(
      1,
      [
        cStr(1, 1, "FINANÇAS • MENSALIDADES", S.BANNER),
        ...Array.from({ length: 5 }, (_, i) => cEmpty(i + 2, 1, S.BANNER))
      ],
      30
    )
  );
  rows.push(
    rowXml(
      2,
      [
        cStr(
          1,
          2,
          `Contas recorrentes, vencimentos e projeção anual  •  Gerado em ${buildGeneratedTimestamp()}`,
          S.BANNER_SUB
        ),
        ...Array.from({ length: 5 }, (_, i) => cEmpty(i + 2, 2, S.BANNER_SUB))
      ],
      20
    )
  );
  rows.push(rowXml(3, [], 10));

  rows.push(
    rowXml(
      4,
      [
        cStr(1, 4, "TOTAL ATIVO / MÊS", S.KPI_LABEL),
        cEmpty(2, 4, S.KPI_LABEL),
        cStr(3, 4, "PAGO NO MÊS", S.KPI_LABEL),
        cStr(4, 4, "PENDENTE", S.KPI_LABEL),
        cStr(5, 4, "PROJEÇÃO ANUAL", S.KPI_LABEL),
        cEmpty(6, 4, S.KPI_LABEL)
      ],
      17
    )
  );
  rows.push(
    rowXml(
      5,
      [
        cNum(1, 5, totalActive, S.KPI_EXPENSE),
        cEmpty(2, 5, S.KPI_EXPENSE),
        cNum(3, 5, totalPaid, S.KPI_INCOME),
        cNum(4, 5, totalPending, S.KPI_WARNING),
        cNum(5, 5, annualTotal, S.KPI_CYAN),
        cEmpty(6, 5, S.KPI_CYAN)
      ],
      26
    )
  );
  rows.push(rowXml(6, [], 12));

  rows.push(
    rowXml(
      7,
      [
        cStr(1, 7, "SERVIÇO", S.TH_LEFT),
        cStr(2, 7, "CATEGORIA", S.TH_LEFT),
        cStr(3, 7, "VENCIMENTO", S.TH_CENTER),
        cStr(4, 7, "MÉTODO", S.TH_LEFT),
        cStr(5, 7, "VALOR", S.TH_RIGHT),
        cStr(6, 7, "STATUS", S.TH_CENTER)
      ],
      22
    )
  );

  const sortedSubs = [...state.subscriptions].sort((a, b) => a.dueDay - b.dueDay);

  sortedSubs.forEach((s, idx) => {
    const r = 8 + idx;
    const alt = idx % 2 === 1;
    const card = s.cardId ? getCardById(s.cardId) : null;
    const methodLabel = card ? `Cartão • ${card.name}` : s.method || "Débito / Pix";
    const statusText = !s.active ? "Pausada" : s.paid ? "Paga" : "Pendente";
    const statusStyle = !s.active
      ? alt ? S.DATA_CENTER_ALT : S.DATA_CENTER
      : s.paid
        ? alt ? S.DATA_INC_TAG_ALT : S.DATA_INC_TAG
        : alt ? S.DATA_WARN_TAG_ALT : S.DATA_WARN_TAG;

    rows.push(
      rowXml(
        r,
        [
          cStr(1, r, s.name, alt ? S.DATA_TEXT_ALT : S.DATA_TEXT),
          cStr(2, r, s.category || "Assinaturas", alt ? S.DATA_CAT_ALT : S.DATA_CAT),
          cStr(3, r, `Dia ${s.dueDay}`, alt ? S.DATA_CENTER_ALT : S.DATA_CENTER),
          cStr(4, r, methodLabel, alt ? S.DATA_CAT_ALT : S.DATA_CAT),
          cNum(5, r, roundMoney(s.amount), alt ? S.DATA_VAL_ALT : S.DATA_VAL),
          cStr(6, r, statusText, statusStyle)
        ],
        19
      )
    );
  });

  const lastDataRow = 7 + sortedSubs.length;
  const totalRow = lastDataRow + 1;
  merges.push(`A${totalRow}:D${totalRow}`);
  rows.push(
    rowXml(
      totalRow,
      [
        cStr(1, totalRow, "TOTAL DE MENSALIDADES (ATIVAS)", S.TOTAL_LABEL),
        cEmpty(2, totalRow, S.TOTAL_LABEL),
        cEmpty(3, totalRow, S.TOTAL_LABEL),
        cEmpty(4, totalRow, S.TOTAL_LABEL),
        cNum(5, totalRow, totalActive, S.TOTAL_VAL_NEG),
        cEmpty(6, totalRow, S.TOTAL_LABEL)
      ],
      22
    )
  );

  return {
    name: "Mensalidades",
    xml: buildWorksheetXml({
      rows,
      colWidths: [32, 22, 14, 24, 18, 15],
      merges,
      showGridLines: false,
      landscape: true
    })
  };
}

function buildChartDataSheet(expenseCats, incomeCats, monthlyBuckets) {
  const safeExp = expenseCats.length ? expenseCats : [{ name: "Sem dados", value: 0 }];
  const safeInc = incomeCats.length ? incomeCats : [{ name: "Sem dados", value: 0 }];
  const safeMon = monthlyBuckets.length
    ? monthlyBuckets
    : [{ label: "Sem dados", income: 0, expense: 0 }];

  const maxRows = Math.max(safeExp.length, safeInc.length, safeMon.length);
  const rows = [];

  rows.push(
    rowXml(1, [
      cStr(1, 1, "Categoria Despesa", S.TH_LEFT),
      cStr(2, 1, "Valor Despesa", S.TH_RIGHT),
      cStr(4, 1, "Categoria Receita", S.TH_LEFT),
      cStr(5, 1, "Valor Receita", S.TH_RIGHT),
      cStr(7, 1, "Mês", S.TH_CENTER),
      cStr(8, 1, "Receitas", S.TH_RIGHT),
      cStr(9, 1, "Despesas", S.TH_RIGHT)
    ])
  );

  for (let i = 0; i < maxRows; i++) {
    const r = 2 + i;
    const cells = [];
    if (i < safeExp.length) {
      cells.push(cStr(1, r, safeExp[i].name), cNum(2, r, safeExp[i].value, S.DATA_VAL));
    }
    if (i < safeInc.length) {
      cells.push(cStr(4, r, safeInc[i].name), cNum(5, r, safeInc[i].value, S.DATA_VAL));
    }
    if (i < safeMon.length) {
      cells.push(
        cStr(7, r, safeMon[i].label),
        cNum(8, r, safeMon[i].income, S.DATA_VAL),
        cNum(9, r, safeMon[i].expense, S.DATA_VAL)
      );
    }
    rows.push(rowXml(r, cells));
  }

  return {
    name: "Dados Gráficos",
    hidden: true,
    xml: buildWorksheetXml({
      rows,
      colWidths: [24, 16, 3, 24, 16, 3, 14, 16, 16],
      showGridLines: true,
      landscape: true
    }),
    ranges: {
      expCat: `$A$2:$A$${1 + safeExp.length}`,
      expVal: `$B$2:$B$${1 + safeExp.length}`,
      incCat: `$D$2:$D$${1 + safeInc.length}`,
      incVal: `$E$2:$E$${1 + safeInc.length}`,
      monCat: `$G$2:$G$${1 + safeMon.length}`,
      monIncHdr: `$H$1`,
      monIncVal: `$H$2:$H$${1 + safeMon.length}`,
      monExpHdr: `$I$1`,
      monExpVal: `$I$2:$I$${1 + safeMon.length}`
    }
  };
}

/* =====================================================================
 * Package assembly & public export API
 * ===================================================================== */
export function buildExcelWorkbookBytes({ scope = "all" } = {}) {
  const currencySymbol = els.cfgCurrency?.value || "R$ ";
  const sym = String(currencySymbol).trim();
  const numFmtCode = xmlEscape(`"${sym} "#,##0.00;-"${sym} "#,##0.00;"${sym} "0.00`);

  const useFiltered = scope === "transactions_filtered";
  const txList = useFiltered ? state.filtered : state.transactions;
  const includeCredit =
    (scope === "all" || scope === "transactions_filtered" || scope === "credit") &&
    state.creditPurchases.length > 0;
  const includeSubs =
    (scope === "all" || scope === "transactions_filtered" || scope === "subscriptions") &&
    state.subscriptions.length > 0;
  const includeMov =
    scope === "all" || scope === "transactions_filtered" || scope === "transactions";

  const sheets = [];
  let movSheet = null;
  let dataSheet = null;

  if (includeMov) {
    const subtitle = useFiltered
      ? `${txList.length} movimentação(ões) filtrada(s)`
      : `${txList.length} movimentação(ões) no total`;
    movSheet = buildMovimentacoesSheet(txList, subtitle);
    sheets.push(movSheet);
  }
  if (includeCredit) {
    sheets.push(buildCreditSheet());
  }
  if (includeSubs) {
    sheets.push(buildSubscriptionsSheet());
  }
  if (movSheet) {
    dataSheet = buildChartDataSheet(
      movSheet.expenseCats,
      movSheet.incomeCats,
      movSheet.monthlyBuckets
    );
    sheets.push(dataSheet);
  }

  const sheetDataRef = "'Dados Gráficos'";
  const hasCharts = Boolean(movSheet && dataSheet);

  const zipEntries = [];

  // [Content_Types].xml
  const sheetOverrides = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("");
  const drawingOverrides = hasCharts
    ? `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
  <Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
  <Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
  <Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`
    : "";

  zipEntries.push({
    name: "[Content_Types].xml",
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides}
  ${drawingOverrides}
</Types>`
  });

  // _rels/.rels
  zipEntries.push({
    name: "_rels/.rels",
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  });

  // xl/workbook.xml
  const sheetsXml = sheets
    .map(
      (s, i) =>
        `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}"${
          s.hidden ? ' state="hidden"' : ""
        } r:id="rId${i + 1}"/>`
    )
    .join("");
  zipEntries.push({
    name: "xl/workbook.xml",
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetsXml}</sheets>
</workbook>`
  });

  // xl/_rels/workbook.xml.rels
  const wbRels = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join("");
  const styleRelId = sheets.length + 1;
  zipEntries.push({
    name: "xl/_rels/workbook.xml.rels",
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRels}
  <Relationship Id="rId${styleRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  });

  // xl/styles.xml
  zipEntries.push({
    name: "xl/styles.xml",
    content: buildStylesXml(currencySymbol)
  });

  // Worksheets
  sheets.forEach((s, i) => {
    zipEntries.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      content: s.xml
    });
  });

  // Drawing & Charts attached to sheet1 (Movimentações)
  if (hasCharts) {
    zipEntries.push({
      name: "xl/worksheets/_rels/sheet1.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
    });

    // 3 charts stacked vertically on the right side (columns G..N, zero-indexed 6..14)
    const anchors = [
      { fromCol: 6, fromRow: 0, toCol: 14, toRow: 15, name: "Despesas por Categoria" },
      { fromCol: 6, fromRow: 16, toCol: 14, toRow: 31, name: "Receitas por Categoria" },
      { fromCol: 6, fromRow: 32, toCol: 14, toRow: 48, name: "Fluxo Mensal" }
    ];
    zipEntries.push({
      name: "xl/drawings/drawing1.xml",
      content: buildDrawingXml(anchors)
    });

    zipEntries.push({
      name: "xl/drawings/_rels/drawing1.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart3.xml"/>
</Relationships>`
    });

    zipEntries.push({
      name: "xl/charts/chart1.xml",
      content: buildDoughnutChartXml({
        title: "Despesas por Categoria",
        sheetRef: sheetDataRef,
        catRange: dataSheet.ranges.expCat,
        valRange: dataSheet.ranges.expVal,
        entries: movSheet.expenseCats,
        numFmtCode
      })
    });

    zipEntries.push({
      name: "xl/charts/chart2.xml",
      content: buildDoughnutChartXml({
        title: "Receitas por Categoria",
        sheetRef: sheetDataRef,
        catRange: dataSheet.ranges.incCat,
        valRange: dataSheet.ranges.incVal,
        entries: movSheet.incomeCats,
        numFmtCode
      })
    });

    zipEntries.push({
      name: "xl/charts/chart3.xml",
      content: buildMonthlyBarChartXml({
        title: "Fluxo Mensal (Receitas vs Despesas)",
        sheetRef: sheetDataRef,
        catRange: dataSheet.ranges.monCat,
        incHeaderRef: dataSheet.ranges.monIncHdr,
        incValRange: dataSheet.ranges.monIncVal,
        expHeaderRef: dataSheet.ranges.monExpHdr,
        expValRange: dataSheet.ranges.monExpVal,
        buckets: movSheet.monthlyBuckets,
        numFmtCode
      })
    });
  }

  return buildZipBytes(zipEntries);
}

export function exportWorkbookXlsx(scope = "all") {
  let filePrefix = "financas_completo";
  if (scope === "transactions") {
    if (!state.transactions.length) return { ok: false, message: "Não há lançamentos para exportar." };
    filePrefix = "financas_lancamentos";
  } else if (scope === "transactions_filtered") {
    if (!state.filtered.length) return { ok: false, message: "Não há lançamentos filtrados para exportar." };
    filePrefix = "financas_lancamentos_filtrados";
  } else if (scope === "credit") {
    if (!state.creditPurchases.length) return { ok: false, message: "Não há compras no cartão para exportar." };
    filePrefix = "financas_cartao";
  } else if (scope === "subscriptions") {
    if (!state.subscriptions.length) return { ok: false, message: "Não há mensalidades para exportar." };
    filePrefix = "financas_mensalidades";
  } else {
    const totalAll =
      state.transactions.length +
      state.creditPurchases.length +
      state.subscriptions.length;
    if (totalAll === 0) {
      return { ok: false, message: "Não há dados cadastrados para exportar." };
    }
  }

  const bytes = buildExcelWorkbookBytes({ scope });
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filePrefix}_${timestampForFilename()}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true, filename: a.download };
}
