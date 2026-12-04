const extensionApi = globalThis.browser ?? globalThis.chrome;
const nativeStatus = document.querySelector("#native-status");
const nativeMode = document.querySelector("#native-mode");
const tabCount = document.querySelector("#tab-count");
const tabSelect = document.querySelector("#tab-select");
const accountName = document.querySelector("#account-name");
const accountUsername = document.querySelector("#account-username");
const accountAvatar = document.querySelector("#account-avatar");
const modeWarning = document.querySelector("#mode-warning");
let currentTabs = [];
const selectButton = document.querySelector("#select-target");
const targetStatus = document.querySelector("#target-status");
const notice = document.querySelector("#notice");

function showTargetStatus(text, isError = false) {
  targetStatus.textContent = text;
  targetStatus.dataset.error = String(isError);
}

function modeLabel(mode) {
  if (mode === "web") return "Web Mode";
  if (mode === "desktop") return "Desktop Mode";
  return "Unknown";
}

async function refreshStatus() {
  try {
    const status = await extensionApi.runtime.sendMessage({ type: "get-extension-status" });
    const tabs = status.tabs ?? [];
    currentTabs = tabs;
    nativeStatus.textContent = status.nativeStatus;
    nativeMode.textContent = modeLabel(status.nativeMode);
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
        const username = tab.username ? ` (@${tab.username})` : "";
        option.textContent = `${account}${username} · tab ${tab.tabId}${active}`;
        option.disabled = !tab.accountId;
        option.selected = tab.selected;
        option.title = tab.accountError ?? "";
        tabSelect.append(option);
      }
    }

    const target = status.selectedTarget;
    if (target) {
      accountName.textContent = target.accountName || "Discord account";
      accountUsername.textContent = target.username ? `@${target.username}` : "";
      if (target.avatarUrl) {
        accountAvatar.src = target.avatarUrl;
        accountAvatar.alt = `${target.accountName || "Discord"} avatar`;
        accountAvatar.hidden = false;
      } else {
        accountAvatar.hidden = true;
      }
      showTargetStatus(`Selected tab ${target.tabId}${target.tabTitle ? ` · ${target.tabTitle}` : ""}`);
    } else {
      accountName.textContent = "Choose a Discord account from the list.";
      accountUsername.textContent = "";
      accountAvatar.hidden = true;
      showTargetStatus(status.lastError ? `Selection cleared: ${status.lastError}` : "No target selected.", Boolean(status.lastError));
    }
    updateSelectButton();

    modeWarning.hidden = status.nativeMode !== "desktop";
    if (status.nativeStatus !== "connected") {
      notice.textContent = "The desktop Native Messaging host is not connected. Open Better RPC and select Web Mode.";
    } else if (status.nativeMode === "desktop") {
      notice.textContent = "Desktop Mode is active. Switch to Web Mode in Better RPC to publish from Discord Web.";
    } else {
      notice.textContent = "Connected. Better RPC publishes through the local Discord desktop client using the selected Discord Web account.";
    }
  } catch {
    nativeStatus.textContent = "Unavailable";
    nativeMode.textContent = "Unknown";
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
