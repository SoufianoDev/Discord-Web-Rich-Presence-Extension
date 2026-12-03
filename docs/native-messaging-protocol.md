# Native Messaging protocol

The protocol is JSON-based and versioned. Browser Native Messaging handles the message framing; the native host reads a 32-bit message length followed by the UTF-8 JSON payload from stdin and writes the same framing to stdout.

## Host registration

The desktop app registers the host name:

`com.soufianodev.better_rich_presence`

The host manifest must allow only the published extension ID(s). Do not use wildcard origins. Chromium uses `allowed_origins`; Firefox uses `allowed_extensions` and a browser-specific manifest location.

## Extension to host

Handshake:

```json
{
  "protocolVersion": 1,
  "type": "hello",
  "client": "discord-web-rich-presence-extension"
}
```

Tab state:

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
  },
  "account": null
}
```

Tab closed:

```json
{
  "protocolVersion": 1,
  "type": "tab-closed",
  "tabId": 42
}
```

The `account` field is explicitly null until a verified identity source is implemented. Do not infer account identity from the tab title or URL.

## Host to extension

Ready response:

```json
{
  "protocolVersion": 1,
  "type": "host-status",
  "status": "ready"
}
```

A host must reject unsupported protocol versions, oversized payloads, unknown message types, invalid tab identifiers, and malformed values. It must not write diagnostic logs to stdout because stdout is reserved for framed protocol messages; diagnostics belong on stderr or the desktop app's logger.

## Compatibility

Version changes must be additive where possible. A breaking payload change requires a protocol version increment and coordinated desktop/extension support.
