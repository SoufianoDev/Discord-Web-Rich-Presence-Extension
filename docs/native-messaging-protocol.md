# Native Messaging protocol

The extension uses the browser's Native Messaging transport. The browser frames messages with a 32-bit length prefix; the native host reads and writes UTF-8 JSON payloads.

The host name is:

`com.soufianodev.better_rich_presence`

## Extension to host

Handshake:

```json
{
  "protocolVersion": 1,
  "type": "hello",
  "client": "discord-web-rich-presence-extension",
  "browser": "chrome"
}
```

Selected target:

```json
{
  "protocolVersion": 1,
  "type": "target-selected",
  "tabId": 42,
  "accountId": "123456789012345678",
  "accountName": "Discord User",
  "reason": "user-selected"
}
```

Tab lifecycle:

```json
{
  "protocolVersion": 1,
  "type": "tab-state",
  "tab": {
    "id": 42,
    "windowId": 3,
    "visible": true,
    "focused": true,
    "phase": "focus"
  }
}
```

Activity result:

```json
{
  "protocolVersion": 1,
  "type": "activity-result",
  "success": true,
  "tabId": 42,
  "reason": null
}
```

## Host to extension

Ready response:

```json
{
  "protocolVersion": 1,
  "type": "host-status",
  "status": "ready"
}
```

Set activity:

```json
{
  "protocolVersion": 1,
  "type": "set-activity",
  "activity": {
    "application_id": "123456789012345678",
    "name": "Better Rich Presence",
    "details": "Visual Studio Code · project",
    "state": "Editing main.rs (Rust)",
    "assets": {
      "large_image": "https://cdn.example.com/vscode.png",
      "large_text": "Visual Studio Code",
      "small_image": "https://cdn.example.com/rust.png",
      "small_text": "Rust"
    },
    "timestamps": {
      "start": 1700000000
    }
  }
}
```

Clear activity:

```json
{
  "protocolVersion": 1,
  "type": "clear-activity"
}
```

## Validation

- Reject unsupported protocol versions and unknown message types.
- Application IDs must contain 17–20 decimal digits.
- Activity images must use HTTPS URLs.
- Activity strings are length-limited before dispatch.
- The native host must allow only the published extension ID(s).
- The native host must not write logs to stdout; stdout is reserved for framed messages.

## Reconnection

The `accountId` is the 17–20 digit Discord user ID read from the selected tab’s in-memory UserStore; `accountName` is display-only. The native host repeatedly reads the current per-install config and attempts the authenticated loopback connection until the desktop app is available. It re-reads the config on every retry so app restarts can use a new port and token. If the host process exits, the extension schedules a persistent browser alarm with bounded backoff and re-announces the selected target after a successful reconnect.
