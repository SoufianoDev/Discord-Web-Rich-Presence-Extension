import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(
  new URL("../src/background/service-worker.js", import.meta.url),
  "utf8"
);

test("reads signed-in Discord account identity from the in-memory UserStore", () => {
  assert.match(source, /candidate\.getCurrentUser/);
  assert.match(source, /user\?\.id/);
  assert.match(source, /user\?\.username/);
  assert.match(source, /user\.avatar/);
  assert.match(source, /user\.discriminator/);
  assert.match(source, /avatarHash/);
  assert.match(source, /isDiscordUserId/);
  assert.match(source, /identity\.id !== selectedTarget\.accountId/);
});

test("does not inject activity into Discord Web", () => {
  assert.doesNotMatch(source, /LOCAL_ACTIVITY_UPDATE/);
  assert.doesNotMatch(source, /executeInDiscord/);
  assert.doesNotMatch(source, /applyHostActivity/);
  assert.doesNotMatch(source, /set-activity/);
  assert.doesNotMatch(source, /clear-activity/);
  assert.doesNotMatch(source, /activity-result/);
  assert.doesNotMatch(source, /fetchAssetIds/);
  assert.doesNotMatch(source, /_dispatcher/);
  assert.doesNotMatch(source, /normalizeActivity/);
});

test("implements the v2 handshake, mode control, and heartbeat", () => {
  assert.match(source, /type: "hello"/);
  assert.match(source, /hello-ack/);
  assert.match(source, /mode-changed/);
  assert.match(source, /request-account-refresh/);
  assert.match(source, /shutdown/);
  assert.match(source, /type: "ping"/);
  assert.match(source, /pong/);
  assert.match(source, /type: "command-result"/);
  assert.match(source, /heartbeatAlarm/);
  assert.match(source, /withMessageId/);
});

test("native host reconnect uses persistent browser alarms with bounded backoff", () => {
  assert.match(source, /function scheduleNativeReconnect\(\)/);
  assert.match(source, /nativeReconnectDelays = \[30000, 60000, 120000, 300000\]/);
  assert.match(source, /extensionApi\.alarms\.onAlarm\.addListener/);
  assert.match(source, /scheduleNativeReconnect\(\);/);
});

test("revalidates the saved Discord account before announcing it after reconnect", () => {
  const start = source.indexOf("async function announceSelectedTarget(reason) {");
  const end = source.indexOf("\n}\n\nasync function refreshSelectedTarget", start);
  const announce = source.slice(start, end);
  assert.ok(announce.includes("readAccountIdentityResult(target.tabId)"));
  assert.ok(announce.includes("identity.id !== target.accountId"));
  assert.ok(announce.includes('invalidateSelectedTarget("discord-account-changed")'));
  assert.ok(announce.includes("selectedTarget !== target"));
});

test("keeps asynchronous account refresh results tied to the selected target", () => {
  const refreshStart = source.indexOf("async function refreshSelectedTarget(requestId) {");
  const refreshEnd = source.indexOf("\n}\n\nasync function invalidateSelectedTarget", refreshStart);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.ok(refresh.includes("const target = selectedTarget"));
  assert.ok(refresh.includes("readAccountIdentityResult(target.tabId)"));
  assert.ok(refresh.includes("selectedTarget !== target"));
  assert.ok(refresh.includes('invalidateSelectedTarget("discord-account-changed", target)'));

  const selectionStart = source.indexOf("async function setTarget(tabId");
  const selectionEnd = source.indexOf("\n}\n\nasync function selectFailoverTab", selectionStart);
  const selection = source.slice(selectionStart, selectionEnd);
  assert.ok(selection.includes("const generation = ++targetSelectionGeneration"));
  assert.ok(selection.includes("generation !== targetSelectionGeneration"));
  assert.ok(selection.includes("if (selectedTarget !== target || generation !== targetSelectionGeneration)"));
  assert.ok(selection.includes("targetSelectedMessage(target, reason)"));

  const messageStart = source.indexOf('if (message?.type !== "discord-tab-state"');
  const messageEnd = source.indexOf("\n});", messageStart);
  const messageHandler = source.slice(messageStart, messageEnd);
  assert.ok(messageHandler.includes("const target = selectedTarget"));
  assert.ok(messageHandler.includes("if (selectedTarget === target)"));
});

test("sends the selected account avatar and tab title", () => {
  assert.match(source, /targetSelectedMessage/);
  assert.match(source, /avatarUrl/);
  assert.match(source, /tabTitle/);
  assert.match(source, /title: target\.tabTitle/);
  assert.match(source, /type: "tab-state"/);
});

test("reports structured account discovery failures to the popup", () => {
  assert.match(source, /readAccountIdentityResult/);
  assert.match(source, /discord-user-store-not-found/);
  assert.match(source, /discord-not-signed-in/);
  assert.match(source, /accountError/);
  assert.match(source, /accountErrorMessage/);
});

test("does not read Discord tokens, cookies, messages, or page local storage", () => {
  assert.doesNotMatch(source, /window\.localStorage|document\.cookie|chrome\.cookies|browser\.cookies/);
  assert.doesNotMatch(source, /authorization|Bearer |token/i);
});

test("uses actual Discord account IDs rather than manual labels for failover", () => {
  assert.match(source, /tab\.accountId === previous\.accountId/);
  assert.doesNotMatch(source, /accountLabels|accountLabel|same-label-failover/);
});

test("clears the target when the selected Discord account can no longer be verified", () => {
  assert.match(source, /invalidateSelectedTarget\("discord-account-changed"\)/);
  assert.match(source, /invalidateSelectedTarget\("account-identity-unavailable"\)/);
  assert.doesNotMatch(source, /executeInDiscord/);
});
