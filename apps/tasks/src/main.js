import { createCalendarView } from './components/CalendarView.js';
import { createMobileHeader, createMobileMenuOverlay, createMobileSearchOverlay } from './components/MobileNav.js';
import { PromptComposer } from './components/PromptComposer.js';
import { createSettingsView } from './components/SettingsView.js';
import { createSidebarShell } from './components/Sidebar.js';
import { closeTaskMenu } from './components/TaskCard.js';
import { createTaskDetailView } from './components/TaskDetailView.js';
import { createTaskListView } from './components/TaskList.js';
import { checkAutoWelcome } from './components/WelcomeModal.js';
import { ICONS } from './core/icons.js';
import { notifications } from './core/notifications.js';
import { pwa } from './core/pwa.js';
import { store } from './core/store.js';
import { theme } from './core/theme.js';
import { el, iconEl } from './core/utils.js';

const root = document.getElementById('app');
const promptComposer = new PromptComposer();

// Persistent search input elements so typing never loses focus across re-renders
const desktopSearchInput = el('input', {
  type: 'search',
  placeholder: 'Buscar tarefas...',
  'aria-label': 'Buscar tarefas',
  value: store.ui.searchQuery,
  onInput: (e) => {
    store.setSearchQuery(e.target.value);
  },
  onKeydown: (e) => {
    if (e.key === 'Escape') {
      store.setSearchQuery('');
      desktopSearchInput.value = '';
      desktopSearchInput.blur();
    }
  },
});

const mobileSearchInput = el('input', {
  type: 'search',
  placeholder: 'Buscar por título, tag, data...',
  'aria-label': 'Buscar tarefas',
  value: store.ui.searchQuery,
  onInput: (e) => {
    const val = e.target.value;
    store.ui.searchQuery = val;
    if (currentMobileSearchOverlay && currentMobileSearchOverlay._updateResults) {
      currentMobileSearchOverlay._updateResults(val);
    }
  },
});

// Persistent main workspace DOM skeleton so prompt textarea keeps focus
const workspaceScroll = el('main', { className: 'workspace-scroll', id: 'main-content' });
const promptDockInner = el('div', { className: 'prompt-dock-inner' });
promptDockInner.appendChild(promptComposer.mount());
const promptDock = el('div', { className: 'prompt-dock' }, [promptDockInner]);

const mainWorkspace = el('div', { className: 'main-workspace' }, [
  workspaceScroll,
  promptDock,
]);

let currentSidebar = null;
let currentMobileHeader = null;
let currentMobileMenuOverlay = null;
let currentMobileSearchOverlay = null;
let currentDetailOverlay = null;
let offlineBanner = null;
let lastOverlayMode = null;

function syncOfflineBanner() {
  if (!pwa.isOnline) {
    if (!offlineBanner) {
      offlineBanner = el('div', { className: 'offline-toast', role: 'status' }, [
        iconEl(ICONS.wifiOff),
        document.createTextNode('Modo offline — alterações salvas neste dispositivo'),
      ]);
      document.body.appendChild(offlineBanner);
    }
  } else if (offlineBanner) {
    offlineBanner.remove();
    offlineBanner = null;
  }
}

function render() {
  closeTaskMenu();

  // Sync input values cleanly
  if (desktopSearchInput.value !== store.ui.searchQuery && document.activeElement !== desktopSearchInput) {
    desktopSearchInput.value = store.ui.searchQuery;
  }
  if (mobileSearchInput.value !== store.ui.searchQuery && document.activeElement !== mobileSearchInput) {
    mobileSearchInput.value = store.ui.searchQuery;
  }

  // Ensure persistent workspace container is mounted
  if (!root.contains(mainWorkspace)) {
    root.appendChild(mainWorkspace);
  }

  // Desktop Sidebar (persistent shell keeps search input focused)
  if (!currentSidebar) {
    currentSidebar = createSidebarShell(desktopSearchInput);
    root.insertBefore(currentSidebar, mainWorkspace);
  } else {
    currentSidebar._update();
  }

  // Mobile Header
  const nextHeader = createMobileHeader();
  if (currentMobileHeader) {
    currentMobileHeader.replaceWith(nextHeader);
  } else {
    mainWorkspace.insertBefore(nextHeader, workspaceScroll);
  }
  currentMobileHeader = nextHeader;

  // Main Task List, Calendar View, or Settings View
  workspaceScroll.innerHTML = '';
  if (store.ui.activeCategory === 'calendar') {
    workspaceScroll.appendChild(createCalendarView(promptComposer));
  } else if (store.ui.activeCategory === 'settings') {
    workspaceScroll.appendChild(createSettingsView());
  } else {
    workspaceScroll.appendChild(createTaskListView());
  }

  // Show prompt dock on active categories (hide on Trash, Settings & desktop search results)
  const hidePrompt =
    store.ui.activeCategory === 'trash' ||
    store.ui.activeCategory === 'settings' ||
    (Boolean(store.ui.searchQuery.trim()) && window.innerWidth >= 768);
  promptDock.style.display = hidePrompt ? 'none' : 'flex';
  promptComposer.refresh();

  // Mobile Menu Overlay
  const nextMenu = createMobileMenuOverlay();
  if (currentMobileMenuOverlay) {
    currentMobileMenuOverlay.replaceWith(nextMenu);
  } else {
    document.body.appendChild(nextMenu);
  }
  currentMobileMenuOverlay = nextMenu;

  // Mobile Search Overlay (preserve live focus when already open)
  if (store.ui.mobileOverlay === 'search' && lastOverlayMode === 'search' && currentMobileSearchOverlay) {
    if (currentMobileSearchOverlay._updateResults) {
      currentMobileSearchOverlay._updateResults(store.ui.searchQuery);
    }
  } else {
    const nextSearch = createMobileSearchOverlay(mobileSearchInput);
    if (currentMobileSearchOverlay) {
      currentMobileSearchOverlay.replaceWith(nextSearch);
    } else {
      document.body.appendChild(nextSearch);
    }
    currentMobileSearchOverlay = nextSearch;
  }
  lastOverlayMode = store.ui.mobileOverlay;

  // Detail View Overlay
  if (currentDetailOverlay) {
    if (currentDetailOverlay._cleanup) currentDetailOverlay._cleanup();
    currentDetailOverlay.remove();
    currentDetailOverlay = null;
  }
  if (store.ui.editingTaskId) {
    const detail = createTaskDetailView(store.ui.editingTaskId);
    if (detail) {
      currentDetailOverlay = detail;
      document.body.appendChild(detail);
    }
  }

  syncOfflineBanner();
}

// Re-render on state, PWA, notifications, or theme changes
store.subscribe(render);
pwa.subscribe(render);
notifications.subscribe(render);
theme.subscribe(render);

// Keyboard shortcut: Ctrl/Cmd+K focuses search on desktop, opens search on mobile
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (window.innerWidth >= 768) {
      desktopSearchInput.focus();
      desktopSearchInput.select();
    } else {
      store.setMobileOverlay('search');
    }
  }
});

// Re-check expired trash items & overdue recurring counts periodically
setInterval(() => {
  if (!store.ready) return;
  store.purgeExpiredTrash(true);
  store.syncOverdueCounts(true);
}, 60 * 1000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && store.ready) {
    store.syncOverdueCounts(true);
  }
});

// Initial viewport resize handling (desktop <-> mobile)
let wasDesktop = window.innerWidth >= 768;
window.addEventListener('resize', () => {
  const isDesktop = window.innerWidth >= 768;
  if (isDesktop !== wasDesktop) {
    wasDesktop = isDesktop;
    if (isDesktop && store.ui.mobileOverlay) {
      store.ui.mobileOverlay = null;
    }
    render();
  }
});

// Clear auto-scheduled calendar date if user navigates away from calendar without creating a task
store.onCategoryChange((newCategory, prevCategory) => {
  if (prevCategory === 'calendar' && newCategory !== 'calendar') {
    promptComposer.clearCalendarSchedule();
  }
});

// Keep the main UI anchored on Android and lift ONLY the task input dock with the virtual keyboard
function setupVirtualKeyboardHandling() {
  const docEl = document.documentElement;
  let baselineHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  let vkHeight = 0;
  let lastFocusWasPrompt = false;
  let blurTimer = null;

  // Opt into VirtualKeyboard API overlaysContent so Chrome Android reports exact keyboard height
  // via both geometrychange (boundingRect.height) and CSS env(keyboard-inset-height) without panning/resizing the UI.
  const vk = typeof navigator !== 'undefined' && navigator.virtualKeyboard ? navigator.virtualKeyboard : null;
  if (vk) {
    try {
      vk.overlaysContent = true;
    } catch {
      // ignore unsupported environments
    }
  }

  const readVkHeight = () => {
    if (!vk || !vk.boundingRect) return 0;
    return Math.max(0, Math.round(vk.boundingRect.height || 0));
  };

  const hasBlockingOverlay = () =>
    Boolean(
      document.querySelector('.detail-overlay') ||
        document.querySelector('.mobile-overlay.open') ||
        document.querySelector('.modal-backdrop')
    );

  const isPromptFocused = () => {
    const active = document.activeElement;
    return Boolean(active && promptDock.contains(active));
  };

  const updateKeyboardOffset = () => {
    const isMobile = window.innerWidth < 768;
    if (!isMobile) {
      docEl.style.setProperty('--kb-offset', '0px');
      docEl.style.setProperty('--prompt-kb-offset', '0px');
      promptDock.classList.remove('kb-active', 'prompt-focused');
      return;
    }

    const active = document.activeElement;
    const isEditable =
      active &&
      (active.tagName === 'TEXTAREA' ||
        active.tagName === 'INPUT' ||
        active.isContentEditable);

    vkHeight = readVkHeight();

    let vvOffset = 0;
    const vv = window.visualViewport;
    if (vv) {
      if (!isEditable && vkHeight === 0) {
        baselineHeight = Math.max(baselineHeight, window.innerHeight, vv.height);
      }
      const layoutHeight = Math.max(window.innerHeight, baselineHeight);
      const rawOffset = Math.max(0, Math.round(layoutHeight - (vv.height + vv.offsetTop)));
      vvOffset = rawOffset > 80 ? rawOffset : 0;
    }

    const kbOffset = Math.max(vkHeight, vvOffset);
    docEl.style.setProperty('--kb-offset', `${kbOffset}px`);

    const focusInPrompt = isPromptFocused();
    const blocked = hasBlockingOverlay();

    if (focusInPrompt && !blocked) {
      promptDock.classList.add('prompt-focused');
    } else if (!lastFocusWasPrompt || blocked) {
      promptDock.classList.remove('prompt-focused');
    }

    if (kbOffset > 0 && !blocked && (focusInPrompt || lastFocusWasPrompt)) {
      docEl.style.setProperty('--prompt-kb-offset', `${kbOffset}px`);
      promptDock.classList.add('kb-active');
    } else {
      docEl.style.setProperty('--prompt-kb-offset', '0px');
      promptDock.classList.remove('kb-active');
      if (kbOffset === 0 && !focusInPrompt) {
        lastFocusWasPrompt = false;
        promptDock.classList.remove('prompt-focused');
      }
    }
  };

  if (vk && typeof vk.addEventListener === 'function') {
    vk.addEventListener('geometrychange', () => {
      updateKeyboardOffset();
    });
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateKeyboardOffset);
    window.visualViewport.addEventListener('scroll', updateKeyboardOffset);
  }

  window.addEventListener('resize', () => {
    const active = document.activeElement;
    if ((!active || !['INPUT', 'TEXTAREA'].includes(active.tagName)) && readVkHeight() === 0) {
      baselineHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    }
    updateKeyboardOffset();
  });

  document.addEventListener('focusin', (e) => {
    if (blurTimer) {
      clearTimeout(blurTimer);
      blurTimer = null;
    }
    const target = e.target;
    if (target && promptDock.contains(target)) {
      lastFocusWasPrompt = true;
      promptDock.classList.add('prompt-focused');
    } else if (
      target &&
      (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)
    ) {
      lastFocusWasPrompt = false;
      promptDock.classList.remove('prompt-focused', 'kb-active');
      docEl.style.setProperty('--prompt-kb-offset', '0px');
    }
    updateKeyboardOffset();
    setTimeout(updateKeyboardOffset, 50);
    setTimeout(updateKeyboardOffset, 220);
  });

  document.addEventListener('focusout', () => {
    if (blurTimer) clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      blurTimer = null;
      if (!isPromptFocused()) {
        lastFocusWasPrompt = false;
      }
      updateKeyboardOffset();
    }, 100);
  });
}

setupVirtualKeyboardHandling();

// Initialize IndexedDB store (with one-time legacy migration), theme, PWA, notifications, and render app
async function bootstrap() {
  try {
    await store.init();
  } catch (err) {
    console.warn('Falha ao inicializar banco de dados local:', err);
  }
  await theme.init();
  pwa.init();
  await notifications.init();
  render();
  await checkAutoWelcome();
}

bootstrap();
