const extensionApi = globalThis.browser ?? globalThis.chrome;
const nativeStatus = document.querySelector("#native-status");
const tabCount = document.querySelector("#tab-count");
const tabSelect = document.querySelector("#tab-select");
const accountLabel = document.querySelector("#account-label");
const selectButton = document.querySelector("#select-target");
const targetStatus = document.querySelector("#target-status");
const notice = document.querySelector("#notice");

function showTargetStatus(text, isError = false) {
  targetStatus.textContent = text;
  targetStatus.dataset.error = String(isError);
}

async function refreshStatus() {
  try {
    const status = await extensionApi.runtime.sendMessage({ type: "get-extension-status" });
    const tabs = status.tabs ?? [];
    nativeStatus.textContent = status.nativeStatus;
    tabCount.textContent = String(tabs.length);
    tabSelect.replaceChildren();

    if (!tabs.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No Discord Web tab found";
      tabSelect.append(option);
      tabSelect.disabled = true;
      selectButton.disabled = true;
    } else {
      tabSelect.disabled = false;
      selectButton.disabled = false;
      for (const tab of tabs) {
        const option = document.createElement("option");
        option.value = String(tab.tabId);
        const active = tab.active ? " · active" : "";
        const label = tab.accountLabel ? ` · ${tab.accountLabel}` : "";
        option.textContent = `Tab ${tab.tabId} · window ${tab.windowId ?? "?"}${active}${label}`;
        option.selected = tab.selected;
        tabSelect.append(option);
      }
    }

    if (status.selectedTarget) {
      accountLabel.value = status.selectedTarget.accountLabel ?? "";
      showTargetStatus(`Selected tab ${status.selectedTarget.tabId}`);
    } else {
      accountLabel.value = "";
      showTargetStatus("No target selected.");
    }

    notice.textContent = status.nativeStatus === "connected"
      ? "Connected to Better Rich Presence."
      : "The desktop Native Messaging host is not connected.";
  } catch {
    nativeStatus.textContent = "Unavailable";
    notice.textContent = "The extension could not read its background status.";
  }
}

selectButton.addEventListener("click", async () => {
  const tabId = Number(tabSelect.value);
  if (!Number.isSafeInteger(tabId)) {
    showTargetStatus("Choose an open Discord Web tab.", true);
    return;
  }

  selectButton.disabled = true;
  try {
    const result = await extensionApi.runtime.sendMessage({
      type: "select-discord-tab",
      tabId,
      accountLabel: accountLabel.value
    });
    if (!result?.ok) {
      showTargetStatus(result?.error ?? "Could not select this tab.", true);
    } else {
      showTargetStatus(`Target set to tab ${result.selectedTarget.tabId}`);
      await refreshStatus();
    }
  } catch {
    showTargetStatus("Could not contact the extension background.", true);
  }
  selectButton.disabled = false;
});

refreshStatus();
