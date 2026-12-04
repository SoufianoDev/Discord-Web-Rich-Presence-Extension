(function (scope) {
  const protocolVersion = 2;
  const allowedPhases = new Set(["loaded", "visibilitychange", "focus", "blur", "title"]);

  function isDiscordUserId(value) {
    return typeof value === "string" && /^\d{17,20}$/.test(value);
  }

  function safeText(value, limit = 128) {
    return typeof value === "string"
      ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, limit)
      : "";
  }

  function avatarUrl(accountId, avatarHash, discriminator = "") {
    if (!isDiscordUserId(accountId)) return "";
    if (typeof avatarHash === "string" && /^[A-Za-z0-9_]{1,64}$/.test(avatarHash)) {
      return `https://cdn.discordapp.com/avatars/${accountId}/${avatarHash}.png?size=128`;
    }
    const isLegacyDiscriminator =
      typeof discriminator === "string" &&
      /^\\d{1,4}$/.test(discriminator) &&
      discriminator !== "0";
    const index = isLegacyDiscriminator
      ? Number(discriminator) % 5
      : Number((BigInt(accountId) >> 22n) % 6n);
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
  }

  function validateContentMessage(message) {
    return Boolean(message && typeof message === "object" &&
      message.type === "discord-tab-state" &&
      typeof message.visible === "boolean" &&
      typeof message.focused === "boolean" &&
      allowedPhases.has(message.phase) &&
      (message.title === undefined || typeof message.title === "string"));
  }

  function toNativeTabState(message, senderTab) {
    if (!validateContentMessage(message) || !senderTab || !Number.isSafeInteger(senderTab.id)) return null;
    return {
      protocolVersion,
      type: "tab-state",
      tab: {
        id: senderTab.id,
        windowId: Number.isSafeInteger(senderTab.windowId) ? senderTab.windowId : null,
        visible: message.visible,
        focused: message.focused,
        phase: message.phase,
        title: safeText(message.title || senderTab.title, 128)
      }
    };
  }

  function targetSelectedMessage(target, reason = "user-selected") {
    if (!target || !Number.isSafeInteger(target.tabId) || target.tabId < 0) return null;
    const accountId = isDiscordUserId(target.accountId) ? target.accountId : "";
    if (!accountId) return null;
    const accountName = safeText(target.accountName, 48);
    const username = safeText(target.username, 48) || accountName;
    const allowedReasons = new Set(["user-selected", "same-account-failover", "background-reconnected"]);
    return {
      protocolVersion,
      type: "target-selected",
      tabId: target.tabId,
      accountId,
      accountName: accountName || username,
      username,
      avatarUrl: avatarUrl(accountId, target.avatarHash, target.discriminator),
      tabTitle: safeText(target.tabTitle, 128),
      reason: allowedReasons.has(reason) ? reason : "user-selected"
    };
  }

  function withMessageId(message) {
    if (!message || typeof message !== "object" || message.messageId) return message;
    let messageId;
    try {
      messageId = crypto.randomUUID();
    } catch {
      messageId = `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }
    return { ...message, messageId };
  }

  scope.PresenceProtocol = Object.freeze({
    protocolVersion,
    isDiscordUserId,
    avatarUrl,
    validateContentMessage,
    toNativeTabState,
    targetSelectedMessage,
    withMessageId
  });
})(globalThis);
