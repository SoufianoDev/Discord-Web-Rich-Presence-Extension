# Privacy

## What the extension reads

From the Discord Web tab:

- signed-in user `id` (numeric Discord user ID)
- `username`
- `globalName` (display name), falling back to `username`
- `avatar` hash
- `discriminator`, used only to calculate the legacy default-avatar index when no custom avatar exists
- `document.title`
- tab visibility and focus

The UserStore probe is read-only. It calls `getCurrentUser()` and reads those fields. The discriminator is used only to calculate the fallback avatar for legacy accounts; it is not sent to the desktop app. The ID-based Snowflake formula is used for migrated accounts. The probe does not mutate Discord state.

## What the extension sends

Only to the local Better RPC native host over the browser's Native Messaging transport:

- protocol version, message ID, and message type
- browser name and extension version
- selected tab ID and window ID
- account ID, display name, username, and avatar URL
- tab title (bounded to 128 characters)
- visibility, focus, and lifecycle phase
- heartbeat timestamps and command results

The native host is registered for this extension ID only. The host communicates with the desktop app over a loopback TCP connection protected by a per-install secret.

## What the extension does not access

- Discord tokens or refresh tokens
- cookies
- authorization headers
- messages or message content
- channel contents
- page local storage, session storage, or IndexedDB
- OAuth scopes or user-account API calls
- Discord's internal activity dispatcher

## What is published

The desktop app publishes the activity through Discord's official local RPC to the running Discord Desktop client. The extension does not inject anything into Discord Web.

The published activity contains a generic “Discord Web” line and the selected tab title. The tab title can include a server or channel name. Only enable Browser Mode when you are willing to show that title on your Discord profile.

## Retention

The extension stores the selected target and tracked tab state in `chrome.storage.session` when available, otherwise `chrome.storage.local`. This is local to the browser profile. The desktop app stores its own settings in its normal settings store.

The extension sends no analytics and makes no network requests other than Discord Web page access and the local Native Messaging host.

## Permissions

- `nativeMessaging`: talk to the local Better RPC host.
- `storage`: remember the selected target and tab state.
- `tabs`: find Discord Web tabs and read their titles.
- `scripting`: run the read-only UserStore probe in the Discord Web page.
- `alarms`: heartbeat and bounded reconnect.
- `https://discord.com/*`: required for the content script and probe.

No `cookies`, `history`, `webRequest`, or `debugger` permission is requested.
