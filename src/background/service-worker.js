/* global PresenceProtocol */
const extensionApi = globalThis.browser ?? globalThis.chrome;
if (!globalThis.PresenceProtocol && typeof importScripts === "function") {
  importScripts("../shared/protocol.js");
}

const nativeHostName = "com.soufianodev.better_rich_presence";
const nativeRetryDelay = 3000;
const nativeReconnectDelays = [30000, 60000, 120000, 300000];
const nativeReconnectAlarm = "native-host-reconnect";
const heartbeatAlarm = "native-host-heartbeat";
const storageArea = extensionApi.storage.session ?? extensionApi.storage.local;

let nativePort = null;
let nativeStatus = "not-connected";
let nativeMode = "unknown";
let lastNativeAttempt = 0;
let nativeReconnectAttempt = 0;
let nativeReconnectScheduled = false;
let lastError = null;
let selectedTarget = null;
let targetSelectionGeneration = 0;
const discordTabs = new Map();

const restored = storageArea.get(["trackedDiscordTabs", "selectedTarget"])
  .then(async ({ trackedDiscordTabs = [], selectedTarget: savedTarget = null }) => {
    for (const [tabId, state] of trackedDiscordTabs) {
      if (Number.isSafeInteger(tabId) && state && typeof state.visible === "boolean") discordTabs.set(tabId, state);
    }
    if (savedTarget && Number.isSafeInteger(savedTarget.tabId) && isDiscordUserId(savedTarget.accountId)) {
      selectedTarget = {
        ...savedTarget,
        accountName: typeof savedTarget.accountName === "string" ? savedTarget.accountName : "",
        username: typeof savedTarget.username === "string" ? savedTarget.username : "",
        avatarHash: typeof savedTarget.avatarHash === "string" ? savedTarget.avatarHash : "",
        tabTitle: typeof savedTarget.tabTitle === "string" ? savedTarget.tabTitle : ""
      };
    }

    const tabs = await extensionApi.tabs.query({ url: "https://discord.com/*" });
    const openIds = new Set(tabs.map((tab) => tab.id));
    for (const tabId of discordTabs.keys()) {
      if (!openIds.has(tabId)) discordTabs.delete(tabId);
    }
    if (selectedTarget && !openIds.has(selectedTarget.tabId)) selectedTarget = null;
    await persistState();
    return tabs.length > 0;
  })
  .catch(() => false);

async function persistState() {
  try {
    await storageArea.set({
      trackedDiscordTabs: [...discordTabs.entries()],
      selectedTarget
    });
  } catch {}
}

function isDiscordUserId(value) {
  return typeof value === "string" && value.length >= 17 && value.length <= 20 &&
    [...value].every((character) => character >= "0" && character <= "9");
}

function isDiscordUrl(value) {
  try {
    return new URL(value).origin === "https://discord.com";
  } catch {
    return false;
  }
}

function isDiscordSender(sender) {
  return isDiscordUrl(sender?.url ?? sender?.tab?.url);
}

function detectBrowserName() {
  const userAgent = navigator.userAgent;
  if (/Firefox\//i.test(userAgent)) return "firefox";
  if (/Edg\//i.test(userAgent)) return "edge";
  if (/Vivaldi\//i.test(userAgent)) return "vivaldi";
  if (navigator.brave) return "brave";
  return "chrome";
}

function accountErrorMessage(error) {
  switch (error) {
    case "discord-webpack-not-ready":
      return "Discord Web is still loading. Reload the tab and try again. (discord-webpack-not-ready)";
    case "discord-module-loader-not-found":
      return "Discord Web's module loader was not found. Reload the tab and try again. (discord-module-loader-not-found)";
    case "discord-user-store-not-found":
      return "The signed-in Discord account could not be found. Reload Discord Web and try again. (discord-user-store-not-found)";
    case "discord-not-signed-in":
      return "No Discord account is signed in in this tab. (discord-not-signed-in)";
    case "discord-probe-failed":
      return "Discord Web did not respond to the account probe. Reload the tab and try again. (discord-probe-failed)";
    case "account-identity-unavailable":
      return "The signed-in Discord account could not be verified. Reload Discord Web and try again.";
    case "not-a-discord-tab":
      return "This tab is not an open Discord Web tab.";
    default:
      return "The signed-in Discord account is not ready. Reload Discord Web and try again.";
  }
}

function scheduleNativeReconnect() {
  if (nativeReconnectScheduled) return;
  const index = Math.min(nativeReconnectAttempt, nativeReconnectDelays.length - 1);
  const delay = nativeReconnectDelays[index];
  nativeReconnectAttempt = Math.min(nativeReconnectAttempt + 1, nativeReconnectDelays.length - 1);
  nativeReconnectScheduled = true;
  extensionApi.alarms.create(nativeReconnectAlarm, { when: Date.now() + delay });
}

extensionApi.alarms.create(heartbeatAlarm, { periodInMinutes: 1 });

extensionApi.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === nativeReconnectAlarm) {
    nativeReconnectScheduled = false;
    if (!nativePort) connectNativeHost();
    return;
  }
  if (alarm.name !== heartbeatAlarm) return;
  if (!nativePort) {
    connectNativeHost();
    return;
  }
  postToNativeHost({
    protocolVersion: PresenceProtocol.protocolVersion,
    type: "ping",
    timestamp: Date.now()
  });
});

function connectNativeHost() {
  if (nativePort) return true;
  if (Date.now() - lastNativeAttempt < nativeRetryDelay) return false;
  lastNativeAttempt = Date.now();

  try {
    nativeStatus = "connecting";
    nativePort = extensionApi.runtime.connectNative(nativeHostName);
    nativePort.onMessage.addListener((message) => {
      if (!message || message.protocolVersion !== PresenceProtocol.protocolVersion) return;
      switch (message.type) {
        case "host-status":
          nativeStatus = message.status === "ready" ? "connected" : "unavailable";
          if (message.status === "ready") {
            nativeReconnectAttempt = 0;
            nativeReconnectScheduled = false;
            extensionApi.alarms.clear(nativeReconnectAlarm);
          }
          break;
        case "hello-ack":
          nativeStatus = "connected";
          nativeMode = message.mode === "web" ? "web" : "desktop";
          if (nativeMode === "web") announceSelectedTarget("background-reconnected");
          break;
        case "mode-changed":
          nativeMode = message.mode === "web" ? "web" : "desktop";
          if (nativeMode === "web") announceSelectedTarget("background-reconnected");
          break;
        case "request-account-refresh":
          refreshSelectedTarget(message.requestId).catch(() => {});
          break;
        case "pong":
          break;
        case "shutdown":
          nativePort?.disconnect();
          nativePort = null;
          nativeStatus = "not-connected";
          break;
        default:
          break;
      }
    });
    nativePort.onDisconnect.addListener(() => {
      const error = extensionApi.runtime.lastError;
      nativePort = null;
      nativeStatus = error ? "unavailable" : "not-connected";
      scheduleNativeReconnect();
    });
    nativePort.postMessage(PresenceProtocol.withMessageId({
      protocolVersion: PresenceProtocol.protocolVersion,
      type: "hello",
      client: "discord-web-rich-presence-extension",
      extensionVersion: extensionApi.runtime.getManifest().version,
      browser: detectBrowserName(),
      capabilities: ["account-identity", "tab-title", "heartbeat", "mode-control"]
    }));
    restored.then(() => announceSelectedTarget("background-reconnected"));
    return true;
  } catch {
    nativePort = null;
    nativeStatus = "unavailable";
    scheduleNativeReconnect();
    return false;
  }
}

function postToNativeHost(message) {
  if (!message || !connectNativeHost() || !nativePort) return false;
  try {
    nativePort.postMessage(PresenceProtocol.withMessageId(message));
    return true;
  } catch {
    nativePort = null;
    nativeStatus = "unavailable";
    scheduleNativeReconnect();
    return false;
  }
}

function postCommandResult(requestId, ok, error = null) {
  if (typeof requestId !== "string" || !requestId) return;
  postToNativeHost({
    protocolVersion: PresenceProtocol.protocolVersion,
    type: "command-result",
    requestId,
    ok,
    error
  });
}

async function announceSelectedTarget(reason) {
  if (!selectedTarget) return false;
  const target = selectedTarget;
  const tab = await extensionApi.tabs.get(target.tabId).catch(() => null);
  if (!tab || !isDiscordUrl(tab.url)) {
    await invalidateSelectedTarget("tab-closed");
    return false;
  }

  // A restored target is only a hint. Re-read Discord Web's current in-memory
  // identity before reconnecting or announcing it to the desktop publisher.
  const { identity, error } = await readAccountIdentityResult(target.tabId);
  if (selectedTarget !== target) {
    return false;
  }
  if (!identity) {
    await invalidateSelectedTarget(error || "account-identity-unavailable");
    return false;
  }
  if (identity.id !== target.accountId) {
    await invalidateSelectedTarget("discord-account-changed");
    return false;
  }

  target.accountName = identity.displayName;
  target.username = identity.username;
  target.avatarHash = identity.avatarHash;
  target.discriminator = identity.discriminator;
  target.tabTitle = (tab.title || target.tabTitle || "").slice(0, 128);
  await persistState();
  const message = PresenceProtocol.targetSelectedMessage(target, reason);
  return message ? postToNativeHost(message) : false;
}

async function refreshSelectedTarget(requestId) {
  const target = selectedTarget;
  if (!target) {
    postCommandResult(requestId, true);
    return;
  }

  const tab = await extensionApi.tabs.get(target.tabId).catch(() => null);
  if (selectedTarget !== target) {
    postCommandResult(requestId, false, "target-selection-changed");
    return;
  }
  if (!tab || !isDiscordUrl(tab.url)) {
    await invalidateSelectedTarget("tab-closed", target);
    postCommandResult(requestId, true);
    return;
  }

  const { identity, error } = await readAccountIdentityResult(target.tabId);
  if (selectedTarget !== target) {
    postCommandResult(requestId, false, "target-selection-changed");
    return;
  }
  if (!identity) {
    await invalidateSelectedTarget(error || "account-identity-unavailable", target);
    postCommandResult(requestId, false, error || "account-identity-unavailable");
    return;
  }
  if (identity.id !== target.accountId) {
    await invalidateSelectedTarget("discord-account-changed", target);
    postCommandResult(requestId, false, "discord-account-changed");
    return;
  }

  target.accountName = identity.displayName;
  target.username = identity.username;
  target.avatarHash = identity.avatarHash;
  target.discriminator = identity.discriminator;
  target.tabTitle = (tab.title || target.tabTitle || "").slice(0, 128);
  await persistState();
  if (selectedTarget !== target) {
    postCommandResult(requestId, false, "target-selection-changed");
    return;
  }
  await announceSelectedTarget("background-reconnected");
  postCommandResult(requestId, true);
}

async function invalidateSelectedTarget(reason, expectedTarget = null) {
  const previous = selectedTarget;
  if (!previous || (expectedTarget && previous !== expectedTarget)) return false;
  targetSelectionGeneration += 1;
  selectedTarget = null;
  lastError = reason;
  await persistState();
  postToNativeHost({
    protocolVersion: PresenceProtocol.protocolVersion,
    type: "target-unavailable",
    previousTabId: previous.tabId,
    accountId: previous.accountId,
    reason
  });
  return true;
}

async function readAccountIdentityResult(tabId) {
  const tab = await extensionApi.tabs.get(tabId).catch(() => null);
  if (!tab || !isDiscordUrl(tab.url)) {
    return { identity: null, error: "not-a-discord-tab" };
  }

  let lastError = "discord-account-not-ready";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const results = await extensionApi.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        func: () => {
          try {
            const chunks = window.webpackChunkdiscord_app;
            if (!Array.isArray(chunks)) {
              return { identity: null, error: "discord-webpack-not-ready" };
            }

            const runtimes = [];
            chunks.push([[Symbol("brp-account-probe")], {}, (require) => { runtimes.push(require); }]);
            chunks.pop();
            if (runtimes.length === 0) {
              return { identity: null, error: "discord-module-loader-not-found" };
            }

            const sorted = runtimes
              .filter((runtime) => runtime?.c && typeof runtime.c === "object")
              .sort((a, b) => Object.keys(b.c).length - Object.keys(a.c).length);
            if (sorted.length === 0) {
              return { identity: null, error: "discord-module-loader-not-found" };
            }

            let sawUserStore = false;
            for (const webpackRequire of sorted) {
              for (const module of Object.values(webpackRequire.c)) {
                const exports = module?.exports;
                if (!exports || (typeof exports !== "object" && typeof exports !== "function")) continue;

                let candidates;
                try {
                  candidates = [exports, exports.default, ...Object.values(exports)];
                } catch {
                  continue;
                }

                for (const candidate of candidates) {
                  if (!candidate || (typeof candidate !== "object" && typeof candidate !== "function")) continue;

                  let getCurrentUser;
                  try {
                    getCurrentUser = candidate.getCurrentUser;
                  } catch {
                    continue;
                  }
                  if (typeof getCurrentUser !== "function") continue;

                  sawUserStore = true;
                  try {
                    const user = getCurrentUser.call(candidate);
                    const id = typeof user?.id === "string" ? user.id : "";
                    const username = typeof user?.username === "string" ? user.username.trim() : "";
                    const validId = id.length >= 17 && id.length <= 20 && [...id].every((character) => character >= "0" && character <= "9");
                    if (!validId || !username) continue;
                    const globalName = typeof user.globalName === "string" ? user.globalName.trim() : "";
                    const avatarHash = typeof user.avatar === "string" ? user.avatar : "";
                    const discriminator = typeof user.discriminator === "string" ? user.discriminator : "";
                    return {
                      identity: {
                        id,
                        username: username.slice(0, 48),
                        displayName: (globalName || username).slice(0, 48),
                        avatarHash: avatarHash.slice(0, 64),
                        discriminator: discriminator.slice(0, 4)
                      },
                      error: null
                    };
                  } catch {}
                }
              }
            }

            return { identity: null, error: sawUserStore ? "discord-not-signed-in" : "discord-user-store-not-found" };
          } catch {
            return { identity: null, error: "discord-probe-failed" };
          }
        }
      });
      const result = results?.[0]?.result;
      if (result?.identity && isDiscordUserId(result.identity.id) && typeof result.identity.displayName === "string") {
        return { identity: result.identity, error: null };
      }
      if (typeof result?.error === "string") lastError = result.error;
    } catch {
      lastError = "discord-probe-failed";
    }
    if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return { identity: null, error: lastError };
}

async function readAccountIdentity(tabId) {
  return (await readAccountIdentityResult(tabId)).identity;
}

async function listDiscordTabs() {
  const tabs = await extensionApi.tabs.query({ url: "https://discord.com/*" });
  return Promise.all(tabs
    .filter((tab) => Number.isSafeInteger(tab.id))
    .map(async (tab) => {
      const { identity, error } = await readAccountIdentityResult(tab.id);
      if (selectedTarget?.tabId === tab.id && identity && identity.id !== selectedTarget.accountId) {
        await invalidateSelectedTarget("discord-account-changed");
      }
      return {
        tabId: tab.id,
        windowId: Number.isSafeInteger(tab.windowId) ? tab.windowId : null,
        active: Boolean(tab.active),
        visible: discordTabs.get(tab.id)?.visible ?? false,
        accountId: identity?.id ?? null,
        accountName: identity?.displayName ?? null,
        username: identity?.username ?? null,
        avatarHash: identity?.avatarHash ?? "",
        avatarUrl: identity ? PresenceProtocol.avatarUrl(identity.id, identity.avatarHash, identity.discriminator) : "",
        tabTitle: typeof tab.title === "string" ? tab.title.slice(0, 128) : "",
        accountError: identity ? null : accountErrorMessage(error),
        selected: selectedTarget?.tabId === tab.id
      };
    }))
    .then((items) => items.sort((a, b) => Number(b.active) - Number(a.active) || (a.windowId ?? 0) - (b.windowId ?? 0) || a.tabId - b.tabId));
}

async function setTarget(tabId, reason = "user-selected") {
  const generation = ++targetSelectionGeneration;
  const tab = await extensionApi.tabs.get(tabId).catch(() => null);
  if (generation !== targetSelectionGeneration) {
    return { ok: false, error: "The account selection was superseded." };
  }
  if (!tab || !Number.isSafeInteger(tab.id) || !isDiscordUrl(tab.url)) {
    return { ok: false, error: "The selected tab is not an open Discord Web tab." };
  }
  const { identity, error } = await readAccountIdentityResult(tabId);
  if (generation !== targetSelectionGeneration) {
    return { ok: false, error: "The account selection was superseded." };
  }
  if (!identity) {
    return { ok: false, error: accountErrorMessage(error) };
  }

  const target = {
    tabId,
    accountId: identity.id,
    accountName: identity.displayName,
    username: identity.username,
    avatarHash: identity.avatarHash,
    discriminator: identity.discriminator,
    tabTitle: typeof tab.title === "string" ? tab.title.slice(0, 128) : ""
  };
  selectedTarget = target;
  lastError = null;
  await persistState();
  if (selectedTarget !== target || generation !== targetSelectionGeneration) {
    return { ok: false, error: "The account selection was superseded." };
  }
  postToNativeHost(PresenceProtocol.targetSelectedMessage(target, reason));
  return { ok: true, selectedTarget: target };
}

async function selectFailoverTab(closedTabId) {
  const previous = selectedTarget;
  if (!previous || previous.tabId !== closedTabId) return;
  selectedTarget = null;

  const replacement = (await listDiscordTabs()).find((tab) =>
    tab.tabId !== closedTabId && tab.accountId === previous.accountId
  );
  if (replacement) {
    await setTarget(replacement.tabId, "same-account-failover");
    return;
  }

  await persistState();
  postToNativeHost({
    protocolVersion: PresenceProtocol.protocolVersion,
    type: "target-unavailable",
    previousTabId: closedTabId,
    accountId: previous.accountId,
    reason: "no-open-tab-for-account"
  });
}

async function removeDiscordTab(tabId) {
  discordTabs.delete(tabId);
  await persistState();
  await selectFailoverTab(tabId);
}

extensionApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "get-extension-status") {
    connectNativeHost();
    restored.then(async () => {
      sendResponse({
        nativeStatus,
        nativeMode,
        protocolVersion: PresenceProtocol.protocolVersion,
        lastError,
        tabs: await listDiscordTabs(),
        selectedTarget
      });
    });
    return true;
  }

  if (message?.type === "select-discord-tab") {
    restored.then(async () => {
      sendResponse(await setTarget(message.tabId));
    });
    return true;
  }

  if (message?.type !== "discord-tab-state" || !isDiscordSender(sender)) return false;
  restored.then(async () => {
    const payload = PresenceProtocol.toNativeTabState(message, sender.tab);
    if (!payload) {
      sendResponse({ ok: false });
      return;
    }
    discordTabs.set(sender.tab.id, payload.tab);
    const target = selectedTarget;
    if (target?.tabId === sender.tab.id) {
      if (payload.tab.title) target.tabTitle = payload.tab.title;
      if (["loaded", "focus", "title"].includes(message.phase)) {
        const { identity } = await readAccountIdentityResult(sender.tab.id);
        if (selectedTarget === target) {
          if (!identity) {
            await invalidateSelectedTarget("account-identity-unavailable", target);
          } else if (identity.id !== target.accountId) {
            await invalidateSelectedTarget("discord-account-changed", target);
          } else {
            target.accountName = identity.displayName;
            target.username = identity.username;
            target.avatarHash = identity.avatarHash;
            target.discriminator = identity.discriminator;
          }
        }
      }
      if (selectedTarget === target) await persistState();
    }
    sendResponse({ ok: true, nativeStatus, delivered: postToNativeHost(payload) });
  });
  return true;
});

extensionApi.tabs.onRemoved.addListener((tabId) => {
  restored.then(() => removeDiscordTab(tabId));
});

extensionApi.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (typeof changeInfo.url === "string" && !isDiscordUrl(changeInfo.url)) {
    restored.then(() => removeDiscordTab(tabId));
    return;
  }

  if (typeof changeInfo.title === "string" && selectedTarget?.tabId === tabId) {
    const target = selectedTarget;
    restored.then(async () => {
      if (selectedTarget !== target) return;
      target.tabTitle = changeInfo.title.slice(0, 128);
      await persistState();
      if (selectedTarget !== target) return;
      const state = discordTabs.get(tabId);
      postToNativeHost({
        protocolVersion: PresenceProtocol.protocolVersion,
        type: "tab-state",
        tab: {
          id: tabId,
          windowId: Number.isSafeInteger(tab?.windowId) ? tab.windowId : null,
          visible: state?.visible ?? false,
          focused: state?.focused ?? false,
          phase: "title",
          title: target.tabTitle
        }
      });
    });
  }

  if (changeInfo.status === "complete" && isDiscordUrl(tab?.url)) {
    restored.then(async () => {
      if (selectedTarget?.tabId !== tabId) return;
      const identity = await readAccountIdentity(tabId);
      if (!identity) {
        await invalidateSelectedTarget("account-identity-unavailable");
      } else if (identity.id !== selectedTarget.accountId) {
        await invalidateSelectedTarget("discord-account-changed");
      }
    });
  }
});

restored.then((hasDiscordTabs) => {
  if (hasDiscordTabs) connectNativeHost();
});
