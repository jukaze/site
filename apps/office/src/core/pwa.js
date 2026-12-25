// Registro isolado do Service Worker, instalação PWA, status offline e trava mobile

let deferredInstallPrompt = null;
const installListeners = new Set();
const onlineListeners = new Set();

export function initPWA() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      // Escopo relativo './' evita conflito com outros PWAs no mesmo domínio
      navigator.serviceWorker
        .register('./sw.js', { scope: './' })
        .catch(() => {
          // Ambiente local sem HTTPS/SW continua funcionando normalmente
        });
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installListeners.forEach((fn) => fn(getInstallState()));
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installListeners.forEach((fn) => fn(getInstallState()));
  });

  window.addEventListener('online', () => onlineListeners.forEach((fn) => fn(true)));
  window.addEventListener('offline', () => onlineListeners.forEach((fn) => fn(false)));
}

export function getInstallState() {
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  return {
    isStandalone,
    canInstall: Boolean(deferredInstallPrompt) && !isStandalone,
  };
}

export function onInstallChange(fn) {
  installListeners.add(fn);
  return () => installListeners.delete(fn);
}

export function onOnlineChange(fn) {
  onlineListeners.add(fn);
  return () => onlineListeners.delete(fn);
}

export async function promptInstall() {
  if (!deferredInstallPrompt) return false;
  deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  if (outcome === 'accepted') {
    deferredInstallPrompt = null;
    installListeners.forEach((fn) => fn(getInstallState()));
    return true;
  }
  return false;
}

export function isOnline() {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

export function isMobileDevice() {
  const ua = (navigator.userAgent || '').toLowerCase();
  const mobileUA = /android|iphone|ipod|ipad|mobile|blackberry|iemobile|opera mini/.test(ua);
  const narrow = window.matchMedia('(max-width: 760px)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 900;
  return (mobileUA && window.innerWidth < 900) || narrow || coarse;
}
