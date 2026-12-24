import { VALID_THEME_MODES } from "./constants.js";
import { els } from "./dom.js";
import { state } from "./state.js";
import { setStatus } from "./utils.js";
import { hooks } from "./actions.js";

const darkModeQuery =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

export function getSystemTheme() {
  return darkModeQuery && darkModeQuery.matches ? "dark" : "light";
}

export function resolveEffectiveTheme(mode = state.themeMode) {
  if (mode === "light" || mode === "dark") return mode;
  return getSystemTheme();
}

export function syncThemeColorMeta() {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  if (els.metaThemeColor) {
    els.metaThemeColor.setAttribute("content", isDark ? "#2d2a2e" : "#faf4f2");
  }
}

export function applyThemeMode(mode) {
  const normalized = VALID_THEME_MODES.includes(mode) ? mode : "auto";
  state.themeMode = normalized;
  const effective = resolveEffectiveTheme(normalized);
  document.documentElement.setAttribute("data-theme", effective);
  syncThemeColorMeta();
  hooks.syncThemeUI();
  return effective;
}

export function cycleThemeMode() {
  const idx = VALID_THEME_MODES.indexOf(state.themeMode);
  const next = VALID_THEME_MODES[(idx + 1) % VALID_THEME_MODES.length];
  return { mode: next, effective: applyThemeMode(next) };
}

export function updateConnectivityStatus() {
  if (!navigator.onLine) {
    setStatus("Modo offline ativo — alterações continuam salvas localmente.");
  }
}

export function initPWA(onSystemThemeChange) {
  if (darkModeQuery) {
    const handleSchemeChange = () => {
      if (state.themeMode === "auto") {
        const effective = applyThemeMode("auto");
        if (typeof onSystemThemeChange === "function") onSystemThemeChange(effective);
      }
    };
    if (typeof darkModeQuery.addEventListener === "function") {
      darkModeQuery.addEventListener("change", handleSchemeChange);
    } else if (typeof darkModeQuery.addListener === "function") {
      darkModeQuery.addListener(handleSchemeChange);
    }
  }

  window.addEventListener("online", () => {
    updateConnectivityStatus();
    setStatus("Conexão restabelecida.");
  });
  window.addEventListener("offline", updateConnectivityStatus);

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    els.btnInstallApp.classList.remove("hidden");
    hooks.syncHeaderNav();
  });

  els.btnInstallApp.addEventListener("click", async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    const { outcome } = await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    if (outcome === "accepted") {
      els.btnInstallApp.classList.add("hidden");
      hooks.syncHeaderNav();
      setStatus("Instalação do aplicativo iniciada.");
    }
  });

  window.addEventListener("appinstalled", () => {
    state.deferredInstallPrompt = null;
    els.btnInstallApp.classList.add("hidden");
    hooks.syncHeaderNav();
    setStatus("Finanças instalado como aplicativo!");
  });

  if ("serviceWorker" in navigator) {
    if (location.protocol === "http:" || location.protocol === "https:") {
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("./sw.js", { scope: "./", updateViaCache: "none" })
          .then((reg) => {
            reg.update().catch(() => {});
            reg.addEventListener("updatefound", () => {
              const newWorker = reg.installing;
              if (!newWorker) return;
              newWorker.addEventListener("statechange", () => {
                if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                  setStatus("Nova versão do PWA disponível. Recarregue para atualizar.");
                }
              });
            });
          })
          .catch(() => {});
      });
    } else {
      setStatus("Aberto via arquivo local (file://). Para instalar como PWA, sirva via localhost ou HTTPS.");
    }
  }
}
