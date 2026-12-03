# Privacy contract

The extension is restricted to `https://discord.com/*`.

It must not access or transmit:

- Discord session tokens or authentication secrets.
- Cookies or local storage.
- Message bodies, channel contents, or user activity in conversations.
- Browsing history or unrelated tab URLs.
- Credentials, payment details, or other page form contents.

The content script reports only whether the Discord tab is visible and focused, plus a lifecycle phase. The background uses the browser-provided tab and window IDs. It does not forward tab titles or full URLs.

The account label in the popup is entered by the user. It is only a local grouping hint for tab failover, not an identity verified by Discord. Use the same label only for tabs signed into the same Discord account.

The page adapter locates Discord Web's internal Flux dispatcher, resolves image URLs using the internal ApplicationAssetUtils module, and sends an activity object. It does not inspect authentication state or access private account data. These are undocumented Discord Web internals and may stop working after a web-client update.

The `alarms` permission is used only to retry a disconnected Native Messaging host with bounded delays. It does not inspect browsing activity or schedule background collection.
