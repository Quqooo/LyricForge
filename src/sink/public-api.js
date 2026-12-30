// window.LyricForge 对外标准契约（供 UI 快捷栏及未来 RNPN-Native 工具栏接入）

export function installPublicApi({ getState, getAmllState, getCapabilities, actions, subscribe } = {}) {
  const resolveCapabilities = () => {
    if (typeof getCapabilities === "function") {
      return getCapabilities();
    }
    const st = typeof getState === "function" ? getState() : null;
    if (st && st.capabilities && typeof st.capabilities === "object") {
      return Object.assign({}, st.capabilities);
    }
    const amll =
      typeof getAmllState === "function"
        ? getAmllState()
        : st && st.amll && typeof st.amll === "object"
        ? Object.assign({}, st.amll)
        : {
            enabled: false,
            configured: false,
            pluginEnabled: Boolean(st?.enabled),
            preferOverAlign: true,
            priority: "official",
            bgVocalMode: "ignore",
          };
    const enabled = Boolean(st ? st.enabled : amll.pluginEnabled);
    return {
      enabled,
      streamGranularity: st?.streamGranularity === "char" ? "char" : "line",
      amll,
      align: {
        enabled: false,
        configured: false,
        modelType: "nla_v3",
        ready: false,
      },
      generate: {
        auto: false,
        autoConfigured: false,
        route: "cloud_asr",
        ready: false,
      },
      translate: {
        autoTranslate: false,
        autoTranslateConfigured: false,
        autoRomanize: false,
        autoRomanizeConfigured: false,
        translateReady: false,
        romanizeReady: false,
      },
      canGenerate: false,
      canTranslate: false,
      canRomanize: false,
      canAlign: false,
    };
  };

  const resolveAmllState = () => {
    if (typeof getAmllState === "function") {
      return getAmllState();
    }
    const caps = resolveCapabilities();
    if (caps && caps.amll && typeof caps.amll === "object") {
      return Object.assign({}, caps.amll);
    }
    return {
      enabled: false,
      configured: false,
      pluginEnabled: false,
      preferOverAlign: true,
      priority: "official",
      bgVocalMode: "ignore",
    };
  };

  const api = {
    version: "1.0.0",
    getCurrentState() {
      return typeof getState === "function" ? getState() : null;
    },
    isEnabled() {
      return Boolean(resolveCapabilities()?.enabled);
    },
    isAmllEnabled() {
      return Boolean(resolveAmllState()?.enabled);
    },
    getAmllState() {
      return resolveAmllState();
    },
    getCapabilities() {
      return resolveCapabilities();
    },
    actions: {
      generate(opts = { force: true }) {
        return actions?.generate?.(Object.assign({ force: true }, opts));
      },
      translate(opts = { force: true }) {
        return actions?.translate?.(Object.assign({ force: true }, opts));
      },
      romanize(opts = { force: true }) {
        return actions?.romanize?.(Object.assign({ force: true }, opts));
      },
      realign(opts = { force: true }) {
        return actions?.realign?.(Object.assign({ force: true }, opts));
      },
      cancel() {
        return actions?.cancel?.();
      },
      clearCurrentSongCache() {
        return actions?.clearCurrentSongCache?.();
      },
      writeLyricsToFile() {
        return actions?.writeLyricsToFile?.();
      },
      getEditableLyrics() {
        return actions?.getEditableLyrics?.();
      },
      saveEditedLyrics(rawText, opts = {}) {
        return actions?.saveEditedLyrics?.(rawText, opts);
      },
    },
    subscribe(listener) {
      if (typeof subscribe !== "function" || typeof listener !== "function") {
        return () => {};
      }
      return subscribe(listener);
    },
  };

  if (typeof window !== "undefined") {
    window.LyricForge = api;
  }
  return api;
}
