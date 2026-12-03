# Privacy contract

The extension is restricted to `https://discord.com/*`.

It must not access or transmit:

- Discord session tokens or authentication secrets.
- Cookies or local storage.
- Message bodies, channel contents, or user activity in conversations.
- Browsing history or unrelated tab URLs.
- Credentials, payment details, or other page form contents.

The content script reports only whether the Discord tab is visible and focused, plus a lifecycle phase. The background uses the browser-provided tab and window IDs. It does not forward tab titles or full URLs.

The popup reads the current Discord user's numeric account ID, username, and display name from Discord Web's in-memory UserStore. The numeric ID is used to verify the selected account and perform same-account tab failover. The display name is shown in the popup. These fields are sent only to the local desktop app over Native Messaging; no remote service receives them. The selected tab and account metadata are stored in the extension's own browser storage (session storage where supported, otherwise extension-local storage) so the target can be restored. The extension never accesses Discord's page localStorage.

The extension reads only the current UserStore user's ID, username, and display name from Discord Web's in-memory Webpack modules. It does not read authentication tokens, cookies, page local storage, message contents, channel contents, or browsing history. The page adapter separately locates Discord Web's internal Flux dispatcher, resolves image URLs using the internal ApplicationAssetUtils module, and sends an activity object. These are undocumented Discord Web internals and may stop working after a web-client update.

The `alarms` permission is used only to retry a disconnected Native Messaging host with bounded delays. It does not inspect browsing activity or schedule background collection.
