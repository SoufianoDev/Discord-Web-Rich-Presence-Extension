(function (scope) {
  const protocolVersion = 1;
  const allowedPhases = new Set(["loaded", "visibilitychange", "focus", "blur"]);

  function validateContentMessage(message) {
    return Boolean(message && typeof message === "object" &&
      message.type === "discord-tab-state" &&
      typeof message.visible === "boolean" &&
      typeof message.focused === "boolean" &&
      allowedPhases.has(message.phase));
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
        phase: message.phase
      }
    };
  }

  function targetSelectedMessage(target, reason = "user-selected") {
    if (!target || !Number.isSafeInteger(target.tabId) || target.tabId < 0) return null;
    const accountId = typeof target.accountId === "string" && /^\d{17,20}$/.test(target.accountId)
      ? target.accountId
      : "";
    if (!accountId) return null;
    const accountName = typeof target.accountName === "string"
      ? target.accountName.trim().slice(0, 48)
      : "";
    const allowedReasons = new Set(["user-selected", "same-account-failover", "background-reconnected"]);
    return {
      protocolVersion,
      type: "target-selected",
      tabId: target.tabId,
      accountId,
      accountName,
      reason: allowedReasons.has(reason) ? reason : "user-selected"
    };
  }

  function normalizeActivity(source) {
    if (!source || typeof source !== "object") return null;
    const applicationId = String(source.application_id ?? "");
    if (!/^\d{17,20}$/.test(applicationId)) return null;

    const safeText = (value, limit = 128) =>
      typeof value === "string" ? value.trim().slice(0, limit) : "";
    const safeAsset = (value) => {
      if (typeof value !== "string" || !value) return "";
      try {
        const url = new URL(value);
        return url.protocol === "https:" ? url.href : "";
      } catch {
        return "";
      }
    };

    const activity = {
      application_id: applicationId,
      name: safeText(source.name, 128) || "Better Rich Presence",
      type: 0,
      details: safeText(source.details),
      state: safeText(source.state),
      assets: {}
    };

    for (const [key, value] of [
      ["large_image", safeAsset(source.assets?.large_image)],
      ["small_image", safeAsset(source.assets?.small_image)],
      ["large_text", safeText(source.assets?.large_text)],
      ["small_text", safeText(source.assets?.small_text)]
    ]) {
      if (value) activity.assets[key] = value;
    }

    const start = source.timestamps?.start;
    if (Number.isSafeInteger(start) && start > 0) {
      activity.timestamps = { start: start < 10000000000 ? start * 1000 : start };
    }
    return activity;
  }

  scope.PresenceProtocol = Object.freeze({
    protocolVersion,
    validateContentMessage,
    toNativeTabState,
    targetSelectedMessage,
    normalizeActivity
  });
})(globalThis);
