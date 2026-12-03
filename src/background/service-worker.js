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

const tabStateReady = extensionApi.storage.session
  .get("trackedDiscordTabs")
  .then(({ trackedDiscordTabs = [] }) => {
    for (const [tabId, state] of trackedDiscordTabs) {
      if (Number.isSafeInteger(tabId) && state && typeof state.visible === "boolean") {
        discordTabs.set(tabId, state);
      }
    }
  })
  .catch(() => {});

async function persistTabStates() {
  try {
    await extensionApi.storage.session.set({
      trackedDiscordTabs: [...discordTabs.entries()]
    });
  } catch {
    // The in-memory state still works if session storage is unavailable.
  }
}

function isDiscordSender(sender) {
  try {
    const documentUrl = sender?.url ?? sender?.tab?.url;
    return documentUrl && new URL(documentUrl).origin === "https://discord.com";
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
      const error = extensionApi.runtime.lastError;
      nativePort = null;
      nativeStatus = error ? "unavailable" : "not-connected";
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
    tabStateReady.then(() => {
      sendResponse({
        nativeStatus,
        trackedDiscordTabs: discordTabs.size,
        accountIdentification: "unavailable"
      });
    });
    return true;
  }

  if (message?.type !== "discord-tab-state" || !isDiscordSender(sender)) {
    return false;
  }

  tabStateReady.then(async () => {
    const tabId = sender.tab?.id;

    if (message.phase === "pagehide") {
      if (discordTabs.delete(tabId)) {
        await persistTabStates();
        postToNativeHost(PresenceProtocol.toNativeTabClosed(tabId));
      }
      sendResponse({ ok: true, nativeStatus, delivered: false });
      return;
    }

    const payload = PresenceProtocol.toNativeTabState(message, sender.tab);
    if (!payload) {
      sendResponse({ ok: false });
      return;
    }

    discordTabs.set(tabId, payload.tab);
    await persistTabStates();
    const delivered = postToNativeHost(payload);
    sendResponse({ ok: true, nativeStatus, delivered });
  });
  return true;
});

extensionApi.tabs.onRemoved.addListener((tabId) => {
  tabStateReady.then(async () => {
    if (!discordTabs.delete(tabId)) {
      return;
    }

    await persistTabStates();
    postToNativeHost(PresenceProtocol.toNativeTabClosed(tabId));
  });
});
