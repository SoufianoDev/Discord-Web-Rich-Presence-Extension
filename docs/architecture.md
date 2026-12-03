# Extension architecture

## Purpose

This extension is the Discord Web publisher for Better Rich Presence. It receives activity updates from the desktop app through Native Messaging and publishes them to a user-selected Discord Web tab.

Discord Web does not expose an official public API for an arbitrary browser extension to set Rich Presence. The page adapter therefore uses Discord Web's internal Webpack module loader and local activity dispatcher, following the general approach used by the open-source arRPC project. This is an unsupported integration point and can break when Discord changes its web client.

## Responsibility split

- The desktop app detects the active application and builds the Rich Presence payload.
- The browser extension lets the user select the specific Discord Web tab/session that should receive updates.
- The Native Messaging host transports validated messages between the extension and the running app.
- The page adapter injects only a Rich Presence activity object into the selected Discord Web tab.

The extension does not read Discord session tokens, cookies, local storage, message contents, channel contents, or browsing history.

## Target selection and failover

The user chooses an open Discord Web tab and assigns an account label. The label is user-provided, not verified by Discord. Tabs assigned the same label are treated as belonging to the same account.

If the selected tab closes or navigates away from discord.com, the extension selects another open tab with the same label. It never fails over to a tab with a different label. If there is no matching tab, the target becomes unavailable and activity updates stop.

Leave the label empty when a single tab should be targeted without failover.

## Data flow

```text
Desktop app
  └─ Native Messaging host
       └─ Extension background
            └─ selected Discord Web tab
                 └─ MAIN-world page adapter
                      └─ Discord Web local activity dispatcher
```

The background validates the Native Messaging message, target tab, Application ID, strings, timestamp, and HTTPS asset URLs before injection.

## Browser packaging

- Chromium browsers use the root Manifest V3 service-worker manifest.
- Firefox uses `manifests/firefox.json` with MV3 background event scripts.
- The extension source is shared. Browser packaging selects the appropriate manifest.

Initial targets are Chrome, Edge, Brave, Vivaldi, and Firefox. Opera is deferred until compatibility testing.

## Current boundaries

Implemented here: browser packaging, tab selection, user-assigned account groups, same-label failover, Native Messaging client, activity validation, and the experimental Discord Web page adapter.

Still required in the companion desktop repository: Native Messaging host executable mode, host registration for supported browsers, the local authenticated app/host transport, Browser Mode routing, and end-to-end integration tests.

The adapter must report an unavailable dispatcher rather than guessing when Discord Web changes its internal modules. Never add fallback code that reads authentication tokens or private storage.
