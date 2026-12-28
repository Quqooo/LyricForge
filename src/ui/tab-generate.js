// Tab 1：「生成」设置页（方案 A 独立端点、自动生成开关、M3 占位开关、MP3 码率与提示词）

import { DEFAULT_PROMPTS, FORMAT_CONSTRAINTS } from "../llm/prompts.js";
import {
  createBadge,
  createCard,
  createEndpointForm,
  createGlassSelect,
  createPromptEditor,
  createRow,
  createSwitch,
} from "./components.js";

const BITRATE_OPTIONS = [
  { value: "32", label: "32 kbps（极省流量 · 单声道 16 kHz）" },
  { value: "40", label: "40 kbps（均衡推荐 · 单声道 16 kHz）" },
  { value: "48", label: "48 kbps（更高音质 · 单声道 16 kHz）" },
];

export function createGenerateTab({ getConfig, updateConfig, saveConfig }) {
  const el = document.createElement("div");
  el.className = "lf-tab-panel";

  function savePatch(genPatch) {
    const cur = getConfig() || {};
    updateConfig({
      generate: Object.assign({}, cur.generate || {}, genPatch),
    });
    saveConfig();
  }

  const cfg = getConfig() || {};
  const gen = cfg.generate || {};

  // ── 卡片 1：触发策略与音频编码 ─────────────────────────────────────────────
  const cardTrigger = createCard("歌词生成策略与音频编码");

  const swAuto = createSwitch(Boolean(gen.auto), (checked) => {
    savePatch({ auto: checked });
  });
  const rowAuto = createRow(
    "无歌词且非纯音乐时自动生成",
    "默认关闭；自动模式跳过纯音乐。顶部「生成歌词」按钮为手动强制生成，不忽略纯音乐",
    swAuto.el
  );

  const badgeM3 = createBadge("二期预留 · 暂未启用", "muted");
  const swVocalSep = createSwitch(false, null, { disabled: true });
  const rowVocalSep = createRow(
    "生成前使用 NVS 分离人声",
    "M3 阶段将接入 NeriPlayer NVS 本地人声分离 + Silero VAD + 本地 ASR，当前版本仅保留接口占位",
    swVocalSep.el,
    { badgeEl: badgeM3.el }
  );

  const bitrateSelect = createGlassSelect(
    BITRATE_OPTIONS,
    String(gen.audioBitrateKbps || 40),
    (val) => {
      savePatch({ audioBitrateKbps: Number(val) || 40 });
    },
    { width: "260px" }
  );
  const rowBitrate = createRow(
    "MP3 压缩档位",
    "Native 侧将本地/缓存音频解码为 16 kHz 单声道并静态编码为 MP3，直接注入请求体 {{AUDIO_BASE64}}",
    bitrateSelect.el
  );

  cardTrigger.el.appendChild(rowAuto.el);
  cardTrigger.el.appendChild(rowVocalSep.el);
  cardTrigger.el.appendChild(rowBitrate.el);
  el.appendChild(cardTrigger.el);

  // ── 卡片 2：生成模型独立端点（方案 A） ────────────────────────────────────
  const cardEndpoint = createCard("生成模型端点（方案 A · 独立配置）");
  const endpointForm = createEndpointForm({
    endpoint: gen.endpoint,
    onChange: (nextEp) => {
      savePatch({ endpoint: nextEp });
    },
  });
  const endpointNote = document.createElement("div");
  endpointNote.className = "lf-note";
  endpointNote.textContent =
    "不做模型白名单限制，直接发送原生音频请求；若接口拒绝音频输入将明确提示不支持。生成完成后将自动串联 NLA v3 无时间轴盲对齐与翻译/音译流水线。";

  cardEndpoint.el.appendChild(endpointForm.el);
  cardEndpoint.el.appendChild(endpointNote);
  el.appendChild(cardEndpoint.el);

  // ── 卡片 3：生成提示词 ─────────────────────────────────────────────────────
  const cardPrompt = createCard("生成提示词");
  const promptEditor = createPromptEditor({
    label: "自定义歌词生成提示词",
    desc: "可自由调整听写语言偏好、分句风格与时间戳要求；底部格式约束不可编辑",
    value: gen.prompt || "",
    defaultText: DEFAULT_PROMPTS.generate,
    readonlyConstraint: FORMAT_CONSTRAINTS.generate,
    onSave: (val) => {
      savePatch({ prompt: val });
    },
    onReset: () => {
      savePatch({ prompt: "" });
    },
  });
  const rowPrompt = createRow("", "", promptEditor.el, { stack: true });
  rowPrompt.labelEl.style.display = "none";
  cardPrompt.el.appendChild(rowPrompt.el);
  el.appendChild(cardPrompt.el);

  function refresh() {
    const latest = (getConfig() || {}).generate || {};
    swAuto.setChecked(Boolean(latest.auto));
    bitrateSelect.setValue(String(latest.audioBitrateKbps || 40));
    endpointForm.update(latest.endpoint);
    promptEditor.setContent({
      value: latest.prompt || "",
      defaultText: DEFAULT_PROMPTS.generate,
      readonlyConstraint: FORMAT_CONSTRAINTS.generate,
    });
  }

  return {
    el,
    refresh,
  };
}
