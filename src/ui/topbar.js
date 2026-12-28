// 顶部当前歌曲快捷操作栏组件

import { createBadge, createButton } from "./components.js";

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
  if (status === "vad") return `${label}（VAD 切句中）`;
  if (status === "transcribing") return `${label}（本地识别中）`;
  if (status === "polishing") return `${label}（LLM 润色分行中）`;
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

  const badgeGen = createBadge("已生成", "muted");
  const badgeAlign = createBadge("已对齐", "muted");
  const badgeTrans = createBadge("已译", "muted");
  const badgeRoma = createBadge("已音译", "muted");

  badgePure.el.style.display = "none";
  badgeUnsynced.el.style.display = "none";
  badgeKaraoke.el.style.display = "none";

  chipGroup.appendChild(badgePure.el);
  chipGroup.appendChild(badgeUnsynced.el);
  chipGroup.appendChild(badgeKaraoke.el);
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

  actionsEl.appendChild(btnGenerate);
  actionsEl.appendChild(btnTranslate);
  actionsEl.appendChild(btnRomanize);
  actionsEl.appendChild(btnRealign);
  actionsEl.appendChild(btnCancel);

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
      badgeGen.set("已生成", "muted");
      badgeAlign.set("已对齐", "muted");
      badgeTrans.set("已译", "muted");
      badgeRoma.set("已音译", "muted");
      btnGenerate.disabled = true;
      btnTranslate.disabled = true;
      btnRomanize.disabled = true;
      btnRealign.disabled = true;
      btnCancel.disabled = true;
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
    btnGenerate.disabled = disabledByMaster || !hasActions;
    btnTranslate.disabled = disabledByMaster || !hasActions || !st.hasLyrics;
    btnRomanize.disabled = disabledByMaster || !hasActions || !st.hasLyrics;
    btnRealign.disabled = disabledByMaster || !hasActions || !st.hasLyrics;
    btnCancel.disabled = !hasActions || !anyRunning;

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
        (st.hasLyrics ? "当前曲歌词已就绪，可使用上方按钮强制执行或重新处理" : "当前曲暂无歌词，可点击「生成歌词」强制听写");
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
