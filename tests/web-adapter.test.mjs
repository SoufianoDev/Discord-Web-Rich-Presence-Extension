import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(
  new URL("../src/background/service-worker.js", import.meta.url),
  "utf8"
);

test("Discord Web adapter uses the current Flux dispatcher interface", () => {
  assert.match(source, /typeof candidate\.dispatch === "function"/);
  assert.match(source, /typeof candidate\.subscribe === "function"/);
  assert.doesNotMatch(source, /typeof candidate\.register === "function"/);
});

test("Discord Web adapter resolves image URLs to Discord asset IDs", () => {
  assert.match(source, /fetchAssetIds/);
  assert.match(source, /nextActivity\.application_id/);
  assert.match(source, /\["large_image", "small_image"\]/);
});

test("missing Discord asset utilities degrade to text-only activity", () => {
  assert.match(source, /delete nextActivity\.assets\.large_image/);
  assert.match(source, /delete nextActivity\.assets\.small_image/);
  assert.match(source, /discord-assets-module-not-found/);
});


test("native host reconnect uses persistent browser alarms with bounded backoff", () => {
  assert.match(source, /function scheduleNativeReconnect\(\)/);
  assert.match(source, /nativeReconnectDelays = \[30000, 60000, 120000, 300000\]/);
  assert.match(source, /extensionApi\.alarms\.onAlarm\.addListener/);
  assert.match(source, /scheduleNativeReconnect\(\);/);
});


test("reads signed-in Discord account identity from the in-memory UserStore", () => {
  assert.match(source, /candidate\.getCurrentUser/);
  assert.match(source, /user\?\.id/);
  assert.match(source, /user\?\.username/);
  assert.match(source, /isDiscordUserId/);
  assert.match(source, /identity\.id !== target\.accountId/);
});

test("does not read Discord tokens, cookies, or page local storage", () => {
  assert.doesNotMatch(source, /window\.localStorage|document\.cookie|chrome\.cookies|browser\.cookies/);
});

test("uses actual Discord account IDs rather than manual labels for failover", () => {
  assert.match(source, /tab\.accountId === previous\.accountId/);
  assert.doesNotMatch(source, /accountLabels|accountLabel|same-label-failover/);
});


test("clears activity whenever the selected Discord account can no longer be verified", () => {
  assert.match(source, /await executeInDiscord\(target\.tabId, null\)/);
  assert.match(source, /await invalidateSelectedTarget\("discord-account-changed"\)/);
});
