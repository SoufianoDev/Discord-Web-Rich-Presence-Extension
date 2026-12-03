# Privacy contract

The extension is restricted to Discord Web on `https://discord.com/*`.

It must not access or transmit:

- Discord session tokens or authentication secrets.
- Cookies or local storage.
- Message bodies, channel contents, or user activity in conversations.
- Browsing history or unrelated tab URLs.
- Credentials, payment details, or other page form contents.

The current content script reports only whether the Discord tab is visible and focused, plus a lifecycle phase. The background uses the browser-provided sender tab ID and window ID. It does not read the tab title or full URL into the payload.

Account identity is currently unavailable. Do not present an unverified display name as a verified account, and do not claim account-aware failover until stable identity correlation and tests exist.

The native host must accept only the exact extension origin(s) registered by the desktop installer and must validate all incoming messages. Local IPC between the host and desktop app must be user-scoped and protected against other local processes where the platform permits.
