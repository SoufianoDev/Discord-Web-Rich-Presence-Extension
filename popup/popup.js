const extensionApi = globalThis.browser ?? globalThis.chrome;
const nativeStatus = document.querySelector("#native-status");
const tabCount = document.querySelector("#tab-count");
const tabSelect = document.querySelector("#tab-select");
const accountName = document.querySelector("#account-name");
let currentTabs = [];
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
    currentTabs = tabs;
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
      for (const tab of tabs) {
        const option = document.createElement("option");
        option.value = String(tab.tabId);
        const active = tab.active ? " · active" : "";
        const account = tab.accountName ?? "Signed-in account unavailable";
        option.textContent = `${account} · tab ${tab.tabId} · window ${tab.windowId ?? "?"}${active}`;
        option.disabled = !tab.accountId;
        option.selected = tab.selected;
        option.title = tab.accountError ?? "";
        tabSelect.append(option);
      }
    }

    if (status.selectedTarget) {
      accountName.textContent = `Selected account: ${status.selectedTarget.accountName}`;
      showTargetStatus(`Selected tab ${status.selectedTarget.tabId}`);
    } else {
      accountName.textContent = "Choose a Discord account from the list.";
      showTargetStatus("No target selected.");
    }
    updateSelectButton();

    notice.textContent = status.nativeStatus === "connected"
      ? "Connected to Better Rich Presence. Select the signed-in Discord Web account below."
      : "The desktop Native Messaging host is not connected.";
  } catch {
    nativeStatus.textContent = "Unavailable";
    notice.textContent = "The extension could not read its background status.";
  }
}

function updateSelectButton() {
  const selectedTab = currentTabs.find((tab) => tab.tabId === Number(tabSelect.value));
  selectButton.disabled = !selectedTab?.accountId;
  if (selectedTab?.accountId) {
    if (targetStatus.dataset.error === "true") showTargetStatus("No target selected.");
  } else if (selectedTab?.accountError) {
    showTargetStatus(selectedTab.accountError, true);
  }
}

tabSelect.addEventListener("change", updateSelectButton);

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
      tabId
    });
    if (!result?.ok) {
      showTargetStatus(result?.error ?? "Could not select this tab.", true);
    } else {
      showTargetStatus(`Target set to ${result.selectedTarget.accountName}`);
      await refreshStatus();
    }
  } catch {
    showTargetStatus("Could not contact the extension background.", true);
  }
  selectButton.disabled = false;
});

refreshStatus();