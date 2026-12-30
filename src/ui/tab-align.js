// Tab 3：「对齐」设置页（对齐模型管理与对齐调度策略）

import {
  createBadge,
  createButton,
  createCard,
  createGlassSelect,
  createRow,
  createSwitch,
  createTextInput,
} from "./components.js";
import { AMLL_MIRROR_OPTIONS } from "../amll/index.js";

const AMLL_BG_VOCAL_OPTIONS = [
  { value: "ignore", label: "忽略背景人声" },
  { value: "inline", label: "以括号附在行尾" },
  { value: "separate", label: "拆为独立行" },
];

const AMLL_PRIORITY_DESCS = {
  official: "官方已有逐字歌词时保持官方不变；官方缺失逐字或无歌词时采用 AMLL 词库",
  amll: "只要 AMLL 词库命中，优先采用 AMLL 精校逐字、译文与音译（手动编辑始终优先）",
};

function formatMB(bytes) {
  return `${((Number(bytes) || 0) / 1048576).toFixed(1)} MB`;
}

export function createAlignTab({
  getConfig,
  updateConfig,
  saveConfig,
  models,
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
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next =
      updateConfig?.({
        align: Object.assign({}, cur.align || {}, alignPatch),
      }) ||
      Object.assign({}, cur, { align: Object.assign({}, cur.align || {}, alignPatch) });
    saveConfig?.();
    if (events && typeof events.emit === "function") {
      events.emit("config-changed", next);
    }
    return next;
  }

  function saveAmllPatch(amllPatch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next =
      updateConfig?.({
        amll: Object.assign({}, cur.amll || {}, amllPatch),
      }) ||
      Object.assign({}, cur, { amll: Object.assign({}, cur.amll || {}, amllPatch) });
    saveConfig?.();
    if (events && typeof events.emit === "function") {
      events.emit("config-changed", next);
    }
    return next;
  }

  function syncNativeAllConfig(cfg) {
    if (!nativeBridge?.checkNativeAvailable?.()) return;
    if (typeof nativeBridge.syncNativeConfig === "function") {
      nativeBridge.syncNativeConfig(cfg);
    }
  }

  function getProfilesList() {
    const map = models?.MODEL_PROFILES || {};
    const list = [];
    if (map.nla_v3) list.push(map.nla_v3);
    if (map.sense_voice) list.push(map.sense_voice);
    if (list.length === 0) {
      list.push(
        {
          id: "nla_v3",
          label: "NLA v3（推荐 · 歌声专精 · ~8.6 MB）",
          title: "语音对齐模型（NLA v3）",
          desc: "直接听混音 · 20ms 精度",
          mirrors: { github: { label: "GitHub 官方" }, ghproxy: { label: "GH-Proxy 国内镜像" } },
          defaultMirror: "github",
        },
        {
          id: "sense_voice",
          label: "SenseVoice-small INT8（通用多语 · ~228 MB）",
          title: "语音对齐模型（SenseVoice-small INT8）",
          desc: "ONNX Runtime 通用多语模型",
          mirrors: { hf_mirror: { label: "HF-Mirror 国内镜像" }, huggingface: { label: "HuggingFace 官方" } },
          defaultMirror: "hf_mirror",
        }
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

  const cfg = (typeof getConfig === "function" ? getConfig() : null) || {};
  const alignCfg = cfg.align || {};
  const initProfile = getProfile(cfg);

  // ── 卡片 1：语音对齐模型管理 ───────────────────────────────────────────────
  const modelBadge = createBadge("检测中...", "muted");
  const cardModel = createCard(initProfile.title || "语音对齐模型管理", modelBadge.el);

  const modelSelect = createGlassSelect(
    getProfilesList().map((p) => ({ value: p.id, label: p.label })),
    initProfile.id,
    (val) => {
      const nextCfg = saveAlignPatch({ modelType: val });
      syncNativeAllConfig(nextCfg);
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
    "模型按需下载至本地数据目录（SenseVoice 与本地 ASR 共用模型文件）",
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
      const activeId = getProfile(latestCfg).id;
      syncNativeAllConfig(latestCfg);
      const ok =
        typeof models?.startProfileDownload === "function"
          ? models.startProfileDownload(activeId, latestCfg)
          : models?.startModelDownload?.(latestCfg);
      if (ok === false) {
        modelActionHint = "启动模型下载失败（可能已有另一项下载正在进行），请检查状态后重试。";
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
      const latestCfg = getConfig();
      const activeId = getProfile(latestCfg).id;
      if (typeof models?.deleteProfileFiles === "function") {
        models.deleteProfileFiles(activeId, latestCfg);
      } else {
        models?.deleteModelFiles?.(latestCfg);
      }
      events?.emit?.("models-changed");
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

  // ── 卡片 2：对齐策略 ───────────────────────────────────────────────────────
  const cardSched = createCard("对齐策略");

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
    "自动逐字对齐",
    "对无逐字时间轴的 LRC 歌词自动生成逐字进度，优先对齐当前播放位置附近",
    swEnabled.el
  );

  const swPreAlign = createSwitch(alignCfg.preAlignNext !== false, (checked) => {
    saveAlignPatch({ preAlignNext: checked });
  });
  const rowPreAlign = createRow(
    "空闲预对齐下一首",
    "当前歌曲完成后，若下一首已缓存或为本地文件，则在后台提前对齐以实现切歌即现",
    swPreAlign.el
  );

  const swAutoFix = createSwitch(alignCfg.autoFixLrcOffset !== false, (checked) => {
    saveAlignPatch({ autoFixLrcOffset: checked });
  });
  const rowAutoFix = createRow(
    "自动纠正错轴 LRC",
    "检测到官方 LRC 整体偏移（≥ 1.5 秒）时自动修正时间轴（仅 NLA v3 支持）",
    swAutoFix.el
  );

  const notePerfMoved = document.createElement("div");
  notePerfMoved.className = "lf-note";
  notePerfMoved.textContent =
    "推理线程数、空闲释放内存、网络代理与缓存管理位于「通用」分页。";

  cardSched.el.appendChild(rowEnabled.el);
  cardSched.el.appendChild(rowPreAlign.el);
  cardSched.el.appendChild(rowAutoFix.el);
  cardSched.el.appendChild(notePerfMoved);
  el.appendChild(cardSched.el);

  // ── 卡片 3：AMLL 逐字歌词库 ────────────────────────────────────────────────
  const amllCfg = cfg.amll || {};
  const cardAmll = createCard("AMLL 逐字歌词库");

  const amllDetailsWrap = document.createElement("div");
  amllDetailsWrap.className = "lf-collapse" + (amllCfg.enabled ? "" : " is-hidden");

  const swAmllEnabled = createSwitch(Boolean(amllCfg.enabled), (checked) => {
    saveAmllPatch({ enabled: checked });
    amllDetailsWrap.classList.toggle("is-hidden", !checked);
  });
  const rowAmllEnabled = createRow(
    "使用 AMLL 词库",
    "按网易云歌曲 ID 获取 AMLL 开源 TTML 逐字歌词库中的精校逐字、译文与音译",
    swAmllEnabled.el
  );

  // 官方 / AMLL 优先级分段切换（默认官方优先）
  const amllPriorityGroup = document.createElement("div");
  amllPriorityGroup.className = "lf-seg-group";
  const amllPriorityBtns = new Map();
  const priorityItems = [
    { value: "official", label: "官方优先" },
    { value: "amll", label: "AMLL 优先" },
  ];
  let rowAmllPriority = null;

  function syncPriorityVisual(val) {
    const active = val === "amll" ? "amll" : "official";
    amllPriorityBtns.forEach((btn, k) => {
      btn.classList.toggle("active", k === active);
    });
    if (rowAmllPriority) {
      rowAmllPriority.setDesc(AMLL_PRIORITY_DESCS[active]);
    }
  }

  for (let i = 0; i < priorityItems.length; i++) {
    const it = priorityItems[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-seg-btn";
    btn.textContent = it.label;
    btn.addEventListener("click", () => {
      saveAmllPatch({ priority: it.value });
      syncPriorityVisual(it.value);
    });
    amllPriorityBtns.set(it.value, btn);
    amllPriorityGroup.appendChild(btn);
  }
  const initPriority = amllCfg.priority === "amll" ? "amll" : "official";
  rowAmllPriority = createRow(
    "官方与 AMLL 优先级",
    AMLL_PRIORITY_DESCS[initPriority],
    amllPriorityGroup
  );
  syncPriorityVisual(initPriority);

  const swAmllPreferAlign = createSwitch(amllCfg.preferOverAlign !== false, (checked) => {
    saveAmllPatch({ preferOverAlign: checked });
  });
  const rowAmllPreferAlign = createRow(
    "优先于本地逐字对齐",
    "开启时优先使用 AMLL 词库的逐字时间轴，未命中再运行本地对齐模型；关闭时优先使用本地对齐",
    swAmllPreferAlign.el
  );

  const amllBgSelect = createGlassSelect(
    AMLL_BG_VOCAL_OPTIONS,
    amllCfg.bgVocalMode || "ignore",
    (val) => {
      saveAmllPatch({ bgVocalMode: val });
    },
    { width: "220px" }
  );
  const rowAmllBgVocal = createRow(
    "背景人声处理",
    "控制 TTML 歌词中背景和声轨的展示方式，切换后对已缓存歌曲立即生效",
    amllBgSelect.el
  );

  const amllCustomCollapse = document.createElement("div");
  amllCustomCollapse.className =
    "lf-collapse" + (amllCfg.mirror === "custom" ? "" : " is-hidden");

  const amllMirrorSelect = createGlassSelect(
    AMLL_MIRROR_OPTIONS,
    amllCfg.mirror || "dimeta",
    (val) => {
      saveAmllPatch({ mirror: val });
      amllCustomCollapse.classList.toggle("is-hidden", val !== "custom");
    },
    { width: "240px" }
  );
  const rowAmllMirror = createRow(
    "词库镜像源",
    "优先使用所选镜像拉取，遇网络异常时自动尝试备用镜像（遵循通用页代理设置）",
    amllMirrorSelect.el
  );

  const amllCustomUrlInput = createTextInput({
    value: amllCfg.customUrlTemplate || "",
    placeholder: "https://example.com/ncm-lyrics/{id}.ttml",
    onCommit: (val) => {
      saveAmllPatch({ customUrlTemplate: val.trim() });
    },
  });
  const rowAmllCustomUrl = createRow(
    "自定义镜像模板",
    "使用 {id} 作为网易云歌曲 ID 占位符",
    amllCustomUrlInput.el
  );
  amllCustomCollapse.appendChild(rowAmllCustomUrl.el);

  amllDetailsWrap.appendChild(rowAmllPriority.el);
  amllDetailsWrap.appendChild(rowAmllPreferAlign.el);
  amllDetailsWrap.appendChild(rowAmllBgVocal.el);
  amllDetailsWrap.appendChild(rowAmllMirror.el);
  amllDetailsWrap.appendChild(amllCustomCollapse);

  cardAmll.el.appendChild(rowAmllEnabled.el);
  cardAmll.el.appendChild(amllDetailsWrap);
  el.appendChild(cardAmll.el);

  function refreshStatus() {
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

    const latestCfg = getConfig();
    const activeId = getProfile(latestCfg).id;
    const dl = st.download || {};
    const dlTag = String(dl.tag || "");
    const isThisDownloading = Boolean(dl.active && (!dlTag || dlTag === activeId));
    const isOtherDownloading = Boolean(dl.active && !isThisDownloading);

    const modelInfo = st.models && st.models[activeId];
    const ready = modelInfo
      ? Boolean(modelInfo.ready)
      : !st.modelType || st.modelType === activeId
      ? Boolean(st.modelReady)
      : false;
    const loaded = modelInfo
      ? Boolean(modelInfo.loaded)
      : !st.modelType || st.modelType === activeId
      ? Boolean(st.modelLoaded)
      : false;

    if (isThisDownloading) {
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
      progressText.textContent = `正在下载 (${idx + 1}/${tot}) ${dl.currentFile || ""}：${formatMB(
        dl.downloaded
      )}${dl.total > 0 ? ` / ${formatMB(dl.total)} (${pct}%)` : ""}`;
    } else {
      btnDownload.style.display = "";
      btnCancelDl.style.display = "none";
      progressWrap.classList.remove("show");
      if (ready) {
        modelBadge.set(loaded ? "模型已加载" : "模型已就绪（按需加载）", "ok");
        btnDownload.textContent = "重新下载";
        btnDownload.disabled = isOtherDownloading;
        btnDelete.disabled = isOtherDownloading;
        btnUnload.disabled = !loaded;
      } else {
        modelBadge.set("未下载模型", "warn");
        btnDownload.textContent = "下载模型";
        btnDownload.disabled = isOtherDownloading;
        btnDelete.disabled = true;
        btnUnload.disabled = true;
      }
    }

    const parts = [];
    if (modelActionHint) parts.push(modelActionHint);
    if (isOtherDownloading) {
      parts.push(`另一模型（${dlTag}）正在下载中，已锁定并行下载`);
    }
    if (dl.failed && dl.error && (!dlTag || dlTag === activeId)) {
      parts.push(`下载失败：${dl.error}`);
    } else if (dl.done && !dl.active && (!dlTag || dlTag === activeId)) {
      parts.push("模型下载完成，切歌即可自动逐字对齐。");
    }
    if (st.busy) parts.push(`正在对齐当前歌曲（${st.alignedCount || 0}/${st.totalCount || 0} 句）`);
    else if (st.totalCount > 0 && st.alignedCount > 0) {
      parts.push(`最近对齐：已完成 ${st.alignedCount}/${st.totalCount} 句`);
    }
    if (st.httpActiveCount > 0) parts.push(`活跃 HTTP 请求：${st.httpActiveCount}`);
    if (st.lastError) parts.push(`提示：${st.lastError}`);
    modelStatusLine.textContent = parts.join(" · ");
  }

  function refresh() {
    const latestCfg = (typeof getConfig === "function" ? getConfig() : null) || {};
    const latestAlign = latestCfg.align || {};
    const p = getProfile(latestCfg);

    cardModel.setTitle(p.title || "语音对齐模型管理");
    modelSelect.setValue(p.id);
    rowModelType.setDesc(p.desc || "");
    rowModelCtrl.setDesc(models?.getActiveModelDir?.(latestCfg) || "");
    mirrorSelect.setOptions(getMirrorOptions(p), getActiveMirror(latestCfg, p));

    swEnabled.setChecked(latestAlign.enabled !== false);
    swPreAlign.setChecked(latestAlign.preAlignNext !== false);
    swAutoFix.setChecked(latestAlign.autoFixLrcOffset !== false);

    const latestAmll = latestCfg.amll || {};
    const amllOn = Boolean(latestAmll.enabled);
    swAmllEnabled.setChecked(amllOn);
    amllDetailsWrap.classList.toggle("is-hidden", !amllOn);
    syncPriorityVisual(latestAmll.priority === "amll" ? "amll" : "official");
    swAmllPreferAlign.setChecked(latestAmll.preferOverAlign !== false);
    amllBgSelect.setValue(latestAmll.bgVocalMode || "ignore");
    const amllMirror = latestAmll.mirror || "dimeta";
    amllMirrorSelect.setValue(amllMirror);
    amllCustomCollapse.classList.toggle("is-hidden", amllMirror !== "custom");
    amllCustomUrlInput.setValue(latestAmll.customUrlTemplate || "");

    refreshStatus();
  }

  refreshStatus();

  return {
    el,
    refresh,
    refreshStatus,
  };
}
