export default defineBackground(() => {
  // Open Chrome Side Panel directly when clicking the toolbar icon or pressing Alt+Shift+M
  if (browser.sidePanel?.setPanelBehavior) {
    browser.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err: unknown) => {
        console.error('[ContextMD] Error configurando sidePanel:', err);
      });
  }
});
