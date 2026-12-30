// Tab 2：「翻译」设置页（自动翻译/音译、附带音频、外语阈值、流式粒度、翻译/音译端点与 3 套提示词）

import { DEFAULT_PROMPTS, FORMAT_CONSTRAINTS } from "../llm/prompts.js";
import { AMLL_TRANSLATION_LANG_OPTIONS } from "../amll/index.js";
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
    editorDesc: "控制仅翻译时的目标语言与文风，可在提示词中自由指定语言",
  },
  {
    key: "romanize",
    configField: "romanizePrompt",
    tabLabel: "音译提示词",
    editorLabel: "仅音译提示词",
    editorDesc: "控制仅音译或使用独立模型时的注音风格与规则",
  },
  {
    key: "combined",
    configField: "combinedPrompt",
    tabLabel: "合并请求提示词",
    editorLabel: "翻译 + 音译合并提示词",
    editorDesc: "共用同一模型且同时需要翻译与音译时，单次请求一并生成",
  },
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
    "自动翻译外语歌词",
    "检测到外语歌曲且无官方译文时自动翻译（跳过纯音乐）；顶部「翻译」按钮可手动强制触发",
    swAutoTranslate.el
  );

  const swAutoRomanize = createSwitch(Boolean(tr.autoRomanize), (checked) => {
    savePatch({ autoRomanize: checked });
  });
  const rowAutoRomanize = createRow(
    "自动生成外语音译",
    "检测到外语歌曲且无官方音译时自动注音（跳过纯音乐）；顶部「音译」按钮可手动强制触发",
    swAutoRomanize.el
  );

  const AMLL_TRANS_PRIORITY_DESCS = {
    official: "官方优先：仅无官方译文时使用 AMLL 词库，未命中再回退大模型翻译",
    amll: "AMLL 优先：已有官方译文时也优先使用 AMLL 词库译文",
  };
  const AMLL_ROMAN_PRIORITY_DESCS = {
    official: "官方优先：仅无官方音译时使用 AMLL 词库，未命中再回退大模型音译",
    amll: "AMLL 优先：已有官方音译时也优先使用 AMLL 词库音译",
  };

  function createPrioritySeg(initVal, descs, onChange) {
    const group = document.createElement("div");
    group.className = "lf-seg-group";
    const btns = new Map();
    let rowRef = null;
    const sync = (val) => {
      const active = val === "amll" ? "amll" : "official";
      btns.forEach((btn, k) => btn.classList.toggle("active", k === active));
      if (rowRef) rowRef.setDesc(descs[active]);
    };
    for (const it of [
      { value: "official", label: "官方优先" },
      { value: "amll", label: "AMLL 优先" },
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lf-seg-btn";
      btn.textContent = it.label;
      btn.addEventListener("click", () => {
        onChange(it.value);
        sync(it.value);
      });
      btns.set(it.value, btn);
      group.appendChild(btn);
    }
    const activeInit = initVal === "amll" ? "amll" : "official";
    rowRef = createRow("官方与 AMLL 优先级", descs[activeInit], group);
    sync(activeInit);
    return { row: rowRef, sync };
  }

  const amllTransCollapse = document.createElement("div");
  amllTransCollapse.className = "lf-collapse" + (tr.useAmllTranslation ? "" : " is-hidden");

  const swUseAmllTrans = createSwitch(Boolean(tr.useAmllTranslation), (checked) => {
    savePatch({ useAmllTranslation: checked });
    amllTransCollapse.classList.toggle("is-hidden", !checked);
  });
  const rowUseAmllTrans = createRow(
    "译文使用 AMLL 词库",
    "从 AMLL 开源词库获取译文，命中目标语言直接采用并免去 LLM 请求，未命中自动回退",
    swUseAmllTrans.el
  );

  const transPrioritySeg = createPrioritySeg(
    tr.amllTranslationPriority || "official",
    AMLL_TRANS_PRIORITY_DESCS,
    (val) => savePatch({ amllTranslationPriority: val })
  );

  const amllLangSelect = createGlassSelect(
    AMLL_TRANSLATION_LANG_OPTIONS,
    tr.amllTranslationLang || "zh-CN",
    (val) => {
      savePatch({ amllTranslationLang: val });
    }
  );
  const rowAmllLang = createRow(
    "AMLL 译文语言",
    "从 AMLL TTML 词库中优先匹配指定语言的译文；若词库无该语言则回退至大模型翻译",
    amllLangSelect.el
  );
  amllTransCollapse.appendChild(transPrioritySeg.row.el);
  amllTransCollapse.appendChild(rowAmllLang.el);

  const amllRomanCollapse = document.createElement("div");
  amllRomanCollapse.className = "lf-collapse" + (tr.useAmllRomanization ? "" : " is-hidden");

  const swUseAmllRoman = createSwitch(Boolean(tr.useAmllRomanization), (checked) => {
    savePatch({ useAmllRomanization: checked });
    amllRomanCollapse.classList.toggle("is-hidden", !checked);
  });
  const rowUseAmllRoman = createRow(
    "音译使用 AMLL 词库",
    "从 AMLL 开源词库获取罗马音 / 音译，命中直接采用并免去 LLM 请求，未命中自动回退",
    swUseAmllRoman.el
  );

  const romanPrioritySeg = createPrioritySeg(
    tr.amllRomanizationPriority || "official",
    AMLL_ROMAN_PRIORITY_DESCS,
    (val) => savePatch({ amllRomanizationPriority: val })
  );
  amllRomanCollapse.appendChild(romanPrioritySeg.row.el);

  const swAttachAudio = createSwitch(Boolean(tr.attachAudio), (checked) => {
    savePatch({ attachAudio: checked });
  });
  const rowAttachAudio = createRow(
    "附带音频辅助理解",
    "请求时附带压缩音频辅助把握语境；不支持音频输入的模型会自动回退为纯文本",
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
    "外语判定最少句数",
    "歌词中至少包含设定句数的非中文内容时才触发自动任务（自动排除空行与作词作曲等元信息），默认 2 句",
    thresholdRange.el
  );

  cardStrategy.el.appendChild(rowAutoTranslate.el);
  cardStrategy.el.appendChild(rowAutoRomanize.el);
  cardStrategy.el.appendChild(rowUseAmllTrans.el);
  cardStrategy.el.appendChild(amllTransCollapse);
  cardStrategy.el.appendChild(rowUseAmllRoman.el);
  cardStrategy.el.appendChild(amllRomanCollapse);
  cardStrategy.el.appendChild(rowAttachAudio.el);
  cardStrategy.el.appendChild(rowThreshold.el);
  el.appendChild(cardStrategy.el);

  // ── 卡片 2：翻译模型接口 ───────────────────────────────────────────────────
  const cardEndpoint = createCard("翻译模型接口");
  const translateEndpointForm = createEndpointForm({
    endpoint: tr.endpoint,
    onChange: (nextEp) => {
      savePatch({ endpoint: nextEp });
    },
  });
  cardEndpoint.el.appendChild(translateEndpointForm.el);
  el.appendChild(cardEndpoint.el);

  // ── 卡片 3：音译模型接口 ───────────────────────────────────────────────────
  const cardRomaEndpoint = createCard("音译模型接口");

  const romanizeCollapse = document.createElement("div");
  romanizeCollapse.className = "lf-collapse" + (tr.romanizeIndependent ? "" : " is-hidden");

  const swRomaIndependent = createSwitch(Boolean(tr.romanizeIndependent), (checked) => {
    savePatch({ romanizeIndependent: checked });
    romanizeCollapse.classList.toggle("is-hidden", !checked);
  });
  const rowRomaIndependent = createRow(
    "使用独立音译模型",
    "默认关闭：复用上方翻译模型并合并单次请求；开启后可使用独立接口并行处理音译",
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

  // ── 卡片 4：提示词模板 ─────────────────────────────────────────────────────
  const cardPrompts = createCard("提示词模板");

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
    swUseAmllTrans.setChecked(Boolean(latest.useAmllTranslation));
    amllTransCollapse.classList.toggle("is-hidden", !latest.useAmllTranslation);
    transPrioritySeg.sync(latest.amllTranslationPriority || "official");
    amllLangSelect.setValue(latest.amllTranslationLang || "zh-CN");
    swUseAmllRoman.setChecked(Boolean(latest.useAmllRomanization));
    amllRomanCollapse.classList.toggle("is-hidden", !latest.useAmllRomanization);
    romanPrioritySeg.sync(latest.amllRomanizationPriority || "official");
    swAttachAudio.setChecked(Boolean(latest.attachAudio));
    thresholdRange.setValue(latest.foreignLineThreshold ?? 2);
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
