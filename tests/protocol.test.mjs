import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/shared/protocol.js", import.meta.url), "utf8");
const sandbox = vm.createContext({ URL, crypto: webcrypto });
vm.runInContext(source, sandbox);
const protocol = sandbox.PresenceProtocol;

test("uses protocol version 2", () => {
  assert.equal(protocol.protocolVersion, 2);
});

test("accepts valid Discord tab lifecycle events, including title changes", () => {
  for (const phase of ["loaded", "visibilitychange", "focus", "blur", "title"]) {
    assert.equal(
      protocol.validateContentMessage({
        type: "discord-tab-state",
        phase,
        visible: true,
        focused: true,
        title: "Discord | #general"
      }),
      true
    );
  }
});

test("rejects invalid event phases", () => {
  assert.equal(protocol.validateContentMessage({
    type: "discord-tab-state",
    phase: "message-read",
    visible: true,
    focused: true
  }), false);
});

test("builds tab payload with the title but without URL or page content", () => {
  const payload = protocol.toNativeTabState(
    {
      type: "discord-tab-state",
      phase: "visibilitychange",
      visible: false,
      focused: false,
      title: "Discord | #general",
      content: "must not be forwarded"
    },
    { id: 42, windowId: 3, url: "https://discord.com/channels/private" }
  );

  assert.equal(payload.protocolVersion, 2);
  assert.equal(payload.type, "tab-state");
  assert.deepEqual(JSON.parse(JSON.stringify(payload.tab)), {
    id: 42,
    windowId: 3,
    visible: false,
    focused: false,
    phase: "visibilitychange",
    title: "Discord | #general"
  });
  assert.equal("content" in payload, false);
  assert.equal("url" in payload, false);
});

test("falls back to the tab title and bounds it", () => {
  const payload = protocol.toNativeTabState(
    { type: "discord-tab-state", phase: "loaded", visible: true, focused: true },
    { id: 7, windowId: 1, title: "A".repeat(200) }
  );
  assert.equal(payload.tab.title, "A".repeat(128));
});

test("builds a validated Discord account identity payload", () => {
  const message = protocol.targetSelectedMessage(
    {
      tabId: 42,
      accountId: "123456789012345678",
      accountName: "  " + "A".repeat(60) + "  ",
      username: "example_user",
      avatarHash: "abc_DEF123",
      discriminator: "1234",
      tabTitle: "Discord | #general"
    },
    "background-reconnected"
  );

  assert.deepEqual(JSON.parse(JSON.stringify(message)), {
    protocolVersion: 2,
    type: "target-selected",
    tabId: 42,
    accountId: "123456789012345678",
    accountName: "A".repeat(48),
    username: "example_user",
    avatarUrl: "https://cdn.discordapp.com/avatars/123456789012345678/abc_DEF123.png?size=128",
    tabTitle: "Discord | #general",
    reason: "background-reconnected"
  });
  assert.equal(protocol.targetSelectedMessage({ tabId: 42, accountName: "No ID" }), null);
  assert.equal(protocol.targetSelectedMessage({ tabId: -1, accountId: "123456789012345678" }), null);
});

test("uses Discord's Snowflake formula for migrated default avatars", () => {
  const accountId = "123456789012345678";
  const index = Number((BigInt(accountId) >> 22n) % 6n);
  assert.equal(
    protocol.avatarUrl(accountId, ""),
    `https://cdn.discordapp.com/embed/avatars/${index}.png`
  );
  assert.equal(
    protocol.avatarUrl(accountId, "", "0"),
    `https://cdn.discordapp.com/embed/avatars/${index}.png`
  );
});

test("uses the legacy discriminator formula for old default avatars", () => {
  assert.equal(
    protocol.avatarUrl("123456789012345678", "", "1234"),
    "https://cdn.discordapp.com/embed/avatars/4.png"
  );
});

test("prefers custom avatar hashes and rejects malformed account IDs", () => {
  assert.equal(
    protocol.avatarUrl("123456789012345678", "avatar_hash"),
    "https://cdn.discordapp.com/avatars/123456789012345678/avatar_hash.png?size=128"
  );
  assert.equal(protocol.avatarUrl("not-an-id", "hash"), "");
});

test("adds a unique message id for host deduplication", () => {
  const message = protocol.withMessageId({ protocolVersion: 2, type: "ping" });
  assert.equal(typeof message.messageId, "string");
  assert.ok(message.messageId.length > 8);
  assert.equal(protocol.withMessageId(message).messageId, message.messageId);
});
