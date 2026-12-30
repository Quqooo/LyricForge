// 顶部当前歌曲快捷操作栏组件

import { createBadge, createButton } from "./components.js";
import { openLyricEditorModal } from "./lyric-editor-modal.js";

const ACTIVE_TASK_STRINGS = {
  running: true,
  streaming: true,
  preparing_audio: true,
  decoding: true,
  separating: true,
  vad: true,
  transcribing: true,
  polishing: true,
  connecting: true,
  busy: true,
  pending: true,
  active: true,
};

function isTaskActive(val) {
  if (!val) return false;
  if (val === true) return true;
  if (typeof val === "string") return Boolean(ACTIVE_TASK_STRINGS[val]);
  if (typeof val === "object") {
    return Boolean(val.active || val.busy || ACTIVE_TASK_STRINGS[val.status]);
  }
  return false;
}

function getTaskLabel(key, val) {
  const names = {
    generate: "歌词生成",
    align: "逐字对齐",
    translate: "歌词翻译",
    romanize: "音译注音",
  };
  const label = names[key] || key;
  const status = typeof val === "string" ? val : val && typeof val === "object" ? val.status : "";
  if (status === "preparing_audio") return `${label}（音频编码中）`;
  if (status === "decoding") return `${label}（解码音频中）`;
  if (status === "separating") return `${label}（人声分离中）`;
  if (status === "vad") return `${label}（语音检测中）`;
  if (status === "transcribing") return `${label}（语音识别中）`;
  if (status === "polishing") return `${label}（润色断句中）`;
  if (val && typeof val === "object" && val.stageLabel) {
    return `${label}（${val.stageLabel}）`;
  }
  return `${label}中…`;
}

export function createTopbar({ publicApi = null, getPublicApi = null, getConfig = null } = {}) {
  const el = document.createElement("div");
  el.className = "lf-topbar";

  const head = document.createElement("div");
  head.className = "lf-topbar-head";

  const songInfo = document.createElement("div");
  songInfo.className = "lf-song-info";
  const titleEl = document.createElement("div");
  titleEl.className = "lf-song-title";
  titleEl.textContent = "未检测到正在播放的歌曲";
  const artistEl = document.createElement("div");
  artistEl.className = "lf-song-artist";
  songInfo.appendChild(titleEl);
  songInfo.appendChild(artistEl);

  const chipGroup = document.createElement("div");
  chipGroup.className = "lf-chip-group";

  const badgePure = createBadge("纯音乐", "warn");
  const badgeUnsynced = createBadge("无时间轴", "muted");
  const badgeKaraoke = createBadge("原生逐字", "ok");
  const badgeAmll = createBadge("AMLL", "ok");

  const badgeGen = createBadge("已生成", "muted");
  const badgeAlign = createBadge("已对齐", "muted");
  const badgeTrans = createBadge("已译", "muted");
  const badgeRoma = createBadge("已音译", "muted");

  badgePure.el.style.display = "none";
  badgeUnsynced.el.style.display = "none";
  badgeKaraoke.el.style.display = "none";
  badgeAmll.el.style.display = "none";

  chipGroup.appendChild(badgePure.el);
  chipGroup.appendChild(badgeUnsynced.el);
  chipGroup.appendChild(badgeKaraoke.el);
  chipGroup.appendChild(badgeAmll.el);
  chipGroup.appendChild(badgeGen.el);
  chipGroup.appendChild(badgeAlign.el);
  chipGroup.appendChild(badgeTrans.el);
  chipGroup.appendChild(badgeRoma.el);

  head.appendChild(songInfo);
  head.appendChild(chipGroup);

  const statusEl = document.createElement("div");
  statusEl.className = "lf-topbar-status";

  const actionsEl = document.createElement("div");
  actionsEl.className = "lf-topbar-actions";

  let transientError = "";
  let subscribedApi = null;
  let unsubscribe = null;

  function resolvePublicApi() {
    return (
      (typeof getPublicApi === "function" ? getPublicApi() : null) ||
      publicApi ||
      (typeof window !== "undefined" ? window.LyricForge : null) ||
      null
    );
  }

  function ensureSubscribed() {
    const api = resolvePublicApi();
    if (!api) return null;
    if (api !== subscribedApi) {
      if (typeof unsubscribe === "function") {
        try {
          unsubscribe();
        } catch {}
        unsubscribe = null;
      }
      subscribedApi = api;
      if (typeof api.subscribe === "function") {
        unsubscribe = api.subscribe(() => {
          transientError = "";
          refresh();
        });
      }
    }
    return api;
  }

  function invokeAction(fn) {
    transientError = "";
    const api = ensureSubscribed();
    try {
      const ret = fn(api);
      if (ret && typeof ret.then === "function") {
        ret.catch((err) => {
          transientError = err?.message || String(err || "操作执行失败");
          refresh();
        });
      }
    } catch (err) {
      transientError = err?.message || String(err || "操作执行失败");
    }
    refresh();
  }

  const btnGenerate = createButton(
    "生成歌词",
    () => invokeAction((api) => api?.actions?.generate?.({ force: true })),
    { variant: "primary" }
  );
  const btnTranslate = createButton(
    "翻译",
    () => invokeAction((api) => api?.actions?.translate?.({ force: true }))
  );
  const btnRomanize = createButton(
    "音译",
    () => invokeAction((api) => api?.actions?.romanize?.({ force: true }))
  );
  const btnRealign = createButton(
    "重新对齐",
    () => invokeAction((api) => api?.actions?.realign?.({ force: true }))
  );
  const btnCancel = createButton(
    "取消任务",
    () => invokeAction((api) => api?.actions?.cancel?.()),
    { variant: "danger" }
  );
  const btnClearCache = createButton(
    "清除缓存",
    () => invokeAction((api) => api?.actions?.clearCurrentSongCache?.()),
    { variant: "danger" }
  );

  const rightActionsEl = document.createElement("div");
  rightActionsEl.className = "lf-topbar-actions-right";

  const btnWriteLyrics = createButton("写入歌词", () =>
    invokeAction((api) => api?.actions?.writeLyricsToFile?.())
  );
  const btnEditLyrics = createButton("编辑歌词", () => {
    transientError = "";
    const api = ensureSubscribed();
    const editable = api?.actions?.getEditableLyrics?.();
    if (!editable || !editable.ok) {
      transientError = editable?.error || "当前歌曲暂无可编辑的歌词";
      refresh();
      return;
    }
    openLyricEditorModal({
      songId: editable.songId,
      title: editable.title,
      artist: editable.artist,
      initialText: editable.text || "",
      onSave: async (rawText, opts) => {
        const res = await api?.actions?.saveEditedLyrics?.(rawText, opts);
        refresh();
        return res;
      },
    });
  });

  rightActionsEl.appendChild(btnWriteLyrics);
  rightActionsEl.appendChild(btnEditLyrics);

  actionsEl.appendChild(btnGenerate);
  actionsEl.appendChild(btnTranslate);
  actionsEl.appendChild(btnRomanize);
  actionsEl.appendChild(btnRealign);
  actionsEl.appendChild(btnCancel);
  actionsEl.appendChild(btnClearCache);
  actionsEl.appendChild(rightActionsEl);

  el.appendChild(head);
  el.appendChild(statusEl);
  el.appendChild(actionsEl);

  function isPluginDisabled(st) {
    if (st && st.enabled === false) return true;
    try {
      const cfg = typeof getConfig === "function" ? getConfig() : null;
      if (cfg && cfg.general && cfg.general.enabled === false) return true;
    } catch {}
    return false;
  }

  function refresh() {
    const api = ensureSubscribed();
    const st = api?.getCurrentState?.() || null;
    const disabledByMaster = isPluginDisabled(st);
    const hasSong = Boolean(st && st.songId);

    if (!hasSong) {
      titleEl.textContent = "当前未在播放歌曲";
      artistEl.textContent = "播放歌曲后可在此快速触发歌词生成、翻译、音译与对齐";
      badgePure.el.style.display = "none";
      badgeUnsynced.el.style.display = "none";
      badgeKaraoke.el.style.display = "none";
      badgeAmll.el.style.display = "none";
      badgeGen.set("已生成", "muted");
      badgeAlign.set("已对齐", "muted");
      badgeTrans.set("已译", "muted");
      badgeRoma.set("已音译", "muted");
      btnGenerate.disabled = true;
      btnTranslate.disabled = true;
      btnRomanize.disabled = true;
      btnRealign.disabled = true;
      btnCancel.disabled = true;
      btnClearCache.disabled = true;
      btnWriteLyrics.disabled = true;
      btnEditLyrics.disabled = true;
      btnClearCache.title = "清除当前歌曲的歌词缓存与手动编辑版本";
      btnWriteLyrics.title = "播放本地音源歌曲后可将逐句歌词写入音频文件元数据";
      btnEditLyrics.title = "播放歌曲且存在官方或缓存歌词时可手动编辑";
      if (disabledByMaster) {
        statusEl.className = "lf-topbar-status";
        statusEl.textContent = "插件已在通用设置中停用";
      } else {
        statusEl.className = "lf-topbar-status" + (transientError ? " is-error" : "");
        statusEl.textContent = transientError || (api ? "等待歌曲加载…" : "插件初始化中…");
      }
      return;
    }

    titleEl.textContent = st.title ? String(st.title) : `歌曲 #${st.songId}`;
    artistEl.textContent = st.artist ? `${st.artist} · ID ${st.songId}` : `ID ${st.songId}`;

    badgePure.el.style.display = st.isPureMusic ? "" : "none";
    badgeUnsynced.el.style.display = st.hasLyrics && st.isUnsynced ? "" : "none";
    badgeKaraoke.el.style.display = st.hasKaraoke ? "" : "none";

    const cacheInfo = st.cache || {};
    badgeAmll.el.style.display = cacheInfo.amll ? "" : "none";
    badgeGen.set("已生成", cacheInfo.generated ? "ok" : "muted");
    badgeAlign.set("已对齐", cacheInfo.aligned ? "ok" : "muted");
    badgeTrans.set("已译", cacheInfo.translated ? "ok" : "muted");
    badgeRoma.set("已音译", cacheInfo.romanized ? "ok" : "muted");

    const tasks = st.tasks || {};
    const activeLabels = [];
    const taskKeys = ["generate", "align", "translate", "romanize"];
    for (let i = 0; i < taskKeys.length; i++) {
      const k = taskKeys[i];
      if (isTaskActive(tasks[k])) {
        activeLabels.push(getTaskLabel(k, tasks[k]));
      }
    }

    const anyRunning = activeLabels.length > 0;
    const hasActions = Boolean(api && api.actions);
    const hasSongCache = Boolean(
      st.hasSongCache ||
        cacheInfo.amll ||
        cacheInfo.generated ||
        cacheInfo.aligned ||
        cacheInfo.translated ||
        cacheInfo.romanized
    );
    const canEdit = Boolean(st.canEditLyrics || st.hasLyrics || cacheInfo.generated);
    const canWrite = Boolean(st.isLocalAudio && canEdit);

    btnGenerate.disabled = disabledByMaster || !hasActions;
    btnTranslate.disabled = disabledByMaster || !hasActions || !st.hasLyrics;
    btnRomanize.disabled = disabledByMaster || !hasActions || !st.hasLyrics;
    btnRealign.disabled = disabledByMaster || !hasActions || !st.hasLyrics;
    btnCancel.disabled = !hasActions || !anyRunning;
    btnClearCache.disabled = disabledByMaster || !hasActions || !hasSongCache;
    btnWriteLyrics.disabled = disabledByMaster || !hasActions || !canWrite;
    btnEditLyrics.disabled = disabledByMaster || !hasActions || !canEdit;

    btnClearCache.title = hasSongCache
      ? "清除当前歌曲的歌词缓存与手动编辑版本"
      : "当前歌曲暂无本地缓存或手动编辑记录";

    if (!st.isLocalAudio) {
      btnWriteLyrics.title = st.isEncryptedNcm
        ? "加密的 .ncm 文件不支持写入元数据"
        : "仅本地音源支持将逐句歌词写入音频文件元数据";
    } else if (!canEdit) {
      btnWriteLyrics.title = "当前歌曲暂无可写入的歌词";
    } else {
      btnWriteLyrics.title = "将当前逐句歌词写入本地音频文件元数据";
    }
    btnEditLyrics.title = canEdit
      ? "手动编辑当前歌词、逐句时间戳与译文"
      : "仅在已有官方歌词或生成的缓存歌词时可用";

    if (disabledByMaster) {
      statusEl.className = "lf-topbar-status";
      statusEl.textContent = anyRunning
        ? `插件已在通用设置中停用 · 正在收尾：${activeLabels.join("、")}`
        : "插件已在通用设置中停用";
      return;
    }

    const errText = transientError || st.error || "";
    const parts = [];
    if (activeLabels.length > 0) parts.push(`进行中：${activeLabels.join("、")}`);
    if (st.hint) parts.push(st.hint);

    if (errText) {
      statusEl.className = "lf-topbar-status is-error";
      statusEl.textContent = parts.length > 0 ? `${errText} · ${parts.join(" · ")}` : errText;
    } else {
      statusEl.className = "lf-topbar-status";
      statusEl.textContent =
        parts.join(" · ") ||
        (st.hasLyrics ? "当前歌曲歌词已就绪，可随时手动重新生成、翻译或对齐" : "当前歌曲暂无歌词，可点击「生成歌词」开始听写");
    }
  }

  refresh();

  return {
    el,
    refresh,
    destroy() {
      if (typeof unsubscribe === "function") {
        try {
          unsubscribe();
        } catch {}
        unsubscribe = null;
      }
      subscribedApi = null;
    },
  };
}
