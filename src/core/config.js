// 配置 Schema、路径解析与 config.json + localStorage 双写持久化
// 严格独立于 <BETTERNCM_PROFILE>\LyricForge\，绝不读取或迁移旧版 LyricAligner 配置

export const CONFIG_STORAGE_KEY = "lyricforge.config.v2";

export const DEFAULT_CONFIG = {
  v: 2,
  general: {
    enabled: true, // 插件总开关：false 时停用自动流水线、fetch 注入与手动操作
    streamGranularity: "char", // "line" | "char"（逐字流式仅适配 RNPN-Native；其余宿主自动按逐句更新）
  },
  cache: {
    maxLyricCount: 500, // 歌词单曲分片缓存上限（0 表示无限制）
    maxVocalCount: 30,  // NVS 人声分离 WAV 缓存上限（0 表示无限制）
  },
  proxy: {
    mode: "system", // "system" | "none" | "custom"
    url: "",
  },
  generate: {
    auto: false,                  // 无歌词且非纯音乐时自动生成（默认关闭）
    useAmll: false,               // 使用 AMLL 词库提供原词（仅网易云在线曲目，默认关闭）
    amllPriority: "official",     // "official" | "amll"（官方无歌词时使用 / 已有官方歌词也优先使用 AMLL）
    route: "cloud_asr",           // "cloud_audio" | "local_asr" | "cloud_asr"
    useVocalSep: false,           // 作用于原生音频LLM / 本地ASR / 云端ASR 的可选 NVS 去伴奏前处理
    nvsModel: "nvs-m-v1",         // "nvs-m-v1" | "nvs-p-v5"（兼容别名 "nvs-p-v1"）
    nvsMirror: "github",          // "github" | "ghproxy"
    localAsrModel: "qwen3_asr",   // "sense_voice" | "qwen3_asr"
    localAsrLang: "auto",         // "auto" | "zh" | "en" | "ja" | "yue" | "ko"
    qwenAsrMirror: "hf_mirror",   // "hf_mirror" | "huggingface"
    vadMirror: "ghproxy",         // "github" | "ghproxy"
    vadThreshold: 0.45,           // [0.10, 0.90] Silero VAD 语音判定阈值
    localAsrPolish: true,         // 本地/云端 ASR 识别后是否使用文本 LLM 轻量润色分行与纠错（复用翻译端点）
    polishPrompt: "",             // 空字符串时回退 DEFAULT_PROMPTS.polish
    audioSampleRate: 16000,
    audioBitrateKbps: 40,         // 32 | 40 | 48
    endpoint: {
      protocol: "gemini",         // "openai-chat" | "openai-responses" | "gemini" | "anthropic"
      baseUrl: "https://generativelanguage.googleapis.com",
      apiKey: "",
      model: "gemini-4-neno",
      thinkingLevel: "low",       // "off" | "low" | "medium" | "high" | "auto"
    },
    cloudAsr: {
      protocol: "openai-audio",   // "openai-audio" | "deepgram" | "elevenlabs"
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "whisper-1",
      language: "auto",           // "auto" 或 ISO 语言码（如 zh / en / ja / ko）
      prompt: "",                 // 仅 openai-audio 可选上下文提示词
    },
    prompt: "",                   // 空字符串时由 prompts.js 提供默认可编辑模板
  },
  translate: {
    autoTranslate: false,     // 正向判定为外语且无官译时自动翻译
    autoRomanize: false,      // 正向判定为外语且无官音译时自动音译
    useAmllTranslation: false,// 译文使用 AMLL 词库（未命中回退 LLM）
    amllTranslationPriority: "official", // "official" | "amll"
    useAmllRomanization: false,// 音译使用 AMLL 词库（未命中回退 LLM）
    amllRomanizationPriority: "official", // "official" | "amll"
    amllTranslationLang: "zh-CN", // "zh-CN" | "zh-TW" | "en" | "ja" | "ko" | "any"
    foreignLineThreshold: 2,  // 正向外语判定最少非中文外语行数（>= 1）
    attachAudio: false,       // 翻译/音译附带原生音频辅助（默认关闭，不支持自动回退纯文本）
    streamGranularity: "char",// "line" | "char"
    endpoint: {
      protocol: "openai-responses",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o-mini",
      thinkingLevel: "off",
    },
    romanizeIndependent: false, // false 时音译复用 translate.endpoint 并优先合并单次请求
    romanizeEndpoint: {
      protocol: "openai-chat",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o-mini",
      thinkingLevel: "off",
    },
    translatePrompt: "",      // 空字符串时回退 DEFAULT_PROMPTS.translate
    romanizePrompt: "",       // 空字符串时回退 DEFAULT_PROMPTS.romanize
    combinedPrompt: "",       // 空字符串时回退 DEFAULT_PROMPTS.combined
  },
  align: {
    enabled: true,
    preAlignNext: true,
    autoFixLrcOffset: true,
    useVocalSep: false,       // 对齐前使用 NVS 人声分离（默认关闭，复用生成页 NVS 模型与人声缓存）
    modelType: "nla_v3",      // "nla_v3" | "sense_voice"
    nlaMirror: "github",      // "github" | "ghproxy"
    svMirror: "hf_mirror",    // "hf_mirror" | "huggingface"
    numThreads: 2,            // 1..4
    idleUnloadMin: 5,         // 1..30
  },
  amll: {
    enabled: false,           // 是否启用 AMLL 逐字歌词库（默认否）
    preferOverAlign: true,    // 是否优先于本地逐字对齐（默认是）
    priority: "official",     // "official" | "amll"（官方与 AMLL 优先级，默认官方）
    bgVocalMode: "ignore",    // "ignore" | "inline" | "separate"（背景人声处理，默认忽略）
    mirror: "dimeta",         // "dimeta" | "bikonoo" | "gbclstudio" | "github" | "custom"
    customUrlTemplate: "",    // 自定义镜像 URL 模板（包含 {id} 占位符）
  },
};

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function deepClone(val) {
  if (Array.isArray(val)) return val.map(deepClone);
  if (isPlainObject(val)) {
    const out = {};
    const keys = Object.keys(val);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      out[k] = deepClone(val[k]);
    }
    return out;
  }
  return val;
}

function deepMerge(base, patch) {
  const out = deepClone(base);
  if (!isPlainObject(patch)) return out;
  const keys = Object.keys(patch);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const pv = patch[k];
    if (pv === undefined) continue;
    if (isPlainObject(pv) && isPlainObject(out[k])) {
      out[k] = deepMerge(out[k], pv);
    } else if (Array.isArray(pv)) {
      out[k] = pv.slice();
    } else {
      out[k] = pv;
    }
  }
  return out;
}

function normalizeConfig(cfg) {
  const merged = deepMerge(DEFAULT_CONFIG, cfg);
  merged.v = 2;

  merged.general = isPlainObject(merged.general) ? merged.general : { enabled: true };
  merged.general.enabled = merged.general.enabled !== false;
  // 兼容旧版保存在 translate.streamGranularity 的配置，统一收敛到 general.streamGranularity
  const hasExplicitGeneralGran =
    isPlainObject(cfg?.general) && ["line", "char"].includes(cfg.general.streamGranularity);
  const rawGran = hasExplicitGeneralGran
    ? cfg.general.streamGranularity
    : ["line", "char"].includes(cfg?.translate?.streamGranularity)
      ? cfg.translate.streamGranularity
      : merged.general.streamGranularity;
  merged.general.streamGranularity = ["line", "char"].includes(rawGran) ? rawGran : "line";

  merged.cache = isPlainObject(merged.cache)
    ? merged.cache
    : { maxLyricCount: 500, maxVocalCount: 30 };
  const rawMaxLyric = merged.cache.maxLyricCount;
  const numMaxLyric =
    rawMaxLyric === "" || rawMaxLyric === null || rawMaxLyric === undefined
      ? NaN
      : Number(rawMaxLyric);
  merged.cache.maxLyricCount = Number.isFinite(numMaxLyric)
    ? (numMaxLyric <= 0 ? 0 : Math.round(numMaxLyric))
    : 500;
  const rawMaxVocal = merged.cache.maxVocalCount;
  const numMaxVocal =
    rawMaxVocal === "" || rawMaxVocal === null || rawMaxVocal === undefined
      ? NaN
      : Number(rawMaxVocal);
  merged.cache.maxVocalCount = Number.isFinite(numMaxVocal)
    ? (numMaxVocal <= 0 ? 0 : Math.round(numMaxVocal))
    : 30;

  if (!["system", "none", "custom"].includes(merged.proxy.mode)) {
    merged.proxy.mode = "system";
  }
  merged.proxy.url = String(merged.proxy.url || "").trim();

  const validProtocols = ["openai-chat", "openai-responses", "gemini", "anthropic"];
  const validThinkingLevels = ["off", "low", "medium", "high", "auto"];
  const normThinking = (v) => {
    const s = String(v || "off").trim().toLowerCase();
    return validThinkingLevels.includes(s) ? s : "off";
  };

  if (!validProtocols.includes(merged.generate.endpoint.protocol)) {
    merged.generate.endpoint.protocol = DEFAULT_CONFIG.generate.endpoint.protocol;
  }
  merged.generate.endpoint.thinkingLevel = normThinking(merged.generate.endpoint.thinkingLevel);
  if (!["cloud_audio", "local_asr", "cloud_asr"].includes(merged.generate.route)) {
    merged.generate.route = "cloud_audio";
  }
  const validCloudAsrProtocols = ["openai-audio", "deepgram", "elevenlabs"];
  merged.generate.cloudAsr = isPlainObject(merged.generate.cloudAsr)
    ? merged.generate.cloudAsr
    : deepClone(DEFAULT_CONFIG.generate.cloudAsr);
  if (!validCloudAsrProtocols.includes(merged.generate.cloudAsr.protocol)) {
    merged.generate.cloudAsr.protocol = "openai-audio";
  }
  merged.generate.cloudAsr.baseUrl = String(merged.generate.cloudAsr.baseUrl || "").trim();
  merged.generate.cloudAsr.apiKey = String(merged.generate.cloudAsr.apiKey || "").trim();
  merged.generate.cloudAsr.model = String(merged.generate.cloudAsr.model || "").trim();
  merged.generate.cloudAsr.language = String(merged.generate.cloudAsr.language || "auto").trim() || "auto";
  merged.generate.cloudAsr.prompt = typeof merged.generate.cloudAsr.prompt === "string"
    ? merged.generate.cloudAsr.prompt
    : "";
  const rawNvsModel = String(merged.generate.nvsModel || "").trim().toLowerCase();
  if (
    rawNvsModel === "nvs-p-v5" ||
    rawNvsModel === "nvs_p_v5" ||
    rawNvsModel === "nvs-p-v1" ||
    rawNvsModel === "nvs_p_v1"
  ) {
    merged.generate.nvsModel = "nvs-p-v5";
  } else {
    merged.generate.nvsModel = "nvs-m-v1";
  }
  if (!["github", "ghproxy"].includes(merged.generate.nvsMirror)) {
    merged.generate.nvsMirror = "github";
  }
  if (!["sense_voice", "qwen3_asr"].includes(merged.generate.localAsrModel)) {
    merged.generate.localAsrModel = "sense_voice";
  }
  if (!["auto", "zh", "en", "ja", "yue", "ko"].includes(merged.generate.localAsrLang)) {
    merged.generate.localAsrLang = "auto";
  }
  if (!["hf_mirror", "huggingface"].includes(merged.generate.qwenAsrMirror)) {
    merged.generate.qwenAsrMirror = "hf_mirror";
  }
  if (!["github", "ghproxy"].includes(merged.generate.vadMirror)) {
    merged.generate.vadMirror = "ghproxy";
  }
  const rawVadThresh = merged.generate.vadThreshold;
  const numVadThresh =
    rawVadThresh === "" || rawVadThresh === null || rawVadThresh === undefined
      ? NaN
      : Number(rawVadThresh);
  merged.generate.vadThreshold = Number.isFinite(numVadThresh)
    ? Math.min(0.9, Math.max(0.1, numVadThresh))
    : 0.45;
  if (![32, 40, 48].includes(Number(merged.generate.audioBitrateKbps))) {
    merged.generate.audioBitrateKbps = 40;
  } else {
    merged.generate.audioBitrateKbps = Number(merged.generate.audioBitrateKbps);
  }
  merged.generate.audioSampleRate = Number(merged.generate.audioSampleRate) || 16000;
  merged.generate.auto = Boolean(merged.generate.auto);
  merged.generate.useAmll = Boolean(merged.generate.useAmll);
  if (!["official", "amll"].includes(merged.generate.amllPriority)) {
    merged.generate.amllPriority = "official";
  }
  merged.generate.useVocalSep = Boolean(merged.generate.useVocalSep);
  merged.generate.localAsrPolish = Boolean(merged.generate.localAsrPolish);
  merged.generate.polishPrompt = typeof merged.generate.polishPrompt === "string" ? merged.generate.polishPrompt : "";

  if (!validProtocols.includes(merged.translate.endpoint.protocol)) {
    merged.translate.endpoint.protocol = DEFAULT_CONFIG.translate.endpoint.protocol;
  }
  merged.translate.endpoint.thinkingLevel = normThinking(merged.translate.endpoint.thinkingLevel);
  if (!validProtocols.includes(merged.translate.romanizeEndpoint.protocol)) {
    merged.translate.romanizeEndpoint.protocol = DEFAULT_CONFIG.translate.romanizeEndpoint.protocol;
  }
  merged.translate.romanizeEndpoint.thinkingLevel = normThinking(
    merged.translate.romanizeEndpoint.thinkingLevel
  );
  merged.translate.autoTranslate = Boolean(merged.translate.autoTranslate);
  merged.translate.autoRomanize = Boolean(merged.translate.autoRomanize);
  merged.translate.useAmllTranslation = Boolean(merged.translate.useAmllTranslation);
  if (!["official", "amll"].includes(merged.translate.amllTranslationPriority)) {
    merged.translate.amllTranslationPriority = "official";
  }
  merged.translate.useAmllRomanization = Boolean(merged.translate.useAmllRomanization);
  if (!["official", "amll"].includes(merged.translate.amllRomanizationPriority)) {
    merged.translate.amllRomanizationPriority = "official";
  }
  if (
    !["zh-CN", "zh-TW", "en", "ja", "ko", "any"].includes(
      merged.translate.amllTranslationLang
    )
  ) {
    merged.translate.amllTranslationLang = "zh-CN";
  }
  merged.translate.attachAudio = Boolean(merged.translate.attachAudio);
  merged.translate.romanizeIndependent = Boolean(merged.translate.romanizeIndependent);
  merged.translate.foreignLineThreshold = Math.max(
    1,
    Math.round(Number(merged.translate.foreignLineThreshold) || 2)
  );
  merged.translate.streamGranularity = merged.general.streamGranularity;

  merged.align.enabled = Boolean(merged.align.enabled);
  merged.align.preAlignNext = merged.align.preAlignNext !== false;
  merged.align.autoFixLrcOffset = merged.align.autoFixLrcOffset !== false;
  merged.align.useVocalSep = Boolean(merged.align.useVocalSep);
  if (!["nla_v3", "sense_voice"].includes(merged.align.modelType)) {
    merged.align.modelType = "nla_v3";
  }
  if (!["github", "ghproxy"].includes(merged.align.nlaMirror)) {
    merged.align.nlaMirror = "github";
  }
  if (!["hf_mirror", "huggingface"].includes(merged.align.svMirror)) {
    merged.align.svMirror = "hf_mirror";
  }
  merged.align.numThreads = Math.min(4, Math.max(1, Math.round(Number(merged.align.numThreads) || 2)));
  merged.align.idleUnloadMin = Math.min(30, Math.max(1, Math.round(Number(merged.align.idleUnloadMin) || 5)));

  merged.amll = isPlainObject(merged.amll) ? merged.amll : deepClone(DEFAULT_CONFIG.amll);
  merged.amll.enabled = Boolean(merged.amll.enabled);
  merged.amll.preferOverAlign = merged.amll.preferOverAlign !== false;
  if (!["official", "amll"].includes(merged.amll.priority)) {
    merged.amll.priority = "official";
  }
  if (!["ignore", "inline", "separate"].includes(merged.amll.bgVocalMode)) {
    merged.amll.bgVocalMode = "ignore";
  }
  if (!["dimeta", "bikonoo", "gbclstudio", "github", "custom"].includes(merged.amll.mirror)) {
    merged.amll.mirror = "dimeta";
  }
  merged.amll.customUrlTemplate = String(merged.amll.customUrlTemplate || "").trim();

  return merged;
}

function normalizeWinPath(p) {
  return String(p || "").replace(/\//g, "\\").replace(/\\+$/, "");
}

async function ensureDir(dir) {
  if (!dir) return;
  try {
    if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(dir)) return;
    if (typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.mkdir === "function") {
      betterncm_native.fs.mkdir(dir);
      if (betterncm_native.fs?.exists?.(dir)) return;
    }
    if (typeof betterncm !== "undefined" && typeof betterncm.fs?.mkdir === "function") {
      await betterncm.fs.mkdir(dir);
    }
  } catch {}
}

let currentConfig = deepClone(DEFAULT_CONFIG);
let resolvedPaths = {
  dataRoot: "",
  forgeRoot: "",
  cacheDir: "",
  vocalCacheDir: "",
  modelsRoot: "",
  runtimeDir: "",
  ncmAudioCacheDir: "",
};

export function getPaths() {
  return Object.assign({}, resolvedPaths);
}

export async function resolvePaths() {
  let dataRoot = "";
  try {
    if (typeof betterncm_native !== "undefined" && typeof betterncm_native.app?.datapath === "function") {
      dataRoot = normalizeWinPath(betterncm_native.app.datapath());
    }
  } catch {}
  if (!dataRoot && typeof betterncm !== "undefined" && typeof betterncm.app?.getDataPath === "function") {
    try {
      dataRoot = normalizeWinPath(await betterncm.app.getDataPath());
    } catch {}
  }
  if (!dataRoot) dataRoot = ".";

  const forgeRoot = `${dataRoot}\\LyricForge`;
  const cacheDir = `${forgeRoot}\\cache`;
  const vocalCacheDir = `${forgeRoot}\\vocal_cache`;
  const modelsRoot = `${forgeRoot}\\models`;
  const runtimeDir = `${forgeRoot}\\runtime`;

  const parentIdx = dataRoot.lastIndexOf("\\");
  const rootGuess = parentIdx > 0 ? dataRoot.slice(0, parentIdx) : dataRoot;
  const ncmAudioCacheDir = `${rootGuess}\\Data\\Local\\NetEase\\CloudMusic\\Cache\\Cache`;

  await ensureDir(forgeRoot);
  await ensureDir(cacheDir);
  await ensureDir(vocalCacheDir);
  await ensureDir(runtimeDir);
  await ensureDir(modelsRoot);

  resolvedPaths = {
    dataRoot,
    forgeRoot,
    cacheDir,
    vocalCacheDir,
    modelsRoot,
    runtimeDir,
    ncmAudioCacheDir,
  };
  return getPaths();
}

function getConfigFilePath() {
  if (!resolvedPaths.forgeRoot) return "";
  return `${resolvedPaths.forgeRoot}\\config.json`;
}

function readLocalStorageConfig() {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readFileConfig() {
  const cfgPath = getConfigFilePath();
  if (!cfgPath) return null;
  try {
    let raw = "";
    if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(cfgPath)) {
      raw = betterncm_native.fs.readFileText?.(cfgPath) || "";
    } else if (typeof betterncm !== "undefined" && typeof betterncm.fs?.readFileText === "function") {
      raw = (await betterncm.fs.readFileText(cfgPath)) || "";
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function loadConfig() {
  if (!resolvedPaths.forgeRoot) {
    await resolvePaths();
  }
  const fileObj = await readFileConfig();
  const lsObj = fileObj ? null : readLocalStorageConfig();
  const loaded = fileObj || lsObj || {};
  currentConfig = normalizeConfig(loaded);
  return currentConfig;
}

export function getConfig() {
  return currentConfig;
}

export function updateConfig(patch) {
  currentConfig = normalizeConfig(deepMerge(currentConfig, patch));
  return currentConfig;
}

export async function saveConfig() {
  const serialized = JSON.stringify(currentConfig, null, 2);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CONFIG_STORAGE_KEY, serialized);
    }
  } catch {}

  const cfgPath = getConfigFilePath();
  if (!cfgPath) return false;
  try {
    await ensureDir(resolvedPaths.forgeRoot);
    if (typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.writeFileText === "function") {
      betterncm_native.fs.writeFileText(cfgPath, serialized);
      return true;
    }
    if (typeof betterncm !== "undefined" && typeof betterncm.fs?.writeFileText === "function") {
      await betterncm.fs.writeFileText(cfgPath, serialized);
      return true;
    }
  } catch (err) {
    console.warn("[LyricForge] 写入 config.json 失败:", err);
  }
  return false;
}

// 供单测重置内存状态使用
export function _resetConfigForTest(pathsOverride = null) {
  currentConfig = deepClone(DEFAULT_CONFIG);
  if (pathsOverride) {
    resolvedPaths = Object.assign({}, resolvedPaths, pathsOverride);
  }
}
