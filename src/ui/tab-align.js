// Tab 3：「对齐」设置页（模型管理、对齐调度、网络代理、v2 分片缓存管理）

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

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "0 KB";
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

function formatMB(bytes) {
  return `${((Number(bytes) || 0) / 1048576).toFixed(1)} MB`;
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

export function createAlignTab({
  getConfig,
  updateConfig,
  saveConfig,
  models,
  cache,
  nativeBridge,
  publicApi,
  getPublicApi,
  events,
}) {
  const resolvePublicApi = () =>
    (typeof getPublicApi === "function" ? getPublicApi() : null) ||
    publicApi ||
    (typeof window !== "undefined" ? window.LyricForge : null) ||
    null;
  const el = document.createElement("div");
  el.className = "lf-tab-panel";

  function saveAlignPatch(alignPatch) {
    const cur = getConfig() || {};
    const next = updateConfig({
      align: Object.assign({}, cur.align || {}, alignPatch),
    });
    saveConfig();
    if (events && typeof events.emit === "function") {
      events.emit("config-changed", next);
    }
    return next;
  }

  function saveProxyPatch(proxyPatch) {
    const cur = getConfig() || {};
    const next = updateConfig({
      proxy: Object.assign({}, cur.proxy || {}, proxyPatch),
    });
    saveConfig();
    if (events && typeof events.emit === "function") {
      events.emit("config-changed", next);
    }
    return next;
  }

  function syncNativeAlignConfig(cfg) {
    if (!nativeBridge?.checkNativeAvailable?.()) return;
    const alignCfg = (cfg && cfg.align) || {};
    const profile = models?.getActiveProfile?.(cfg) || { id: alignCfg.modelType || "nla_v3" };
    const modelDir = models?.getActiveModelDir?.(cfg) || "";
    nativeBridge.nativeCall?.("lyricforge.configure", [
      JSON.stringify({
        modelType: profile.id,
        modelDir,
        numThreads: alignCfg.numThreads || 2,
        idleUnloadSec: Math.max(60, (alignCfg.idleUnloadMin || 5) * 60),
      }),
    ]);
  }

  function getProfilesList() {
    const map = models?.MODEL_PROFILES || {};
    const list = [];
    if (map.nla_v3) list.push(map.nla_v3);
    if (map.sense_voice) list.push(map.sense_voice);
    if (list.length === 0) {
      list.push(
        { id: "nla_v3", label: "NLA v3（推荐 · 歌声专精 · ~8.6 MB）", title: "语音对齐模型（NLA v3）", desc: "直接听混音 · 20ms 精度", mirrors: { github: { label: "GitHub 官方" }, ghproxy: { label: "GH-Proxy 国内镜像" } }, defaultMirror: "github" },
        { id: "sense_voice", label: "SenseVoice-small INT8（通用多语 · ~228 MB）", title: "语音对齐模型（SenseVoice-small INT8）", desc: "ONNX Runtime 通用多语模型", mirrors: { hf_mirror: { label: "HF-Mirror 国内镜像" }, huggingface: { label: "HuggingFace 官方" } }, defaultMirror: "hf_mirror" }
      );
    }
    return list;
  }

  function getProfile(cfg) {
    if (models?.getActiveProfile) return models.getActiveProfile(cfg);
    const list = getProfilesList();
    const id = cfg?.align?.modelType || "nla_v3";
    return list.find((p) => p.id === id) || list[0];
  }

  function getMirrorOptions(profile) {
    const mirrors = profile?.mirrors || {};
    return Object.keys(mirrors).map((k) => ({
      value: k,
      label: mirrors[k]?.label || k,
    }));
  }

  function getActiveMirror(cfg, profile) {
    if (models?.getActiveMirrorKey) return models.getActiveMirrorKey(cfg);
    const k = profile.id === "nla_v3" ? cfg?.align?.nlaMirror : cfg?.align?.svMirror;
    return profile.mirrors?.[k] ? k : profile.defaultMirror;
  }

  const cfg = getConfig() || {};
  const alignCfg = cfg.align || {};
  const proxyCfg = cfg.proxy || {};
  const initProfile = getProfile(cfg);

  // ── 卡片 1：语音对齐模型管理 ───────────────────────────────────────────────
  const modelBadge = createBadge("检测中...", "muted");
  const cardModel = createCard(initProfile.title || "语音对齐模型管理", modelBadge.el);

  const modelSelect = createGlassSelect(
    getProfilesList().map((p) => ({ value: p.id, label: p.label })),
    initProfile.id,
    (val) => {
      const nextCfg = saveAlignPatch({ modelType: val });
      syncNativeAlignConfig(nextCfg);
      const p = getProfile(nextCfg);
      cardModel.setTitle(p.title || "语音对齐模型管理");
      rowModelType.setDesc(p.desc || "");
      rowModelCtrl.setDesc(models?.getActiveModelDir?.(nextCfg) || "");
      mirrorSelect.setOptions(getMirrorOptions(p), getActiveMirror(nextCfg, p));
      refreshStatus();
    },
    { width: "260px" }
  );
  const rowModelType = createRow("对齐模型", initProfile.desc || "", modelSelect.el);

  const mirrorSelect = createGlassSelect(
    getMirrorOptions(initProfile),
    getActiveMirror(cfg, initProfile),
    (val) => {
      const p = getProfile(getConfig());
      if (p.id === "nla_v3") saveAlignPatch({ nlaMirror: val });
      else saveAlignPatch({ svMirror: val });
    },
    { width: "260px" }
  );
  const rowMirror = createRow(
    "下载源镜像",
    "模型不内置于插件包，按需下载至 <BETTERNCM_PROFILE>\\LyricForge\\models",
    mirrorSelect.el
  );

  const modelActions = document.createElement("div");
  modelActions.className = "lf-actions";

  let modelActionHint = "";

  const btnDownload = createButton(
    "下载模型",
    () => {
      modelActionHint = "";
      if (!nativeBridge?.checkNativeAvailable?.()) {
        modelActionHint = "原生模块尚未加载，请先重启网易云加载 lyricforge_native.dll。";
        refreshStatus();
        return;
      }
      const latestCfg = getConfig();
      syncNativeAlignConfig(latestCfg);
      const ok = models?.startModelDownload?.(latestCfg);
      if (ok === false) {
        modelActionHint = "启动模型下载失败，请检查网络或配置。";
      }
      refreshStatus();
    },
    { variant: "primary" }
  );

  const btnCancelDl = createButton("取消", () => {
    nativeBridge?.nativeCall?.("lyricforge.download_cancel");
    refreshStatus();
  });
  btnCancelDl.style.display = "none";

  const btnUnload = createButton("卸载内存", () => {
    nativeBridge?.nativeCall?.("lyricforge.unload");
    setTimeout(refreshStatus, 180);
  });

  const btnDelete = createButton(
    "删除模型",
    () => {
      models?.deleteModelFiles?.(getConfig());
      setTimeout(refreshStatus, 180);
    },
    { variant: "danger" }
  );

  modelActions.appendChild(btnDownload);
  modelActions.appendChild(btnCancelDl);
  modelActions.appendChild(btnUnload);
  modelActions.appendChild(btnDelete);

  const rowModelCtrl = createRow(
    "模型目录与操作",
    models?.getActiveModelDir?.(cfg) || "",
    modelActions
  );

  const progressWrap = document.createElement("div");
  progressWrap.className = "lf-progress-wrap";
  const progressBar = document.createElement("div");
  progressBar.className = "lf-progress-bar";
  const progressFill = document.createElement("div");
  progressFill.className = "lf-progress-fill";
  progressBar.appendChild(progressFill);
  const progressText = document.createElement("div");
  progressText.className = "lf-progress-text";
  progressWrap.appendChild(progressBar);
  progressWrap.appendChild(progressText);

  const modelStatusLine = document.createElement("div");
  modelStatusLine.className = "lf-status-line";

  cardModel.el.appendChild(rowModelType.el);
  cardModel.el.appendChild(rowMirror.el);
  cardModel.el.appendChild(rowModelCtrl.el);
  cardModel.el.appendChild(progressWrap);
  cardModel.el.appendChild(modelStatusLine);
  el.appendChild(cardModel.el);

  // ── 卡片 2：对齐调度与性能 ─────────────────────────────────────────────────
  const cardSched = createCard("对齐调度与性能");

  const swEnabled = createSwitch(alignCfg.enabled !== false, (checked) => {
    saveAlignPatch({ enabled: checked });
    if (!checked) {
      nativeBridge?.nativeCall?.("lyricforge.cancel");
    } else {
      const api = resolvePublicApi();
      const st = api?.getCurrentState?.();
      if (api?.actions?.realign && st && st.hasLyrics && !st.hasKaraoke) {
        api.actions.realign({ force: false });
      }
    }
  });
  const rowEnabled = createRow(
    "启用纯 LRC 自动逐字对齐",
    "仅作用于无原生逐字时间轴的歌曲；优先算当前句与后续句，其余后台异步补全",
    swEnabled.el
  );

  const swPreAlign = createSwitch(alignCfg.preAlignNext !== false, (checked) => {
    saveAlignPatch({ preAlignNext: checked });
  });
  const rowPreAlign = createRow(
    "空闲预对齐下一首",
    "当前曲对齐完成后，若播放队列下一首已缓存或为本地音频，后台提前对齐以实现切歌秒出",
    swPreAlign.el
  );

  const swAutoFix = createSwitch(alignCfg.autoFixLrcOffset !== false, (checked) => {
    saveAlignPatch({ autoFixLrcOffset: checked });
  });
  const rowAutoFix = createRow(
    "NLA v3 自动纠偏错轴 LRC",
    "检测到官方 LRC 与实际音频存在整体一致偏移（≥ 1.5s 且一致性 ≥ 75%）时自动修正时间轴（仅 NLA v3 生效）",
    swAutoFix.el
  );

  const threadsRange = createRange(
    1,
    4,
    1,
    alignCfg.numThreads || 2,
    (v) => `${v} 线程`,
    (val) => {
      const nextCfg = saveAlignPatch({ numThreads: val });
      syncNativeAlignConfig(nextCfg);
    }
  );
  const rowThreads = createRow(
    "推理线程数",
    "后台低优先级线程运行，推荐 2 线程以平衡对齐速度与界面流畅度",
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
      syncNativeAlignConfig(nextCfg);
    }
  );
  const rowIdle = createRow(
    "空闲自动卸载模型",
    "无对齐任务达到设定时间后自动释放推理会话内存",
    idleRange.el
  );

  const rowFormatInfo = createRow(
    "音频解码兼容范围",
    "原生 miniaudio 支持 FLAC / MP3 / WAV、本地曲库与网易云加密 .ncm / .uc 缓存（流式解密，无需落盘）"
  );

  cardSched.el.appendChild(rowEnabled.el);
  cardSched.el.appendChild(rowPreAlign.el);
  cardSched.el.appendChild(rowAutoFix.el);
  cardSched.el.appendChild(rowThreads.el);
  cardSched.el.appendChild(rowIdle.el);
  cardSched.el.appendChild(rowFormatInfo.el);
  el.appendChild(cardSched.el);

  // ── 卡片 3：网络代理设置（Native WinHTTP LLM 通道） ────────────────────────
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
    "作用于全部 Native WinHTTP LLM 请求（生成、翻译、音译）",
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
    const songId = resolvePublicApi()?.getCurrentState?.()?.songId || nativeBridge?.getPlayingSongId?.() || "";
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

  cacheActions.appendChild(btnClearAll);
  cacheActions.appendChild(btnClearCurrent);
  cacheActions.appendChild(btnClearTransRoma);
  cacheActions.appendChild(btnClearAlign);

  const rowCacheOps = createRow("按分支或作用域清理", "各曲生成 / 对齐 / 翻译 / 音译独立分片保存，清理互不影响", cacheActions, {
    stack: true,
  });

  const cacheFeedbackLine = document.createElement("div");
  cacheFeedbackLine.className = "lf-status-line";

  cardCache.el.appendChild(rowCacheStat.el);
  cardCache.el.appendChild(rowCacheOps.el);
  cardCache.el.appendChild(cacheFeedbackLine);
  el.appendChild(cardCache.el);

  function refreshStatus() {
    // 更新缓存统计
    const stats = cache?.getCacheStats?.() || { count: 0, cacheDir: "" };
    const totalBytes =
      typeof stats.totalBytes === "number" ? stats.totalBytes : computeCacheDiskBytes(stats.cacheDir);
    const sizeText = totalBytes > 0 ? ` · 占用 ${formatBytes(totalBytes)}` : "";
    const dirText = stats.cacheDir ? ` · ${stats.cacheDir}` : "";
    rowCacheStat.setDesc(`已缓存 ${stats.count || 0} 首歌曲（上限 500 首${sizeText}${dirText}）`);
    cacheFeedbackLine.textContent = cacheFeedback;

    // 更新 Native 模型与下载状态
    if (!nativeBridge?.checkNativeAvailable?.()) {
      modelBadge.set("需重启加载原生 DLL", "warn");
      btnDownload.disabled = true;
      btnUnload.disabled = true;
      btnDelete.disabled = true;
      btnCancelDl.style.display = "none";
      progressWrap.classList.remove("show");
      modelStatusLine.textContent =
        modelActionHint || "首次部署或更新 lyricforge_native.dll 后，请重启网易云客户端生效。";
      return;
    }

    const st = nativeBridge.nativeCallJson?.("lyricforge.status");
    if (!st) return;

    const dl = st.download || {};
    if (dl.active) {
      modelBadge.set("模型下载中", "");
      btnDownload.style.display = "none";
      btnCancelDl.style.display = "";
      btnDelete.disabled = true;
      btnUnload.disabled = true;
      progressWrap.classList.add("show");
      const pct = dl.total > 0 ? Math.min(100, Math.round((dl.downloaded * 100) / dl.total)) : 0;
      progressFill.style.width = `${pct}%`;
      const idx = Number(dl.fileIndex) || 0;
      const tot = Number(dl.totalFiles) || 1;
      progressText.textContent = `正在下载 (${idx + 1}/${tot}) ${dl.currentFile || ""}：${formatMB(dl.downloaded)}${
        dl.total > 0 ? ` / ${formatMB(dl.total)} (${pct}%)` : ""
      }`;
    } else {
      btnDownload.style.display = "";
      btnCancelDl.style.display = "none";
      progressWrap.classList.remove("show");
      if (st.modelReady) {
        modelBadge.set(st.modelLoaded ? "模型已加载" : "模型已就绪（按需加载）", "ok");
        btnDownload.textContent = "重新下载";
        btnDownload.disabled = false;
        btnDelete.disabled = false;
        btnUnload.disabled = !st.modelLoaded;
      } else {
        modelBadge.set("未下载模型", "warn");
        btnDownload.textContent = "下载模型";
        btnDownload.disabled = false;
        btnDelete.disabled = true;
        btnUnload.disabled = true;
      }
    }

    const parts = [];
    if (modelActionHint) parts.push(modelActionHint);
    if (dl.failed && dl.error) parts.push(`下载失败：${dl.error}`);
    else if (dl.done) parts.push("模型下载完成，切歌即可自动逐字对齐。");
    if (st.busy) parts.push(`正在对齐当前歌曲（${st.alignedCount || 0}/${st.totalCount || 0} 句）`);
    else if (st.totalCount > 0 && st.alignedCount > 0) parts.push(`最近对齐：已完成 ${st.alignedCount}/${st.totalCount} 句`);
    if (st.httpActiveCount > 0) parts.push(`活跃 HTTP 请求：${st.httpActiveCount}`);
    if (st.lastError) parts.push(`提示：${st.lastError}`);
    modelStatusLine.textContent = parts.join(" · ");
  }

  function refresh() {
    const latestCfg = getConfig() || {};
    const latestAlign = latestCfg.align || {};
    const latestProxy = latestCfg.proxy || {};
    const p = getProfile(latestCfg);

    cardModel.setTitle(p.title || "语音对齐模型管理");
    modelSelect.setValue(p.id);
    rowModelType.setDesc(p.desc || "");
    rowModelCtrl.setDesc(models?.getActiveModelDir?.(latestCfg) || "");
    mirrorSelect.setOptions(getMirrorOptions(p), getActiveMirror(latestCfg, p));

    swEnabled.setChecked(latestAlign.enabled !== false);
    swPreAlign.setChecked(latestAlign.preAlignNext !== false);
    swAutoFix.setChecked(latestAlign.autoFixLrcOffset !== false);
    threadsRange.setValue(latestAlign.numThreads || 2);
    idleRange.setValue(latestAlign.idleUnloadMin || 5);

    proxySelect.setValue(latestProxy.mode || "system");
    proxyUrlCollapse.classList.toggle("is-hidden", latestProxy.mode !== "custom");
    proxyUrlInput.setValue(latestProxy.url || "");

    refreshStatus();
  }

  refreshStatus();

  return {
    el,
    refresh,
    refreshStatus,
  };
}
