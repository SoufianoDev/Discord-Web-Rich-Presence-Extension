# Discord Web Rich Presence Extension

Provides the selected Discord Web account and tab context to [Better Rich Presence](https://github.com/SoufianoDev/Better-Rich-Presence-For-Discord). The desktop app publishes Rich Presence through Discord's official local RPC; the extension does not inject activity into Discord Web.

## Requirements

- Better Rich Presence desktop app with Browser Mode.
- Discord Desktop running and signed into the same account as Discord Web.
- Chrome/Chromium 111+ or Firefox 128+.
- The Better RPC native host installed by the desktop app.

## Installation

Download the package for your browser from [GitHub Releases](https://github.com/SoufianoDev/Discord-Web-Rich-Presence-Extension/releases/latest).

### Chrome, Chromium, Edge, Brave, and Vivaldi

1. Download and extract `discord-web-rich-presence-chromium.zip` from Releases, or download the `discord-web-rich-presence-chromium` artifact from a successful Verify workflow run and extract it.
2. Open the browser's extensions page:
   - Chrome / Chromium: `chrome://extensions`
   - Microsoft Edge: `edge://extensions`
   - Brave: `brave://extensions`
   - Vivaldi: `vivaldi://extensions`
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose the directory that directly contains `manifest.json`. For a Releases ZIP, this is the extracted `chromium` directory; for a Verify artifact, it is the artifact's extraction directory.
5. Keep the extension enabled and open Discord Web.

### Firefox

The Firefox package is currently an unsigned experimental build. It can be loaded temporarily for testing:

1. Download and extract `discord-web-rich-presence-firefox.zip` from Releases, or download the `discord-web-rich-presence-firefox` artifact from a successful Verify workflow run and extract it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Select **Load Temporary Add-on**.
4. Choose `manifest.json` from the extracted `firefox` directory for a Releases ZIP, or from the artifact's extraction directory for a Verify artifact.

Firefox removes temporary add-ons when it restarts. A persistent Firefox installation requires a Mozilla-signed add-on; that distribution path is not available yet.

**Release availability:** downloadable packages appear here after a matching `v<version>` tag is published. Until the first tagged release is published, the Releases page may be empty.

**Temporary packages before the first release:** open the [Verify workflow](https://github.com/SoufianoDev/Discord-Web-Rich-Presence-Extension/actions/workflows/verify.yml), select the latest successful run, and download the `discord-web-rich-presence-chromium` or `discord-web-rich-presence-firefox` artifact. Extract it and follow the browser-specific steps above.

## How it works

1. Open Discord Web and sign in.
2. Open the extension popup.
3. Select the Discord Web tab and click **Use this account**.
4. In Better RPC, switch the main selector to **Browser Mode**.

The extension sends the account name, username, avatar, numeric ID, and tab title to the local desktop app over Native Messaging. Better RPC compares the Web account ID with the Discord Desktop account ID. If they match, it publishes “Discord Web” with the tab title. If they differ or cannot be verified, it blocks publishing and shows why.

## Why the accounts must match

Discord RPC Rich Presence works through the running Discord Desktop client. It cannot publish as a different Discord Web account. This extension does not use OAuth, user tokens, or self-bot behavior, so it cannot target a different Web account. See [Architecture](docs/architecture.md) for the full limitation.

## Security and privacy

The extension reads the signed-in user's `id`, `username`, `globalName`, `avatar`, and `document.title`. It reads `discriminator` only to calculate the correct legacy default avatar and does not forward it to the desktop app. It does not read messages, tokens, cookies, authorization headers, or page storage. See [Privacy](docs/privacy.md).

## Protocol

Native Messaging protocol v2 is documented in [docs/native-messaging-protocol.md](docs/native-messaging-protocol.md).

## Development

```sh
npm test
npm run check
npm run package:chromium
npm run package:firefox
```

Tests are source-level regression tests; they are not browser integration tests.

## Status

Experimental. The extension and desktop app must be built and installed from the same release. The live Chrome session is not restarted by the test suite.
