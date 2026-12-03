import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/shared/protocol.js", import.meta.url), "utf8");
const sandbox = vm.createContext({ URL });
vm.runInContext(source, sandbox);
const protocol = sandbox.PresenceProtocol;

test("accepts valid Discord tab lifecycle events", () => {
  assert.equal(
    protocol.validateContentMessage({
      type: "discord-tab-state",
      phase: "focus",
      visible: true,
      focused: true
    }),
    true
  );
});

test("rejects invalid event phases", () => {
  assert.equal(protocol.validateContentMessage({
    type: "discord-tab-state",
    phase: "message-read",
    visible: true,
    focused: true
  }), false);
});

test("builds minimal tab payload without forwarding URL or page content", () => {
  const payload = protocol.toNativeTabState(
    {
      type: "discord-tab-state",
      phase: "visibilitychange",
      visible: false,
      focused: false,
      content: "must not be forwarded"
    },
    { id: 42, windowId: 3, url: "https://discord.com/channels/private" }
  );

  assert.equal(payload.protocolVersion, 1);
  assert.equal(payload.type, "tab-state");
  assert.deepEqual(JSON.parse(JSON.stringify(payload.tab)), {
    id: 42,
    windowId: 3,
    visible: false,
    focused: false,
    phase: "visibilitychange"
  });
  assert.equal("content" in payload, false);
  assert.equal("url" in payload, false);
});

test("normalizes a valid activity and keeps HTTPS assets only", () => {
  const activity = protocol.normalizeActivity({
    application_id: "123456789012345678",
    name: "Better Rich Presence",
    details: "Visual Studio Code",
    state: "Editing main.rs",
    assets: {
      large_image: "https://cdn.example.com/vscode.png",
      small_image: "http://cdn.example.com/rust.png",
      large_text: "VS Code"
    },
    timestamps: { start: 1700000000 }
  });

  assert.equal(activity.application_id, "123456789012345678");
  assert.equal(activity.type, 0);
  assert.equal(activity.assets.large_image, "https://cdn.example.com/vscode.png");
  assert.equal("small_image" in activity.assets, false);
  assert.deepEqual(JSON.parse(JSON.stringify(activity.timestamps)), { start: 1700000000000 });
});

test("rejects malformed Application IDs and invalid payloads", () => {
  assert.equal(protocol.normalizeActivity(null), null);
  assert.equal(protocol.normalizeActivity({ application_id: "not-an-id" }), null);
  assert.equal(protocol.normalizeActivity({
    application_id: "123456789012345678",
    details: 5
  }).details, "");
});


test("sends a validated Discord account ID with a bounded display name", () => {
  const message = protocol.targetSelectedMessage(
    { tabId: 42, accountId: "123456789012345678", accountName: "  " + "A".repeat(60) + "  " },
    "background-reconnected"
  );

  assert.deepEqual(JSON.parse(JSON.stringify(message)), {
    protocolVersion: 1,
    type: "target-selected",
    tabId: 42,
    accountId: "123456789012345678",
    accountName: "A".repeat(48),
    reason: "background-reconnected"
  });
  assert.equal(protocol.targetSelectedMessage({ tabId: 42, accountName: "No ID" }), null);
  assert.equal(protocol.targetSelectedMessage({ tabId: -1, accountId: "123456789012345678" }), null);
});
