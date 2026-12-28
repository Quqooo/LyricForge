// 配置 Schema、路径解析与 config.json + localStorage 双写持久化
// 严格独立于 <BETTERNCM_PROFILE>\LyricForge\，绝不读取或迁移旧版 LyricAligner 配置

export const CONFIG_STORAGE_KEY = "lyricforge.config.v2";

export const DEFAULT_CONFIG = {
  v: 2,
  proxy: {
    mode: "system", // "system" | "none" | "custom"
    url: "",
  },
  generate: {
    auto: false,              // 无歌词且非纯音乐时自动生成（默认关闭）
    useVocalSep: false,       // [M3 预留] 生成前人声分离
    audioSampleRate: 16000,
    audioBitrateKbps: 40,     // 32 | 40 | 48
    endpoint: {
      protocol: "gemini",     // "openai-chat" | "openai-responses" | "gemini" | "anthropic"
      baseUrl: "https://generativelanguage.googleapis.com",
      apiKey: "",
      model: "gemini-2.5-flash",
    },
    prompt: "",               // 空字符串时由 prompts.js 提供默认可编辑模板
  },
  translate: {
    autoTranslate: true,      // 正向判定为外语且无官译时自动翻译
    autoRomanize: false,      // 正向判定为外语且无官音译时自动音译
    foreignLineThreshold: 2,  // 正向外语判定最少非中文外语行数（>= 1）
    attachAudio: false,       // 翻译/音译附带原生音频辅助（默认关闭，不支持自动回退纯文本）
    streamGranularity: "line",// "line" | "char"
    endpoint: {
      protocol: "openai-chat",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o-mini",
    },
    romanizeIndependent: false, // false 时音译复用 translate.endpoint 并优先合并单次请求
    romanizeEndpoint: {
      protocol: "openai-chat",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o-mini",
    },
    translatePrompt: "",      // 空字符串时回退 DEFAULT_PROMPTS.translate
    romanizePrompt: "",       // 空字符串时回退 DEFAULT_PROMPTS.romanize
    combinedPrompt: "",       // 空字符串时回退 DEFAULT_PROMPTS.combined
  },
  align: {
    enabled: true,
    preAlignNext: true,
    autoFixLrcOffset: true,
    modelType: "nla_v3",      // "nla_v3" | "sense_voice"
    nlaMirror: "github",      // "github" | "ghproxy"
    svMirror: "hf_mirror",    // "hf_mirror" | "huggingface"
    numThreads: 2,            // 1..4
    idleUnloadMin: 5,         // 1..30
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

  if (!["system", "none", "custom"].includes(merged.proxy.mode)) {
    merged.proxy.mode = "system";
  }
  merged.proxy.url = String(merged.proxy.url || "").trim();

  const validProtocols = ["openai-chat", "openai-responses", "gemini", "anthropic"];
  if (!validProtocols.includes(merged.generate.endpoint.protocol)) {
    merged.generate.endpoint.protocol = DEFAULT_CONFIG.generate.endpoint.protocol;
  }
  if (![32, 40, 48].includes(Number(merged.generate.audioBitrateKbps))) {
    merged.generate.audioBitrateKbps = 40;
  } else {
    merged.generate.audioBitrateKbps = Number(merged.generate.audioBitrateKbps);
  }
  merged.generate.audioSampleRate = Number(merged.generate.audioSampleRate) || 16000;
  merged.generate.auto = Boolean(merged.generate.auto);
  merged.generate.useVocalSep = Boolean(merged.generate.useVocalSep);

  if (!validProtocols.includes(merged.translate.endpoint.protocol)) {
    merged.translate.endpoint.protocol = DEFAULT_CONFIG.translate.endpoint.protocol;
  }
  if (!validProtocols.includes(merged.translate.romanizeEndpoint.protocol)) {
    merged.translate.romanizeEndpoint.protocol = DEFAULT_CONFIG.translate.romanizeEndpoint.protocol;
  }
  merged.translate.autoTranslate = Boolean(merged.translate.autoTranslate);
  merged.translate.autoRomanize = Boolean(merged.translate.autoRomanize);
  merged.translate.attachAudio = Boolean(merged.translate.attachAudio);
  merged.translate.romanizeIndependent = Boolean(merged.translate.romanizeIndependent);
  merged.translate.foreignLineThreshold = Math.max(
    1,
    Math.round(Number(merged.translate.foreignLineThreshold) || 2)
  );
  if (!["line", "char"].includes(merged.translate.streamGranularity)) {
    merged.translate.streamGranularity = "line";
  }

  merged.align.enabled = Boolean(merged.align.enabled);
  merged.align.preAlignNext = merged.align.preAlignNext !== false;
  merged.align.autoFixLrcOffset = merged.align.autoFixLrcOffset !== false;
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
  modelsRoot: "",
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
  const modelsRoot = `${forgeRoot}\\models`;

  const parentIdx = dataRoot.lastIndexOf("\\");
  const rootGuess = parentIdx > 0 ? dataRoot.slice(0, parentIdx) : dataRoot;
  const ncmAudioCacheDir = `${rootGuess}\\Data\\Local\\NetEase\\CloudMusic\\Cache\\Cache`;

  await ensureDir(forgeRoot);
  await ensureDir(cacheDir);
  await ensureDir(modelsRoot);

  resolvedPaths = {
    dataRoot,
    forgeRoot,
    cacheDir,
    modelsRoot,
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
