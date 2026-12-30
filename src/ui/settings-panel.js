// 4 标签页设置容器与生命周期管理（生成 / 翻译 / 对齐 / 通用）

import { createBadge } from "./components.js";
import { createTopbar } from "./topbar.js";
import { createGenerateTab } from "./tab-generate.js";
import { createTranslateTab } from "./tab-translate.js";
import { createAlignTab } from "./tab-align.js";
import { createGeneralTab } from "./tab-general.js";

let rememberedTab = "generate";

const TABS = [
  { id: "generate", label: "生成" },
  { id: "translate", label: "翻译" },
  { id: "align", label: "对齐" },
  { id: "general", label: "通用" },
];

const REPO_URL = "https://github.com/Quqooo/LyricForge";
const ISSUES_URL = "https://github.com/Quqooo/LyricForge/issues";

function openExternalUrl(url) {
  try {
    if (typeof betterncm !== "undefined" && typeof betterncm?.ncm?.openUrl === "function") {
      betterncm.ncm.openUrl(url);
      return;
    }
  } catch {}
  try {
    if (typeof window !== "undefined" && typeof window.open === "function") {
      window.open(url, "_blank");
    }
  } catch {}
}

export function createSettingsPanel(ctx) {
  const {
    getConfig,
    updateConfig,
    saveConfig,
    models,
    cache,
    nativeBridge,
    publicApi,
    getPublicApi,
    events,
  } = ctx || {};

  const resolvePublicApi = () =>
    (typeof getPublicApi === "function" ? getPublicApi() : null) ||
    publicApi ||
    (typeof window !== "undefined" ? window.LyricForge : null) ||
    null;

  const panel = document.createElement("div");
  panel.className = "lf-settings";

  // ── 顶部标题栏 ─────────────────────────────────────────────────────────────
  const header = document.createElement("div");
  header.className = "lf-header";

  const titleWrap = document.createElement("div");
  titleWrap.className = "lf-header-title";
  const h2 = document.createElement("h2");
  h2.textContent = "LyricForge";
  const ver = document.createElement("span");
  ver.className = "lf-version";
  ver.textContent = `v${resolvePublicApi()?.version || "1.0.0"} · 歌词生成 · 翻译 · 逐字对齐`;
  titleWrap.appendChild(h2);
  titleWrap.appendChild(ver);

  const headerRight = document.createElement("div");
  headerRight.className = "lf-header-right";

  const makeHeaderLink = (label, url, title) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-header-link";
    btn.textContent = label;
    btn.title = title;
    btn.addEventListener("click", () => openExternalUrl(url));
    return btn;
  };

  const repoLink = makeHeaderLink("开源仓库", REPO_URL, "打开 GitHub 源码仓库");
  const issuesLink = makeHeaderLink("问题反馈", ISSUES_URL, "在 GitHub Issues 反馈问题或建议");
  const nativeBadge = createBadge("检测原生组件…", "muted");

  headerRight.appendChild(repoLink);
  headerRight.appendChild(issuesLink);
  headerRight.appendChild(nativeBadge.el);

  header.appendChild(titleWrap);
  header.appendChild(headerRight);
  panel.appendChild(header);

  // ── 顶部当前歌曲快捷操作栏 ───────────────────────────────────────────────────
  const topbar = createTopbar({ publicApi, getPublicApi, getConfig });
  panel.appendChild(topbar.el);

  // ── 4 分页导航栏（「生成」 / 「翻译」 / 「对齐」 / 「通用」） ────────────────
  const tabBar = document.createElement("div");
  tabBar.className = "lf-tabs";

  const tabContentHost = document.createElement("div");
  const tabButtons = new Map();

  const tabViews = {
    generate: createGenerateTab({
      getConfig,
      updateConfig,
      saveConfig,
      models,
      nativeBridge,
      events,
    }),
    translate: createTranslateTab({
      getConfig,
      updateConfig,
      saveConfig,
      events,
    }),
    align: createAlignTab({
      getConfig,
      updateConfig,
      saveConfig,
      models,
      nativeBridge,
      publicApi,
      getPublicApi,
      events,
    }),
    general: createGeneralTab({
      getConfig,
      updateConfig,
      saveConfig,
      cache,
      nativeBridge,
      publicApi,
      getPublicApi,
      events,
      onMasterToggle: () => {
        topbar.refresh();
      },
    }),
  };

  function switchTab(tabId) {
    if (!tabViews[tabId]) tabId = "generate";
    rememberedTab = tabId;
    tabButtons.forEach((btn, id) => {
      btn.classList.toggle("active", id === tabId);
    });
    tabContentHost.textContent = "";
    tabContentHost.appendChild(tabViews[tabId].el);
    if (typeof tabViews[tabId].refresh === "function") {
      tabViews[tabId].refresh();
    }
  }

  for (let i = 0; i < TABS.length; i++) {
    const t = TABS[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-tab-btn" + (t.id === rememberedTab ? " active" : "");
    btn.textContent = t.label;
    btn.addEventListener("click", () => switchTab(t.id));
    tabButtons.set(t.id, btn);
    tabBar.appendChild(btn);
  }

  panel.appendChild(tabBar);
  panel.appendChild(tabContentHost);

  function syncNativeBadge() {
    if (nativeBridge?.checkNativeAvailable?.()) {
      nativeBadge.set("原生组件就绪", "ok");
    } else {
      nativeBadge.set("原生组件未加载", "warn");
    }
  }

  function refreshAll() {
    ver.textContent = `v${resolvePublicApi()?.version || "1.0.0"} · 歌词生成 · 翻译 · 逐字对齐`;
    syncNativeBadge();
    topbar.refresh();
    const activeView = tabViews[rememberedTab];
    if (activeView && typeof activeView.refresh === "function") {
      activeView.refresh();
    }
  }

  switchTab(rememberedTab);
  syncNativeBadge();

  // ── 生命周期轮询清理（仅当曾经挂载过随后被卸载时才清理，规避 onConfig 早于挂载导致的误销毁） ──
  let everConnected = Boolean(panel.isConnected);
  let statusTimer = 0;

  function cleanup() {
    if (statusTimer) {
      clearInterval(statusTimer);
      statusTimer = 0;
    }
    topbar.destroy();
  }

  statusTimer = setInterval(function () {
    const connected = Boolean(panel.isConnected);
    if (connected) {
      const justConnected = !everConnected;
      everConnected = true;
      if (justConnected) {
        refreshAll();
        return;
      }
      syncNativeBadge();
      topbar.refresh();
      const activeView = tabViews[rememberedTab];
      if (activeView && typeof activeView.refreshStatus === "function") {
        activeView.refreshStatus();
      }
      return;
    }
    if (everConnected) {
      cleanup();
    }
  }, 800);

  return panel;
}
