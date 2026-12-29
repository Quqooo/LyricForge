// Tab 1：「生成」设置页（路线切换、NVS 前处理、原生音频LLM / 本地ASR / 云端ASR 配置、模型按需下载与状态管理）

import { DEFAULT_PROMPTS, FORMAT_CONSTRAINTS } from "../llm/prompts.js";
import { CLOUD_ASR_DEFAULTS } from "../llm/cloud-asr.js";
import {
  createBadge,
  createButton,
  createCard,
  createEndpointForm,
  createGlassSelect,
  createPromptEditor,
  createRange,
  createRow,
  createSecretInput,
  createSwitch,
  createTextInput,
} from "./components.js";

const CLOUD_ASR_PROTOCOL_OPTIONS = [
  { value: "openai-audio", label: "OpenAI 兼容 (/audio/transcriptions)" },
  { value: "deepgram", label: "Deepgram (/v1/listen)" },
  { value: "elevenlabs", label: "ElevenLabs Scribe (/v1/speech-to-text)" },
];

const CLOUD_ASR_LANG_OPTIONS = [
  { value: "auto", label: "auto · 自动识别语种" },
  { value: "zh", label: "zh · 中文" },
  { value: "en", label: "en · 英语" },
  { value: "ja", label: "ja · 日语" },
  { value: "ko", label: "ko · 韩语" },
];

const BITRATE_OPTIONS = [
  { value: "32", label: "32 kbps（极省流量 · 单声道 16 kHz）" },
  { value: "40", label: "40 kbps（均衡推荐 · 单声道 16 kHz）" },
  { value: "48", label: "48 kbps（更高音质 · 单声道 16 kHz）" },
];

const NVS_MODEL_OPTIONS = [
  { value: "nvs-m-v1", label: "NVS-M v1（标准档 · ~25.4 MB）" },
  { value: "nvs-p-v5", label: "NVS-P v5（极致档 · SDR 10.90 dB · ~200.6 MB）" },
];

const LOCAL_ASR_MODEL_OPTIONS = [
  { value: "sense_voice", label: "SenseVoice-small INT8（与对齐共享 · ~228 MB）" },
  { value: "qwen3_asr", label: "Qwen3-ASR-0.6B INT8（多语 LLM-ASR · ~987 MB）" },
];

const LOCAL_ASR_LANG_OPTIONS = [
  { value: "auto", label: "auto · 自动识别语种" },
  { value: "zh", label: "zh · 中文（普通话）" },
  { value: "yue", label: "yue · 粤语" },
  { value: "en", label: "en · 英语" },
  { value: "ja", label: "ja · 日语" },
  { value: "ko", label: "ko · 韩语" },
];

const FALLBACK_PROFILES = {
  nvs_m_v1: {
    id: "nvs_m_v1",
    title: "NVS-M v1（标准档 · ~25.4 MB）",
    desc: "NeriPlayer STFT 复数掩码人声分离（26,636,672 B，~25.4 MB）",
    subdir: "nvs",
    defaultMirror: "github",
    mirrors: {
      github: { label: "GitHub 官方" },
      ghproxy: { label: "GH-Proxy 国内镜像" },
    },
  },
  nvs_p_v5: {
    id: "nvs_p_v5",
    title: "NVS-P v5（极致档 · SDR 10.90 dB · ~200.6 MB）",
    desc: "NeriPlayer 高精度 F16 GGUF 人声分离（210,359,392 B，~200.6 MB）",
    subdir: "nvs",
    defaultMirror: "github",
    mirrors: {
      github: { label: "GitHub 官方" },
      ghproxy: { label: "GH-Proxy 国内镜像" },
    },
  },
  silero_vad: {
    id: "silero_vad",
    title: "Silero VAD v5（语音端点检测 · ~2.2 MB）",
    desc: "切除纯前奏/间奏并切分人声句段，抑制本地 ASR 幻觉（~2.2 MB）",
    subdir: "silero-vad",
    defaultMirror: "ghproxy",
    mirrors: {
      github: { label: "GitHub 官方" },
      ghproxy: { label: "GH-Proxy 国内镜像（推荐）" },
    },
  },
  sense_voice: {
    id: "sense_voice",
    title: "SenseVoice-small INT8（通用多语 · ~228 MB）",
    desc: "与「对齐」分页共享模型目录（sense-voice-small），支持中/粤/英/日/韩",
    subdir: "sense-voice-small",
    defaultMirror: "hf_mirror",
    mirrors: {
      hf_mirror: { label: "HF-Mirror 国内镜像（推荐）" },
      huggingface: { label: "HuggingFace 官方" },
    },
  },
  qwen3_asr: {
    id: "qwen3_asr",
    title: "Qwen3-ASR-0.6B INT8（多语 LLM-ASR · ~987 MB）",
    desc: "16 kHz 多语高精度离线识别（conv_frontend + encoder + decoder + BPE）",
    subdir: "qwen3-asr-0.6b",
    defaultMirror: "hf_mirror",
    mirrors: {
      hf_mirror: { label: "HF-Mirror 国内镜像（推荐）" },
      huggingface: { label: "HuggingFace 官方" },
    },
  },
};

function normalizeNvsModel(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "nvs-p-v5" || s === "nvs_p_v5" || s === "nvs-p-v1" || s === "nvs_p_v1") {
    return "nvs-p-v5";
  }
  return "nvs-m-v1";
}

function nvsModelToProfileId(nvsModel) {
  return normalizeNvsModel(nvsModel) === "nvs-p-v5" ? "nvs_p_v5" : "nvs_m_v1";
}

function formatMB(bytes) {
  return `${((Number(bytes) || 0) / 1048576).toFixed(1)} MB`;
}

export function createGenerateTab({
  getConfig,
  updateConfig,
  saveConfig,
  models,
  nativeBridge,
  events,
} = {}) {
  const el = document.createElement("div");
  el.className = "lf-tab-panel";

  function emitConfigChanged(next) {
    if (events && typeof events.emit === "function") {
      events.emit("config-changed", next);
    }
  }

  function savePatch(genPatch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next =
      updateConfig?.({
        generate: Object.assign({}, cur.generate || {}, genPatch),
      }) ||
      Object.assign({}, cur, { generate: Object.assign({}, cur.generate || {}, genPatch) });
    saveConfig?.();
    emitConfigChanged(next);
    return next;
  }

  function saveAlignMirrorPatch(svMirror) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const next =
      updateConfig?.({
        align: Object.assign({}, cur.align || {}, { svMirror }),
      }) ||
      Object.assign({}, cur, { align: Object.assign({}, cur.align || {}, { svMirror }) });
    saveConfig?.();
    emitConfigChanged(next);
    return next;
  }

  function resolveProfileMeta(profileId) {
    const fromModels =
      (typeof models?.getProfileById === "function" && models.getProfileById(profileId)) ||
      models?.MODEL_PROFILES?.[profileId] ||
      null;
    const fb = FALLBACK_PROFILES[profileId] || FALLBACK_PROFILES.nvs_m_v1;
    if (!fromModels) return fb;
    return Object.assign({}, fb, fromModels, {
      mirrors:
        fromModels.mirrors && Object.keys(fromModels.mirrors).length > 0
          ? fromModels.mirrors
          : fb.mirrors,
    });
  }

  function resolveModelDir(profileId) {
    if (typeof models?.getModelDirForProfile === "function") {
      const d = models.getModelDirForProfile(profileId);
      if (d) return d;
    }
    const meta = resolveProfileMeta(profileId);
    return meta?.subdir ? `.\\LyricForge\\models\\${meta.subdir}` : "";
  }

  function resolveMirrorKey(profileId, cfgObj) {
    if (typeof models?.getMirrorKeyForProfile === "function") {
      const k = models.getMirrorKeyForProfile(profileId, cfgObj);
      if (k) return k;
    }
    const meta = resolveProfileMeta(profileId);
    const genCfg = cfgObj?.generate || {};
    let key = "";
    if (profileId === "nvs_m_v1" || profileId === "nvs_p_v5") key = genCfg.nvsMirror;
    else if (profileId === "silero_vad") key = genCfg.vadMirror;
    else if (profileId === "sense_voice") key = cfgObj?.align?.svMirror;
    else if (profileId === "qwen3_asr") key = genCfg.qwenAsrMirror;
    return meta.mirrors && meta.mirrors[key] ? key : meta.defaultMirror;
  }

  function getMirrorOptions(profileId) {
    const meta = resolveProfileMeta(profileId);
    const mirrors = meta.mirrors || {};
    return Object.keys(mirrors).map((k) => ({
      value: k,
      label: mirrors[k]?.label || k,
    }));
  }

  const cfg = (typeof getConfig === "function" ? getConfig() : null) || {};
  const gen = cfg.generate || {};
  const initRoute =
    gen.route === "local_asr"
      ? "local_asr"
      : gen.route === "cloud_asr"
        ? "cloud_asr"
        : "cloud_audio";
  const initNvsModel = normalizeNvsModel(gen.nvsModel);
  const initLocalAsrModel = gen.localAsrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
  const initCloudAsr = Object.assign(
    {
      protocol: "openai-audio",
      baseUrl: CLOUD_ASR_DEFAULTS["openai-audio"].baseUrl,
      apiKey: "",
      model: CLOUD_ASR_DEFAULTS["openai-audio"].model,
      language: "auto",
      prompt: "",
    },
    gen.cloudAsr || {}
  );

  // ── 卡片 1：生成路线与前处理策略 ───────────────────────────────────────────
  const cardStrategy = createCard("歌词生成路线与前处理策略");

  const segGroup = document.createElement("div");
  segGroup.className = "lf-seg-group";

  const btnRouteCloud = document.createElement("button");
  btnRouteCloud.type = "button";
  btnRouteCloud.className = "lf-seg-btn" + (initRoute === "cloud_audio" ? " active" : "");
  btnRouteCloud.textContent = "原生音频LLM";

  const btnRouteLocal = document.createElement("button");
  btnRouteLocal.type = "button";
  btnRouteLocal.className = "lf-seg-btn" + (initRoute === "local_asr" ? " active" : "");
  btnRouteLocal.textContent = "本地ASR";

  const btnRouteCloudAsr = document.createElement("button");
  btnRouteCloudAsr.type = "button";
  btnRouteCloudAsr.className = "lf-seg-btn" + (initRoute === "cloud_asr" ? " active" : "");
  btnRouteCloudAsr.textContent = "云端ASR";

  segGroup.appendChild(btnRouteCloud);
  segGroup.appendChild(btnRouteLocal);
  segGroup.appendChild(btnRouteCloudAsr);

  function applyRouteVisibility(route) {
    const isCloudAudio = route === "cloud_audio";
    const isLocal = route === "local_asr";
    const isCloudAsr = route === "cloud_asr";
    btnRouteCloud.classList.toggle("active", isCloudAudio);
    btnRouteLocal.classList.toggle("active", isLocal);
    btnRouteCloudAsr.classList.toggle("active", isCloudAsr);
    cardCloud.el.classList.toggle("is-hidden", !isCloudAudio);
    cardPrompt.el.classList.toggle("is-hidden", !isCloudAudio);
    cardLocalAsr.el.classList.toggle("is-hidden", !isLocal);
    cardCloudAsr.el.classList.toggle("is-hidden", !isCloudAsr);
    cardAsrPolish.el.classList.toggle("is-hidden", isCloudAudio);
  }

  btnRouteCloud.addEventListener("click", () => {
    savePatch({ route: "cloud_audio" });
    applyRouteVisibility("cloud_audio");
  });
  btnRouteLocal.addEventListener("click", () => {
    savePatch({ route: "local_asr" });
    applyRouteVisibility("local_asr");
  });
  btnRouteCloudAsr.addEventListener("click", () => {
    savePatch({ route: "cloud_asr" });
    applyRouteVisibility("cloud_asr");
  });

  const rowRoute = createRow(
    "歌词生成路线",
    "原生音频LLM：大模型直听音频听写；本地ASR：全程离线转写；云端ASR：调用外部语音转写接口（ASR 路线自动衔接 NLA v3 盲对齐）",
    segGroup
  );

  const swAuto = createSwitch(Boolean(gen.auto), (checked) => {
    savePatch({ auto: checked });
  });
  const rowAuto = createRow(
    "无歌词且非纯音乐时自动生成",
    "默认关闭；自动模式跳过纯音乐。顶部「生成歌词」按钮为手动强制生成，不忽略纯音乐",
    swAuto.el
  );

  const badgeNvs = createBadge(
    gen.useVocalSep ? "NVS 已启用" : "三路线可用",
    gen.useVocalSep ? "ok" : "muted"
  );
  const swVocalSep = createSwitch(Boolean(gen.useVocalSep), (checked) => {
    savePatch({ useVocalSep: checked });
    badgeNvs.set(checked ? "NVS 已启用" : "三路线可用", checked ? "ok" : "muted");
  });
  const rowVocalSep = createRow(
    "生成前使用 NVS 分离人声",
    "作用于原生音频LLM、本地ASR 与云端ASR（编码/转写前去伴奏），开启后需在下方下载对应 NVS 模型",
    swVocalSep.el,
    { badgeEl: badgeNvs.el }
  );

  const nvsModelSelect = createGlassSelect(
    NVS_MODEL_OPTIONS,
    initNvsModel,
    (val) => {
      const normalized = normalizeNvsModel(val);
      const nextCfg = savePatch({ nvsModel: normalized });
      nativeBridge?.syncNativeConfig?.(nextCfg);
      slotNvs.setProfile(nvsModelToProfileId(normalized));
      refreshStatus();
    },
    { width: "260px" }
  );
  const rowNvsModel = createRow(
    "NVS 人声分离档位",
    "标准档 nvs-m-v1（~25.4 MB，速度快）或极致档 nvs-p-v5（~200.6 MB，SDR 10.90 dB）；兼容别名 nvs-p-v1",
    nvsModelSelect.el
  );

  cardStrategy.el.appendChild(rowRoute.el);
  cardStrategy.el.appendChild(rowAuto.el);
  cardStrategy.el.appendChild(rowVocalSep.el);
  cardStrategy.el.appendChild(rowNvsModel.el);
  el.appendChild(cardStrategy.el);

  // ── 卡片 2A：云端原生音频 LLM 端点与 MP3 编码 ──────────────────────────────
  const cardCloud = createCard("云端原生音频端点与编码（方案 A）");

  const bitrateSelect = createGlassSelect(
    BITRATE_OPTIONS,
    String(gen.audioBitrateKbps || 40),
    (val) => {
      const bps = Number(val) || 40;
      savePatch({ audioBitrateKbps: bps });
      cloudAsrBitrateSelect.setValue(String(bps));
    },
    { width: "260px" }
  );
  const rowBitrate = createRow(
    "MP3 压缩档位",
    "Native 侧解码为 16 kHz 单声道并静态编码为 MP3，注入请求体 {{AUDIO_BASE64}}（开启 NVS 时先分离人声）",
    bitrateSelect.el
  );

  const endpointForm = createEndpointForm({
    endpoint: gen.endpoint,
    onChange: (nextEp) => {
      savePatch({ endpoint: nextEp });
    },
  });
  const endpointNote = document.createElement("div");
  endpointNote.className = "lf-note";
  endpointNote.textContent =
    "不做模型白名单限制，直接发送原生音频请求；若接口拒绝音频输入将明确提示不支持。生成完成后自动串联 NLA v3 无时间轴盲对齐与翻译/音译流水线。";

  cardCloud.el.appendChild(rowBitrate.el);
  cardCloud.el.appendChild(endpointForm.el);
  cardCloud.el.appendChild(endpointNote);
  el.appendChild(cardCloud.el);

  // ── 卡片 2A-Prompt：云端生成提示词 ─────────────────────────────────────────
  const cardPrompt = createCard("云端生成提示词");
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

  // ── 卡片 2B：本地ASR 参数 ──────────────────────────────────────────────────
  const cardLocalAsr = createCard("本地ASR 与 Silero VAD 参数");

  const localAsrModelSelect = createGlassSelect(
    LOCAL_ASR_MODEL_OPTIONS,
    initLocalAsrModel,
    (val) => {
      const modelVal = val === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
      savePatch({ localAsrModel: modelVal });
      slotLocalAsr.setProfile(modelVal);
      refreshStatus();
    },
    { width: "260px" }
  );
  const rowLocalAsrModel = createRow(
    "本地 ASR 识别模型",
    "SenseVoice-small 与对齐共享模型（~228 MB）；Qwen3-ASR-0.6B 为拆分子模型 LLM-ASR（~987 MB）",
    localAsrModelSelect.el
  );

  const localAsrLangSelect = createGlassSelect(
    LOCAL_ASR_LANG_OPTIONS,
    gen.localAsrLang || "auto",
    (val) => {
      savePatch({ localAsrLang: val });
    },
    { width: "260px" }
  );
  const rowLocalAsrLang = createRow(
    "识别语言提示",
    "auto 自动识别语种，或显式指定 zh / yue / en / ja / ko 提升特定语种准确率",
    localAsrLangSelect.el
  );

  const initThreshold = Number.isFinite(Number(gen.vadThreshold))
    ? Math.min(0.9, Math.max(0.1, Number(gen.vadThreshold)))
    : 0.45;
  const vadThresholdRange = createRange(
    0.1,
    0.9,
    0.05,
    initThreshold,
    (v) => v.toFixed(2),
    (val) => {
      const clamped = Math.min(0.9, Math.max(0.1, Number(val) || 0.45));
      const nextCfg = savePatch({ vadThreshold: clamped });
      nativeBridge?.syncNativeConfig?.(nextCfg);
    }
  );
  const rowVadThreshold = createRow(
    "Silero VAD 人声判定阈值",
    "过滤纯前奏/间奏避免 ASR 幻觉，默认 0.45（越低越敏感，越高越严格）",
    vadThresholdRange.el
  );

  const localAsrNote = document.createElement("div");
  localAsrNote.className = "lf-note";
  localAsrNote.textContent =
    "闭环流水线：44.1/48 kHz 立体声解码 →（可选 NVS 人声分离）→ 16 kHz 单声道 + Silero VAD 切句 → 本地 ASR 转写 + 标点/气口均衡分句 →（可选文本 LLM 润色纠错）→ NLA v3 无时间轴盲对齐（20 ms 逐字）→（可选流式翻译/音译）→ v2 分片缓存。";

  cardLocalAsr.el.appendChild(rowLocalAsrModel.el);
  cardLocalAsr.el.appendChild(rowLocalAsrLang.el);
  cardLocalAsr.el.appendChild(rowVadThreshold.el);
  cardLocalAsr.el.appendChild(localAsrNote);
  el.appendChild(cardLocalAsr.el);

  // ── 卡片 2C：云端ASR 端点与协议配置 ────────────────────────────────────────
  const cardCloudAsr = createCard("云端ASR 接口与编码配置");

  function saveCloudAsrPatch(patch) {
    const cur = (typeof getConfig === "function" ? getConfig() : null) || {};
    const curAsr = (cur.generate && cur.generate.cloudAsr) || initCloudAsr;
    return savePatch({ cloudAsr: Object.assign({}, curAsr, patch) });
  }

  const cloudAsrBitrateSelect = createGlassSelect(
    BITRATE_OPTIONS,
    String(gen.audioBitrateKbps || 40),
    (val) => {
      const bps = Number(val) || 40;
      savePatch({ audioBitrateKbps: bps });
      bitrateSelect.setValue(String(bps));
    },
    { width: "260px" }
  );
  const rowCloudAsrBitrate = createRow(
    "MP3 压缩档位",
    "Native 侧解码为 16 kHz 单声道并静态编码为 MP3 后直传云端 ASR（开启 NVS 时先分离人声并复用缓存）",
    cloudAsrBitrateSelect.el
  );

  const cloudAsrProtoSelect = createGlassSelect(
    CLOUD_ASR_PROTOCOL_OPTIONS,
    initCloudAsr.protocol || "openai-audio",
    (val) => {
      const curCfg = (getConfig?.() || {}).generate?.cloudAsr || initCloudAsr;
      const prevDef = CLOUD_ASR_DEFAULTS[curCfg.protocol] || CLOUD_ASR_DEFAULTS["openai-audio"];
      const nextDef = CLOUD_ASR_DEFAULTS[val] || CLOUD_ASR_DEFAULTS["openai-audio"];
      const patch = { protocol: val };
      if (!curCfg.baseUrl || curCfg.baseUrl === prevDef.baseUrl) {
        patch.baseUrl = nextDef.baseUrl;
        cloudAsrUrlInput.setValue(nextDef.baseUrl);
      }
      if (!curCfg.model || curCfg.model === prevDef.model) {
        patch.model = nextDef.model;
        cloudAsrModelInput.setValue(nextDef.model);
      }
      saveCloudAsrPatch(patch);
      rowCloudAsrPrompt.el.classList.toggle("is-hidden", val !== "openai-audio");
    },
    { width: "280px" }
  );
  const rowCloudAsrProto = createRow(
    "云端 ASR 协议",
    "OpenAI 兼容通吃 OpenAI / Groq / 硅基流动 / 中转站与自建 Whisper；Deepgram / ElevenLabs 走官方原生 REST",
    cloudAsrProtoSelect.el
  );

  const cloudAsrUrlInput = createTextInput({
    value: initCloudAsr.baseUrl,
    placeholder: "https://api.openai.com/v1",
    width: "280px",
    onCommit: (val) => saveCloudAsrPatch({ baseUrl: val.trim() }),
  });
  const rowCloudAsrUrl = createRow(
    "API Base URL",
    "OpenAI 兼容自动拼接 /audio/transcriptions；Deepgram 拼接 /v1/listen；ElevenLabs 拼接 /v1/speech-to-text",
    cloudAsrUrlInput.el
  );

  const cloudAsrKeyInput = createSecretInput({
    value: initCloudAsr.apiKey,
    placeholder: "API Key（本地回环服务可留空）",
    width: "280px",
    onCommit: (val) => saveCloudAsrPatch({ apiKey: val.trim() }),
  });
  const rowCloudAsrKey = createRow(
    "API Key",
    "OpenAI 使用 Bearer 鉴权，Deepgram 使用 Token 鉴权，ElevenLabs 使用 xi-api-key 请求头",
    cloudAsrKeyInput.el
  );

  const cloudAsrModelInput = createTextInput({
    value: initCloudAsr.model,
    placeholder: "whisper-1 / whisper-large-v3-turbo / nova-3 / scribe_v1",
    width: "280px",
    onCommit: (val) => saveCloudAsrPatch({ model: val.trim() }),
  });
  const rowCloudAsrModel = createRow(
    "识别模型名",
    "如 whisper-1、gpt-4o-transcribe、whisper-large-v3-turbo、FunAudioLLM/SenseVoiceSmall、nova-3、scribe_v1",
    cloudAsrModelInput.el
  );

  const cloudAsrLangSelect = createGlassSelect(
    CLOUD_ASR_LANG_OPTIONS,
    initCloudAsr.language || "auto",
    (val) => saveCloudAsrPatch({ language: val }),
    { width: "260px" }
  );
  const rowCloudAsrLang = createRow(
    "识别语言提示",
    "auto 自动检测语种，或显式指定主语种代码",
    cloudAsrLangSelect.el
  );

  const cloudAsrPromptInput = createTextInput({
    value: initCloudAsr.prompt || "",
    placeholder: "可选，如常见专有名词或风格提示",
    width: "280px",
    onCommit: (val) => saveCloudAsrPatch({ prompt: val }),
  });
  const rowCloudAsrPrompt = createRow(
    "上下文提示词（可选）",
    "仅 OpenAI 兼容协议生效，可用于引导简繁体、专有名词或减少空段幻觉",
    cloudAsrPromptInput.el
  );
  rowCloudAsrPrompt.el.classList.toggle("is-hidden", (initCloudAsr.protocol || "openai-audio") !== "openai-audio");

  const cloudAsrNote = document.createElement("div");
  cloudAsrNote.className = "lf-note";
  cloudAsrNote.textContent =
    "闭环流水线：解码 →（可选 NVS 人声分离）→ 16 kHz 单声道 MP3 上传云端 ASR → 标点/气口均衡分句 →（可选文本 LLM 润色）→ NLA v3 无时间轴盲对齐（20 ms 逐字）→（可选流式翻译/音译）→ v2 缓存。";

  cardCloudAsr.el.appendChild(rowCloudAsrBitrate.el);
  cardCloudAsr.el.appendChild(rowCloudAsrProto.el);
  cardCloudAsr.el.appendChild(rowCloudAsrUrl.el);
  cardCloudAsr.el.appendChild(rowCloudAsrKey.el);
  cardCloudAsr.el.appendChild(rowCloudAsrModel.el);
  cardCloudAsr.el.appendChild(rowCloudAsrLang.el);
  cardCloudAsr.el.appendChild(rowCloudAsrPrompt.el);
  cardCloudAsr.el.appendChild(cloudAsrNote);
  el.appendChild(cardCloudAsr.el);

  // ── 卡片 2D：ASR 后处理文本 LLM 润色（本地ASR 与云端ASR 共用） ───────────────
  const cardAsrPolish = createCard("ASR 文本后处理润色（本地ASR / 云端ASR 共用）");

  const badgePolish = createBadge(
    gen.localAsrPolish ? "LLM 润色已启用" : "仅规则分句",
    gen.localAsrPolish ? "ok" : "muted"
  );
  const swLocalPolish = createSwitch(Boolean(gen.localAsrPolish), (checked) => {
    savePatch({ localAsrPolish: checked });
    badgePolish.set(checked ? "LLM 润色已启用" : "仅规则分句", checked ? "ok" : "muted");
    rowPolishPrompt.el.classList.toggle("is-hidden", !checked);
  });
  const rowLocalPolish = createRow(
    "识别后使用文本 LLM 润色分行与纠错",
    "复用「翻译」分页已配置的文本 LLM（无需额外配置接口），在 NLA v3 对齐前按演唱节奏断行并修正明显同音错字；若接口未配置或失败将自动回退规则分句",
    swLocalPolish.el,
    { badgeEl: badgePolish.el }
  );

  const polishPromptEditor = createPromptEditor({
    label: "自定义润色分行提示词",
    desc: "可微调断行长度偏好与错字纠偏力度；底部输出格式约束不可编辑",
    value: gen.polishPrompt || "",
    defaultText: DEFAULT_PROMPTS.polish,
    readonlyConstraint: FORMAT_CONSTRAINTS.polish,
    onSave: (val) => {
      savePatch({ polishPrompt: val });
    },
    onReset: () => {
      savePatch({ polishPrompt: "" });
    },
  });
  const rowPolishPrompt = createRow("", "", polishPromptEditor.el, { stack: true });
  rowPolishPrompt.labelEl.style.display = "none";
  rowPolishPrompt.el.classList.toggle("is-hidden", !gen.localAsrPolish);

  cardAsrPolish.el.appendChild(rowLocalPolish.el);
  cardAsrPolish.el.appendChild(rowPolishPrompt.el);
  el.appendChild(cardAsrPolish.el);

  // ── 卡片 3：生成与前处理模型按需下载与状态管理（NVS 对双路线保持可见） ──────
  const cardModels = createCard("生成与前处理模型按需下载与状态管理");

  function createModelSlot({ slotTitle, initialProfileId, onMirrorChange }) {
    let profileId = initialProfileId;
    let actionHint = "";

    const wrap = document.createElement("div");
    wrap.className = "lf-model-slot";

    const head = document.createElement("div");
    head.className = "lf-model-slot-head";

    const info = document.createElement("div");
    info.className = "lf-label";
    const strong = document.createElement("strong");
    const small = document.createElement("small");
    info.appendChild(strong);
    info.appendChild(small);

    const badge = createBadge("检测中...", "muted");
    head.appendChild(info);
    head.appendChild(badge.el);

    const controls = document.createElement("div");
    controls.className = "lf-model-slot-controls";

    const mirrorSelect = createGlassSelect(
      getMirrorOptions(profileId),
      resolveMirrorKey(profileId, getConfig?.()),
      (val) => {
        if (typeof onMirrorChange === "function") {
          onMirrorChange(profileId, val);
        }
      },
      { width: "220px" }
    );

    const actions = document.createElement("div");
    actions.className = "lf-actions";

    const btnDownload = createButton(
      "下载模型",
      () => {
        actionHint = "";
        if (!nativeBridge?.checkNativeAvailable?.()) {
          actionHint = "原生模块尚未加载，请先重启网易云加载 lyricforge_native.dll。";
          refreshStatus();
          return;
        }
        const latestCfg = getConfig?.() || {};
        nativeBridge?.syncNativeConfig?.(latestCfg);
        let ok = false;
        if (typeof models?.startProfileDownload === "function") {
          ok = models.startProfileDownload(profileId, latestCfg);
        } else if (nativeBridge?.nativeCallJson) {
          const res = nativeBridge.nativeCallJson("lyricforge.download_start", [
            JSON.stringify({ tag: profileId, files: [] }),
          ]);
          ok = Boolean(res && res.ok);
        }
        if (!ok) {
          actionHint = "启动下载失败（可能已有另一模型正在下载中），请稍后重试。";
        }
        refreshStatus();
      },
      { variant: "primary", small: true }
    );

    const btnCancel = createButton(
      "取消",
      () => {
        nativeBridge?.nativeCall?.("lyricforge.download_cancel");
        refreshStatus();
      },
      { small: true }
    );
    btnCancel.style.display = "none";

    const btnUnload = createButton(
      "卸载内存",
      () => {
        nativeBridge?.nativeCall?.("lyricforge.unload");
        setTimeout(refreshStatus, 180);
      },
      { small: true }
    );

    const btnDelete = createButton(
      "删除模型",
      () => {
        const latestCfg = getConfig?.() || {};
        if (typeof models?.deleteProfileFiles === "function") {
          models.deleteProfileFiles(profileId, latestCfg);
        } else {
          nativeBridge?.nativeCall?.("lyricforge.unload");
        }
        setTimeout(refreshStatus, 180);
      },
      { variant: "danger", small: true }
    );

    actions.appendChild(btnDownload);
    actions.appendChild(btnCancel);
    actions.appendChild(btnUnload);
    actions.appendChild(btnDelete);

    controls.appendChild(mirrorSelect.el);
    controls.appendChild(actions);

    const dirLine = document.createElement("div");
    dirLine.className = "lf-status-line";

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

    const statusLine = document.createElement("div");
    statusLine.className = "lf-status-line";

    wrap.appendChild(head);
    wrap.appendChild(controls);
    wrap.appendChild(dirLine);
    wrap.appendChild(progressWrap);
    wrap.appendChild(statusLine);

    function syncProfileMetadata() {
      const meta = resolveProfileMeta(profileId);
      strong.textContent = `${slotTitle} · ${meta.title || profileId}`;
      small.textContent = meta.desc || "";
      dirLine.textContent = `存储目录：${resolveModelDir(profileId)}`;
      mirrorSelect.setOptions(
        getMirrorOptions(profileId),
        resolveMirrorKey(profileId, getConfig?.())
      );
    }

    function setProfile(nextProfileId) {
      if (nextProfileId && nextProfileId !== profileId) {
        profileId = nextProfileId;
        actionHint = "";
      }
      syncProfileMetadata();
    }

    function updateStatus(nativeOk, st) {
      if (!nativeOk) {
        badge.set("需重启加载原生 DLL", "warn");
        btnDownload.disabled = true;
        btnUnload.disabled = true;
        btnDelete.disabled = true;
        btnCancel.style.display = "none";
        progressWrap.classList.remove("show");
        statusLine.textContent = actionHint || "原生模块未加载，请重启网易云客户端生效。";
        return;
      }

      const dl = (st && st.download) || {};
      const dlTag = String(dl.tag || "");
      const isThisDownloading = Boolean(dl.active && dlTag === profileId);
      const isOtherDownloading = Boolean(dl.active && !isThisDownloading);

      const modelInfo = st && st.models && st.models[profileId];
      let ready = false;
      let loaded = false;
      if (modelInfo) {
        ready = Boolean(modelInfo.ready);
        loaded = Boolean(modelInfo.loaded);
      } else if (profileId === "sense_voice" && st && st.modelType === "sense_voice") {
        ready = Boolean(st.modelReady);
        loaded = Boolean(st.modelLoaded);
      }

      if (isThisDownloading) {
        badge.set("下载中", "");
        btnDownload.style.display = "none";
        btnCancel.style.display = "";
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
        btnCancel.style.display = "none";
        progressWrap.classList.remove("show");
        if (ready) {
          badge.set(loaded ? "已就绪 · 已加载" : "已就绪", "ok");
          btnDownload.textContent = "重新下载";
          btnDownload.disabled = isOtherDownloading;
          btnDelete.disabled = isOtherDownloading;
          btnUnload.disabled = !loaded;
        } else {
          badge.set("未下载", "warn");
          btnDownload.textContent = "下载模型";
          btnDownload.disabled = isOtherDownloading;
          btnDelete.disabled = true;
          btnUnload.disabled = true;
        }
      }

      const parts = [];
      if (actionHint) parts.push(actionHint);
      if (isOtherDownloading) {
        parts.push(
          dlTag
            ? `另一模型（${dlTag}）正在下载中，已禁用并行下载`
            : "已有模型下载任务进行中，请等待完成"
        );
      }
      if (dl.failed && dl.error && dlTag === profileId) {
        parts.push(`下载失败：${dl.error}`);
      } else if (dl.done && !dl.active && dlTag === profileId) {
        parts.push("模型下载完成，可立即使用。");
      }
      statusLine.textContent = parts.join(" · ");
    }

    syncProfileMetadata();

    return {
      el: wrap,
      setProfile,
      updateStatus,
    };
  }

  const slotNvs = createModelSlot({
    slotTitle: "1. 人声分离（NVS · 三路线通用）",
    initialProfileId: nvsModelToProfileId(initNvsModel),
    onMirrorChange: (_pid, val) => {
      savePatch({ nvsMirror: val });
    },
  });

  const slotVad = createModelSlot({
    slotTitle: "2. 语音端点检测（Silero VAD）",
    initialProfileId: "silero_vad",
    onMirrorChange: (_pid, val) => {
      savePatch({ vadMirror: val });
    },
  });

  const slotLocalAsr = createModelSlot({
    slotTitle: "3. 本地离线 ASR",
    initialProfileId: initLocalAsrModel,
    onMirrorChange: (pid, val) => {
      if (pid === "sense_voice") {
        saveAlignMirrorPatch(val);
      } else {
        savePatch({ qwenAsrMirror: val });
      }
    },
  });

  cardModels.el.appendChild(slotNvs.el);
  cardModels.el.appendChild(slotVad.el);
  cardModels.el.appendChild(slotLocalAsr.el);
  el.appendChild(cardModels.el);

  applyRouteVisibility(initRoute);

  function refreshStatus() {
    const nativeOk = Boolean(nativeBridge?.checkNativeAvailable?.());
    const st = nativeOk ? nativeBridge?.nativeCallJson?.("lyricforge.status") : null;
    slotNvs.updateStatus(nativeOk, st);
    slotVad.updateStatus(nativeOk, st);
    slotLocalAsr.updateStatus(nativeOk, st);
  }

  function refresh() {
    const latest = ((typeof getConfig === "function" ? getConfig() : null) || {}).generate || {};
    const route =
      latest.route === "local_asr"
        ? "local_asr"
        : latest.route === "cloud_asr"
          ? "cloud_asr"
          : "cloud_audio";
    const nvsModel = normalizeNvsModel(latest.nvsModel);
    const localAsrModel = latest.localAsrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
    const cloudAsr = Object.assign(
      {
        protocol: "openai-audio",
        baseUrl: CLOUD_ASR_DEFAULTS["openai-audio"].baseUrl,
        apiKey: "",
        model: CLOUD_ASR_DEFAULTS["openai-audio"].model,
        language: "auto",
        prompt: "",
      },
      latest.cloudAsr || {}
    );

    applyRouteVisibility(route);
    swAuto.setChecked(Boolean(latest.auto));
    swVocalSep.setChecked(Boolean(latest.useVocalSep));
    badgeNvs.set(
      latest.useVocalSep ? "NVS 已启用" : "三路线可用",
      latest.useVocalSep ? "ok" : "muted"
    );
    nvsModelSelect.setValue(nvsModel);

    bitrateSelect.setValue(String(latest.audioBitrateKbps || 40));
    cloudAsrBitrateSelect.setValue(String(latest.audioBitrateKbps || 40));
    endpointForm.update(latest.endpoint);
    promptEditor.setContent({
      value: latest.prompt || "",
      defaultText: DEFAULT_PROMPTS.generate,
      readonlyConstraint: FORMAT_CONSTRAINTS.generate,
    });

    cloudAsrProtoSelect.setValue(cloudAsr.protocol || "openai-audio");
    cloudAsrUrlInput.setValue(cloudAsr.baseUrl || "");
    cloudAsrKeyInput.setValue(cloudAsr.apiKey || "");
    cloudAsrModelInput.setValue(cloudAsr.model || "");
    cloudAsrLangSelect.setValue(cloudAsr.language || "auto");
    cloudAsrPromptInput.setValue(cloudAsr.prompt || "");
    rowCloudAsrPrompt.el.classList.toggle("is-hidden", (cloudAsr.protocol || "openai-audio") !== "openai-audio");

    localAsrModelSelect.setValue(localAsrModel);
    localAsrLangSelect.setValue(latest.localAsrLang || "auto");
    vadThresholdRange.setValue(
      Number.isFinite(Number(latest.vadThreshold)) ? Number(latest.vadThreshold) : 0.45
    );
    const polishOn = Boolean(latest.localAsrPolish);
    swLocalPolish.setChecked(polishOn);
    badgePolish.set(polishOn ? "LLM 润色已启用" : "仅规则分句", polishOn ? "ok" : "muted");
    rowPolishPrompt.el.classList.toggle("is-hidden", !polishOn);
    polishPromptEditor.setContent({
      value: latest.polishPrompt || "",
      defaultText: DEFAULT_PROMPTS.polish,
      readonlyConstraint: FORMAT_CONSTRAINTS.polish,
    });

    slotNvs.setProfile(nvsModelToProfileId(nvsModel));
    slotVad.setProfile("silero_vad");
    slotLocalAsr.setProfile(localAsrModel);
    refreshStatus();
  }

  refreshStatus();

  return {
    el,
    refresh,
    refreshStatus,
  };
}
