// Registro leve de callbacks para evitar dependências circulares entre módulos ES
export const hooks = {
  renderAll: () => {},
  applyFiltersAndRender: () => {},
  openEditModal: () => {},
  openInvoiceModal: () => {},
  openTxGroupModal: () => {},
  undoInvoiceLaunch: async () => false,
  closeQuickAddModal: () => {},
  openSettingsModal: () => {},
  closeSettingsModal: () => {},
  closeTrashPage: () => {},
  syncThemeUI: () => {},
  syncHeaderNav: () => {}
};
