export const MIN_TOTAL = 10;
export const MAX_TOTAL = 200;
export const STEP = 5;
export const DEFAULT_TOTAL = 40;

export const MAIN_WEIGHTS = [40, 50, 60, 70, 80, 90, 100];
export const BARS = [10, 15, 20];
export const PLATES = [25, 20, 15, 10, 5, 2.5];

/* Cores e dimensões das anilhas adaptadas ao tema Monokai Pro */
export const PLATE_STYLE = {
  "2.5": { h: 68, w: 20, fill: "#ab9df2", text: "#221f22", font: 20 },
  "5":   { h: 92, w: 24, fill: "#e6e4e7", text: "#221f22", font: 22 },
  "10":  { h: 118, w: 30, fill: "#a9dc76", text: "#221f22", font: 24 },
  "15":  { h: 140, w: 34, fill: "#ffd866", text: "#221f22", font: 26 },
  "20":  { h: 162, w: 38, fill: "#78dce8", text: "#221f22", font: 28 },
  "25":  { h: 176, w: 42, fill: "#ff6188", text: "#221f22", font: 28 }
};

export const BAR_STYLE = {
  10: { shaft: 10, half: 300, inner: 150, collar: 44 },
  15: { shaft: 12, half: 315, inner: 163, collar: 48 },
  20: { shaft: 14, half: 330, inner: 176, collar: 52 }
};

export const STORAGE_KEY = "sos-anilhas-state-v1";
