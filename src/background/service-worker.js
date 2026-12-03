/* global PresenceProtocol */
const extensionApi = globalThis.browser ?? globalThis.chrome;

if (!globalThis.PresenceProtocol) {
  importScripts("../shared/protocol.js");
}
const nativeHostName = "com.soufianodev.better_rich_presence";
const nativeRetryDelay = 5000;

let nativePort = null;
let nativeStatus = "not-connected";
let lastNativeAttempt = 0;
const discordTabs = new Map();

function isDiscordSender(sender) {
  try {
    return sender?.tab?.url && new URL(sender.tab.url).origin === "https://discord.com";
  } catch {
    return false;
  }
}

function connectNativeHost() {
  if (nativePort) {
    return true;
  }

  if (Date.now() - lastNativeAttempt < nativeRetryDelay) {
    return false;
  }

  lastNativeAttempt = Date.now();

  try {
    nativeStatus = "connecting";
    nativePort = extensionApi.runtime.connectNative(nativeHostName);

    nativePort.onMessage.addListener((message) => {
      if (
        message &&
        message.protocolVersion === PresenceProtocol.protocolVersion &&
        message.type === "host-status" &&
        typeof message.status === "string"
      ) {
        nativeStatus = message.status === "ready" ? "connected" : "unavailable";
      }
    });

    nativePort.onDisconnect.addListener(() => {
      nativePort = null;
      nativeStatus = "unavailable";
    });

    nativePort.onDisconnect.addListener(() => {
      // Accessing lastError here consumes the browser's connection error.
      void extensionApi.runtime.lastError;
    });

    nativePort.postMessage({
      protocolVersion: PresenceProtocol.protocolVersion,
      type: "hello",
      client: "discord-web-rich-presence-extension"
    });

    return true;
  } catch {
    nativePort = null;
    nativeStatus = "unavailable";
    return false;
  }
}

function postToNativeHost(payload) {
  if (!payload || !connectNativeHost() || !nativePort) {
    return false;
  }

  try {
    nativePort.postMessage(payload);
    return true;
  } catch {
    nativePort = null;
    nativeStatus = "unavailable";
    return false;
  }
}

extensionApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "get-extension-status") {
    sendResponse({
      nativeStatus,
      trackedDiscordTabs: discordTabs.size,
      accountIdentification: "unavailable"
    });
    return false;
  }

  if (message?.type !== "discord-tab-state" || !isDiscordSender(sender)) {
    return false;
  }

  const payload = PresenceProtocol.toNativeTabState(message, sender.tab);
  if (!payload) {
    sendResponse({ ok: false });
    return false;
  }

  discordTabs.set(sender.tab.id, payload.tab);
  const delivered = postToNativeHost(payload);
  sendResponse({ ok: true, nativeStatus, delivered });
  return false;
});

extensionApi.tabs.onRemoved.addListener((tabId) => {
  if (!discordTabs.delete(tabId)) {
    return;
  }

  postToNativeHost(PresenceProtocol.toNativeTabClosed(tabId));
});
