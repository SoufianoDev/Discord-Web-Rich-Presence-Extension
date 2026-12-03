import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/shared/protocol.js", import.meta.url), "utf8");
const sandbox = vm.createContext({});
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

test("rejects messages with unknown event phases", () => {
  assert.equal(
    protocol.validateContentMessage({
      type: "discord-tab-state",
      phase: "message-read",
      visible: true,
      focused: true
    }),
    false
  );
});

test("builds a minimal tab payload without account or page content", () => {
  const payload = protocol.toNativeTabState(
    {
      type: "discord-tab-state",
      phase: "visibilitychange",
      visible: false,
      focused: false,
      account: { id: "untrusted" },
      message: "must not be forwarded",
      url: "https://discord.com/channels/private"
    },
    { id: 42, windowId: 3, url: "https://discord.com/channels/private" }
  );

  assert.equal(payload.protocolVersion, 1);
  assert.equal(payload.type, "tab-state");
  assert.deepEqual(
    JSON.parse(JSON.stringify(payload.tab)),
    {
      id: 42,
      windowId: 3,
      visible: false,
      focused: false,
      phase: "visibilitychange"
    }
  );
  assert.equal(payload.account, null);
  assert.equal("message" in payload, false);
  assert.equal("url" in payload, false);
});

test("rejects tab state without a browser-provided tab ID", () => {
  const payload = protocol.toNativeTabState(
    {
      type: "discord-tab-state",
      phase: "loaded",
      visible: true,
      focused: true
    },
    { windowId: 3 }
  );

  assert.equal(payload, null);
});

test("builds tab-close events only for valid tab IDs", () => {
  assert.equal(protocol.toNativeTabClosed(42).tabId, 42);
  assert.equal(protocol.toNativeTabClosed("42"), null);
});
