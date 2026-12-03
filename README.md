# Discord Web Rich Presence Extension

A browser extension companion for [Better Rich Presence for Discord](https://github.com/SoufianoDev/Better-Rich-Presence-For-Discord).

The extension connects a user-selected Discord Web session to the desktop app through browser Native Messaging. It is not a standalone Rich Presence client: the desktop app remains responsible for process detection, activity building, and Discord RPC.

## Current status

This repository is being initialized. The first implementation milestone is the browser-side foundation:

- Detect Discord Web tabs without reading message content.
- Track tab visibility and focus using browser lifecycle events.
- Establish a versioned Native Messaging protocol with the desktop app.
- Keep browser-specific packaging compatible with Chromium browsers and Firefox.

Account identification, account-targeted tab selection, failover, and end-to-end desktop integration are not considered complete until they are implemented and tested together.

## Privacy boundaries

The extension must never read or transmit Discord session tokens, cookies, local storage, message contents, or browsing history. It is limited to `https://discord.com/*`. It sends only the minimum tab lifecycle metadata required for the desktop integration. Account identity will only be accepted from a documented, user-visible source; if it cannot be determined reliably, the extension must report it as unavailable rather than guess.

## Development

Requires Node.js 22 or newer.

```sh
npm test
npm run check
```

Load the repository as an unpacked extension in a Chromium-based browser or Firefox after checking the browser-specific notes in [docs/architecture.md](docs/architecture.md).

## Companion desktop app

[Better Rich Presence for Discord](https://github.com/SoufianoDev/Better-Rich-Presence-For-Discord)

## License

MIT. See [LICENSE](LICENSE).
