/* global PresenceProtocol */
const extensionApi = globalThis.browser ?? globalThis.chrome;
if (!globalThis.PresenceProtocol && typeof importScripts === "function") {
  importScripts("../shared/protocol.js");
}

const nativeHostName = "com.soufianodev.better_rich_presence";
const nativeRetryDelay = 3000;
const nativeReconnectDelays = [30000, 60000, 120000, 300000];
const nativeReconnectAlarm = "native-host-reconnect";
const storageArea = extensionApi.storage.session ?? extensionApi.storage.local;

let nativePort = null;
let nativeStatus = "not-connected";
let lastNativeAttempt = 0;
let nativeReconnectAttempt = 0;
let nativeReconnectScheduled = false;
let selectedTarget = null;
const discordTabs = new Map();

const restored = storageArea.get(["trackedDiscordTabs", "selectedTarget"])
  .then(async ({ trackedDiscordTabs = [], selectedTarget: savedTarget = null }) => {
    for (const [tabId, state] of trackedDiscordTabs) {
      if (Number.isSafeInteger(tabId) && state && typeof state.visible === "boolean") discordTabs.set(tabId, state);
    }
    if (savedTarget && Number.isSafeInteger(savedTarget.tabId) && isDiscordUserId(savedTarget.accountId)) {
      selectedTarget = savedTarget;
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

async function invalidateSelectedTarget(reason) {
  const previous = selectedTarget;
  if (!previous) return;
  selectedTarget = null;
  await persistState();
  postToNativeHost({
    protocolVersion: PresenceProtocol.protocolVersion,
    type: "target-unavailable",
    previousTabId: previous.tabId,
    accountId: previous.accountId,
    reason
  });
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

extensionApi.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== nativeReconnectAlarm) return;
  nativeReconnectScheduled = false;
  if (!nativePort) connectNativeHost();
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
      if (message.type === "host-status") {
        nativeStatus = message.status === "ready" ? "connected" : "unavailable";
        if (message.status === "ready") {
          nativeReconnectAttempt = 0;
          nativeReconnectScheduled = false;
          extensionApi.alarms.clear(nativeReconnectAlarm);
        }
      } else if (message.type === "set-activity") {
        applyHostActivity(message.activity);
      } else if (message.type === "clear-activity") {
        applyHostActivity(null);
      }
    });
    nativePort.onDisconnect.addListener(() => {
      const error = extensionApi.runtime.lastError;
      nativePort = null;
      nativeStatus = error ? "unavailable" : "not-connected";
      scheduleNativeReconnect();
    });
    nativePort.postMessage({
      protocolVersion: PresenceProtocol.protocolVersion,
      type: "hello",
      client: "discord-web-rich-presence-extension",
      browser: detectBrowserName()
    });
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
    nativePort.postMessage(message);
    return true;
  } catch {
    nativePort = null;
    nativeStatus = "unavailable";
    scheduleNativeReconnect();
    return false;
  }
}

function announceSelectedTarget(reason) {
  const message = PresenceProtocol.targetSelectedMessage(selectedTarget, reason);
  return message ? postToNativeHost(message) : false;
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
                    return {
                      identity: { id, username: username.slice(0, 48), displayName: (globalName || username).slice(0, 48) },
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
        await executeInDiscord(tab.id, null).catch(() => {});
        await invalidateSelectedTarget("discord-account-changed");
      }
      return {
        tabId: tab.id,
        windowId: Number.isSafeInteger(tab.windowId) ? tab.windowId : null,
        active: Boolean(tab.active),
        visible: discordTabs.get(tab.id)?.visible ?? false,
        accountId: identity?.id ?? null,
        accountName: identity?.displayName ?? null,
        accountError: identity ? null : accountErrorMessage(error),
        selected: selectedTarget?.tabId === tab.id
      };
    }))
    .then((items) => items.sort((a, b) => Number(b.active) - Number(a.active) || (a.windowId ?? 0) - (b.windowId ?? 0) || a.tabId - b.tabId));
}

async function setTarget(tabId, reason = "user-selected") {
  const tab = await extensionApi.tabs.get(tabId).catch(() => null);
  if (!tab || !Number.isSafeInteger(tab.id) || !isDiscordUrl(tab.url)) {
    return { ok: false, error: "The selected tab is not an open Discord Web tab." };
  }
  const { identity, error } = await readAccountIdentityResult(tabId);
  if (!identity) {
    return { ok: false, error: accountErrorMessage(error) };
  }

  const previousTarget = selectedTarget;
  if (previousTarget && previousTarget.tabId !== tabId) {
    const previousTab = await extensionApi.tabs.get(previousTarget.tabId).catch(() => null);
    if (previousTab && isDiscordUrl(previousTab.url)) {
      try {
        await executeInDiscord(previousTarget.tabId, null);
      } catch {}
    }
  }
  selectedTarget = { tabId, accountId: identity.id, accountName: identity.displayName };
  await persistState();
  postToNativeHost(PresenceProtocol.targetSelectedMessage(selectedTarget, reason));
  return { ok: true, selectedTarget };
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

async function executeInDiscord(tabId, activity) {
  const results = await extensionApi.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: async (nextActivity) => {
      try {
        const chunks = window.webpackChunkdiscord_app;
        if (!Array.isArray(chunks)) {
          return { ok: false, reason: "discord-webpack-not-ready" };
        }

        const runtimes = [];
        chunks.push([[Symbol("brp-module-probe")], {}, (require) => { runtimes.push(require); }]);
        chunks.pop();

        let webpackRequire = null;
        let bestSize = -1;
        for (const runtime of runtimes) {
          if (!runtime?.c || typeof runtime.c !== "object") continue;
          const size = Object.keys(runtime.c).length;
          if (size > bestSize) {
            bestSize = size;
            webpackRequire = runtime;
          }
        }
        if (!webpackRequire?.c) {
          return { ok: false, reason: "discord-module-loader-not-found" };
        }

        let dispatcher = null;
        let assetUtils = null;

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

            try {
              if (!dispatcher) {
                const candidateDispatcher = candidate._dispatcher;
                if (
                  candidateDispatcher &&
                  typeof candidateDispatcher.dispatch === "function" &&
                  typeof candidateDispatcher.subscribe === "function"
                ) {
                  dispatcher = candidateDispatcher;
                }
              }
              if (
                !dispatcher &&
                typeof candidate.dispatch === "function" &&
                typeof candidate.subscribe === "function" &&
                typeof candidate.register === "function"
              ) {
                dispatcher = candidate;
              }

              if (!assetUtils) {
                let entries;
                try {
                  entries = Object.entries(candidate);
                } catch {
                  entries = [];
                }
                for (const [key, value] of entries) {
                  if (typeof value !== "function") continue;
                  if (key !== "fetchAssetIds") {
                    let source = "";
                    try {
                      source = Function.prototype.toString.call(value);
                    } catch {
                      continue;
                    }
                    if (!source.includes('.startsWith("http:")') || !source.includes(".dispatch({")) continue;
                  }
                  assetUtils = { owner: candidate, method: key, fn: value };
                  break;
                }
              }
            } catch {}

            if (dispatcher && assetUtils) break;
          }
          if (dispatcher && assetUtils) break;
        }

        if (!dispatcher) {
          return { ok: false, reason: "discord-dispatcher-not-found" };
        }

        if (nextActivity?.assets && assetUtils) {
          const fetchAssetIds = assetUtils.fn;
          for (const key of ["large_image", "small_image"]) {
            const image = nextActivity.assets[key];
            if (typeof image !== "string" || !image) continue;

            try {
              const resolved = await fetchAssetIds.call(
                assetUtils.owner,
                nextActivity.application_id,
                [image]
              );
              if (typeof resolved?.[0] === "string" && resolved[0]) {
                nextActivity.assets[key] = resolved[0];
              } else {
                delete nextActivity.assets[key];
              }
            } catch {
              delete nextActivity.assets[key];
            }
          }
        } else if (nextActivity?.assets) {
          // Keep the text activity alive if Discord changes its asset utility.
          delete nextActivity.assets.large_image;
          delete nextActivity.assets.small_image;
        }

        dispatcher.dispatch({
          type: "LOCAL_ACTIVITY_UPDATE",
          socketId: "better-rich-presence",
          pid: 0,
          activity: nextActivity
        });
        return {
          ok: true,
          assetsResolved: Boolean(assetUtils),
          warning: nextActivity?.assets && !assetUtils ? "discord-assets-module-not-found" : null
        };
      } catch {
        return { ok: false, reason: "discord-dispatch-failed" };
      }
    },
    args: [activity]
  });

  return results?.[0]?.result ?? { ok: false, reason: "no-injection-result" };
}

async function applyHostActivity(source) {
  if (!selectedTarget) {
    postToNativeHost({
      protocolVersion: PresenceProtocol.protocolVersion,
      type: "activity-result",
      success: false,
      reason: "no-target-selected"
    });
    return;
  }

  const target = selectedTarget;
  const tab = await extensionApi.tabs.get(target.tabId).catch(() => null);
  if (!tab || !isDiscordUrl(tab.url)) {
    await removeDiscordTab(target.tabId);
    return;
  }

  const activity = source === null ? null : PresenceProtocol.normalizeActivity(source);
  if (source !== null && !activity) {
    postToNativeHost({
      protocolVersion: PresenceProtocol.protocolVersion,
      type: "activity-result",
      success: false,
      tabId: target.tabId,
      reason: "invalid-activity-payload"
    });
    return;
  }

  if (activity) {
    const { identity, error } = await readAccountIdentityResult(target.tabId);
    if (!identity) {
      await executeInDiscord(target.tabId, null).catch(() => {});
      postToNativeHost({
        protocolVersion: PresenceProtocol.protocolVersion,
        type: "activity-result",
        success: false,
        tabId: target.tabId,
        reason: error ?? "discord-account-not-ready"
      });
      return;
    }
    if (identity.id !== target.accountId) {
      await executeInDiscord(target.tabId, null).catch(() => {});
      await invalidateSelectedTarget("discord-account-changed");
      postToNativeHost({ protocolVersion: PresenceProtocol.protocolVersion, type: "activity-result", success: false, tabId: target.tabId, reason: "discord-account-changed" });
      return;
    }
  }

  try {
    const result = await executeInDiscord(target.tabId, activity);
    postToNativeHost({
      protocolVersion: PresenceProtocol.protocolVersion,
      type: "activity-result",
      success: result.ok === true,
      tabId: target.tabId,
      reason: result.reason ?? result.warning ?? null
    });
  } catch {
    postToNativeHost({
      protocolVersion: PresenceProtocol.protocolVersion,
      type: "activity-result",
      success: false,
      tabId: target.tabId,
      reason: "discord-tab-injection-failed"
    });
  }
}

extensionApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "get-extension-status") {
    connectNativeHost();
    restored.then(async () => {
      sendResponse({
        nativeStatus,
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
    if (selectedTarget?.tabId === sender.tab.id && ["loaded", "focus"].includes(message.phase)) {
      const identity = await readAccountIdentity(sender.tab.id);
      if (identity && identity.id !== selectedTarget.accountId) {
        await invalidateSelectedTarget("discord-account-changed");
      }
    }
    await persistState();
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
  } else if (changeInfo.status === "complete" && isDiscordUrl(tab?.url)) {
    restored.then(async () => {
      if (selectedTarget?.tabId !== tabId) return;
      const identity = await readAccountIdentity(tabId);
      if (identity && identity.id !== selectedTarget.accountId) {
        await executeInDiscord(tabId, null).catch(() => {});
        await invalidateSelectedTarget("discord-account-changed");
      }
    });
  }
});

restored.then((hasDiscordTabs) => {
  if (hasDiscordTabs) connectNativeHost();
});