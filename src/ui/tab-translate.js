// Tab 2：「翻译」设置页（自动翻译/音译、附带音频、外语阈值、流式粒度、翻译/音译端点与 3 套提示词）

import { DEFAULT_PROMPTS, FORMAT_CONSTRAINTS } from "../llm/prompts.js";
import {
  createCard,
  createEndpointForm,
  createGlassSelect,
  createPromptEditor,
  createRange,
  createRow,
  createSwitch,
} from "./components.js";

const PROMPT_SUBTABS = [
  {
    key: "translate",
    configField: "translatePrompt",
    tabLabel: "翻译提示词",
    editorLabel: "仅翻译提示词",
    editorDesc: "控制仅执行翻译时的目标语言与文风（不设语言下拉框，完全由提示词控制）",
  },
  {
    key: "romanize",
    configField: "romanizePrompt",
    tabLabel: "音译提示词",
    editorLabel: "仅音译提示词",
    editorDesc: "控制仅执行音译或独立端点拆分请求时的注音规则",
  },
  {
    key: "combined",
    configField: "combinedPrompt",
    tabLabel: "合并请求提示词",
    editorLabel: "翻译 + 音译合并请求提示词",
    editorDesc: "音译复用翻译模型且同时需要翻译与音译时，单次流式请求同时产出译文与音译",
  },
];

const STREAM_GRANULARITY_OPTIONS = [
  { value: "line", label: "line · 逐句原地增量推送（当前默认）" },
  { value: "char", label: "char · 逐字流式增量（预留协议）" },
];

export function createTranslateTab({ getConfig, updateConfig, saveConfig, events } = {}) {
  const el = document.createElement("div");
  el.className = "lf-tab-panel";

  function savePatch(trPatch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next =
      updateConfig?.({
        translate: Object.assign({}, cur.translate || {}, trPatch),
      }) ||
      Object.assign({}, cur, { translate: Object.assign({}, cur.translate || {}, trPatch) });
    saveConfig?.();
    if (events && typeof events.emit === "function") {
      events.emit("config-changed", next);
    }
    return next;
  }

  const cfg = getConfig() || {};
  const tr = cfg.translate || {};

  // ── 卡片 1：触发与流式策略 ─────────────────────────────────────────────────
  const cardStrategy = createCard("翻译与音译策略");

  const swAutoTranslate = createSwitch(tr.autoTranslate !== false, (checked) => {
    savePatch({ autoTranslate: checked });
  });
  const rowAutoTranslate = createRow(
    "外语歌自动翻译（忽略纯音乐）",
    "检测到外语歌且无官方翻译时自动流式翻译；顶部「翻译」按钮为手动强制触发，不忽略纯音乐",
    swAutoTranslate.el
  );

  const swAutoRomanize = createSwitch(Boolean(tr.autoRomanize), (checked) => {
    savePatch({ autoRomanize: checked });
  });
  const rowAutoRomanize = createRow(
    "外语歌自动音译（忽略纯音乐）",
    "检测到外语歌且无官方音译时自动生成注音；顶部「音译」按钮为手动强制触发，不忽略纯音乐",
    swAutoRomanize.el
  );

  const swAttachAudio = createSwitch(Boolean(tr.attachAudio), (checked) => {
    savePatch({ attachAudio: checked });
  });
  const rowAttachAudio = createRow(
    "附带原生音频辅助理解",
    "默认关闭；开启后随请求附带 MP3 音频辅助多语语境判断，若模型拒绝音频输入则自动回退纯文本请求",
    swAttachAudio.el
  );

  const thresholdRange = createRange(
    1,
    10,
    1,
    tr.foreignLineThreshold ?? 2,
    (v) => `${v} 句`,
    (val) => {
      savePatch({ foreignLineThreshold: val });
    }
  );
  const rowThreshold = createRow(
    "正向外语判定阈值",
    "歌词中至少包含设定句数的明确非中文外语内容（排除空行、间奏与作词作曲等元信息行）时触发自动任务，默认 2 句",
    thresholdRange.el
  );

  const granularityNote = document.createElement("div");
  granularityNote.className = "lf-note";
  function syncGranularityNote(mode) {
    if (mode === "char") {
      granularityNote.textContent =
        "已切换为预留的 char 逐字流式增量协议（40ms 帧节流派发 lyricforge-patch 事件，行完成时同步写入 currentLyrics）；当前需等待 RNPN-Native 接入该事件后展示逐字流式效果。";
      granularityNote.style.display = "";
    } else {
      granularityNote.style.display = "none";
    }
  }

  const granularitySelect = createGlassSelect(
    STREAM_GRANULARITY_OPTIONS,
    tr.streamGranularity || "line",
    (val) => {
      savePatch({ streamGranularity: val });
      syncGranularityNote(val);
    },
    { width: "260px" }
  );
  const rowGranularity = createRow(
    "流式推送粒度",
    "默认 line（每完成一句立即原地刷新 RNPN-Native 与 LyricBarNext）；char 为逐字流式预留契约",
    granularitySelect.el
  );
  syncGranularityNote(tr.streamGranularity || "line");

  cardStrategy.el.appendChild(rowAutoTranslate.el);
  cardStrategy.el.appendChild(rowAutoRomanize.el);
  cardStrategy.el.appendChild(rowAttachAudio.el);
  cardStrategy.el.appendChild(rowThreshold.el);
  cardStrategy.el.appendChild(rowGranularity.el);
  cardStrategy.el.appendChild(granularityNote);
  el.appendChild(cardStrategy.el);

  // ── 卡片 2：翻译独立端点（方案 A） ─────────────────────────────────────────
  const cardEndpoint = createCard("翻译独立端点（方案 A）");
  const translateEndpointForm = createEndpointForm({
    endpoint: tr.endpoint,
    onChange: (nextEp) => {
      savePatch({ endpoint: nextEp });
    },
  });
  cardEndpoint.el.appendChild(translateEndpointForm.el);
  el.appendChild(cardEndpoint.el);

  // ── 卡片 3：音译端点配置 ───────────────────────────────────────────────────
  const cardRomaEndpoint = createCard("音译端点配置");

  const romanizeCollapse = document.createElement("div");
  romanizeCollapse.className = "lf-collapse" + (tr.romanizeIndependent ? "" : " is-hidden");

  const swRomaIndependent = createSwitch(Boolean(tr.romanizeIndependent), (checked) => {
    savePatch({ romanizeIndependent: checked });
    romanizeCollapse.classList.toggle("is-hidden", !checked);
  });
  const rowRomaIndependent = createRow(
    "为音译指定独立模型端点",
    "默认关闭：音译复用上方翻译模型，并在同时需要翻译与音译时合并为单次 [行号|T]/[行号|R] 流式请求；开启后拆分为独立并行请求",
    swRomaIndependent.el
  );

  const romanizeEndpointForm = createEndpointForm({
    endpoint: tr.romanizeEndpoint,
    onChange: (nextEp) => {
      savePatch({ romanizeEndpoint: nextEp });
    },
  });
  romanizeCollapse.appendChild(romanizeEndpointForm.el);

  cardRomaEndpoint.el.appendChild(rowRomaIndependent.el);
  cardRomaEndpoint.el.appendChild(romanizeCollapse);
  el.appendChild(cardRomaEndpoint.el);

  // ── 卡片 4：3 套提示词切换编辑与只读格式约束 ───────────────────────────────
  const cardPrompts = createCard("提示词模板与锁定格式约束");

  const subTabsBar = document.createElement("div");
  subTabsBar.className = "lf-prompt-tabs";

  let activePromptKey = "translate";
  const subTabButtons = new Map();

  const promptEditor = createPromptEditor({
    label: PROMPT_SUBTABS[0].editorLabel,
    desc: PROMPT_SUBTABS[0].editorDesc,
    value: tr.translatePrompt || "",
    defaultText: DEFAULT_PROMPTS.translate,
    readonlyConstraint: FORMAT_CONSTRAINTS.translate,
    onSave: (val) => {
      const meta = PROMPT_SUBTABS.find((t) => t.key === activePromptKey);
      if (!meta) return;
      savePatch({ [meta.configField]: val });
    },
    onReset: () => {
      const meta = PROMPT_SUBTABS.find((t) => t.key === activePromptKey);
      if (!meta) return;
      savePatch({ [meta.configField]: "" });
    },
  });

  function selectPromptTab(key) {
    activePromptKey = key;
    const meta = PROMPT_SUBTABS.find((t) => t.key === key) || PROMPT_SUBTABS[0];
    subTabButtons.forEach((btn, k) => {
      btn.classList.toggle("active", k === meta.key);
    });
    const latestTr = (getConfig() || {}).translate || {};
    promptEditor.setContent({
      label: meta.editorLabel,
      desc: meta.editorDesc,
      value: latestTr[meta.configField] || "",
      defaultText: DEFAULT_PROMPTS[meta.key],
      readonlyConstraint: FORMAT_CONSTRAINTS[meta.key],
    });
  }

  for (let i = 0; i < PROMPT_SUBTABS.length; i++) {
    const item = PROMPT_SUBTABS[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-prompt-tab" + (item.key === activePromptKey ? " active" : "");
    btn.textContent = item.tabLabel;
    btn.addEventListener("click", () => selectPromptTab(item.key));
    subTabButtons.set(item.key, btn);
    subTabsBar.appendChild(btn);
  }

  cardPrompts.el.appendChild(subTabsBar);
  cardPrompts.el.appendChild(promptEditor.el);
  el.appendChild(cardPrompts.el);

  function refresh() {
    const latest = (getConfig() || {}).translate || {};
    swAutoTranslate.setChecked(latest.autoTranslate !== false);
    swAutoRomanize.setChecked(Boolean(latest.autoRomanize));
    swAttachAudio.setChecked(Boolean(latest.attachAudio));
    thresholdRange.setValue(latest.foreignLineThreshold ?? 2);
    granularitySelect.setValue(latest.streamGranularity || "line");
    syncGranularityNote(latest.streamGranularity || "line");
    translateEndpointForm.update(latest.endpoint);
    swRomaIndependent.setChecked(Boolean(latest.romanizeIndependent));
    romanizeCollapse.classList.toggle("is-hidden", !latest.romanizeIndependent);
    romanizeEndpointForm.update(latest.romanizeEndpoint);
    selectPromptTab(activePromptKey);
  }

  return {
    el,
    refresh,
  };
}
