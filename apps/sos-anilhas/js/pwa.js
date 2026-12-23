export function initPwa({ installBtn }) {
  const canUseSw =
    "serviceWorker" in navigator &&
    (location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1");

  if (canUseSw) {
    window.addEventListener("load", () => {
      // Registra com escopo explícito relativo para não colidir com outros apps no mesmo domínio
      navigator.serviceWorker
        .register("./sw.js", { scope: "./" })
        .catch(() => {});
    });
  }

  if (!installBtn) return;

  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installBtn.hidden = false;
  });

  installBtn.addEventListener("click", () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(() => {
      deferredPrompt = null;
      installBtn.hidden = true;
    });
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installBtn.hidden = true;
  });
}
