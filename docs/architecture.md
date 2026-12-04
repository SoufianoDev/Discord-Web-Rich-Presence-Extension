# Extension architecture

## Purpose

This extension is the Discord Web publisher for Better Rich Presence. It receives activity updates from the desktop app through Native Messaging and publishes them to a user-selected Discord Web tab.

Discord Web does not expose an official public API for an arbitrary browser extension to set Rich Presence. The page adapter therefore uses Discord Web's internal Webpack module loader and Flux dispatcher, following the approach used by Vencord's arRPC web plugin. It also resolves image URLs through Discord's internal `ApplicationAssetUtils.fetchAssetIds` before dispatching the activity. These are unsupported integration points and can break when Discord changes its web client.

## Responsibility split

- The desktop app detects the active application and builds the Rich Presence payload.
- The browser extension lets the user select the specific Discord Web tab/session that should receive updates.
- The Native Messaging host, launched from the same desktop executable, transports validated messages between the extension and the running app.
- The page adapter injects only a Rich Presence activity object into the selected Discord Web tab.

The extension does not read Discord session tokens, cookies, local storage, message contents, channel contents, or browsing history.

## Target selection and failover

The popup lists open Discord Web tabs with their signed-in account names. Account identity is read from the in-memory `UserStore.getCurrentUser()` object and uses its numeric Discord ID as the stable key. The display name is for presentation only; account matching always uses the numeric ID.

If the selected tab closes or navigates away from discord.com, the extension selects another open tab with the same Discord account ID. It never fails over to a different account. Before publishing each activity, it re-reads the selected tab's current account ID; if the user signs out or switches accounts, publishing stops and the target is invalidated.

## Data flow

```text
Desktop app
  └─ Native Messaging host
       └─ Extension background
            └─ selected Discord Web tab
                 └─ MAIN-world page adapter
                      ├─ Discord asset URL → asset ID resolver
                      └─ Discord Web local activity dispatcher
```

The background validates the Native Messaging message, target tab, Application ID, strings, timestamp, and HTTPS asset URLs before injection.

## Browser packaging

- Chromium browsers use the root Manifest V3 service-worker manifest.
- Firefox uses `manifests/firefox.json` with MV3 background event scripts.
- The extension source is shared. Browser packaging selects the appropriate manifest.

Initial targets are Chrome, Edge, Brave, Vivaldi, and Firefox. Opera is deferred until compatibility testing.

## Current boundaries

Implemented here: browser packaging, tab selection, in-memory Discord account identity, same-account failover, Native Messaging client, activity validation, and the experimental Discord Web page adapter.

Implemented in the companion desktop repository: Native Messaging host executable mode, host registration for detected browser profiles, authenticated loopback transport, and mutually exclusive Browser Mode routing. Remaining validation: real Discord Web login, visible activity rendering, asset rendering, tab failover across multiple browsers, app/extension restart, and Windows runtime testing.

The adapter must report an unavailable dispatcher rather than guessing when Discord Web changes its internal modules. Never add fallback code that reads authentication tokens or private storage.

## Lifecycle guarantees

- The background worker restores saved tab metadata, checks that the selected tab is still an open Discord Web tab, and only then reconnects to the desktop host.
- Every newly opened Native Messaging connection re-announces the restored target after storage restoration completes. This prevents the startup race where the host connects before the selected tab has been restored.
- Changing the selected tab clears the old tab activity before the new target is announced. Switching to another browser target clears the previous browser target at the desktop bridge.

## Desktop app lifecycle

- The native host re-reads the per-install configuration while waiting for the desktop app to start. It retries the authenticated loopback connection once per second, so a desktop restart can replace the port and token without requiring the extension to be reinstalled.
- If the native host process itself exits, the extension reconnects using persistent browser alarms and bounded backoff. A successful handshake resets the backoff. This does not poll Discord tabs.
- Chrome, Edge, Brave, Vivaldi, and Firefox host registration is implemented on Linux and Windows. macOS host registration is not implemented yet.
- Firefox distributed as Snap or Flatpak may require Mozilla's WebExtensions XDG portal or Native Messaging proxy before the browser can launch a host outside its sandbox.

## Account identity boundary

The extension locates Discord's in-memory UserStore export and calls `getCurrentUser()`. It reads only `id`, `username`, and `globalName`/display name. The numeric ID is the stable comparison key; display names and usernames can change. This is an undocumented Discord Web interface and may require adapter updates. The implementation must fail closed if the store is missing and must never fall back to tokens, cookies, page local storage, or message inspection.

The selected target and its numeric account ID are retained in the browser extension's own storage (session storage when supported, with extension-local storage as a fallback). This is separate from Discord page storage. If the account ID cannot be re-verified or changes, the extension clears the currently published activity before invalidating or pausing the target.

## Discord Web runtime selection

Discord Web's `webpackChunkdiscord_app` array may invoke more than one module runtime when a probe chunk is pushed. The adapter keeps every runtime callback and selects the runtime with the largest `c` module registry; the last callback is often a small shell runtime. The Flux dispatcher is taken from a store instance's `_dispatcher` rather than inferred from an arbitrary object with `dispatch`/`subscribe`. Local activity is dispatched as `LOCAL_ACTIVITY_UPDATE` with a stable synthetic `socketId` and `pid` so the activity can be replaced and cleared reliably.