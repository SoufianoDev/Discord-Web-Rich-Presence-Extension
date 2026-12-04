# Native Messaging protocol (v2)

The extension uses the browser's Native Messaging transport. The browser frames messages with a 32-bit length prefix; the native host reads and writes UTF-8 JSON payloads.

Host name:

`com.soufianodev.better_rich_presence`

Protocol version: `2`. A peer must ignore messages whose `protocolVersion` is not `2`.

Every extension-to-host message carries a unique `messageId`. The host deduplicates the most recent ID per connection. The host-to-extension messages do not need IDs except for `pong`, which echoes the ping's `messageId`.

## Extension to host

### Handshake

```json
{
  "protocolVersion": 2,
  "messageId": "6f1c2d8e-6d1a-4c6f-9a0e-2f4d7b3a1c55",
  "type": "hello",
  "client": "discord-web-rich-presence-extension",
  "extensionVersion": "0.2.0",
  "browser": "chrome",
  "capabilities": ["account-identity", "tab-title", "heartbeat", "mode-control"]
}
```

The host replies with `hello-ack`:

```json
{
  "protocolVersion": 2,
  "type": "hello-ack",
  "mode": "web"
}
```

`mode` is `web` when the desktop app has Browser Mode enabled, otherwise `desktop`.

### Selected Discord Web target

```json
{
  "protocolVersion": 2,
  "messageId": "0f4e2c1a-8b7d-4a3e-9c2f-1d6b5a4e3c21",
  "type": "target-selected",
  "tabId": 42,
  "accountId": "123456789012345678",
  "accountName": "Discord User",
  "username": "discord_user",
  "avatarUrl": "https://cdn.discordapp.com/avatars/123456789012345678/abc123.png?size=128",
  "tabTitle": "Discord | #general",
  "reason": "user-selected"
}
```

`reason` is one of `user-selected`, `same-account-failover`, or `background-reconnected`.

`accountId` is the numeric Discord user ID. `avatarUrl` is built by the extension from the UserStore avatar hash; the host accepts only `https://cdn.discordapp.com/...` URLs. `tabTitle` is the current `document.title`, bounded to 128 characters.

### Tab lifecycle

```json
{
  "protocolVersion": 2,
  "messageId": "7d2b1c4e-5a6f-4b8c-9d0e-1f2a3b4c5d6e",
  "type": "tab-state",
  "tab": {
    "id": 42,
    "windowId": 3,
    "visible": true,
    "focused": true,
    "phase": "focus",
    "title": "Discord | #general"
  }
}
```

`phase` is `loaded`, `visibilitychange`, `focus`, `blur`, or `title`. No URL, message content, or page storage is included.

### Target unavailable

```json
{
  "protocolVersion": 2,
  "messageId": "c1a2b3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  "type": "target-unavailable",
  "previousTabId": 42,
  "accountId": "123456789012345678",
  "reason": "tab-closed"
}
```

Reasons include `tab-closed`, `no-open-tab-for-account`, `discord-account-changed`, and `account-identity-unavailable`.

### Heartbeat

```json
{
  "protocolVersion": 2,
  "messageId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  "type": "ping",
  "timestamp": 1700000000000
}
```

The host replies with `pong` and the same `messageId`.

### Command result

```json
{
  "protocolVersion": 2,
  "messageId": "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e",
  "type": "command-result",
  "requestId": "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f8a9b0c",
  "ok": true,
  "error": null
}
```

The extension sends this after handling `request-account-refresh`.

## Host to extension

### Host status

```json
{ "protocolVersion": 2, "type": "host-status", "status": "ready" }
```

### Mode changed

```json
{ "protocolVersion": 2, "type": "mode-changed", "mode": "web" }
```

The extension keeps the Native Messaging port open in both modes. It does not inject activity in either mode.

### Request account refresh

```json
{ "protocolVersion": 2, "type": "request-account-refresh", "requestId": "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f8a9b0c" }
```

The extension re-reads the selected tab's account and title, clears the target if the account changed or cannot be verified, and sends `command-result`.

### Pong

```json
{ "protocolVersion": 2, "type": "pong", "messageId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", "timestamp": 1700000000000 }
```

### Shutdown

```json
{ "protocolVersion": 2, "type": "shutdown" }
```

The extension disconnects the port. The host also prunes connections that stop sending heartbeats.

## What is deliberately absent

- No `set-activity` or `clear-activity` messages. The extension never receives activity to inject into Discord Web.
- No `activity-result` messages. The extension does not dispatch Discord client internals.
- No tokens, cookies, authorization headers, messages, or page storage.
- No OAuth or user-account API calls.

The desktop app publishes activity through Discord's official local RPC (`SET_ACTIVITY`) to the running Discord Desktop client. The extension only supplies browser context.
