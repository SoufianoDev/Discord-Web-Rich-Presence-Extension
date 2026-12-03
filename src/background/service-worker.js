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
const accountLabels = new Map();

const restored = storageArea.get(["trackedDiscordTabs", "accountLabels", "selectedTarget"])
  .then(async ({ trackedDiscordTabs = [], accountLabels: savedLabels = [], selectedTarget: savedTarget = null }) => {
    for (const [tabId, state] of trackedDiscordTabs) {
      if (Number.isSafeInteger(tabId) && state && typeof state.visible === "boolean") discordTabs.set(tabId, state);
    }
    for (const [tabId, label] of savedLabels) {
      if (Number.isSafeInteger(tabId) && typeof label === "string") accountLabels.set(tabId, label);
    }
    if (savedTarget && Number.isSafeInteger(savedTarget.tabId)) selectedTarget = savedTarget;

    const tabs = await extensionApi.tabs.query({ url: "https://discord.com/*" });
    const openIds = new Set(tabs.map((tab) => tab.id));
    for (const tabId of discordTabs.keys()) {
      if (!openIds.has(tabId)) {
        discordTabs.delete(tabId);
        accountLabels.delete(tabId);
      }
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
      accountLabels: [...accountLabels.entries()],
      selectedTarget
    });
  } catch {}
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

async function listDiscordTabs() {
  const tabs = await extensionApi.tabs.query({ url: "https://discord.com/*" });
  return tabs
    .filter((tab) => Number.isSafeInteger(tab.id))
    .map((tab) => ({
      tabId: tab.id,
      windowId: Number.isSafeInteger(tab.windowId) ? tab.windowId : null,
      active: Boolean(tab.active),
      visible: discordTabs.get(tab.id)?.visible ?? false,
      accountLabel: accountLabels.get(tab.id) ?? "",
      selected: selectedTarget?.tabId === tab.id
    }))
    .sort((a, b) => Number(b.active) - Number(a.active) || (a.windowId ?? 0) - (b.windowId ?? 0) || a.tabId - b.tabId);
}

async function setTarget(tabId, accountLabel, reason = "user-selected") {
  const tab = await extensionApi.tabs.get(tabId).catch(() => null);
  if (!tab || !Number.isSafeInteger(tab.id) || !isDiscordUrl(tab.url)) {
    return { ok: false, error: "The selected tab is not an open Discord Web tab." };
  }

  const label = typeof accountLabel === "string" ? accountLabel.trim().slice(0, 48) : "";
  const previousTarget = selectedTarget;
  if (previousTarget && previousTarget.tabId !== tabId) {
    const previousTab = await extensionApi.tabs.get(previousTarget.tabId).catch(() => null);
    if (previousTab && isDiscordUrl(previousTab.url)) {
      try {
        await executeInDiscord(previousTarget.tabId, null);
      } catch {}
    }
  }
  selectedTarget = { tabId, accountLabel: label };
  accountLabels.set(tabId, label);
  await persistState();
  postToNativeHost(PresenceProtocol.targetSelectedMessage(selectedTarget, reason));
  return { ok: true, selectedTarget };
}

async function selectFailoverTab(closedTabId) {
  const previous = selectedTarget;
  if (!previous || previous.tabId !== closedTabId) return;
  const label = previous.accountLabel;
  selectedTarget = null;

  if (label) {
    const replacement = (await listDiscordTabs()).find((tab) =>
      tab.tabId !== closedTabId && tab.accountLabel === label
    );
    if (replacement) {
      await setTarget(replacement.tabId, label, "same-label-failover");
      return;
    }
  }

  await persistState();
  postToNativeHost({
    protocolVersion: PresenceProtocol.protocolVersion,
    type: "target-unavailable",
    previousTabId: closedTabId,
    accountLabel: label,
    reason: "no-open-tab-in-target-group"
  });
}

async function removeDiscordTab(tabId) {
  discordTabs.delete(tabId);
  accountLabels.delete(tabId);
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

        let webpackRequire;
        chunks.push([[Symbol("brp-module-probe")], {}, (require) => {
          webpackRequire = require;
        }]);
        chunks.pop();

        if (!webpackRequire?.c) {
          return { ok: false, reason: "discord-module-loader-not-found" };
        }

        let dispatcher = null;
        let assetUtils = null;

        for (const module of Object.values(webpackRequire.c)) {
          const exports = module?.exports;
          if (!exports || (typeof exports !== "object" && typeof exports !== "function")) {
            continue;
          }

          const candidates = [
            exports,
            exports.default,
            ...Object.values(exports)
          ];

          for (const candidate of candidates) {
            if (!candidate || (typeof candidate !== "object" && typeof candidate !== "function")) {
              continue;
            }

            if (
              !dispatcher &&
              typeof candidate.dispatch === "function" &&
              typeof candidate.subscribe === "function"
            ) {
              dispatcher = candidate;
            }

            if (!assetUtils) {
              for (const [key, value] of Object.entries(candidate)) {
                if (typeof value !== "function") continue;
                if (key !== "fetchAssetIds") {
                  let source = "";
                  try {
                    source = Function.prototype.toString.call(value);
                  } catch {
                    continue;
                  }
                  if (
                    !source.includes('.startsWith("http:")') ||
                    !source.includes(".dispatch({")
                  ) {
                    continue;
                  }
                }
                assetUtils = { owner: candidate, method: key };
                break;
              }
            }

            if (dispatcher && assetUtils) break;
          }

          if (dispatcher && assetUtils) break;
        }

        if (!dispatcher) {
          return { ok: false, reason: "discord-dispatcher-not-found" };
        }

        if (nextActivity?.assets && assetUtils) {
          const fetchAssetIds = assetUtils.owner[assetUtils.method];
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
        selectedTarget,
        accountIdentity: "user-assigned-label"
      });
    });
    return true;
  }

  if (message?.type === "select-discord-tab") {
    restored.then(async () => {
      sendResponse(await setTarget(message.tabId, message.accountLabel));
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
    await persistState();
    sendResponse({ ok: true, nativeStatus, delivered: postToNativeHost(payload) });
  });
  return true;
});

extensionApi.tabs.onRemoved.addListener((tabId) => {
  restored.then(() => removeDiscordTab(tabId));
});

extensionApi.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (typeof changeInfo.url === "string" && !isDiscordUrl(changeInfo.url)) {
    restored.then(() => removeDiscordTab(tabId));
  }
});

restored.then((hasDiscordTabs) => {
  if (hasDiscordTabs) connectNativeHost();
});
