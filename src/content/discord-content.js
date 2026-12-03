(() => {
  const extensionApi = globalThis.browser ?? globalThis.chrome;

  function reportTabState(phase) {
    extensionApi.runtime.sendMessage({
      type: "discord-tab-state",
      phase,
      visible: document.visibilityState === "visible",
      focused: document.hasFocus()
    });
  }

  reportTabState("loaded");

  document.addEventListener("visibilitychange", () => {
    reportTabState("visibilitychange");
  });

  window.addEventListener("focus", () => {
    reportTabState("focus");
  });

  window.addEventListener("blur", () => {
    reportTabState("blur");
  });

  window.addEventListener("pagehide", () => {
    reportTabState("pagehide");
  });
})();
