import {
  BARS,
  DEFAULT_TOTAL,
  MAX_TOTAL,
  MIN_TOTAL,
  STEP,
  STORAGE_KEY
} from "./constants.js";

export function loadState() {
  const fallback = { total: DEFAULT_TOTAL, manualBar: null };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;

    const data = JSON.parse(raw);
    const total =
      typeof data.total === "number" &&
      data.total >= MIN_TOTAL &&
      data.total <= MAX_TOTAL &&
      data.total % STEP === 0
        ? data.total
        : DEFAULT_TOTAL;

    const manualBar =
      data.manualBar === null || BARS.includes(data.manualBar)
        ? data.manualBar
        : null;

    return { total, manualBar };
  } catch {
    return fallback;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ total: state.total, manualBar: state.manualBar })
    );
  } catch {
    // Ignora erros de armazenamento indisponível ou cheio
  }
}
