(function (scope) {
  const protocolVersion = 1;
  const allowedPhases = new Set([
    "loaded",
    "visibilitychange",
    "focus",
    "blur",
    "pagehide"
  ]);

  function validateContentMessage(message) {
    return Boolean(
      message &&
      typeof message === "object" &&
      message.type === "discord-tab-state" &&
      typeof message.visible === "boolean" &&
      typeof message.focused === "boolean" &&
      allowedPhases.has(message.phase)
    );
  }

  function toNativeTabState(message, senderTab) {
    if (!validateContentMessage(message) || !senderTab || !Number.isSafeInteger(senderTab.id)) {
      return null;
    }

    return {
      protocolVersion,
      type: "tab-state",
      tab: {
        id: senderTab.id,
        windowId: Number.isSafeInteger(senderTab.windowId) ? senderTab.windowId : null,
        visible: message.visible,
        focused: message.focused,
        phase: message.phase
      },
      account: null
    };
  }

  function toNativeTabClosed(tabId) {
    if (!Number.isSafeInteger(tabId)) {
      return null;
    }

    return {
      protocolVersion,
      type: "tab-closed",
      tabId
    };
  }

  scope.PresenceProtocol = Object.freeze({
    protocolVersion,
    validateContentMessage,
    toNativeTabState,
    toNativeTabClosed
  });
})(globalThis);
