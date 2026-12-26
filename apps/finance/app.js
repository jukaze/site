import { els } from "./js/dom.js";
import { hooks } from "./js/actions.js";
import { initToastEvents, todayISO } from "./js/utils.js";
import {
  applyThemeMode,
  initPWA,
  updateConnectivityStatus
} from "./js/pwa.js";
import { initStorageEvents, loadFromStorage } from "./js/storage.js";
import { initChartEvents } from "./js/charts.js";
import { applyFiltersAndRender, initTransactionEvents } from "./js/transactions.js";
import { initCreditEvents, undoInvoiceLaunch } from "./js/credit.js";
import { initSubscriptionEvents } from "./js/subscriptions.js";
import {
  closeQuickAddModal,
  closeSettingsModal,
  hasSeenWelcome,
  initModalEvents,
  openEditModal,
  openInvoiceModal,
  openSettingsModal,
  openTxGroupModal,
  openWelcomeModal
} from "./js/modals.js";
import {
  initUIEvents,
  renderAll,
  rerenderVisibleCharts,
  syncDesktopHeaderNavLayout,
  syncThemeUI
} from "./js/ui.js";
import { enhanceAllNativeControls } from "./js/pickers.js";
import { initSimilarEvents } from "./js/similar.js";
import { initRetrospectiveEvents } from "./js/retrospective.js";
import { initTrashEvents, closeTrashPage } from "./js/trash.js";

// Registra callbacks compartilhados entre módulos
hooks.renderAll = renderAll;
hooks.applyFiltersAndRender = applyFiltersAndRender;
hooks.openEditModal = openEditModal;
hooks.openInvoiceModal = openInvoiceModal;
hooks.openTxGroupModal = openTxGroupModal;
hooks.undoInvoiceLaunch = undoInvoiceLaunch;
hooks.closeQuickAddModal = closeQuickAddModal;
hooks.openSettingsModal = openSettingsModal;
hooks.closeSettingsModal = closeSettingsModal;
hooks.closeTrashPage = closeTrashPage;
hooks.syncThemeUI = syncThemeUI;
hooks.syncHeaderNav = syncDesktopHeaderNavLayout;

// Inicializa eventos dos módulos
initToastEvents();
initModalEvents();
initStorageEvents();
initChartEvents();
initTransactionEvents();
initCreditEvents();
initSubscriptionEvents();
initSimilarEvents();
initRetrospectiveEvents();
initTrashEvents();
initUIEvents();
initPWA(() => {
  rerenderVisibleCharts();
});

// Substitui seletores nativos pelos componentes do PWA
enhanceAllNativeControls();

// Bootstrap inicial (IndexedDB assíncrono)
async function bootstrapApp() {
  els.newDate.value = todayISO();
  els.mNewDate.value = todayISO();
  const restored = await loadFromStorage();
  if (!restored) {
    applyThemeMode("auto");
  } else {
    syncThemeUI();
  }
  updateConnectivityStatus();
  renderAll(false);
  if (!(await hasSeenWelcome())) {
    openWelcomeModal();
  }
}

bootstrapApp();
