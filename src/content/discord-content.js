(() => {
  const extensionApi = globalThis.browser ?? globalThis.chrome;

  function reportTabState(phase) {
    try {
      const result = extensionApi.runtime.sendMessage({
        type: "discord-tab-state",
        phase,
        visible: document.visibilityState === "visible",
        focused: document.hasFocus(),
        title: document.title
      });
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {}
  }

  reportTabState("loaded");
  document.addEventListener("visibilitychange", () => reportTabState("visibilitychange"));
  window.addEventListener("focus", () => reportTabState("focus"));
  window.addEventListener("blur", () => reportTabState("blur"));

  const title = document.querySelector("title");
  if (title) {
    let lastTitle = document.title;
    new MutationObserver(() => {
      if (document.title === lastTitle) return;
      lastTitle = document.title;
      reportTabState("title");
    }).observe(title, { childList: true, subtree: true, characterData: true });
  }
})();
