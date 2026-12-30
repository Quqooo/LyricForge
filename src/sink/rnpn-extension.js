// RNPN-Native 扩展接口 v1 集成：
// - 在歌词右键菜单（menu.lyrics）中按需挂载 LyricForge 快捷操作
// - 在 RNPN-Native「设置 → 扩展 → LyricForge」中为每个菜单项提供独立开关
// - 严格遵循 RNPN-Native 扩展生命周期（rnp-ready 重连、batch 事务、dispose 清理）

export const RNPN_EXTENSION_ID = "lyricforge";

export const RNPN_LYRICS_MENU_ITEMS = [
  {
    settingId: "menu_generate",
    settingLabel: "菜单：生成歌词",
    componentId: "lf_generate",
    actionId: "lf_generate",
    label: "生成歌词",
    order: 10,
    initial: true,
    invoke: (api) => api?.actions?.generate?.({ force: true }),
  },
  {
    settingId: "menu_translate",
    settingLabel: "菜单：翻译歌词",
    componentId: "lf_translate",
    actionId: "lf_translate",
    label: "翻译歌词",
    order: 20,
    initial: true,
    invoke: (api) => api?.actions?.translate?.({ force: true }),
  },
  {
    settingId: "menu_romanize",
    settingLabel: "菜单：生成音译",
    componentId: "lf_romanize",
    actionId: "lf_romanize",
    label: "生成音译",
    order: 30,
    initial: true,
    invoke: (api) => api?.actions?.romanize?.({ force: true }),
  },
  {
    settingId: "menu_realign",
    settingLabel: "菜单：重新逐字对齐",
    componentId: "lf_realign",
    actionId: "lf_realign",
    label: "重新逐字对齐",
    order: 40,
    initial: true,
    invoke: (api) => api?.actions?.realign?.({ force: true }),
  },
  {
    settingId: "menu_edit",
    settingLabel: "菜单：编辑歌词",
    componentId: "lf_edit",
    actionId: "lf_edit",
    label: "编辑歌词",
    order: 50,
    initial: true,
    invoke: (api, ctx) => ctx?.openEditor?.(api),
  },
  {
    settingId: "menu_write",
    settingLabel: "菜单：写入本地音频",
    componentId: "lf_write",
    actionId: "lf_write",
    label: "写入本地音频",
    order: 60,
    initial: true,
    invoke: (api) => api?.actions?.writeLyricsToFile?.(),
  },
  {
    settingId: "menu_clear",
    settingLabel: "菜单：清除当前曲缓存",
    componentId: "lf_clear",
    actionId: "lf_clear",
    label: "清除当前曲缓存",
    order: 70,
    initial: true,
    invoke: (api) => api?.actions?.clearCurrentSongCache?.(),
  },
  {
    settingId: "menu_cancel",
    settingLabel: "菜单：取消当前任务",
    componentId: "lf_cancel",
    actionId: "lf_cancel",
    label: "取消当前任务",
    order: 80,
    initial: false,
    invoke: (api) => api?.actions?.cancel?.(),
  },
];

export function createRnpnExtensionBridge({
  getPublicApi,
  isEnabled,
  openEditor,
  events,
} = {}) {
  let provider = null;
  let ext = null;
  let settingsHandle = null;
  let disposed = false;
  const mounted = new Map(); // componentId -> Mount handle
  let unsubConfig = null;

  function resolveApi() {
    return (
      (typeof getPublicApi === "function" ? getPublicApi() : null) ||
      (typeof window !== "undefined" ? window.LyricForge : null) ||
      null
    );
  }

  function pluginActive() {
    if (typeof isEnabled === "function") return Boolean(isEnabled());
    const api = resolveApi();
    return api?.isEnabled ? Boolean(api.isEnabled()) : true;
  }

  function currentValues() {
    if (settingsHandle && typeof settingsHandle.values === "function") {
      try {
        return settingsHandle.values() || {};
      } catch {}
    }
    const defaults = {};
    for (let i = 0; i < RNPN_LYRICS_MENU_ITEMS.length; i++) {
      const it = RNPN_LYRICS_MENU_ITEMS[i];
      defaults[it.settingId] = it.initial;
    }
    return defaults;
  }

  function syncMenuMounts(valuesOverride = null) {
    if (disposed || !ext) return;
    const vals = valuesOverride || currentValues();
    const active = pluginActive();

    const apply = () => {
      for (let i = 0; i < RNPN_LYRICS_MENU_ITEMS.length; i++) {
        const item = RNPN_LYRICS_MENU_ITEMS[i];
        const want = Boolean(active && vals[item.settingId] !== false);
        const existing = mounted.get(item.componentId);

        if (want && !existing) {
          const handle = ext.mount("menu.lyrics", {
            id: item.componentId,
            type: "button",
            label: item.label,
            action: item.actionId,
            order: item.order,
          });
          mounted.set(item.componentId, handle);
        } else if (!want && existing) {
          try {
            existing.dispose();
          } catch {}
          mounted.delete(item.componentId);
        }
      }
    };

    try {
      if (typeof ext.batch === "function") {
        ext.batch(apply);
      } else {
        apply();
      }
    } catch (err) {
      console.warn("[LyricForge] RNPN 菜单同步失败:", err);
    }
  }

  function teardownExt() {
    mounted.forEach((m) => {
      try {
        m.dispose();
      } catch {}
    });
    mounted.clear();
    settingsHandle = null;
    if (ext) {
      try {
        ext.dispose();
      } catch {}
      ext = null;
    }
    provider = null;
  }

  function connect() {
    if (disposed || typeof window === "undefined") return false;
    const api = window.RNPN;
    if (!api || typeof api.register !== "function") return false;
    if (provider === api && ext) return true;

    teardownExt();

    const supportsMenus =
      typeof api.supports === "function"
        ? api.supports("menus.v1") && api.supports("slots.v1")
        : false;
    if (!supportsMenus) return false;

    let handle = null;
    try {
      handle = api.register({ id: RNPN_EXTENSION_ID, apiVersion: 1 });
      ext = handle;
      provider = api;

      handle.batch(() => {
        for (let i = 0; i < RNPN_LYRICS_MENU_ITEMS.length; i++) {
          const item = RNPN_LYRICS_MENU_ITEMS[i];
          handle.onAction(item.actionId, () => {
            if (!pluginActive()) return;
            const lfApi = resolveApi();
            if (!lfApi) return;
            try {
              const ret = item.invoke(lfApi, { openEditor });
              if (ret && typeof ret.catch === "function") {
                ret.catch((err) => {
                  console.warn(`[LyricForge] RNPN 菜单动作 ${item.actionId} 异常:`, err);
                });
              }
            } catch (err) {
              console.warn(`[LyricForge] RNPN 菜单动作 ${item.actionId} 异常:`, err);
            }
          });
        }

        if (api.supports("settings.v1") && typeof handle.settings === "function") {
          const fields = RNPN_LYRICS_MENU_ITEMS.map((item) => ({
            id: item.settingId,
            label: item.settingLabel,
            type: "check",
            initial: item.initial,
          }));
          settingsHandle = handle.settings(
            { label: "LyricForge", fields },
            (values) => {
              syncMenuMounts(values);
            }
          );
        }

        syncMenuMounts();
      });
      return true;
    } catch (err) {
      console.warn("[LyricForge] 注册 RNPN-Native 扩展失败:", err);
      if (handle) {
        try {
          handle.dispose();
        } catch {}
      }
      ext = null;
      provider = null;
      settingsHandle = null;
      mounted.clear();
      return false;
    }
  }

  function onRnpReady() {
    connect();
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("rnp-ready", onRnpReady);
  }
  if (events && typeof events.on === "function") {
    unsubConfig = events.on("config-changed", () => {
      syncMenuMounts();
    });
  }

  connect();

  return {
    connect,
    sync: () => syncMenuMounts(),
    isConnected: () => Boolean(ext),
    dispose() {
      disposed = true;
      if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
        document.removeEventListener("rnp-ready", onRnpReady);
      }
      if (typeof unsubConfig === "function") {
        try {
          unsubConfig();
        } catch {}
        unsubConfig = null;
      }
      teardownExt();
    },
  };
}
