// Tab 4：「通用」设置页（插件总开关、通用性能、Native WinHTTP 代理、v2 分片缓存管理）

import {
  createBadge,
  createButton,
  createCard,
  createGlassSelect,
  createRange,
  createRow,
  createSwitch,
  createTextInput,
} from "./components.js";

const PROXY_MODE_OPTIONS = [
  { value: "system", label: "system · 跟随系统代理 / PAC" },
  { value: "none", label: "none · 直连（不使用代理）" },
  { value: "custom", label: "custom · 自定义 HTTP/HTTPS 代理" },
];

const STREAM_GRANULARITY_OPTIONS = [
  { value: "line", label: "line · 逐句实时推送（全宿主通用）" },
  { value: "char", label: "char · 逐字实时流式（RNPN-Native 专属）" },
];

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "0 KB";
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

function computeCacheDiskBytes(cacheDir) {
  try {
    if (!cacheDir || typeof betterncm_native === "undefined" || !betterncm_native.fs?.exists?.(cacheDir)) {
      return 0;
    }
    const files = betterncm_native.fs.readDir(cacheDir) || [];
    let total = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!String(f).endsWith(".json")) continue;
      const props = betterncm_native.fs.getProperties?.(f);
      total += Number(props?.size) || 0;
    }
    return total;
  } catch {
    return 0;
  }
}

const LYRIC_CACHE_SLIDER_MIN = 50;
const LYRIC_CACHE_SLIDER_MAX = 2000;
const LYRIC_CACHE_SLIDER_STEP = 50;
const LYRIC_CACHE_SLIDER_UNLIMITED = 2050;

const VOCAL_CACHE_SLIDER_MIN = 5;
const VOCAL_CACHE_SLIDER_MAX = 200;
const VOCAL_CACHE_SLIDER_STEP = 5;
const VOCAL_CACHE_SLIDER_UNLIMITED = 205;

function limitToSlider(limit, min, max, unlimitedSentinel, fallback) {
  if (limit === 0) return unlimitedSentinel;
  const n = Number(limit);
  if (!Number.isFinite(n) || n < 0) return fallback;
  if (n > max) return unlimitedSentinel;
  return Math.max(min, Math.min(max, n));
}

function sliderToLimit(val, unlimitedSentinel) {
  return Number(val) >= unlimitedSentinel ? 0 : Math.round(Number(val));
}

function formatLimitText(limit, unit) {
  return limit === 0 ? "无限制" : `${limit} ${unit}`;
}

export function createGeneralTab({
  getConfig,
  updateConfig,
  saveConfig,
  cache,
  nativeBridge,
  publicApi,
  getPublicApi,
  events,
  onMasterToggle,
} = {}) {
  const resolvePublicApi = () =>
    (typeof getPublicApi === "function" ? getPublicApi() : null) ||
    publicApi ||
    (typeof window !== "undefined" ? window.LyricForge : null) ||
    null;

  const el = document.createElement("div");
  el.className = "lf-tab-panel";

  function emitConfigChanged(next) {
    if (events && typeof events.emit === "function") {
      events.emit("config-changed", next);
    }
  }

  function saveGeneralPatch(generalPatch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next = updateConfig?.({
      general: Object.assign({}, cur.general || {}, generalPatch),
    }) || Object.assign({}, cur, { general: Object.assign({}, cur.general || {}, generalPatch) });
    saveConfig?.();
    emitConfigChanged(next);
    return next;
  }

  function saveAlignPatch(alignPatch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next = updateConfig?.({
      align: Object.assign({}, cur.align || {}, alignPatch),
    }) || Object.assign({}, cur, { align: Object.assign({}, cur.align || {}, alignPatch) });
    saveConfig?.();
    emitConfigChanged(next);
    return next;
  }

  function saveProxyPatch(proxyPatch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next = updateConfig?.({
      proxy: Object.assign({}, cur.proxy || {}, proxyPatch),
    }) || Object.assign({}, cur, { proxy: Object.assign({}, cur.proxy || {}, proxyPatch) });
    saveConfig?.();
    emitConfigChanged(next);
    return next;
  }

  function saveCachePatch(cachePatch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next = updateConfig?.({
      cache: Object.assign({}, cur.cache || {}, cachePatch),
    }) || Object.assign({}, cur, { cache: Object.assign({}, cur.cache || {}, cachePatch) });
    saveConfig?.();
    emitConfigChanged(next);
    return next;
  }

  const cfg = (typeof getConfig === "function" ? getConfig() : null) || {};
  const generalCfg = cfg.general || {};
  const cacheCfg = cfg.cache || {};
  const alignCfg = cfg.align || {};
  const proxyCfg = cfg.proxy || {};
  const initEnabled = generalCfg.enabled !== false;

  // ── 卡片 1：插件总开关 ─────────────────────────────────────────────────────
  const masterBadge = createBadge(initEnabled ? "运行中" : "已停用", initEnabled ? "ok" : "warn");
  const cardMaster = createCard("插件总开关", masterBadge.el);

  const swMaster = createSwitch(initEnabled, (checked) => {
    saveGeneralPatch({ enabled: checked });
    masterBadge.set(checked ? "运行中" : "已停用", checked ? "ok" : "warn");
    if (!checked) {
      try {
        resolvePublicApi()?.actions?.cancel?.();
      } catch {}
      try {
        nativeBridge?.nativeCall?.("lyricforge.cancel");
      } catch {}
      try {
        if (typeof nativeBridge?.localAsrCancel === "function") {
          nativeBridge.localAsrCancel(0);
        } else {
          nativeBridge?.nativeCallJson?.("lyricforge.local_asr_cancel", [0]);
        }
      } catch {}
    }
    if (typeof onMasterToggle === "function") {
      onMasterToggle(checked);
    }
  });
  const rowMaster = createRow(
    "启用 LyricForge 插件",
    "关闭后立即取消正在进行的生成、本地识别、对齐与翻译/音译任务，并停用歌词拦截注入与手动操作",
    swMaster.el
  );
  cardMaster.el.appendChild(rowMaster.el);
  el.appendChild(cardMaster.el);

  // ── 卡片 2：通用性能与音频解码 ─────────────────────────────────────────────
  const cardPerf = createCard("通用性能与音频解码");

  const threadsRange = createRange(
    1,
    4,
    1,
    alignCfg.numThreads || 2,
    (v) => `${v} 线程`,
    (val) => {
      const nextCfg = saveAlignPatch({ numThreads: val });
      nativeBridge?.syncNativeConfig?.(nextCfg);
    }
  );
  const rowThreads = createRow(
    "原生推理线程数",
    "同时作用于 NLA v3 / SenseVoice 对齐与本地 NVS / VAD / ASR 推理，推荐 2 线程以保持界面流畅",
    threadsRange.el
  );

  const idleRange = createRange(
    1,
    30,
    1,
    alignCfg.idleUnloadMin || 5,
    (v) => `${v} 分钟`,
    (val) => {
      const nextCfg = saveAlignPatch({ idleUnloadMin: val });
      nativeBridge?.syncNativeConfig?.(nextCfg);
    }
  );
  const rowIdle = createRow(
    "空闲自动卸载模型",
    "无对齐或本地生成任务达到设定时长后，自动释放 Native 推理会话与 NVS/VAD/ASR 内存",
    idleRange.el
  );

  const rowFormatInfo = createRow(
    "音频解码兼容范围",
    "原生 miniaudio 支持 FLAC / MP3 / WAV / AAC / OGG、本地曲库与网易云加密 .ncm / .uc 缓存（流式解密，无需落盘）"
  );

  const initGranularity =
    generalCfg.streamGranularity || (cfg.translate && cfg.translate.streamGranularity) || "line";
  const granularitySelect = createGlassSelect(
    STREAM_GRANULARITY_OPTIONS,
    initGranularity,
    (val) => {
      saveGeneralPatch({ streamGranularity: val });
    },
    { width: "260px" }
  );
  const rowGranularity = createRow(
    "流式推送粒度",
    "作用于歌词生成（LLM 听写/润色）与翻译/音译；逐字模式仅通过 RNPN-Native 统一接口（window.RNPN.lyrics）生效，网易云原生及其他歌词插件自动使用源替换与逐句级更新",
    granularitySelect.el
  );

  cardPerf.el.appendChild(rowThreads.el);
  cardPerf.el.appendChild(rowIdle.el);
  cardPerf.el.appendChild(rowGranularity.el);
  cardPerf.el.appendChild(rowFormatInfo.el);
  el.appendChild(cardPerf.el);

  // ── 卡片 3：网络代理（Native WinHTTP 通道） ────────────────────────────────
  const cardProxy = createCard("网络代理（Native WinHTTP 通道）");

  const proxyUrlCollapse = document.createElement("div");
  proxyUrlCollapse.className = "lf-collapse" + (proxyCfg.mode === "custom" ? "" : " is-hidden");

  const proxySelect = createGlassSelect(
    PROXY_MODE_OPTIONS,
    proxyCfg.mode || "system",
    (val) => {
      saveProxyPatch({ mode: val });
      proxyUrlCollapse.classList.toggle("is-hidden", val !== "custom");
    },
    { width: "260px" }
  );
  const rowProxyMode = createRow(
    "代理模式",
    "作用于全部 Native WinHTTP 通道请求（云端生成、翻译、音译与模型按需下载）",
    proxySelect.el
  );

  const proxyUrlInput = createTextInput({
    value: proxyCfg.url || "",
    placeholder: "127.0.0.1:7890 或 http://127.0.0.1:7890",
    onCommit: (val) => {
      saveProxyPatch({ url: val.trim() });
    },
  });
  const rowProxyUrl = createRow(
    "自定义代理地址",
    "WinHTTP 自定义代理仅支持 HTTP / HTTPS 代理，不支持 socks4:// 或 socks5://",
    proxyUrlInput.el
  );
  proxyUrlCollapse.appendChild(rowProxyUrl.el);

  cardProxy.el.appendChild(rowProxyMode.el);
  cardProxy.el.appendChild(proxyUrlCollapse);
  el.appendChild(cardProxy.el);

  // ── 卡片 4：v2 分片缓存管理 ────────────────────────────────────────────────
  const cardCache = createCard("本地分片缓存管理（v2）");

  let cacheFeedback = "";

  const rowCacheStat = createRow("缓存统计", "统计中...");

  const initMaxLyric =
    cacheCfg.maxLyricCount === 0
      ? 0
      : Number.isFinite(Number(cacheCfg.maxLyricCount)) && Number(cacheCfg.maxLyricCount) > 0
        ? Math.round(Number(cacheCfg.maxLyricCount))
        : 500;
  const lyricLimitRange = createRange(
    LYRIC_CACHE_SLIDER_MIN,
    LYRIC_CACHE_SLIDER_UNLIMITED,
    LYRIC_CACHE_SLIDER_STEP,
    limitToSlider(initMaxLyric, LYRIC_CACHE_SLIDER_MIN, LYRIC_CACHE_SLIDER_MAX, LYRIC_CACHE_SLIDER_UNLIMITED, 500),
    (v) => (v >= LYRIC_CACHE_SLIDER_UNLIMITED ? "无限制" : `${v} 首`),
    (val) => {
      const nextLimit = sliderToLimit(val, LYRIC_CACHE_SLIDER_UNLIMITED);
      saveCachePatch({ maxLyricCount: nextLimit });
      refreshStatus();
    }
  );
  const rowLyricLimit = createRow(
    "歌词缓存数量上限",
    "单曲 v2 分片缓存（生成 / 对齐 / 翻译 / 音译）保留上限，拖至最右端为无限制",
    lyricLimitRange.el
  );

  const initMaxVocal =
    cacheCfg.maxVocalCount === 0
      ? 0
      : Number.isFinite(Number(cacheCfg.maxVocalCount)) && Number(cacheCfg.maxVocalCount) > 0
        ? Math.round(Number(cacheCfg.maxVocalCount))
        : 30;
  const vocalLimitRange = createRange(
    VOCAL_CACHE_SLIDER_MIN,
    VOCAL_CACHE_SLIDER_UNLIMITED,
    VOCAL_CACHE_SLIDER_STEP,
    limitToSlider(initMaxVocal, VOCAL_CACHE_SLIDER_MIN, VOCAL_CACHE_SLIDER_MAX, VOCAL_CACHE_SLIDER_UNLIMITED, 30),
    (v) => (v >= VOCAL_CACHE_SLIDER_UNLIMITED ? "无限制" : `${v} 份`),
    (val) => {
      const nextLimit = sliderToLimit(val, VOCAL_CACHE_SLIDER_UNLIMITED);
      const nextCfg = saveCachePatch({ maxVocalCount: nextLimit });
      nativeBridge?.syncNativeConfig?.(nextCfg);
      refreshStatus();
    }
  );
  const rowVocalLimit = createRow(
    "人声分离缓存数量上限",
    "NVS 纯人声 WAV 缓存保留上限（每首约 7–8 MB），拖至最右端为无限制",
    vocalLimitRange.el
  );

  const cacheActions = document.createElement("div");
  cacheActions.className = "lf-actions";

  function handleClearCache(opts, desc) {
    if (!cache?.clearCache) return;
    const count = cache.clearCache(opts);
    cacheFeedback = `${desc}（共处理 ${count} 项）`;
    refreshStatus();
  }

  const btnClearAll = createButton(
    "清空全部缓存",
    () => handleClearCache({ branch: "all" }, "已清空全部歌曲缓存"),
    { variant: "danger" }
  );

  const btnClearCurrent = createButton("清空当前曲缓存", () => {
    const songId =
      resolvePublicApi()?.getCurrentState?.()?.songId ||
      nativeBridge?.getPlayingSongId?.() ||
      "";
    if (!songId) {
      cacheFeedback = "当前未播放歌曲，无法定位单曲缓存";
      refreshStatus();
      return;
    }
    handleClearCache({ branch: "all", songId }, `已清空当前曲（${songId}）缓存`);
  });

  const btnClearTransRoma = createButton("仅清空翻译/音译缓存", () => {
    if (!cache?.clearCache) return;
    const nT = cache.clearCache({ branch: "translated" }) || 0;
    const nR = cache.clearCache({ branch: "romanized" }) || 0;
    cacheFeedback = `已清空翻译/音译缓存分支（译文 ${nT} 项 · 音译 ${nR} 项，已保留生成与对齐缓存）`;
    refreshStatus();
  });

  const btnClearAlign = createButton("仅清空对齐缓存", () => {
    handleClearCache({ branch: "aligned" }, "已清空对齐缓存分支（已保留生成与翻译缓存）");
  });

  const btnClearVocal = createButton("仅清空人声分离缓存", () => {
    handleClearCache({ branch: "vocal" }, "已清空人声分离 WAV 缓存（下次开启 NVS 将重新分离）");
  });

  cacheActions.appendChild(btnClearAll);
  cacheActions.appendChild(btnClearCurrent);
  cacheActions.appendChild(btnClearTransRoma);
  cacheActions.appendChild(btnClearAlign);
  cacheActions.appendChild(btnClearVocal);

  const rowCacheOps = createRow(
    "按分支或作用域清理",
    "各曲生成 / 对齐 / 翻译 / 音译独立分片保存；NVS 人声分离结果独立缓存（清理歌词缓存时默认保留以便重新生成复用）",
    cacheActions,
    { stack: true }
  );

  const cacheFeedbackLine = document.createElement("div");
  cacheFeedbackLine.className = "lf-status-line";

  cardCache.el.appendChild(rowCacheStat.el);
  cardCache.el.appendChild(rowLyricLimit.el);
  cardCache.el.appendChild(rowVocalLimit.el);
  cardCache.el.appendChild(rowCacheOps.el);
  cardCache.el.appendChild(cacheFeedbackLine);
  el.appendChild(cardCache.el);

  function refreshStatus() {
    const stats = cache?.getCacheStats?.() || { count: 0, cacheDir: "" };
    const latestCacheCfg = ((typeof getConfig === "function" ? getConfig() : null) || {}).cache || {};
    const maxLyric =
      latestCacheCfg.maxLyricCount === 0
        ? 0
        : Number.isFinite(Number(latestCacheCfg.maxLyricCount)) && Number(latestCacheCfg.maxLyricCount) > 0
          ? Math.round(Number(latestCacheCfg.maxLyricCount))
          : (typeof stats.maxLyricCount === "number" ? stats.maxLyricCount : 500);
    const maxVocal =
      latestCacheCfg.maxVocalCount === 0
        ? 0
        : Number.isFinite(Number(latestCacheCfg.maxVocalCount)) && Number(latestCacheCfg.maxVocalCount) > 0
          ? Math.round(Number(latestCacheCfg.maxVocalCount))
          : (typeof stats.maxVocalCount === "number" ? stats.maxVocalCount : 30);
    const totalBytes =
      typeof stats.totalBytes === "number"
        ? stats.totalBytes
        : computeCacheDiskBytes(stats.cacheDir);
    const sizeText = totalBytes > 0 ? ` · 占用 ${formatBytes(totalBytes)}` : "";
    const vocalCount = Number(stats.vocalCount) || 0;
    const vocalBytes = Number(stats.vocalBytes) || 0;
    const vocalSizeText = vocalCount > 0 ? ` · ${formatBytes(vocalBytes)}` : "";
    const vocalText = ` · 人声缓存 ${vocalCount} 份（上限 ${formatLimitText(maxVocal, "份")}${vocalSizeText}）`;
    const dirText = stats.cacheDir ? ` · ${stats.cacheDir}` : "";
    rowCacheStat.setDesc(
      `已缓存 ${stats.count || 0} 首歌曲（上限 ${formatLimitText(maxLyric, "首")}${sizeText}）${vocalText}${dirText}`
    );
    cacheFeedbackLine.textContent = cacheFeedback;
  }

  function refresh() {
    const latestCfg = (typeof getConfig === "function" ? getConfig() : null) || {};
    const latestGeneral = latestCfg.general || {};
    const latestCache = latestCfg.cache || {};
    const latestAlign = latestCfg.align || {};
    const latestProxy = latestCfg.proxy || {};
    const isEnabled = latestGeneral.enabled !== false;

    swMaster.setChecked(isEnabled);
    masterBadge.set(isEnabled ? "运行中" : "已停用", isEnabled ? "ok" : "warn");

    threadsRange.setValue(latestAlign.numThreads || 2);
    idleRange.setValue(latestAlign.idleUnloadMin || 5);
    granularitySelect.setValue(
      latestGeneral.streamGranularity || (latestCfg.translate && latestCfg.translate.streamGranularity) || "line"
    );

    proxySelect.setValue(latestProxy.mode || "system");
    proxyUrlCollapse.classList.toggle("is-hidden", latestProxy.mode !== "custom");
    proxyUrlInput.setValue(latestProxy.url || "");

    const curMaxLyric =
      latestCache.maxLyricCount === 0
        ? 0
        : Number.isFinite(Number(latestCache.maxLyricCount)) && Number(latestCache.maxLyricCount) > 0
          ? Math.round(Number(latestCache.maxLyricCount))
          : 500;
    const curMaxVocal =
      latestCache.maxVocalCount === 0
        ? 0
        : Number.isFinite(Number(latestCache.maxVocalCount)) && Number(latestCache.maxVocalCount) > 0
          ? Math.round(Number(latestCache.maxVocalCount))
          : 30;
    lyricLimitRange.setValue(
      limitToSlider(curMaxLyric, LYRIC_CACHE_SLIDER_MIN, LYRIC_CACHE_SLIDER_MAX, LYRIC_CACHE_SLIDER_UNLIMITED, 500)
    );
    vocalLimitRange.setValue(
      limitToSlider(curMaxVocal, VOCAL_CACHE_SLIDER_MIN, VOCAL_CACHE_SLIDER_MAX, VOCAL_CACHE_SLIDER_UNLIMITED, 30)
    );

    refreshStatus();
  }

  refreshStatus();

  return {
    el,
    refresh,
    refreshStatus,
  };
}
