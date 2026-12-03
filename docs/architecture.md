# Extension architecture

## Responsibility split

The extension is a browser-side companion, not a second Rich Presence implementation.

- The content script observes only the Discord Web document lifecycle.
- The background context validates sender origin, tracks Discord tab lifecycle, and owns the Native Messaging connection.
- The native host is installed and managed by the desktop app. It forwards validated browser-session events to the running app through a local IPC channel.
- The desktop app remains the only component that builds Discord activity and owns the Discord RPC connection.

## Browser compatibility

The extension uses Manifest V3. The manifest declares both `background.service_worker` and `background.scripts` for browsers with different MV3 background implementations. Chromium uses the service worker; Firefox uses background event scripts. Keep the background implementation event-driven and do not depend on a continuously running timer.

Initial targets are Chrome, Edge, Brave, Vivaldi, and Firefox. Opera can be added after compatibility testing. Browser availability in the desktop app must be detected separately from extension installation.

## Data flow

```text
Discord Web tab
  └─ content script: visibility/focus events only
       └─ runtime message
            └─ background: validates discord.com sender + tab metadata
                 └─ Native Messaging
                      └─ desktop native host
                           └─ authenticated local IPC
                                └─ Better Rich Presence desktop app
                                     └─ Discord Desktop RPC
```

The native host is a small transport endpoint, not a second user-facing application. It must reject messages from unknown extension origins and validate every protocol field.

## Account identity and tab selection

The initial browser foundation intentionally does not claim to identify a Discord account. Reading Discord's private runtime state, session token, cookies, local storage, messages, or undocumented API responses is out of scope.

Before account-targeted selection and failover can ship, the project must establish a stable, privacy-safe account identity source visible in the normal Discord Web UI. Display names alone are not unique identifiers. If reliable identity is unavailable, the desktop app must show that state and must not merge tabs or switch accounts based on guesses.

Once identity is available, the desktop app should own the single authoritative tab per selected account. Tab close/focus events are inputs to that policy; they must not independently create duplicate activity publishers.

## Current implementation boundary

Implemented in this repository: the Manifest V3 foundation, Discord-origin lifecycle reporting, Native Messaging connection attempt, a versioned transport envelope, and protocol tests.

Not implemented yet: native host registration, desktop IPC forwarding, verified account identity, user-facing tab/account selection, same-account failover, browser-store installation flow, and end-to-end testing.
