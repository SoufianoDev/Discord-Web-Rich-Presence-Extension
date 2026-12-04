import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

const chromiumManifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
const firefoxManifest = JSON.parse(await readFile(new URL("../manifests/firefox.json", import.meta.url), "utf8"));
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

assert.equal(chromiumManifest.manifest_version, 3);
assert.equal(firefoxManifest.manifest_version, 3);
assert.equal(chromiumManifest.version, "0.2.0");
assert.equal(firefoxManifest.version, "0.2.0");
assert.equal(packageJson.version, "0.2.0");
assert.equal(chromiumManifest.background.service_worker, "src/background/service-worker.js");
assert.ok(firefoxManifest.background.scripts.includes("src/shared/protocol.js"));
assert.ok(firefoxManifest.background.scripts.includes("src/background/service-worker.js"));
assert.deepEqual(chromiumManifest.host_permissions, ["https://discord.com/*"]);
assert.deepEqual(firefoxManifest.host_permissions, ["https://discord.com/*"]);

for (const manifest of [chromiumManifest, firefoxManifest]) {
  for (const permission of ["nativeMessaging", "scripting", "storage", "tabs", "alarms"]) {
    assert.ok(manifest.permissions.includes(permission));
  }
  assert.ok(manifest.content_scripts.some((script) => script.matches.includes("https://discord.com/*")));
}

const forbiddenPermissions = new Set(["cookies", "history", "webRequest", "debugger", "webRequestBlocking"]);
for (const manifest of [chromiumManifest, firefoxManifest]) {
  for (const permission of manifest.permissions) {
    assert.equal(forbiddenPermissions.has(permission), false, `Unexpected broad permission: ${permission}`);
  }
}

for (const path of [
  "src/shared/protocol.js",
  "src/background/service-worker.js",
  "src/content/discord-content.js",
  "popup/popup.js"
]) {
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  new vm.Script(source, { filename: path });
}

const protocolSource = await readFile(new URL("../src/shared/protocol.js", import.meta.url), "utf8");
const protocolSandbox = vm.createContext({ URL, crypto: webcrypto });
vm.runInContext(protocolSource, protocolSandbox);
assert.equal(protocolSandbox.PresenceProtocol.protocolVersion, 2);

const backgroundSource = await readFile(new URL("../src/background/service-worker.js", import.meta.url), "utf8");
assert.match(backgroundSource, /candidate\.getCurrentUser/);
assert.match(backgroundSource, /user\.avatar/);
assert.match(backgroundSource, /identity\.id !== selectedTarget\.accountId/);
assert.match(backgroundSource, /hello-ack/);
assert.match(backgroundSource, /mode-changed/);
assert.match(backgroundSource, /request-account-refresh/);
assert.match(backgroundSource, /shutdown/);
assert.match(backgroundSource, /type: "ping"/);
assert.match(backgroundSource, /type: "pong"/);
assert.match(backgroundSource, /type: "command-result"/);
assert.doesNotMatch(backgroundSource, /LOCAL_ACTIVITY_UPDATE|executeInDiscord|set-activity|clear-activity|activity-result/);
assert.doesNotMatch(backgroundSource, /window\.localStorage|document\.cookie|chrome\.cookies|browser\.cookies/);

const packageCheck = spawnSync(process.execPath, ["--check", "scripts/package.mjs"], { cwd: new URL("..", import.meta.url) });
assert.equal(packageCheck.status, 0, packageCheck.stderr.toString());

for (const path of [
  "src/shared/protocol.js",
  "src/background/service-worker.js",
  "src/content/discord-content.js",
  "popup/popup.js",
  chromiumManifest.action.default_popup
]) {
  await access(new URL(`../${path}`, import.meta.url));
}

console.log("Chromium and Firefox manifests, permissions, protocol v2, paths, and JavaScript syntax are valid.");

for (const target of ["chromium", "firefox"]) {
  const packaged = spawnSync(process.execPath, ["scripts/package.mjs", target], {
    cwd: new URL("..", import.meta.url)
  });
  assert.equal(packaged.status, 0, packaged.stderr.toString());
  const manifest = JSON.parse(await readFile(new URL(`../dist/${target}/manifest.json`, import.meta.url), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  for (const path of ["src/background/service-worker.js", "src/shared/protocol.js", "popup/index.html"]) {
    await access(new URL(`../dist/${target}/${path}`, import.meta.url));
  }
}

console.log("Chromium and Firefox packaged outputs are complete.");
