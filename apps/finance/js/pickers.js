import { escapeHTML, monthLabel } from "./utils.js";

const MONTH_NAMES_FULL = [
  "Janeiro", "Fevereiro", "Março", "Abril",
  "Maio", "Junho", "Julho", "Agosto",
  "Setembro", "Outubro", "Novembro", "Dezembro"
];

const MONTH_NAMES_SHORT = [
  "Jan", "Fev", "Mar", "Abr",
  "Mai", "Jun", "Jul", "Ago",
  "Set", "Out", "Nov", "Dez"
];

const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const CARD_COLOR_PALETTE = [
  "#ab9df2", // Monokai Purple
  "#ff6188", // Monokai Pink
  "#fc9867", // Monokai Orange
  "#ffd866", // Monokai Yellow
  "#a9dc76", // Monokai Green
  "#78dce8", // Monokai Cyan
  "#8257e5", // Nubank Violet
  "#ff7a00", // Inter Orange
  "#009ee3", // Mercado Pago Blue
  "#cc092f", // Bradesco Red
  "#005ca9", // Caixa Blue
  "#facc15", // C6 / BB Gold
  "#14b8a6", // Teal
  "#ec4899", // Rose
  "#6366f1", // Indigo
  "#726d73"  // Slate
];

const CALENDAR_SVG = `<svg class="pwa-picker-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
const CREDIT_CARD_SVG = `<svg class="pwa-picker-icon pwa-option-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`;
const CHEVRON_SVG = `<svg class="pwa-picker-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;
const CHECK_SVG = `<svg class="pwa-select-check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

function getOptionIconSVG(icon) {
  if (icon === "card") return CREDIT_CARD_SVG;
  return "";
}

const nativeInputValueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
const nativeSelectValueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");

let activeBackdrop = null;
let enhanced = false;

function formatISODate(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function parseISODateParts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const dt = new Date(year, month, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month || dt.getDate() !== day) return null;
  return { year, month, day };
}

function parseMonthKeyParts(key) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(key || "").trim());
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10) - 1;
  if (month < 0 || month > 11) return null;
  return { year, month };
}

function formatDateDisplay(iso) {
  const parts = parseISODateParts(iso);
  if (!parts) return "";
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month + 1).padStart(2, "0")}/${parts.year}`;
}

function getTodayParts() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function dispatchValueEvents(el) {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function hookValueProperty(el, descriptor, onChange) {
  if (el.dataset.pwaValueHooked === "1") return;
  el.dataset.pwaValueHooked = "1";
  Object.defineProperty(el, "value", {
    configurable: true,
    enumerable: true,
    get() {
      return descriptor.get.call(this);
    },
    set(v) {
      descriptor.set.call(this, v);
      onChange();
    }
  });
}

function getLabelTextFor(el) {
  if (!el) return "";
  if (el.getAttribute("aria-label")) return el.getAttribute("aria-label");
  if (el.id) {
    const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (lbl) return lbl.textContent.trim();
  }
  return el.getAttribute("title") || "";
}

function syncHiddenAndDisabled(el, wrap, triggerBtn) {
  wrap.classList.toggle("hidden", el.classList.contains("hidden"));
  if (triggerBtn) {
    triggerBtn.disabled = Boolean(el.disabled);
  }
}

function observeControlState(el, wrap, triggerBtn, onExtraMutation) {
  const obs = new MutationObserver(() => {
    syncHiddenAndDisabled(el, wrap, triggerBtn);
    if (onExtraMutation) onExtraMutation();
  });
  obs.observe(el, {
    attributes: true,
    attributeFilter: ["class", "disabled"],
    childList: Boolean(onExtraMutation),
    subtree: Boolean(onExtraMutation),
    characterData: Boolean(onExtraMutation)
  });
  syncHiddenAndDisabled(el, wrap, triggerBtn);
}

function bindLabelForwarding(el, triggerBtn) {
  if (!el.id) return;
  const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
  if (!lbl || lbl.dataset.pwaLabelBound === "1") return;
  lbl.dataset.pwaLabelBound = "1";
  lbl.addEventListener("click", (e) => {
    e.preventDefault();
    if (!triggerBtn.disabled) triggerBtn.click();
  });
}

function wrapControl(el, extraClass = "") {
  const wrap = document.createElement("div");
  wrap.className = `pwa-picker-wrap ${extraClass}`.trim();
  if (el.style.width === "auto") {
    wrap.classList.add("pwa-picker-auto");
  }
  if (el.classList.contains("hidden")) {
    wrap.classList.add("hidden");
  }
  el.parentNode.insertBefore(wrap, el);
  wrap.appendChild(el);
  return wrap;
}

export function isPickerOpen() {
  return Boolean(activeBackdrop);
}

export function closeActivePicker({ immediate = false } = {}) {
  if (!activeBackdrop) return;
  const el = activeBackdrop;
  activeBackdrop = null;
  document.body.classList.remove("pwa-picker-open");
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (immediate || reduced) {
    el.remove();
    return;
  }
  el.classList.add("is-closing");
  setTimeout(() => el.remove(), 130);
}

function createPickerDialog(title, dialogClass = "") {
  closeActivePicker({ immediate: true });

  const backdrop = document.createElement("div");
  backdrop.className = "pwa-picker-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  if (title) backdrop.setAttribute("aria-label", title);

  const dialog = document.createElement("div");
  dialog.className = `pwa-picker-dialog ${dialogClass}`.trim();

  const header = document.createElement("div");
  header.className = "pwa-picker-header";
  header.innerHTML = `
    <span class="pwa-picker-title">${escapeHTML(title || "Selecionar")}</span>
    <button type="button" class="modal-close pwa-picker-close" aria-label="Fechar">✕</button>
  `;

  const body = document.createElement("div");
  body.className = "pwa-picker-body";

  const footer = document.createElement("div");
  footer.className = "pwa-picker-footer";

  dialog.appendChild(header);
  dialog.appendChild(body);
  dialog.appendChild(footer);
  backdrop.appendChild(dialog);

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeActivePicker();
  });
  header.querySelector(".pwa-picker-close").addEventListener("click", closeActivePicker);

  document.body.appendChild(backdrop);
  document.body.classList.add("pwa-picker-open");
  activeBackdrop = backdrop;

  return { backdrop, dialog, body, footer };
}

/* ===================================================== */
/* 1. CALENDÁRIO / SELETOR DE DATA (PWA)                 */
/* ===================================================== */
export function openDatePicker({ value = "", allowClear = false, title = "Selecionar data", onSelect }) {
  const today = getTodayParts();
  const initial = parseISODateParts(value);
  let viewYear = initial ? initial.year : today.year;
  let viewMonth = initial ? initial.month : today.month;
  let mode = "days"; // "days" | "months"

  const { body, footer } = createPickerDialog(title, "pwa-cal-dialog");

  const render = () => {
    body.innerHTML = "";

    const nav = document.createElement("div");
    nav.className = "pwa-cal-nav";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "pwa-cal-nav-btn";
    prevBtn.setAttribute("aria-label", mode === "days" ? "Mês anterior" : "Ano anterior");
    prevBtn.textContent = "‹";

    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "pwa-cal-period-btn";
    titleBtn.textContent = mode === "days"
      ? `${MONTH_NAMES_FULL[viewMonth]} ${viewYear}`
      : String(viewYear);
    titleBtn.setAttribute("aria-label", mode === "days" ? "Escolher mês e ano" : "Voltar aos dias");

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "pwa-cal-nav-btn";
    nextBtn.setAttribute("aria-label", mode === "days" ? "Próximo mês" : "Próximo ano");
    nextBtn.textContent = "›";

    prevBtn.addEventListener("click", () => {
      if (mode === "days") {
        viewMonth -= 1;
        if (viewMonth < 0) {
          viewMonth = 11;
          viewYear -= 1;
        }
      } else {
        viewYear -= 1;
      }
      render();
    });

    nextBtn.addEventListener("click", () => {
      if (mode === "days") {
        viewMonth += 1;
        if (viewMonth > 11) {
          viewMonth = 0;
          viewYear += 1;
        }
      } else {
        viewYear += 1;
      }
      render();
    });

    titleBtn.addEventListener("click", () => {
      mode = mode === "days" ? "months" : "days";
      render();
    });

    nav.appendChild(prevBtn);
    nav.appendChild(titleBtn);
    nav.appendChild(nextBtn);
    body.appendChild(nav);

    if (mode === "months") {
      const mGrid = document.createElement("div");
      mGrid.className = "pwa-month-grid";
      MONTH_NAMES_SHORT.forEach((name, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pwa-month-cell";
        btn.textContent = name;
        if (idx === viewMonth) btn.classList.add("is-selected");
        if (viewYear === today.year && idx === today.month) btn.classList.add("is-today");
        btn.addEventListener("click", () => {
          viewMonth = idx;
          mode = "days";
          render();
        });
        mGrid.appendChild(btn);
      });
      body.appendChild(mGrid);
      return;
    }

    const weekdays = document.createElement("div");
    weekdays.className = "pwa-cal-weekdays";
    WEEKDAYS_SHORT.forEach((wd) => {
      const span = document.createElement("span");
      span.textContent = wd;
      weekdays.appendChild(span);
    });
    body.appendChild(weekdays);

    const grid = document.createElement("div");
    grid.className = "pwa-cal-grid";

    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const totalCells = Math.ceil((firstDayOfWeek + daysInMonth) / 7) * 7;

    for (let i = 0; i < totalCells; i++) {
      let cellYear = viewYear;
      let cellMonth = viewMonth;
      let cellDay;
      let isOutside = false;

      if (i < firstDayOfWeek) {
        cellDay = daysInPrevMonth - firstDayOfWeek + i + 1;
        cellMonth = viewMonth - 1;
        if (cellMonth < 0) {
          cellMonth = 11;
          cellYear -= 1;
        }
        isOutside = true;
      } else if (i >= firstDayOfWeek + daysInMonth) {
        cellDay = i - (firstDayOfWeek + daysInMonth) + 1;
        cellMonth = viewMonth + 1;
        if (cellMonth > 11) {
          cellMonth = 0;
          cellYear += 1;
        }
        isOutside = true;
      } else {
        cellDay = i - firstDayOfWeek + 1;
      }

      const iso = formatISODate(cellYear, cellMonth, cellDay);
      const cellBtn = document.createElement("button");
      cellBtn.type = "button";
      cellBtn.className = "pwa-cal-day tabular";
      cellBtn.textContent = String(cellDay);
      if (isOutside) cellBtn.classList.add("is-outside");
      if (iso === value) cellBtn.classList.add("is-selected");
      if (cellYear === today.year && cellMonth === today.month && cellDay === today.day) {
        cellBtn.classList.add("is-today");
      }
      cellBtn.addEventListener("click", () => {
        closeActivePicker();
        if (onSelect) onSelect(iso);
      });
      grid.appendChild(cellBtn);
    }

    body.appendChild(grid);
  };

  render();

  const leftActions = document.createElement("div");
  leftActions.className = "pwa-picker-footer-group";

  if (allowClear) {
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "btn btn-sm btn-ghost-danger";
    clearBtn.textContent = "Limpar";
    clearBtn.addEventListener("click", () => {
      closeActivePicker();
      if (onSelect) onSelect("");
    });
    leftActions.appendChild(clearBtn);
  }

  const todayBtn = document.createElement("button");
  todayBtn.type = "button";
  todayBtn.className = "btn btn-sm";
  todayBtn.textContent = "Hoje";
  todayBtn.addEventListener("click", () => {
    const iso = formatISODate(today.year, today.month, today.day);
    closeActivePicker();
    if (onSelect) onSelect(iso);
  });
  leftActions.appendChild(todayBtn);

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-sm";
  cancelBtn.textContent = "Fechar";
  cancelBtn.addEventListener("click", closeActivePicker);

  footer.appendChild(leftActions);
  footer.appendChild(cancelBtn);
}

/* ===================================================== */
/* 2. SELETOR DE MÊS / CICLO (PWA)                       */
/* ===================================================== */
export function openMonthPicker({ value = "", allowClear = false, title = "Selecionar mês", onSelect }) {
  const today = getTodayParts();
  const initial = parseMonthKeyParts(value);
  let viewYear = initial ? initial.year : today.year;

  const { body, footer } = createPickerDialog(title, "pwa-cal-dialog");

  const render = () => {
    body.innerHTML = "";

    const nav = document.createElement("div");
    nav.className = "pwa-cal-nav";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "pwa-cal-nav-btn";
    prevBtn.setAttribute("aria-label", "Ano anterior");
    prevBtn.textContent = "‹";

    const yearLabel = document.createElement("span");
    yearLabel.className = "pwa-cal-period-label tabular";
    yearLabel.textContent = String(viewYear);

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "pwa-cal-nav-btn";
    nextBtn.setAttribute("aria-label", "Próximo ano");
    nextBtn.textContent = "›";

    prevBtn.addEventListener("click", () => {
      viewYear -= 1;
      render();
    });
    nextBtn.addEventListener("click", () => {
      viewYear += 1;
      render();
    });

    nav.appendChild(prevBtn);
    nav.appendChild(yearLabel);
    nav.appendChild(nextBtn);
    body.appendChild(nav);

    const grid = document.createElement("div");
    grid.className = "pwa-month-grid";

    MONTH_NAMES_SHORT.forEach((name, idx) => {
      const key = `${viewYear}-${String(idx + 1).padStart(2, "0")}`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pwa-month-cell";
      btn.textContent = name;
      if (key === value) btn.classList.add("is-selected");
      if (viewYear === today.year && idx === today.month) btn.classList.add("is-today");
      btn.addEventListener("click", () => {
        closeActivePicker();
        if (onSelect) onSelect(key);
      });
      grid.appendChild(btn);
    });

    body.appendChild(grid);
  };

  render();

  const leftActions = document.createElement("div");
  leftActions.className = "pwa-picker-footer-group";

  if (allowClear) {
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "btn btn-sm btn-ghost-danger";
    clearBtn.textContent = "Limpar";
    clearBtn.addEventListener("click", () => {
      closeActivePicker();
      if (onSelect) onSelect("");
    });
    leftActions.appendChild(clearBtn);
  }

  const curBtn = document.createElement("button");
  curBtn.type = "button";
  curBtn.className = "btn btn-sm";
  curBtn.textContent = "Mês atual";
  curBtn.addEventListener("click", () => {
    const key = `${today.year}-${String(today.month + 1).padStart(2, "0")}`;
    closeActivePicker();
    if (onSelect) onSelect(key);
  });
  leftActions.appendChild(curBtn);

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-sm";
  cancelBtn.textContent = "Fechar";
  cancelBtn.addEventListener("click", closeActivePicker);

  footer.appendChild(leftActions);
  footer.appendChild(cancelBtn);
}

/* ===================================================== */
/* 3. SELETOR DE DIA DO MÊS (1-31 QUADRADO)              */
/* ===================================================== */
export function openDayOfMonthPicker({ value = 10, title = "Selecionar dia", onSelect }) {
  const current = Math.min(31, Math.max(1, parseInt(value, 10) || 10));
  const { body, footer } = createPickerDialog(title, "pwa-cal-dialog");

  const grid = document.createElement("div");
  grid.className = "pwa-cal-grid pwa-dom-grid";

  for (let d = 1; d <= 31; d++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pwa-cal-day tabular";
    btn.textContent = String(d);
    if (d === current) btn.classList.add("is-selected");
    btn.addEventListener("click", () => {
      closeActivePicker();
      if (onSelect) onSelect(d);
    });
    grid.appendChild(btn);
  }

  body.appendChild(grid);

  const spacer = document.createElement("span");
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-sm";
  cancelBtn.textContent = "Fechar";
  cancelBtn.addEventListener("click", closeActivePicker);

  footer.appendChild(spacer);
  footer.appendChild(cancelBtn);
}

/* ===================================================== */
/* 4. SELETOR DE OPÇÕES (substitui <select> nativo)      */
/* ===================================================== */
export function openSelectPicker({ options = [], groups = null, value = "", title = "Selecionar opção", onSelect }) {
  const { body, footer } = createPickerDialog(title, "pwa-select-dialog");

  const list = document.createElement("div");
  list.className = "pwa-select-list";

  const addOptionBtn = (opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pwa-select-option";
    const isSel = opt.value === value;
    if (isSel) btn.classList.add("is-selected");
    if (opt.disabled) btn.disabled = true;
    const iconSvg = getOptionIconSVG(opt.icon);
    btn.innerHTML = `
      <span class="pwa-select-option-main">${iconSvg}<span class="pwa-select-option-label">${escapeHTML(opt.label)}</span></span>
      ${isSel ? CHECK_SVG : ""}
    `;
    btn.addEventListener("click", () => {
      closeActivePicker();
      if (onSelect) onSelect(opt.value);
    });
    list.appendChild(btn);
  };

  if (Array.isArray(groups) && groups.length) {
    groups.forEach((g) => {
      if (g.label) {
        const heading = document.createElement("div");
        heading.className = "pwa-select-group-label";
        heading.textContent = g.label;
        list.appendChild(heading);
      }
      g.options.forEach(addOptionBtn);
    });
  } else {
    options.forEach(addOptionBtn);
  }

  body.appendChild(list);

  const spacer = document.createElement("span");
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-sm";
  cancelBtn.textContent = "Fechar";
  cancelBtn.addEventListener("click", closeActivePicker);

  footer.appendChild(spacer);
  footer.appendChild(cancelBtn);
}

function readSelectStructure(selectEl) {
  const groups = [];
  const flatOptions = [];
  Array.from(selectEl.children).forEach((child) => {
    if (child.tagName === "OPTGROUP") {
      const gOpts = Array.from(child.children)
        .filter((o) => o.tagName === "OPTION")
        .map((o) => ({
          value: o.value,
          label: o.textContent.trim(),
          disabled: o.disabled,
          icon: o.dataset.pwaIcon || ""
        }));
      if (gOpts.length) {
        groups.push({ label: child.label || "", options: gOpts });
        flatOptions.push(...gOpts);
      }
    } else if (child.tagName === "OPTION") {
      const opt = {
        value: child.value,
        label: child.textContent.trim(),
        disabled: child.disabled,
        icon: child.dataset.pwaIcon || ""
      };
      flatOptions.push(opt);
      if (groups.length && groups[groups.length - 1].label === "") {
        groups[groups.length - 1].options.push(opt);
      } else {
        groups.push({ label: "", options: [opt] });
      }
    }
  });
  return { groups: groups.some((g) => g.label) ? groups : null, flatOptions };
}

/* ===================================================== */
/* 5. SELETOR DE COR (substitui <input type="color">)    */
/* ===================================================== */
export function openColorPicker({ value = "#ab9df2", title = "Escolher cor", onSelect }) {
  let selected = /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : "#ab9df2";
  const { body, footer } = createPickerDialog(title, "pwa-color-dialog");

  const grid = document.createElement("div");
  grid.className = "pwa-color-grid";

  const customRow = document.createElement("div");
  customRow.className = "pwa-color-custom-row";
  customRow.innerHTML = `
    <span class="pwa-color-preview" style="background: ${escapeHTML(selected)}"></span>
    <input type="text" class="pwa-color-hex tabular" value="${escapeHTML(selected)}" maxlength="7" placeholder="#ab9df2" aria-label="Código hexadecimal da cor" />
  `;
  const preview = customRow.querySelector(".pwa-color-preview");
  const hexInput = customRow.querySelector(".pwa-color-hex");

  CARD_COLOR_PALETTE.forEach((hex) => {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = "pwa-color-swatch";
    swatch.style.background = hex;
    swatch.setAttribute("aria-label", hex);
    if (hex.toLowerCase() === selected) swatch.classList.add("is-selected");
    swatch.addEventListener("click", () => {
      closeActivePicker();
      if (onSelect) onSelect(hex);
    });
    grid.appendChild(swatch);
  });

  hexInput.addEventListener("input", () => {
    const val = hexInput.value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(val)) {
      selected = val.toLowerCase();
      preview.style.background = selected;
    }
  });

  body.appendChild(grid);
  body.appendChild(customRow);

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-sm";
  cancelBtn.textContent = "Cancelar";
  cancelBtn.addEventListener("click", closeActivePicker);

  const applyBtn = document.createElement("button");
  applyBtn.type = "button";
  applyBtn.className = "btn btn-sm btn-primary";
  applyBtn.textContent = "Aplicar";
  applyBtn.addEventListener("click", () => {
    const val = hexInput.value.trim();
    const finalHex = /^#[0-9a-fA-F]{6}$/.test(val) ? val.toLowerCase() : selected;
    closeActivePicker();
    if (onSelect) onSelect(finalHex);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(applyBtn);
}

/* ===================================================== */
/* 6. ENHANCERS AUTOMÁTICOS PARA OS CONTROLES DO HTML    */
/* ===================================================== */
function enhanceDateInput(input) {
  if (input.dataset.pwaEnhanced === "1") return;
  input.dataset.pwaEnhanced = "1";

  const wrap = wrapControl(input, "pwa-date-wrap");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "pwa-picker-trigger pwa-date-trigger tabular";

  const isOptional = !input.required;

  const syncLabel = () => {
    const val = nativeInputValueDesc.get.call(input);
    const formatted = formatDateDisplay(val);
    if (formatted) {
      trigger.innerHTML = `<span class="pwa-picker-text">${escapeHTML(formatted)}</span>${CALENDAR_SVG}`;
      trigger.classList.remove("is-placeholder");
    } else {
      trigger.innerHTML = `<span class="pwa-picker-text">Selecionar data</span>${CALENDAR_SVG}`;
      trigger.classList.add("is-placeholder");
    }
  };

  input.type = "hidden";
  wrap.appendChild(trigger);
  hookValueProperty(input, nativeInputValueDesc, syncLabel);
  observeControlState(input, wrap, trigger);
  bindLabelForwarding(input, trigger);
  syncLabel();

  trigger.addEventListener("click", () => {
    const current = nativeInputValueDesc.get.call(input);
    openDatePicker({
      value: current,
      allowClear: isOptional,
      title: getLabelTextFor(input) || "Selecionar data",
      onSelect: (iso) => {
        if (iso === current) return;
        nativeInputValueDesc.set.call(input, iso);
        syncLabel();
        dispatchValueEvents(input);
      }
    });
  });
}

function enhanceMonthInput(input) {
  if (input.dataset.pwaEnhanced === "1") return;
  input.dataset.pwaEnhanced = "1";

  const wrap = wrapControl(input, "pwa-month-wrap");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "pwa-picker-trigger pwa-month-trigger tabular";

  const syncLabel = () => {
    const val = nativeInputValueDesc.get.call(input);
    const parts = parseMonthKeyParts(val);
    if (parts) {
      trigger.innerHTML = `<span class="pwa-picker-text">${escapeHTML(monthLabel(val))}</span>${CALENDAR_SVG}`;
      trigger.classList.remove("is-placeholder");
    } else {
      trigger.innerHTML = `<span class="pwa-picker-text">Escolher mês</span>${CALENDAR_SVG}`;
      trigger.classList.add("is-placeholder");
    }
  };

  input.type = "hidden";
  wrap.appendChild(trigger);
  hookValueProperty(input, nativeInputValueDesc, syncLabel);
  observeControlState(input, wrap, trigger);
  bindLabelForwarding(input, trigger);
  syncLabel();

  trigger.addEventListener("click", () => {
    const current = nativeInputValueDesc.get.call(input);
    openMonthPicker({
      value: current,
      allowClear: false,
      title: getLabelTextFor(input) || "Selecionar mês",
      onSelect: (key) => {
        if (key === current) return;
        nativeInputValueDesc.set.call(input, key);
        syncLabel();
        dispatchValueEvents(input);
      }
    });
  });
}

function enhanceDayOfMonthInput(input) {
  if (input.dataset.pwaEnhanced === "1") return;
  input.dataset.pwaEnhanced = "1";

  const wrap = wrapControl(input, "pwa-dom-wrap");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "pwa-picker-trigger pwa-dom-trigger tabular";

  const syncLabel = () => {
    const raw = parseInt(nativeInputValueDesc.get.call(input), 10);
    const d = !isNaN(raw) ? Math.min(31, Math.max(1, raw)) : 10;
    trigger.innerHTML = `<span class="pwa-picker-text">Dia ${String(d).padStart(2, "0")}</span>${CALENDAR_SVG}`;
  };

  input.type = "hidden";
  wrap.appendChild(trigger);
  hookValueProperty(input, nativeInputValueDesc, syncLabel);
  observeControlState(input, wrap, trigger);
  bindLabelForwarding(input, trigger);
  syncLabel();

  trigger.addEventListener("click", () => {
    const current = parseInt(nativeInputValueDesc.get.call(input), 10) || 10;
    openDayOfMonthPicker({
      value: current,
      title: getLabelTextFor(input) || "Selecionar dia",
      onSelect: (day) => {
        nativeInputValueDesc.set.call(input, String(day));
        syncLabel();
        dispatchValueEvents(input);
      }
    });
  });
}

function enhanceNumberStepper(input) {
  if (input.dataset.pwaEnhanced === "1") return;
  input.dataset.pwaEnhanced = "1";

  const min = input.min !== "" ? parseInt(input.min, 10) : 1;
  const max = input.max !== "" ? parseInt(input.max, 10) : 999;

  const wrap = wrapControl(input, "pwa-stepper-wrap");
  const decBtn = document.createElement("button");
  decBtn.type = "button";
  decBtn.className = "pwa-stepper-btn";
  decBtn.textContent = "−";
  decBtn.setAttribute("aria-label", "Diminuir");

  const incBtn = document.createElement("button");
  incBtn.type = "button";
  incBtn.className = "pwa-stepper-btn";
  incBtn.textContent = "+";
  incBtn.setAttribute("aria-label", "Aumentar");

  input.type = "text";
  input.inputMode = "numeric";
  input.autocomplete = "off";
  input.classList.add("pwa-stepper-input", "tabular");

  wrap.insertBefore(decBtn, input);
  wrap.appendChild(incBtn);

  const stepBy = (delta) => {
    const cur = parseInt(nativeInputValueDesc.get.call(input), 10);
    const base = isNaN(cur) ? min : cur;
    const next = Math.min(max, Math.max(min, base + delta));
    if (next === base) return;
    nativeInputValueDesc.set.call(input, String(next));
    dispatchValueEvents(input);
  };

  decBtn.addEventListener("click", () => stepBy(-1));
  incBtn.addEventListener("click", () => stepBy(1));

  input.addEventListener("input", () => {
    const cleaned = input.value.replace(/[^\d]/g, "");
    if (cleaned !== input.value) {
      nativeInputValueDesc.set.call(input, cleaned);
    }
  });
  input.addEventListener("blur", () => {
    const cur = parseInt(input.value, 10);
    const clamped = isNaN(cur) ? min : Math.min(max, Math.max(min, cur));
    nativeInputValueDesc.set.call(input, String(clamped));
  });

  observeControlState(input, wrap, null);
}

function enhanceColorInput(input) {
  if (input.dataset.pwaEnhanced === "1") return;
  input.dataset.pwaEnhanced = "1";

  const wrap = wrapControl(input, "pwa-color-wrap");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "pwa-picker-trigger pwa-color-trigger";

  const syncLabel = () => {
    const val = nativeInputValueDesc.get.call(input) || "#ab9df2";
    trigger.innerHTML = `
      <span class="pwa-color-chip" style="background: ${escapeHTML(val)}"></span>
      <span class="pwa-picker-text tabular">${escapeHTML(val.toUpperCase())}</span>
    `;
  };

  input.type = "hidden";
  wrap.appendChild(trigger);
  hookValueProperty(input, nativeInputValueDesc, syncLabel);
  observeControlState(input, wrap, trigger);
  bindLabelForwarding(input, trigger);
  syncLabel();

  trigger.addEventListener("click", () => {
    const current = nativeInputValueDesc.get.call(input) || "#ab9df2";
    openColorPicker({
      value: current,
      title: getLabelTextFor(input) || "Escolher cor",
      onSelect: (hex) => {
        nativeInputValueDesc.set.call(input, hex);
        syncLabel();
        dispatchValueEvents(input);
      }
    });
  });
}

function enhanceSelect(selectEl) {
  if (selectEl.dataset.pwaEnhanced === "1") return;
  selectEl.dataset.pwaEnhanced = "1";

  const isCompact = selectEl.classList.contains("currency-select") || selectEl.classList.contains("backup-scope-select");
  const wrap = wrapControl(selectEl, `pwa-select-wrap${isCompact ? " pwa-picker-auto pwa-picker-compact" : ""}`);

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = `pwa-picker-trigger pwa-select-trigger${isCompact ? " pwa-trigger-compact" : ""}`;
  trigger.setAttribute("aria-haspopup", "listbox");

  const syncLabel = () => {
    const val = nativeSelectValueDesc.get.call(selectEl);
    const { flatOptions } = readSelectStructure(selectEl);
    const matched = flatOptions.find((o) => o.value === val) || flatOptions[0];
    const text = matched ? matched.label : "Selecionar";
    const iconSvg = matched ? getOptionIconSVG(matched.icon) : "";
    trigger.innerHTML = `<span class="pwa-select-trigger-main">${iconSvg}<span class="pwa-picker-text">${escapeHTML(text)}</span></span>${CHEVRON_SVG}`;
  };

  selectEl.classList.add("pwa-native-select-hidden");
  selectEl.tabIndex = -1;
  selectEl.setAttribute("aria-hidden", "true");
  wrap.appendChild(trigger);

  hookValueProperty(selectEl, nativeSelectValueDesc, syncLabel);
  observeControlState(selectEl, wrap, trigger, syncLabel);
  bindLabelForwarding(selectEl, trigger);
  syncLabel();

  trigger.addEventListener("click", () => {
    if (selectEl.disabled) return;
    const { groups, flatOptions } = readSelectStructure(selectEl);
    if (!flatOptions.length) return;
    const current = nativeSelectValueDesc.get.call(selectEl);
    openSelectPicker({
      groups,
      options: flatOptions,
      value: current,
      title: getLabelTextFor(selectEl) || "Selecionar opção",
      onSelect: (val) => {
        if (val === current) return;
        nativeSelectValueDesc.set.call(selectEl, val);
        syncLabel();
        dispatchValueEvents(selectEl);
      }
    });
  });
}

function enhanceCategoryAutocomplete(input) {
  if (input.dataset.pwaSuggestEnhanced === "1") return;
  input.dataset.pwaSuggestEnhanced = "1";

  const listId = input.getAttribute("list");
  if (!listId) return;
  input.removeAttribute("list");
  input.autocomplete = "off";

  const wrap = input.parentElement;
  if (!wrap) return;
  wrap.classList.add("pwa-suggest-host");

  let dropdown = null;

  const closeDropdown = () => {
    if (dropdown) {
      dropdown.remove();
      dropdown = null;
    }
  };

  const renderDropdown = () => {
    const datalist = document.getElementById(listId);
    if (!datalist) {
      closeDropdown();
      return;
    }
    const query = input.value.trim().toLowerCase();
    const allOpts = Array.from(datalist.options)
      .map((o) => o.value)
      .filter(Boolean);
    const filtered = allOpts
      .filter((v) => !query || v.toLowerCase().includes(query))
      .slice(0, 8);

    if (!filtered.length || (filtered.length === 1 && filtered[0].toLowerCase() === query)) {
      closeDropdown();
      return;
    }

    if (!dropdown) {
      dropdown = document.createElement("div");
      dropdown.className = "pwa-suggest-list";
      wrap.appendChild(dropdown);
    }
    dropdown.innerHTML = "";
    filtered.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pwa-suggest-item";
      btn.textContent = cat;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        nativeInputValueDesc.set.call(input, cat);
        dispatchValueEvents(input);
        closeDropdown();
      });
      dropdown.appendChild(btn);
    });
  };

  // Só mostra sugestões quando o usuário efetivamente interage com o campo
  input.addEventListener("focus", renderDropdown);
  input.addEventListener("input", renderDropdown);
  input.addEventListener("blur", () => {
    setTimeout(closeDropdown, 120);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDropdown();
  });
}

export function enhanceAllNativeControls() {
  if (enhanced) return;
  enhanced = true;

  document.querySelectorAll('input[type="date"]').forEach(enhanceDateInput);
  document.querySelectorAll('input[type="month"]').forEach(enhanceMonthInput);
  document.querySelectorAll('input[type="color"]').forEach(enhanceColorInput);

  document.querySelectorAll('input[type="number"]').forEach((input) => {
    if (input.min === "1" && input.max === "31") {
      enhanceDayOfMonthInput(input);
    } else {
      enhanceNumberStepper(input);
    }
  });

  document.querySelectorAll("select").forEach(enhanceSelect);
  document.querySelectorAll('input[list="categorySuggestions"]').forEach(enhanceCategoryAutocomplete);
}
