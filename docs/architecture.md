# Architecture

The extension is a context provider, not a Rich Presence publisher.

```
Discord Web tab
  ├─ read-only UserStore probe (id, username, display name, avatar hash, legacy discriminator for default-avatar fallback)
  ├─ document.title
  └─ visibility/focus
        │
        ▼
MV3 service worker
  ├─ validates and bounds every field
  ├─ tracks the selected tab and same-account failover
  ├─ Native Messaging port (v2)
  └─ heartbeat + reconnect alarms
        │
        ▼
Better RPC desktop app
  ├─ BrowserBridge validates the target and compares account IDs
  ├─ Browser Mode controller builds the activity
  └─ official Discord RPC SET_ACTIVITY to the running Discord client
```

## Why the extension does not publish

The previous implementation dispatched Discord Web's internal `LOCAL_ACTIVITY_UPDATE` action through an undocumented Flux dispatcher. That is client manipulation: it depends on private module layout, does not reliably publish to the profile, and can show “live” when nothing reached Discord.

The supported path is Discord's local RPC. Discord's documentation states that RPC Rich Presence works with a running desktop client and does not support web clients as the publishing target. The desktop app already owns an RPC connection and a registered application ID, so Browser Mode publishes there. The extension supplies the selected Web account and tab title as context.

## Account matching

The desktop app reads the signed-in Desktop account from the RPC `READY` event. It compares that numeric user ID with the Web account ID from the extension.

- Match: Browser Mode may publish.
- Mismatch: publishing is blocked and the UI shows both accounts.
- Unknown: publishing is blocked until both IDs are available.

This is the central limitation: RPC can only publish as the account signed into the local Discord client. If Discord Web uses a different account, there is no supported way for this extension to publish as that Web account. It does not use OAuth, user tokens, or self-bot behavior to work around that.

## Lifecycle

- The service worker connects to the native host on startup when a Discord tab exists, on popup open, and on a heartbeat alarm.
- `hello` / `hello-ack` negotiates protocol v2 and the desktop mode.
- The desktop keeps the port open in both modes so it can send `mode-changed` when the user flips the selector. The publishing branch is off in Desktop Mode.
- Heartbeats run every minute. The host prunes connections that are silent for three minutes.
- Reconnects use bounded backoff (`30s`, `60s`, `120s`, `300s`).
- Switching modes clears the target on the desktop side; switching back sends `request-account-refresh` so the extension re-verifies the account and title.

## Failure behavior

| Condition | Behavior |
| --- | --- |
| No Discord Web tab | `browser-waiting` |
| Tab open, no selected account | `browser-no-account` |
| Selected account differs from Desktop | `account-mismatch`, publishing blocked |
| Desktop client not running | `connecting`, publishing blocked |
| Account identity unavailable | target cleared, `browser-no-account` |
| Tab closed | same-account failover or target cleared |
| Account changed in the tab | target cleared, user must reselect |

## Privacy boundary

The extension reads the signed-in user's `id`, `username`, `globalName`, `avatar`, and `document.title`. It reads `discriminator` only to calculate the correct default avatar for legacy accounts; that field is not forwarded to the desktop app. It does not read messages, tokens, cookies, authorization headers, or page storage. It sends only the bounded fields listed in `native-messaging-protocol.md` to `127.0.0.1` through the browser's Native Messaging transport.

See `privacy.md` for details.
