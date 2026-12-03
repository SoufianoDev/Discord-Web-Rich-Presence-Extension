# Discord Web Rich Presence Extension

A browser extension companion for [Better Rich Presence for Discord](https://github.com/SoufianoDev/Better-Rich-Presence-For-Discord).

It receives activity updates from the desktop app through Native Messaging and publishes them to a user-selected Discord Web tab. The user chooses a Discord Web tab from a list showing its signed-in Discord account. Same-account failover uses the numeric Discord user ID read from Discord Web's in-memory UserStore.

## Status

The browser-side implementation includes:

- Chromium and Firefox Manifest V3 packaging.
- Discord Web tab discovery and target selection.
- Signed-in Discord account discovery and same-account tab failover.
- Native Messaging client with a versioned JSON protocol.
- Experimental Discord Web activity dispatcher and Discord asset-ID resolution.
- Validation for Application IDs, activity text, timestamps, and HTTPS assets.

The desktop companion now includes the Native Messaging host, browser-profile registration, and mutually exclusive Browser Mode routing. The two repositories are wired together and CI-tested. Live end-to-end testing against an authenticated Discord Web session has not yet been completed; treat the adapter as experimental.

## Compatibility

The Discord Web adapter uses undocumented internal Webpack and activity-dispatcher interfaces. Discord does not provide a public API for arbitrary browser extensions to publish Rich Presence. The adapter can break when Discord updates its web client.

The extension reads only the current user's numeric ID, username, and display name from Discord Web's in-memory UserStore. It does not read tokens, cookies, page local storage, messages, or browsing history. The ID is used for local account verification and failover.

## Development

Requires Node.js 22 or newer.

```sh
npm install
npm test
npm run check
npm run package:chromium
npm run package:firefox
```

Load `dist/chromium` as an unpacked extension in Chrome, Edge, Brave, or Vivaldi. Load `dist/firefox` as a temporary add-on in Firefox. Successful Verify runs also publish downloadable Chromium and Firefox package artifacts. The desktop companion registers Native Messaging on Linux and Windows; macOS registration is not implemented. Firefox Snap/Flatpak packages may require the Mozilla Native Messaging portal/proxy.

## Companion desktop app

[Better Rich Presence for Discord](https://github.com/SoufianoDev/Better-Rich-Presence-For-Discord)

## License

MIT. See [LICENSE](LICENSE).
