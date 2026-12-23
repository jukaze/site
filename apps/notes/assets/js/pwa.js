import { el } from './dom.js';
import { ui } from './state.js';

/* =========================================================
   STATUS ONLINE / OFFLINE & INSTALAÇÃO PWA
   ========================================================= */
export function updateOnlineStatus() {
  if (!el.offlineBanner) return;
  el.offlineBanner.classList.toggle('hidden', navigator.onLine);
}

export function setupPwaInstall() {
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());

  const setInstallVisible = (visible) => {
    el.installPwaBtn.classList.toggle('hidden', !visible);
    if (el.settingsAppSection) {
      el.settingsAppSection.classList.toggle('hidden', !visible);
    }
  };

  if (!isStandalone && isIOS) {
    setInstallVisible(true);
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ui.deferredInstallPrompt = e;
    if (!isStandalone) {
      setInstallVisible(true);
    }
  });

  window.addEventListener('appinstalled', () => {
    ui.deferredInstallPrompt = null;
    setInstallVisible(false);
  });

  el.installPwaBtn.addEventListener('click', async () => {
    if (ui.deferredInstallPrompt) {
      ui.deferredInstallPrompt.prompt();
      const { outcome } = await ui.deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        setInstallVisible(false);
      }
      ui.deferredInstallPrompt = null;
    } else if (isIOS) {
      el.iosInstallModal.classList.remove('hidden');
    }
  });

  el.closeIosInstallBtn.addEventListener('click', () => {
    el.iosInstallModal.classList.add('hidden');
  });
}

export function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch((err) => {
        console.warn('Falha ao registrar Service Worker:', err);
      });
    });
  }
}
