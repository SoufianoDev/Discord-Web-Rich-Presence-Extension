const extensionApi = globalThis.browser ?? globalThis.chrome;

const nativeStatus = document.querySelector("#native-status");
const tabCount = document.querySelector("#tab-count");
const accountStatus = document.querySelector("#account-status");
const notice = document.querySelector("#notice");

async function refreshStatus() {
  try {
    const status = await extensionApi.runtime.sendMessage({ type: "get-extension-status" });
    nativeStatus.textContent = status.nativeStatus;
    tabCount.textContent = String(status.trackedDiscordTabs);
    accountStatus.textContent = "Not available";

    if (status.nativeStatus === "connected") {
      notice.textContent = "Connected to Better Rich Presence.";
    } else {
      notice.textContent = "The desktop Native Messaging host is not connected yet.";
    }
  } catch {
    nativeStatus.textContent = "Unavailable";
    notice.textContent = "The extension could not read its background status.";
  }
}

refreshStatus();
