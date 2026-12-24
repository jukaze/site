// Registro leve de callbacks para evitar dependências circulares entre módulos ES
export const hooks = {
  renderAll: () => {},
  applyFiltersAndRender: () => {},
  openEditModal: () => {},
  openInvoiceModal: () => {},
  undoInvoiceLaunch: async () => false,
  closeQuickAddModal: () => {},
  closeSettingsModal: () => {},
  syncThemeUI: () => {},
  syncHeaderNav: () => {}
};
