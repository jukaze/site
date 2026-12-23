class PWAManager {
  constructor() {
    this.deferredPrompt = null;
    this.isInstalled = false;
    this.isIOS = false;
    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.listeners = new Set();
  }

  init() {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    this.isInstalled = isStandalone;
    this.isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      this.emit();
    });

    window.addEventListener('appinstalled', () => {
      this.isInstalled = true;
      this.deferredPrompt = null;
      this.emit();
    });

    window.addEventListener('online', () => {
      this.isOnline = true;
      this.emit();
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.emit();
    });

    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.protocol === 'http:')) {
      const registerSW = () => {
        navigator.serviceWorker
          .register('./sw.js', { scope: './', updateViaCache: 'none' })
          .then(() => {
            navigator.serviceWorker.ready.then(() => {
              this.emit();
            });
          })
          .catch(() => {
            // Silently fail if sandbox restricts SW scope
          });
      };

      if (document.readyState === 'complete') {
        registerSW();
      } else {
        window.addEventListener('load', registerSW);
      }

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        this.emit();
      });
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }

  get canPromptInstall() {
    return !this.isInstalled && Boolean(this.deferredPrompt);
  }

  get showIOSInstallHint() {
    return !this.isInstalled && !this.deferredPrompt && this.isIOS;
  }

  async promptInstall() {
    if (!this.deferredPrompt) return false;
    await this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      this.isInstalled = true;
      this.deferredPrompt = null;
      this.emit();
      return true;
    }
    return false;
  }
}

export const pwa = new PWAManager();
