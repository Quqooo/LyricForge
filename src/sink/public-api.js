// window.LyricForge 对外标准契约（供 UI 快捷栏及未来 RNPN-Native 工具栏接入）

export function installPublicApi({ getState, actions, subscribe } = {}) {
  const api = {
    version: "0.1.0",
    getCurrentState() {
      return typeof getState === "function" ? getState() : null;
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
