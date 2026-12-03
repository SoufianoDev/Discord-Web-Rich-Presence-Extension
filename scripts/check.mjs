import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));

assert.equal(manifest.manifest_version, 3);
assert.ok(manifest.permissions.includes("nativeMessaging"));
assert.deepEqual(manifest.host_permissions, ["https://discord.com/*"]);
assert.equal(manifest.background.service_worker, "src/background/service-worker.js");
assert.ok(manifest.background.scripts.includes("src/background/service-worker.js"));

for (const path of [
  manifest.background.service_worker,
  ...manifest.background.scripts,
  ...manifest.content_scripts.flatMap((entry) => entry.js),
  manifest.action.default_popup
]) {
  await access(new URL(`../${path}`, import.meta.url));
}

const forbiddenPermissions = new Set(["cookies", "history", "webRequest", "debugger"]);
for (const permission of manifest.permissions) {
  assert.equal(forbiddenPermissions.has(permission), false, `Unexpected broad permission: ${permission}`);
}

console.log("Manifest and packaged source paths are valid.");
