(() => {
  var __defProp = Object.defineProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // src/core/config.js
  var CONFIG_STORAGE_KEY = "lyricforge.config.v2";
  var DEFAULT_CONFIG = {
    v: 2,
    general: {
      enabled: true,
      // 插件总开关：false 时停用自动流水线、fetch 注入与手动操作
      streamGranularity: "char"
      // "line" | "char"（逐字流式仅适配 RNPN-Native；其余宿主自动按逐句更新）
    },
    cache: {
      maxLyricCount: 500,
      // 歌词单曲分片缓存上限（0 表示无限制）
      maxVocalCount: 30
      // NVS 人声分离 WAV 缓存上限（0 表示无限制）
    },
    proxy: {
      mode: "system",
      // "system" | "none" | "custom"
      url: ""
    },
    generate: {
      auto: false,
      // 无歌词且非纯音乐时自动生成（默认关闭）
      useAmll: false,
      // 使用 AMLL 词库提供原词（仅网易云在线曲目，默认关闭）
      amllPriority: "official",
      // "official" | "amll"（官方无歌词时使用 / 已有官方歌词也优先使用 AMLL）
      route: "cloud_asr",
      // "cloud_audio" | "local_asr" | "cloud_asr"
      useVocalSep: false,
      // 作用于原生音频LLM / 本地ASR / 云端ASR 的可选 NVS 去伴奏前处理
      nvsModel: "nvs-m-v1",
      // "nvs-m-v1" | "nvs-p-v5"（兼容别名 "nvs-p-v1"）
      nvsMirror: "github",
      // "github" | "ghproxy"
      localAsrModel: "qwen3_asr",
      // "sense_voice" | "qwen3_asr"
      localAsrLang: "auto",
      // "auto" | "zh" | "en" | "ja" | "yue" | "ko"
      qwenAsrMirror: "hf_mirror",
      // "hf_mirror" | "huggingface"
      vadMirror: "ghproxy",
      // "github" | "ghproxy"
      vadThreshold: 0.45,
      // [0.10, 0.90] Silero VAD 语音判定阈值
      localAsrPolish: true,
      // 本地/云端 ASR 识别后是否使用文本 LLM 轻量润色分行与纠错（复用翻译端点）
      polishPrompt: "",
      // 空字符串时回退 DEFAULT_PROMPTS.polish
      audioSampleRate: 16e3,
      audioBitrateKbps: 40,
      // 32 | 40 | 48
      endpoint: {
        protocol: "gemini",
        // "openai-chat" | "openai-responses" | "gemini" | "anthropic"
        baseUrl: "https://generativelanguage.googleapis.com",
        apiKey: "",
        model: "gemini-4-neno",
        thinkingLevel: "low"
        // "off" | "low" | "medium" | "high" | "auto"
      },
      cloudAsr: {
        protocol: "openai-audio",
        // "openai-audio" | "deepgram" | "elevenlabs"
        baseUrl: "https://api.openai.com/v1",
        apiKey: "",
        model: "whisper-1",
        language: "auto",
        // "auto" 或 ISO 语言码（如 zh / en / ja / ko）
        prompt: ""
        // 仅 openai-audio 可选上下文提示词
      },
      prompt: ""
      // 空字符串时由 prompts.js 提供默认可编辑模板
    },
    translate: {
      autoTranslate: false,
      // 正向判定为外语且无官译时自动翻译
      autoRomanize: false,
      // 正向判定为外语且无官音译时自动音译
      useAmllTranslation: false,
      // 译文使用 AMLL 词库（未命中回退 LLM）
      amllTranslationPriority: "official",
      // "official" | "amll"
      useAmllRomanization: false,
      // 音译使用 AMLL 词库（未命中回退 LLM）
      amllRomanizationPriority: "official",
      // "official" | "amll"
      amllTranslationLang: "zh-CN",
      // "zh-CN" | "zh-TW" | "en" | "ja" | "ko" | "any"
      foreignLineThreshold: 2,
      // 正向外语判定最少非中文外语行数（>= 1）
      attachAudio: false,
      // 翻译/音译附带原生音频辅助（默认关闭，不支持自动回退纯文本）
      streamGranularity: "char",
      // "line" | "char"
      endpoint: {
        protocol: "openai-responses",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "",
        model: "gpt-4o-mini",
        thinkingLevel: "off"
      },
      romanizeIndependent: false,
      // false 时音译复用 translate.endpoint 并优先合并单次请求
      romanizeEndpoint: {
        protocol: "openai-chat",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "",
        model: "gpt-4o-mini",
        thinkingLevel: "off"
      },
      translatePrompt: "",
      // 空字符串时回退 DEFAULT_PROMPTS.translate
      romanizePrompt: "",
      // 空字符串时回退 DEFAULT_PROMPTS.romanize
      combinedPrompt: ""
      // 空字符串时回退 DEFAULT_PROMPTS.combined
    },
    align: {
      enabled: true,
      preAlignNext: true,
      autoFixLrcOffset: true,
      useVocalSep: false,
      // 对齐前使用 NVS 人声分离（默认关闭，复用生成页 NVS 模型与人声缓存）
      modelType: "nla_v3",
      // "nla_v3" | "sense_voice"
      nlaMirror: "github",
      // "github" | "ghproxy"
      svMirror: "hf_mirror",
      // "hf_mirror" | "huggingface"
      numThreads: 2,
      // 1..4
      idleUnloadMin: 5
      // 1..30
    },
    amll: {
      enabled: false,
      // 是否启用 AMLL 逐字歌词库（默认否）
      preferOverAlign: true,
      // 是否优先于本地逐字对齐（默认是）
      priority: "official",
      // "official" | "amll"（官方与 AMLL 优先级，默认官方）
      bgVocalMode: "ignore",
      // "ignore" | "inline" | "separate"（背景人声处理，默认忽略）
      mirror: "dimeta",
      // "dimeta" | "bikonoo" | "gbclstudio" | "github" | "custom"
      customUrlTemplate: ""
      // 自定义镜像 URL 模板（包含 {id} 占位符）
    }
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
      if (pv === void 0) continue;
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
    const hasExplicitGeneralGran = isPlainObject(cfg?.general) && ["line", "char"].includes(cfg.general.streamGranularity);
    const rawGran = hasExplicitGeneralGran ? cfg.general.streamGranularity : ["line", "char"].includes(cfg?.translate?.streamGranularity) ? cfg.translate.streamGranularity : merged.general.streamGranularity;
    merged.general.streamGranularity = ["line", "char"].includes(rawGran) ? rawGran : "line";
    merged.cache = isPlainObject(merged.cache) ? merged.cache : { maxLyricCount: 500, maxVocalCount: 30 };
    const rawMaxLyric = merged.cache.maxLyricCount;
    const numMaxLyric = rawMaxLyric === "" || rawMaxLyric === null || rawMaxLyric === void 0 ? NaN : Number(rawMaxLyric);
    merged.cache.maxLyricCount = Number.isFinite(numMaxLyric) ? numMaxLyric <= 0 ? 0 : Math.round(numMaxLyric) : 500;
    const rawMaxVocal = merged.cache.maxVocalCount;
    const numMaxVocal = rawMaxVocal === "" || rawMaxVocal === null || rawMaxVocal === void 0 ? NaN : Number(rawMaxVocal);
    merged.cache.maxVocalCount = Number.isFinite(numMaxVocal) ? numMaxVocal <= 0 ? 0 : Math.round(numMaxVocal) : 30;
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
    merged.generate.cloudAsr = isPlainObject(merged.generate.cloudAsr) ? merged.generate.cloudAsr : deepClone(DEFAULT_CONFIG.generate.cloudAsr);
    if (!validCloudAsrProtocols.includes(merged.generate.cloudAsr.protocol)) {
      merged.generate.cloudAsr.protocol = "openai-audio";
    }
    merged.generate.cloudAsr.baseUrl = String(merged.generate.cloudAsr.baseUrl || "").trim();
    merged.generate.cloudAsr.apiKey = String(merged.generate.cloudAsr.apiKey || "").trim();
    merged.generate.cloudAsr.model = String(merged.generate.cloudAsr.model || "").trim();
    merged.generate.cloudAsr.language = String(merged.generate.cloudAsr.language || "auto").trim() || "auto";
    merged.generate.cloudAsr.prompt = typeof merged.generate.cloudAsr.prompt === "string" ? merged.generate.cloudAsr.prompt : "";
    const rawNvsModel = String(merged.generate.nvsModel || "").trim().toLowerCase();
    if (rawNvsModel === "nvs-p-v5" || rawNvsModel === "nvs_p_v5" || rawNvsModel === "nvs-p-v1" || rawNvsModel === "nvs_p_v1") {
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
    const numVadThresh = rawVadThresh === "" || rawVadThresh === null || rawVadThresh === void 0 ? NaN : Number(rawVadThresh);
    merged.generate.vadThreshold = Number.isFinite(numVadThresh) ? Math.min(0.9, Math.max(0.1, numVadThresh)) : 0.45;
    if (![32, 40, 48].includes(Number(merged.generate.audioBitrateKbps))) {
      merged.generate.audioBitrateKbps = 40;
    } else {
      merged.generate.audioBitrateKbps = Number(merged.generate.audioBitrateKbps);
    }
    merged.generate.audioSampleRate = Number(merged.generate.audioSampleRate) || 16e3;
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
    if (!["zh-CN", "zh-TW", "en", "ja", "ko", "any"].includes(
      merged.translate.amllTranslationLang
    )) {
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
    } catch {
    }
  }
  var currentConfig = deepClone(DEFAULT_CONFIG);
  var resolvedPaths = {
    dataRoot: "",
    forgeRoot: "",
    cacheDir: "",
    vocalCacheDir: "",
    modelsRoot: "",
    runtimeDir: "",
    ncmAudioCacheDir: ""
  };
  function getPaths() {
    return Object.assign({}, resolvedPaths);
  }
  async function resolvePaths() {
    let dataRoot = "";
    try {
      if (typeof betterncm_native !== "undefined" && typeof betterncm_native.app?.datapath === "function") {
        dataRoot = normalizeWinPath(betterncm_native.app.datapath());
      }
    } catch {
    }
    if (!dataRoot && typeof betterncm !== "undefined" && typeof betterncm.app?.getDataPath === "function") {
      try {
        dataRoot = normalizeWinPath(await betterncm.app.getDataPath());
      } catch {
      }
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
      ncmAudioCacheDir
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
        raw = await betterncm.fs.readFileText(cfgPath) || "";
      }
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  async function loadConfig() {
    if (!resolvedPaths.forgeRoot) {
      await resolvePaths();
    }
    const fileObj = await readFileConfig();
    const lsObj = fileObj ? null : readLocalStorageConfig();
    const loaded = fileObj || lsObj || {};
    currentConfig = normalizeConfig(loaded);
    return currentConfig;
  }
  function getConfig() {
    return currentConfig;
  }
  function updateConfig(patch) {
    currentConfig = normalizeConfig(deepMerge(currentConfig, patch));
    return currentConfig;
  }
  async function saveConfig() {
    const serialized = JSON.stringify(currentConfig, null, 2);
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(CONFIG_STORAGE_KEY, serialized);
      }
    } catch {
    }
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
      console.warn("[LyricForge] \u5199\u5165 config.json \u5931\u8D25:", err);
    }
    return false;
  }

  // src/core/events.js
  function createEventBus() {
    const listeners = /* @__PURE__ */ new Map();
    function on(event, handler) {
      if (!event || typeof handler !== "function") return () => {
      };
      let set = listeners.get(event);
      if (!set) {
        set = /* @__PURE__ */ new Set();
        listeners.set(event, set);
      }
      set.add(handler);
      return () => off(event, handler);
    }
    function once(event, handler) {
      if (typeof handler !== "function") return () => {
      };
      const wrapper = (payload) => {
        off(event, wrapper);
        handler(payload);
      };
      return on(event, wrapper);
    }
    function off(event, handler) {
      const set = listeners.get(event);
      if (!set) return;
      set.delete(handler);
      if (set.size === 0) listeners.delete(event);
    }
    function emit(event, payload) {
      const set = listeners.get(event);
      if (!set || set.size === 0) return;
      const snapshot = Array.from(set);
      for (let i = 0; i < snapshot.length; i++) {
        try {
          snapshot[i](payload);
        } catch (err) {
          console.error(`[LyricForge] \u4E8B\u4EF6\u5904\u7406\u5F02\u5E38 (${event}):`, err);
        }
      }
    }
    function clear(event) {
      if (event) {
        listeners.delete(event);
      } else {
        listeners.clear();
      }
    }
    return { on, once, off, emit, clear };
  }

  // src/core/cache.js
  var cache_exports = {};
  __export(cache_exports, {
    DEFAULT_MAX_VOCAL_CACHE_FILES: () => DEFAULT_MAX_VOCAL_CACHE_FILES,
    MAX_CACHE_FILES: () => MAX_CACHE_FILES,
    clearCache: () => clearCache,
    clearVocalCache: () => clearVocalCache,
    getCacheDir: () => getCacheDir,
    getCachePath: () => getCachePath,
    getCacheStats: () => getCacheStats,
    getMaxLyricCacheCount: () => getMaxLyricCacheCount,
    getMaxVocalCacheCount: () => getMaxVocalCacheCount,
    getVocalCacheDir: () => getVocalCacheDir,
    getVocalCacheStats: () => getVocalCacheStats,
    readSongCache: () => readSongCache,
    safeCacheId: () => safeCacheId,
    setCacheDir: () => setCacheDir,
    setVocalCacheDir: () => setVocalCacheDir,
    updateSongCacheBranch: () => updateSongCacheBranch
  });
  var MAX_CACHE_FILES = 500;
  var DEFAULT_MAX_VOCAL_CACHE_FILES = 30;
  function getMaxLyricCacheCount() {
    const raw = getConfig()?.cache?.maxLyricCount;
    if (raw === 0) return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : MAX_CACHE_FILES;
  }
  function getMaxVocalCacheCount() {
    const raw = getConfig()?.cache?.maxVocalCount;
    if (raw === 0) return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : DEFAULT_MAX_VOCAL_CACHE_FILES;
  }
  var songWriteQueues = /* @__PURE__ */ new Map();
  var customCacheDir = "";
  var customVocalCacheDir = "";
  function setCacheDir(dir) {
    customCacheDir = String(dir || "").replace(/\//g, "\\").replace(/\\+$/, "");
  }
  function getCacheDir() {
    return customCacheDir || getPaths().cacheDir || "";
  }
  function setVocalCacheDir(dir) {
    customVocalCacheDir = String(dir || "").replace(/\//g, "\\").replace(/\\+$/, "");
  }
  function getVocalCacheDir() {
    return customVocalCacheDir || getPaths().vocalCacheDir || "";
  }
  function safeCacheId(songId) {
    const cleaned = String(songId ?? "0").replace(/[\\/:*?"<>|\s]/g, "_");
    return cleaned || "0";
  }
  function getCachePath(songId) {
    const dir = getCacheDir();
    if (!dir) return "";
    return `${dir}\\${safeCacheId(songId)}.json`;
  }
  async function ensureCacheDir() {
    const dir = getCacheDir();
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
    } catch {
    }
  }
  function listCacheFilesSync() {
    const dir = getCacheDir();
    if (!dir) return [];
    try {
      if (typeof betterncm_native === "undefined" || !betterncm_native.fs?.exists?.(dir)) return [];
      const files = betterncm_native.fs.readDir?.(dir) || [];
      return files.filter((f) => typeof f === "string" && f.endsWith(".json"));
    } catch {
      return [];
    }
  }
  function readJsonFileSync(filePath) {
    try {
      if (!filePath || typeof betterncm_native === "undefined") return null;
      if (!betterncm_native.fs?.exists?.(filePath)) return null;
      const raw = betterncm_native.fs.readFileText?.(filePath);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.v === 2) {
        return parsed;
      }
    } catch {
    }
    return null;
  }
  function writeJsonFileSync(filePath, obj) {
    const serialized = JSON.stringify(obj);
    if (typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.writeFileText === "function") {
      betterncm_native.fs.writeFileText(filePath, serialized);
      return true;
    }
    return false;
  }
  function readSongCache(songId) {
    const p = getCachePath(songId);
    if (!p) return null;
    return readJsonFileSync(p);
  }
  function pruneCacheIfNeeded() {
    const maxFiles = getMaxLyricCacheCount();
    if (maxFiles <= 0) return;
    const files = listCacheFilesSync();
    if (files.length <= maxFiles) return;
    const entries = files.map((filePath) => {
      let ts = 0;
      const doc = readJsonFileSync(filePath);
      if (doc && Number.isFinite(Number(doc.updatedAt))) {
        ts = Number(doc.updatedAt);
      } else {
        try {
          const props = betterncm_native?.fs?.getProperties?.(filePath);
          ts = Number(props?.mtime || props?.modified || 0);
        } catch {
        }
      }
      return { filePath, ts };
    });
    entries.sort((a, b) => a.ts - b.ts);
    const removeCount = entries.length - maxFiles;
    for (let i = 0; i < removeCount; i++) {
      try {
        betterncm_native?.fs?.remove?.(entries[i].filePath);
      } catch {
      }
    }
  }
  function updateSongCacheBranch(songId, mutatorFn) {
    const key = safeCacheId(songId);
    const prev = songWriteQueues.get(key) || Promise.resolve();
    const task = prev.catch(() => {
    }).then(async () => {
      await ensureCacheDir();
      const targetPath = getCachePath(songId);
      if (!targetPath) {
        throw new Error("cacheDir \u672A\u521D\u59CB\u5316");
      }
      const existing = readJsonFileSync(targetPath);
      const doc = existing ? existing : {
        v: 2,
        songId: String(songId),
        updatedAt: 0
      };
      const mutated = typeof mutatorFn === "function" ? await mutatorFn(doc) : doc;
      const nextDoc = mutated && typeof mutated === "object" ? mutated : doc;
      nextDoc.v = 2;
      nextDoc.songId = String(songId);
      nextDoc.updatedAt = Date.now();
      if (!writeJsonFileSync(targetPath, nextDoc)) {
        if (typeof betterncm !== "undefined" && typeof betterncm.fs?.writeFileText === "function") {
          await betterncm.fs.writeFileText(targetPath, JSON.stringify(nextDoc));
        }
      }
      pruneCacheIfNeeded();
      return nextDoc;
    });
    const tracked = task.finally(() => {
      if (songWriteQueues.get(key) === tracked) {
        songWriteQueues.delete(key);
      }
    });
    songWriteQueues.set(key, tracked);
    return tracked;
  }
  var CACHE_BRANCH_KEYS = ["generated", "aligned", "preAligned", "translated", "romanized", "amll"];
  function hasAnyBranchData(doc) {
    for (let i = 0; i < CACHE_BRANCH_KEYS.length; i++) {
      const val = doc[CACHE_BRANCH_KEYS[i]];
      if (!val || typeof val !== "object") continue;
      if (CACHE_BRANCH_KEYS[i] === "aligned" || CACHE_BRANCH_KEYS[i] === "preAligned") {
        if (Object.keys(val).length > 0) return true;
      } else {
        return true;
      }
    }
    return false;
  }
  function clearCache({ branch = "all", songId = "" } = {}) {
    if (branch === "vocal") {
      return clearVocalCache({ songId });
    }
    const targetFiles = songId ? (() => {
      const p = getCachePath(songId);
      return p && typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(p) ? [p] : [];
    })() : listCacheFilesSync();
    if (branch === "all") {
      let removed = 0;
      for (let i = 0; i < targetFiles.length; i++) {
        try {
          betterncm_native?.fs?.remove?.(targetFiles[i]);
          removed++;
        } catch {
        }
      }
      return removed;
    }
    let affected = 0;
    for (let i = 0; i < targetFiles.length; i++) {
      const filePath = targetFiles[i];
      const doc = readJsonFileSync(filePath);
      if (!doc) continue;
      let changed = false;
      if (branch === "aligned") {
        if (doc.aligned !== void 0) {
          delete doc.aligned;
          changed = true;
        }
        if (doc.preAligned !== void 0) {
          delete doc.preAligned;
          changed = true;
        }
      } else if (doc[branch] !== void 0) {
        delete doc[branch];
        changed = true;
      }
      if (!changed) continue;
      affected++;
      if (!hasAnyBranchData(doc)) {
        try {
          betterncm_native?.fs?.remove?.(filePath);
        } catch {
        }
      } else {
        doc.updatedAt = Date.now();
        writeJsonFileSync(filePath, doc);
      }
    }
    return affected;
  }
  function listVocalCacheFilesSync() {
    const dir = getVocalCacheDir();
    if (!dir) return [];
    try {
      if (typeof betterncm_native === "undefined" || !betterncm_native.fs?.exists?.(dir)) return [];
      const files = betterncm_native.fs.readDir?.(dir) || [];
      return files.filter((f) => typeof f === "string" && /\.wav$/i.test(f));
    } catch {
      return [];
    }
  }
  function clearVocalCache({ songId = "" } = {}) {
    const files = listVocalCacheFilesSync();
    if (files.length === 0) return 0;
    const prefix = songId ? `${safeCacheId(songId)}__` : "";
    let removed = 0;
    for (let i = 0; i < files.length; i++) {
      const filePath = files[i];
      if (prefix) {
        const base = filePath.split(/[\\/]/).pop() || "";
        if (!base.startsWith(prefix)) continue;
      }
      try {
        betterncm_native?.fs?.remove?.(filePath);
        removed++;
      } catch {
      }
    }
    return removed;
  }
  function getVocalCacheStats() {
    const vocalCacheDir = getVocalCacheDir();
    const files = listVocalCacheFilesSync();
    let totalBytes = 0;
    for (let i = 0; i < files.length; i++) {
      try {
        const props = betterncm_native?.fs?.getProperties?.(files[i]);
        totalBytes += Number(props?.size) || 0;
      } catch {
      }
    }
    return {
      count: files.length,
      totalBytes,
      vocalCacheDir
    };
  }
  function getCacheStats() {
    const cacheDir = getCacheDir();
    const files = listCacheFilesSync();
    const vocal = getVocalCacheStats();
    return {
      count: files.length,
      cacheDir,
      maxLyricCount: getMaxLyricCacheCount(),
      vocalCount: vocal.count,
      vocalBytes: vocal.totalBytes,
      vocalCacheDir: vocal.vocalCacheDir,
      maxVocalCount: getMaxVocalCacheCount()
    };
  }

  // src/core/lyric-parser.js
  var lyric_parser_exports = {};
  __export(lyric_parser_exports, {
    META_LINE_RE: () => META_LINE_RE,
    alignedRecordToItems: () => alignedRecordToItems,
    buildDynamicLyricWords: () => buildDynamicLyricWords,
    computeLineMaxEndMs: () => computeLineMaxEndMs,
    computeLrcHash: () => computeLrcHash,
    detectForeignLyrics: () => detectForeignLyrics,
    hasOfficialRomanization: () => hasOfficialRomanization,
    hasOfficialTranslation: () => hasOfficialTranslation,
    hashString: () => hashString,
    isBlankOrInterludeLine: () => isBlankOrInterludeLine,
    isForeignLine: () => isForeignLine,
    isLyricMetadata: () => isLyricMetadata,
    isNoLyricsPayload: () => isNoLyricsPayload,
    isPureMusicLines: () => isPureMusicLines,
    isPureMusicPayload: () => isPureMusicPayload,
    normLyricText: () => normLyricText,
    parseLrcEntries: () => parseLrcEntries,
    parsePlainLines: () => parsePlainLines,
    parsePureMusic: () => parsePureMusic,
    reconcileBlankLinesAfterAlign: () => reconcileBlankLinesAfterAlign,
    synthesizeLrcFromLines: () => synthesizeLrcFromLines,
    synthesizeYrcFromLrc: () => synthesizeYrcFromLrc
  });
  var META_LINE_RE = /^\s*(作词|作曲|编曲|词|曲|演唱|歌手|制作人|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|出品|发行|监制|统筹|企划|文案|封面|OP|SP|Lyricist|Composer|Arranger|Producer)\s*[:：]/i;
  var META_TIME_RE = /^\[(?:\d+:)?\d+(?:[.:]\d+)?-\d+\]/;
  var LRC_TAG_RE = /^(?:\[(?:ar|al|ti|au|length|by|offset|re|tool|ve|la|id|kana):[^\]]*\]\s*)+$/i;
  var CJK_CHAR_RE = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u309F\u30A0-\u30FF]/;
  var LEADING_PUNCT_RE = /^([.,!?;:，。！？；：、…—–~～·•"“”()（）\[\]【】{}《》〈〉「」『』]+)(.*)$/s;
  var TRAILING_PUNCT_RE = /^(.*?)([.,!?;:，。！？；：、…—–~～·•"“”()（）\[\]【】{}《》〈〉「」『』]+)(\s*)$/s;
  function hashString(str) {
    const s = String(str || "");
    let h1 = 3735928559 ^ s.length;
    let h2 = 1103547991 ^ s.length;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
    h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function computeLrcHash(lyrics, isUnsynced = false) {
    if (!Array.isArray(lyrics)) return hashString("");
    const lrcSig = lyrics.map((l) => `${isUnsynced ? "U" : l?.time ?? 0}:${l?.originalLyric || ""}`).join("\n");
    return hashString(lrcSig);
  }
  function isLyricMetadata(text) {
    const line = String(text || "").trim().replace(/^(?:\[[\d:.]+\]\s*)+/, "");
    if (!line) return false;
    if (META_TIME_RE.test(line) || LRC_TAG_RE.test(line) || META_LINE_RE.test(line)) return true;
    if (!line.startsWith("{") || !line.endsWith("}")) return false;
    try {
      const record = JSON.parse(line);
      return Number.isFinite(record.t) && Array.isArray(record.c) && record.c.every((part) => typeof part?.tx === "string");
    } catch {
      return false;
    }
  }
  function isBlankOrInterludeLine(line) {
    return !line || Boolean(line.isInterlude) || !String(line.originalLyric || "").trim();
  }
  function normLyricText(t) {
    return String(t || "").replace(/\s+/g, "").toLowerCase();
  }
  function parseLrcEntries(lrcText) {
    if (!lrcText || typeof lrcText !== "string") return [];
    const entries = [];
    const timeTagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const lines = lrcText.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const times = [];
      let m;
      timeTagRe.lastIndex = 0;
      while ((m = timeTagRe.exec(rawLine)) !== null) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const fracStr = m[3] || "0";
        const ms = fracStr.length === 1 ? parseInt(fracStr, 10) * 100 : fracStr.length === 2 ? parseInt(fracStr, 10) * 10 : parseInt(fracStr.slice(0, 3), 10);
        times.push(min * 6e4 + sec * 1e3 + ms);
      }
      if (!times.length) continue;
      const text = rawLine.replace(timeTagRe, "").replace(/\u3000/g, " ").trim();
      if (isLyricMetadata(text)) continue;
      for (let j = 0; j < times.length; j++) {
        entries.push({ time: times[j], originalLyric: text, isInterlude: !text });
      }
    }
    entries.sort((a, b) => a.time - b.time);
    return entries;
  }
  function parsePlainLines(text) {
    if (!text || typeof text !== "string") return [];
    const out = [];
    const rawLines = text.split(/\r?\n/);
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trim();
      if (!line || isLyricMetadata(line)) continue;
      out.push(line);
    }
    return out;
  }
  var PURE_MUSIC_TEXT_RE = /^纯音乐[，,\s]*请欣赏[!！。.]?$/;
  function isPureMusicLines(lines) {
    if (!Array.isArray(lines) || lines.length === 0) return true;
    let validCount = 0;
    let pureMarker = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const text = String(line?.originalLyric ?? line?.lyric ?? "").trim();
      if (!text || isLyricMetadata(text)) continue;
      if (PURE_MUSIC_TEXT_RE.test(text) || Number(line?.time) === 594e4) {
        pureMarker = true;
        continue;
      }
      validCount++;
    }
    return validCount === 0 && (pureMarker || lines.length > 0);
  }
  function parsePureMusic(dataOrText) {
    if (typeof dataOrText === "string") {
      const entries = parseLrcEntries(dataOrText);
      if (entries.length > 0) return isPureMusicLines(entries);
      const plain = parsePlainLines(dataOrText).map((t) => ({ time: 0, originalLyric: t }));
      return plain.length > 0 && isPureMusicLines(plain);
    }
    return isPureMusicPayload(dataOrText);
  }
  function isPureMusicPayload(data) {
    if (!data || typeof data !== "object") return false;
    if (data.nolyric === true) return true;
    const lrcText = typeof data.lrc === "string" ? data.lrc : data?.lrc?.lyric || "";
    if (!lrcText || !lrcText.trim()) return false;
    const entries = parseLrcEntries(lrcText);
    if (entries.length > 0) {
      let validCount = 0;
      let hasPureMarker = false;
      for (let i = 0; i < entries.length; i++) {
        const t = entries[i].originalLyric.trim();
        if (!t) continue;
        if (PURE_MUSIC_TEXT_RE.test(t) || entries[i].time === 594e4) {
          hasPureMarker = true;
        } else {
          validCount++;
        }
      }
      return hasPureMarker && validCount === 0;
    }
    const plain = parsePlainLines(lrcText);
    return plain.length > 0 && plain.every((t) => PURE_MUSIC_TEXT_RE.test(t));
  }
  function isNoLyricsPayload(data) {
    if (!data || typeof data !== "object") return true;
    if (isPureMusicPayload(data)) return false;
    const yrcText = typeof data.yrc === "string" ? data.yrc : data?.yrc?.lyric || "";
    if (yrcText && yrcText.trim()) {
      const hasYrcLine = yrcText.split(/\r?\n/).some((l) => /^\[\d+,\d+\]/.test(l.trim()));
      if (hasYrcLine) return false;
    }
    const lrcText = typeof data.lrc === "string" ? data.lrc : data?.lrc?.lyric || "";
    if (!lrcText || !lrcText.trim()) return true;
    const entries = parseLrcEntries(lrcText);
    if (entries.length > 0) {
      return !entries.some((e) => Boolean(e.originalLyric && e.originalLyric.trim()));
    }
    const plain = parsePlainLines(lrcText);
    return plain.length === 0;
  }
  function computeLineMaxEndMs(lyrics, idx) {
    const line = lyrics[idx];
    const startMs = Math.max(0, Math.round(line?.time || 0));
    let hasBlankBetween = false;
    let nextNonEmptyTime = 0;
    let nextAnyTime = 0;
    for (let j = idx + 1; j < lyrics.length; j++) {
      const cand = lyrics[j];
      const t = Math.round(cand?.time || 0);
      if (t <= startMs) continue;
      if (!nextAnyTime) nextAnyTime = t;
      if (isBlankOrInterludeLine(cand)) {
        hasBlankBetween = true;
      } else {
        nextNonEmptyTime = t;
        break;
      }
    }
    if (hasBlankBetween) {
      if (nextNonEmptyTime > startMs) return nextNonEmptyTime;
      const baseEnd = line?.duration > 150 ? startMs + Math.round(line.duration) : nextAnyTime;
      return Math.max(baseEnd || startMs + 5e3, startMs + 5e3);
    }
    if (line?.duration > 150) {
      const byDur = startMs + Math.round(line.duration);
      return nextNonEmptyTime > startMs ? Math.min(byDur, nextNonEmptyTime) : byDur;
    }
    if (nextNonEmptyTime > startMs) return nextNonEmptyTime;
    return startMs + 5e3;
  }
  function makeDynamicWord(text, time, duration) {
    const item = { time, duration, flag: 0, word: text };
    if (CJK_CHAR_RE.test(text)) item.isCJK = true;
    if (/\s$/.test(text)) item.endsWithSpace = true;
    return item;
  }
  function buildDynamicLyricWords(words, maxEndMs) {
    const out = [];
    let nonPunctCount = 0;
    let clampedZeroCount = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!w) continue;
      const raw = String(w.w !== void 0 ? w.w : w.word ?? "");
      if (!raw) continue;
      const origStart = Number(w.t !== void 0 ? w.t : w.time ?? 0);
      let start = origStart;
      let dur = Math.max(0, Number(w.d !== void 0 ? w.d : w.duration ?? 0));
      let wasClampedZero = false;
      if (maxEndMs > 0) {
        if (start >= maxEndMs) {
          start = maxEndMs;
          dur = 0;
          wasClampedZero = true;
        } else if (start + dur > maxEndMs) {
          dur = Math.max(0, maxEndMs - start);
        }
      }
      const end = start + dur;
      let lead = "";
      let core = raw;
      let trail = "";
      const lm = core.match(LEADING_PUNCT_RE);
      if (lm) {
        lead = lm[1];
        core = lm[2];
      }
      if (core) {
        const tm = core.match(TRAILING_PUNCT_RE);
        if (tm) {
          core = tm[1];
          trail = tm[2] + tm[3];
        }
      }
      if (!core || !core.trim()) {
        out.push(makeDynamicWord(raw, start, 0));
        continue;
      }
      nonPunctCount++;
      if (wasClampedZero) clampedZeroCount++;
      if (lead) out.push(makeDynamicWord(lead, start, 0));
      out.push(makeDynamicWord(core, start, dur));
      if (trail) out.push(makeDynamicWord(trail, end, 0));
    }
    if (nonPunctCount >= 2 && clampedZeroCount / nonPunctCount >= 0.6) {
      return [];
    }
    let nextWordStart = null;
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].duration > 0) {
        nextWordStart = out[i].time;
      } else if (nextWordStart !== null) {
        out[i].time = nextWordStart;
      } else if (maxEndMs > 0 && out[i].time > maxEndMs) {
        out[i].time = maxEndMs;
      }
    }
    return out;
  }
  function alignedRecordToItems(alignedRec) {
    if (!alignedRec || !alignedRec.lines || typeof alignedRec.lines !== "object") return [];
    const items = [];
    const keys = Object.keys(alignedRec.lines);
    for (let i = 0; i < keys.length; i++) {
      const words = alignedRec.lines[keys[i]];
      if (!Array.isArray(words) || !words.length) continue;
      const joined = words.map((w) => String(w?.w ?? w?.word ?? "")).join("");
      items.push({
        t: Math.round(Number(words[0].t ?? words[0].time ?? 0)),
        text: joined,
        words
      });
    }
    return items;
  }
  function getLineAlignedEndMs(line) {
    if (!line || !Array.isArray(line.dynamicLyric) || line.dynamicLyric.length === 0) {
      return -1;
    }
    let maxEnd = -1;
    for (let i = 0; i < line.dynamicLyric.length; i++) {
      const w = line.dynamicLyric[i];
      if (!w) continue;
      const t = Math.round(Number(w.time ?? w.t ?? 0));
      const d = Math.max(0, Math.round(Number(w.duration ?? w.d ?? 0)));
      if (Number.isFinite(t) && t + d > maxEnd) {
        maxEnd = t + d;
      }
    }
    return maxEnd;
  }
  function reconcileBlankLinesAfterAlign(lyrics) {
    if (!Array.isArray(lyrics) || lyrics.length === 0) {
      return { lyrics: Array.isArray(lyrics) ? [] : [], changed: false, structuralChanged: false };
    }
    const out = [];
    let structuralChanged = false;
    let timeAdjusted = false;
    let i = 0;
    while (i < lyrics.length) {
      const line = lyrics[i];
      if (isBlankOrInterludeLine(line)) {
        out.push(Object.assign({}, line));
        i++;
        continue;
      }
      const cur = Object.assign({}, line);
      const curStart = Math.max(0, Math.round(Number(cur.time) || 0));
      const alignedEnd = getLineAlignedEndMs(cur);
      let k = i + 1;
      while (k < lyrics.length && isBlankOrInterludeLine(lyrics[k])) {
        k++;
      }
      if (k === i + 1 || alignedEnd < 0) {
        out.push(cur);
        i++;
        continue;
      }
      const nextNonBlankStart = k < lyrics.length ? Math.max(0, Math.round(Number(lyrics[k].time) || 0)) : -1;
      const keptBlanks = [];
      for (let j = i + 1; j < k; j++) {
        const b = lyrics[j];
        const bStart = Math.max(0, Math.round(Number(b.time) || 0));
        let bEnd = -1;
        if (j + 1 < k) {
          bEnd = Math.max(bStart, Math.round(Number(lyrics[j + 1].time) || 0));
        } else if (nextNonBlankStart >= 0) {
          bEnd = Math.max(bStart, nextNonBlankStart);
        } else if (Number(b.duration) > 0) {
          bEnd = bStart + Math.round(Number(b.duration));
        }
        if (alignedEnd <= bStart) {
          const untouched = Object.assign({}, b);
          if (bEnd >= 0) untouched.duration = Math.max(0, bEnd - bStart);
          keptBlanks.push(untouched);
        } else if (bEnd >= 0 && alignedEnd >= bEnd) {
          structuralChanged = true;
        } else {
          const shrunk = Object.assign({}, b, { time: alignedEnd });
          if (bEnd >= 0) {
            shrunk.duration = Math.max(0, bEnd - alignedEnd);
          }
          keptBlanks.push(shrunk);
          timeAdjusted = true;
        }
      }
      if (alignedEnd > curStart) {
        const desiredDur = alignedEnd - curStart;
        const curDur = Math.max(0, Math.round(Number(cur.duration) || 0));
        if (desiredDur > curDur) {
          const maxDur = nextNonBlankStart > curStart ? nextNonBlankStart - curStart : desiredDur;
          cur.duration = Math.min(desiredDur, maxDur);
        }
      }
      out.push(cur);
      for (let m = 0; m < keptBlanks.length; m++) {
        out.push(keptBlanks[m]);
      }
      i = k;
    }
    return {
      lyrics: out,
      changed: structuralChanged || timeAdjusted,
      structuralChanged
    };
  }
  function synthesizeYrcFromLrc(lrcText, cachedItemsOrRecord) {
    const entries = parseLrcEntries(lrcText);
    const cachedItems = Array.isArray(cachedItemsOrRecord) ? cachedItemsOrRecord : alignedRecordToItems(cachedItemsOrRecord);
    if (!entries.length || !cachedItems.length) return "";
    const used = /* @__PURE__ */ new Set();
    const builtLines = [];
    let matchedCount = 0;
    let eligibleCount = 0;
    for (let i = 0; i < entries.length; i++) {
      const line = entries[i];
      const startMs = Math.max(0, Math.round(line.time));
      const nextEntry = entries[i + 1];
      const rawSpan = nextEntry ? Math.max(0, Math.round(nextEntry.time) - startMs) : 0;
      if (!line.originalLyric) {
        builtLines.push({
          time: startMs,
          duration: rawSpan,
          originalLyric: "",
          isInterlude: true
        });
        continue;
      }
      if (!META_LINE_RE.test(line.originalLyric.trim())) eligibleCount++;
      const maxEndMs = computeLineMaxEndMs(entries, i);
      const targetNorm = normLyricText(line.originalLyric);
      let bestIdx = -1;
      let bestDiff = 2501;
      if (targetNorm) {
        for (let j = 0; j < cachedItems.length; j++) {
          if (used.has(j)) continue;
          if (normLyricText(cachedItems[j].text) !== targetNorm) continue;
          const diff = Math.abs((cachedItems[j].t || 0) - startMs);
          if (diff < bestDiff) {
            bestDiff = diff;
            bestIdx = j;
          }
        }
      }
      if (bestIdx >= 0) {
        used.add(bestIdx);
        const dynWords = buildDynamicLyricWords(cachedItems[bestIdx].words, maxEndMs);
        if (dynWords.length > 0) {
          matchedCount++;
          const lineStart = Math.max(0, Math.round(dynWords[0].time));
          let lineEnd = lineStart;
          for (let k = 0; k < dynWords.length; k++) {
            const wt = Math.max(0, Math.round(dynWords[k].time));
            const wd = Math.max(0, Math.round(dynWords[k].duration));
            if (wt + wd > lineEnd) lineEnd = wt + wd;
          }
          builtLines.push({
            time: lineStart,
            duration: Math.max(1, lineEnd - lineStart),
            originalLyric: line.originalLyric,
            dynamicLyric: dynWords
          });
          continue;
        }
      }
      const fallbackDur = Math.max(200, maxEndMs - startMs);
      builtLines.push({
        time: startMs,
        duration: fallbackDur,
        originalLyric: line.originalLyric,
        fallbackSingle: true
      });
    }
    if (matchedCount === 0) return "";
    if (eligibleCount >= 4 && matchedCount < eligibleCount - 1 && matchedCount < Math.ceil(eligibleCount * 0.85)) {
      return "";
    }
    const reconciled = reconcileBlankLinesAfterAlign(builtLines);
    const yrcLines = [];
    for (let i = 0; i < reconciled.lyrics.length; i++) {
      const item = reconciled.lyrics[i];
      if (isBlankOrInterludeLine(item)) {
        const bt = Math.max(0, Math.round(item.time || 0));
        const bd = Math.max(0, Math.round(item.duration || 0));
        yrcLines.push(`[${bt},${bd}]`);
        continue;
      }
      if (Array.isArray(item.dynamicLyric) && item.dynamicLyric.length > 0) {
        const lineStart = Math.max(0, Math.round(item.dynamicLyric[0].time));
        let lineEnd = lineStart;
        const chunks = [];
        for (let k = 0; k < item.dynamicLyric.length; k++) {
          const w = item.dynamicLyric[k];
          const wt = Math.max(0, Math.round(w.time));
          const wd = Math.max(0, Math.round(w.duration));
          if (wt + wd > lineEnd) lineEnd = wt + wd;
          chunks.push(`(${wt},${wd},0)${w.word}`);
        }
        const lineDur = Math.max(1, lineEnd - lineStart);
        yrcLines.push(`[${lineStart},${lineDur}]${chunks.join("")}`);
      } else {
        const st = Math.max(0, Math.round(item.time || 0));
        const dur = Math.max(200, Math.round(item.duration || 200));
        yrcLines.push(`[${st},${dur}](${st},${dur},0)${item.originalLyric}`);
      }
    }
    return yrcLines.join("\n");
  }
  function formatLrcTimestamp(ms) {
    const safe = Math.max(0, Math.round(ms));
    const min = String(Math.floor(safe / 6e4)).padStart(2, "0");
    const sec = String(Math.floor(safe % 6e4 / 1e3)).padStart(2, "0");
    const milli = String(safe % 1e3).padStart(3, "0");
    return `[${min}:${sec}.${milli}]`;
  }
  function normalizeEntriesLikeRnpn(entries) {
    const result = [];
    let isSpace = false;
    for (let i = 0; i < entries.length; i++) {
      const cur = entries[i];
      if (!cur.originalLyric || !cur.originalLyric.trim()) {
        const next = entries[i + 1];
        if (next && next.time - cur.time > 5e3 && !isSpace) {
          result.push(cur);
          isSpace = true;
        }
      } else {
        isSpace = false;
        result.push(cur);
      }
    }
    while (result.length && !result[0].originalLyric) {
      result.shift();
    }
    if (result.length && result[0].time > 5e3) {
      result.unshift({ time: 500, originalLyric: "", isInterlude: true });
    }
    return result;
  }
  function synthesizeLrcFromLines(lrcText, linesMapOrRecord) {
    const entries = parseLrcEntries(lrcText);
    if (!entries.length) return "";
    const isRecordWrapper = linesMapOrRecord && typeof linesMapOrRecord === "object" && !(linesMapOrRecord instanceof Map) && !Array.isArray(linesMapOrRecord) && linesMapOrRecord.lines && typeof linesMapOrRecord.lines === "object";
    const linesMap = isRecordWrapper ? linesMapOrRecord.lines : linesMapOrRecord;
    const expectedLrcHash = isRecordWrapper ? String(linesMapOrRecord.lrcHash || "") : "";
    if (!linesMap) return "";
    const getMappedText = (idx) => {
      if (linesMap instanceof Map) return linesMap.get(idx);
      if (Array.isArray(linesMap)) return linesMap[idx];
      return linesMap[String(idx)];
    };
    const processed = normalizeEntriesLikeRnpn(entries);
    let targetEntries = entries;
    if (expectedLrcHash) {
      if (computeLrcHash(processed, false) === expectedLrcHash) {
        targetEntries = processed;
      } else if (computeLrcHash(entries, false) === expectedLrcHash) {
        targetEntries = entries;
      }
    } else if (processed.length !== entries.length && processed[0] && !processed[0].originalLyric && !getMappedText(0) && getMappedText(1)) {
      targetEntries = processed;
    }
    let eligibleCount = 0;
    let matchedCount = 0;
    const outLines = [];
    for (let i = 0; i < targetEntries.length; i++) {
      const entry = targetEntries[i];
      if (!entry.originalLyric || !entry.originalLyric.trim() || isLyricMetadata(entry.originalLyric)) {
        continue;
      }
      eligibleCount++;
      const text = String(getMappedText(i) || "").trim();
      if (text) {
        matchedCount++;
        outLines.push(`${formatLrcTimestamp(entry.time)}${text}`);
      }
    }
    if (matchedCount === 0 || eligibleCount === 0) return "";
    if (matchedCount < eligibleCount && matchedCount < Math.ceil(eligibleCount * 0.5)) {
      return "";
    }
    return outLines.join("\n");
  }
  var STRIP_BRACKET_RE = /\([^)]*\)|（[^）]*）|\[[^\]]*\]|【[^】]*】/g;
  var KANA_RE = /[\u3040-\u309F\u30A0-\u30FF]/g;
  var HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g;
  var OTHER_FOREIGN_SCRIPT_RE = /[\u0400-\u04FF\u0E00-\u0E7F\u0600-\u06FF\u0900-\u097F\u0370-\u03FF]/g;
  var HANZI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/g;
  var LATIN_CHAR_RE = /[A-Za-z\u00C0-\u024F]/g;
  var ENGLISH_WORD_RE = /[A-Za-z\u00C0-\u024F]{2,}/g;
  function isForeignLine(text) {
    const cleaned = String(text || "").replace(STRIP_BRACKET_RE, " ").trim();
    if (!cleaned) return false;
    const kanaMatches = (cleaned.match(KANA_RE) || []).filter((ch) => ch !== "\u30FC");
    if (kanaMatches.length > 0) return true;
    const hangulMatches = cleaned.match(HANGUL_RE) || [];
    if (hangulMatches.length > 0) return true;
    const otherScriptMatches = cleaned.match(OTHER_FOREIGN_SCRIPT_RE) || [];
    if (otherScriptMatches.length >= 2) return true;
    const hanziCount = (cleaned.match(HANZI_RE) || []).length;
    const latinCount = (cleaned.match(LATIN_CHAR_RE) || []).length;
    if (hanziCount === 0 && latinCount >= 3) return true;
    if (hanziCount > 0 && latinCount > hanziCount * 2) {
      const enWords = cleaned.match(ENGLISH_WORD_RE) || [];
      if (enWords.length >= 3) return true;
    }
    return false;
  }
  function detectForeignLyrics(lines, { threshold = 2 } = {}) {
    if (!Array.isArray(lines) || lines.length === 0) {
      return { isPureMusic: true, foreignLineCount: 0, isForeign: false, eligibleLineCount: 0 };
    }
    const pureMusic = isPureMusicLines(lines);
    if (pureMusic) {
      return { isPureMusic: true, foreignLineCount: 0, isForeign: false, eligibleLineCount: 0 };
    }
    let eligibleLineCount = 0;
    let foreignLineCount = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isBlankOrInterludeLine(line)) continue;
      const text = String(line.originalLyric || "").trim();
      if (!text || isLyricMetadata(text)) continue;
      eligibleLineCount++;
      if (isForeignLine(text)) {
        foreignLineCount++;
      }
    }
    const safeThreshold = Math.max(1, Math.round(Number(threshold) || 2));
    return {
      isPureMusic: false,
      foreignLineCount,
      isForeign: foreignLineCount >= safeThreshold,
      eligibleLineCount
    };
  }
  function countFieldLyrics(lines, field) {
    if (!Array.isArray(lines) || !lines.length) return false;
    let eligible = 0;
    let present = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isBlankOrInterludeLine(line)) continue;
      const text = String(line.originalLyric || "").trim();
      if (!text || isLyricMetadata(text)) continue;
      eligible++;
      if (String(line[field] || "").trim()) {
        present++;
      }
    }
    if (eligible === 0) return false;
    return present >= 2 || present / eligible >= 0.3;
  }
  function hasOfficialTranslation(lines) {
    return countFieldLyrics(lines, "translatedLyric");
  }
  function hasOfficialRomanization(lines) {
    return countFieldLyrics(lines, "romanLyric");
  }

  // src/core/lyric-editor-codec.js
  var LRC_HEADER_TAG_RE = /^\[(ar|al|ti|au|length|by|offset|re|tool|ve|la|id|kana):[^\]]*\]$/i;
  var TIME_TOKEN_RE = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/;
  var SUSPECT_TIME_RE = /^\[(\d{1,3}:[^\]]*)\]/;
  var TRANS_TAG_RE = /^\[(译|tr|t)\](?:\s)?/i;
  var ROMAN_TAG_RE = /^\[(音|ro|r)\](?:\s)?/i;
  function formatEditorTimestamp(ms, { centiseconds = false } = {}) {
    const safe = Math.max(0, Math.round(Number(ms) || 0));
    const min = String(Math.floor(safe / 6e4)).padStart(2, "0");
    const sec = String(Math.floor(safe % 6e4 / 1e3)).padStart(2, "0");
    if (centiseconds) {
      const cs = Math.floor(safe % 1e3 / 10);
      return `[${min}:${sec}.${String(cs).padStart(2, "0")}]`;
    }
    const milli = String(safe % 1e3).padStart(3, "0");
    return `[${min}:${sec}.${milli}]`;
  }
  function parseTimestampMatch(minStr, secStr, fracStr) {
    const min = parseInt(minStr, 10);
    const sec = parseInt(secStr, 10);
    if (!Number.isFinite(min) || !Number.isFinite(sec) || sec >= 60) {
      return -1;
    }
    const frac = fracStr || "0";
    const ms = frac.length === 1 ? parseInt(frac, 10) * 100 : frac.length === 2 ? parseInt(frac, 10) * 10 : parseInt(frac.slice(0, 3), 10);
    if (!Number.isFinite(ms)) return -1;
    return min * 6e4 + sec * 1e3 + ms;
  }
  function formatLyricsForAudioTag(lyrics, unsynced = false) {
    if (!Array.isArray(lyrics) || lyrics.length === 0) return "";
    const out = [];
    for (let i = 0; i < lyrics.length; i++) {
      const line = lyrics[i];
      if (!line) continue;
      const isBlank = isBlankOrInterludeLine(line);
      const orig = isBlank ? "" : String(line.originalLyric || "").replace(/[\r\n]+/g, " ").trim();
      const trans = isBlank ? "" : String(line.translatedLyric || "").replace(/[\r\n]+/g, " ").trim();
      if (unsynced || line.unsynced) {
        out.push(orig);
        if (trans) out.push(trans);
      } else {
        const ts = formatEditorTimestamp(line.time, { centiseconds: true });
        out.push(`${ts}${orig}`);
        if (trans) out.push(`${ts}${trans}`);
      }
    }
    return out.join("\n");
  }
  function serializeLyricsForEditor(lyrics, unsynced = false) {
    if (!Array.isArray(lyrics) || lyrics.length === 0) return "";
    const out = [];
    for (let i = 0; i < lyrics.length; i++) {
      const line = lyrics[i];
      if (!line) continue;
      const isBlank = isBlankOrInterludeLine(line);
      const orig = isBlank ? "" : String(line.originalLyric || "").replace(/[\r\n]+/g, " ").trim();
      const trans = isBlank ? "" : String(line.translatedLyric || "").replace(/[\r\n]+/g, " ").trim();
      if (unsynced || line.unsynced) {
        out.push(orig);
        if (trans) out.push(`[\u8BD1] ${trans}`);
      } else {
        const ts = formatEditorTimestamp(line.time, { centiseconds: false });
        out.push(`${ts}${orig}`);
        if (trans) out.push(`${ts}${trans}`);
      }
    }
    return out.join("\n");
  }
  function parseEditedLyrics(rawText) {
    const text = String(rawText ?? "");
    const rawLines = text.split(/\r?\n/);
    const origEntries = [];
    const transEntries = [];
    const romanEntries = [];
    const warnings = [];
    const seenOrigTimeCounts = /* @__PURE__ */ new Map();
    let hasAnyTimestamp = false;
    let lastOrigOrder = -1;
    for (let i = 0; i < rawLines.length; i++) {
      const lineNum = i + 1;
      const trimmed = rawLines[i].trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("#") || trimmed.startsWith("//")) continue;
      if (LRC_HEADER_TAG_RE.test(trimmed)) continue;
      let rest = trimmed;
      const times = [];
      let hasBadTime = false;
      while (rest.startsWith("[")) {
        const tm = rest.match(TIME_TOKEN_RE);
        if (tm) {
          const parsedMs = parseTimestampMatch(tm[1], tm[2], tm[3]);
          if (parsedMs >= 0) {
            times.push(parsedMs);
            rest = rest.slice(tm[0].length);
            continue;
          }
          hasBadTime = true;
          warnings.push({
            lineNumber: lineNum,
            message: `\u7B2C ${lineNum} \u884C\u65F6\u95F4\u6233\u79D2\u6570\u8D85\u51FA\u8303\u56F4\uFF1A${tm[0]}`
          });
          rest = rest.slice(tm[0].length);
          continue;
        }
        if (TRANS_TAG_RE.test(rest) || ROMAN_TAG_RE.test(rest)) {
          break;
        }
        const sm = rest.match(SUSPECT_TIME_RE);
        if (sm && !LRC_HEADER_TAG_RE.test(sm[0])) {
          hasBadTime = true;
          warnings.push({
            lineNumber: lineNum,
            message: `\u7B2C ${lineNum} \u884C\u65F6\u95F4\u6233\u683C\u5F0F\u65E0\u6548\uFF1A${sm[0]}`
          });
          rest = rest.slice(sm[0].length);
          continue;
        }
        break;
      }
      rest = rest.replace(/^\s+/, "");
      let role = "orig";
      const trMatch = rest.match(TRANS_TAG_RE);
      if (trMatch) {
        role = "trans";
        rest = rest.slice(trMatch[0].length).trim();
      } else {
        const roMatch = rest.match(ROMAN_TAG_RE);
        if (roMatch) {
          role = "roman";
          rest = rest.slice(roMatch[0].length).trim();
        } else {
          rest = rest.trim();
        }
      }
      if (!rest) {
        if (role === "orig" && times.length > 0) {
          hasAnyTimestamp = true;
          for (let t = 0; t < times.length; t++) {
            lastOrigOrder = origEntries.length;
            origEntries.push({
              order: lastOrigOrder,
              time: times[t],
              hasTime: true,
              originalLyric: "",
              isInterlude: true
            });
          }
        }
        continue;
      }
      if (role === "orig") {
        if (times.length > 0) {
          hasAnyTimestamp = true;
          for (let t = 0; t < times.length; t++) {
            const tsVal = times[t];
            const seenCount = seenOrigTimeCounts.get(tsVal) || 0;
            if (seenCount === 1) {
              seenOrigTimeCounts.set(tsVal, 2);
              transEntries.push({
                time: tsVal,
                hasTime: true,
                prevOrigOrder: lastOrigOrder,
                text: rest,
                lineNumber: lineNum
              });
            } else {
              seenOrigTimeCounts.set(tsVal, seenCount + 1);
              lastOrigOrder = origEntries.length;
              origEntries.push({
                order: lastOrigOrder,
                time: tsVal,
                hasTime: true,
                originalLyric: rest
              });
            }
          }
        } else {
          lastOrigOrder = origEntries.length;
          origEntries.push({
            order: lastOrigOrder,
            time: null,
            hasTime: false,
            originalLyric: rest
          });
          if (!hasBadTime && hasAnyTimestamp) {
            warnings.push({
              lineNumber: lineNum,
              message: `\u7B2C ${lineNum} \u884C\u7F3A\u5C11\u65F6\u95F4\u6233\uFF0C\u5C06\u6309\u4E0A\u4E0B\u6587\u987A\u5E8F\u5F52\u4F4D`
            });
          }
        }
      } else if (role === "trans") {
        if (times.length > 0) {
          for (let t = 0; t < times.length; t++) {
            transEntries.push({
              time: times[t],
              hasTime: true,
              prevOrigOrder: lastOrigOrder,
              text: rest,
              lineNumber: lineNum
            });
          }
        } else {
          transEntries.push({
            time: null,
            hasTime: false,
            prevOrigOrder: lastOrigOrder,
            text: rest,
            lineNumber: lineNum
          });
        }
      } else {
        if (times.length > 0) {
          for (let t = 0; t < times.length; t++) {
            romanEntries.push({
              time: times[t],
              hasTime: true,
              prevOrigOrder: lastOrigOrder,
              text: rest,
              lineNumber: lineNum
            });
          }
        } else {
          romanEntries.push({
            time: null,
            hasTime: false,
            prevOrigOrder: lastOrigOrder,
            text: rest,
            lineNumber: lineNum
          });
        }
      }
    }
    const unsynced = !hasAnyTimestamp;
    const lines = [];
    const origOrderToLineIdx = /* @__PURE__ */ new Map();
    if (unsynced) {
      for (let i = 0; i < origEntries.length; i++) {
        const e = origEntries[i];
        origOrderToLineIdx.set(e.order, i);
        lines.push({
          time: i === 0 ? 0 : 999999999,
          duration: 0,
          originalLyric: e.originalLyric,
          unsynced: true
        });
      }
    } else {
      let prevT = 0;
      const normalized = origEntries.map((e) => {
        const t = e.hasTime ? e.time : prevT;
        prevT = t;
        return {
          order: e.order,
          time: t,
          originalLyric: e.originalLyric,
          isInterlude: Boolean(e.isInterlude || !e.originalLyric)
        };
      });
      normalized.sort((a, b) => a.time !== b.time ? a.time - b.time : a.order - b.order);
      for (let i = 0; i < normalized.length; i++) {
        const cur = normalized[i];
        const next = normalized[i + 1];
        const dur = next ? Math.max(0, next.time - cur.time) : cur.isInterlude ? 0 : 5e3;
        origOrderToLineIdx.set(cur.order, i);
        const item = {
          time: cur.time,
          duration: dur,
          originalLyric: cur.originalLyric
        };
        if (cur.isInterlude) item.isInterlude = true;
        lines.push(item);
      }
    }
    function attachSecondary(entries, fieldName) {
      const map = {};
      for (let i = 0; i < entries.length; i++) {
        const item = entries[i];
        if (!lines.length) {
          warnings.push({
            lineNumber: item.lineNumber,
            message: `\u7B2C ${item.lineNumber} \u884C\u672A\u627E\u5230\u5BF9\u5E94\u7684\u539F\u8BCD\u884C`
          });
          continue;
        }
        let targetIdx = -1;
        if (!unsynced && item.hasTime) {
          let bestExact = -1;
          let bestExactDiff = 51;
          let bestExactOrderDist = Infinity;
          const preferredIdx = origOrderToLineIdx.has(item.prevOrigOrder) ? origOrderToLineIdx.get(item.prevOrigOrder) : -1;
          for (let j = 0; j < lines.length; j++) {
            if (lines[j].isInterlude || !lines[j].originalLyric) continue;
            const diff = Math.abs(lines[j].time - item.time);
            if (diff > 50) continue;
            const alreadyHas = Boolean(lines[j][fieldName]);
            const orderDist = preferredIdx >= 0 ? Math.abs(j - preferredIdx) : j;
            if (bestExact < 0) {
              bestExact = j;
              bestExactDiff = diff;
              bestExactOrderDist = orderDist;
            } else {
              const bestAlreadyHas = Boolean(lines[bestExact][fieldName]);
              if (bestAlreadyHas && !alreadyHas) {
                bestExact = j;
                bestExactDiff = diff;
                bestExactOrderDist = orderDist;
              } else if (bestAlreadyHas === alreadyHas) {
                if (diff < bestExactDiff || diff === bestExactDiff && orderDist < bestExactOrderDist) {
                  bestExact = j;
                  bestExactDiff = diff;
                  bestExactOrderDist = orderDist;
                }
              }
            }
          }
          if (bestExact >= 0) {
            targetIdx = bestExact;
          } else {
            let bestNear = -1;
            let bestNearDiff = Infinity;
            for (let j = 0; j < lines.length; j++) {
              if (lines[j].isInterlude || !lines[j].originalLyric) continue;
              const diff = Math.abs(lines[j].time - item.time);
              if (diff < bestNearDiff) {
                bestNearDiff = diff;
                bestNear = j;
              }
            }
            targetIdx = bestNear;
          }
        } else if (origOrderToLineIdx.has(item.prevOrigOrder)) {
          targetIdx = origOrderToLineIdx.get(item.prevOrigOrder);
        } else {
          warnings.push({
            lineNumber: item.lineNumber,
            message: `\u7B2C ${item.lineNumber} \u884C\u7F3A\u5C11\u5BF9\u5E94\u7684\u539F\u8BCD\u884C`
          });
          continue;
        }
        if (targetIdx >= 0 && targetIdx < lines.length) {
          lines[targetIdx][fieldName] = lines[targetIdx][fieldName] ? `${lines[targetIdx][fieldName]} / ${item.text}` : item.text;
          map[String(targetIdx)] = lines[targetIdx][fieldName];
        }
      }
      return map;
    }
    const translatedLines = attachSecondary(transEntries, "translatedLyric");
    const romanizedLines = attachSecondary(romanEntries, "romanLyric");
    const plainLines = lines.filter((l) => !l.isInterlude && l.originalLyric).map((l) => l.originalLyric);
    const blankCount = lines.filter((l) => l.isInterlude || !l.originalLyric).length;
    const syncedLrc = unsynced ? plainLines.join("\n") : lines.map((l) => `${formatEditorTimestamp(l.time)}${l.originalLyric || ""}`).join("\n");
    return {
      lines,
      unsynced,
      syncedLrc,
      plainLines,
      translatedLines,
      romanizedLines,
      warnings,
      stats: {
        originalCount: plainLines.length,
        blankCount,
        translatedCount: Object.keys(translatedLines).length,
        romanizedCount: Object.keys(romanizedLines).length,
        warningCount: warnings.length,
        unsynced
      }
    };
  }
  function tokenizeLyricLineForHighlight(line, { roleHint = "" } = {}) {
    const raw = String(line ?? "");
    if (!raw) return [];
    const leadSpaceMatch = raw.match(/^(\s*)/);
    const leadSpace = leadSpaceMatch ? leadSpaceMatch[1] : "";
    let rest = raw.slice(leadSpace.length);
    const tokens = [];
    if (leadSpace) tokens.push({ type: "text", text: leadSpace });
    if (!rest) return tokens;
    if (rest.startsWith("#") || rest.startsWith("//")) {
      tokens.push({ type: "comment", text: rest });
      return tokens;
    }
    if (LRC_HEADER_TAG_RE.test(rest.trim())) {
      tokens.push({ type: "meta", text: rest });
      return tokens;
    }
    while (rest.startsWith("[")) {
      const tm = rest.match(TIME_TOKEN_RE);
      if (tm) {
        const ms = parseTimestampMatch(tm[1], tm[2], tm[3]);
        tokens.push({ type: ms >= 0 ? "time" : "time-invalid", text: tm[0] });
        rest = rest.slice(tm[0].length);
        continue;
      }
      if (TRANS_TAG_RE.test(rest) || ROMAN_TAG_RE.test(rest)) {
        break;
      }
      const sm = rest.match(SUSPECT_TIME_RE);
      if (sm && !LRC_HEADER_TAG_RE.test(sm[0])) {
        tokens.push({ type: "time-invalid", text: sm[0] });
        rest = rest.slice(sm[0].length);
        continue;
      }
      break;
    }
    const midSpaceMatch = rest.match(/^(\s+)/);
    if (midSpaceMatch) {
      tokens.push({ type: "text", text: midSpaceMatch[1] });
      rest = rest.slice(midSpaceMatch[1].length);
    }
    const trMatch = rest.match(TRANS_TAG_RE);
    if (trMatch) {
      tokens.push({ type: "tag-trans", text: trMatch[0] });
      const body = rest.slice(trMatch[0].length);
      if (body) tokens.push({ type: "text-trans", text: body });
      return tokens;
    }
    const roMatch = rest.match(ROMAN_TAG_RE);
    if (roMatch) {
      tokens.push({ type: "tag-roman", text: roMatch[0] });
      const body = rest.slice(roMatch[0].length);
      if (body) tokens.push({ type: "text-roman", text: body });
      return tokens;
    }
    if (rest) {
      if (roleHint === "trans") {
        tokens.push({ type: "text-trans", text: rest });
      } else if (roleHint === "roman") {
        tokens.push({ type: "text-roman", text: rest });
      } else {
        const isMeta = META_LINE_RE.test(rest.trim()) || isLyricMetadata(rest.trim());
        tokens.push({ type: isMeta ? "meta" : "text", text: rest });
      }
    }
    return tokens;
  }
  function tokenizeDocumentForHighlight(rawText) {
    const lines = String(rawText ?? "").split("\n");
    const seenTimeCounts = /* @__PURE__ */ new Map();
    const out = new Array(lines.length);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      let roleHint = "";
      if (trimmed && !trimmed.startsWith("#") && !trimmed.startsWith("//") && !LRC_HEADER_TAG_RE.test(trimmed)) {
        let rest = trimmed;
        const times = [];
        while (rest.startsWith("[")) {
          const tm = rest.match(TIME_TOKEN_RE);
          if (tm) {
            const ms = parseTimestampMatch(tm[1], tm[2], tm[3]);
            if (ms >= 0) times.push(ms);
            rest = rest.slice(tm[0].length);
            continue;
          }
          if (TRANS_TAG_RE.test(rest) || ROMAN_TAG_RE.test(rest)) break;
          const sm = rest.match(SUSPECT_TIME_RE);
          if (sm && !LRC_HEADER_TAG_RE.test(sm[0])) {
            rest = rest.slice(sm[0].length);
            continue;
          }
          break;
        }
        rest = rest.trim();
        if (times.length > 0 && rest && !TRANS_TAG_RE.test(rest) && !ROMAN_TAG_RE.test(rest)) {
          let allSecond = true;
          for (let t = 0; t < times.length; t++) {
            const c = seenTimeCounts.get(times[t]) || 0;
            if (c !== 1) allSecond = false;
          }
          if (allSecond) {
            roleHint = "trans";
            for (let t = 0; t < times.length; t++) {
              seenTimeCounts.set(times[t], 2);
            }
          } else {
            for (let t = 0; t < times.length; t++) {
              const c = seenTimeCounts.get(times[t]) || 0;
              seenTimeCounts.set(times[t], c + 1);
            }
          }
        }
      }
      out[i] = tokenizeLyricLineForHighlight(line, { roleHint });
    }
    return out;
  }

  // src/core/models.js
  var models_exports = {};
  __export(models_exports, {
    M3_RESERVED_MODEL_SUBDIRS: () => M3_RESERVED_MODEL_SUBDIRS,
    MODEL_PROFILES: () => MODEL_PROFILES,
    ONNX_RUNTIME_PROFILE: () => ONNX_RUNTIME_PROFILE,
    buildOrtDownloadItem: () => buildOrtDownloadItem,
    deleteModelFiles: () => deleteModelFiles,
    deleteProfileFiles: () => deleteProfileFiles,
    getActiveMirrorKey: () => getActiveMirrorKey,
    getActiveModelDir: () => getActiveModelDir,
    getActiveProfile: () => getActiveProfile,
    getMirrorKeyForProfile: () => getMirrorKeyForProfile,
    getModelDirForProfile: () => getModelDirForProfile,
    getProfileById: () => getProfileById,
    getRuntimeDir: () => getRuntimeDir,
    isOrtRuntimePresent: () => isOrtRuntimePresent,
    resolveProfileId: () => resolveProfileId,
    startModelDownload: () => startModelDownload,
    startProfileDownload: () => startProfileDownload
  });

  // src/core/native-bridge.js
  var native_bridge_exports = {};
  __export(native_bridge_exports, {
    checkNativeAvailable: () => checkNativeAvailable,
    findBestCacheAudio: () => findBestCacheAudio,
    findPlayheadLineIndex: () => findPlayheadLineIndex,
    getCurrentPlayTimeMs: () => getCurrentPlayTimeMs,
    getNcmAudioCacheDir: () => getNcmAudioCacheDir,
    getNcmStore: () => getNcmStore,
    getPlayingSongId: () => getPlayingSongId,
    getPlayingSongMeta: () => getPlayingSongMeta,
    isNativeAvailable: () => isNativeAvailable,
    localAsrCancel: () => localAsrCancel,
    localAsrPoll: () => localAsrPoll,
    localAsrStart: () => localAsrStart,
    nativeCall: () => nativeCall,
    nativeCallJson: () => nativeCallJson,
    readNcmCacheContiguousSize: () => readNcmCacheContiguousSize,
    resolveAudioSource: () => resolveAudioSource,
    resolveLocalAudioFile: () => resolveLocalAudioFile,
    syncNativeConfig: () => syncNativeConfig,
    writeLyricsTag: () => writeLyricsTag
  });
  var nativeAvailable = false;
  function nativeCall(id, args = []) {
    try {
      if (typeof betterncm_native === "undefined" || !betterncm_native.native_plugin?.call) {
        return null;
      }
      return betterncm_native.native_plugin.call(id, args);
    } catch (err) {
      console.warn("[LyricForge] nativeCall \u5931\u8D25:", id, err);
      return null;
    }
  }
  function nativeCallJson(id, args = []) {
    const raw = nativeCall(id, args);
    if (!raw || typeof raw !== "string") return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  function checkNativeAvailable() {
    try {
      const list = typeof betterncm_native !== "undefined" && betterncm_native.native_plugin?.getRegisteredAPIs?.() || [];
      nativeAvailable = Array.isArray(list) && list.includes("lyricforge.status");
      if (!nativeAvailable) {
        const st = nativeCallJson("lyricforge.status");
        nativeAvailable = Boolean(st && typeof st.modelReady === "boolean");
      }
    } catch {
      nativeAvailable = false;
    }
    return nativeAvailable;
  }
  function isNativeAvailable() {
    return nativeAvailable;
  }
  function syncNativeConfig(cfgOverride = null, pathsOverride = null) {
    if (!nativeAvailable && !checkNativeAvailable()) return false;
    const cfg = cfgOverride || getConfig();
    const paths = pathsOverride || getPaths();
    const modelsRoot = paths.modelsRoot || "";
    const profile = getActiveProfile(cfg);
    const modelDir = getActiveModelDir(cfg, modelsRoot);
    const nvsDir = getModelDirForProfile("nvs_m_v1", modelsRoot);
    const vadDir = getModelDirForProfile("silero_vad", modelsRoot);
    const vadPath = vadDir ? `${vadDir}\\silero_vad.onnx` : "";
    const svDir = getModelDirForProfile("sense_voice", modelsRoot);
    const qwenAsrDir = getModelDirForProfile("qwen3_asr", modelsRoot);
    const rawNvsModel = String(cfg?.generate?.nvsModel || "").trim().toLowerCase();
    const nvsModel = rawNvsModel === "nvs-p-v5" || rawNvsModel === "nvs_p_v5" || rawNvsModel === "nvs-p-v1" || rawNvsModel === "nvs_p_v1" ? "nvs-p-v5" : "nvs-m-v1";
    const rawVadThresh = Number(cfg?.generate?.vadThreshold);
    const vadThreshold = Number.isFinite(rawVadThresh) ? Math.min(0.9, Math.max(0.1, rawVadThresh)) : 0.45;
    const rawMaxVocal = cfg?.cache?.maxVocalCount;
    const maxVocalCacheFiles = rawMaxVocal === 0 ? 0 : Number.isFinite(Number(rawMaxVocal)) && Number(rawMaxVocal) > 0 ? Math.round(Number(rawMaxVocal)) : 30;
    const res = nativeCallJson("lyricforge.configure", [
      JSON.stringify({
        modelType: profile.id,
        modelDir,
        runtimeDir: paths.runtimeDir || "",
        vocalCacheDir: paths.vocalCacheDir || "",
        maxVocalCacheFiles,
        numThreads: cfg?.align?.numThreads || 2,
        idleUnloadSec: Math.max(60, (cfg?.align?.idleUnloadMin || 5) * 60),
        nvsModel,
        nvsDir,
        vadPath,
        svDir,
        qwenAsrDir,
        vadThreshold
      })
    ]);
    return Boolean(res && res.ok);
  }
  function localAsrStart(reqObj) {
    if (!nativeAvailable && !checkNativeAvailable()) {
      return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "\u539F\u751F\u6A21\u5757\u672A\u52A0\u8F7D" };
    }
    const payload = typeof reqObj === "string" ? reqObj : JSON.stringify(reqObj || {});
    return nativeCallJson("lyricforge.local_asr_start", [payload]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "\u8C03\u7528 lyricforge.local_asr_start \u5931\u8D25"
    };
  }
  function localAsrPoll(jobId) {
    if (!nativeAvailable && !checkNativeAvailable()) {
      return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "\u539F\u751F\u6A21\u5757\u672A\u52A0\u8F7D" };
    }
    return nativeCallJson("lyricforge.local_asr_poll", [Number(jobId) || 0]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "\u8C03\u7528 lyricforge.local_asr_poll \u5931\u8D25"
    };
  }
  function localAsrCancel(jobId = 0) {
    if (!nativeAvailable && !checkNativeAvailable()) {
      return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "\u539F\u751F\u6A21\u5757\u672A\u52A0\u8F7D" };
    }
    return nativeCallJson("lyricforge.local_asr_cancel", [Number(jobId) || 0]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "\u8C03\u7528 lyricforge.local_asr_cancel \u5931\u8D25"
    };
  }
  function writeLyricsTag(audioPath, lyrics) {
    if (!nativeAvailable && !checkNativeAvailable()) {
      return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "\u539F\u751F\u6A21\u5757\u672A\u52A0\u8F7D" };
    }
    const payload = JSON.stringify({
      audioPath: String(audioPath || ""),
      lyrics: String(lyrics || "")
    });
    return nativeCallJson("lyricforge.write_lyrics_tag", [payload]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "\u8C03\u7528 lyricforge.write_lyrics_tag \u5931\u8D25"
    };
  }
  function getNcmAudioCacheDir() {
    return getPaths().ncmAudioCacheDir || "";
  }
  function getNcmStore() {
    try {
      const root = document.getElementById("root")?._reactRootContainer?._internalRoot?.current;
      if (!root) return null;
      const queue = [root];
      for (let i = 0; queue.length && i < 180; i++) {
        const fiber = queue.shift();
        const store = fiber?.memoizedProps?.store || fiber?.memoizedState?.element?.props?.store;
        if (store && typeof store.getState === "function") return store;
        if (fiber?.child) queue.push(fiber.child);
        if (fiber?.sibling) queue.push(fiber.sibling);
      }
    } catch {
    }
    return null;
  }
  function getPlayingSongId() {
    try {
      const st = getNcmStore()?.getState?.();
      const id = st?.playing?.resourceTrackId || st?.playing?.curTrack?.id || st?.playing?.curPlaying?.id || "";
      if (id && String(id) !== "0") return String(id);
    } catch {
    }
    try {
      const cur = window.currentLyrics;
      if (cur?.songId && String(cur.songId) !== "0") return String(cur.songId);
      const hashId = String(cur?.hash || "").split("-")[0];
      if (hashId && hashId !== "0") return hashId;
    } catch {
    }
    return "";
  }
  function getPlayingSongMeta() {
    const songId = getPlayingSongId();
    let title = "";
    let artist = "";
    let album = "";
    try {
      const st = getNcmStore()?.getState?.();
      const track = st?.playing?.curTrack || st?.playing?.curPlaying?.track || st?.playing?.curPlaying;
      if (track) {
        title = String(track.name || track.title || track.localTrack?.name || "");
        const arList = track.artists || track.ar;
        if (Array.isArray(arList) && arList.length) {
          artist = arList.map((a) => a?.name || "").filter(Boolean).join(" / ");
        } else if (track.artistName) {
          artist = String(track.artistName);
        } else if (track.localTrack?.artist) {
          artist = String(track.localTrack.artist);
        }
        album = String(track.album?.name || track.al?.name || track.localTrack?.album || "");
      }
    } catch {
    }
    return { songId, title, artist, album };
  }
  function getCurrentPlayTimeMs() {
    try {
      const slider = document.querySelector("footer.should-hide-under-vinyl-mode #page_pc_mini_bar .slider-default");
      if (!slider) return 0;
      const input = slider.querySelector('input[type="range"]');
      const duration = Number(input?.max);
      const pct = parseFloat(slider.style.getPropertyValue("--track-precent"));
      if (duration > 0 && Number.isFinite(pct)) return Math.round(duration * pct * 10);
      if (input && Number.isFinite(input.valueAsNumber)) return Math.round(input.valueAsNumber * 1e3);
    } catch {
    }
    return 0;
  }
  function findPlayheadLineIndex(lyrics, nowMs) {
    if (!Array.isArray(lyrics) || !lyrics.length) return 0;
    let best = 0;
    for (let i = 0; i < lyrics.length; i++) {
      if ((lyrics[i].time || 0) <= nowMs) best = i;
      else break;
    }
    return best;
  }
  function readNcmCacheContiguousSize(ucPath, fileSize, ucProps = null) {
    try {
      const idxPath = ucPath.replace(/\.uc!?$/i, ".idx");
      if (idxPath === ucPath) return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
      const raw = typeof betterncm_native !== "undefined" ? betterncm_native.fs?.readFileText?.(idxPath) : "";
      if (!raw) return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
      const parsed = JSON.parse(raw);
      const zones = Array.isArray(parsed?.zone) ? parsed.zone : null;
      if (!zones || zones.length === 0) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
      const ranges = [];
      for (let i = 0; i < zones.length; i++) {
        const parts = String(zones[i] || "").trim().split(/\s+/);
        if (parts.length < 2) continue;
        const s = Number(parts[0]);
        const e = Number(parts[1]);
        if (Number.isFinite(s) && Number.isFinite(e) && e >= s) ranges.push([s, e]);
      }
      if (!ranges.length) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
      ranges.sort((a, b) => a[0] - b[0]);
      if (ranges[0][0] !== 0) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
      let mergedEnd = ranges[0][1];
      for (let i = 1; i < ranges.length; i++) {
        if (ranges[i][0] <= mergedEnd + 1) {
          if (ranges[i][1] > mergedEnd) mergedEnd = ranges[i][1];
        } else {
          break;
        }
      }
      const prefix = Math.min(fileSize, mergedEnd + 1);
      const declared = Number(parsed?.size) || fileSize;
      const target = Math.max(fileSize, declared);
      const complete = target > 0 && prefix >= target;
      if (!complete && prefix < fileSize && typeof betterncm_native !== "undefined") {
        const resolvedUcProps = ucProps || betterncm_native.fs?.getProperties?.(ucPath);
        const idxProps = betterncm_native.fs?.getProperties?.(idxPath);
        const ucMtime = Number(resolvedUcProps?.lastModified) || 0;
        const idxMtime = Number(idxProps?.lastModified) || 0;
        if (ucMtime > 0 && idxMtime > 0 && ucMtime > idxMtime + 1e3) {
          return { size: fileSize, complete: false, hasIdx: true, staleIdx: true };
        }
      }
      return { size: prefix, complete, hasIdx: true, staleIdx: false };
    } catch {
      return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
    }
  }
  function findBestCacheAudio(songId, cacheDirOverride = "") {
    const ncmAudioCacheDir = cacheDirOverride || getNcmAudioCacheDir();
    if (!songId || !ncmAudioCacheDir) return null;
    try {
      const files = typeof betterncm_native !== "undefined" && betterncm_native.fs?.readDir?.(ncmAudioCacheDir) || [];
      const prefix = `${songId}-`;
      let best = null;
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const idx = Math.max(f.lastIndexOf("\\"), f.lastIndexOf("/"));
        const name = idx >= 0 ? f.slice(idx + 1) : f;
        if (!name.startsWith(prefix)) continue;
        if (!name.endsWith(".uc") && !name.endsWith(".uc!")) continue;
        const props = betterncm_native.fs?.getProperties?.(f);
        const fileSize = Number(props?.size) || 0;
        const info = readNcmCacheContiguousSize(f, fileSize, props);
        if (!best || info.size > best.size) {
          best = {
            path: f,
            size: info.size,
            fileSize,
            complete: info.complete,
            hasIdx: info.hasIdx,
            staleIdx: Boolean(info.staleIdx)
          };
        }
      }
      return best;
    } catch {
      return null;
    }
  }
  function resolveLocalAudioFile(songId) {
    const id = String(songId || "");
    let audioPath = "";
    let isEncryptedNcm = false;
    const hasFsExists = typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.exists === "function";
    const existsOnDisk = (fp) => !hasFsExists ? Boolean(fp) : Boolean(fp && betterncm_native.fs.exists(fp));
    try {
      const st = getNcmStore()?.getState?.();
      if (st) {
        const curId = String(
          st.playing?.resourceTrackId || st.playing?.curTrack?.id || st.playing?.curPlaying?.id || ""
        );
        const curLocal = st.playing?.curPlaying?.localTrack;
        if ((!id || curId === id) && curLocal?.filename && typeof curLocal.filename === "string") {
          if (curLocal.encryptFile || /\.ncm$/i.test(curLocal.filename)) {
            isEncryptedNcm = true;
            audioPath = curLocal.filename;
          } else if (!/\.uc!?$/i.test(curLocal.filename) && existsOnDisk(curLocal.filename)) {
            return { isLocalAudio: true, audioPath: curLocal.filename, isEncryptedNcm: false };
          }
        }
        const localEntries = id ? st["async:localList"]?.localMap?.[id] : null;
        if (Array.isArray(localEntries)) {
          for (let i = 0; i < localEntries.length; i++) {
            const entry = localEntries[i];
            const fp = entry?.audioFile || entry?.filename || "";
            if (!fp || typeof fp !== "string" || /\.uc!?$/i.test(fp)) continue;
            if (entry.encryptFile || /\.ncm$/i.test(fp)) {
              isEncryptedNcm = true;
              if (!audioPath) audioPath = fp;
              continue;
            }
            if (existsOnDisk(fp)) {
              return { isLocalAudio: true, audioPath: fp, isEncryptedNcm: false };
            }
          }
        }
        const dlEntry = id ? st.download?.trackMap?.[id] : null;
        const dlPath = dlEntry?.filePath || dlEntry?.audioFile || dlEntry?.path || "";
        if (dlPath && typeof dlPath === "string" && !/\.uc!?$/i.test(dlPath)) {
          if (dlEntry?.encryptFile || /\.ncm$/i.test(dlPath)) {
            isEncryptedNcm = true;
            if (!audioPath) audioPath = dlPath;
          } else if (existsOnDisk(dlPath)) {
            return { isLocalAudio: true, audioPath: dlPath, isEncryptedNcm: false };
          }
        }
      }
    } catch {
    }
    return { isLocalAudio: false, audioPath, isEncryptedNcm };
  }
  function resolveAudioSource(songId, cacheDirOverride = "") {
    const id = String(songId || "");
    let audioPath = "";
    let isEncryptedNcm = false;
    let cacheSize = 0;
    try {
      const st = getNcmStore()?.getState?.();
      if (st) {
        const curId = String(
          st.playing?.resourceTrackId || st.playing?.curTrack?.id || st.playing?.curPlaying?.id || ""
        );
        const curLocal = st.playing?.curPlaying?.localTrack;
        if ((!id || curId === id) && curLocal?.filename && typeof curLocal.filename === "string") {
          if (curLocal.encryptFile || /\.ncm$/i.test(curLocal.filename)) {
            isEncryptedNcm = true;
            audioPath = curLocal.filename;
          } else {
            return { audioPath: curLocal.filename, isEncryptedNcm: false, cacheSize: 0 };
          }
        }
        const localEntries = st["async:localList"]?.localMap?.[id];
        if (Array.isArray(localEntries)) {
          for (let i = 0; i < localEntries.length; i++) {
            const entry = localEntries[i];
            const fp = entry?.audioFile || entry?.filename || "";
            if (!fp || typeof fp !== "string") continue;
            if (entry.encryptFile || /\.ncm$/i.test(fp)) {
              isEncryptedNcm = true;
              if (!audioPath) audioPath = fp;
              continue;
            }
            if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(fp)) {
              return { audioPath: fp, isEncryptedNcm: false, cacheSize: 0 };
            }
            if (!audioPath) audioPath = fp;
          }
        }
        const dlEntry = st.download?.trackMap?.[id];
        const dlPath = dlEntry?.filePath || dlEntry?.audioFile || dlEntry?.path || "";
        if (dlPath && typeof dlPath === "string") {
          if (dlEntry?.encryptFile || /\.ncm$/i.test(dlPath)) {
            isEncryptedNcm = true;
            if (!audioPath) audioPath = dlPath;
          } else if (!audioPath) {
            audioPath = dlPath;
          }
        }
      }
    } catch {
    }
    if (!audioPath && id) {
      const cached = findBestCacheAudio(id, cacheDirOverride);
      if (cached) {
        audioPath = cached.path;
        cacheSize = cached.size || 0;
      }
    }
    return { audioPath, isEncryptedNcm, cacheSize };
  }

  // src/core/models.js
  var ONNX_RUNTIME_PROFILE = {
    id: "onnx_runtime",
    version: "1.20.1",
    sha256: "4cb41e89b8bf30578e1dd95e9c40292d61974a4bfcd666409302c4f0c5aa8ce0",
    extractEntry: "onnxruntime-win-x64-1.20.1/lib/onnxruntime.dll",
    mirrors: {
      github: "https://github.com/microsoft/onnxruntime/releases/download/v1.20.1/onnxruntime-win-x64-1.20.1.zip",
      ghproxy: "https://gh-proxy.org/https://github.com/microsoft/onnxruntime/releases/download/v1.20.1/onnxruntime-win-x64-1.20.1.zip"
    }
  };
  var MODEL_PROFILES = {
    nla_v3: {
      id: "nla_v3",
      requiresOrt: false,
      label: "NLA v3\uFF08\u63A8\u8350 \xB7 \u6B4C\u58F0\u4E13\u7CBE \xB7 ~8.6 MB\uFF09",
      title: "\u8BED\u97F3\u5BF9\u9F50\u6A21\u578B\uFF08NLA v3 \xB7 \u4E2D/\u7CA4/\u82F1/\u65E5\u56DB\u8BED \xB7 \u6B4C\u58F0\u4E13\u7CBE\uFF09",
      desc: "\u76F4\u63A5\u542C\u6DF7\u97F3 \xB7 20ms \u7CBE\u5EA6 \xB7 \u81EA\u5E26\u53D1\u58F0\u6536\u5C3E\u4E0E\u53CC\u6A21\u578B\u6838\u5BF9\uFF08\u7EA6 8.6 MB\uFF09",
      subdir: "nla-v3",
      defaultMirror: "github",
      mirrors: {
        github: {
          label: "GitHub \u5B98\u65B9",
          baseUrl: "https://github.com/cwuom/NeriPlayer/releases/download/lyric-alignment-v3"
        },
        ghproxy: {
          label: "GH-Proxy \u56FD\u5185\u955C\u50CF",
          baseUrl: "https://gh-proxy.org/https://github.com/cwuom/NeriPlayer/releases/download/lyric-alignment-v3"
        }
      },
      files: (baseUrl, dir) => [
        { label: "nla-pron-v3.bin (\u56DB\u8BED\u8BFB\u97F3\u8868, ~4.0 MB)", url: `${baseUrl}/nla-pron-v3.bin`, destPath: `${dir}\\nla-pron-v3.bin` },
        { label: "nla-t-v3.pte (\u4E3B\u6A21\u578B, ~2.3 MB)", url: `${baseUrl}/nla-t-v3.pte`, destPath: `${dir}\\nla-t-v3.pte` },
        { label: "nla-c-v3.pte (\u590D\u6838\u6A21\u578B, ~2.3 MB)", url: `${baseUrl}/nla-c-v3.pte`, destPath: `${dir}\\nla-c-v3.pte` }
      ],
      deleteFiles: ["nla-t-v3.pte", "nla-c-v3.pte", "nla-pron-v3.bin"]
    },
    sense_voice: {
      id: "sense_voice",
      requiresOrt: true,
      label: "SenseVoice-small INT8\uFF08\u901A\u7528\u591A\u8BED \xB7 ~228 MB\uFF09",
      title: "\u8BED\u97F3\u5BF9\u9F50\u6A21\u578B\uFF08SenseVoice-small INT8 \xB7 \u4E2D/\u82F1/\u65E5/\u97E9/\u7CA4\uFF09",
      desc: "ONNX Runtime \u901A\u7528\u591A\u8BED\u6A21\u578B\uFF08\u7EA6 228 MB\uFF0C\u542B\u97E9\u8BED\uFF09",
      subdir: "sense-voice-small",
      defaultMirror: "hf_mirror",
      mirrors: {
        hf_mirror: {
          label: "HF-Mirror \u56FD\u5185\u955C\u50CF\uFF08\u63A8\u8350\uFF09",
          baseUrl: "https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main"
        },
        huggingface: {
          label: "HuggingFace \u5B98\u65B9",
          baseUrl: "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main"
        }
      },
      files: (baseUrl, dir) => [
        { label: "tokens.txt (\u8BCD\u8868)", url: `${baseUrl}/tokens.txt`, destPath: `${dir}\\tokens.txt` },
        { label: "model.int8.onnx (SenseVoice-small INT8, ~228 MB)", url: `${baseUrl}/model.int8.onnx`, destPath: `${dir}\\model.int8.onnx` }
      ],
      deleteFiles: ["model.int8.onnx", "model.onnx", "tokens.txt"]
    },
    nvs_m_v1: {
      id: "nvs_m_v1",
      requiresOrt: false,
      label: "NVS-M v1\uFF08\u6807\u51C6\u6863 \xB7 ~25.4 MB\uFF09",
      title: "\u4EBA\u58F0\u5206\u79BB\u6A21\u578B\uFF08NVS-M v1 \xB7 \u6807\u51C6\u6863\uFF09",
      desc: "NeriPlayer STFT \u590D\u6570\u63A9\u7801\u4EBA\u58F0\u5206\u79BB\uFF0826,636,672 B\uFF0C~25.4 MB\uFF09",
      subdir: "nvs",
      defaultMirror: "github",
      mirrors: {
        github: {
          label: "GitHub \u5B98\u65B9",
          baseUrl: "https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4"
        },
        ghproxy: {
          label: "GH-Proxy \u56FD\u5185\u955C\u50CF",
          baseUrl: "https://gh-proxy.org/https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4"
        }
      },
      files: (baseUrl, dir) => [
        {
          label: "nvs-m-v1.pte (\u6807\u51C6\u6863\u4EBA\u58F0\u5206\u79BB, ~25.4 MB)",
          url: `${baseUrl}/nvs-m-v1.pte`,
          destPath: `${dir}\\nvs-m-v1.pte`
        }
      ],
      deleteFiles: ["nvs-m-v1.pte"]
    },
    nvs_p_v5: {
      id: "nvs_p_v5",
      requiresOrt: false,
      label: "NVS-P v5\uFF08\u6781\u81F4\u6863 \xB7 SDR 10.90 dB \xB7 ~200.6 MB\uFF09",
      title: "\u4EBA\u58F0\u5206\u79BB\u6A21\u578B\uFF08NVS-P v5 \xB7 \u6781\u81F4\u6863\uFF09",
      desc: "NeriPlayer \u9AD8\u7CBE\u5EA6 F16 GGUF \u4EBA\u58F0\u5206\u79BB\uFF08210,359,392 B\uFF0C~200.6 MB\uFF09",
      subdir: "nvs",
      defaultMirror: "github",
      mirrors: {
        github: {
          label: "GitHub \u5B98\u65B9",
          baseUrl: "https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4"
        },
        ghproxy: {
          label: "GH-Proxy \u56FD\u5185\u955C\u50CF",
          baseUrl: "https://gh-proxy.org/https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4"
        }
      },
      files: (baseUrl, dir) => [
        {
          label: "nvs-p-v5-f16.gguf (\u6781\u81F4\u6863\u4EBA\u58F0\u5206\u79BB, ~200.6 MB)",
          url: `${baseUrl}/nvs-p-v5-f16.gguf`,
          destPath: `${dir}\\nvs-p-v5-f16.gguf`
        }
      ],
      deleteFiles: ["nvs-p-v5-f16.gguf"]
    },
    silero_vad: {
      id: "silero_vad",
      requiresOrt: true,
      label: "Silero VAD v5\uFF08\u8BED\u97F3\u7AEF\u70B9\u68C0\u6D4B \xB7 ~2.2 MB\uFF09",
      title: "\u8BED\u97F3\u6D3B\u52A8\u68C0\u6D4B\u6A21\u578B\uFF08Silero VAD v5\uFF09",
      desc: "\u5207\u9664\u7EAF\u524D\u594F/\u95F4\u594F\u5E76\u5207\u5206\u4EBA\u58F0\u53E5\u6BB5\uFF082,313,101 B\uFF0C~2.2 MB\uFF09",
      subdir: "silero-vad",
      defaultMirror: "ghproxy",
      mirrors: {
        github: {
          label: "GitHub \u5B98\u65B9",
          baseUrl: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models"
        },
        ghproxy: {
          label: "GH-Proxy \u56FD\u5185\u955C\u50CF\uFF08\u63A8\u8350\uFF09",
          baseUrl: "https://gh-proxy.org/https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models"
        }
      },
      files: (baseUrl, dir) => [
        {
          label: "silero_vad.onnx (Silero VAD v5, ~2.2 MB)",
          url: `${baseUrl}/silero_vad_v5.onnx`,
          destPath: `${dir}\\silero_vad.onnx`
        }
      ],
      deleteFiles: ["silero_vad.onnx"]
    },
    qwen3_asr: {
      id: "qwen3_asr",
      requiresOrt: true,
      label: "Qwen3-ASR-0.6B INT8\uFF08\u591A\u8BED LLM-ASR \xB7 ~987 MB\uFF09",
      title: "\u672C\u5730\u79BB\u7EBF ASR \u6A21\u578B\uFF08Qwen3-ASR-0.6B INT8\uFF09",
      desc: "16 kHz \u591A\u8BED\u9AD8\u7CBE\u5EA6\u79BB\u7EBF\u8BC6\u522B\uFF08conv_frontend + encoder + decoder + BPE tokenizer\uFF0C\u7EA6 987 MB\uFF09",
      subdir: "qwen3-asr-0.6b",
      defaultMirror: "hf_mirror",
      mirrors: {
        hf_mirror: {
          label: "HF-Mirror \u56FD\u5185\u955C\u50CF\uFF08\u63A8\u8350\uFF09",
          baseUrl: "https://hf-mirror.com/csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25/resolve/main"
        },
        huggingface: {
          label: "HuggingFace \u5B98\u65B9",
          baseUrl: "https://huggingface.co/csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25/resolve/main"
        }
      },
      files: (baseUrl, dir) => [
        {
          label: "conv_frontend.onnx (\u524D\u7AEF\u5377\u79EF, ~44.1 MB)",
          url: `${baseUrl}/conv_frontend.onnx`,
          destPath: `${dir}\\conv_frontend.onnx`
        },
        {
          label: "encoder.int8.onnx (\u97F3\u9891\u7F16\u7801\u5668, ~182.5 MB)",
          url: `${baseUrl}/encoder.int8.onnx`,
          destPath: `${dir}\\encoder.int8.onnx`
        },
        {
          label: "decoder.int8.onnx (\u81EA\u56DE\u5F52\u89E3\u7801\u5668, ~755.9 MB)",
          url: `${baseUrl}/decoder.int8.onnx`,
          destPath: `${dir}\\decoder.int8.onnx`
        },
        {
          label: "tokenizer/vocab.json (BPE \u8BCD\u8868, ~2.78 MB)",
          url: `${baseUrl}/tokenizer/vocab.json`,
          destPath: `${dir}\\tokenizer\\vocab.json`
        },
        {
          label: "tokenizer/merges.txt (BPE \u5408\u5E76\u89C4\u5219, ~1.67 MB)",
          url: `${baseUrl}/tokenizer/merges.txt`,
          destPath: `${dir}\\tokenizer\\merges.txt`
        },
        {
          label: "tokenizer/tokenizer_config.json (\u5206\u8BCD\u914D\u7F6E, ~12.5 KB)",
          url: `${baseUrl}/tokenizer/tokenizer_config.json`,
          destPath: `${dir}\\tokenizer\\tokenizer_config.json`
        }
      ],
      deleteFiles: [
        "conv_frontend.onnx",
        "encoder.int8.onnx",
        "decoder.int8.onnx",
        "tokenizer\\vocab.json",
        "tokenizer\\merges.txt",
        "tokenizer\\tokenizer_config.json"
      ]
    }
  };
  var M3_RESERVED_MODEL_SUBDIRS = {
    nvs: "nvs",
    sileroVad: "silero-vad",
    qwen3Asr: "qwen3-asr-0.6b"
  };
  var PROFILE_ID_ALIASES = {
    nla_v3: "nla_v3",
    "nla-v3": "nla_v3",
    sense_voice: "sense_voice",
    "sense-voice": "sense_voice",
    nvs_m_v1: "nvs_m_v1",
    "nvs-m-v1": "nvs_m_v1",
    nvs_p_v5: "nvs_p_v5",
    "nvs-p-v5": "nvs_p_v5",
    "nvs-p-v1": "nvs_p_v5",
    nvs_p_v1: "nvs_p_v5",
    silero_vad: "silero_vad",
    "silero-vad": "silero_vad",
    qwen3_asr: "qwen3_asr",
    "qwen3-asr": "qwen3_asr"
  };
  function resolveProfileId(profileId) {
    const raw = String(profileId || "").trim();
    if (!raw) return "";
    if (PROFILE_ID_ALIASES[raw]) return PROFILE_ID_ALIASES[raw];
    const lower = raw.toLowerCase();
    return PROFILE_ID_ALIASES[lower] || raw;
  }
  function getProfileById(profileId) {
    const resolved = resolveProfileId(profileId);
    return resolved && MODEL_PROFILES[resolved] || null;
  }
  function getModelDirForProfile(profileId, modelsRootOverride = "") {
    const profile = getProfileById(profileId);
    if (!profile) return "";
    const modelsRoot = modelsRootOverride || getPaths().modelsRoot || ".\\LyricForge\\models";
    return `${modelsRoot}\\${profile.subdir}`;
  }
  function getMirrorKeyForProfile(profileId, cfgOverride = null) {
    const profile = getProfileById(profileId);
    if (!profile) return "";
    const cfg = cfgOverride || getConfig();
    let key = "";
    if (profile.id === "nla_v3") {
      key = cfg?.align?.nlaMirror;
    } else if (profile.id === "sense_voice") {
      key = cfg?.align?.svMirror;
    } else if (profile.id === "nvs_m_v1" || profile.id === "nvs_p_v5") {
      key = cfg?.generate?.nvsMirror;
    } else if (profile.id === "silero_vad") {
      key = cfg?.generate?.vadMirror;
    } else if (profile.id === "qwen3_asr") {
      key = cfg?.generate?.qwenAsrMirror;
    }
    return profile.mirrors[key] ? key : profile.defaultMirror;
  }
  function getRuntimeDir(modelsRootOverride = "") {
    if (modelsRootOverride) {
      const clean = String(modelsRootOverride).replace(/\//g, "\\").replace(/\\+$/, "");
      const idx = clean.lastIndexOf("\\");
      if (idx > 0) return `${clean.slice(0, idx)}\\runtime`;
    }
    const paths = getPaths();
    if (paths.runtimeDir) return paths.runtimeDir;
    if (paths.forgeRoot) return `${paths.forgeRoot}\\runtime`;
    return ".\\LyricForge\\runtime";
  }
  function isOrtRuntimePresent(modelsRootOverride = "") {
    const ortPath = `${getRuntimeDir(modelsRootOverride)}\\onnxruntime.dll`;
    try {
      if (typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.exists === "function") {
        return Boolean(betterncm_native.fs.exists(ortPath));
      }
    } catch {
    }
    return false;
  }
  function buildOrtDownloadItem(mirrorKey = "ghproxy", modelsRootOverride = "") {
    const useCnMirror = mirrorKey === "ghproxy" || mirrorKey === "hf_mirror";
    const url = useCnMirror ? ONNX_RUNTIME_PROFILE.mirrors.ghproxy : ONNX_RUNTIME_PROFILE.mirrors.github;
    const destPath = `${getRuntimeDir(modelsRootOverride)}\\onnxruntime.dll`;
    return {
      label: `onnxruntime.dll (ONNX Runtime ${ONNX_RUNTIME_PROFILE.version}, ~5.4 MB ZIP)`,
      url,
      destPath,
      extractEntry: ONNX_RUNTIME_PROFILE.extractEntry,
      sha256: ONNX_RUNTIME_PROFILE.sha256
    };
  }
  function startProfileDownload(profileId, cfgOverride = null, modelsRootOverride = "") {
    if (!checkNativeAvailable()) return false;
    const profile = getProfileById(profileId);
    if (!profile) return false;
    const cfg = cfgOverride || getConfig();
    const dir = getModelDirForProfile(profile.id, modelsRootOverride);
    const mirrorKey = getMirrorKeyForProfile(profile.id, cfg);
    const mirror = profile.mirrors[mirrorKey] || Object.values(profile.mirrors)[0];
    const files = profile.files(mirror.baseUrl, dir).slice();
    if (profile.requiresOrt && !isOrtRuntimePresent(modelsRootOverride)) {
      files.unshift(buildOrtDownloadItem(mirrorKey, modelsRootOverride));
    }
    const res = nativeCallJson("lyricforge.download_start", [
      JSON.stringify({ tag: profile.id, files })
    ]);
    return Boolean(res && res.ok);
  }
  function deleteProfileFiles(profileId, cfgOverride = null, modelsRootOverride = "") {
    const profile = getProfileById(profileId);
    if (!profile) return false;
    nativeCall("lyricforge.unload");
    const dir = getModelDirForProfile(profile.id, modelsRootOverride);
    for (let i = 0; i < profile.deleteFiles.length; i++) {
      const p = `${dir}\\${profile.deleteFiles[i]}`;
      try {
        if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(p)) {
          betterncm_native.fs.remove?.(p);
        }
      } catch {
      }
    }
    return true;
  }
  function getActiveProfile(cfgOverride = null) {
    const cfg = cfgOverride || getConfig();
    const modelType = cfg?.align?.modelType || "nla_v3";
    return MODEL_PROFILES[modelType] || MODEL_PROFILES.nla_v3;
  }
  function getActiveModelDir(cfgOverride = null, modelsRootOverride = "") {
    const profile = getActiveProfile(cfgOverride);
    const modelsRoot = modelsRootOverride || getPaths().modelsRoot || ".\\LyricForge\\models";
    return `${modelsRoot}\\${profile.subdir}`;
  }
  function getActiveMirrorKey(cfgOverride = null) {
    const cfg = cfgOverride || getConfig();
    const profile = getActiveProfile(cfg);
    return getMirrorKeyForProfile(profile.id, cfg);
  }
  function startModelDownload(cfgOverride = null, modelsRootOverride = "") {
    const cfg = cfgOverride || getConfig();
    const profile = getActiveProfile(cfg);
    return startProfileDownload(profile.id, cfg, modelsRootOverride);
  }
  function deleteModelFiles(cfgOverride = null, modelsRootOverride = "") {
    const cfg = cfgOverride || getConfig();
    const profile = getActiveProfile(cfg);
    return deleteProfileFiles(profile.id, cfg, modelsRootOverride);
  }

  // src/amll/ttml-parser.js
  var CJK_CHAR_RE2 = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u309F\u30A0-\u30FF]/;
  function decodeXmlEntities(str) {
    if (!str || str.indexOf("&") < 0) return String(str || "");
    return String(str).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, code) => {
      if (code === "amp") return "&";
      if (code === "lt") return "<";
      if (code === "gt") return ">";
      if (code === "quot") return '"';
      if (code === "apos") return "'";
      if (code.startsWith("#x") || code.startsWith("#X")) {
        const cp = parseInt(code.slice(2), 16);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
      }
      if (code.startsWith("#")) {
        const cp = parseInt(code.slice(1), 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
      }
      return m;
    });
  }
  function parseXmlAttributes(attrStr) {
    const attrs = {};
    if (!attrStr) return attrs;
    const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(attrStr)) !== null) {
      const key = m[1];
      const val = decodeXmlEntities(m[2] !== void 0 ? m[2] : m[3] || "");
      attrs[key] = val;
      const colon = key.indexOf(":");
      if (colon >= 0) {
        const local = key.slice(colon + 1);
        if (attrs[local] === void 0) attrs[local] = val;
      }
    }
    return attrs;
  }
  function parseSimpleXml(xml) {
    const raw = String(xml || "").replace(/^\uFEFF/, "");
    const root = { tag: "#root", localTag: "#root", attrs: {}, children: [] };
    const stack = [root];
    const tokenRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>]+)([^>]*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = tokenRe.exec(raw)) !== null) {
      const parent = stack[stack.length - 1];
      if (m[1] !== void 0) {
        parent.children.push({ type: "text", text: m[1] });
        continue;
      }
      if (m[2] !== void 0) {
        const closeName = m[2];
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i].tag === closeName || stack[i].localTag === closeName) {
            stack.length = i;
            break;
          }
        }
        continue;
      }
      if (m[3] !== void 0) {
        const tag = m[3];
        const colon = tag.indexOf(":");
        const localTag = (colon >= 0 ? tag.slice(colon + 1) : tag).toLowerCase();
        const node = {
          type: "element",
          tag,
          localTag,
          attrs: parseXmlAttributes(m[4] || ""),
          children: []
        };
        parent.children.push(node);
        if (m[5] !== "/") {
          stack.push(node);
        }
        continue;
      }
      if (m[6] !== void 0) {
        parent.children.push({ type: "text", text: decodeXmlEntities(m[6]) });
      }
    }
    return root;
  }
  function parseTtmlTimeMs(raw) {
    if (raw === null || raw === void 0) return -1;
    const s = String(raw).trim();
    if (!s) return -1;
    const msMatch = s.match(/^(\d+(?:\.\d+)?)ms$/i);
    if (msMatch) {
      const v = parseFloat(msMatch[1]);
      return Number.isFinite(v) ? Math.max(0, Math.round(v)) : -1;
    }
    const secUnitMatch = s.match(/^(\d+(?:\.\d+)?)s$/i);
    if (secUnitMatch) {
      const v = parseFloat(secUnitMatch[1]);
      return Number.isFinite(v) ? Math.max(0, Math.round(v * 1e3)) : -1;
    }
    const parts = s.split(":");
    if (parts.length === 3) {
      const h = parseInt(parts[0], 10);
      const min = parseInt(parts[1], 10);
      const sec = parseFloat(parts[2]);
      if (Number.isFinite(h) && Number.isFinite(min) && Number.isFinite(sec)) {
        return Math.max(0, Math.round((h * 3600 + min * 60 + sec) * 1e3));
      }
      return -1;
    }
    if (parts.length === 2) {
      const min = parseInt(parts[0], 10);
      const sec = parseFloat(parts[1]);
      if (Number.isFinite(min) && Number.isFinite(sec)) {
        return Math.max(0, Math.round((min * 60 + sec) * 1e3));
      }
      return -1;
    }
    if (parts.length === 1) {
      const sec = parseFloat(parts[0]);
      if (Number.isFinite(sec)) {
        return Math.max(0, Math.round(sec * 1e3));
      }
    }
    return -1;
  }
  function collectPlainText(node) {
    if (!node) return "";
    if (node.type === "text") return node.text || "";
    if (!Array.isArray(node.children)) return "";
    let out = "";
    for (let i = 0; i < node.children.length; i++) {
      out += collectPlainText(node.children[i]);
    }
    return out;
  }
  function makeWordItem(word, time, duration) {
    const item = {
      time: Math.max(0, Math.round(time)),
      duration: Math.max(0, Math.round(duration)),
      flag: 0,
      word
    };
    if (CJK_CHAR_RE2.test(word)) item.isCJK = true;
    if (/\s$/.test(word)) item.endsWithSpace = true;
    return item;
  }
  function hasWrappingParens(text) {
    const t = String(text || "").trim();
    return t.startsWith("(") && t.endsWith(")") || t.startsWith("\uFF08") && t.endsWith("\uFF09");
  }
  function ensureParens(text) {
    const t = String(text || "").trim();
    if (!t) return "";
    return hasWrappingParens(t) ? t : `(${t})`;
  }
  var AMLL_TRANSLATION_LANG_OPTIONS = [
    { value: "zh-CN", label: "\u7B80\u4F53\u4E2D\u6587\uFF08zh-CN\uFF09" },
    { value: "zh-TW", label: "\u7E41\u4F53\u4E2D\u6587\uFF08zh-TW\uFF09" },
    { value: "en", label: "English\uFF08\u82F1\u6587\uFF09" },
    { value: "ja", label: "\u65E5\u672C\u8A9E\uFF08\u65E5\u6587\uFF09" },
    { value: "ko", label: "\uD55C\uAD6D\uC5B4\uFF08\u97E9\u6587\uFF09" },
    { value: "any", label: "\u81EA\u52A8\uFF08\u4F18\u5148\u7B80\u4F53\u4E2D\u6587\uFF09" }
  ];
  function isPreferredZhLang(lang) {
    const l = String(lang || "").trim().toLowerCase();
    return l === "zh-cn" || l === "zh-hans" || l === "zh" || l.startsWith("zh-hans");
  }
  function isTradZhLang(lang) {
    const l = String(lang || "").trim().toLowerCase();
    return l === "zh-tw" || l === "zh-hk" || l === "zh-mo" || l === "zh-hant" || l.startsWith("zh-hant");
  }
  function pickTranslationByLang(translations, targetLang = "any") {
    if (!Array.isArray(translations) || translations.length === 0) return "";
    const req = String(targetLang || "any").trim();
    if (!req || req === "any") {
      const zh = translations.find((t) => isPreferredZhLang(t.lang));
      return (zh || translations[0]).text;
    }
    const reqLower = req.toLowerCase();
    if (reqLower === "zh-cn") {
      const exact = translations.find((t) => isPreferredZhLang(t.lang));
      if (exact) return exact.text;
      const unlabeledZh = translations.find((t) => !t.lang && /[\u4E00-\u9FFF]/.test(t.text));
      if (unlabeledZh) return unlabeledZh.text;
      return "";
    }
    if (reqLower === "zh-tw") {
      const exact = translations.find((t) => isTradZhLang(t.lang));
      return exact ? exact.text : "";
    }
    const matched = translations.find((t) => {
      const l = String(t.lang || "").trim().toLowerCase();
      return l === reqLower || l.startsWith(`${reqLower}-`);
    });
    return matched ? matched.text : "";
  }
  function getRole(el) {
    return String(el?.attrs?.["ttm:role"] || el?.attrs?.role || "").trim().toLowerCase();
  }
  function getLang(el) {
    return String(el?.attrs?.["xml:lang"] || el?.attrs?.lang || "").trim();
  }
  function findElementsByLocalTag(root, targetLocalTag, out = []) {
    if (!root || !Array.isArray(root.children)) return out;
    for (let i = 0; i < root.children.length; i++) {
      const ch = root.children[i];
      if (ch.type !== "element") continue;
      if (ch.localTag === targetLocalTag) {
        out.push(ch);
      } else {
        findElementsByLocalTag(ch, targetLocalTag, out);
      }
    }
    return out;
  }
  function parseLyricContainer(el, { allowNestedBg = false, translationLang = "any" } = {}) {
    const beginMs = parseTtmlTimeMs(el.attrs?.begin);
    const endMs = parseTtmlTimeMs(el.attrs?.end);
    const words = [];
    const plainParts = [];
    const translations = [];
    const romans = [];
    const bgEntries = [];
    let sawTimedWord = false;
    let pendingSpaceAfterWord = false;
    const children = Array.isArray(el.children) ? el.children : [];
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (ch.type === "text") {
        const rawText = ch.text || "";
        if (!rawText) continue;
        if (/^\s+$/.test(rawText)) {
          if (sawTimedWord && rawText.indexOf("\n") < 0 && rawText.indexOf("\r") < 0) {
            pendingSpaceAfterWord = true;
          }
          continue;
        }
        const cleaned = rawText.replace(/[\r\n]+/g, " ");
        if (sawTimedWord && words.length > 0 && cleaned.trim()) {
          const prev = words[words.length - 1];
          const t = prev.time + prev.duration;
          if (pendingSpaceAfterWord && !/\s$/.test(prev.word) && !/^\s/.test(cleaned)) {
            prev.word += " ";
            prev.endsWithSpace = true;
          }
          pendingSpaceAfterWord = false;
          words.push(makeWordItem(cleaned, t, 0));
        } else {
          plainParts.push(cleaned);
        }
        continue;
      }
      if (ch.type !== "element") continue;
      if (ch.localTag !== "span") continue;
      const role = getRole(ch);
      if (role === "x-translation") {
        const tText = collectPlainText(ch).replace(/[\r\n]+/g, " ").trim();
        if (tText) {
          translations.push({ text: tText, lang: getLang(ch) });
        }
        continue;
      }
      if (role === "x-roman") {
        const rText = collectPlainText(ch).replace(/[\r\n]+/g, " ").trim();
        if (rText) {
          romans.push(rText);
        }
        continue;
      }
      if (role === "x-bg") {
        if (allowNestedBg) {
          bgEntries.push(parseLyricContainer(ch, { allowNestedBg: false, translationLang }));
        }
        continue;
      }
      const wBegin = parseTtmlTimeMs(ch.attrs?.begin);
      const wEnd = parseTtmlTimeMs(ch.attrs?.end);
      const wText = collectPlainText(ch).replace(/[\r\n]+/g, " ");
      if (!wText) continue;
      if (wBegin >= 0) {
        if (pendingSpaceAfterWord && words.length > 0) {
          const prev = words[words.length - 1];
          if (!/\s$/.test(prev.word) && !/^\s/.test(wText)) {
            prev.word += " ";
            prev.endsWithSpace = true;
          }
        }
        pendingSpaceAfterWord = false;
        const dur = wEnd >= wBegin ? wEnd - wBegin : 0;
        words.push(makeWordItem(wText, wBegin, dur));
        sawTimedWord = true;
      } else {
        plainParts.push(wText);
      }
    }
    const translatedLyric = pickTranslationByLang(translations, translationLang);
    const romanLyric = romans.length > 0 ? romans[0] : "";
    let originalLyric = "";
    if (words.length > 0) {
      words[0].word = words[0].word.replace(/^\s+/, "");
      words[words.length - 1].word = words[words.length - 1].word.replace(/\s+$/, "");
      words[words.length - 1].endsWithSpace = false;
      originalLyric = words.map((w) => w.word).join("").trim();
    } else {
      originalLyric = plainParts.join("").replace(/\s+/g, " ").trim();
    }
    let lineTime = beginMs;
    if (lineTime < 0 && words.length > 0) {
      lineTime = words[0].time;
    }
    let lineEnd = endMs;
    if (lineEnd < 0 && words.length > 0) {
      const last = words[words.length - 1];
      lineEnd = last.time + last.duration;
    }
    const duration = lineTime >= 0 && lineEnd >= lineTime ? lineEnd - lineTime : 0;
    return {
      time: lineTime >= 0 ? lineTime : 0,
      duration,
      originalLyric,
      dynamicLyric: words.length > 0 ? words : null,
      translatedLyric,
      romanLyric,
      bgEntries
    };
  }
  function wrapWordsWithParensIfNeeded(words, fallbackTime) {
    if (!Array.isArray(words) || words.length === 0) return [];
    const joined = words.map((w) => w.word).join("").trim();
    const cloned = words.map((w) => Object.assign({}, w));
    if (hasWrappingParens(joined)) {
      return cloned;
    }
    const firstT = cloned[0].time;
    const last = cloned[cloned.length - 1];
    const endT = last.time + last.duration;
    return [
      makeWordItem("(", firstT >= 0 ? firstT : fallbackTime, 0),
      ...cloned,
      makeWordItem(")", endT >= 0 ? endT : fallbackTime, 0)
    ];
  }
  function formatLrcTsMs(ms) {
    const safe = Math.max(0, Math.round(Number(ms) || 0));
    const min = String(Math.floor(safe / 6e4)).padStart(2, "0");
    const sec = String(Math.floor(safe % 6e4 / 1e3)).padStart(2, "0");
    const milli = String(safe % 1e3).padStart(3, "0");
    return `[${min}:${sec}.${milli}]`;
  }
  function serializeAmllLinesToLrc(lines) {
    if (!Array.isArray(lines) || lines.length === 0) return "";
    return lines.map((l) => `${formatLrcTsMs(l.time)}${l.isInterlude ? "" : String(l.originalLyric || "")}`).join("\n");
  }
  function serializeAmllLinesToSecondaryLrc(lines, field) {
    if (!Array.isArray(lines) || lines.length === 0) return "";
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l || l.isInterlude) continue;
      const text = String(l[field] || "").trim();
      if (text) {
        out.push(`${formatLrcTsMs(l.time)}${text}`);
      }
    }
    return out.join("\n");
  }
  function serializeAmllLinesToYrc(lines) {
    if (!Array.isArray(lines) || lines.length === 0) return "";
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l) continue;
      const start = Math.max(0, Math.round(l.time || 0));
      const dur = Math.max(0, Math.round(l.duration || 0));
      if (l.isInterlude || !String(l.originalLyric || "").trim()) {
        out.push(`[${start},${dur}]`);
        continue;
      }
      if (Array.isArray(l.dynamicLyric) && l.dynamicLyric.length > 0) {
        const lineStart = Math.max(0, Math.round(l.dynamicLyric[0].time));
        let lineEnd = lineStart;
        const chunks = [];
        for (let k = 0; k < l.dynamicLyric.length; k++) {
          const w = l.dynamicLyric[k];
          const wt = Math.max(0, Math.round(w.time));
          const wd = Math.max(0, Math.round(w.duration));
          if (wt + wd > lineEnd) lineEnd = wt + wd;
          chunks.push(`(${wt},${wd},0)${w.word}`);
        }
        const lineDur = Math.max(1, lineEnd - lineStart);
        out.push(`[${lineStart},${lineDur}]${chunks.join("")}`);
      } else {
        const safeDur = Math.max(200, dur);
        out.push(`[${start},${safeDur}](${start},${safeDur},0)${l.originalLyric}`);
      }
    }
    return out.join("\n");
  }
  function parseAmllTtml(xmlText, { bgVocalMode = "ignore", translationLang = "any" } = {}) {
    const mode = ["ignore", "inline", "separate"].includes(bgVocalMode) ? bgVocalMode : "ignore";
    if (!xmlText || typeof xmlText !== "string" || !xmlText.includes("<")) {
      return {
        ok: false,
        lines: [],
        hasKaraoke: false,
        hasTranslation: false,
        hasRomanization: false,
        lrc: "",
        yrc: "",
        tlyric: "",
        romalrc: ""
      };
    }
    const root = parseSimpleXml(xmlText);
    const bodies = findElementsByLocalTag(root, "body");
    const pNodes = bodies.length > 0 ? findElementsByLocalTag(bodies[0], "p") : findElementsByLocalTag(root, "p");
    const collected = [];
    let order = 0;
    for (let i = 0; i < pNodes.length; i++) {
      const p = pNodes[i];
      const parsed = parseLyricContainer(p, { allowNestedBg: true, translationLang });
      const hasMainText = Boolean(parsed.originalLyric);
      const hasBg = parsed.bgEntries.length > 0;
      if (!hasMainText && !hasBg) continue;
      if (hasMainText) {
        const row = {
          _order: order++,
          time: parsed.time,
          duration: parsed.duration,
          originalLyric: parsed.originalLyric
        };
        if (parsed.dynamicLyric && parsed.dynamicLyric.length > 0) {
          row.dynamicLyric = parsed.dynamicLyric;
          row.dynamicLyricTime = parsed.dynamicLyric[0].time;
        }
        if (parsed.translatedLyric) row.translatedLyric = parsed.translatedLyric;
        if (parsed.romanLyric) row.romanLyric = parsed.romanLyric;
        if (hasBg && mode === "inline") {
          for (let b = 0; b < parsed.bgEntries.length; b++) {
            const bg = parsed.bgEntries[b];
            if (!bg.originalLyric) continue;
            const wrappedBg = ensureParens(bg.originalLyric);
            row.originalLyric = `${row.originalLyric} ${wrappedBg}`;
            if (row.dynamicLyric) {
              const bgWords = bg.dynamicLyric ? wrapWordsWithParensIfNeeded(bg.dynamicLyric, bg.time) : [makeWordItem(wrappedBg, bg.time || row.time + row.duration, bg.duration || 0)];
              if (bgWords.length > 0) {
                const lastMain = row.dynamicLyric[row.dynamicLyric.length - 1];
                if (lastMain && !/\s$/.test(lastMain.word)) {
                  lastMain.word += " ";
                  lastMain.endsWithSpace = true;
                }
                row.dynamicLyric = row.dynamicLyric.concat(bgWords);
                const lastAll = row.dynamicLyric[row.dynamicLyric.length - 1];
                const newEnd = lastAll.time + lastAll.duration;
                if (newEnd > row.time + row.duration) {
                  row.duration = Math.max(row.duration, newEnd - row.time);
                }
              }
            }
            if (bg.translatedLyric) {
              const wrappedTr = ensureParens(bg.translatedLyric);
              row.translatedLyric = row.translatedLyric ? `${row.translatedLyric} ${wrappedTr}` : wrappedTr;
            }
            if (bg.romanLyric) {
              const wrappedRo = ensureParens(bg.romanLyric);
              row.romanLyric = row.romanLyric ? `${row.romanLyric} ${wrappedRo}` : wrappedRo;
            }
          }
        }
        collected.push(row);
      }
      if (hasBg && mode === "separate") {
        for (let b = 0; b < parsed.bgEntries.length; b++) {
          const bg = parsed.bgEntries[b];
          if (!bg.originalLyric) continue;
          const wrappedBg = ensureParens(bg.originalLyric);
          const bgRow = {
            _order: order++,
            time: bg.time || parsed.time,
            duration: bg.duration,
            originalLyric: wrappedBg
          };
          if (bg.dynamicLyric && bg.dynamicLyric.length > 0) {
            const wrappedWords = wrapWordsWithParensIfNeeded(bg.dynamicLyric, bgRow.time);
            bgRow.dynamicLyric = wrappedWords;
            bgRow.dynamicLyricTime = wrappedWords[0].time;
          }
          if (bg.translatedLyric) bgRow.translatedLyric = ensureParens(bg.translatedLyric);
          if (bg.romanLyric) bgRow.romanLyric = ensureParens(bg.romanLyric);
          collected.push(bgRow);
        }
      }
    }
    if (collected.length === 0) {
      return {
        ok: false,
        lines: [],
        hasKaraoke: false,
        hasTranslation: false,
        hasRomanization: false,
        lrc: "",
        yrc: "",
        tlyric: "",
        romalrc: ""
      };
    }
    collected.sort((a, b) => a.time !== b.time ? a.time - b.time : a._order - b._order);
    const lines = [];
    for (let i = 0; i < collected.length; i++) {
      const cur = collected[i];
      const next = collected[i + 1];
      let dur = cur.duration;
      if (!(dur > 0)) {
        dur = next ? Math.max(0, next.time - cur.time) : 5e3;
      }
      const clean = {
        time: cur.time,
        duration: dur,
        originalLyric: cur.originalLyric
      };
      if (Array.isArray(cur.dynamicLyric) && cur.dynamicLyric.length > 0) {
        clean.dynamicLyric = cur.dynamicLyric;
        clean.dynamicLyricTime = cur.dynamicLyric[0].time;
      }
      if (cur.translatedLyric) clean.translatedLyric = cur.translatedLyric;
      if (cur.romanLyric) clean.romanLyric = cur.romanLyric;
      lines.push(clean);
    }
    const hasKaraoke = lines.some((l) => Array.isArray(l.dynamicLyric) && l.dynamicLyric.length > 0);
    const hasTranslation = lines.some((l) => Boolean(l.translatedLyric));
    const hasRomanization = lines.some((l) => Boolean(l.romanLyric));
    return {
      ok: true,
      lines,
      hasKaraoke,
      hasTranslation,
      hasRomanization,
      lrc: serializeAmllLinesToLrc(lines),
      yrc: hasKaraoke ? serializeAmllLinesToYrc(lines) : "",
      tlyric: hasTranslation ? serializeAmllLinesToSecondaryLrc(lines, "translatedLyric") : "",
      romalrc: hasRomanization ? serializeAmllLinesToSecondaryLrc(lines, "romanLyric") : ""
    };
  }
  function normalizeMatchText(s) {
    return String(s || "").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
  }
  var META_LINE_RE2 = /^\s*(作词|作曲|编曲|词|曲|演唱|歌手|制作人|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|出品|发行|监制|统筹|企划|文案|封面|OP|SP|Lyricist|Composer|Arranger|Producer)\s*[:：]/i;
  function matchAmllTranslationsToLyrics(targetLyrics, xmlText, {
    translationLang = "zh-CN",
    needTranslate = true,
    needRomanize = false,
    overrideTranslation = false,
    overrideRomanization = false,
    maxTimeDiffMs = 800,
    minCoverage = 0.6
  } = {}) {
    const empty = {
      translatedApplied: false,
      romanizedApplied: false,
      translatedLines: {},
      romanizedLines: {},
      transCoverage: 0,
      romanCoverage: 0,
      matchedTransCount: 0,
      matchedRomanCount: 0
    };
    if (!Array.isArray(targetLyrics) || targetLyrics.length === 0 || !xmlText) {
      return empty;
    }
    const parsed = parseAmllTtml(xmlText, {
      bgVocalMode: "ignore",
      translationLang
    });
    if (!parsed.ok || parsed.lines.length === 0) return empty;
    if ((!needTranslate || !parsed.hasTranslation) && (!needRomanize || !parsed.hasRomanization)) {
      return empty;
    }
    const amllNorm = parsed.lines.map((l) => ({
      time: Number(l.time) || 0,
      norm: normalizeMatchText(l.originalLyric),
      translatedLyric: String(l.translatedLyric || "").trim(),
      romanLyric: String(l.romanLyric || "").trim()
    }));
    const translatedLines = {};
    const romanizedLines = {};
    let eligibleTrans = 0;
    let eligibleRoman = 0;
    let matchedTrans = 0;
    let matchedRoman = 0;
    for (let i = 0; i < targetLyrics.length; i++) {
      const line = targetLyrics[i];
      if (!line) continue;
      const orig = String(line.originalLyric || "").trim();
      if (!orig || line.isInterlude || META_LINE_RE2.test(orig)) continue;
      const wantT = Boolean(
        needTranslate && (overrideTranslation || !String(line.translatedLyric || "").trim())
      );
      const wantR = Boolean(
        needRomanize && (overrideRomanization || !String(line.romanLyric || "").trim())
      );
      if (!wantT && !wantR) continue;
      if (wantT) eligibleTrans++;
      if (wantR) eligibleRoman++;
      const tMs = Number(line.time) || 0;
      const norm = normalizeMatchText(orig);
      let best = null;
      let bestScore = Infinity;
      for (let j = 0; j < amllNorm.length; j++) {
        const cand = amllNorm[j];
        const dt = Math.abs(cand.time - tMs);
        const exactText = Boolean(norm && cand.norm && norm === cand.norm);
        if (exactText && dt <= 3e3) {
          const score = dt * 0.1;
          if (score < bestScore) {
            bestScore = score;
            best = cand;
          }
        } else if (dt <= maxTimeDiffMs) {
          const score = 1e3 + dt;
          if (score < bestScore) {
            bestScore = score;
            best = cand;
          }
        }
      }
      if (!best) continue;
      if (wantT && best.translatedLyric) {
        translatedLines[String(i)] = best.translatedLyric;
        matchedTrans++;
      }
      if (wantR && best.romanLyric) {
        romanizedLines[String(i)] = best.romanLyric;
        matchedRoman++;
      }
    }
    const transCoverage = eligibleTrans > 0 ? matchedTrans / eligibleTrans : 0;
    const romanCoverage = eligibleRoman > 0 ? matchedRoman / eligibleRoman : 0;
    const translatedApplied = Boolean(
      needTranslate && matchedTrans > 0 && transCoverage >= minCoverage
    );
    const romanizedApplied = Boolean(
      needRomanize && matchedRoman > 0 && romanCoverage >= minCoverage
    );
    return {
      translatedApplied,
      romanizedApplied,
      translatedLines: translatedApplied ? translatedLines : {},
      romanizedLines: romanizedApplied ? romanizedLines : {},
      transCoverage,
      romanCoverage,
      matchedTransCount: matchedTrans,
      matchedRomanCount: matchedRoman
    };
  }

  // src/llm/protocols/openai-chat.js
  function trimTrailingSlash(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }
  function extractJsonError(json) {
    if (!json || typeof json !== "object") return "";
    if (typeof json.error === "string") return json.error;
    if (json.error && typeof json.error === "object") {
      return json.error.message || json.error.detail || json.error.code || JSON.stringify(json.error);
    }
    return json.message || json.detail || "";
  }
  function normalizeUrl(baseUrl) {
    const trimmed = trimTrailingSlash(baseUrl);
    if (!trimmed) return "";
    if (/\/chat\/completions$/i.test(trimmed)) {
      return trimmed;
    }
    return `${trimmed}/chat/completions`;
  }
  var VALID_THINKING_LEVELS = /* @__PURE__ */ new Set(["off", "low", "medium", "high", "auto"]);
  function resolveThinkingLevel(endpoint, omitThinking) {
    if (omitThinking) return "auto";
    const raw = String(endpoint && endpoint.thinkingLevel ? endpoint.thinkingLevel : "off").trim().toLowerCase();
    return VALID_THINKING_LEVELS.has(raw) ? raw : "off";
  }
  function buildRequest({
    endpoint,
    systemPrompt = "",
    userPrompt = "",
    withAudio = false,
    stream = true,
    maxTokens = 0,
    omitThinking = false
  }) {
    const url = normalizeUrl(endpoint && endpoint.baseUrl);
    const headers = {
      "Content-Type": "application/json"
    };
    const apiKey = endpoint && endpoint.apiKey ? String(endpoint.apiKey).trim() : "";
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }
    const messages = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: String(systemPrompt) });
    }
    if (withAudio) {
      messages.push({
        role: "user",
        content: [
          { type: "text", text: String(userPrompt) },
          {
            type: "input_audio",
            input_audio: {
              data: "{{AUDIO_BASE64}}",
              format: "mp3"
            }
          }
        ]
      });
    } else {
      messages.push({
        role: "user",
        content: String(userPrompt)
      });
    }
    const payload = {
      model: endpoint && endpoint.model ? String(endpoint.model).trim() : "",
      messages,
      stream: Boolean(stream)
    };
    if (typeof maxTokens === "number" && maxTokens > 0) {
      payload.max_tokens = maxTokens;
    }
    const thinkingLevel = resolveThinkingLevel(endpoint, omitThinking);
    if (thinkingLevel === "off") {
      payload.reasoning_effort = "none";
    } else if (thinkingLevel === "low" || thinkingLevel === "medium" || thinkingLevel === "high") {
      payload.reasoning_effort = thinkingLevel;
    }
    return {
      method: "POST",
      url,
      headers,
      body: JSON.stringify(payload)
    };
  }
  function parseSseEvent({ data }) {
    const raw = typeof data === "string" ? data.trim() : "";
    if (!raw) return { text: "", done: false };
    if (raw === "[DONE]") return { text: "", done: true };
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      return { text: "", done: false };
    }
    if (json && json.error) {
      return { text: "", done: true, error: extractJsonError(json) || "OpenAI Chat \u6D41\u5F0F\u8FD4\u56DE\u9519\u8BEF" };
    }
    const choices = Array.isArray(json && json.choices) ? json.choices : [];
    if (choices.length === 0) {
      return { text: "", done: false };
    }
    const delta = choices[0] && choices[0].delta;
    let text = "";
    if (delta && typeof delta.content === "string") {
      text = delta.content;
    } else if (delta && Array.isArray(delta.content)) {
      for (let i = 0; i < delta.content.length; i++) {
        const part = delta.content[i];
        if (part && typeof part.text === "string") {
          text += part.text;
        }
      }
    }
    return { text, done: false };
  }
  function parseNonStreamResponse(json) {
    if (!json || typeof json !== "object") {
      return { text: "" };
    }
    if (json.error) {
      return { text: "", error: extractJsonError(json) || "OpenAI Chat \u63A5\u53E3\u8FD4\u56DE\u9519\u8BEF" };
    }
    const choices = Array.isArray(json.choices) ? json.choices : [];
    if (choices.length === 0) {
      return { text: "" };
    }
    const msg = choices[0] && choices[0].message;
    if (!msg) return { text: "" };
    if (typeof msg.content === "string") {
      return { text: msg.content };
    }
    if (Array.isArray(msg.content)) {
      let text = "";
      for (let i = 0; i < msg.content.length; i++) {
        const part = msg.content[i];
        if (part && typeof part.text === "string") {
          text += part.text;
        }
      }
      return { text };
    }
    return { text: "" };
  }
  var openai_chat_default = {
    id: "openai-chat",
    label: "OpenAI Chat",
    normalizeUrl,
    buildRequest,
    parseSseEvent,
    parseNonStreamResponse
  };

  // src/llm/protocols/openai-responses.js
  function trimTrailingSlash2(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }
  function extractJsonError2(json) {
    if (!json || typeof json !== "object") return "";
    if (typeof json.error === "string") return json.error;
    if (json.error && typeof json.error === "object") {
      return json.error.message || json.error.detail || json.error.code || JSON.stringify(json.error);
    }
    if (json.response && json.response.error) {
      return json.response.error.message || json.response.error.code || JSON.stringify(json.response.error);
    }
    return json.message || json.detail || "";
  }
  function normalizeUrl2(baseUrl) {
    const trimmed = trimTrailingSlash2(baseUrl);
    if (!trimmed) return "";
    if (/\/responses$/i.test(trimmed)) {
      return trimmed;
    }
    return `${trimmed}/responses`;
  }
  var VALID_THINKING_LEVELS2 = /* @__PURE__ */ new Set(["off", "low", "medium", "high", "auto"]);
  function resolveThinkingLevel2(endpoint, omitThinking) {
    if (omitThinking) return "auto";
    const raw = String(endpoint && endpoint.thinkingLevel ? endpoint.thinkingLevel : "off").trim().toLowerCase();
    return VALID_THINKING_LEVELS2.has(raw) ? raw : "off";
  }
  function buildRequest2({
    endpoint,
    systemPrompt = "",
    userPrompt = "",
    withAudio = false,
    stream = true,
    maxTokens = 0,
    omitThinking = false
  }) {
    const url = normalizeUrl2(endpoint && endpoint.baseUrl);
    const headers = {
      "Content-Type": "application/json"
    };
    const apiKey = endpoint && endpoint.apiKey ? String(endpoint.apiKey).trim() : "";
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }
    const userContent = [
      { type: "input_text", text: String(userPrompt) }
    ];
    if (withAudio) {
      userContent.push({
        type: "input_audio",
        input_audio: {
          data: "{{AUDIO_BASE64}}",
          format: "mp3"
        }
      });
    }
    const payload = {
      model: endpoint && endpoint.model ? String(endpoint.model).trim() : "",
      input: [
        {
          role: "user",
          content: userContent
        }
      ],
      stream: Boolean(stream)
    };
    if (systemPrompt) {
      payload.instructions = String(systemPrompt);
    }
    if (typeof maxTokens === "number" && maxTokens > 0) {
      payload.max_output_tokens = maxTokens;
    }
    const thinkingLevel = resolveThinkingLevel2(endpoint, omitThinking);
    if (thinkingLevel === "off") {
      payload.reasoning = { effort: "none" };
    } else if (thinkingLevel === "low" || thinkingLevel === "medium" || thinkingLevel === "high") {
      payload.reasoning = { effort: thinkingLevel };
    }
    return {
      method: "POST",
      url,
      headers,
      body: JSON.stringify(payload)
    };
  }
  function parseSseEvent2({ event = "", data }) {
    const raw = typeof data === "string" ? data.trim() : "";
    if (!raw) return { text: "", done: false };
    if (raw === "[DONE]") return { text: "", done: true };
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      return { text: "", done: false };
    }
    const evType = String(event || json && json.type || "");
    if (evType === "error" || evType === "response.failed" || json && json.error) {
      return {
        text: "",
        done: true,
        error: extractJsonError2(json) || "OpenAI Responses \u6D41\u5F0F\u8FD4\u56DE\u9519\u8BEF"
      };
    }
    if (evType === "response.output_text.delta") {
      const delta = json && typeof json.delta === "string" ? json.delta : "";
      return { text: delta, done: false };
    }
    if (evType === "response.completed") {
      return { text: "", done: true };
    }
    return { text: "", done: false };
  }
  function parseNonStreamResponse2(json) {
    if (!json || typeof json !== "object") {
      return { text: "" };
    }
    if (json.error) {
      return { text: "", error: extractJsonError2(json) || "OpenAI Responses \u63A5\u53E3\u8FD4\u56DE\u9519\u8BEF" };
    }
    if (typeof json.output_text === "string") {
      return { text: json.output_text };
    }
    const output = Array.isArray(json.output) ? json.output : [];
    let text = "";
    for (let i = 0; i < output.length; i++) {
      const item = output[i];
      const content = item && Array.isArray(item.content) ? item.content : [];
      for (let j = 0; j < content.length; j++) {
        const part = content[j];
        if (part && typeof part.text === "string") {
          text += part.text;
        }
      }
    }
    return { text };
  }
  var openai_responses_default = {
    id: "openai-responses",
    label: "OpenAI Responses",
    normalizeUrl: normalizeUrl2,
    buildRequest: buildRequest2,
    parseSseEvent: parseSseEvent2,
    parseNonStreamResponse: parseNonStreamResponse2
  };

  // src/llm/protocols/gemini.js
  function trimTrailingSlash3(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }
  function extractJsonError3(json) {
    if (!json || typeof json !== "object") return "";
    if (typeof json.error === "string") return json.error;
    if (json.error && typeof json.error === "object") {
      return json.error.message || json.error.status || JSON.stringify(json.error);
    }
    return json.message || "";
  }
  function extractGeminiCandidateText(json) {
    const candidates = Array.isArray(json && json.candidates) ? json.candidates : [];
    if (candidates.length === 0) return "";
    const content = candidates[0] && candidates[0].content;
    const parts = Array.isArray(content && content.parts) ? content.parts : [];
    let text = "";
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part || part.thought) continue;
      if (typeof part.text === "string") {
        text += part.text;
      }
    }
    return text;
  }
  function normalizeUrl3(baseUrl, model) {
    const trimmed = trimTrailingSlash3(baseUrl);
    if (!trimmed) return "";
    if (/:streamGenerateContent/i.test(trimmed)) {
      return trimmed.indexOf("alt=sse") >= 0 ? trimmed : `${trimmed}${trimmed.indexOf("?") >= 0 ? "&" : "?"}alt=sse`;
    }
    const hasV1Beta = /\/v1beta(?:$|\/)/i.test(trimmed);
    const base = hasV1Beta ? trimmed : `${trimmed}/v1beta`;
    const encodedModel = encodeURIComponent(String(model || "").trim());
    return `${base}/models/${encodedModel}:streamGenerateContent?alt=sse`;
  }
  var VALID_THINKING_LEVELS3 = /* @__PURE__ */ new Set(["off", "low", "medium", "high", "auto"]);
  function resolveThinkingLevel3(endpoint, omitThinking) {
    if (omitThinking) return "auto";
    const raw = String(endpoint && endpoint.thinkingLevel ? endpoint.thinkingLevel : "off").trim().toLowerCase();
    return VALID_THINKING_LEVELS3.has(raw) ? raw : "off";
  }
  function buildGeminiThinkingConfig(model, thinkingLevel) {
    if (thinkingLevel === "auto") return null;
    if (/gemini-3/i.test(model)) {
      const levelMap = {
        off: "minimal",
        low: "low",
        medium: "medium",
        high: "high"
      };
      return { thinkingLevel: levelMap[thinkingLevel] || "minimal" };
    }
    const budgetMap = {
      off: 0,
      low: 1024,
      medium: 8192,
      high: 24576
    };
    return { thinkingBudget: budgetMap[thinkingLevel] ?? 0 };
  }
  function buildRequest3({
    endpoint,
    systemPrompt = "",
    userPrompt = "",
    withAudio = false,
    maxTokens = 0,
    omitThinking = false
  }) {
    const model = endpoint && endpoint.model ? String(endpoint.model).trim() : "";
    const url = normalizeUrl3(endpoint && endpoint.baseUrl, model);
    const headers = {
      "Content-Type": "application/json"
    };
    const apiKey = endpoint && endpoint.apiKey ? String(endpoint.apiKey).trim() : "";
    if (apiKey) {
      headers["x-goog-api-key"] = apiKey;
    }
    const parts = [{ text: String(userPrompt) }];
    if (withAudio) {
      parts.push({
        inlineData: {
          mimeType: "audio/mp3",
          data: "{{AUDIO_BASE64}}"
        }
      });
    }
    const payload = {
      contents: [
        {
          role: "user",
          parts
        }
      ]
    };
    if (systemPrompt) {
      payload.systemInstruction = {
        parts: [{ text: String(systemPrompt) }]
      };
    }
    const generationConfig = {};
    if (typeof maxTokens === "number" && maxTokens > 0) {
      generationConfig.maxOutputTokens = maxTokens;
    }
    const thinkingLevel = resolveThinkingLevel3(endpoint, omitThinking);
    const thinkingConfig = buildGeminiThinkingConfig(model, thinkingLevel);
    if (thinkingConfig) {
      generationConfig.thinkingConfig = thinkingConfig;
    }
    if (Object.keys(generationConfig).length > 0) {
      payload.generationConfig = generationConfig;
    }
    return {
      method: "POST",
      url,
      headers,
      body: JSON.stringify(payload)
    };
  }
  function parseSseEvent3({ data }) {
    const raw = typeof data === "string" ? data.trim() : "";
    if (!raw) return { text: "", done: false };
    if (raw === "[DONE]") return { text: "", done: true };
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      return { text: "", done: false };
    }
    if (json && json.error) {
      return {
        text: "",
        done: true,
        error: extractJsonError3(json) || "Gemini \u6D41\u5F0F\u8FD4\u56DE\u9519\u8BEF"
      };
    }
    if (json && json.promptFeedback && json.promptFeedback.blockReason && !json.candidates) {
      return {
        text: "",
        done: true,
        error: `Gemini \u8BF7\u6C42\u88AB\u62E6\u622A: ${json.promptFeedback.blockReason}`
      };
    }
    return {
      text: extractGeminiCandidateText(json),
      done: false
    };
  }
  function parseNonStreamResponse3(json) {
    if (!json) return { text: "" };
    const list = Array.isArray(json) ? json : [json];
    let text = "";
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || typeof item !== "object") continue;
      if (item.error) {
        return { text: "", error: extractJsonError3(item) || "Gemini \u63A5\u53E3\u8FD4\u56DE\u9519\u8BEF" };
      }
      text += extractGeminiCandidateText(item);
    }
    return { text };
  }
  var gemini_default = {
    id: "gemini",
    label: "Google Gemini",
    normalizeUrl: normalizeUrl3,
    buildRequest: buildRequest3,
    parseSseEvent: parseSseEvent3,
    parseNonStreamResponse: parseNonStreamResponse3
  };

  // src/llm/protocols/anthropic.js
  function trimTrailingSlash4(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }
  function extractJsonError4(json) {
    if (!json || typeof json !== "object") return "";
    if (typeof json.error === "string") return json.error;
    if (json.error && typeof json.error === "object") {
      return json.error.message || json.error.type || JSON.stringify(json.error);
    }
    return json.message || "";
  }
  function normalizeUrl4(baseUrl) {
    const trimmed = trimTrailingSlash4(baseUrl);
    if (!trimmed) return "";
    if (/\/messages$/i.test(trimmed)) {
      return trimmed;
    }
    if (/\/v1$/i.test(trimmed)) {
      return `${trimmed}/messages`;
    }
    return `${trimmed}/v1/messages`;
  }
  var VALID_THINKING_LEVELS4 = /* @__PURE__ */ new Set(["off", "low", "medium", "high", "auto"]);
  var ANTHROPIC_THINKING_BUDGETS = {
    low: 1024,
    medium: 4096,
    high: 10240
  };
  function resolveThinkingLevel4(endpoint, omitThinking) {
    if (omitThinking) return "auto";
    const raw = String(endpoint && endpoint.thinkingLevel ? endpoint.thinkingLevel : "off").trim().toLowerCase();
    return VALID_THINKING_LEVELS4.has(raw) ? raw : "off";
  }
  function buildRequest4({
    endpoint,
    systemPrompt = "",
    userPrompt = "",
    withAudio = false,
    stream = true,
    maxTokens = 4096,
    omitThinking = false
  }) {
    const url = normalizeUrl4(endpoint && endpoint.baseUrl);
    const headers = {
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01"
    };
    const apiKey = endpoint && endpoint.apiKey ? String(endpoint.apiKey).trim() : "";
    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }
    let content;
    if (withAudio) {
      content = [
        { type: "text", text: String(userPrompt) },
        {
          type: "input_audio",
          source: {
            type: "base64",
            media_type: "audio/mp3",
            data: "{{AUDIO_BASE64}}"
          }
        }
      ];
    } else {
      content = String(userPrompt);
    }
    let resolvedMaxTokens = typeof maxTokens === "number" && maxTokens > 0 ? maxTokens : 4096;
    const thinkingLevel = resolveThinkingLevel4(endpoint, omitThinking);
    let thinkingField = null;
    if (thinkingLevel === "off") {
      thinkingField = { type: "disabled" };
    } else if (ANTHROPIC_THINKING_BUDGETS[thinkingLevel]) {
      const budget = ANTHROPIC_THINKING_BUDGETS[thinkingLevel];
      thinkingField = { type: "enabled", budget_tokens: budget };
      if (resolvedMaxTokens <= budget) {
        resolvedMaxTokens = budget + 4096;
      }
    }
    const payload = {
      model: endpoint && endpoint.model ? String(endpoint.model).trim() : "",
      max_tokens: resolvedMaxTokens,
      messages: [
        { role: "user", content }
      ],
      stream: Boolean(stream)
    };
    if (thinkingField) {
      payload.thinking = thinkingField;
    }
    if (systemPrompt) {
      payload.system = String(systemPrompt);
    }
    return {
      method: "POST",
      url,
      headers,
      body: JSON.stringify(payload)
    };
  }
  function parseSseEvent4({ event = "", data }) {
    const raw = typeof data === "string" ? data.trim() : "";
    if (!raw) return { text: "", done: false };
    if (raw === "[DONE]") return { text: "", done: true };
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      return { text: "", done: false };
    }
    const evType = String(event || json && json.type || "");
    if (evType === "error" || json && json.error) {
      return {
        text: "",
        done: true,
        error: extractJsonError4(json) || "Anthropic \u6D41\u5F0F\u8FD4\u56DE\u9519\u8BEF"
      };
    }
    if (evType === "content_block_delta" && json && json.delta && json.delta.type === "text_delta") {
      const text = typeof json.delta.text === "string" ? json.delta.text : "";
      return { text, done: false };
    }
    if (evType === "message_stop") {
      return { text: "", done: true };
    }
    return { text: "", done: false };
  }
  function parseNonStreamResponse4(json) {
    if (!json || typeof json !== "object") {
      return { text: "" };
    }
    if (json.error) {
      return { text: "", error: extractJsonError4(json) || "Anthropic \u63A5\u53E3\u8FD4\u56DE\u9519\u8BEF" };
    }
    const content = Array.isArray(json.content) ? json.content : [];
    let text = "";
    for (let i = 0; i < content.length; i++) {
      const part = content[i];
      if (part && part.type === "text" && typeof part.text === "string") {
        text += part.text;
      }
    }
    return { text };
  }
  var anthropic_default = {
    id: "anthropic",
    label: "Anthropic",
    normalizeUrl: normalizeUrl4,
    buildRequest: buildRequest4,
    parseSseEvent: parseSseEvent4,
    parseNonStreamResponse: parseNonStreamResponse4
  };

  // src/llm/protocols/index.js
  var PROTOCOLS = {
    "openai-chat": openai_chat_default,
    "openai-responses": openai_responses_default,
    gemini: gemini_default,
    anthropic: anthropic_default
  };
  function getProtocol(protocolId) {
    const key = String(protocolId || "").trim().toLowerCase();
    const adapter = Object.prototype.hasOwnProperty.call(PROTOCOLS, key) ? PROTOCOLS[key] : null;
    if (!adapter) {
      throw new Error(`\u4E0D\u652F\u6301\u7684 LLM \u534F\u8BAE\u7C7B\u578B: ${protocolId}`);
    }
    return adapter;
  }

  // src/llm/client.js
  var AUDIO_UNSUPPORTED_RE = /input_audio|inlineData|audio.*not\s+support|unsupported.*(media|mime|modal|audio|content\s*type)|multimodal|does\s+not\s+support\s+audio|unknown\s+variant.*input_audio|invalid.*content.*type/i;
  var THINKING_UNSUPPORTED_RE = /reasoning_effort|thinkingConfig|thinking_budget|thinking_level|budget_tokens|(?:unknown|unrecognized|unsupported|unexpected|extra|invalid).*(?:reasoning|thinking)|(?:reasoning|thinking).*(?:not\s+support|unsupported|unrecognized|unknown|invalid|cannot\s+be\s+disabled)/i;
  var MAX_RAW_BODY_BYTES = 8 * 1024 * 1024;
  function createLlmError(info) {
    const err = new Error(info && info.message ? String(info.message) : "LLM \u8BF7\u6C42\u5931\u8D25");
    err.name = info && info.isCancelled ? "AbortError" : "LlmRequestError";
    err.status = info && typeof info.status === "number" ? info.status : 0;
    err.errorCode = info && info.errorCode ? String(info.errorCode) : "";
    err.bodyText = info && info.bodyText ? String(info.bodyText) : "";
    err.audioUnsupported = Boolean(info && info.audioUnsupported);
    err.isCancelled = Boolean(info && info.isCancelled);
    return err;
  }
  function extractErrorMessage(bodyText, fallback = "") {
    const raw = typeof bodyText === "string" ? bodyText.trim() : "";
    if (!raw) return fallback;
    try {
      let parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsed = parsed[0];
      }
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.error === "string" && parsed.error.trim()) {
          return parsed.error.trim();
        }
        if (parsed.error && typeof parsed.error === "object") {
          const nested = parsed.error.message || parsed.error.detail || parsed.error.reason || parsed.error.status || parsed.error.type;
          if (typeof nested === "string" && nested.trim()) {
            return nested.trim();
          }
        }
        const top = parsed.message || parsed.detail || parsed.msg || parsed.reason;
        if (typeof top === "string" && top.trim()) {
          return top.trim();
        }
      }
    } catch {
    }
    const plain = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!plain) return fallback;
    return plain.length > 300 ? `${plain.slice(0, 300)}...` : plain;
  }
  function isAudioUnsupportedError(status, bodyText) {
    if (status !== 400 && status !== 404 && status !== 415 && status !== 422) {
      return false;
    }
    const raw = typeof bodyText === "string" ? bodyText : "";
    const extracted = extractErrorMessage(raw, raw);
    return AUDIO_UNSUPPORTED_RE.test(extracted) || AUDIO_UNSUPPORTED_RE.test(raw);
  }
  function isThinkingUnsupportedError(status, bodyText) {
    if (status !== 400 && status !== 422) {
      return false;
    }
    const raw = typeof bodyText === "string" ? bodyText : "";
    const extracted = extractErrorMessage(raw, raw);
    return THINKING_UNSUPPORTED_RE.test(extracted) || THINKING_UNSUPPORTED_RE.test(raw);
  }
  function createNativeTransport(nativeBridge) {
    if (!nativeBridge || typeof nativeBridge.nativeCallJson !== "function") {
      throw new Error("\u7F3A\u5C11\u6709\u6548\u7684 nativeBridge.nativeCallJson \u5B9E\u4F8B");
    }
    return {
      async httpStart(reqPayload) {
        return nativeBridge.nativeCallJson("lyricforge.http_start", [JSON.stringify(reqPayload)]);
      },
      async httpPoll(reqId) {
        return nativeBridge.nativeCallJson("lyricforge.http_poll", [reqId]);
      },
      async httpCancel(reqId) {
        return nativeBridge.nativeCallJson("lyricforge.http_cancel", [reqId]);
      }
    };
  }
  function sleepWithSignal(ms, signal) {
    if (signal && signal.aborted) {
      return Promise.reject(createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true }));
    }
    return new Promise((resolve, reject) => {
      let timer = 0;
      const onAbort = () => {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true }));
      };
      timer = setTimeout(() => {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      if (signal) {
        signal.addEventListener("abort", onAbort, { once: true });
      }
    });
  }
  function isStandaloneSseData(line) {
    const trimmed = line.trim();
    if (!trimmed) return false;
    if (trimmed === "[DONE]") return true;
    if (trimmed.charAt(0) !== "{" && trimmed.charAt(0) !== "[") return false;
    try {
      JSON.parse(trimmed);
      return true;
    } catch {
      return false;
    }
  }
  async function streamHttpRequest({
    reqPayload,
    protocol,
    signal,
    nativeBridge,
    transport,
    onTextDelta,
    onProgress,
    minPollMs = 25,
    maxPollMs = 60
  }) {
    const activeTransport = transport || createNativeTransport(nativeBridge);
    if (signal && signal.aborted) {
      throw createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true });
    }
    const startRes = await activeTransport.httpStart(reqPayload);
    if (!startRes || !startRes.ok || !(startRes.reqId > 0)) {
      throw createLlmError({
        status: 0,
        errorCode: startRes && startRes.errorCode || "HTTP_START_FAILED",
        message: startRes && startRes.error || "\u542F\u52A8\u539F\u751F HTTP \u8BF7\u6C42\u5931\u8D25"
      });
    }
    const reqId = startRes.reqId;
    let cancelledByClient = false;
    const triggerCancel = () => {
      if (cancelledByClient) return;
      cancelledByClient = true;
      try {
        Promise.resolve(activeTransport.httpCancel(reqId)).catch(() => {
        });
      } catch {
      }
    };
    if (signal) {
      if (signal.aborted) {
        triggerCancel();
        throw createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true });
      }
      signal.addEventListener("abort", triggerCancel, { once: true });
    }
    let pollDelay = Math.max(10, minPollMs);
    const pollMax = Math.max(pollDelay, maxPollMs);
    let lastStatus = 0;
    let lastAudioInfo = null;
    let rawBody = "";
    let sseBuffer = "";
    let trailingCr = false;
    let currentEvent = "";
    let dataLines = [];
    let sawSseData = false;
    let totalEmittedText = "";
    let streamErrorMsg = "";
    let sseStreamDone = false;
    const dispatchSseEvent = () => {
      if (dataLines.length === 0) {
        currentEvent = "";
        return;
      }
      const dataStr = dataLines.join("\n");
      const evName = currentEvent;
      currentEvent = "";
      dataLines = [];
      const parsed = protocol.parseSseEvent({ event: evName, data: dataStr });
      if (!parsed) return;
      if (parsed.error) {
        streamErrorMsg = parsed.error;
      }
      if (typeof parsed.text === "string" && parsed.text.length > 0) {
        totalEmittedText += parsed.text;
        if (typeof onTextDelta === "function") {
          onTextDelta(parsed.text);
        }
      }
      if (parsed.done) {
        sseStreamDone = true;
      }
    };
    const processSseLine = (line) => {
      if (line === "") {
        dispatchSseEvent();
        return;
      }
      if (line.charAt(0) === ":") {
        return;
      }
      if (line.indexOf("event:") === 0) {
        currentEvent = line.slice(6).trim();
        return;
      }
      if (line.indexOf("data:") === 0) {
        sawSseData = true;
        const content = line.charAt(5) === " " ? line.slice(6) : line.slice(5);
        if (dataLines.length === 1 && !currentEvent && isStandaloneSseData(dataLines[0])) {
          dispatchSseEvent();
        }
        dataLines.push(content);
      }
    };
    const feedChunk = (chunk) => {
      if (typeof chunk !== "string" || chunk.length === 0) return;
      if (rawBody.length < MAX_RAW_BODY_BYTES) {
        const remain = MAX_RAW_BODY_BYTES - rawBody.length;
        rawBody += chunk.length > remain ? chunk.slice(0, remain) : chunk;
      }
      let text = chunk;
      if (trailingCr) {
        trailingCr = false;
        if (text.charAt(0) !== "\n") {
          text = `
${text}`;
        }
      }
      if (text.length > 0 && text.charAt(text.length - 1) === "\r") {
        trailingCr = true;
        text = text.slice(0, -1);
      }
      const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      sseBuffer += normalized;
      let idx = sseBuffer.indexOf("\n");
      while (idx >= 0) {
        const line = sseBuffer.slice(0, idx);
        sseBuffer = sseBuffer.slice(idx + 1);
        processSseLine(line);
        idx = sseBuffer.indexOf("\n");
      }
    };
    const flushSseTail = () => {
      if (trailingCr) {
        trailingCr = false;
        processSseLine(sseBuffer);
        sseBuffer = "";
      }
      if (sseBuffer.length > 0) {
        processSseLine(sseBuffer);
        sseBuffer = "";
      }
      dispatchSseEvent();
    };
    try {
      while (true) {
        if (signal && signal.aborted) {
          triggerCancel();
          throw createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true });
        }
        const pollRes = await activeTransport.httpPoll(reqId);
        if (signal && signal.aborted) {
          triggerCancel();
          throw createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true });
        }
        if (!pollRes || typeof pollRes !== "object") {
          throw createLlmError({
            status: lastStatus,
            errorCode: "POLL_INVALID_RESPONSE",
            message: "HTTP \u8F6E\u8BE2\u8FD4\u56DE\u65E0\u6548\u7ED3\u679C"
          });
        }
        if (typeof pollRes.status === "number" && pollRes.status > 0) {
          lastStatus = pollRes.status;
        }
        if (pollRes.audioInfo) {
          lastAudioInfo = pollRes.audioInfo;
        }
        if (typeof onProgress === "function") {
          onProgress({
            state: pollRes.state || "streaming",
            status: lastStatus,
            audioInfo: lastAudioInfo
          });
        }
        const chunks = Array.isArray(pollRes.chunks) ? pollRes.chunks : [];
        let hadNewData = false;
        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          if (typeof chunk === "string" && chunk.length > 0) {
            hadNewData = true;
            feedChunk(chunk);
          }
        }
        if (pollRes.state === "cancelled") {
          throw createLlmError({
            status: lastStatus,
            errorCode: pollRes.errorCode || "CANCELLED",
            message: pollRes.error || "\u8BF7\u6C42\u5DF2\u53D6\u6D88",
            isCancelled: true
          });
        }
        if (pollRes.state === "error") {
          const errCode = pollRes.errorCode || "HTTP_ERROR";
          const errMsg = pollRes.error || extractErrorMessage(rawBody, "\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25");
          throw createLlmError({
            status: lastStatus,
            errorCode: errCode,
            bodyText: rawBody,
            message: errMsg,
            audioUnsupported: isAudioUnsupportedError(lastStatus, rawBody || errMsg)
          });
        }
        if (pollRes.state === "done") {
          flushSseTail();
          if (lastStatus >= 400) {
            const errMsg = extractErrorMessage(rawBody, `HTTP ${lastStatus}`);
            throw createLlmError({
              status: lastStatus,
              errorCode: `HTTP_${lastStatus}`,
              bodyText: rawBody,
              message: errMsg,
              audioUnsupported: isAudioUnsupportedError(lastStatus, rawBody)
            });
          }
          if (streamErrorMsg) {
            const effectiveStatus = lastStatus || 400;
            throw createLlmError({
              status: effectiveStatus,
              errorCode: "STREAM_ERROR",
              bodyText: rawBody,
              message: streamErrorMsg,
              audioUnsupported: isAudioUnsupportedError(effectiveStatus, `${streamErrorMsg}
${rawBody}`)
            });
          }
          if (!sawSseData && rawBody.trim().length > 0) {
            let nonStreamJson = null;
            try {
              nonStreamJson = JSON.parse(rawBody.trim());
            } catch {
              nonStreamJson = null;
            }
            if (nonStreamJson !== null && typeof protocol.parseNonStreamResponse === "function") {
              const parsed = protocol.parseNonStreamResponse(nonStreamJson);
              if (parsed && parsed.error) {
                const effectiveStatus = lastStatus || 400;
                throw createLlmError({
                  status: effectiveStatus,
                  errorCode: "NON_STREAM_ERROR",
                  bodyText: rawBody,
                  message: parsed.error,
                  audioUnsupported: isAudioUnsupportedError(effectiveStatus, `${parsed.error}
${rawBody}`)
                });
              }
              if (parsed && typeof parsed.text === "string" && parsed.text.length > 0) {
                totalEmittedText += parsed.text;
                if (typeof onTextDelta === "function") {
                  onTextDelta(parsed.text);
                }
              }
            }
          }
          return {
            text: totalEmittedText,
            status: lastStatus || 200,
            audioInfo: lastAudioInfo,
            sseStreamDone
          };
        }
        if (hadNewData) {
          pollDelay = Math.max(10, minPollMs);
        } else {
          pollDelay = Math.min(pollMax, pollDelay + 7);
        }
        await sleepWithSignal(pollDelay, signal);
      }
    } finally {
      if (signal) {
        signal.removeEventListener("abort", triggerCancel);
      }
    }
  }
  async function streamLlmRequest({
    endpoint,
    systemPrompt = "",
    userPrompt = "",
    withAudio = false,
    audioSource = null,
    proxy = { mode: "system", url: "" },
    timeoutMs = { connect: 15e3, send: 3e4, receive: 12e4 },
    maxTokens = 0,
    signal,
    nativeBridge,
    transport,
    onTextDelta,
    onProgress,
    minPollMs = 25,
    maxPollMs = 60
  }) {
    if (!endpoint || !endpoint.baseUrl || !endpoint.model) {
      throw createLlmError({
        errorCode: "ENDPOINT_NOT_READY",
        message: "LLM \u7AEF\u70B9\u914D\u7F6E\u4E0D\u5B8C\u6574\uFF08\u7F3A\u5C11 Base URL \u6216\u6A21\u578B\u540D\uFF09"
      });
    }
    const protocol = getProtocol(endpoint.protocol || "openai-chat");
    const normalizedThinking = String(endpoint.thinkingLevel || "off").trim().toLowerCase();
    const buildPayload = (omitThinking) => {
      const built = protocol.buildRequest({
        endpoint,
        systemPrompt,
        userPrompt,
        withAudio: Boolean(withAudio),
        stream: true,
        maxTokens,
        omitThinking
      });
      if (!built || !built.url) {
        throw createLlmError({
          errorCode: "INVALID_URL",
          message: "\u65E0\u6CD5\u6784\u9020\u6709\u6548\u7684 LLM \u8BF7\u6C42 URL"
        });
      }
      return {
        method: built.method || "POST",
        url: built.url,
        headers: built.headers || {},
        body: built.body || "",
        proxy: proxy && typeof proxy === "object" ? { mode: proxy.mode || "system", url: proxy.url || "" } : { mode: "system", url: "" },
        timeoutMs: timeoutMs && typeof timeoutMs === "object" ? {
          connect: typeof timeoutMs.connect === "number" ? timeoutMs.connect : 15e3,
          send: typeof timeoutMs.send === "number" ? timeoutMs.send : 3e4,
          receive: typeof timeoutMs.receive === "number" ? timeoutMs.receive : 12e4
        } : { connect: 15e3, send: 3e4, receive: 12e4 },
        audioSource: withAudio && audioSource ? audioSource : null
      };
    };
    try {
      return await streamHttpRequest({
        reqPayload: buildPayload(false),
        protocol,
        signal,
        nativeBridge,
        transport,
        onTextDelta,
        onProgress,
        minPollMs,
        maxPollMs
      });
    } catch (err) {
      if (normalizedThinking === "off" && err && !err.isCancelled && !err.audioUnsupported && isThinkingUnsupportedError(err.status, `${err.message || ""}
${err.bodyText || ""}`)) {
        return streamHttpRequest({
          reqPayload: buildPayload(true),
          protocol,
          signal,
          nativeBridge,
          transport,
          onTextDelta,
          onProgress,
          minPollMs,
          maxPollMs
        });
      }
      throw err;
    }
  }

  // src/amll/client.js
  var AMLL_MIRRORS = {
    dimeta: {
      id: "dimeta",
      label: "Dimeta \u955C\u50CF\uFF08\u63A8\u8350\uFF09",
      template: "https://amll.mirror.dimeta.top/api/db/ncm-lyrics/{id}.ttml"
    },
    bikonoo: {
      id: "bikonoo",
      label: "Bikonoo \u955C\u50CF",
      template: "https://amlldb.bikonoo.com/ncm-lyrics/{id}.ttml"
    },
    gbclstudio: {
      id: "gbclstudio",
      label: "Gbclstudio \u955C\u50CF",
      template: "https://amll-ttml-db.gbclstudio.cn/ncm-lyrics/{id}.ttml"
    },
    github: {
      id: "github",
      label: "GitHub \u5B98\u65B9\u6E90",
      template: "https://raw.githubusercontent.com/amll-dev/amll-ttml-db/main/ncm-lyrics/{id}.ttml"
    },
    custom: {
      id: "custom",
      label: "\u81EA\u5B9A\u4E49 URL \u6A21\u677F",
      template: ""
    }
  };
  var AMLL_MIRROR_OPTIONS = [
    { value: "dimeta", label: AMLL_MIRRORS.dimeta.label },
    { value: "bikonoo", label: AMLL_MIRRORS.bikonoo.label },
    { value: "gbclstudio", label: AMLL_MIRRORS.gbclstudio.label },
    { value: "github", label: AMLL_MIRRORS.github.label },
    { value: "custom", label: AMLL_MIRRORS.custom.label }
  ];
  var NOT_FOUND_TTL_MS = 10 * 60 * 1e3;
  var MAX_NOT_FOUND_ENTRIES = 500;
  var REQUEST_TIMEOUT_MS = 6e3;
  function isValidNcmNumericSongId(songId) {
    const s = String(songId || "").trim();
    return /^\d+$/.test(s) && s !== "0";
  }
  function buildAmllUrl(songId, mirrorId = "dimeta", customTemplate = "") {
    const sid = String(songId || "").trim();
    if (!isValidNcmNumericSongId(sid)) return "";
    if (mirrorId === "custom") {
      const tpl = String(customTemplate || "").trim();
      if (!tpl) return "";
      if (tpl.indexOf("{id}") >= 0) return tpl.replace(/\{id\}/g, encodeURIComponent(sid));
      if (tpl.indexOf("[NCM_ID]") >= 0) return tpl.replace(/\[NCM_ID\]/g, encodeURIComponent(sid));
      return tpl.endsWith("/") ? `${tpl}${sid}.ttml` : `${tpl}/${sid}.ttml`;
    }
    const spec = AMLL_MIRRORS[mirrorId] || AMLL_MIRRORS.dimeta;
    return spec.template.replace(/\{id\}/g, encodeURIComponent(sid));
  }
  function getCandidateMirrors(amllCfg = {}) {
    const primary = String(amllCfg.mirror || "dimeta").trim();
    if (primary === "custom") {
      return ["custom"];
    }
    const order = [];
    if (AMLL_MIRRORS[primary] && primary !== "custom") order.push(primary);
    const fallbacks = ["dimeta", "bikonoo", "gbclstudio", "github"];
    for (let i = 0; i < fallbacks.length; i++) {
      if (!order.includes(fallbacks[i])) order.push(fallbacks[i]);
    }
    return order.slice(0, 2);
  }
  function sleepSignal(ms, signal) {
    if (signal && signal.aborted) return Promise.reject(new Error("ABORTED"));
    return new Promise((resolve, reject) => {
      let timer = 0;
      const onAbort = () => {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(new Error("ABORTED"));
      };
      timer = setTimeout(() => {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
    });
  }
  async function nativeHttpGetText({ url, proxy, signal, nativeBridge, transport, timeoutMs = REQUEST_TIMEOUT_MS }) {
    const activeTransport = transport || createNativeTransport(nativeBridge);
    if (signal && signal.aborted) {
      return { ok: false, cancelled: true, status: 0, text: "" };
    }
    const reqPayload = {
      method: "GET",
      url,
      headers: {
        Accept: "application/ttml+xml, application/xml, text/xml, text/plain, */*"
      },
      body: "",
      timeoutMs
    };
    if (proxy && typeof proxy === "object") {
      reqPayload.proxy = {
        mode: proxy.mode || "system",
        url: proxy.url || ""
      };
    }
    const startRes = await activeTransport.httpStart(reqPayload);
    if (!startRes || !startRes.ok || !(startRes.reqId > 0)) {
      return {
        ok: false,
        status: 0,
        text: "",
        error: startRes && startRes.error || "\u542F\u52A8\u539F\u751F HTTP GET \u5931\u8D25"
      };
    }
    const reqId = startRes.reqId;
    let cancelled = false;
    const triggerCancel = () => {
      if (cancelled) return;
      cancelled = true;
      try {
        Promise.resolve(activeTransport.httpCancel(reqId)).catch(() => {
        });
      } catch {
      }
    };
    if (signal) {
      if (signal.aborted) {
        triggerCancel();
        return { ok: false, cancelled: true, status: 0, text: "" };
      }
      signal.addEventListener("abort", triggerCancel, { once: true });
    }
    let body = "";
    let status = 0;
    try {
      while (true) {
        if (cancelled || signal && signal.aborted) {
          triggerCancel();
          return { ok: false, cancelled: true, status, text: "" };
        }
        const poll = await activeTransport.httpPoll(reqId);
        if (!poll || !poll.ok) {
          return { ok: false, status, text: "", error: poll && poll.error || "HTTP \u8F6E\u8BE2\u5931\u8D25" };
        }
        if (typeof poll.status === "number" && poll.status > 0) {
          status = poll.status;
        }
        if (Array.isArray(poll.chunks)) {
          for (let i = 0; i < poll.chunks.length; i++) {
            if (typeof poll.chunks[i] === "string") body += poll.chunks[i];
          }
        }
        const st = poll.state || "";
        if (st === "done") {
          return {
            ok: status >= 200 && status < 300,
            status,
            text: body
          };
        }
        if (st === "cancelled") {
          return { ok: false, cancelled: true, status, text: "" };
        }
        if (st === "error") {
          return {
            ok: false,
            status,
            text: body,
            error: poll.error || "\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25"
          };
        }
        try {
          await sleepSignal(25, signal);
        } catch {
          triggerCancel();
          return { ok: false, cancelled: true, status, text: "" };
        }
      }
    } finally {
      if (signal) {
        signal.removeEventListener("abort", triggerCancel);
      }
    }
  }
  function createAmllClient({ getConfig: getConfig2, nativeBridge, transport } = {}) {
    const notFoundCache = /* @__PURE__ */ new Map();
    const activeControllers = /* @__PURE__ */ new Map();
    const inFlight = /* @__PURE__ */ new Map();
    function markNotFound(songId) {
      const key = String(songId || "");
      if (!key) return;
      if (notFoundCache.size >= MAX_NOT_FOUND_ENTRIES && !notFoundCache.has(key)) {
        const oldest = notFoundCache.keys().next().value;
        if (oldest !== void 0) notFoundCache.delete(oldest);
      }
      notFoundCache.set(key, Date.now() + NOT_FOUND_TTL_MS);
    }
    function isMarkedNotFound(songId) {
      const key = String(songId || "");
      const exp = notFoundCache.get(key);
      if (!exp) return false;
      if (Date.now() > exp) {
        notFoundCache.delete(key);
        return false;
      }
      return true;
    }
    function clearNegativeCache(songId = "") {
      if (songId) notFoundCache.delete(String(songId));
      else notFoundCache.clear();
    }
    function cancelSong(songId) {
      const key = String(songId || "");
      const ctrl = activeControllers.get(key);
      if (ctrl) {
        activeControllers.delete(key);
        try {
          ctrl.abort();
        } catch {
        }
      }
      inFlight.delete(key);
    }
    function cancelAll() {
      const ctrls = Array.from(activeControllers.values());
      activeControllers.clear();
      inFlight.clear();
      for (let i = 0; i < ctrls.length; i++) {
        try {
          ctrls[i].abort();
        } catch {
        }
      }
    }
    async function fetchTrackTtml(songId, { force = false } = {}) {
      const sid = String(songId || "").trim();
      if (!isValidNcmNumericSongId(sid)) {
        return { ok: false, notFound: true, reason: "non_numeric_song_id" };
      }
      if (!force && isMarkedNotFound(sid)) {
        return { ok: false, notFound: true, cachedNotFound: true };
      }
      if (inFlight.has(sid)) {
        return inFlight.get(sid);
      }
      const cfg = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const amllCfg = cfg.amll || {};
      const candidates = getCandidateMirrors(amllCfg);
      const ctrl = new AbortController();
      activeControllers.set(sid, ctrl);
      const task = (async () => {
        try {
          if (!transport && (!nativeBridge || !nativeBridge.checkNativeAvailable?.())) {
            return { ok: false, reason: "native_unavailable" };
          }
          let lastErr = "";
          for (let i = 0; i < candidates.length; i++) {
            const mirrorId = candidates[i];
            const url = buildAmllUrl(sid, mirrorId, amllCfg.customUrlTemplate);
            if (!url) continue;
            const res = await nativeHttpGetText({
              url,
              proxy: cfg.proxy,
              signal: ctrl.signal,
              nativeBridge,
              transport
            });
            if (res.cancelled) {
              return { ok: false, cancelled: true };
            }
            if (res.ok && res.text && res.text.indexOf("<tt") >= 0) {
              return {
                ok: true,
                songId: sid,
                mirror: mirrorId,
                ttml: res.text
              };
            }
            if (res.status === 404) {
              markNotFound(sid);
              return { ok: false, notFound: true, status: 404, mirror: mirrorId };
            }
            lastErr = res.error || (res.status ? `HTTP ${res.status}` : "\u8BF7\u6C42\u5931\u8D25");
          }
          return { ok: false, reason: "fetch_failed", error: lastErr };
        } finally {
          if (activeControllers.get(sid) === ctrl) {
            activeControllers.delete(sid);
          }
          if (inFlight.get(sid) === task) {
            inFlight.delete(sid);
          }
        }
      })();
      inFlight.set(sid, task);
      return task;
    }
    return {
      fetchTrackTtml,
      clearNegativeCache,
      cancelSong,
      cancelAll
    };
  }

  // src/sink/fetch-interceptor.js
  var MAX_META_FLAGS = 200;
  var songMetaFlags = /* @__PURE__ */ new Map();
  var rawFetch = null;
  var installed = false;
  var deps = {
    getConfig,
    cache: cache_exports,
    parser: lyric_parser_exports,
    getCurrentSongMeta: null,
    onMetaRecorded: null
  };
  function setSongMetaFlag(songId, flags) {
    if (!songId) return;
    if (songMetaFlags.size >= MAX_META_FLAGS && !songMetaFlags.has(songId)) {
      const oldestKey = songMetaFlags.keys().next().value;
      if (oldestKey !== void 0) songMetaFlags.delete(oldestKey);
    }
    songMetaFlags.set(String(songId), Object.assign({ at: Date.now() }, flags));
  }
  function getSongMetaFlags(songId) {
    if (!songId) return null;
    return songMetaFlags.get(String(songId)) || null;
  }
  function extractLyricApiSongId(urlStr, init) {
    if (!urlStr || typeof urlStr !== "string") return "";
    if (!/\/api\/(?:song\/lyric|cloud\/lyric\/get)/i.test(urlStr)) return "";
    try {
      const origin = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "https://music.163.com";
      const u = new URL(urlStr, origin);
      let id = u.searchParams.get("id") || u.searchParams.get("songId") || "";
      if (!id && typeof init?.body === "string") {
        const params = new URLSearchParams(init.body);
        id = params.get("id") || params.get("songId") || "";
      }
      if (id && id !== "0") return String(id);
    } catch {
    }
    try {
      const fallbackId = deps.getCurrentSongMeta?.()?.songId || "";
      return fallbackId && fallbackId !== "0" ? String(fallbackId) : "";
    } catch {
      return "";
    }
  }
  function getProfileOrder(primaryId) {
    const all = ["nla_v3", "sense_voice"];
    const ordered = [];
    if (primaryId && all.includes(primaryId)) ordered.push(primaryId);
    for (let i = 0; i < all.length; i++) {
      if (!ordered.includes(all[i])) ordered.push(all[i]);
    }
    return ordered;
  }
  function isAlignedRecordComplete(rec) {
    if (!rec || rec.partial || !rec.lines || typeof rec.lines !== "object") return false;
    const lineKeys = Object.keys(rec.lines);
    if (!lineKeys.length) return false;
    const total = Number(rec.totalLines) || 0;
    if (total > 0 && lineKeys.length < Math.ceil(total * 0.85)) return false;
    return true;
  }
  function formatLrcTimestampMs(ms) {
    const safe = Math.max(0, Math.round(Number(ms) || 0));
    const min = String(Math.floor(safe / 6e4)).padStart(2, "0");
    const sec = String(Math.floor(safe % 6e4 / 1e3)).padStart(2, "0");
    const milli = String(safe % 1e3).padStart(3, "0");
    return `[${min}:${sec}.${milli}]`;
  }
  function synthesizeSyncedLrcFromAligned(generated, nlaRec, parser) {
    if (!isAlignedRecordComplete(nlaRec)) return "";
    const plainLines = Array.isArray(generated?.plainLines) && generated.plainLines.length > 0 ? generated.plainLines : parser?.parsePlainLines ? parser.parsePlainLines(generated?.lrc || "") : [];
    if (plainLines.length > 0) {
      const times = new Array(plainLines.length).fill(-1);
      for (let i = 0; i < plainLines.length; i++) {
        const ws = nlaRec.lines[String(i)];
        if (Array.isArray(ws) && ws.length > 0) {
          const rawT = Number(ws[0]?.t ?? ws[0]?.time);
          if (Number.isFinite(rawT)) {
            times[i] = Math.max(0, Math.round(rawT));
          }
        }
      }
      const firstValid = times.findIndex((t) => t >= 0);
      if (firstValid < 0) return "";
      for (let i = 0; i < firstValid; i++) times[i] = 0;
      for (let i = firstValid + 1; i < times.length; i++) {
        if (times[i] >= 0) continue;
        let next = i + 1;
        while (next < times.length && times[next] < 0) next++;
        const prevT3 = times[i - 1];
        if (next < times.length) {
          times[i] = Math.round(prevT3 + (times[next] - prevT3) / (next - (i - 1)));
        } else {
          times[i] = prevT3 + 2e3;
        }
      }
      let prevT2 = 0;
      for (let i = 0; i < times.length; i++) {
        if (times[i] < prevT2) times[i] = prevT2;
        prevT2 = times[i];
      }
      const out2 = [];
      for (let i = 0; i < plainLines.length; i++) {
        const text = String(plainLines[i] || "").trim();
        if (!text) continue;
        out2.push(`${formatLrcTimestampMs(times[i])}${text}`);
      }
      return out2.join("\n");
    }
    const keys = Object.keys(nlaRec.lines).map(Number).filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
    const out = [];
    let prevT = 0;
    for (let i = 0; i < keys.length; i++) {
      const ws = nlaRec.lines[String(keys[i])];
      if (!Array.isArray(ws) || !ws.length) continue;
      const text = ws.map((w) => String(w?.w ?? w?.word ?? "")).join("").trim();
      if (!text) continue;
      const rawT = Number(ws[0]?.t ?? ws[0]?.time ?? prevT);
      const t = Math.max(prevT, Math.round(Number.isFinite(rawT) ? rawT : prevT));
      prevT = t;
      out.push(`${formatLrcTimestampMs(t)}${text}`);
    }
    return out.join("\n");
  }
  function findMatchingAlignedYrc(lrcText, cacheDoc, activeProfileId, parser) {
    const aligned = cacheDoc?.aligned;
    if (aligned && typeof aligned === "object") {
      const order = getProfileOrder(activeProfileId);
      for (let i = 0; i < order.length; i++) {
        const rec = aligned[order[i]];
        if (!isAlignedRecordComplete(rec)) continue;
        const yrc = parser.synthesizeYrcFromLrc(lrcText, rec);
        if (yrc) return yrc;
      }
    }
    const preAligned = cacheDoc?.preAligned;
    if (preAligned && typeof preAligned === "object") {
      const order = getProfileOrder(activeProfileId);
      for (let i = 0; i < order.length; i++) {
        const pre = preAligned[order[i]];
        if (!pre || pre.partial || !Array.isArray(pre.items) || !pre.items.length) continue;
        const yrc = parser.synthesizeYrcFromLrc(lrcText, pre.items);
        if (yrc) return yrc;
      }
    }
    return "";
  }
  function installFetchInterceptor(options = {}) {
    deps = {
      getConfig: options.getConfig || getConfig,
      cache: options.cache || cache_exports,
      parser: options.parser || lyric_parser_exports,
      getCurrentSongMeta: options.getCurrentSongMeta || null,
      onMetaRecorded: options.onMetaRecorded || null
    };
    if (installed || typeof window === "undefined" || typeof window.fetch !== "function") {
      return;
    }
    rawFetch = window.fetch.bind(window);
    installed = true;
    window.fetch = async function patchedLyricForgeFetch(input, init) {
      const cfg = deps.getConfig?.() || {};
      if (cfg?.general?.enabled === false) {
        return rawFetch(input, init);
      }
      const res = await rawFetch(input, init);
      if (!res || !res.ok) return res;
      const reqUrl = typeof input === "string" ? input : input?.url || "";
      const songId = extractLyricApiSongId(reqUrl, init);
      if (!songId) return res;
      try {
        const data = await res.clone().json();
        if (!data || typeof data !== "object") return res;
        const parser = deps.parser;
        const isPureMusic = parser.isPureMusicPayload(data);
        const noOfficialLyrics = parser.isNoLyricsPayload(data);
        const metaFlag = {
          nolyric: Boolean(data.nolyric),
          uncollected: Boolean(data.uncollected),
          code400: data.data === -400,
          noOfficialLyrics,
          isPureMusic
        };
        setSongMetaFlag(songId, metaFlag);
        try {
          deps.onMetaRecorded?.(songId, metaFlag);
        } catch {
        }
        const cacheDoc = deps.cache?.readSongCache?.(songId);
        if (!cacheDoc || typeof cacheDoc !== "object") return res;
        const isCloudShape = typeof data.lrc === "string" || /\/api\/cloud\/lyric\/get/i.test(reqUrl);
        const patched = Object.assign({}, data);
        let changed = false;
        const isManualOverride = Boolean(cacheDoc.generated?.manual && cacheDoc.generated?.lrc);
        const amllCfg = cfg?.amll || {};
        const genAmllEnabled = Boolean(cfg?.generate?.useAmll);
        const genAmllPriority = cfg?.generate?.amllPriority === "amll" ? "amll" : "official";
        const alignAmllEnabled = Boolean(amllCfg.enabled);
        let appliedAmll = false;
        if (!isManualOverride && (alignAmllEnabled || genAmllEnabled) && cacheDoc.amll?.ttml) {
          const rawExistingYrc = typeof patched.yrc === "string" ? patched.yrc : patched?.yrc?.lyric || "";
          const hasOfficialYrc = Boolean(rawExistingYrc && rawExistingYrc.trim());
          const priority = amllCfg.priority === "amll" ? "amll" : "official";
          const preferOverAlign = amllCfg.preferOverAlign !== false;
          const shouldUseAlignAmll = alignAmllEnabled && (priority === "amll" || noOfficialLyrics || isPureMusic || !hasOfficialYrc && (preferOverAlign || cfg?.align?.enabled === false));
          const shouldUseGenAmll = genAmllEnabled && (genAmllPriority === "amll" || noOfficialLyrics || isPureMusic);
          if (shouldUseAlignAmll || shouldUseGenAmll) {
            const amllParsed = parseAmllTtml(cacheDoc.amll.ttml, {
              bgVocalMode: amllCfg.bgVocalMode || "ignore",
              translationLang: cfg?.translate?.amllTranslationLang || "zh-CN"
            });
            if (amllParsed.ok && amllParsed.lrc) {
              patched.lrc = isCloudShape ? amllParsed.lrc : { version: 1, lyric: amllParsed.lrc };
              if (shouldUseAlignAmll && amllParsed.hasKaraoke && (preferOverAlign || priority === "amll")) {
                patched.yrc = isCloudShape ? amllParsed.yrc : { version: 1, lyric: amllParsed.yrc };
              } else {
                delete patched.yrc;
              }
              const allowAmllTrans = shouldUseAlignAmll || Boolean(cfg?.translate?.useAmllTranslation);
              const forceAmllTrans = shouldUseAlignAmll && priority === "amll" || Boolean(cfg?.translate?.useAmllTranslation) && cfg?.translate?.amllTranslationPriority === "amll";
              if (allowAmllTrans && amllParsed.tlyric) {
                const curT = (typeof patched.tlyric === "string" ? patched.tlyric : patched?.tlyric?.lyric) || (typeof patched.ytlrc === "string" ? patched.ytlrc : patched?.ytlrc?.lyric) || "";
                if (forceAmllTrans || !curT.trim()) {
                  patched.tlyric = isCloudShape ? amllParsed.tlyric : { version: 1, lyric: amllParsed.tlyric };
                  delete patched.ytlrc;
                }
              } else if (shouldUseAlignAmll && priority === "amll") {
                delete patched.tlyric;
                delete patched.ytlrc;
              }
              const allowAmllRoman = shouldUseAlignAmll || Boolean(cfg?.translate?.useAmllRomanization);
              const forceAmllRoman = shouldUseAlignAmll && priority === "amll" || Boolean(cfg?.translate?.useAmllRomanization) && cfg?.translate?.amllRomanizationPriority === "amll";
              if (allowAmllRoman && amllParsed.romalrc) {
                const curR = (typeof patched.romalrc === "string" ? patched.romalrc : patched?.romalrc?.lyric) || (typeof patched.yromalrc === "string" ? patched.yromalrc : patched?.yromalrc?.lyric) || "";
                if (forceAmllRoman || !curR.trim()) {
                  patched.romalrc = isCloudShape ? amllParsed.romalrc : { version: 1, lyric: amllParsed.romalrc };
                  delete patched.yromalrc;
                }
              } else if (shouldUseAlignAmll && priority === "amll") {
                delete patched.romalrc;
                delete patched.yromalrc;
              }
              delete patched.nolyric;
              delete patched.uncollected;
              if (patched.data === -400) delete patched.data;
              if (patched.code !== 200) patched.code = 200;
              changed = true;
              appliedAmll = true;
            }
          }
        }
        if (!appliedAmll && (noOfficialLyrics || isPureMusic || isManualOverride) && cacheDoc.generated?.lrc) {
          let genLrc = cacheDoc.generated.lrc;
          const genEntries = parser.parseLrcEntries(genLrc);
          if ((cacheDoc.generated.hasTimestamps === false || genEntries.length === 0) && isAlignedRecordComplete(cacheDoc.aligned?.nla_v3)) {
            const syncedGenLrc = synthesizeSyncedLrcFromAligned(
              cacheDoc.generated,
              cacheDoc.aligned.nla_v3,
              parser
            );
            if (syncedGenLrc) {
              genLrc = syncedGenLrc;
            }
          }
          if (isCloudShape) {
            patched.lrc = genLrc;
          } else {
            patched.lrc = { version: 1, lyric: genLrc };
          }
          if (isManualOverride) {
            delete patched.yrc;
          }
          delete patched.nolyric;
          delete patched.uncollected;
          if (patched.data === -400) delete patched.data;
          if (patched.code !== 200) patched.code = 200;
          changed = true;
        }
        const lrcText = typeof patched.lrc === "string" ? patched.lrc : patched?.lrc?.lyric || "";
        if (!lrcText || !lrcText.trim()) {
          if (!changed) return res;
        } else {
          const lrcEntries = parser.parseLrcEntries(lrcText);
          const isSynced = lrcEntries.length > 0;
          const existingYrc = typeof patched.yrc === "string" ? patched.yrc : patched?.yrc?.lyric || "";
          if (isSynced && (!existingYrc || !existingYrc.trim()) && cfg?.align?.enabled !== false) {
            const activeProfileId = getActiveProfile(cfg).id;
            const yrcText = findMatchingAlignedYrc(lrcText, cacheDoc, activeProfileId, parser);
            if (yrcText) {
              patched.yrc = isCloudShape ? yrcText : { version: 1, lyric: yrcText };
              changed = true;
            }
          }
          if (isSynced) {
            const existingT = (typeof patched.tlyric === "string" ? patched.tlyric : patched?.tlyric?.lyric) || (typeof patched.ytlrc === "string" ? patched.ytlrc : patched?.ytlrc?.lyric) || "";
            const manualTrans = Boolean(cacheDoc.translated?.manual);
            const amllTransOverride = Boolean(
              cacheDoc.translated?.source === "amll" && cfg?.translate?.useAmllTranslation && cfg?.translate?.amllTranslationPriority === "amll"
            );
            if (manualTrans && cacheDoc.translated?.cleared) {
              if (existingT.trim()) {
                delete patched.tlyric;
                delete patched.ytlrc;
                changed = true;
              }
            } else if ((manualTrans || amllTransOverride || !existingT.trim()) && cacheDoc.translated?.lines) {
              const tText = parser.synthesizeLrcFromLines(lrcText, cacheDoc.translated);
              if (tText) {
                patched.tlyric = isCloudShape ? tText : { version: 1, lyric: tText };
                if (manualTrans || amllTransOverride) delete patched.ytlrc;
                changed = true;
              }
            }
            const existingR = (typeof patched.romalrc === "string" ? patched.romalrc : patched?.romalrc?.lyric) || (typeof patched.yromalrc === "string" ? patched.yromalrc : patched?.yromalrc?.lyric) || "";
            const manualRoman = Boolean(cacheDoc.romanized?.manual);
            const amllRomanOverride = Boolean(
              cacheDoc.romanized?.source === "amll" && cfg?.translate?.useAmllRomanization && cfg?.translate?.amllRomanizationPriority === "amll"
            );
            if (manualRoman && cacheDoc.romanized?.cleared) {
              if (existingR.trim()) {
                delete patched.romalrc;
                delete patched.yromalrc;
                changed = true;
              }
            } else if ((manualRoman || amllRomanOverride || !existingR.trim()) && cacheDoc.romanized?.lines) {
              const rText = parser.synthesizeLrcFromLines(lrcText, cacheDoc.romanized);
              if (rText) {
                patched.romalrc = isCloudShape ? rText : { version: 1, lyric: rText };
                if (manualRoman || amllRomanOverride) delete patched.yromalrc;
                changed = true;
              }
            }
          }
        }
        if (!changed) return res;
        const headers = new Headers(res.headers);
        headers.delete("content-length");
        headers.delete("content-encoding");
        headers.set("content-type", "application/json; charset=utf-8");
        return new Response(JSON.stringify(patched), {
          status: res.status,
          statusText: res.statusText,
          headers
        });
      } catch {
        return res;
      }
    };
  }
  function uninstallFetchInterceptor() {
    if (installed && rawFetch && typeof window !== "undefined") {
      window.fetch = rawFetch;
      installed = false;
      rawFetch = null;
    }
  }

  // src/sink/lyric-sink.js
  var MAX_RNP_TEXT_LEN = 2048;
  var MAX_RNP_TIME = 2147483647;
  function getRnpLyricsApi() {
    if (typeof window === "undefined") return null;
    const api = window.RNPN?.lyrics;
    if (api && typeof api.snapshot === "function" && typeof api.patch === "function" && typeof api.replace === "function") {
      return api;
    }
    return null;
  }
  function sanitizeRnpText(raw) {
    const s = String(raw ?? "").replace(/[\r\n\t\0]+/g, " ").trim();
    return s.length > MAX_RNP_TEXT_LEN ? s.slice(0, MAX_RNP_TEXT_LEN) : s;
  }
  function clampRnpTime(ms) {
    const n = Math.round(Number(ms) || 0);
    if (!Number.isFinite(n) || n < 0) return 0;
    return n > MAX_RNP_TIME ? MAX_RNP_TIME : n;
  }
  function sanitizeDynamicWordsForRnp(words) {
    if (!Array.isArray(words) || words.length === 0) return [];
    const out = [];
    let prevTime = 0;
    for (let i = 0; i < words.length && out.length < 2048; i++) {
      const w = words[i];
      if (!w) continue;
      const rawWord = String(w.word ?? "").replace(/[\r\n\t\0]+/g, " ");
      if (!rawWord) continue;
      const text = rawWord.length > MAX_RNP_TEXT_LEN ? rawWord.slice(0, MAX_RNP_TEXT_LEN) : rawWord;
      let t = clampRnpTime(w.time);
      if (t < prevTime) t = prevTime;
      const d = clampRnpTime(w.duration);
      prevTime = t;
      const nextW = Object.assign({}, w, { word: text, time: t, duration: d });
      out.push(nextW);
    }
    return out;
  }
  function sanitizeRowsForRnp(rows, unsynced) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const out = [];
    let lastTime = 0;
    for (let i = 0; i < rows.length && out.length < 5e3; i++) {
      const r = rows[i];
      if (!r || typeof r !== "object") continue;
      let time = clampRnpTime(r.time);
      if (!unsynced && time < lastTime) time = lastTime;
      lastTime = time;
      const nextRow = Object.assign({}, r, {
        time,
        originalLyric: sanitizeRnpText(r.originalLyric ?? "")
      });
      if (nextRow.duration != null) {
        nextRow.duration = clampRnpTime(nextRow.duration);
      }
      if (nextRow.translatedLyric !== void 0) {
        nextRow.translatedLyric = sanitizeRnpText(nextRow.translatedLyric);
      }
      if (nextRow.romanLyric !== void 0) {
        nextRow.romanLyric = sanitizeRnpText(nextRow.romanLyric);
      }
      if (Array.isArray(nextRow.dynamicLyric)) {
        const cleanWords = sanitizeDynamicWordsForRnp(nextRow.dynamicLyric);
        if (cleanWords.length > 0) {
          nextRow.dynamicLyric = cleanWords;
          nextRow.dynamicLyricTime = cleanWords[0].time;
        } else {
          delete nextRow.dynamicLyric;
          delete nextRow.dynamicLyricTime;
        }
      }
      out.push(nextRow);
    }
    return out;
  }
  function dynamicWordsEqual(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].word !== b[i].word || a[i].time !== b[i].time || a[i].duration !== b[i].duration) {
        return false;
      }
    }
    return true;
  }
  function createLyricSink({ getConfig: getConfig2, getPlayingSongId: getPlayingSongId2, onMutated } = {}) {
    const selfEmittedDetails = /* @__PURE__ */ new WeakSet();
    const charPatchMap = /* @__PURE__ */ new Map();
    let charTimer = 0;
    let charSongId = "";
    let selfDispatchDepth = 0;
    let disposed = false;
    function resolveCurrentSongId() {
      const fromGetter = typeof getPlayingSongId2 === "function" ? getPlayingSongId2() : "";
      if (fromGetter && String(fromGetter) !== "0") return String(fromGetter);
      const cur = typeof window !== "undefined" ? window.currentLyrics : null;
      if (cur?.songId && String(cur.songId) !== "0") return String(cur.songId);
      const hashId = String(cur?.hash || "").split("-")[0];
      return hashId && hashId !== "0" ? hashId : "";
    }
    function resolveConfiguredGranularity(opts = {}) {
      if (opts && (opts.granularity === "char" || opts.granularity === "line")) {
        return opts.granularity;
      }
      const cfg = typeof getConfig2 === "function" ? getConfig2() : null;
      const raw = cfg?.general?.streamGranularity || cfg?.translate?.streamGranularity || "line";
      return raw === "char" ? "char" : "line";
    }
    function resolveEffectiveGranularity(opts = {}) {
      const configured = resolveConfiguredGranularity(opts);
      if (configured === "char" && getRnpLyricsApi()) {
        return "char";
      }
      return "line";
    }
    function isSameSongLyrics(cur, songId) {
      if (!cur || !Array.isArray(cur.lyrics)) return false;
      if (!songId) return true;
      const sid = String(songId);
      if (cur.songId && String(cur.songId) === sid) return true;
      if (typeof cur.hash === "string" && cur.hash.startsWith(`${sid}-`)) return true;
      const activeId = typeof getPlayingSongId2 === "function" ? String(getPlayingSongId2() || "") : "";
      return Boolean(activeId && activeId === sid);
    }
    function dispatchLbnOnly(cur, amend = true) {
      if (!cur || !Array.isArray(cur.lyrics) || typeof document === "undefined") return;
      const lbnDetail = {
        lyrics: cur.lyrics,
        unsynced: Boolean(cur.unsynced),
        amend: Boolean(amend)
      };
      selfEmittedDetails.add(lbnDetail);
      document.dispatchEvent(new CustomEvent("lbn-lyrics-updated", { detail: lbnDetail }));
    }
    function dispatchAmendEvents(cur) {
      if (!cur || typeof document === "undefined") return;
      cur.amend = true;
      selfEmittedDetails.add(cur);
      document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: cur }));
      dispatchLbnOnly(cur, true);
    }
    function tryRnpPatch(songId, patches) {
      const api = getRnpLyricsApi();
      if (!api || !Array.isArray(patches) || patches.length === 0) return false;
      const sheet = api.snapshot();
      if (!sheet || !sheet.songId || !Array.isArray(sheet.rows)) return false;
      if (songId && String(sheet.songId) !== String(songId)) return false;
      const edits = [];
      for (let i = 0; i < patches.length; i++) {
        const p = patches[i];
        const row = sheet.rows[p.index];
        if (!row || typeof row.rowId !== "string") return false;
        const edit = { rowId: row.rowId, field: p.field, value: p.value };
        if (p.wordIndex != null) edit.wordIndex = p.wordIndex;
        edits.push(edit);
      }
      if (edits.length === 0) return false;
      selfDispatchDepth++;
      try {
        const receipt = api.patch({
          songId: sheet.songId,
          revision: sheet.revision,
          structure: sheet.structure,
          trackToken: sheet.trackToken,
          edits
        });
        const ok = Boolean(receipt && receipt.accepted);
        if (ok && typeof window !== "undefined" && window.currentLyrics) {
          selfEmittedDetails.add(window.currentLyrics);
        }
        return ok;
      } catch {
        return false;
      } finally {
        selfDispatchDepth--;
      }
    }
    function tryRnpReplace(songId, rows, unsynced) {
      const api = getRnpLyricsApi();
      if (!api || !Array.isArray(rows) || rows.length === 0) return false;
      const cleanRows = sanitizeRowsForRnp(rows, Boolean(unsynced));
      if (cleanRows.length === 0) return false;
      const sheet = api.snapshot();
      if (!sheet || !sheet.songId) return false;
      if (songId && String(sheet.songId) !== String(songId)) return false;
      selfDispatchDepth++;
      try {
        const receipt = api.replace({
          songId: sheet.songId,
          revision: sheet.revision,
          structure: sheet.structure,
          trackToken: sheet.trackToken,
          lyrics: cleanRows,
          unsynced: Boolean(unsynced)
        });
        const ok = Boolean(receipt && receipt.accepted);
        if (ok && typeof window !== "undefined" && window.currentLyrics) {
          selfEmittedDetails.add(window.currentLyrics);
        }
        return ok;
      } catch {
        return false;
      } finally {
        selfDispatchDepth--;
      }
    }
    function flushCharPatches(songIdOverride = "") {
      if (charTimer) {
        clearTimeout(charTimer);
        charTimer = 0;
      }
      if (charPatchMap.size === 0) {
        return;
      }
      const targetSongId = String(songIdOverride || charSongId || resolveCurrentSongId() || "");
      const liveSongId = typeof getPlayingSongId2 === "function" ? String(getPlayingSongId2() || "") : "";
      const items = Array.from(charPatchMap.values());
      charPatchMap.clear();
      if (liveSongId && liveSongId !== "0" && targetSongId && liveSongId !== targetSongId) {
        charSongId = "";
        return;
      }
      const rnpPatches = items.map((it) => ({
        index: it.index,
        field: it.field,
        value: it.value
      }));
      const hasFinal = items.some((it) => it.final);
      const patchedViaRnp = tryRnpPatch(targetSongId, rnpPatches);
      if (patchedViaRnp) {
        if (hasFinal && typeof window !== "undefined" && window.currentLyrics) {
          dispatchLbnOnly(window.currentLyrics, true);
        }
        return;
      }
      if (hasFinal) {
        const cur = typeof window !== "undefined" ? window.currentLyrics : null;
        if (isSameSongLyrics(cur, targetSongId)) {
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (it.final && cur.lyrics[it.index]) {
              cur.lyrics[it.index][it.field] = it.value;
            }
          }
          dispatchAmendEvents(cur);
        }
      }
    }
    function clearCharBuffer() {
      if (charTimer) {
        clearTimeout(charTimer);
        charTimer = 0;
      }
      charPatchMap.clear();
      charSongId = "";
    }
    function enqueueCharPatch(songId, index, field, value, isFinal) {
      if (charSongId && charSongId !== songId) {
        clearCharBuffer();
      }
      charSongId = songId;
      const key = `${index}:${field}`;
      const prev = charPatchMap.get(key);
      charPatchMap.set(key, {
        index,
        field,
        value,
        final: Boolean(isFinal || prev && prev.final)
      });
      if (!charTimer) {
        charTimer = setTimeout(() => {
          flushCharPatches(charSongId);
        }, 40);
      }
    }
    function pushStreamDelta(delta, opts = {}) {
      if (disposed || !delta || typeof delta !== "object") return false;
      const granularity = resolveEffectiveGranularity(opts);
      const songId = String(delta.songId || resolveCurrentSongId() || "");
      if (delta.kind === "done") {
        flushCharPatches(songId);
        if (typeof onMutated === "function") {
          onMutated({ type: "stream-done", songId, totalLines: delta.totalLines || 0 });
        }
        return true;
      }
      if (delta.kind === "error") {
        flushCharPatches(songId);
        if (typeof onMutated === "function") {
          onMutated({ type: "stream-error", songId, message: delta.message || "" });
        }
        return false;
      }
      const cur = typeof window !== "undefined" ? window.currentLyrics : null;
      if (!isSameSongLyrics(cur, songId)) return false;
      const lineIdx = Number(delta.lineIndex);
      const field = delta.field;
      if (!Number.isInteger(lineIdx) || lineIdx < 0 || lineIdx >= cur.lyrics.length) return false;
      if (field !== "originalLyric" && field !== "translatedLyric" && field !== "romanLyric") {
        return false;
      }
      if (granularity === "char") {
        const isFinal = delta.kind === "line";
        const text2 = sanitizeRnpText(isFinal ? delta.text : delta.fullText);
        enqueueCharPatch(songId, lineIdx, field, text2, isFinal);
        if (isFinal && typeof onMutated === "function") {
          onMutated({ type: "stream-line", songId, lineIndex: lineIdx, field });
        }
        return true;
      }
      if (delta.kind !== "line") return false;
      const text = sanitizeRnpText(delta.text);
      const patchedViaRnp = tryRnpPatch(songId, [{ index: lineIdx, field, value: text }]);
      if (patchedViaRnp) {
        if (typeof window !== "undefined" && window.currentLyrics) {
          dispatchLbnOnly(window.currentLyrics, true);
        }
      } else {
        cur.lyrics[lineIdx][field] = text;
        dispatchAmendEvents(cur);
      }
      if (typeof onMutated === "function") {
        onMutated({ type: "stream-line", songId, lineIndex: lineIdx, field });
      }
      return true;
    }
    function applyAlignedWords(detail, alignedByIndex, options = {}) {
      if (disposed || !detail || !Array.isArray(detail.lyrics) || !(alignedByIndex instanceof Map)) {
        return false;
      }
      const songId = String(
        options.songId || detail.songId || String(detail.hash || "").split("-")[0] || resolveCurrentSongId() || "0"
      );
      const liveSongId = typeof getPlayingSongId2 === "function" ? String(getPlayingSongId2() || "") : "";
      if (liveSongId && liveSongId !== "0" && songId && songId !== "0" && liveSongId !== songId) {
        return false;
      }
      const wasUnsynced = options.wasUnsynced !== void 0 ? Boolean(options.wasUnsynced) : Boolean(detail.unsynced);
      const globalOffsetMs = Number(options.globalOffsetMs) || 0;
      flushCharPatches(songId);
      let baseLyrics = Array.isArray(options.baseLyrics) ? options.baseLyrics : detail.lyrics;
      if (!Array.isArray(options.baseLyrics) && wasUnsynced) {
        const times = new Array(detail.lyrics.length).fill(-1);
        for (let i = 0; i < detail.lyrics.length; i++) {
          const ws = alignedByIndex.get(i);
          if (Array.isArray(ws) && ws.length > 0 && Number.isFinite(Number(ws[0].t ?? ws[0].time))) {
            times[i] = Math.max(0, Math.round(Number(ws[0].t ?? ws[0].time)));
          }
        }
        const firstValid = times.findIndex((t) => t >= 0);
        if (firstValid < 0) return false;
        for (let i = 0; i < firstValid; i++) times[i] = 0;
        for (let i = firstValid + 1; i < times.length; i++) {
          if (times[i] >= 0) continue;
          let next = i + 1;
          while (next < times.length && times[next] < 0) next++;
          const prevT2 = times[i - 1];
          if (next < times.length) {
            times[i] = Math.round(prevT2 + (times[next] - prevT2) / (next - (i - 1)));
          } else {
            times[i] = prevT2 + 2e3;
          }
        }
        let prevT = 0;
        for (let i = 0; i < times.length; i++) {
          if (times[i] < prevT) times[i] = prevT;
          prevT = times[i];
        }
        baseLyrics = detail.lyrics.map((line, idx) => Object.assign({}, line, { time: times[idx] }));
      }
      const liveCur = typeof window !== "undefined" ? window.currentLyrics : null;
      const sameLiveCur = Boolean(liveCur && Array.isArray(liveCur.lyrics) && isSameSongLyrics(liveCur, songId));
      const liveLyrics = sameLiveCur && liveCur.lyrics.length === baseLyrics.length ? liveCur.lyrics : null;
      const liveFallbackPool = sameLiveCur && !liveLyrics ? liveCur.lyrics : null;
      let changed = false;
      const changedDynamicPatches = [];
      const nextLyrics = baseLyrics.map((line, idx) => {
        const mergedLine = Object.assign({}, line);
        if (wasUnsynced && mergedLine.unsynced) {
          delete mergedLine.unsynced;
        }
        let liveMatch = liveLyrics ? liveLyrics[idx] : null;
        if (!liveMatch && liveFallbackPool && !isBlankOrInterludeLine(mergedLine)) {
          const origStr = String(mergedLine.originalLyric || "");
          const baseT = Math.round(Number(mergedLine.time) || 0);
          let bestDiff = Infinity;
          for (let k = 0; k < liveFallbackPool.length; k++) {
            const cand = liveFallbackPool[k];
            if (!cand || String(cand.originalLyric || "") !== origStr) continue;
            const diff = Math.abs(Math.round(Number(cand.time) || 0) - baseT);
            if (diff < bestDiff) {
              bestDiff = diff;
              liveMatch = cand;
            }
          }
        }
        if (liveMatch) {
          if (liveMatch.translatedLyric && !mergedLine.translatedLyric) {
            mergedLine.translatedLyric = liveMatch.translatedLyric;
          }
          if (liveMatch.romanLyric && !mergedLine.romanLyric) {
            mergedLine.romanLyric = liveMatch.romanLyric;
          }
          if (liveMatch.translatedLyric && line.translatedLyric !== liveMatch.translatedLyric) {
            mergedLine.translatedLyric = liveMatch.translatedLyric;
          }
          if (liveMatch.romanLyric && line.romanLyric !== liveMatch.romanLyric) {
            mergedLine.romanLyric = liveMatch.romanLyric;
          }
        }
        const words = alignedByIndex.get(idx);
        if (!words || !words.length) return mergedLine;
        const maxEndMs = computeLineMaxEndMs(baseLyrics, idx);
        const dynamicLyric = sanitizeDynamicWordsForRnp(buildDynamicLyricWords(words, maxEndMs));
        if (!dynamicLyric.length) return mergedLine;
        changed = true;
        mergedLine.dynamicLyric = dynamicLyric;
        mergedLine.dynamicLyricTime = dynamicLyric[0].time;
        if (!liveLyrics || !dynamicWordsEqual(liveLyrics[idx]?.dynamicLyric, dynamicLyric)) {
          changedDynamicPatches.push({ index: idx, field: "dynamicLyric", value: dynamicLyric });
        }
        return mergedLine;
      });
      if (!changed) return false;
      const reconciled = reconcileBlankLinesAfterAlign(nextLyrics);
      const finalLyrics = reconciled.lyrics;
      let pushedViaRnp = false;
      if (getRnpLyricsApi() && sameLiveCur) {
        if (!wasUnsynced && globalOffsetMs === 0 && !reconciled.changed && liveLyrics) {
          if (changedDynamicPatches.length === 0) {
            pushedViaRnp = true;
          } else {
            pushedViaRnp = tryRnpPatch(songId, changedDynamicPatches);
          }
        } else {
          pushedViaRnp = tryRnpReplace(songId, finalLyrics, false);
        }
      }
      if (pushedViaRnp) {
        if (typeof window !== "undefined" && window.currentLyrics) {
          dispatchLbnOnly(window.currentLyrics, !wasUnsynced && !reconciled.structuralChanged);
        }
      } else {
        const nextHash = `${songId}-lf${alignedByIndex.size}`;
        const updated = Object.assign({}, detail, {
          songId,
          hash: nextHash,
          lyrics: finalLyrics,
          unsynced: false,
          amend: !wasUnsynced && !reconciled.structuralChanged
        });
        if (!updated.contributors && sameLiveCur && liveCur.contributors) {
          updated.contributors = liveCur.contributors;
        }
        selfEmittedDetails.add(updated);
        if (typeof window !== "undefined") {
          window.currentLyrics = updated;
        }
        if (typeof document !== "undefined") {
          document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: updated }));
          dispatchLbnOnly(updated, !wasUnsynced && !reconciled.structuralChanged);
        }
      }
      if (typeof onMutated === "function") {
        onMutated({
          type: "aligned",
          songId,
          count: alignedByIndex.size,
          hint: options.hint || ""
        });
      }
      return true;
    }
    function buildGeneratedLineObjects(lrcText, plainLines = [], hasTimestamps = false) {
      let lines = [];
      if (hasTimestamps && lrcText) {
        const entries = parseLrcEntries(lrcText);
        for (let i = 0; i < entries.length; i++) {
          const cur = entries[i];
          const next = entries[i + 1];
          const dur = next ? Math.max(0, next.time - cur.time) : 5e3;
          const item = {
            time: cur.time,
            duration: dur,
            originalLyric: sanitizeRnpText(cur.originalLyric)
          };
          if (cur.isInterlude || !item.originalLyric) {
            item.isInterlude = true;
          }
          lines.push(item);
        }
      }
      const synced = lines.length > 0;
      if (!synced) {
        const rawLines = Array.isArray(plainLines) && plainLines.length > 0 ? plainLines : parsePlainLines(lrcText || "");
        lines = rawLines.map((text, idx) => ({
          time: idx === 0 ? 0 : 999999999,
          duration: 0,
          originalLyric: sanitizeRnpText(text),
          unsynced: true
        })).filter((l) => Boolean(l.originalLyric));
      }
      return { lines, synced };
    }
    function commitGeneratedLines(songId, lines, synced, { isStreaming = false, isPartialTail = false } = {}) {
      if (disposed || !Array.isArray(lines) || lines.length === 0) return null;
      const sid = String(songId || resolveCurrentSongId() || "0");
      const liveSongId = typeof getPlayingSongId2 === "function" ? String(getPlayingSongId2() || "") : "";
      if (isStreaming && liveSongId && liveSongId !== "0" && sid && sid !== "0" && liveSongId !== sid) {
        return null;
      }
      const cur = typeof window !== "undefined" ? window.currentLyrics : null;
      const sameCur = isSameSongLyrics(cur, sid);
      const hasRnp = Boolean(getRnpLyricsApi());
      if (isPartialTail && !hasRnp) {
        return null;
      }
      if (hasRnp && sameCur && cur.lyrics.length === lines.length && Boolean(cur.unsynced) === !synced) {
        const patches = [];
        for (let i = 0; i < lines.length; i++) {
          const nextText = sanitizeRnpText(lines[i].originalLyric);
          if (cur.lyrics[i].originalLyric !== nextText) {
            patches.push({ index: i, field: "originalLyric", value: nextText });
          }
          if (synced && cur.lyrics[i].time !== lines[i].time) {
            patches.push({ index: i, field: "time", value: clampRnpTime(lines[i].time) });
          }
        }
        if (patches.length === 0) {
          return cur;
        }
        if (isPartialTail) {
          for (let i = 0; i < patches.length; i++) {
            enqueueCharPatch(sid, patches[i].index, patches[i].field, patches[i].value, false);
          }
          return cur;
        }
        flushCharPatches(sid);
        if (tryRnpPatch(sid, patches)) {
          const nextCur = typeof window !== "undefined" ? window.currentLyrics : cur;
          dispatchLbnOnly(nextCur, true);
          return nextCur;
        }
      }
      if (!isPartialTail) {
        flushCharPatches(sid);
      }
      if (hasRnp && tryRnpReplace(sid, lines, !synced)) {
        const nextCur = typeof window !== "undefined" ? window.currentLyrics : null;
        if (!isPartialTail && nextCur) {
          dispatchLbnOnly(nextCur, false);
        }
        if (!isStreaming && typeof onMutated === "function") {
          onMutated({ type: "generated", songId: sid, unsynced: !synced, lineCount: lines.length });
        }
        return nextCur;
      }
      const updated = {
        songId: sid,
        hash: isStreaming ? `${sid}-lfgen-s${lines.length}` : `${sid}-lfgen`,
        lyrics: sanitizeRowsForRnp(lines, !synced),
        unsynced: !synced,
        amend: false
      };
      if (sameCur && cur.contributors) {
        updated.contributors = cur.contributors;
      }
      selfEmittedDetails.add(updated);
      if (typeof window !== "undefined") {
        window.currentLyrics = updated;
      }
      if (typeof document !== "undefined") {
        document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: updated }));
        if (!isPartialTail) {
          dispatchLbnOnly(updated, false);
        }
      }
      if (!isStreaming && typeof onMutated === "function") {
        onMutated({ type: "generated", songId: sid, unsynced: !synced, lineCount: lines.length });
      }
      return updated;
    }
    function streamGeneratedLyrics(songId, lrcText, plainLines = [], hasTimestamps = false, opts = {}) {
      if (disposed) return null;
      const isPartialTail = Boolean(opts && opts.isPartialTail);
      const granularity = resolveEffectiveGranularity(opts);
      if (isPartialTail && granularity !== "char") {
        return null;
      }
      const { lines, synced } = buildGeneratedLineObjects(lrcText, plainLines, hasTimestamps);
      if (lines.length === 0) return null;
      return commitGeneratedLines(songId, lines, synced, {
        isStreaming: true,
        isPartialTail
      });
    }
    function applyGeneratedLyrics(songId, lrcText, plainLines = [], hasTimestamps = false) {
      if (disposed) return null;
      flushCharPatches(songId);
      const { lines, synced } = buildGeneratedLineObjects(lrcText, plainLines, hasTimestamps);
      if (lines.length === 0) return null;
      return commitGeneratedLines(songId, lines, synced, {
        isStreaming: false,
        isPartialTail: false
      });
    }
    function applyEditedLyrics(songId, editedLines, unsynced = false) {
      if (disposed || !Array.isArray(editedLines) || editedLines.length === 0) return null;
      const sid = String(songId || resolveCurrentSongId() || "0");
      flushCharPatches(sid);
      const isUnsynced = Boolean(unsynced);
      const cleanRows = sanitizeRowsForRnp(editedLines, isUnsynced);
      if (cleanRows.length === 0) return null;
      if (getRnpLyricsApi() && tryRnpReplace(sid, cleanRows, isUnsynced)) {
        const nextCur = typeof window !== "undefined" ? window.currentLyrics : null;
        if (nextCur) {
          dispatchLbnOnly(nextCur, false);
        }
        if (typeof onMutated === "function") {
          onMutated({ type: "edited", songId: sid, unsynced: isUnsynced, lineCount: cleanRows.length });
        }
        return nextCur || {
          songId: sid,
          hash: `${sid}-lfedit-${Date.now()}`,
          lyrics: cleanRows,
          unsynced: isUnsynced,
          amend: false
        };
      }
      const cur = typeof window !== "undefined" ? window.currentLyrics : null;
      const sameCur = isSameSongLyrics(cur, sid);
      const updated = {
        songId: sid,
        hash: `${sid}-lfedit-${Date.now()}`,
        lyrics: cleanRows,
        unsynced: isUnsynced,
        amend: false
      };
      if (sameCur && cur.contributors) {
        updated.contributors = cur.contributors;
      }
      selfEmittedDetails.add(updated);
      if (typeof window !== "undefined") {
        window.currentLyrics = updated;
      }
      if (typeof document !== "undefined") {
        document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: updated }));
        dispatchLbnOnly(updated, false);
      }
      if (typeof onMutated === "function") {
        onMutated({ type: "edited", songId: sid, unsynced: isUnsynced, lineCount: cleanRows.length });
      }
      return updated;
    }
    function restoreCachedOverlay(detail, cacheDoc, options = {}) {
      if (disposed || !detail || !Array.isArray(detail.lyrics) || !cacheDoc) return false;
      const lyrics = detail.lyrics;
      const patches = [];
      const collectField = (linesMap, field, overwrite = false) => {
        if (!linesMap || typeof linesMap !== "object") return;
        for (let i = 0; i < lyrics.length; i++) {
          const line = lyrics[i];
          if (isBlankOrInterludeLine(line) || isLyricMetadata(line.originalLyric)) continue;
          if (!overwrite && line[field]) continue;
          const val = linesMap[String(i)];
          if (typeof val === "string" && val.trim()) {
            const clean = sanitizeRnpText(val);
            if (clean && clean !== line[field]) {
              patches.push({ index: i, field, value: clean });
            }
          }
        }
      };
      if (cacheDoc.translated?.lines) {
        collectField(cacheDoc.translated.lines, "translatedLyric", Boolean(options.overwriteTranslated));
      }
      if (cacheDoc.romanized?.lines) {
        collectField(cacheDoc.romanized.lines, "romanLyric", Boolean(options.overwriteRomanized));
      }
      if (patches.length === 0) return false;
      const songId = String(options.songId || detail.songId || String(detail.hash || "").split("-")[0] || "");
      if (songId && !detail.songId) detail.songId = songId;
      if (tryRnpPatch(songId, patches)) {
        if (typeof window !== "undefined" && window.currentLyrics) {
          dispatchLbnOnly(window.currentLyrics, true);
        }
      } else {
        for (let i = 0; i < patches.length; i++) {
          const p = patches[i];
          if (lyrics[p.index]) lyrics[p.index][p.field] = p.value;
        }
        dispatchAmendEvents(detail);
      }
      if (typeof onMutated === "function") {
        onMutated({ type: "overlay-restored", songId });
      }
      return true;
    }
    function handleLbnLyricsUpdated2(ev) {
      const d = ev?.detail;
      if (disposed || !d || selfEmittedDetails.has(d)) return;
      if (!Array.isArray(d.lyrics) || d.lyrics.length === 0) return;
      const cur = typeof window !== "undefined" ? window.currentLyrics : null;
      if (!cur || !Array.isArray(cur.lyrics) || cur.lyrics.length === 0) return;
      const curHasKaraoke = cur.lyrics.some(
        (l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0
      );
      const curHasTrans = cur.lyrics.some((l) => Boolean(l?.translatedLyric));
      const curHasRoman = cur.lyrics.some((l) => Boolean(l?.romanLyric));
      const dHasKaraoke = d.lyrics.some(
        (l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0
      );
      const dHasTrans = d.lyrics.some((l) => Boolean(l?.translatedLyric));
      const dHasRoman = d.lyrics.some((l) => Boolean(l?.romanLyric));
      const lostOverlay = curHasKaraoke && !dHasKaraoke || curHasTrans && !dHasTrans || curHasRoman && !dHasRoman;
      if (!lostOverlay) return;
      const firstText = (arr) => {
        for (let i = 0; i < arr.length; i++) {
          const t = String(arr[i]?.originalLyric || "").replace(/\s+/g, "");
          if (t) return t;
        }
        return "";
      };
      if (firstText(d.lyrics) !== firstText(cur.lyrics)) return;
      const snapshot = cur;
      setTimeout(() => {
        if (disposed || typeof window !== "undefined" && window.currentLyrics !== snapshot) return;
        dispatchLbnOnly(snapshot, true);
      }, 0);
    }
    function isSelfEmitted(detail) {
      return Boolean(selfDispatchDepth > 0 || detail && selfEmittedDetails.has(detail));
    }
    function dispose() {
      disposed = true;
      if (charTimer) {
        clearTimeout(charTimer);
        charTimer = 0;
      }
      charPatchMap.clear();
    }
    return {
      pushStreamDelta,
      applyAlignedWords,
      streamGeneratedLyrics,
      applyGeneratedLyrics,
      applyEditedLyrics,
      restoreCachedOverlay,
      handleLbnLyricsUpdated: handleLbnLyricsUpdated2,
      clearCharBuffer,
      isSelfEmitted,
      dispose
    };
  }

  // src/sink/public-api.js
  function installPublicApi({ getState, getAmllState, getCapabilities, actions, subscribe } = {}) {
    const resolveCapabilities = () => {
      if (typeof getCapabilities === "function") {
        return getCapabilities();
      }
      const st = typeof getState === "function" ? getState() : null;
      if (st && st.capabilities && typeof st.capabilities === "object") {
        return Object.assign({}, st.capabilities);
      }
      const amll = typeof getAmllState === "function" ? getAmllState() : st && st.amll && typeof st.amll === "object" ? Object.assign({}, st.amll) : {
        enabled: false,
        configured: false,
        pluginEnabled: Boolean(st?.enabled),
        preferOverAlign: true,
        priority: "official",
        bgVocalMode: "ignore"
      };
      const enabled = Boolean(st ? st.enabled : amll.pluginEnabled);
      return {
        enabled,
        streamGranularity: st?.streamGranularity === "char" ? "char" : "line",
        amll,
        align: {
          enabled: false,
          configured: false,
          modelType: "nla_v3",
          ready: false
        },
        generate: {
          auto: false,
          autoConfigured: false,
          route: "cloud_asr",
          ready: false
        },
        translate: {
          autoTranslate: false,
          autoTranslateConfigured: false,
          autoRomanize: false,
          autoRomanizeConfigured: false,
          translateReady: false,
          romanizeReady: false
        },
        canGenerate: false,
        canTranslate: false,
        canRomanize: false,
        canAlign: false
      };
    };
    const resolveAmllState = () => {
      if (typeof getAmllState === "function") {
        return getAmllState();
      }
      const caps = resolveCapabilities();
      if (caps && caps.amll && typeof caps.amll === "object") {
        return Object.assign({}, caps.amll);
      }
      return {
        enabled: false,
        configured: false,
        pluginEnabled: false,
        preferOverAlign: true,
        priority: "official",
        bgVocalMode: "ignore"
      };
    };
    const api = {
      version: "1.0.0",
      getCurrentState() {
        return typeof getState === "function" ? getState() : null;
      },
      isEnabled() {
        return Boolean(resolveCapabilities()?.enabled);
      },
      isAmllEnabled() {
        return Boolean(resolveAmllState()?.enabled);
      },
      getAmllState() {
        return resolveAmllState();
      },
      getCapabilities() {
        return resolveCapabilities();
      },
      actions: {
        generate(opts = { force: true }) {
          return actions?.generate?.(Object.assign({ force: true }, opts));
        },
        translate(opts = { force: true }) {
          return actions?.translate?.(Object.assign({ force: true }, opts));
        },
        romanize(opts = { force: true }) {
          return actions?.romanize?.(Object.assign({ force: true }, opts));
        },
        realign(opts = { force: true }) {
          return actions?.realign?.(Object.assign({ force: true }, opts));
        },
        cancel() {
          return actions?.cancel?.();
        },
        clearCurrentSongCache() {
          return actions?.clearCurrentSongCache?.();
        },
        writeLyricsToFile() {
          return actions?.writeLyricsToFile?.();
        },
        getEditableLyrics() {
          return actions?.getEditableLyrics?.();
        },
        saveEditedLyrics(rawText, opts = {}) {
          return actions?.saveEditedLyrics?.(rawText, opts);
        }
      },
      subscribe(listener) {
        if (typeof subscribe !== "function" || typeof listener !== "function") {
          return () => {
          };
        }
        return subscribe(listener);
      }
    };
    if (typeof window !== "undefined") {
      window.LyricForge = api;
    }
    return api;
  }

  // src/sink/rnpn-extension.js
  var RNPN_EXTENSION_ID = "lyricforge";
  var RNPN_LYRICS_MENU_ITEMS = [
    {
      settingId: "menu_generate",
      settingLabel: "\u83DC\u5355\uFF1A\u751F\u6210\u6B4C\u8BCD",
      componentId: "lf_generate",
      actionId: "lf_generate",
      label: "\u751F\u6210\u6B4C\u8BCD",
      order: 10,
      initial: true,
      invoke: (api) => api?.actions?.generate?.({ force: true })
    },
    {
      settingId: "menu_translate",
      settingLabel: "\u83DC\u5355\uFF1A\u7FFB\u8BD1\u6B4C\u8BCD",
      componentId: "lf_translate",
      actionId: "lf_translate",
      label: "\u7FFB\u8BD1\u6B4C\u8BCD",
      order: 20,
      initial: true,
      invoke: (api) => api?.actions?.translate?.({ force: true })
    },
    {
      settingId: "menu_romanize",
      settingLabel: "\u83DC\u5355\uFF1A\u751F\u6210\u97F3\u8BD1",
      componentId: "lf_romanize",
      actionId: "lf_romanize",
      label: "\u751F\u6210\u97F3\u8BD1",
      order: 30,
      initial: true,
      invoke: (api) => api?.actions?.romanize?.({ force: true })
    },
    {
      settingId: "menu_realign",
      settingLabel: "\u83DC\u5355\uFF1A\u91CD\u65B0\u9010\u5B57\u5BF9\u9F50",
      componentId: "lf_realign",
      actionId: "lf_realign",
      label: "\u91CD\u65B0\u9010\u5B57\u5BF9\u9F50",
      order: 40,
      initial: true,
      invoke: (api) => api?.actions?.realign?.({ force: true })
    },
    {
      settingId: "menu_edit",
      settingLabel: "\u83DC\u5355\uFF1A\u7F16\u8F91\u6B4C\u8BCD",
      componentId: "lf_edit",
      actionId: "lf_edit",
      label: "\u7F16\u8F91\u6B4C\u8BCD",
      order: 50,
      initial: true,
      invoke: (api, ctx) => ctx?.openEditor?.(api)
    },
    {
      settingId: "menu_write",
      settingLabel: "\u83DC\u5355\uFF1A\u5199\u5165\u672C\u5730\u97F3\u9891",
      componentId: "lf_write",
      actionId: "lf_write",
      label: "\u5199\u5165\u672C\u5730\u97F3\u9891",
      order: 60,
      initial: true,
      invoke: (api) => api?.actions?.writeLyricsToFile?.()
    },
    {
      settingId: "menu_clear",
      settingLabel: "\u83DC\u5355\uFF1A\u6E05\u9664\u5F53\u524D\u66F2\u7F13\u5B58",
      componentId: "lf_clear",
      actionId: "lf_clear",
      label: "\u6E05\u9664\u5F53\u524D\u66F2\u7F13\u5B58",
      order: 70,
      initial: true,
      invoke: (api) => api?.actions?.clearCurrentSongCache?.()
    },
    {
      settingId: "menu_cancel",
      settingLabel: "\u83DC\u5355\uFF1A\u53D6\u6D88\u5F53\u524D\u4EFB\u52A1",
      componentId: "lf_cancel",
      actionId: "lf_cancel",
      label: "\u53D6\u6D88\u5F53\u524D\u4EFB\u52A1",
      order: 80,
      initial: false,
      invoke: (api) => api?.actions?.cancel?.()
    }
  ];
  function createRnpnExtensionBridge({
    getPublicApi,
    isEnabled,
    openEditor,
    events: events2
  } = {}) {
    let provider = null;
    let ext = null;
    let settingsHandle = null;
    let disposed = false;
    const mounted = /* @__PURE__ */ new Map();
    let unsubConfig = null;
    function resolveApi() {
      return (typeof getPublicApi === "function" ? getPublicApi() : null) || (typeof window !== "undefined" ? window.LyricForge : null) || null;
    }
    function pluginActive() {
      if (typeof isEnabled === "function") return Boolean(isEnabled());
      const api = resolveApi();
      return api?.isEnabled ? Boolean(api.isEnabled()) : true;
    }
    function currentValues() {
      if (settingsHandle && typeof settingsHandle.values === "function") {
        try {
          return settingsHandle.values() || {};
        } catch {
        }
      }
      const defaults = {};
      for (let i = 0; i < RNPN_LYRICS_MENU_ITEMS.length; i++) {
        const it = RNPN_LYRICS_MENU_ITEMS[i];
        defaults[it.settingId] = it.initial;
      }
      return defaults;
    }
    function syncMenuMounts(valuesOverride = null) {
      if (disposed || !ext) return;
      const vals = valuesOverride || currentValues();
      const active = pluginActive();
      const apply = () => {
        for (let i = 0; i < RNPN_LYRICS_MENU_ITEMS.length; i++) {
          const item = RNPN_LYRICS_MENU_ITEMS[i];
          const want = Boolean(active && vals[item.settingId] !== false);
          const existing = mounted.get(item.componentId);
          if (want && !existing) {
            const handle = ext.mount("menu.lyrics", {
              id: item.componentId,
              type: "button",
              label: item.label,
              action: item.actionId,
              order: item.order
            });
            mounted.set(item.componentId, handle);
          } else if (!want && existing) {
            try {
              existing.dispose();
            } catch {
            }
            mounted.delete(item.componentId);
          }
        }
      };
      try {
        if (typeof ext.batch === "function") {
          ext.batch(apply);
        } else {
          apply();
        }
      } catch (err) {
        console.warn("[LyricForge] RNPN \u83DC\u5355\u540C\u6B65\u5931\u8D25:", err);
      }
    }
    function teardownExt() {
      mounted.forEach((m) => {
        try {
          m.dispose();
        } catch {
        }
      });
      mounted.clear();
      settingsHandle = null;
      if (ext) {
        try {
          ext.dispose();
        } catch {
        }
        ext = null;
      }
      provider = null;
    }
    function connect() {
      if (disposed || typeof window === "undefined") return false;
      const api = window.RNPN;
      if (!api || typeof api.register !== "function") return false;
      if (provider === api && ext) return true;
      teardownExt();
      const supportsMenus = typeof api.supports === "function" ? api.supports("menus.v1") && api.supports("slots.v1") : false;
      if (!supportsMenus) return false;
      let handle = null;
      try {
        handle = api.register({ id: RNPN_EXTENSION_ID, apiVersion: 1 });
        ext = handle;
        provider = api;
        handle.batch(() => {
          for (let i = 0; i < RNPN_LYRICS_MENU_ITEMS.length; i++) {
            const item = RNPN_LYRICS_MENU_ITEMS[i];
            handle.onAction(item.actionId, () => {
              if (!pluginActive()) return;
              const lfApi = resolveApi();
              if (!lfApi) return;
              try {
                const ret = item.invoke(lfApi, { openEditor });
                if (ret && typeof ret.catch === "function") {
                  ret.catch((err) => {
                    console.warn(`[LyricForge] RNPN \u83DC\u5355\u52A8\u4F5C ${item.actionId} \u5F02\u5E38:`, err);
                  });
                }
              } catch (err) {
                console.warn(`[LyricForge] RNPN \u83DC\u5355\u52A8\u4F5C ${item.actionId} \u5F02\u5E38:`, err);
              }
            });
          }
          if (api.supports("settings.v1") && typeof handle.settings === "function") {
            const fields = RNPN_LYRICS_MENU_ITEMS.map((item) => ({
              id: item.settingId,
              label: item.settingLabel,
              type: "check",
              initial: item.initial
            }));
            settingsHandle = handle.settings(
              { label: "LyricForge", fields },
              (values) => {
                syncMenuMounts(values);
              }
            );
          }
          syncMenuMounts();
        });
        return true;
      } catch (err) {
        console.warn("[LyricForge] \u6CE8\u518C RNPN-Native \u6269\u5C55\u5931\u8D25:", err);
        if (handle) {
          try {
            handle.dispose();
          } catch {
          }
        }
        ext = null;
        provider = null;
        settingsHandle = null;
        mounted.clear();
        return false;
      }
    }
    function onRnpReady() {
      connect();
    }
    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      document.addEventListener("rnp-ready", onRnpReady);
    }
    if (events2 && typeof events2.on === "function") {
      unsubConfig = events2.on("config-changed", () => {
        syncMenuMounts();
      });
    }
    connect();
    return {
      connect,
      sync: () => syncMenuMounts(),
      isConnected: () => Boolean(ext),
      dispose() {
        disposed = true;
        if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
          document.removeEventListener("rnp-ready", onRnpReady);
        }
        if (typeof unsubConfig === "function") {
          try {
            unsubConfig();
          } catch {
          }
          unsubConfig = null;
        }
        teardownExt();
      }
    };
  }

  // src/ui/components.js
  var PROTOCOL_OPTIONS = [
    { value: "openai-chat", label: "OpenAI Chat (/chat/completions)" },
    { value: "openai-responses", label: "OpenAI Responses (/responses)" },
    { value: "gemini", label: "Google Gemini (streamGenerateContent)" },
    { value: "anthropic", label: "Anthropic Messages (/v1/messages)" }
  ];
  var PROTOCOL_DEFAULTS = {
    "openai-chat": {
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      hint: "\u517C\u5BB9 OpenAI\u3001DeepSeek\u3001Ollama\u3001vLLM \u53CA\u5404\u7C7B\u4E2D\u8F6C\u7F51\u5173"
    },
    "openai-responses": {
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      hint: "\u9002\u914D OpenAI \u65B0\u7248 Responses API \u4E0E\u517C\u5BB9\u670D\u52A1"
    },
    gemini: {
      baseUrl: "https://generativelanguage.googleapis.com",
      model: "gemini-2.5-flash",
      hint: "\u539F\u751F\u97F3\u9891\u7406\u89E3\u63A8\u8350\uFF0C\u81EA\u52A8\u62FC\u63A5 /v1beta/models/{model}:streamGenerateContent?alt=sse"
    },
    anthropic: {
      baseUrl: "https://api.anthropic.com",
      model: "claude-3-5-sonnet-latest",
      hint: "\u81EA\u52A8\u9002\u914D /v1/messages\uFF08\u652F\u6301\u97F3\u9891\u80FD\u529B\u53D6\u51B3\u4E8E\u4E0A\u6E38\u63A5\u53E3\uFF09"
    }
  };
  function createBadge(text = "", variant = "") {
    const el = document.createElement("span");
    function set(nextText, nextVariant = "") {
      el.className = "lf-badge" + (nextVariant ? ` lf-${nextVariant}` : "");
      el.textContent = String(nextText ?? "");
    }
    set(text, variant);
    return { el, set };
  }
  function createCard(title = "", headerRightEl = null) {
    const el = document.createElement("div");
    el.className = "lf-card";
    let titleEl = null;
    if (title || headerRightEl) {
      const headerEl = document.createElement("div");
      headerEl.className = "lf-card-header";
      titleEl = document.createElement("div");
      titleEl.className = "lf-card-title";
      titleEl.textContent = title;
      headerEl.appendChild(titleEl);
      if (headerRightEl) headerEl.appendChild(headerRightEl);
      el.appendChild(headerEl);
    }
    return {
      el,
      setTitle(nextTitle) {
        if (titleEl) titleEl.textContent = String(nextTitle ?? "");
      }
    };
  }
  function createRow(title, desc = "", controlEl = null, { stack = false, badgeEl = null } = {}) {
    const el = document.createElement("div");
    el.className = "lf-row" + (stack ? " lf-row-stack" : "");
    const labelEl = document.createElement("div");
    labelEl.className = "lf-label";
    const titleWrap = document.createElement("div");
    titleWrap.className = badgeEl ? "lf-label-inline" : "";
    const strong = document.createElement("strong");
    strong.textContent = String(title ?? "");
    titleWrap.appendChild(strong);
    if (badgeEl) titleWrap.appendChild(badgeEl);
    labelEl.appendChild(titleWrap);
    const small = document.createElement("small");
    small.textContent = String(desc ?? "");
    if (!desc) small.style.display = "none";
    labelEl.appendChild(small);
    el.appendChild(labelEl);
    if (controlEl) el.appendChild(controlEl);
    return {
      el,
      labelEl,
      setTitle(nextTitle) {
        strong.textContent = String(nextTitle ?? "");
      },
      setDesc(nextDesc) {
        const s = String(nextDesc ?? "");
        small.textContent = s;
        small.style.display = s ? "" : "none";
      }
    };
  }
  function createSwitch(checked, onChange, { disabled = false } = {}) {
    const el = document.createElement("label");
    el.className = "lf-switch" + (disabled ? " is-disabled" : "");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(checked);
    input.disabled = Boolean(disabled);
    const slider = document.createElement("span");
    slider.className = "lf-switch-slider";
    input.addEventListener("change", function() {
      if (disabled) return;
      if (typeof onChange === "function") onChange(input.checked);
    });
    el.appendChild(input);
    el.appendChild(slider);
    return {
      el,
      input,
      setChecked(v) {
        input.checked = Boolean(v);
      },
      setDisabled(d) {
        input.disabled = Boolean(d);
        el.classList.toggle("is-disabled", Boolean(d));
      }
    };
  }
  function createButton(text, onClick, { variant = "", small = false, disabled = false } = {}) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-btn" + (variant ? ` lf-btn-${variant}` : "") + (small ? " lf-btn-sm" : "");
    btn.textContent = String(text ?? "");
    btn.disabled = Boolean(disabled);
    if (typeof onClick === "function") {
      btn.addEventListener("click", onClick);
    }
    return btn;
  }
  var selectCloseHandlers = /* @__PURE__ */ new Set();
  var boundSelectDoc = null;
  function ensureSelectDocClickHandler() {
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    if (boundSelectDoc === document) return;
    boundSelectDoc = document;
    document.addEventListener("click", function(e) {
      const handlers = Array.from(selectCloseHandlers);
      for (let i = 0; i < handlers.length; i++) {
        handlers[i](e);
      }
    });
  }
  function createGlassSelect(initialOptions, initialValue, onChange, { width = "" } = {}) {
    const selWrap = document.createElement("div");
    selWrap.className = "lf-select";
    if (width) selWrap.style.minWidth = width;
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "lf-select-trigger";
    const textEl = document.createElement("span");
    textEl.className = "lf-select-text";
    const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    arrow.setAttribute("class", "lf-select-arrow");
    arrow.setAttribute("viewBox", "0 0 12 12");
    arrow.setAttribute("fill", "none");
    arrow.setAttribute("stroke", "currentColor");
    arrow.setAttribute("stroke-width", "1.8");
    arrow.setAttribute("stroke-linecap", "round");
    arrow.setAttribute("stroke-linejoin", "round");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M2.5 4.5L6 8l3.5-3.5");
    arrow.appendChild(path);
    trigger.appendChild(textEl);
    trigger.appendChild(arrow);
    const menu = document.createElement("div");
    menu.className = "lf-select-menu";
    selWrap.appendChild(trigger);
    selWrap.appendChild(menu);
    let options = Array.isArray(initialOptions) ? initialOptions.slice() : [];
    let selectedVal = String(initialValue ?? "");
    function render() {
      const cur = options.find((o) => String(o.value) === selectedVal) || options[0];
      if (cur) {
        selectedVal = String(cur.value);
        textEl.textContent = cur.label;
      } else {
        textEl.textContent = "";
      }
      menu.textContent = "";
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const isActive = String(opt.value) === selectedVal;
        const item = document.createElement("div");
        item.className = "lf-select-option" + (isActive ? " active" : "");
        const labelSpan = document.createElement("span");
        labelSpan.textContent = opt.label;
        item.appendChild(labelSpan);
        if (isActive) {
          const tick = document.createElement("span");
          tick.textContent = "\u2713";
          item.appendChild(tick);
        }
        item.addEventListener("click", function(e) {
          e.stopPropagation();
          const nextVal = String(opt.value);
          selWrap.classList.remove("open");
          if (nextVal !== selectedVal) {
            selectedVal = nextVal;
            render();
            if (typeof onChange === "function") onChange(selectedVal);
          }
        });
        menu.appendChild(item);
      }
    }
    trigger.addEventListener("click", function(e) {
      e.stopPropagation();
      if (trigger.disabled) return;
      const willOpen = !selWrap.classList.contains("open");
      const openMenus = document.querySelectorAll(".lf-settings .lf-select.open");
      for (let i = 0; i < openMenus.length; i++) {
        openMenus[i].classList.remove("open");
      }
      if (willOpen) {
        const rect = selWrap.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        selWrap.classList.toggle("open-up", spaceBelow < 180 && rect.top > spaceBelow);
        selWrap.classList.add("open");
      }
    });
    let everConnected = Boolean(selWrap.isConnected);
    function onDocClick(e) {
      if (selWrap.isConnected) {
        everConnected = true;
      } else if (everConnected) {
        selectCloseHandlers.delete(onDocClick);
        return;
      }
      if (!selWrap.contains(e.target)) {
        selWrap.classList.remove("open");
      }
    }
    ensureSelectDocClickHandler();
    selectCloseHandlers.add(onDocClick);
    render();
    return {
      el: selWrap,
      getValue: () => selectedVal,
      setValue(v) {
        selectedVal = String(v ?? "");
        render();
      },
      setOptions(newOptions, newValue) {
        options = Array.isArray(newOptions) ? newOptions.slice() : [];
        if (newValue !== void 0) selectedVal = String(newValue);
        render();
      },
      setDisabled(d) {
        trigger.disabled = Boolean(d);
        selWrap.classList.toggle("is-disabled", Boolean(d));
        if (d) selWrap.classList.remove("open");
      }
    };
  }
  function createRange(min, max, step, initialVal, formatLabel, onCommit) {
    const box = document.createElement("div");
    box.className = "lf-range-wrap";
    const range = document.createElement("input");
    range.type = "range";
    range.min = String(min);
    range.max = String(max);
    range.step = String(step);
    const clamped = Math.min(max, Math.max(min, Number(initialVal) || min));
    range.value = String(clamped);
    const valEl = document.createElement("span");
    valEl.className = "lf-range-val";
    function syncVisual() {
      const v = Number(range.value);
      const pct = max > min ? (v - min) / (max - min) * 100 : 0;
      range.style.setProperty("--lf-pct", `${pct}%`);
      valEl.textContent = formatLabel(v);
    }
    range.addEventListener("input", syncVisual);
    range.addEventListener("change", function() {
      syncVisual();
      if (typeof onCommit === "function") onCommit(Number(range.value));
    });
    syncVisual();
    box.appendChild(range);
    box.appendChild(valEl);
    return {
      el: box,
      input: range,
      setValue(v) {
        const next = Math.min(max, Math.max(min, Number(v) || min));
        range.value = String(next);
        syncVisual();
      }
    };
  }
  function createTextInput({ value = "", placeholder = "", type = "text", onCommit, width = "" } = {}) {
    const wrap = document.createElement("div");
    wrap.className = "lf-input-group";
    if (width) wrap.style.width = width;
    const input = document.createElement("input");
    input.type = type;
    input.className = "lf-input";
    input.value = String(value ?? "");
    input.placeholder = String(placeholder ?? "");
    input.spellcheck = false;
    let timer = 0;
    function commit() {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      if (typeof onCommit === "function") onCommit(input.value);
    }
    input.addEventListener("input", function() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(commit, 320);
    });
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
    wrap.appendChild(input);
    return {
      el: wrap,
      input,
      getValue: () => input.value,
      setValue(v) {
        input.value = String(v ?? "");
      }
    };
  }
  function createSecretInput({ value = "", placeholder = "sk-...", onCommit, width = "" } = {}) {
    const wrap = document.createElement("div");
    wrap.className = "lf-input-group";
    if (width) wrap.style.width = width;
    const input = document.createElement("input");
    input.type = "password";
    input.className = "lf-input";
    input.value = String(value ?? "");
    input.placeholder = String(placeholder ?? "");
    input.spellcheck = false;
    input.autocomplete = "off";
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "lf-eye-btn";
    toggleBtn.textContent = "\u663E\u793A";
    toggleBtn.addEventListener("click", function() {
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      toggleBtn.textContent = showing ? "\u663E\u793A" : "\u9690\u85CF";
    });
    let timer = 0;
    function commit() {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      if (typeof onCommit === "function") onCommit(input.value);
    }
    input.addEventListener("input", function() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(commit, 320);
    });
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
    wrap.appendChild(input);
    wrap.appendChild(toggleBtn);
    return {
      el: wrap,
      input,
      getValue: () => input.value,
      setValue(v) {
        input.value = String(v ?? "");
      }
    };
  }
  var THINKING_LEVEL_OPTIONS = [
    { value: "off", label: "\u5173\u95ED\uFF08\u63A8\u8350\uFF09" },
    { value: "low", label: "\u4F4E\uFF08\u8F7B\u5EA6\u601D\u8003\uFF09" },
    { value: "medium", label: "\u4E2D\uFF08\u5747\u8861\u601D\u8003\uFF09" },
    { value: "high", label: "\u9AD8\uFF08\u6DF1\u5EA6\u601D\u8003\uFF09" },
    { value: "auto", label: "\u8DDF\u968F\u6A21\u578B\u9ED8\u8BA4" }
  ];
  function createEndpointForm({ endpoint = {}, onChange }) {
    const container = document.createElement("div");
    function getCur() {
      return Object.assign(
        {
          protocol: "openai-chat",
          baseUrl: "",
          apiKey: "",
          model: "",
          thinkingLevel: "off"
        },
        endpoint || {}
      );
    }
    function emitPatch(patch) {
      endpoint = Object.assign(getCur(), patch);
      if (typeof onChange === "function") onChange(Object.assign({}, endpoint));
    }
    const cur = getCur();
    const protoMeta = PROTOCOL_DEFAULTS[cur.protocol] || PROTOCOL_DEFAULTS["openai-chat"];
    const protoSelect = createGlassSelect(
      PROTOCOL_OPTIONS,
      cur.protocol,
      function(val) {
        const prevMeta = PROTOCOL_DEFAULTS[endpoint.protocol] || {};
        const nextMeta = PROTOCOL_DEFAULTS[val] || PROTOCOL_DEFAULTS["openai-chat"];
        const nextPatch = { protocol: val };
        if (!endpoint.baseUrl || endpoint.baseUrl === prevMeta.baseUrl) {
          nextPatch.baseUrl = nextMeta.baseUrl;
          baseUrlInput.setValue(nextMeta.baseUrl);
        }
        if (!endpoint.model || endpoint.model === prevMeta.model) {
          nextPatch.model = nextMeta.model;
          modelInput.setValue(nextMeta.model);
        }
        baseUrlRow.setDesc(nextMeta.hint);
        baseUrlInput.input.placeholder = nextMeta.baseUrl;
        modelInput.input.placeholder = nextMeta.model;
        emitPatch(nextPatch);
      },
      { width: "260px" }
    );
    const protoRow = createRow("\u63A5\u53E3\u534F\u8BAE", "\u9009\u62E9\u670D\u52A1\u5546\u5BF9\u5E94\u7684\u63A5\u53E3\u534F\u8BAE\uFF0C\u81EA\u52A8\u9075\u5FAA\u901A\u7528\u9875\u4EE3\u7406\u8BBE\u7F6E", protoSelect.el);
    const baseUrlInput = createTextInput({
      value: cur.baseUrl,
      placeholder: protoMeta.baseUrl,
      onCommit: (val) => emitPatch({ baseUrl: val.trim() })
    });
    const baseUrlRow = createRow("Base URL", protoMeta.hint, baseUrlInput.el);
    const apiKeyInput = createSecretInput({
      value: cur.apiKey,
      placeholder: "\u586B\u5199 API Key\uFF08\u672C\u673A\u670D\u52A1\u7AEF\u53EF\u7559\u7A7A\uFF09",
      onCommit: (val) => emitPatch({ apiKey: val.trim() })
    });
    const apiKeyRow = createRow("API Key", "\u4EC5\u4FDD\u5B58\u5728\u672C\u673A\u914D\u7F6E\u4E2D\uFF0C\u4E0D\u4F1A\u4E0A\u4F20\u81F3\u7B2C\u4E09\u65B9", apiKeyInput.el);
    const modelInput = createTextInput({
      value: cur.model,
      placeholder: protoMeta.model,
      onCommit: (val) => emitPatch({ model: val.trim() })
    });
    const modelRow = createRow("\u6A21\u578B\u540D\u79F0", "\u76F4\u63A5\u586B\u5199\u76EE\u6807\u6A21\u578B ID\uFF0C\u4E0D\u505A\u767D\u540D\u5355\u9650\u5236", modelInput.el);
    const thinkingSelect = createGlassSelect(
      THINKING_LEVEL_OPTIONS,
      cur.thinkingLevel || "off",
      function(val) {
        emitPatch({ thinkingLevel: val });
      },
      { width: "260px" }
    );
    const thinkingRow = createRow(
      "\u601D\u8003\u7B49\u7EA7",
      "\u9ED8\u8BA4\u663E\u5F0F\u5173\u95ED\u601D\u8003\u4EE5\u51CF\u5C11\u8017\u65F6\uFF1B\u4E0D\u652F\u6301\u8BE5\u53C2\u6570\u7684\u63A5\u53E3\u4F1A\u81EA\u52A8\u56DE\u9000\u4E0D\u4F20",
      thinkingSelect.el
    );
    container.appendChild(protoRow.el);
    container.appendChild(baseUrlRow.el);
    container.appendChild(apiKeyRow.el);
    container.appendChild(modelRow.el);
    container.appendChild(thinkingRow.el);
    return {
      el: container,
      update(nextEndpoint) {
        endpoint = Object.assign(
          { protocol: "openai-chat", baseUrl: "", apiKey: "", model: "", thinkingLevel: "off" },
          nextEndpoint || {}
        );
        const m = PROTOCOL_DEFAULTS[endpoint.protocol] || PROTOCOL_DEFAULTS["openai-chat"];
        protoSelect.setValue(endpoint.protocol);
        baseUrlInput.setValue(endpoint.baseUrl || "");
        baseUrlInput.input.placeholder = m.baseUrl;
        baseUrlRow.setDesc(m.hint);
        apiKeyInput.setValue(endpoint.apiKey || "");
        modelInput.setValue(endpoint.model || "");
        modelInput.input.placeholder = m.model;
        thinkingSelect.setValue(endpoint.thinkingLevel || "off");
      }
    };
  }
  function createPromptEditor({
    label = "\u63D0\u793A\u8BCD\u6A21\u677F",
    desc = "",
    value = "",
    defaultText = "",
    readonlyConstraint = "",
    onSave,
    onReset
  }) {
    const wrap = document.createElement("div");
    const headerEl = document.createElement("div");
    headerEl.className = "lf-label";
    const strong = document.createElement("strong");
    strong.textContent = label;
    const small = document.createElement("small");
    small.textContent = desc;
    if (!desc) small.style.display = "none";
    headerEl.appendChild(strong);
    headerEl.appendChild(small);
    const textarea = document.createElement("textarea");
    textarea.className = "lf-textarea";
    textarea.spellcheck = false;
    const footer = document.createElement("div");
    footer.className = "lf-prompt-footer";
    const tip = document.createElement("small");
    tip.style.opacity = "0.66";
    tip.textContent = "\u4FEE\u6539\u540E\u81EA\u52A8\u4FDD\u5B58\uFF1B\u7559\u7A7A\u6216\u70B9\u51FB\u300C\u6062\u590D\u9ED8\u8BA4\u300D\u5C06\u4F7F\u7528\u5185\u7F6E\u6A21\u677F";
    const resetBtn = createButton("\u6062\u590D\u9ED8\u8BA4", function() {
      curValue = "";
      textarea.value = curDefault;
      if (typeof onReset === "function") onReset();
      else if (typeof onSave === "function") onSave("");
    }, { small: true });
    footer.appendChild(tip);
    footer.appendChild(resetBtn);
    const readonlyBox = document.createElement("div");
    readonlyBox.className = "lf-readonly-box";
    const readonlyTitle = document.createElement("div");
    readonlyTitle.className = "lf-readonly-title";
    readonlyTitle.textContent = "\u8F93\u51FA\u683C\u5F0F\u7EA6\u675F\uFF08\u81EA\u52A8\u9644\u52A0\uFF0C\u4E0D\u53EF\u7F16\u8F91\uFF09";
    const readonlyPre = document.createElement("pre");
    readonlyPre.className = "lf-readonly-text";
    readonlyBox.appendChild(readonlyTitle);
    readonlyBox.appendChild(readonlyPre);
    let curValue = String(value ?? "");
    let curDefault = String(defaultText ?? "");
    function syncDisplay() {
      textarea.value = curValue ? curValue : curDefault;
      readonlyPre.textContent = String(readonlyConstraint ?? "");
      readonlyBox.style.display = readonlyConstraint ? "" : "none";
    }
    let saveTimer = 0;
    function commit() {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = 0;
      }
      const raw = textarea.value;
      const nextStored = !raw.trim() || raw.trim() === curDefault.trim() ? "" : raw;
      curValue = nextStored;
      if (typeof onSave === "function") onSave(nextStored);
    }
    textarea.addEventListener("input", function() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(commit, 350);
    });
    textarea.addEventListener("blur", commit);
    wrap.appendChild(headerEl);
    wrap.appendChild(textarea);
    wrap.appendChild(footer);
    wrap.appendChild(readonlyBox);
    syncDisplay();
    return {
      el: wrap,
      setContent({ label: l, desc: d, value: v, defaultText: def, readonlyConstraint: ro }) {
        if (l !== void 0) strong.textContent = String(l);
        if (d !== void 0) {
          small.textContent = String(d);
          small.style.display = d ? "" : "none";
        }
        if (def !== void 0) curDefault = String(def ?? "");
        if (v !== void 0) curValue = String(v ?? "");
        if (ro !== void 0) readonlyConstraint = String(ro ?? "");
        syncDisplay();
      }
    };
  }

  // src/ui/lyric-editor-modal.js
  function appendTextNodeSafe(parent, text) {
    if (!text) return;
    if (typeof document !== "undefined" && typeof document.createTextNode === "function") {
      parent.appendChild(document.createTextNode(text));
    } else {
      const span = document.createElement("span");
      span.textContent = text;
      parent.appendChild(span);
    }
  }
  function renderHighlightedCode(codeEl, rawText) {
    codeEl.textContent = "";
    const text = String(rawText ?? "");
    const docTokens = tokenizeDocumentForHighlight(text);
    const frag = typeof document !== "undefined" && typeof document.createDocumentFragment === "function" ? document.createDocumentFragment() : codeEl;
    for (let i = 0; i < docTokens.length; i++) {
      const tokens = docTokens[i];
      for (let j = 0; j < tokens.length; j++) {
        const tok = tokens[j];
        if (!tok.text) continue;
        if (tok.type === "text") {
          appendTextNodeSafe(frag, tok.text);
        } else {
          const span = document.createElement("span");
          span.className = `lf-tok-${tok.type}`;
          span.textContent = tok.text;
          frag.appendChild(span);
        }
      }
      if (i < docTokens.length - 1) {
        appendTextNodeSafe(frag, "\n");
      }
    }
    if (text.endsWith("\n")) {
      appendTextNodeSafe(frag, " ");
    }
    if (frag !== codeEl) {
      codeEl.appendChild(frag);
    }
  }
  function createCheckOption(labelText, defaultChecked) {
    const label = document.createElement("label");
    label.className = "lf-check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(defaultChecked);
    const box = document.createElement("span");
    box.className = "lf-check-box";
    if (typeof document.createElementNS === "function") {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "lf-check-icon");
      svg.setAttribute("viewBox", "0 0 12 12");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M2.2 6.2L4.9 8.9L9.8 3.2");
      svg.appendChild(path);
      box.appendChild(svg);
    }
    const text = document.createElement("span");
    text.className = "lf-check-label";
    text.textContent = labelText;
    label.appendChild(input);
    label.appendChild(box);
    label.appendChild(text);
    return {
      el: label,
      input,
      isChecked: () => Boolean(input.checked)
    };
  }
  var activeModalClose = null;
  function openLyricEditorModal({
    title = "",
    artist = "",
    songId = "",
    initialText = "",
    onSave,
    onClose
  } = {}) {
    if (typeof document === "undefined") return null;
    if (typeof activeModalClose === "function") {
      try {
        activeModalClose();
      } catch {
      }
      activeModalClose = null;
    }
    const backdrop = document.createElement("div");
    backdrop.className = "lf-modal-backdrop";
    const dialog = document.createElement("div");
    dialog.className = "lf-modal lf-lyric-editor-modal";
    const head = document.createElement("div");
    head.className = "lf-modal-head";
    const headInfo = document.createElement("div");
    headInfo.className = "lf-modal-title-wrap";
    const titleRow = document.createElement("div");
    titleRow.className = "lf-modal-title-row";
    const h3 = document.createElement("h3");
    h3.className = "lf-modal-title";
    h3.textContent = "\u7F16\u8F91\u6B4C\u8BCD";
    const modeBadge = createBadge("\u9010\u53E5\u65F6\u95F4\u8F74", "ok");
    titleRow.appendChild(h3);
    titleRow.appendChild(modeBadge.el);
    const sub = document.createElement("div");
    sub.className = "lf-modal-sub";
    const songLabel = title || (songId ? `\u6B4C\u66F2 #${songId}` : "\u5F53\u524D\u6B4C\u66F2");
    sub.textContent = artist ? `${songLabel} \xB7 ${artist}` : songLabel;
    headInfo.appendChild(titleRow);
    headInfo.appendChild(sub);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lf-modal-close";
    closeBtn.textContent = "\xD7";
    closeBtn.setAttribute("aria-label", "\u5173\u95ED");
    head.appendChild(headInfo);
    head.appendChild(closeBtn);
    const metaBar = document.createElement("div");
    metaBar.className = "lf-editor-meta";
    const statsEl = document.createElement("div");
    statsEl.className = "lf-editor-stats";
    const legendEl = document.createElement("div");
    legendEl.className = "lf-editor-legend";
    legendEl.textContent = "\u8BED\u6CD5\uFF1A[mm:ss.xxx] \u539F\u6587\uFF0C\u540C\u65F6\u95F4\u6233\u7B2C\u4E8C\u884C\u81EA\u52A8\u8BC6\u522B\u4E3A\u8BD1\u6587";
    metaBar.appendChild(statsEl);
    metaBar.appendChild(legendEl);
    const stage = document.createElement("div");
    stage.className = "lf-editor-stage";
    const highlightPre = document.createElement("pre");
    highlightPre.className = "lf-editor-highlight";
    highlightPre.setAttribute("aria-hidden", "true");
    const highlightCode = document.createElement("code");
    highlightCode.className = "lf-editor-code";
    highlightPre.appendChild(highlightCode);
    const textarea = document.createElement("textarea");
    textarea.className = "lf-editor-input";
    textarea.spellcheck = false;
    textarea.autocomplete = "off";
    textarea.placeholder = "[00:00.000]\u5728\u6B64\u8F93\u5165\u6216\u4FEE\u6539\u6B4C\u8BCD\u2026";
    textarea.value = String(initialText ?? "");
    stage.appendChild(highlightPre);
    stage.appendChild(textarea);
    const lockedEditorFont = '"Microsoft YaHei UI", "Segoe UI", sans-serif';
    const lockedNodes = [highlightPre, highlightCode, textarea];
    for (let i = 0; i < lockedNodes.length; i++) {
      const st = lockedNodes[i].style;
      if (st && typeof st.setProperty === "function") {
        st.setProperty("font-family", lockedEditorFont, "important");
        st.setProperty("font-size", "13px", "important");
        st.setProperty("font-weight", "400", "important");
        st.setProperty("font-style", "normal", "important");
        st.setProperty("line-height", "24px", "important");
        st.setProperty("font-variant-numeric", "tabular-nums", "important");
        st.setProperty("letter-spacing", "0", "important");
      }
    }
    const errorEl = document.createElement("div");
    errorEl.className = "lf-editor-error";
    errorEl.style.display = "none";
    const footer = document.createElement("div");
    footer.className = "lf-modal-footer";
    const triggersWrap = document.createElement("div");
    triggersWrap.className = "lf-editor-triggers";
    const triggersLabel = document.createElement("span");
    triggersLabel.className = "lf-editor-triggers-label";
    triggersLabel.textContent = "\u4FDD\u5B58\u540E\u89E6\u53D1";
    const chkTranslate = createCheckOption("\u7FFB\u8BD1", false);
    const chkRomanize = createCheckOption("\u97F3\u8BD1", false);
    const chkAlign = createCheckOption("\u5BF9\u9F50", true);
    triggersWrap.appendChild(triggersLabel);
    triggersWrap.appendChild(chkTranslate.el);
    triggersWrap.appendChild(chkRomanize.el);
    triggersWrap.appendChild(chkAlign.el);
    const btnGroup = document.createElement("div");
    btnGroup.className = "lf-modal-actions";
    let closed = false;
    let saving = false;
    const origSnapshot = String(initialText ?? "");
    function showError(msg) {
      const s = String(msg || "");
      errorEl.textContent = s;
      errorEl.style.display = s ? "" : "none";
    }
    function syncHighlightAndStats() {
      const val = textarea.value;
      renderHighlightedCode(highlightCode, val);
      const parsed = parseEditedLyrics(val);
      const st = parsed.stats;
      modeBadge.set(st.unsynced ? "\u65E0\u65F6\u95F4\u8F74" : "\u9010\u53E5\u65F6\u95F4\u8F74", st.unsynced ? "muted" : "ok");
      const parts = [`\u539F\u8BCD ${st.originalCount} \u53E5`];
      if (st.blankCount > 0) parts.push(`\u7A7A\u884C ${st.blankCount} \u5904`);
      if (st.translatedCount > 0) parts.push(`\u8BD1\u6587 ${st.translatedCount} \u53E5`);
      if (st.warningCount > 0) {
        parts.push(`\u683C\u5F0F\u63D0\u793A ${st.warningCount} \u5904`);
        statsEl.className = "lf-editor-stats has-warn";
      } else {
        statsEl.className = "lf-editor-stats";
      }
      statsEl.textContent = parts.join(" \xB7 ");
      if (parsed.warnings.length > 0) {
        showError(parsed.warnings[0].message);
        errorEl.className = "lf-editor-error is-warn";
      } else {
        showError("");
        errorEl.className = "lf-editor-error";
      }
    }
    function syncScroll() {
      highlightPre.scrollTop = textarea.scrollTop;
      highlightPre.scrollLeft = textarea.scrollLeft;
    }
    function close() {
      if (closed) return;
      closed = true;
      if (activeModalClose === close) activeModalClose = null;
      if (typeof document.removeEventListener === "function") {
        document.removeEventListener("keydown", onKeyDown, true);
      }
      backdrop.remove();
      if (typeof onClose === "function") {
        try {
          onClose();
        } catch {
        }
      }
    }
    async function handleSave() {
      if (saving || closed) return;
      const raw = textarea.value;
      const parsed = parseEditedLyrics(raw);
      if (!parsed.lines || parsed.stats.originalCount === 0) {
        errorEl.className = "lf-editor-error";
        showError("\u6B4C\u8BCD\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A\uFF0C\u8BF7\u81F3\u5C11\u4FDD\u7559\u4E00\u884C\u6709\u6548\u539F\u8BCD");
        return;
      }
      saving = true;
      saveBtn.disabled = true;
      cancelBtn.disabled = true;
      saveBtn.textContent = "\u4FDD\u5B58\u4E2D\u2026";
      showError("");
      try {
        const options = {
          triggerTranslate: chkTranslate.isChecked(),
          triggerRomanize: chkRomanize.isChecked(),
          triggerAlign: chkAlign.isChecked()
        };
        const res = typeof onSave === "function" ? await onSave(raw, options, parsed) : { ok: true };
        if (res && res.ok === false) {
          errorEl.className = "lf-editor-error";
          showError(res.error || "\u4FDD\u5B58\u6B4C\u8BCD\u5931\u8D25");
          saving = false;
          saveBtn.disabled = false;
          cancelBtn.disabled = false;
          saveBtn.textContent = "\u4FDD\u5B58";
          return;
        }
        close();
      } catch (err) {
        errorEl.className = "lf-editor-error";
        showError(err?.message || String(err || "\u4FDD\u5B58\u6B4C\u8BCD\u5931\u8D25"));
        saving = false;
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        saveBtn.textContent = "\u4FDD\u5B58";
      }
    }
    const cancelBtn = createButton("\u53D6\u6D88", close);
    const saveBtn = createButton("\u4FDD\u5B58", handleSave, { variant: "primary" });
    btnGroup.appendChild(cancelBtn);
    btnGroup.appendChild(saveBtn);
    footer.appendChild(triggersWrap);
    footer.appendChild(btnGroup);
    dialog.appendChild(head);
    dialog.appendChild(metaBar);
    dialog.appendChild(stage);
    dialog.appendChild(errorEl);
    dialog.appendChild(footer);
    backdrop.appendChild(dialog);
    textarea.addEventListener("input", () => {
      syncHighlightAndStats();
      syncScroll();
    });
    textarea.addEventListener("scroll", syncScroll);
    closeBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop && !saving && textarea.value === origSnapshot) {
        close();
      }
    });
    function onKeyDown(e) {
      if (closed) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!saving) close();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && String(e.key || "").toLowerCase() === "s") {
        e.preventDefault();
        e.stopPropagation();
        handleSave();
      }
    }
    if (typeof document.addEventListener === "function") {
      document.addEventListener("keydown", onKeyDown, true);
    }
    const mountTarget = document.body || document.documentElement;
    if (mountTarget && typeof mountTarget.appendChild === "function") {
      mountTarget.appendChild(backdrop);
    }
    syncHighlightAndStats();
    activeModalClose = close;
    if (typeof textarea.focus === "function") {
      try {
        textarea.focus();
      } catch {
      }
    }
    return {
      el: backdrop,
      dialog,
      textarea,
      highlightCode,
      chkTranslate,
      chkRomanize,
      chkAlign,
      saveBtn,
      cancelBtn,
      close
    };
  }

  // src/llm/stream-parser.js
  var CODE_FENCE_RE = /^\s*```.*$/;
  var LOCKABLE_TAG_RE = /^\s*\[(\d+)\s*\|\s*(T|R)\](?:\s+([\s\S]*)|([^\s][\s\S]*))$/i;
  var FULL_LINE_TAG_RE = /^\s*\[(\d+)\s*\|\s*(T|R)\]\s*(.*)$/i;
  function createTaggedStreamParser({ songId, totalLines = 0, onDelta }) {
    let pendingLine = "";
    let trailingCr = false;
    let activeTag = null;
    let finished = false;
    let lineCount = 0;
    const emit = (delta) => {
      if (typeof onDelta === "function") {
        onDelta(delta);
      }
    };
    const isValidIndex = (idx) => {
      if (!Number.isInteger(idx) || idx < 0) return false;
      if (typeof totalLines === "number" && totalLines > 0 && idx >= totalLines) return false;
      return true;
    };
    const tagToField = (tagChar) => {
      return String(tagChar).toUpperCase() === "R" ? "romanLyric" : "translatedLyric";
    };
    const emitLineComplete = (lineIndex, field, rawText) => {
      const cleanText = String(rawText || "").replace(/\s+$/, "");
      lineCount += 1;
      emit({
        kind: "line",
        songId,
        lineIndex,
        field,
        text: cleanText
      });
    };
    const flushActiveTagOnNewline = () => {
      if (!activeTag) return;
      const { lineIndex, field, text } = activeTag;
      activeTag = null;
      pendingLine = "";
      emitLineComplete(lineIndex, field, text);
    };
    const processCompletedPendingLine = () => {
      const line = pendingLine;
      pendingLine = "";
      if (!line || !line.trim() || CODE_FENCE_RE.test(line)) {
        return;
      }
      const match = FULL_LINE_TAG_RE.exec(line);
      if (!match) {
        return;
      }
      const lineIndex = parseInt(match[1], 10);
      if (!isValidIndex(lineIndex)) {
        return;
      }
      const field = tagToField(match[2]);
      const text = String(match[3] || "").replace(/\s+$/, "");
      if (text.length > 0) {
        emit({
          kind: "char",
          songId,
          lineIndex,
          field,
          append: text,
          fullText: text
        });
      }
      emitLineComplete(lineIndex, field, text);
    };
    const tryLockActiveTag = () => {
      if (activeTag || !pendingLine) return;
      if (/^\s*```/.test(pendingLine)) return;
      const match = LOCKABLE_TAG_RE.exec(pendingLine);
      if (!match) return;
      const lineIndex = parseInt(match[1], 10);
      if (!isValidIndex(lineIndex)) return;
      const field = tagToField(match[2]);
      const initialText = typeof match[3] === "string" ? match[3] : typeof match[4] === "string" ? match[4] : "";
      activeTag = {
        lineIndex,
        field,
        text: initialText
      };
      pendingLine = "";
      if (initialText.length > 0) {
        emit({
          kind: "char",
          songId,
          lineIndex,
          field,
          append: initialText,
          fullText: initialText
        });
      }
    };
    const appendSegment = (segment, hasNewlineAfter) => {
      if (activeTag) {
        if (segment.length > 0) {
          activeTag.text += segment;
          emit({
            kind: "char",
            songId,
            lineIndex: activeTag.lineIndex,
            field: activeTag.field,
            append: segment,
            fullText: activeTag.text
          });
        }
        if (hasNewlineAfter) {
          flushActiveTagOnNewline();
        }
        return;
      }
      pendingLine += segment;
      if (hasNewlineAfter) {
        processCompletedPendingLine();
      } else {
        tryLockActiveTag();
      }
    };
    function push(chunk) {
      if (finished || typeof chunk !== "string" || chunk.length === 0) return;
      let text = chunk;
      if (trailingCr) {
        trailingCr = false;
        if (text.charAt(0) !== "\n") {
          text = `
${text}`;
        }
      }
      if (text.length > 0 && text.charAt(text.length - 1) === "\r") {
        trailingCr = true;
        text = text.slice(0, -1);
      }
      const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      const parts = normalized.split("\n");
      for (let i = 0; i < parts.length; i++) {
        const hasNewlineAfter = i < parts.length - 1;
        appendSegment(parts[i], hasNewlineAfter);
      }
    }
    function finish() {
      if (finished) return { emittedLines: lineCount };
      finished = true;
      if (trailingCr) {
        trailingCr = false;
        appendSegment("", true);
      }
      if (activeTag) {
        flushActiveTagOnNewline();
      } else if (pendingLine.length > 0) {
        processCompletedPendingLine();
      }
      emit({
        kind: "done",
        songId,
        totalLines: typeof totalLines === "number" && totalLines > 0 ? totalLines : lineCount
      });
      return { emittedLines: lineCount };
    }
    function fail(message) {
      if (finished) return;
      finished = true;
      emit({
        kind: "error",
        songId,
        message: String(message || "\u6D41\u5F0F\u89E3\u6790\u5931\u8D25")
      });
    }
    return {
      push,
      finish,
      fail,
      getEmittedLineCount: () => lineCount
    };
  }

  // src/llm/prompts.js
  var DEFAULT_PROMPTS = {
    translate: "\u4F60\u662F\u4E00\u540D\u4E13\u4E1A\u6B4C\u8BCD\u7FFB\u8BD1\u52A9\u624B\u3002\u8BF7\u5C06\u7528\u6237\u63D0\u4F9B\u7684\u6BCF\u53E5\u6B4C\u8BCD\u81EA\u7136\u3001\u51C6\u786E\u4E14\u5BCC\u6709\u97F5\u5F8B\u5730\u7FFB\u8BD1\u4E3A\u7B80\u4F53\u4E2D\u6587\u3002\u82E5\u539F\u53E5\u5DF2\u4E3B\u8981\u662F\u4E2D\u6587\u5219\u4FDD\u6301\u81EA\u7136\u539F\u6837\u6216\u7565\u4F5C\u6DA6\u8272\uFF1B\u4FDD\u7559\u6B4C\u540D\u3001\u4E13\u6709\u540D\u8BCD\u53CA\u5408\u7406\u60C5\u611F\u8BED\u6C14\uFF0C\u4E0D\u8981\u64C5\u81EA\u5408\u5E76\u6216\u62C6\u5206\u53E5\u5B50\u3002",
    romanize: "\u4F60\u662F\u4E00\u540D\u4E13\u4E1A\u591A\u8BED\u79CD\u6B4C\u8BCD\u6CE8\u97F3\u52A9\u624B\u3002\u8BF7\u4E3A\u6BCF\u53E5\u6B4C\u8BCD\u751F\u6210\u51C6\u786E\u3001\u6613\u8BFB\u7684\u62C9\u4E01\u5316\u97F3\u8BD1/\u7F57\u9A6C\u97F3\uFF08\u5982\u65E5\u8BED\u7F57\u9A6C\u97F3\u3001\u97E9\u8BED\u4FEE\u8BA2\u7F57\u9A6C\u5B57\u3001\u4E2D\u6587\u6C49\u8BED\u62FC\u97F3\u3001\u4FC4\u8BED\u62C9\u4E01\u8F6C\u5199\u7B49\uFF09\uFF0C\u6309\u81EA\u7136\u8BCD\u7EC4\u65AD\u8BCD\u5E76\u4FDD\u6301\u4E0E\u539F\u53E5\u4E00\u4E00\u5BF9\u5E94\u3002",
    combined: "\u4F60\u662F\u4E00\u540D\u4E13\u4E1A\u6B4C\u8BCD\u7FFB\u8BD1\u4E0E\u6CE8\u97F3\u52A9\u624B\u3002\u8BF7\u540C\u65F6\u4E3A\u6BCF\u53E5\u6B4C\u8BCD\u63D0\u4F9B\u81EA\u7136\u6D41\u7545\u7684\u7B80\u4F53\u4E2D\u6587\u7FFB\u8BD1\u4E0E\u51C6\u786E\u6613\u8BFB\u7684\u62C9\u4E01\u5316\u97F3\u8BD1/\u7F57\u9A6C\u97F3\uFF0C\u4FDD\u6301\u6BCF\u53E5\u539F\u610F\u3001\u60C5\u611F\u4E0E\u8282\u594F\u611F\uFF0C\u4E0D\u8981\u5408\u5E76\u6216\u9057\u6F0F\u4EFB\u4F55\u4E00\u53E5\u3002",
    generate: "\u4F60\u662F\u4E00\u540D\u4E13\u4E1A\u97F3\u4E50\u542C\u5199\u4E0E\u6B4C\u8BCD\u8F6C\u5199\u52A9\u624B\u3002\u8BF7\u4ED4\u7EC6\u8046\u542C\u97F3\u9891\u4E2D\u7684\u4EBA\u58F0\u6F14\u5531\u5185\u5BB9\uFF0C\u5B8C\u6574\u51C6\u786E\u5730\u542C\u5199\u8BC6\u522B\u6B4C\u8BCD\u6B63\u6587\uFF08\u5305\u542B\u5916\u8BED\u3001\u65B9\u8A00\u3001\u53E0\u8BCD\u4E0E\u91CD\u590D\u526F\u6B4C\uFF09\uFF0C\u4E0D\u8981\u8111\u8865\u672A\u5531\u51FA\u7684\u6BB5\u843D\uFF0C\u4E5F\u4E0D\u8981\u8F93\u51FA\u6B4C\u66F2\u4ECB\u7ECD\u6216\u65E0\u5173\u8BF4\u660E\u3002",
    polish: "\u4F60\u662F\u4E00\u540D\u4E13\u4E1A\u6B4C\u8BCD\u6821\u5BF9\u4E0E\u6392\u7248\u7F16\u8F91\u3002\u4E0B\u9762\u63D0\u4F9B\u7684\u662F\u672C\u5730\u8BED\u97F3\u8BC6\u522B\uFF08ASR\uFF09\u751F\u6210\u7684\u6B4C\u8BCD\u8349\u7A3F\uFF0C\u53EF\u80FD\u5B58\u5728\u540C\u97F3\u9519\u522B\u5B57\u3001\u65B9\u8A00\u8BEF\u8BC6\u4EE5\u53CA\u5206\u53E5\u8FC7\u957F\u6216\u65AD\u53E5\u4E0D\u81EA\u7136\u7684\u95EE\u9898\u3002\u8BF7\u7ED3\u5408\u4E0A\u4E0B\u6587\u3001\u97F5\u811A\u4E0E\u8BED\u79CD\uFF08\u666E\u901A\u8BDD/\u7CA4\u8BED/\u82F1\u8BED/\u65E5\u8BED/\u97E9\u8BED\u7B49\uFF09\uFF0C\u4FEE\u6B63\u660E\u663E\u8BC6\u522B\u9519\u5B57\uFF0C\u5E76\u6309\u81EA\u7136\u6F14\u5531\u8282\u594F\u91CD\u65B0\u65AD\u884C\uFF08\u5355\u884C\u5C3D\u91CF\u63A7\u5236\u5728 6\u201320 \u4E2A\u4E2D\u6587\u5B57\u7B26\u6216 4\u201312 \u4E2A\u82F1\u6587\u8BCD\u4EE5\u5185\uFF0C\u53BB\u6389\u884C\u5C3E\u53E5\u53F7\u548C\u591A\u4F59\u9017\u53F7\uFF0C\u4FDD\u7559\u95EE\u53F7\u548C\u611F\u53F9\u53F7\uFF09\u3002\u4E25\u7981\u7FFB\u8BD1\u6210\u5176\u4ED6\u8BED\u8A00\u3001\u6539\u5199\u539F\u610F\u3001\u5220\u51CF\u91CD\u590D\u526F\u6B4C\u6216\u51ED\u7A7A\u8865\u5199\u672A\u5531\u51FA\u7684\u6BB5\u843D\u3002"
  };
  var FORMAT_CONSTRAINTS = {
    translate: "\u6BCF\u884C\u4E25\u683C\u6309 [\u884C\u53F7|T] \u8BD1\u6587 \u683C\u5F0F\u9010\u884C\u8F93\u51FA\uFF0C\u884C\u53F7\u4ECE 0 \u5F00\u59CB\u4E0E\u8F93\u5165\u4E00\u4E00\u5BF9\u5E94\uFF0C\u4E0D\u8981\u8F93\u51FA\u989D\u5916\u89E3\u91CA\u3001\u6807\u9898\u6216\u4EE3\u7801\u5757\u3002",
    romanize: "\u6BCF\u884C\u4E25\u683C\u6309 [\u884C\u53F7|R] \u97F3\u8BD1 \u683C\u5F0F\u9010\u884C\u8F93\u51FA\uFF0C\u884C\u53F7\u4ECE 0 \u5F00\u59CB\u4E0E\u8F93\u5165\u4E00\u4E00\u5BF9\u5E94\uFF0C\u4E0D\u8981\u8F93\u51FA\u989D\u5916\u89E3\u91CA\u3001\u6807\u9898\u6216\u4EE3\u7801\u5757\u3002",
    combined: "\u6BCF\u53E5\u4F9D\u6B21\u8F93\u51FA\u4E24\u884C\uFF0C\u4E25\u683C\u6309\uFF1A\n[\u884C\u53F7|T] \u8BD1\u6587\n[\u884C\u53F7|R] \u97F3\u8BD1\n\u683C\u5F0F\u9010\u53E5\u8F93\u51FA\uFF0C\u884C\u53F7\u4E0E\u8F93\u5165\u4E00\u4E00\u5BF9\u5E94\uFF0C\u4E0D\u8981\u8F93\u51FA\u989D\u5916\u89E3\u91CA\u3001\u6807\u9898\u6216\u4EE3\u7801\u5757\u3002",
    generate: "\u8BF7\u76F4\u63A5\u9010\u884C\u8F93\u51FA\u6B4C\u8BCD\u6587\u672C\uFF1B\u5982\u679C\u80FD\u591F\u786E\u8BA4\u65F6\u95F4\uFF0C\u6BCF\u884C\u53EF\u4F7F\u7528 [mm:ss.xx] \u6B4C\u8BCD \u683C\u5F0F\uFF1B\u5426\u5219\u6BCF\u884C\u8F93\u51FA\u4E00\u53E5\u7EAF\u6587\u672C\u6B4C\u8BCD\u5373\u53EF\u3002\u4E0D\u8981\u8F93\u51FA\u8BC4\u8BBA\u3001\u6807\u9898\u3001\u89E3\u91CA\u6216\u4EE3\u7801\u5757\u3002",
    polish: "\u8BF7\u76F4\u63A5\u9010\u884C\u8F93\u51FA\u6574\u7406\u540E\u7684\u7EAF\u6587\u672C\u6B4C\u8BCD\uFF0C\u6BCF\u884C\u4E00\u53E5\uFF1B\u4E0D\u8981\u6DFB\u52A0\u65F6\u95F4\u6233\u3001\u884C\u53F7\u3001\u6BB5\u843D\u6807\u8BB0\uFF08\u5982 [Verse]/[Chorus]\uFF09\u3001\u89E3\u91CA\u8BF4\u660E\u6216 Markdown \u4EE3\u7801\u5757\u3002"
  };
  function getEffectivePrompt(kind, customPrompt) {
    const custom = typeof customPrompt === "string" ? customPrompt.trim() : "";
    if (custom) return custom;
    return Object.prototype.hasOwnProperty.call(DEFAULT_PROMPTS, kind) ? DEFAULT_PROMPTS[kind] : "";
  }
  function getFormatConstraint(kind) {
    return Object.prototype.hasOwnProperty.call(FORMAT_CONSTRAINTS, kind) ? FORMAT_CONSTRAINTS[kind] : "";
  }
  function buildSystemPrompt(kind, customPrompt) {
    const editable = getEffectivePrompt(kind, customPrompt);
    const constraint = getFormatConstraint(kind);
    if (!constraint) return editable;
    if (!editable) return constraint;
    return `${editable}

\u3010\u8F93\u51FA\u683C\u5F0F\u7EA6\u675F\uFF08\u5FC5\u987B\u4E25\u683C\u9075\u5B88\uFF09\u3011
${constraint}`;
  }
  function formatIndexedLyricsInput(indexedLines, songMeta = {}) {
    const headerParts = [];
    if (songMeta && songMeta.title) headerParts.push(`\u6B4C\u66F2\uFF1A${songMeta.title}`);
    if (songMeta && songMeta.artist) headerParts.push(`\u6B4C\u624B\uFF1A${songMeta.artist}`);
    const linesText = indexedLines.map((item) => `[${item.promptIndex}] ${item.text}`).join("\n");
    if (headerParts.length > 0) {
      return `${headerParts.join(" | ")}

\u8BF7\u5904\u7406\u4EE5\u4E0B\u5171 ${indexedLines.length} \u53E5\u6B4C\u8BCD\uFF1A
${linesText}`;
    }
    return `\u8BF7\u5904\u7406\u4EE5\u4E0B\u5171 ${indexedLines.length} \u53E5\u6B4C\u8BCD\uFF1A
${linesText}`;
  }
  function buildGenerateUserPrompt(songMeta = {}) {
    const parts = [];
    if (songMeta && songMeta.title) parts.push(`\u6B4C\u540D\uFF1A${songMeta.title}`);
    if (songMeta && songMeta.artist) parts.push(`\u6B4C\u624B\uFF1A${songMeta.artist}`);
    if (songMeta && songMeta.album) parts.push(`\u4E13\u8F91\uFF1A${songMeta.album}`);
    const metaLine = parts.length > 0 ? `\u53C2\u8003\u66F2\u76EE\u4FE1\u606F\uFF08${parts.join("\uFF0C")}\uFF09\u3002
` : "";
    return `${metaLine}\u8BF7\u6839\u636E\u9644\u5E26\u7684\u5B8C\u6574\u97F3\u9891\uFF0C\u51C6\u786E\u542C\u5199\u5E76\u8F93\u51FA\u5B8C\u6574\u6B4C\u8BCD\u3002`;
  }
  function buildPolishUserPrompt(plainLines, songMeta = {}) {
    const parts = [];
    if (songMeta && songMeta.title) parts.push(`\u6B4C\u540D\uFF1A${songMeta.title}`);
    if (songMeta && songMeta.artist) parts.push(`\u6B4C\u624B\uFF1A${songMeta.artist}`);
    if (songMeta && songMeta.album) parts.push(`\u4E13\u8F91\uFF1A${songMeta.album}`);
    const metaLine = parts.length > 0 ? `\u53C2\u8003\u66F2\u76EE\u4FE1\u606F\uFF08${parts.join("\uFF0C")}\uFF09\u3002

` : "";
    const body = Array.isArray(plainLines) ? plainLines.join("\n") : String(plainLines || "");
    return `${metaLine}\u4EE5\u4E0B\u662F\u672C\u5730 ASR \u8BC6\u522B\u51FA\u7684\u539F\u59CB\u6B4C\u8BCD\u8349\u7A3F\uFF0C\u8BF7\u6309\u6F14\u5531\u8282\u594F\u6574\u7406\u5206\u884C\u5E76\u4FEE\u6B63\u660E\u663E\u540C\u97F3\u9519\u5B57\uFF1A
${body}`;
  }

  // src/llm/translator.js
  var DEFAULT_META_LINE_RE = /^\s*(作词|作曲|编曲|词|曲|演唱|歌手|制作人|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|出品|发行|监制|统筹|企划|文案|封面|OP|SP|Lyricist|Composer|Arranger|Producer)\s*[:：]/i;
  var JSON_CREDIT_LINE_RE = /^\s*\{"t":\d+,"c":\[/i;
  function isLoopbackBaseUrl(baseUrl) {
    try {
      const parsed = new URL(String(baseUrl || "").trim());
      const host = parsed.hostname.toLowerCase();
      return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
    } catch {
      return false;
    }
  }
  function isEndpointReady(endpoint) {
    if (!endpoint || typeof endpoint !== "object") return false;
    const baseUrl = typeof endpoint.baseUrl === "string" ? endpoint.baseUrl.trim() : "";
    const model = typeof endpoint.model === "string" ? endpoint.model.trim() : "";
    if (!baseUrl || !model) return false;
    const apiKey = typeof endpoint.apiKey === "string" ? endpoint.apiKey.trim() : "";
    if (apiKey) return true;
    return isLoopbackBaseUrl(baseUrl);
  }
  function notifyState(stateStore2, patch) {
    if (!stateStore2) return;
    try {
      if (typeof stateStore2.update === "function") {
        stateStore2.update(patch);
      } else if (typeof stateStore2.patch === "function") {
        stateStore2.patch(patch);
      } else if (typeof stateStore2.setState === "function") {
        stateStore2.setState(patch);
      } else if (typeof stateStore2.setTaskState === "function") {
        if (patch.translateState) stateStore2.setTaskState("translate", patch.translateState);
        if (patch.romanizeState) stateStore2.setTaskState("romanize", patch.romanizeState);
        if (typeof patch.hint === "string" && typeof stateStore2.setHint === "function") {
          stateStore2.setHint(patch.hint);
        }
        if (typeof patch.error === "string" && typeof stateStore2.setError === "function") {
          stateStore2.setError(patch.error);
        }
      }
    } catch {
    }
  }
  async function updateCacheBranchSafe(cache, songId, mutator) {
    if (!cache) return null;
    const fn = cache.updateSongCacheBranch || cache.updateBranch;
    if (typeof fn !== "function") return null;
    return fn(songId, mutator);
  }
  function fallbackIsBlankOrInterlude(line) {
    const text = String(line && (line.originalLyric || line.text) || "").trim();
    if (!text) return true;
    if (line && line.isInterlude) return true;
    if (/^([♪♫~～·•\-_.…\s]+|interlude|music|instrumental)$/i.test(text)) return true;
    return false;
  }
  function fallbackHasOfficialField(lines, fieldName, parser) {
    if (!Array.isArray(lines) || lines.length === 0) return false;
    const isBlank = parser && typeof parser.isBlankOrInterludeLine === "function" ? parser.isBlankOrInterludeLine : fallbackIsBlankOrInterlude;
    const metaRe = parser && parser.META_LINE_RE || DEFAULT_META_LINE_RE;
    let eligible = 0;
    let filled = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const orig = String(line.originalLyric || line.text || "").trim();
      if (isBlank(line) || metaRe.test(orig) || JSON_CREDIT_LINE_RE.test(orig)) continue;
      eligible += 1;
      const val = String(line[fieldName] || "").trim();
      if (val) filled += 1;
    }
    if (eligible === 0) return false;
    return filled >= 2 || filled / eligible >= 0.3;
  }
  function computeSafeLrcHash(lyrics, isUnsynced, parser) {
    if (parser && typeof parser.computeLrcHash === "function") {
      return parser.computeLrcHash(lyrics, Boolean(isUnsynced));
    }
    const sig = (Array.isArray(lyrics) ? lyrics : []).map((l) => `${isUnsynced ? "U" : l && l.time || 0}:${l && (l.originalLyric || l.text) || ""}`).join("\n");
    let h = 2166136261;
    for (let i = 0; i < sig.length; i++) {
      h ^= sig.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  function buildIndexedLines(lyrics, parser) {
    const isBlank = parser && typeof parser.isBlankOrInterludeLine === "function" ? parser.isBlankOrInterludeLine : fallbackIsBlankOrInterlude;
    const metaRe = parser && parser.META_LINE_RE || DEFAULT_META_LINE_RE;
    const result = [];
    for (let i = 0; i < lyrics.length; i++) {
      const line = lyrics[i];
      if (!line) continue;
      const orig = String(line.originalLyric || line.text || "").trim();
      if (!orig) continue;
      if (isBlank(line)) continue;
      if (metaRe.test(orig) || JSON_CREDIT_LINE_RE.test(orig)) continue;
      result.push({
        promptIndex: result.length,
        lineIndex: i,
        text: orig
      });
    }
    return result;
  }
  function createTranslator({
    getConfig: getConfig2,
    cache,
    sink: sink2,
    nativeBridge,
    parser,
    stateStore: stateStore2,
    transport
  }) {
    const activeControllers = /* @__PURE__ */ new Map();
    function registerController(songId, controller) {
      const key = String(songId || "");
      let set = activeControllers.get(key);
      if (!set) {
        set = /* @__PURE__ */ new Set();
        activeControllers.set(key, set);
      }
      set.add(controller);
    }
    function unregisterController(songId, controller) {
      const key = String(songId || "");
      const set = activeControllers.get(key);
      if (!set) return;
      set.delete(controller);
      if (set.size === 0) {
        activeControllers.delete(key);
      }
    }
    function cancelSong(songId) {
      const key = String(songId || "");
      const set = activeControllers.get(key);
      if (set) {
        const list = Array.from(set);
        activeControllers.delete(key);
        for (let i = 0; i < list.length; i++) {
          try {
            list[i].abort();
          } catch {
          }
        }
      }
      notifyState(stateStore2, {
        songId: key,
        translateState: "idle",
        romanizeState: "idle"
      });
    }
    async function resolveOptionalAudioSource(songId, cfg) {
      let resolved = null;
      try {
        if (nativeBridge && typeof nativeBridge.resolveAudioSource === "function") {
          resolved = await nativeBridge.resolveAudioSource(songId);
        }
      } catch {
        resolved = null;
      }
      let ncmCacheDir = "";
      try {
        if (nativeBridge && typeof nativeBridge.getNcmAudioCacheDir === "function") {
          ncmCacheDir = nativeBridge.getNcmAudioCacheDir() || "";
        } else if (nativeBridge && typeof nativeBridge.getPaths === "function") {
          const p = nativeBridge.getPaths();
          ncmCacheDir = p && p.ncmAudioCacheDir || "";
        }
      } catch {
        ncmCacheDir = "";
      }
      const audioPath = resolved && resolved.audioPath ? String(resolved.audioPath) : "";
      if (!audioPath && !ncmCacheDir) {
        return null;
      }
      return {
        songId: String(songId),
        audioPath,
        cacheDir: ncmCacheDir,
        targetSampleRate: cfg && cfg.generate && cfg.generate.audioSampleRate || 16e3,
        bitrateKbps: cfg && cfg.generate && cfg.generate.audioBitrateKbps || 40,
        maxDurationSec: 600,
        useVocalSep: false
      };
    }
    async function executeSingleStream({
      songId,
      kind,
      endpoint,
      customPrompt,
      indexedLines,
      songMeta,
      cfg,
      allowAudio,
      audioSource
    }) {
      const controller = new AbortController();
      registerController(songId, controller);
      const granularity = cfg && cfg.general && cfg.general.streamGranularity || cfg && cfg.translate && cfg.translate.streamGranularity || "line";
      const systemPrompt = buildSystemPrompt(kind, customPrompt);
      const userPrompt = formatIndexedLyricsInput(indexedLines, songMeta);
      const translatedLines = {};
      const romanizedLines = {};
      let audioFallbackHint = "";
      const runAttempt = async (withAudioNow) => {
        const attemptTranslated = {};
        const attemptRomanized = {};
        const streamParser = createTaggedStreamParser({
          songId,
          totalLines: indexedLines.length,
          onDelta: (delta) => {
            if (!delta) return;
            if (delta.kind === "char" || delta.kind === "line") {
              const entry = indexedLines[delta.lineIndex];
              if (!entry) return;
              const realIndex = entry.lineIndex;
              if (delta.kind === "line") {
                if (delta.field === "romanLyric") {
                  attemptRomanized[String(realIndex)] = delta.text;
                } else {
                  attemptTranslated[String(realIndex)] = delta.text;
                }
              }
              if (sink2 && typeof sink2.pushStreamDelta === "function") {
                sink2.pushStreamDelta(
                  Object.assign({}, delta, { lineIndex: realIndex }),
                  { granularity }
                );
              }
            } else if (sink2 && typeof sink2.pushStreamDelta === "function") {
              sink2.pushStreamDelta(delta, { granularity });
            }
          }
        });
        try {
          await streamLlmRequest({
            endpoint,
            systemPrompt,
            userPrompt,
            withAudio: withAudioNow,
            audioSource: withAudioNow ? audioSource : null,
            proxy: cfg.proxy,
            signal: controller.signal,
            nativeBridge,
            transport,
            onTextDelta: (textChunk) => {
              streamParser.push(textChunk);
            }
          });
          streamParser.finish();
          Object.assign(translatedLines, attemptTranslated);
          Object.assign(romanizedLines, attemptRomanized);
        } catch (err) {
          if (err && err.isCancelled) {
            throw err;
          }
          streamParser.fail(err && err.message ? err.message : "\u8BF7\u6C42\u5931\u8D25");
          throw err;
        }
      };
      try {
        const tryAudio = Boolean(allowAudio && audioSource);
        try {
          await runAttempt(tryAudio);
        } catch (err) {
          if (err && err.isCancelled) {
            throw err;
          }
          const shouldFallback = tryAudio && (err.audioUnsupported || err.errorCode === "AUDIO_NOT_FOUND");
          if (!shouldFallback) {
            throw err;
          }
          audioFallbackHint = "\u6A21\u578B\u4E0D\u652F\u6301\u97F3\u9891\u8F93\u5165\uFF0C\u5DF2\u81EA\u52A8\u56DE\u9000\u7EAF\u6587\u672C\u7FFB\u8BD1";
          notifyState(stateStore2, {
            songId: String(songId),
            hint: audioFallbackHint
          });
          await runAttempt(false);
        }
        return {
          translatedLines,
          romanizedLines,
          hint: audioFallbackHint,
          provider: `${endpoint.protocol || "openai-chat"}:${endpoint.model || ""}`
        };
      } finally {
        unregisterController(songId, controller);
      }
    }
    async function translateTrack({
      songId,
      detail = null,
      force = false,
      needTranslate,
      needRomanize
    } = {}) {
      const cfg = typeof getConfig2 === "function" ? getConfig2() : {};
      const tCfg = cfg.translate || {};
      const resolvedSongId = String(
        songId || (nativeBridge && typeof nativeBridge.getPlayingSongId === "function" ? nativeBridge.getPlayingSongId() : "") || ""
      );
      if (!resolvedSongId) {
        return { ok: false, skipped: true, reason: "no_song_id" };
      }
      const activeDetail = detail || (typeof window !== "undefined" ? window.currentLyrics : null);
      const lyrics = activeDetail && Array.isArray(activeDetail.lyrics) ? activeDetail.lyrics : [];
      if (lyrics.length === 0) {
        return { ok: false, skipped: true, reason: "empty_lyrics" };
      }
      const isUnsynced = Boolean(activeDetail && activeDetail.unsynced);
      const indexedLines = buildIndexedLines(lyrics, parser);
      if (indexedLines.length === 0) {
        return { ok: true, skipped: true, reason: "no_eligible_lines" };
      }
      let wantTranslate = typeof needTranslate === "boolean" ? needTranslate : force ? true : Boolean(tCfg.autoTranslate);
      let wantRomanize = typeof needRomanize === "boolean" ? needRomanize : force ? false : Boolean(tCfg.autoRomanize);
      if (!force) {
        const threshold = typeof tCfg.foreignLineThreshold === "number" && tCfg.foreignLineThreshold >= 1 ? tCfg.foreignLineThreshold : 2;
        if (parser && typeof parser.detectForeignLyrics === "function") {
          const verdict = parser.detectForeignLyrics(lyrics, { threshold });
          if (verdict && verdict.isPureMusic) {
            return { ok: true, skipped: true, reason: "pure_music" };
          }
          if (!verdict || !verdict.isForeign) {
            return { ok: true, skipped: true, reason: "not_foreign" };
          }
        }
        if (wantTranslate) {
          const hasOffT = parser && typeof parser.hasOfficialTranslation === "function" ? parser.hasOfficialTranslation(lyrics) : fallbackHasOfficialField(lyrics, "translatedLyric", parser);
          if (hasOffT) wantTranslate = false;
        }
        if (wantRomanize) {
          const hasOffR = parser && typeof parser.hasOfficialRomanization === "function" ? parser.hasOfficialRomanization(lyrics) : fallbackHasOfficialField(lyrics, "romanLyric", parser);
          if (hasOffR) wantRomanize = false;
        }
      }
      if (!wantTranslate && !wantRomanize) {
        return { ok: true, skipped: true, reason: "already_present" };
      }
      const tEndpoint = tCfg.endpoint || {};
      const rEndpoint = tCfg.romanizeIndependent ? tCfg.romanizeEndpoint || {} : tEndpoint;
      if (wantTranslate && !isEndpointReady(tEndpoint)) {
        if (force) {
          notifyState(stateStore2, {
            songId: resolvedSongId,
            translateState: "error",
            error: "\u7FFB\u8BD1\u6A21\u578B\u7AEF\u70B9\u672A\u914D\u7F6E\u5B8C\u6574\uFF08\u9700\u8981 Base URL\u3001\u6A21\u578B\u540D\u53CA API Key\uFF09"
          });
        }
        wantTranslate = false;
      }
      if (wantRomanize && !isEndpointReady(rEndpoint)) {
        if (force) {
          notifyState(stateStore2, {
            songId: resolvedSongId,
            romanizeState: "error",
            error: "\u97F3\u8BD1\u6A21\u578B\u7AEF\u70B9\u672A\u914D\u7F6E\u5B8C\u6574\uFF08\u9700\u8981 Base URL\u3001\u6A21\u578B\u540D\u53CA API Key\uFF09"
          });
        }
        wantRomanize = false;
      }
      if (!wantTranslate && !wantRomanize) {
        return { ok: false, skipped: !force, reason: "endpoint_not_ready" };
      }
      const songMeta = nativeBridge && typeof nativeBridge.getPlayingSongMeta === "function" ? nativeBridge.getPlayingSongMeta() || {} : {};
      const lrcHash = computeSafeLrcHash(lyrics, isUnsynced, parser);
      const allowAudio = Boolean(tCfg.attachAudio);
      const audioSource = allowAudio ? await resolveOptionalAudioSource(resolvedSongId, cfg) : null;
      const isCombined = wantTranslate && wantRomanize && !tCfg.romanizeIndependent;
      notifyState(stateStore2, {
        songId: resolvedSongId,
        translateState: wantTranslate ? "running" : void 0,
        romanizeState: wantRomanize ? "running" : void 0,
        error: ""
      });
      try {
        let translatedResult = null;
        let romanizedResult = null;
        let lastHint = "";
        if (isCombined) {
          const res = await executeSingleStream({
            songId: resolvedSongId,
            kind: "combined",
            endpoint: tEndpoint,
            customPrompt: tCfg.combinedPrompt,
            indexedLines,
            songMeta,
            cfg,
            allowAudio,
            audioSource
          });
          translatedResult = { lines: res.translatedLines, provider: res.provider };
          romanizedResult = { lines: res.romanizedLines, provider: res.provider };
          lastHint = res.hint || "";
        } else {
          const jobs = [];
          if (wantTranslate) {
            jobs.push(
              executeSingleStream({
                songId: resolvedSongId,
                kind: "translate",
                endpoint: tEndpoint,
                customPrompt: tCfg.translatePrompt,
                indexedLines,
                songMeta,
                cfg,
                allowAudio,
                audioSource
              }).then((res) => {
                translatedResult = { lines: res.translatedLines, provider: res.provider };
                if (res.hint) lastHint = res.hint;
              })
            );
          }
          if (wantRomanize) {
            jobs.push(
              executeSingleStream({
                songId: resolvedSongId,
                kind: "romanize",
                endpoint: rEndpoint,
                customPrompt: tCfg.romanizePrompt,
                indexedLines,
                songMeta,
                cfg,
                allowAudio,
                audioSource
              }).then((res) => {
                romanizedResult = { lines: res.romanizedLines, provider: res.provider };
                if (res.hint) lastHint = res.hint;
              })
            );
          }
          await Promise.all(jobs);
        }
        const now = Date.now();
        await updateCacheBranchSafe(cache, resolvedSongId, (doc) => {
          const next = doc || { v: 2, songId: resolvedSongId };
          if (translatedResult && Object.keys(translatedResult.lines).length > 0) {
            next.translated = {
              lrcHash,
              provider: translatedResult.provider,
              lines: translatedResult.lines,
              savedAt: now
            };
          }
          if (romanizedResult && Object.keys(romanizedResult.lines).length > 0) {
            next.romanized = {
              lrcHash,
              provider: romanizedResult.provider,
              lines: romanizedResult.lines,
              savedAt: now
            };
          }
          next.updatedAt = now;
          return next;
        });
        notifyState(stateStore2, {
          songId: resolvedSongId,
          translateState: wantTranslate ? "done" : void 0,
          romanizeState: wantRomanize ? "done" : void 0,
          hint: lastHint,
          error: ""
        });
        return {
          ok: true,
          songId: resolvedSongId,
          combined: isCombined,
          translatedCount: translatedResult ? Object.keys(translatedResult.lines).length : 0,
          romanizedCount: romanizedResult ? Object.keys(romanizedResult.lines).length : 0,
          hint: lastHint
        };
      } catch (err) {
        if (err && err.isCancelled) {
          notifyState(stateStore2, {
            songId: resolvedSongId,
            translateState: wantTranslate ? "idle" : void 0,
            romanizeState: wantRomanize ? "idle" : void 0
          });
          return { ok: false, cancelled: true, songId: resolvedSongId };
        }
        const msg = err && err.message ? err.message : "\u7FFB\u8BD1/\u97F3\u8BD1\u8BF7\u6C42\u5931\u8D25";
        notifyState(stateStore2, {
          songId: resolvedSongId,
          translateState: wantTranslate ? "error" : void 0,
          romanizeState: wantRomanize ? "error" : void 0,
          error: msg
        });
        return { ok: false, error: msg, songId: resolvedSongId };
      }
    }
    return {
      translateTrack,
      cancelSong,
      isEndpointReady
    };
  }

  // src/local_asr/line-splitter.js
  var CJK_CHAR_RE3 = /[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/;
  var WORD_CHAR_RE = /[A-Za-z0-9\u0400-\u04FF'-]/;
  var CLOSING_BRACKET_RE = /^["'”’」』】）)》〉]+/;
  var LEADING_TRIM_PUNCT_RE = /^[\s，,。、；;：:·•\-—]+/;
  var TRAILING_SOFT_PUNCT_RE = /[\s，,。、；;：:]+$/;
  var STRONG_TERMINATORS = /* @__PURE__ */ new Set(["\u3002", "\uFF01", "\uFF1F", "\uFF1B", "!", "?", ";"]);
  var SECONDARY_BREAK_RE = /(——|……|…|[，,、：:])/g;
  var CJK_CLAUSE_STARTERS = [
    "\u4F46\u662F",
    "\u4F46\u7CFB",
    "\u6240\u4EE5",
    "\u56E0\u4E3A",
    "\u5982\u679C",
    "\u5C31\u7B97",
    "\u7136\u540E",
    "\u800C\u4E14",
    "\u4E0D\u8FC7",
    "\u5176\u5B9E",
    "\u6216\u8005",
    "\u65E0\u8BBA",
    "\u6BCF\u5F53",
    "\u4E8E\u662F",
    "\u53EA\u662F",
    "\u4E0D\u5982",
    "\u54EA\u6015",
    "\u5373\u4F7F",
    "\u8D77\u7801",
    "\u65E2\u7136",
    "\u539F\u6765",
    "\u53EF\u662F",
    "\u5374",
    "\u800C"
  ];
  function measureLyricUnits(text) {
    const s = String(text || "");
    let units = 0;
    let inWord = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (CJK_CHAR_RE3.test(ch)) {
        units += 1;
        inWord = false;
      } else if (WORD_CHAR_RE.test(ch)) {
        if (!inWord) {
          units += 1.8;
          inWord = true;
        }
      } else {
        inWord = false;
      }
    }
    return units;
  }
  function cleanLyricLine(text) {
    let s = String(text || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
    s = s.replace(LEADING_TRIM_PUNCT_RE, "").trim();
    s = s.replace(TRAILING_SOFT_PUNCT_RE, "").trim();
    if (s.endsWith(".") && !s.endsWith("...") && !/(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs)\.$/i.test(s)) {
      s = s.slice(0, -1).trim();
    }
    return s;
  }
  function isDecimalOrAbbrevDot(str, idx) {
    const prev = idx > 0 ? str[idx - 1] : "";
    const next = idx + 1 < str.length ? str[idx + 1] : "";
    if (/[0-9]/.test(prev) && /[0-9]/.test(next)) return true;
    if (prev === "." || next === ".") return true;
    const before = str.slice(Math.max(0, idx - 4), idx);
    if (/(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|[A-Z])$/i.test(before)) return true;
    if (/[A-Za-z]/.test(next)) return true;
    return false;
  }
  function splitByStrongPunctuation(raw) {
    const s = String(raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
    if (!s) return [];
    const parts = [];
    let start = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "\n") {
        const piece2 = s.slice(start, i).trim();
        if (piece2) parts.push(piece2);
        start = i + 1;
        continue;
      }
      const isStrong = STRONG_TERMINATORS.has(ch) || ch === "." && !isDecimalOrAbbrevDot(s, i);
      if (!isStrong) continue;
      let end = i + 1;
      while (end < s.length && (STRONG_TERMINATORS.has(s[end]) || s[end] === ".")) {
        end++;
      }
      const rest = s.slice(end);
      const closeMatch = rest.match(CLOSING_BRACKET_RE);
      if (closeMatch) {
        end += closeMatch[0].length;
      }
      const piece = s.slice(start, end).trim();
      if (piece) parts.push(piece);
      i = end - 1;
      start = end;
    }
    if (start < s.length) {
      const tail = s.slice(start).trim();
      if (tail) parts.push(tail);
    }
    const merged = [];
    for (let i = 0; i < parts.length; i++) {
      const cleaned = cleanLyricLine(parts[i]);
      if (!cleaned) continue;
      if (merged.length > 0 && measureLyricUnits(cleaned) <= 1) {
        merged[merged.length - 1] = `${merged[merged.length - 1]}${cleaned}`;
      } else {
        merged.push(cleaned);
      }
    }
    return merged;
  }
  function findBalancedSecondarySplit(piece, minUnits) {
    const totalUnits = measureLyricUnits(piece);
    const candidates = [];
    SECONDARY_BREAK_RE.lastIndex = 0;
    let m;
    while ((m = SECONDARY_BREAK_RE.exec(piece)) !== null) {
      const cutStart = m.index;
      const cutEnd = m.index + m[0].length;
      const left = cleanLyricLine(piece.slice(0, cutStart));
      const right = cleanLyricLine(piece.slice(cutEnd));
      if (!left || !right) continue;
      const lu = measureLyricUnits(left);
      const ru = measureLyricUnits(right);
      if (lu < minUnits || ru < minUnits) continue;
      const balance = Math.abs(lu - totalUnits / 2);
      candidates.push({ left, right, balance });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.balance - b.balance);
    return [candidates[0].left, candidates[0].right];
  }
  function findUnpunctuatedFallbackSplit(piece, minUnits) {
    const totalUnits = measureLyricUnits(piece);
    const spaceIndices = [];
    for (let i = 1; i < piece.length - 1; i++) {
      if (piece[i] === " ") spaceIndices.push(i);
    }
    if (spaceIndices.length >= 3) {
      let best = null;
      for (let i = 0; i < spaceIndices.length; i++) {
        const idx = spaceIndices[i];
        const left2 = cleanLyricLine(piece.slice(0, idx));
        const right2 = cleanLyricLine(piece.slice(idx + 1));
        if (!left2 || !right2) continue;
        const lu = measureLyricUnits(left2);
        const ru = measureLyricUnits(right2);
        if (lu < minUnits || ru < minUnits) continue;
        const balance = Math.abs(lu - totalUnits / 2);
        if (!best || balance < best.balance) {
          best = { left: left2, right: right2, balance };
        }
      }
      if (best) return [best.left, best.right];
    }
    const minCharPos = Math.max(4, Math.floor(piece.length * 0.25));
    const maxCharPos = Math.min(piece.length - 4, Math.ceil(piece.length * 0.75));
    if (minCharPos < maxCharPos) {
      let bestMarker = null;
      for (let k = 0; k < CJK_CLAUSE_STARTERS.length; k++) {
        const marker = CJK_CLAUSE_STARTERS[k];
        let from = minCharPos;
        while (from < maxCharPos) {
          const pos = piece.indexOf(marker, from);
          if (pos < 0 || pos > maxCharPos) break;
          const left2 = cleanLyricLine(piece.slice(0, pos));
          const right2 = cleanLyricLine(piece.slice(pos));
          const lu = measureLyricUnits(left2);
          const ru = measureLyricUnits(right2);
          if (lu >= minUnits && ru >= minUnits) {
            const bonus = marker.length >= 2 ? -2 : 0;
            const score = Math.abs(lu - totalUnits / 2) + bonus;
            if (!bestMarker || score < bestMarker.score) {
              bestMarker = { left: left2, right: right2, score };
            }
          }
          from = pos + 1;
        }
      }
      if (bestMarker) return [bestMarker.left, bestMarker.right];
    }
    const mid = Math.floor(piece.length / 2);
    let cut = mid;
    while (cut < piece.length - 2 && WORD_CHAR_RE.test(piece[cut]) && WORD_CHAR_RE.test(piece[cut - 1])) {
      cut++;
    }
    const left = cleanLyricLine(piece.slice(0, cut));
    const right = cleanLyricLine(piece.slice(cut));
    if (left && right && measureLyricUnits(left) >= minUnits && measureLyricUnits(right) >= minUnits) {
      return [left, right];
    }
    return null;
  }
  function splitLongPieceRecursive(piece, opts, depth = 0) {
    const cleaned = cleanLyricLine(piece);
    if (!cleaned) return [];
    if (depth >= 5) return [cleaned];
    const units = measureLyricUnits(cleaned);
    if (units <= opts.maxUnits) return [cleaned];
    const secSplit = findBalancedSecondarySplit(cleaned, opts.minUnits);
    if (secSplit) {
      return [
        ...splitLongPieceRecursive(secSplit[0], opts, depth + 1),
        ...splitLongPieceRecursive(secSplit[1], opts, depth + 1)
      ];
    }
    if (units > opts.hardMaxUnits) {
      const fbSplit = findUnpunctuatedFallbackSplit(cleaned, opts.minUnits);
      if (fbSplit) {
        return [
          ...splitLongPieceRecursive(fbSplit[0], opts, depth + 1),
          ...splitLongPieceRecursive(fbSplit[1], opts, depth + 1)
        ];
      }
    }
    return [cleaned];
  }
  function splitSentenceText(text, options = {}) {
    const opts = {
      maxUnits: Number(options.maxUnits) > 0 ? Number(options.maxUnits) : 18,
      hardMaxUnits: Number(options.hardMaxUnits) > 0 ? Number(options.hardMaxUnits) : 24,
      minUnits: Number(options.minUnits) > 0 ? Number(options.minUnits) : 5
    };
    const strongPieces = splitByStrongPunctuation(text);
    const out = [];
    for (let i = 0; i < strongPieces.length; i++) {
      const sub = splitLongPieceRecursive(strongPieces[i], opts, 0);
      for (let j = 0; j < sub.length; j++) {
        if (sub[j]) out.push(sub[j]);
      }
    }
    return out;
  }
  function splitAsrLine(lineObj, options = {}) {
    if (!lineObj || typeof lineObj !== "object") return [];
    const rawText = String(lineObj.text || "").trim();
    if (!rawText) return [];
    const startMs = Math.max(0, Math.round(Number(lineObj.startMs) || 0));
    const endMs = Math.max(startMs, Math.round(Number(lineObj.endMs) || startMs));
    const pieces = splitSentenceText(rawText, options);
    if (pieces.length === 0) return [];
    if (pieces.length === 1) {
      return [{ startMs, endMs, text: pieces[0] }];
    }
    const weights = pieces.map((p) => Math.max(1, measureLyricUnits(p)));
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    const span = endMs - startMs;
    const result = [];
    let accWeight = 0;
    for (let i = 0; i < pieces.length; i++) {
      const subStart = i === 0 ? startMs : startMs + Math.round(span * accWeight / totalWeight);
      accWeight += weights[i];
      const subEnd = i === pieces.length - 1 ? endMs : Math.max(subStart, startMs + Math.round(span * accWeight / totalWeight));
      result.push({
        startMs: subStart,
        endMs: subEnd,
        text: pieces[i]
      });
    }
    return result;
  }
  function splitAsrLines(rawLines, options = {}) {
    if (!Array.isArray(rawLines) || rawLines.length === 0) return [];
    const out = [];
    for (let i = 0; i < rawLines.length; i++) {
      const subs = splitAsrLine(rawLines[i], options);
      for (let j = 0; j < subs.length; j++) {
        out.push({
          index: out.length,
          startMs: subs[j].startMs,
          endMs: subs[j].endMs,
          text: subs[j].text
        });
      }
    }
    return out;
  }

  // src/llm/cloud-asr.js
  var LOOPBACK_HOST_RE = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1)$/i;
  var CLOUD_ASR_PROTOCOLS = ["openai-audio", "deepgram", "elevenlabs"];
  var CLOUD_ASR_DEFAULTS = {
    "openai-audio": {
      baseUrl: "https://api.openai.com/v1",
      model: "whisper-1"
    },
    deepgram: {
      baseUrl: "https://api.deepgram.com",
      model: "nova-3"
    },
    elevenlabs: {
      baseUrl: "https://api.elevenlabs.io",
      model: "scribe_v1"
    }
  };
  function trimTrailingSlash5(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }
  function isLoopbackUrl(baseUrl) {
    try {
      const u = new URL(String(baseUrl || "").trim());
      return LOOPBACK_HOST_RE.test(u.hostname || "");
    } catch {
      return false;
    }
  }
  function isCloudAsrEndpointReady(endpoint) {
    if (!endpoint || typeof endpoint !== "object") return false;
    const baseUrl = String(endpoint.baseUrl || "").trim();
    const model = String(endpoint.model || "").trim();
    const apiKey = String(endpoint.apiKey || "").trim();
    if (!baseUrl || !model) return false;
    if (!apiKey && !isLoopbackUrl(baseUrl)) return false;
    return true;
  }
  function normalizeCloudAsrUrl(protocol, baseUrl, queryParams = null) {
    const trimmed = trimTrailingSlash5(baseUrl);
    if (!trimmed) return "";
    let url = trimmed;
    if (protocol === "deepgram") {
      if (!/\/listen(\?.*)?$/i.test(trimmed)) {
        url = /\/v\d+$/i.test(trimmed) ? `${trimmed}/listen` : `${trimmed}/v1/listen`;
      }
    } else if (protocol === "elevenlabs") {
      if (!/\/speech-to-text(\?.*)?$/i.test(trimmed)) {
        url = /\/v\d+$/i.test(trimmed) ? `${trimmed}/speech-to-text` : `${trimmed}/v1/speech-to-text`;
      }
    } else {
      if (!/\/audio\/transcriptions(\?.*)?$/i.test(trimmed)) {
        url = `${trimmed}/audio/transcriptions`;
      }
    }
    if (queryParams && typeof queryParams === "object") {
      const pairs = [];
      const keys = Object.keys(queryParams);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = queryParams[k];
        if (v === void 0 || v === null || v === "") continue;
        pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      }
      if (pairs.length > 0) {
        url += (url.includes("?") ? "&" : "?") + pairs.join("&");
      }
    }
    return url;
  }
  function formatRoughLrc(lines) {
    if (!Array.isArray(lines) || lines.length === 0) return "";
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const text = String(line && line.text ? line.text : "").trim();
      if (!text) continue;
      const ms = Math.max(0, Math.round(Number(line.startMs) || 0));
      const min = Math.floor(ms / 6e4);
      const sec = Math.floor(ms % 6e4 / 1e3);
      const cs = Math.floor(ms % 1e3 / 10);
      const tag = `[${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}]`;
      out.push(`${tag}${text}`);
    }
    return out.join("\n");
  }
  function buildAudioPayload(audioSource, overrides) {
    return Object.assign(
      {
        songId: "",
        audioPath: "",
        cacheDir: "",
        targetSampleRate: 16e3,
        bitrateKbps: 40,
        maxDurationSec: 600,
        useVocalSep: false,
        nvsModel: "nvs-m-v1"
      },
      audioSource || {},
      overrides || {}
    );
  }
  function buildCloudAsrRequest({
    endpoint,
    audioSource,
    proxy,
    responseFormatOverride = ""
  }) {
    const ep = endpoint || {};
    const protocol = CLOUD_ASR_PROTOCOLS.includes(ep.protocol) ? ep.protocol : "openai-audio";
    const defaults = CLOUD_ASR_DEFAULTS[protocol];
    const baseUrl = String(ep.baseUrl || defaults.baseUrl).trim();
    const model = String(ep.model || defaults.model).trim();
    const apiKey = String(ep.apiKey || "").trim();
    const language = String(ep.language || "").trim();
    const hasExplicitLang = Boolean(language && language.toLowerCase() !== "auto");
    const prompt = String(ep.prompt || "").trim();
    const headers = { Accept: "application/json" };
    let url = "";
    let audioSpec = null;
    if (protocol === "deepgram") {
      if (apiKey) headers.Authorization = `Token ${apiKey}`;
      const q = {
        model,
        smart_format: "true",
        utterances: "true",
        punctuate: "true"
      };
      if (hasExplicitLang) q.language = language;
      else q.detect_language = "true";
      url = normalizeCloudAsrUrl("deepgram", baseUrl, q);
      audioSpec = buildAudioPayload(audioSource, {
        bodyMode: "binary",
        contentType: "audio/mpeg"
      });
    } else if (protocol === "elevenlabs") {
      if (apiKey) headers["xi-api-key"] = apiKey;
      url = normalizeCloudAsrUrl("elevenlabs", baseUrl);
      const formFields = [
        { name: "model_id", value: model },
        { name: "tag_audio_events", value: "false" }
      ];
      if (hasExplicitLang) {
        formFields.push({ name: "language_code", value: language });
      }
      audioSpec = buildAudioPayload(audioSource, {
        bodyMode: "multipart",
        fileFieldName: "file",
        fileName: "audio.mp3",
        contentType: "audio/mpeg",
        formFields
      });
    } else {
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      url = normalizeCloudAsrUrl("openai-audio", baseUrl);
      const fmt = responseFormatOverride || "verbose_json";
      const formFields = [
        { name: "model", value: model },
        { name: "response_format", value: fmt }
      ];
      if (hasExplicitLang) {
        formFields.push({ name: "language", value: language });
      }
      if (prompt) {
        formFields.push({ name: "prompt", value: prompt });
      }
      audioSpec = buildAudioPayload(audioSource, {
        bodyMode: "multipart",
        fileFieldName: "file",
        fileName: "audio.mp3",
        contentType: "audio/mpeg",
        formFields
      });
    }
    return {
      method: "POST",
      url,
      headers,
      body: "",
      proxy: proxy || { mode: "system", url: "" },
      timeoutMs: { connect: 15e3, send: 6e4, receive: 18e4 },
      audioSource: audioSpec
    };
  }
  function groupElevenLabsWords(words) {
    const segments = [];
    let curTokens = [];
    let segStartMs = 0;
    let segEndMs = 0;
    let prevEndSec = -1;
    const flush = () => {
      const text = curTokens.join("").replace(/\s+/g, " ").trim();
      if (text) {
        segments.push({ startMs: segStartMs, endMs: Math.max(segStartMs, segEndMs), text });
      }
      curTokens = [];
      segStartMs = 0;
      segEndMs = 0;
    };
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!w || typeof w !== "object") continue;
      if (w.type && w.type !== "word" && w.type !== "spacing") continue;
      const text = String(w.text || "");
      if (!text) continue;
      const sSec = Number(w.start);
      const eSec = Number(w.end);
      const hasTimes = Number.isFinite(sSec) && sSec >= 0;
      if (curTokens.length > 0 && hasTimes && prevEndSec >= 0 && sSec - prevEndSec >= 0.65) {
        flush();
      }
      if (curTokens.length === 0 && hasTimes) {
        segStartMs = Math.round(sSec * 1e3);
      }
      curTokens.push(text);
      if (Number.isFinite(eSec) && eSec >= 0) {
        segEndMs = Math.round(eSec * 1e3);
        prevEndSec = eSec;
      } else if (hasTimes) {
        segEndMs = Math.round(sSec * 1e3);
        prevEndSec = sSec;
      }
      if (/[。！？!?；;]\s*$/.test(text)) {
        flush();
      }
    }
    flush();
    return segments;
  }
  function parseCloudAsrResponse(protocol, bodyText) {
    const raw = String(bodyText || "").trim();
    if (!raw) {
      return { lines: [], plainLines: [], roughLrc: "", rawText: "" };
    }
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const split = splitAsrLines([{ startMs: 0, endMs: 0, text: raw }]);
      return {
        lines: split,
        plainLines: split.map((l) => l.text),
        roughLrc: formatRoughLrc(split),
        rawText: raw
      };
    }
    const rawSegments = [];
    if (protocol === "deepgram") {
      const utterances = parsed?.results?.utterances;
      if (Array.isArray(utterances) && utterances.length > 0) {
        for (let i = 0; i < utterances.length; i++) {
          const u = utterances[i];
          const text = String(u?.transcript || "").trim();
          if (!text) continue;
          rawSegments.push({
            startMs: Math.max(0, Math.round((Number(u.start) || 0) * 1e3)),
            endMs: Math.max(0, Math.round((Number(u.end) || 0) * 1e3)),
            text
          });
        }
      }
      if (rawSegments.length === 0) {
        const alt = parsed?.results?.channels?.[0]?.alternatives?.[0];
        const paragraphs = alt?.paragraphs?.paragraphs;
        if (Array.isArray(paragraphs)) {
          for (let i = 0; i < paragraphs.length; i++) {
            const sents = paragraphs[i]?.sentences;
            if (!Array.isArray(sents)) continue;
            for (let j = 0; j < sents.length; j++) {
              const s = sents[j];
              const text = String(s?.text || "").trim();
              if (!text) continue;
              rawSegments.push({
                startMs: Math.max(0, Math.round((Number(s.start) || 0) * 1e3)),
                endMs: Math.max(0, Math.round((Number(s.end) || 0) * 1e3)),
                text
              });
            }
          }
        }
        if (rawSegments.length === 0 && alt?.transcript) {
          rawSegments.push({ startMs: 0, endMs: 0, text: String(alt.transcript).trim() });
        }
      }
    } else if (protocol === "elevenlabs") {
      if (Array.isArray(parsed?.words) && parsed.words.length > 0) {
        const grouped = groupElevenLabsWords(parsed.words);
        for (let i = 0; i < grouped.length; i++) {
          rawSegments.push(grouped[i]);
        }
      }
      if (rawSegments.length === 0 && parsed?.text) {
        rawSegments.push({ startMs: 0, endMs: 0, text: String(parsed.text).trim() });
      }
    } else {
      if (Array.isArray(parsed?.segments) && parsed.segments.length > 0) {
        for (let i = 0; i < parsed.segments.length; i++) {
          const seg = parsed.segments[i];
          const text = String(seg?.text || "").trim();
          if (!text) continue;
          rawSegments.push({
            startMs: Math.max(0, Math.round((Number(seg.start) || 0) * 1e3)),
            endMs: Math.max(0, Math.round((Number(seg.end) || 0) * 1e3)),
            text
          });
        }
      } else if (typeof parsed?.text === "string" && parsed.text.trim()) {
        rawSegments.push({ startMs: 0, endMs: 0, text: parsed.text.trim() });
      }
    }
    const lines = splitAsrLines(rawSegments);
    return {
      lines,
      plainLines: lines.map((l) => l.text),
      roughLrc: formatRoughLrc(lines),
      rawText: lines.map((l) => l.text).join("\n")
    };
  }
  function sleepWithSignal2(ms, signal) {
    if (signal && signal.aborted) {
      return Promise.reject(createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true }));
    }
    return new Promise((resolve, reject) => {
      let timer = 0;
      const onAbort = () => {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true }));
      };
      timer = setTimeout(() => {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
    });
  }
  async function executeRawHttp({ reqPayload, signal, nativeBridge, transport, onProgress }) {
    const activeTransport = transport || createNativeTransport(nativeBridge);
    if (signal && signal.aborted) {
      throw createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true });
    }
    const startRes = await activeTransport.httpStart(reqPayload);
    if (!startRes || !startRes.ok || !(startRes.reqId > 0)) {
      throw createLlmError({
        status: 0,
        errorCode: startRes && startRes.errorCode || "HTTP_START_FAILED",
        message: startRes && startRes.error || "\u542F\u52A8\u4E91\u7AEF ASR \u8BF7\u6C42\u5931\u8D25"
      });
    }
    const reqId = startRes.reqId;
    let cancelledByClient = false;
    const triggerCancel = () => {
      if (cancelledByClient) return;
      cancelledByClient = true;
      try {
        Promise.resolve(activeTransport.httpCancel(reqId)).catch(() => {
        });
      } catch {
      }
    };
    if (signal) {
      if (signal.aborted) {
        triggerCancel();
        throw createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true });
      }
      signal.addEventListener("abort", triggerCancel, { once: true });
    }
    let body = "";
    let lastStatus = 0;
    let lastAudioInfo = null;
    let pollDelay = 30;
    try {
      while (true) {
        if (signal && signal.aborted) {
          triggerCancel();
          throw createLlmError({ message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88", isCancelled: true });
        }
        const poll = await activeTransport.httpPoll(reqId);
        if (!poll) {
          throw createLlmError({ status: lastStatus, errorCode: "POLL_EMPTY", message: "\u8F6E\u8BE2\u4E91\u7AEF ASR \u54CD\u5E94\u5931\u8D25" });
        }
        if (typeof poll.status === "number" && poll.status > 0) lastStatus = poll.status;
        if (poll.audioInfo) lastAudioInfo = poll.audioInfo;
        const state = String(poll.state || "");
        if (typeof onProgress === "function") {
          onProgress({ state, status: lastStatus, audioInfo: lastAudioInfo });
        }
        if (Array.isArray(poll.chunks) && poll.chunks.length > 0) {
          for (let i = 0; i < poll.chunks.length; i++) {
            if (typeof poll.chunks[i] === "string") body += poll.chunks[i];
          }
          pollDelay = 25;
        } else {
          pollDelay = Math.min(80, pollDelay + 10);
        }
        if (state === "cancelled") {
          throw createLlmError({ status: lastStatus, isCancelled: true, message: "\u8BF7\u6C42\u5DF2\u53D6\u6D88" });
        }
        if (state === "error") {
          const msg = extractErrorMessage(body, poll.error || `HTTP ${lastStatus || "\u7F51\u7EDC"} \u9519\u8BEF`);
          throw createLlmError({
            status: lastStatus,
            errorCode: poll.errorCode || "HTTP_ERROR",
            bodyText: body,
            message: msg
          });
        }
        if (state === "done") {
          if (lastStatus >= 400 || lastStatus === 0) {
            const msg = extractErrorMessage(body, `\u4E91\u7AEF ASR \u63A5\u53E3\u8FD4\u56DE HTTP ${lastStatus}`);
            throw createLlmError({
              status: lastStatus,
              errorCode: `HTTP_${lastStatus}`,
              bodyText: body,
              message: msg
            });
          }
          return { body, status: lastStatus, audioInfo: lastAudioInfo };
        }
        await sleepWithSignal2(pollDelay, signal);
      }
    } finally {
      if (signal) signal.removeEventListener("abort", triggerCancel);
    }
  }
  async function transcribeCloudAsr({
    endpoint,
    audioSource,
    proxy,
    signal,
    nativeBridge,
    transport,
    onProgress
  }) {
    const protocol = CLOUD_ASR_PROTOCOLS.includes(endpoint?.protocol) ? endpoint.protocol : "openai-audio";
    const firstPayload = buildCloudAsrRequest({ endpoint, audioSource, proxy });
    try {
      const res = await executeRawHttp({
        reqPayload: firstPayload,
        signal,
        nativeBridge,
        transport,
        onProgress
      });
      return Object.assign(
        { protocol, status: res.status, audioInfo: res.audioInfo },
        parseCloudAsrResponse(protocol, res.body)
      );
    } catch (err) {
      if (protocol === "openai-audio" && !err?.isCancelled && (err?.status === 400 || err?.status === 422) && /response_format|verbose_json|unsupported|invalid/i.test(
        `${err.message || ""} ${err.bodyText || ""}`
      )) {
        const fallbackPayload = buildCloudAsrRequest({
          endpoint,
          audioSource,
          proxy,
          responseFormatOverride: "json"
        });
        const res = await executeRawHttp({
          reqPayload: fallbackPayload,
          signal,
          nativeBridge,
          transport,
          onProgress
        });
        return Object.assign(
          { protocol, status: res.status, audioInfo: res.audioInfo },
          parseCloudAsrResponse(protocol, res.body)
        );
      }
      throw err;
    }
  }

  // src/local_asr/index.js
  function normalizeNvsModel(model) {
    const norm = String(model || "").trim().toLowerCase();
    if (norm === "nvs-p-v5" || norm === "nvs_p_v5" || norm === "nvs-p-v1" || norm === "nvs_p_v1") {
      return "nvs-p-v5";
    }
    return "nvs-m-v1";
  }
  function formatRoughLrcTimestamp(ms) {
    const safeMs = Math.max(0, Math.round(Number(ms) || 0));
    const min = String(Math.floor(safeMs / 6e4)).padStart(2, "0");
    const sec = String(Math.floor(safeMs % 6e4 / 1e3)).padStart(2, "0");
    const cs = String(Math.floor(safeMs % 1e3 / 10)).padStart(2, "0");
    return `[${min}:${sec}.${cs}]`;
  }
  function formatRoughLrc2(lines) {
    if (!Array.isArray(lines) || lines.length === 0) return "";
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const item = lines[i];
      if (!item) continue;
      const text = String(item.text || "").trim();
      if (!text) continue;
      out.push(`${formatRoughLrcTimestamp(item.startMs)} ${text}`);
    }
    return out.join("\n");
  }
  function createLocalAsrError(info) {
    const isCancelled = Boolean(info && info.isCancelled);
    const err = new Error(info && info.message ? String(info.message) : "\u672C\u5730 ASR \u8F6C\u5199\u5931\u8D25");
    err.name = isCancelled ? "AbortError" : "LocalAsrError";
    err.errorCode = info && info.errorCode ? String(info.errorCode) : "";
    err.isCancelled = isCancelled;
    err.cancelled = isCancelled;
    return err;
  }
  function callJsonCompat(nativeBridge, apiId, args) {
    if (typeof nativeBridge.nativeCallJson === "function") {
      return nativeBridge.nativeCallJson(apiId, args);
    }
    if (typeof nativeBridge.nativeCall === "function") {
      const raw = nativeBridge.nativeCall(apiId, args);
      if (!raw || typeof raw !== "string") return raw || null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }
    return null;
  }
  function createLocalAsrTransport(nativeBridge) {
    if (!nativeBridge || typeof nativeBridge !== "object") {
      throw createLocalAsrError({
        errorCode: "NATIVE_UNAVAILABLE",
        message: "\u7F3A\u5C11\u6709\u6548\u7684 nativeBridge \u5B9E\u4F8B\uFF0C\u65E0\u6CD5\u542F\u52A8\u672C\u5730\u8BC6\u522B"
      });
    }
    const hasHelper = typeof nativeBridge.localAsrStart === "function" && typeof nativeBridge.localAsrPoll === "function";
    const hasCall = typeof nativeBridge.nativeCallJson === "function" || typeof nativeBridge.nativeCall === "function";
    if (!hasHelper && !hasCall) {
      throw createLocalAsrError({
        errorCode: "NATIVE_UNAVAILABLE",
        message: "\u539F\u751F\u6865\u63A5\u4E0D\u652F\u6301\u672C\u5730 ASR \u8C03\u7528"
      });
    }
    return {
      async start(reqPayload) {
        if (typeof nativeBridge.localAsrStart === "function") {
          return nativeBridge.localAsrStart(reqPayload);
        }
        return callJsonCompat(nativeBridge, "lyricforge.local_asr_start", [
          JSON.stringify(reqPayload)
        ]);
      },
      async poll(jobId) {
        if (typeof nativeBridge.localAsrPoll === "function") {
          return nativeBridge.localAsrPoll(jobId);
        }
        return callJsonCompat(nativeBridge, "lyricforge.local_asr_poll", [jobId]);
      },
      async cancel(jobId) {
        if (typeof nativeBridge.localAsrCancel === "function") {
          return nativeBridge.localAsrCancel(jobId);
        }
        return callJsonCompat(nativeBridge, "lyricforge.local_asr_cancel", [jobId]);
      }
    };
  }
  function normalizeInjectedTransport(transport, nativeBridge) {
    if (transport && typeof transport === "object") {
      const start = transport.start || transport.localAsrStart;
      const poll = transport.poll || transport.localAsrPoll;
      const cancel = transport.cancel || transport.localAsrCancel;
      if (typeof start === "function" && typeof poll === "function") {
        return {
          start: (req) => start.call(transport, req),
          poll: (jobId) => poll.call(transport, jobId),
          cancel: typeof cancel === "function" ? (jobId) => cancel.call(transport, jobId) : async () => ({ ok: true })
        };
      }
    }
    return createLocalAsrTransport(nativeBridge);
  }
  function sleepWithSignal3(ms, signal) {
    if (signal && signal.aborted) {
      return Promise.reject(
        createLocalAsrError({
          errorCode: "CANCELLED",
          message: "\u672C\u5730\u8BC6\u522B\u5DF2\u53D6\u6D88",
          isCancelled: true
        })
      );
    }
    return new Promise((resolve, reject) => {
      let timer = 0;
      const onAbort = () => {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(
          createLocalAsrError({
            errorCode: "CANCELLED",
            message: "\u672C\u5730\u8BC6\u522B\u5DF2\u53D6\u6D88",
            isCancelled: true
          })
        );
      };
      timer = setTimeout(() => {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      if (signal) {
        signal.addEventListener("abort", onAbort, { once: true });
      }
    });
  }
  async function transcribeLocalLyrics({
    songId = "",
    audioPath = "",
    cacheDir = "",
    vocalCacheDir = "",
    asrModel = "sense_voice",
    langHint = "auto",
    useVocalSep = false,
    nvsModel = "nvs-m-v1",
    vadThreshold = 0.45,
    numThreads = 2,
    signal,
    nativeBridge,
    transport,
    onProgress,
    onLine,
    minPollMs = 40,
    maxPollMs = 120
  } = {}) {
    if (signal && signal.aborted) {
      throw createLocalAsrError({
        errorCode: "CANCELLED",
        message: "\u672C\u5730\u8BC6\u522B\u5DF2\u53D6\u6D88",
        isCancelled: true
      });
    }
    const activeTransport = normalizeInjectedTransport(transport, nativeBridge);
    const safeAsrModel = asrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
    const normalizedNvsModel = normalizeNvsModel(nvsModel);
    const safeVadThreshold = Math.min(0.9, Math.max(0.1, Number(vadThreshold) || 0.45));
    const safeThreads = Math.min(4, Math.max(1, Math.round(Number(numThreads) || 2)));
    const reqPayload = {
      songId: String(songId || ""),
      audioPath: String(audioPath || ""),
      cacheDir: String(cacheDir || ""),
      asrModel: safeAsrModel,
      langHint: String(langHint || "auto"),
      useVocalSep: Boolean(useVocalSep),
      nvsModel: normalizedNvsModel,
      vadThreshold: safeVadThreshold,
      numThreads: safeThreads
    };
    if (vocalCacheDir) {
      reqPayload.vocalCacheDir = String(vocalCacheDir);
    }
    const startRes = await activeTransport.start(reqPayload);
    if (!startRes || !startRes.ok || !(startRes.jobId > 0)) {
      throw createLocalAsrError({
        errorCode: startRes && startRes.errorCode || "LOCAL_ASR_START_FAILED",
        message: startRes && startRes.error || "\u542F\u52A8\u672C\u5730 ASR \u4EFB\u52A1\u5931\u8D25"
      });
    }
    const jobId = startRes.jobId;
    let cancelledByClient = false;
    const triggerCancel = () => {
      if (cancelledByClient) return;
      cancelledByClient = true;
      try {
        Promise.resolve(activeTransport.cancel(jobId)).catch(() => {
        });
      } catch {
      }
    };
    if (signal) {
      if (signal.aborted) {
        triggerCancel();
        throw createLocalAsrError({
          errorCode: "CANCELLED",
          message: "\u672C\u5730\u8BC6\u522B\u5DF2\u53D6\u6D88",
          isCancelled: true
        });
      }
      signal.addEventListener("abort", triggerCancel, { once: true });
    }
    const lines = [];
    const seenIndices = /* @__PURE__ */ new Set();
    let pollDelay = Math.max(10, minPollMs);
    const pollMax = Math.max(pollDelay, maxPollMs);
    try {
      while (true) {
        if (signal && signal.aborted) {
          triggerCancel();
          throw createLocalAsrError({
            errorCode: "CANCELLED",
            message: "\u672C\u5730\u8BC6\u522B\u5DF2\u53D6\u6D88",
            isCancelled: true
          });
        }
        const pollRes = await activeTransport.poll(jobId);
        if (signal && signal.aborted) {
          triggerCancel();
          throw createLocalAsrError({
            errorCode: "CANCELLED",
            message: "\u672C\u5730\u8BC6\u522B\u5DF2\u53D6\u6D88",
            isCancelled: true
          });
        }
        if (!pollRes || typeof pollRes !== "object") {
          throw createLocalAsrError({
            errorCode: "POLL_INVALID_RESPONSE",
            message: "\u672C\u5730 ASR \u8F6E\u8BE2\u8FD4\u56DE\u65E0\u6548\u7ED3\u679C"
          });
        }
        if (pollRes.state === "cancelled") {
          throw createLocalAsrError({
            errorCode: pollRes.errorCode || "CANCELLED",
            message: pollRes.error || "\u672C\u5730\u8BC6\u522B\u5DF2\u53D6\u6D88",
            isCancelled: true
          });
        }
        if (pollRes.state === "error" || pollRes.ok === false) {
          throw createLocalAsrError({
            errorCode: pollRes.errorCode || "LOCAL_ASR_ERROR",
            message: pollRes.error || "\u672C\u5730 ASR \u8BC6\u522B\u5931\u8D25"
          });
        }
        let hadNewLines = false;
        const incoming = Array.isArray(pollRes.lines) ? pollRes.lines : [];
        for (let i = 0; i < incoming.length; i++) {
          const rawItem = incoming[i];
          if (!rawItem || typeof rawItem !== "object") continue;
          const text = String(rawItem.text || "").trim();
          if (!text) continue;
          const rawIdx = typeof rawItem.index === "number" ? rawItem.index : seenIndices.size;
          if (seenIndices.has(rawIdx)) continue;
          seenIndices.add(rawIdx);
          const subLines = splitAsrLine({
            startMs: rawItem.startMs,
            endMs: rawItem.endMs,
            text
          });
          for (let j = 0; j < subLines.length; j++) {
            const lineObj = {
              index: lines.length,
              rawIndex: rawIdx,
              subIndex: j,
              startMs: subLines[j].startMs,
              endMs: subLines[j].endMs,
              text: subLines[j].text
            };
            lines.push(lineObj);
            hadNewLines = true;
            if (typeof onLine === "function") {
              onLine(lineObj, lines.length);
            }
          }
        }
        if (typeof onProgress === "function" && pollRes.state) {
          onProgress({
            state: String(pollRes.state),
            stageLabel: String(pollRes.stageLabel || ""),
            nvsDone: Number(pollRes.nvsDone) || 0,
            nvsTotal: Number(pollRes.nvsTotal) || 0,
            segDone: Number(pollRes.segDone) || 0,
            segTotal: Number(pollRes.segTotal) || 0,
            lineCount: lines.length
          });
        }
        if (pollRes.state === "done") {
          lines.sort((a, b) => {
            if (a.rawIndex !== b.rawIndex) return a.rawIndex - b.rawIndex;
            if (a.subIndex !== b.subIndex) return a.subIndex - b.subIndex;
            return a.index - b.index;
          });
          for (let i = 0; i < lines.length; i++) {
            lines[i].index = i;
          }
          const plainLines = lines.map((l) => l.text);
          const roughLrc = formatRoughLrc2(lines);
          if (plainLines.length === 0) {
            throw createLocalAsrError({
              errorCode: "NO_SPEECH_DETECTED",
              message: "\u672A\u68C0\u6D4B\u5230\u6709\u6548\u4EBA\u58F0\u7247\u6BB5\uFF08\u53EF\u80FD\u4E3A\u7EAF\u97F3\u4E50\uFF09"
            });
          }
          return {
            ok: true,
            jobId,
            lines,
            plainLines,
            roughLrc,
            asrModel: safeAsrModel,
            nvsModel: normalizedNvsModel
          };
        }
        if (hadNewLines) {
          pollDelay = Math.max(10, minPollMs);
        } else {
          pollDelay = Math.min(pollMax, pollDelay + 15);
        }
        await sleepWithSignal3(pollDelay, signal);
      }
    } finally {
      if (signal) {
        signal.removeEventListener("abort", triggerCancel);
      }
    }
  }

  // src/llm/generator.js
  var LRC_TIMESTAMP_RE = /^\s*\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/;
  var LRC_METADATA_TAG_RE = /^\s*\[(ti|ar|al|by|offset|re|ve):[^\]]*\]\s*$/i;
  var POLISH_SECTION_TAG_RE = /^\s*\[(?:verse|chorus|bridge|intro|outro|pre-?chorus|hook|rap|interlude|solo|part|主歌|副歌|间奏|前奏|尾奏|桥段)[^\]]*\]\s*$/i;
  var POLISH_INDEX_PREFIX_RE = /^\s*(?:\[\d+(?:\|[A-Z])?\]|\d+[.)、])\s*/;
  function notifyState2(stateStore2, patch) {
    if (!stateStore2) return;
    try {
      if (typeof stateStore2.update === "function") {
        stateStore2.update(patch);
      } else if (typeof stateStore2.patch === "function") {
        stateStore2.patch(patch);
      } else if (typeof stateStore2.setState === "function") {
        stateStore2.setState(patch);
      } else if (typeof stateStore2.setTaskState === "function") {
        if (patch.generateState) stateStore2.setTaskState("generate", patch.generateState);
        if (typeof patch.hint === "string" && typeof stateStore2.setHint === "function") {
          stateStore2.setHint(patch.hint);
        }
        if (typeof patch.error === "string" && typeof stateStore2.setError === "function") {
          stateStore2.setError(patch.error);
        }
      }
    } catch {
    }
  }
  async function updateCacheBranchSafe2(cache, songId, mutator) {
    if (!cache) return null;
    const fn = cache.updateSongCacheBranch || cache.updateBranch;
    if (typeof fn !== "function") return null;
    return fn(songId, mutator);
  }
  function mapGeneratorErrorMessage(err) {
    const code = err && err.errorCode ? String(err.errorCode) : "";
    if (code === "NVS_MODEL_MISSING") {
      return "NVS \u4EBA\u58F0\u5206\u79BB\u6A21\u578B\u6587\u4EF6\u7F3A\u5931\uFF0C\u8BF7\u5148\u5728\u300C\u751F\u6210\u300D\u8BBE\u7F6E\u4E2D\u4E0B\u8F7D\u5BF9\u5E94 NVS \u6A21\u578B";
    }
    if (code === "VAD_MODEL_MISSING") {
      return "Silero VAD \u6A21\u578B\u6587\u4EF6\u7F3A\u5931\uFF0C\u8BF7\u5148\u5728\u300C\u751F\u6210\u300D\u8BBE\u7F6E\u4E2D\u4E0B\u8F7D Silero VAD \u6A21\u578B";
    }
    if (code === "ASR_MODEL_MISSING") {
      return "\u672C\u5730 ASR \u6A21\u578B\u6587\u4EF6\u7F3A\u5931\uFF0C\u8BF7\u5148\u5728\u300C\u751F\u6210\u300D\u8BBE\u7F6E\u4E2D\u4E0B\u8F7D\u5BF9\u5E94\u672C\u5730\u8BC6\u522B\u6A21\u578B";
    }
    if (code === "NO_SPEECH_DETECTED") {
      return "\u672A\u68C0\u6D4B\u5230\u6709\u6548\u4EBA\u58F0\u7247\u6BB5\uFF08\u53EF\u80FD\u4E3A\u7EAF\u97F3\u4E50\uFF09";
    }
    if (code === "AUDIO_NOT_FOUND") {
      return "\u672A\u627E\u5230\u5F53\u524D\u6B4C\u66F2\u7684\u672C\u5730\u6216\u7F13\u5B58\u97F3\u9891\u6587\u4EF6\uFF0C\u65E0\u6CD5\u6267\u884C\u97F3\u9891\u542C\u5199";
    }
    const msg = err && err.message ? String(err.message) : "\u6B4C\u8BCD\u751F\u6210\u5931\u8D25";
    if (err && err.audioUnsupported) {
      return `\u5F53\u524D\u6A21\u578B\u4E0D\u652F\u6301\u539F\u751F\u97F3\u9891\u8F93\u5165\uFF1A${msg}`;
    }
    return msg;
  }
  function parseGeneratedLyricsOutput(rawText) {
    const text = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
    if (!text) {
      return { lrcText: "", plainLines: [], hasTimestamps: false };
    }
    const lines = text.split("\n");
    const cleanedLines = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (/^```/.test(line)) continue;
      cleanedLines.push(line);
    }
    let hasTimestamps = false;
    const validLines = [];
    const plainLines = [];
    for (let i = 0; i < cleanedLines.length; i++) {
      const line = cleanedLines[i];
      if (LRC_METADATA_TAG_RE.test(line)) {
        validLines.push(line);
        continue;
      }
      if (LRC_TIMESTAMP_RE.test(line)) {
        hasTimestamps = true;
        const body = line.replace(LRC_TIMESTAMP_RE, "").trim();
        if (body) {
          validLines.push(line);
          plainLines.push(body);
        }
      } else {
        validLines.push(line);
        plainLines.push(line);
      }
    }
    return {
      lrcText: validLines.join("\n"),
      plainLines,
      hasTimestamps
    };
  }
  function parsePolishedLyricsOutput(rawText) {
    const text = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
    if (!text) return [];
    const rawLines = text.split("\n");
    const out = [];
    for (let i = 0; i < rawLines.length; i++) {
      let line = rawLines[i].trim();
      if (!line) continue;
      if (/^```/.test(line)) continue;
      if (LRC_METADATA_TAG_RE.test(line)) continue;
      if (POLISH_SECTION_TAG_RE.test(line)) continue;
      line = line.replace(LRC_TIMESTAMP_RE, "").trim();
      line = line.replace(POLISH_INDEX_PREFIX_RE, "").trim();
      if (!line) continue;
      out.push(line);
    }
    return out;
  }
  function countNonSpaceChars(lines) {
    let n = 0;
    for (let i = 0; i < lines.length; i++) {
      n += String(lines[i] || "").replace(/\s+/g, "").length;
    }
    return n;
  }
  function resolveStreamGranularity(cfg) {
    const raw = cfg?.general?.streamGranularity || cfg?.translate?.streamGranularity || "line";
    return raw === "char" ? "char" : "line";
  }
  function cleanStreamingPolishLine(rawLine, isPartial) {
    let line = String(rawLine || "").trim();
    if (!line) return "";
    if (/^```/.test(line)) return "";
    if (LRC_METADATA_TAG_RE.test(line)) return "";
    if (POLISH_SECTION_TAG_RE.test(line)) return "";
    if (isPartial && /^\s*\[[^\]]*$/.test(line)) return "";
    line = line.replace(LRC_TIMESTAMP_RE, "").trim();
    line = line.replace(POLISH_INDEX_PREFIX_RE, "").trim();
    return line;
  }
  function extractStreamingGeneratedSnapshot(rawText) {
    const normalized = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lastNl = normalized.lastIndexOf("\n");
    const completeRaw = lastNl >= 0 ? normalized.slice(0, lastNl) : "";
    const tailRaw = lastNl >= 0 ? normalized.slice(lastNl + 1) : normalized;
    const parsedComplete = parseGeneratedLyricsOutput(completeRaw);
    const trimmedTail = tailRaw.trim();
    let partialLine = "";
    let partialBody = "";
    let tailHasTs = false;
    if (trimmedTail && !/^```/.test(trimmedTail) && !LRC_METADATA_TAG_RE.test(trimmedTail) && !/^\s*\[[^\]]*$/.test(trimmedTail)) {
      if (LRC_TIMESTAMP_RE.test(trimmedTail)) {
        const body = trimmedTail.replace(LRC_TIMESTAMP_RE, "").trim();
        if (body) {
          tailHasTs = true;
          partialLine = trimmedTail;
          partialBody = body;
        }
      } else {
        partialLine = trimmedTail;
        partialBody = trimmedTail;
      }
    }
    return {
      completedLrc: parsedComplete.lrcText,
      completedPlain: parsedComplete.plainLines,
      completedHasTs: parsedComplete.hasTimestamps,
      partialLine,
      partialBody,
      hasTimestamps: parsedComplete.hasTimestamps || tailHasTs
    };
  }
  function extractStreamingPolishSnapshot(rawText) {
    const normalized = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lastNl = normalized.lastIndexOf("\n");
    const completeRaw = lastNl >= 0 ? normalized.slice(0, lastNl) : "";
    const tailRaw = lastNl >= 0 ? normalized.slice(lastNl + 1) : normalized;
    const completedLines = parsePolishedLyricsOutput(completeRaw);
    const partialLine = cleanStreamingPolishLine(tailRaw, true);
    return { completedLines, partialLine };
  }
  function resolvePolishEndpoint(cfg) {
    const transEp = cfg?.translate?.endpoint;
    if (isEndpointReady(transEp)) return transEp;
    const genEp = cfg?.generate?.endpoint;
    if (isEndpointReady(genEp)) return genEp;
    return null;
  }
  function createGenerator({
    getConfig: getConfig2,
    cache,
    sink: sink2,
    nativeBridge,
    stateStore: stateStore2,
    transport,
    localAsrTransport
  }) {
    const activeControllers = /* @__PURE__ */ new Map();
    function cancelSong(songId) {
      const key = String(songId || "");
      const ctrl = activeControllers.get(key);
      if (ctrl) {
        activeControllers.delete(key);
        try {
          ctrl.abort();
        } catch {
        }
      }
      notifyState2(stateStore2, {
        songId: key,
        generateState: "idle"
      });
    }
    function cancelAll() {
      const entries = Array.from(activeControllers.entries());
      activeControllers.clear();
      for (let i = 0; i < entries.length; i++) {
        const songKey = entries[i][0];
        const ctrl = entries[i][1];
        try {
          ctrl.abort();
        } catch {
        }
        notifyState2(stateStore2, {
          songId: songKey,
          generateState: "idle"
        });
      }
    }
    async function polishAsrLinesIfEnabled({
      cfg,
      gCfg,
      resolvedSongId,
      rawPlainLines,
      streamGranularity,
      signal
    }) {
      if (!gCfg.localAsrPolish) {
        return { finalLines: rawPlainLines, polished: false, polishNote: "" };
      }
      const polishEp = resolvePolishEndpoint(cfg);
      if (!polishEp) {
        return {
          finalLines: rawPlainLines,
          polished: false,
          polishNote: "\uFF08\u672A\u914D\u7F6E\u53EF\u7528\u6587\u672C LLM\uFF0C\u5DF2\u4F7F\u7528\u89C4\u5219\u5206\u53E5\uFF09"
        };
      }
      notifyState2(stateStore2, {
        songId: resolvedSongId,
        generateState: "polishing",
        hint: "\u6B63\u5728\u4F7F\u7528\u6587\u672C LLM \u6DA6\u8272\u5206\u884C\u4E0E\u7EA0\u9519..."
      });
      try {
        const songMeta = nativeBridge && typeof nativeBridge.getPlayingSongMeta === "function" ? nativeBridge.getPlayingSongMeta() || {} : {};
        const polishTransport = transport && typeof (transport.httpStart || transport.startHttp) === "function" ? transport : void 0;
        let collectedPolish = "";
        let lastPushedPolishCompleted = 0;
        let lastPushedPolishTail = "";
        const polishRes = await streamLlmRequest({
          endpoint: polishEp,
          systemPrompt: buildSystemPrompt("polish", gCfg.polishPrompt),
          userPrompt: buildPolishUserPrompt(rawPlainLines, songMeta),
          withAudio: false,
          proxy: cfg.proxy,
          signal,
          nativeBridge,
          transport: polishTransport,
          onTextDelta: (chunk) => {
            collectedPolish += chunk;
            if (!sink2 || typeof sink2.streamGeneratedLyrics !== "function") return;
            const snap = extractStreamingPolishSnapshot(collectedPolish);
            const compLen = snap.completedLines.length;
            const hasNewCompleted = compLen > lastPushedPolishCompleted;
            const hasNewTail = streamGranularity === "char" && Boolean(snap.partialLine) && snap.partialLine !== lastPushedPolishTail;
            if (hasNewCompleted) {
              lastPushedPolishCompleted = compLen;
              lastPushedPolishTail = "";
              const merged = compLen < rawPlainLines.length ? snap.completedLines.concat(rawPlainLines.slice(compLen)) : snap.completedLines;
              sink2.streamGeneratedLyrics(resolvedSongId, "", merged, false, {
                isPartialTail: false,
                granularity: streamGranularity
              });
            }
            if (hasNewTail) {
              lastPushedPolishTail = snap.partialLine;
              const activeLines = snap.completedLines.concat([snap.partialLine]);
              const merged = activeLines.length < rawPlainLines.length ? activeLines.concat(rawPlainLines.slice(activeLines.length)) : activeLines;
              sink2.streamGeneratedLyrics(resolvedSongId, "", merged, false, {
                isPartialTail: true,
                granularity: streamGranularity
              });
            }
          }
        });
        const candidateLines = parsePolishedLyricsOutput(
          collectedPolish || polishRes && polishRes.text || ""
        );
        const origChars = Math.max(1, countNonSpaceChars(rawPlainLines));
        const nextChars = countNonSpaceChars(candidateLines);
        const ratio = nextChars / origChars;
        if (candidateLines.length > 0 && ratio >= 0.35 && ratio <= 2.2) {
          return { finalLines: candidateLines, polished: true, polishNote: "" };
        }
        return {
          finalLines: rawPlainLines,
          polished: false,
          polishNote: "\uFF08LLM \u6DA6\u8272\u7ED3\u679C\u5F02\u5E38\uFF0C\u5DF2\u56DE\u9000\u89C4\u5219\u5206\u53E5\uFF09"
        };
      } catch (polishErr) {
        if (polishErr && polishErr.isCancelled) {
          throw polishErr;
        }
        console.warn("[LyricForge] ASR \u6587\u672C LLM \u6DA6\u8272\u5931\u8D25\uFF0C\u5DF2\u56DE\u9000\u89C4\u5219\u5206\u53E5:", polishErr);
        return {
          finalLines: rawPlainLines,
          polished: false,
          polishNote: "\uFF08LLM \u6DA6\u8272\u5931\u8D25\uFF0C\u5DF2\u56DE\u9000\u89C4\u5219\u5206\u53E5\uFF09"
        };
      }
    }
    async function generateTrack({ songId, force = false } = {}) {
      const cfg = typeof getConfig2 === "function" ? getConfig2() : {};
      const gCfg = cfg.generate || {};
      const route = gCfg.route === "local_asr" ? "local_asr" : gCfg.route === "cloud_asr" ? "cloud_asr" : "cloud_audio";
      const endpoint = gCfg.endpoint || {};
      const cloudAsrEndpoint = gCfg.cloudAsr || {};
      const resolvedSongId = String(
        songId || (nativeBridge && typeof nativeBridge.getPlayingSongId === "function" ? nativeBridge.getPlayingSongId() : "") || ""
      );
      if (!resolvedSongId) {
        return { ok: false, skipped: true, reason: "no_song_id" };
      }
      if (route === "cloud_audio" && !isEndpointReady(endpoint)) {
        const msg = "\u539F\u751F\u97F3\u9891 LLM \u7AEF\u70B9\u672A\u914D\u7F6E\u5B8C\u6574\uFF08\u9700\u8981 Base URL\u3001\u6A21\u578B\u540D\u53CA API Key\uFF09";
        if (force) {
          notifyState2(stateStore2, {
            songId: resolvedSongId,
            generateState: "error",
            error: msg
          });
        }
        return { ok: false, skipped: !force, reason: "endpoint_not_ready", error: force ? msg : "" };
      }
      if (route === "cloud_asr" && !isCloudAsrEndpointReady(cloudAsrEndpoint)) {
        const msg = "\u4E91\u7AEF ASR \u7AEF\u70B9\u672A\u914D\u7F6E\u5B8C\u6574\uFF08\u9700\u8981 Base URL\u3001\u6A21\u578B\u540D\u53CA API Key\uFF09";
        if (force) {
          notifyState2(stateStore2, {
            songId: resolvedSongId,
            generateState: "error",
            error: msg
          });
        }
        return { ok: false, skipped: !force, reason: "endpoint_not_ready", error: force ? msg : "" };
      }
      cancelSong(resolvedSongId);
      const controller = new AbortController();
      activeControllers.set(resolvedSongId, controller);
      notifyState2(stateStore2, {
        songId: resolvedSongId,
        generateState: "running",
        hint: route === "local_asr" ? "\u6B63\u5728\u51C6\u5907\u672C\u5730\u97F3\u9891\u4E0E\u79BB\u7EBF\u8BC6\u522B\u6A21\u578B..." : route === "cloud_asr" ? "\u6B63\u5728\u51C6\u5907\u97F3\u9891\u5E76\u8BF7\u6C42\u4E91\u7AEF ASR \u8F6C\u5199..." : "\u6B63\u5728\u51C6\u5907\u97F3\u9891\u5E76\u8BF7\u6C42\u751F\u6210\u6B4C\u8BCD...",
        error: ""
      });
      try {
        let resolvedAudio = null;
        if (nativeBridge && typeof nativeBridge.resolveAudioSource === "function") {
          resolvedAudio = await nativeBridge.resolveAudioSource(resolvedSongId);
        }
        const pathsObj = nativeBridge && typeof nativeBridge.getPaths === "function" ? nativeBridge.getPaths() || {} : {};
        let ncmCacheDir = "";
        if (nativeBridge && typeof nativeBridge.getNcmAudioCacheDir === "function") {
          ncmCacheDir = nativeBridge.getNcmAudioCacheDir() || "";
        } else {
          ncmCacheDir = pathsObj.ncmAudioCacheDir || "";
        }
        const audioPath = resolvedAudio && resolvedAudio.audioPath || "";
        const modelsRoot = pathsObj.modelsRoot || "";
        const vocalCacheDir = pathsObj.vocalCacheDir || "";
        const nvsModel = normalizeNvsModel(gCfg.nvsModel);
        const nvsDir = modelsRoot ? `${modelsRoot}\\nvs` : "";
        if (route === "local_asr") {
          if (!audioPath && !ncmCacheDir) {
            const err = new Error("\u672A\u627E\u5230\u5F53\u524D\u6B4C\u66F2\u7684\u672C\u5730\u6216\u7F13\u5B58\u97F3\u9891\u6587\u4EF6\uFF0C\u65E0\u6CD5\u6267\u884C\u97F3\u9891\u542C\u5199");
            err.errorCode = "AUDIO_NOT_FOUND";
            throw err;
          }
          const asrModel = gCfg.localAsrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
          const injectedLocalTransport = localAsrTransport || (transport && typeof (transport.start || transport.localAsrStart) === "function" ? transport : void 0);
          const streamedAsrLines = [];
          const streamGranularity2 = resolveStreamGranularity(cfg);
          const asrRes = await transcribeLocalLyrics({
            songId: resolvedSongId,
            audioPath,
            cacheDir: ncmCacheDir,
            vocalCacheDir,
            asrModel,
            langHint: gCfg.localAsrLang || "auto",
            useVocalSep: Boolean(gCfg.useVocalSep),
            nvsModel,
            vadThreshold: gCfg.vadThreshold !== void 0 ? gCfg.vadThreshold : 0.45,
            numThreads: cfg.align && cfg.align.numThreads || 2,
            signal: controller.signal,
            nativeBridge,
            transport: injectedLocalTransport,
            onLine: (lineObj) => {
              if (!lineObj || !lineObj.text) return;
              streamedAsrLines.push(lineObj.text);
              if (sink2 && typeof sink2.streamGeneratedLyrics === "function") {
                sink2.streamGeneratedLyrics(
                  resolvedSongId,
                  "",
                  streamedAsrLines,
                  false,
                  { isPartialTail: false, granularity: streamGranularity2 }
                );
              }
            },
            onProgress: (prog) => {
              if (!prog || !prog.state) return;
              if (prog.state === "decoding") {
                notifyState2(stateStore2, {
                  songId: resolvedSongId,
                  generateState: "decoding",
                  hint: prog.stageLabel || "\u6B63\u5728\u89E3\u7801\u97F3\u9891..."
                });
              } else if (prog.state === "separating") {
                const fallbackHint = prog.nvsTotal > 0 ? `\u6B63\u5728\u5206\u79BB\u4EBA\u58F0 (${prog.nvsDone}/${prog.nvsTotal})...` : "\u6B63\u5728\u5206\u79BB\u4EBA\u58F0...";
                notifyState2(stateStore2, {
                  songId: resolvedSongId,
                  generateState: "separating",
                  hint: prog.stageLabel || fallbackHint
                });
              } else if (prog.state === "vad") {
                notifyState2(stateStore2, {
                  songId: resolvedSongId,
                  generateState: "vad",
                  hint: prog.stageLabel || "\u6B63\u5728\u68C0\u6D4B\u4EBA\u58F0\u7247\u6BB5 (Silero VAD)..."
                });
              } else if (prog.state === "transcribing") {
                const fallbackHint = prog.segTotal > 0 ? `\u6B63\u5728\u672C\u5730\u8F6C\u5199\u6B4C\u8BCD (${prog.segDone}/${prog.segTotal})...` : "\u6B63\u5728\u672C\u5730\u8F6C\u5199\u6B4C\u8BCD...";
                notifyState2(stateStore2, {
                  songId: resolvedSongId,
                  generateState: "transcribing",
                  hint: prog.stageLabel || fallbackHint
                });
              }
            }
          });
          const rawPlainLines = Array.isArray(asrRes && asrRes.plainLines) ? asrRes.plainLines : [];
          if (rawPlainLines.length === 0) {
            const err = new Error("\u672A\u68C0\u6D4B\u5230\u6709\u6548\u4EBA\u58F0\u7247\u6BB5\uFF08\u53EF\u80FD\u4E3A\u7EAF\u97F3\u4E50\uFF09");
            err.errorCode = "NO_SPEECH_DETECTED";
            throw err;
          }
          const { finalLines, polished, polishNote } = await polishAsrLinesIfEnabled({
            cfg,
            gCfg,
            resolvedSongId,
            rawPlainLines,
            streamGranularity: streamGranularity2,
            signal: controller.signal
          });
          const plainText = finalLines.join("\n");
          const roughLrc = asrRes && asrRes.roughLrc || "";
          const providerStr2 = polished ? `local:${asrModel}+llm` : `local:${asrModel}`;
          const now2 = Date.now();
          await updateCacheBranchSafe2(cache, resolvedSongId, (doc) => {
            const next = doc || { v: 2, songId: resolvedSongId };
            next.generated = {
              provider: providerStr2,
              mode: "local_asr",
              polished,
              lrc: plainText,
              roughLrc,
              plainLines: finalLines,
              hasTimestamps: false,
              savedAt: now2
            };
            next.updatedAt = now2;
            return next;
          });
          if (sink2 && typeof sink2.applyGeneratedLyrics === "function") {
            sink2.applyGeneratedLyrics(resolvedSongId, plainText, finalLines, false);
          }
          notifyState2(stateStore2, {
            songId: resolvedSongId,
            generateState: "done",
            hint: polished ? `\u672C\u5730\u8BC6\u522B\u5E76\u6DA6\u8272\u5B8C\u6210\uFF08\u5171 ${finalLines.length} \u53E5\uFF09` : `\u672C\u5730\u8BC6\u522B\u5B8C\u6210\uFF08\u5171 ${finalLines.length} \u53E5\uFF09${polishNote}`,
            error: ""
          });
          return {
            ok: true,
            songId: resolvedSongId,
            mode: "local_asr",
            polished,
            lrc: plainText,
            roughLrc,
            plainLines: finalLines,
            hasTimestamps: false,
            provider: providerStr2
          };
        }
        if (route === "cloud_asr") {
          const audioSource2 = {
            songId: resolvedSongId,
            audioPath,
            cacheDir: ncmCacheDir,
            targetSampleRate: gCfg.audioSampleRate || 16e3,
            bitrateKbps: gCfg.audioBitrateKbps || 40,
            maxDurationSec: 600,
            useVocalSep: Boolean(gCfg.useVocalSep),
            nvsModel
          };
          if (nvsDir) audioSource2.nvsDir = nvsDir;
          if (vocalCacheDir) audioSource2.vocalCacheDir = vocalCacheDir;
          const streamGranularity2 = resolveStreamGranularity(cfg);
          const asrRes = await transcribeCloudAsr({
            endpoint: cloudAsrEndpoint,
            audioSource: audioSource2,
            proxy: cfg.proxy,
            signal: controller.signal,
            nativeBridge,
            transport,
            onProgress: (prog) => {
              if (!prog) return;
              if (prog.state === "separating") {
                notifyState2(stateStore2, {
                  songId: resolvedSongId,
                  generateState: "separating",
                  hint: "\u6B63\u5728\u5206\u79BB\u4EBA\u58F0..."
                });
              } else if (prog.state === "preparing_audio") {
                notifyState2(stateStore2, {
                  songId: resolvedSongId,
                  generateState: "preparing_audio",
                  hint: "\u6B63\u5728\u89E3\u7801\u5E76\u538B\u7F29\u97F3\u9891..."
                });
              } else if (prog.state === "connecting" || prog.state === "streaming") {
                notifyState2(stateStore2, {
                  songId: resolvedSongId,
                  generateState: "transcribing",
                  hint: "\u6B63\u5728\u4E91\u7AEF ASR \u8F6C\u5199\u6B4C\u8BCD..."
                });
              }
            }
          });
          const rawPlainLines = Array.isArray(asrRes && asrRes.plainLines) ? asrRes.plainLines : [];
          if (rawPlainLines.length === 0) {
            const err = new Error("\u4E91\u7AEF ASR \u672A\u8BC6\u522B\u51FA\u6709\u6548\u4EBA\u58F0\u6B4C\u8BCD\uFF08\u53EF\u80FD\u4E3A\u7EAF\u97F3\u4E50\uFF09");
            err.errorCode = "NO_SPEECH_DETECTED";
            throw err;
          }
          if (gCfg.localAsrPolish && sink2 && typeof sink2.streamGeneratedLyrics === "function") {
            sink2.streamGeneratedLyrics(resolvedSongId, "", rawPlainLines, false, {
              isPartialTail: false,
              granularity: streamGranularity2
            });
          }
          const { finalLines, polished, polishNote } = await polishAsrLinesIfEnabled({
            cfg,
            gCfg,
            resolvedSongId,
            rawPlainLines,
            streamGranularity: streamGranularity2,
            signal: controller.signal
          });
          const plainText = finalLines.join("\n");
          const roughLrc = asrRes && asrRes.roughLrc || "";
          const protoName = cloudAsrEndpoint.protocol || "openai-audio";
          const modelName = cloudAsrEndpoint.model || "";
          const providerStr2 = polished ? `cloud_asr:${protoName}:${modelName}+llm` : `cloud_asr:${protoName}:${modelName}`;
          const now2 = Date.now();
          await updateCacheBranchSafe2(cache, resolvedSongId, (doc) => {
            const next = doc || { v: 2, songId: resolvedSongId };
            next.generated = {
              provider: providerStr2,
              mode: "cloud_asr",
              polished,
              lrc: plainText,
              roughLrc,
              plainLines: finalLines,
              hasTimestamps: false,
              savedAt: now2
            };
            next.updatedAt = now2;
            return next;
          });
          if (sink2 && typeof sink2.applyGeneratedLyrics === "function") {
            sink2.applyGeneratedLyrics(resolvedSongId, plainText, finalLines, false);
          }
          notifyState2(stateStore2, {
            songId: resolvedSongId,
            generateState: "done",
            hint: polished ? `\u4E91\u7AEF ASR \u8BC6\u522B\u5E76\u6DA6\u8272\u5B8C\u6210\uFF08\u5171 ${finalLines.length} \u53E5\uFF09` : `\u4E91\u7AEF ASR \u8BC6\u522B\u5B8C\u6210\uFF08\u5171 ${finalLines.length} \u53E5\uFF09${polishNote}`,
            error: ""
          });
          return {
            ok: true,
            songId: resolvedSongId,
            mode: "cloud_asr",
            polished,
            lrc: plainText,
            roughLrc,
            plainLines: finalLines,
            hasTimestamps: false,
            provider: providerStr2
          };
        }
        const audioSource = {
          songId: resolvedSongId,
          audioPath,
          cacheDir: ncmCacheDir,
          targetSampleRate: gCfg.audioSampleRate || 16e3,
          bitrateKbps: gCfg.audioBitrateKbps || 40,
          maxDurationSec: 600,
          useVocalSep: Boolean(gCfg.useVocalSep),
          nvsModel
        };
        if (nvsDir) {
          audioSource.nvsDir = nvsDir;
        }
        if (vocalCacheDir) {
          audioSource.vocalCacheDir = vocalCacheDir;
        }
        const songMeta = nativeBridge && typeof nativeBridge.getPlayingSongMeta === "function" ? nativeBridge.getPlayingSongMeta() || {} : {};
        const systemPrompt = buildSystemPrompt("generate", gCfg.prompt);
        const userPrompt = buildGenerateUserPrompt(songMeta);
        const streamGranularity = resolveStreamGranularity(cfg);
        let collectedText = "";
        let lastPushedGenCompleted = 0;
        let lastPushedGenTail = "";
        const res = await streamLlmRequest({
          endpoint,
          systemPrompt,
          userPrompt,
          withAudio: true,
          audioSource,
          proxy: cfg.proxy,
          signal: controller.signal,
          nativeBridge,
          transport,
          onProgress: (prog) => {
            if (!prog) return;
            if (prog.state === "separating") {
              notifyState2(stateStore2, {
                songId: resolvedSongId,
                generateState: "separating",
                hint: "\u6B63\u5728\u5206\u79BB\u4EBA\u58F0..."
              });
            } else if (prog.state === "preparing_audio") {
              notifyState2(stateStore2, {
                songId: resolvedSongId,
                generateState: "preparing_audio",
                hint: "\u6B63\u5728\u89E3\u7801\u5E76\u538B\u7F29\u97F3\u9891..."
              });
            } else if (prog.state === "streaming") {
              notifyState2(stateStore2, {
                songId: resolvedSongId,
                generateState: "running",
                hint: "\u6B63\u5728\u751F\u6210\u6B4C\u8BCD..."
              });
            }
          },
          onTextDelta: (chunk) => {
            collectedText += chunk;
            if (!sink2 || typeof sink2.streamGeneratedLyrics !== "function") return;
            const snap = extractStreamingGeneratedSnapshot(collectedText);
            const compLen = snap.completedPlain.length;
            const hasNewCompleted = compLen > lastPushedGenCompleted;
            const hasNewTail = streamGranularity === "char" && Boolean(snap.partialBody) && snap.partialBody !== lastPushedGenTail;
            if (hasNewCompleted) {
              lastPushedGenCompleted = compLen;
              lastPushedGenTail = "";
              sink2.streamGeneratedLyrics(
                resolvedSongId,
                snap.completedLrc,
                snap.completedPlain,
                snap.completedHasTs,
                { isPartialTail: false, granularity: streamGranularity }
              );
            }
            if (hasNewTail) {
              lastPushedGenTail = snap.partialBody;
              const nextLrc = snap.completedLrc ? `${snap.completedLrc}
${snap.partialLine}` : snap.partialLine;
              const nextPlain = snap.completedPlain.concat([snap.partialBody]);
              sink2.streamGeneratedLyrics(
                resolvedSongId,
                nextLrc,
                nextPlain,
                snap.hasTimestamps,
                { isPartialTail: true, granularity: streamGranularity }
              );
            }
          }
        });
        const finalText = collectedText || res && res.text || "";
        const parsed = parseGeneratedLyricsOutput(finalText);
        if (parsed.plainLines.length === 0) {
          const emptyMsg = "\u6A21\u578B\u672A\u8FD4\u56DE\u6709\u6548\u6B4C\u8BCD\u6587\u672C\uFF08\u7ED3\u679C\u4E3A\u7A7A\u6216\u4EC5\u5305\u542B\u65E0\u6548\u683C\u5F0F\uFF09";
          notifyState2(stateStore2, {
            songId: resolvedSongId,
            generateState: "error",
            error: emptyMsg,
            hint: ""
          });
          return { ok: false, songId: resolvedSongId, error: emptyMsg };
        }
        const providerStr = `${endpoint.protocol || "gemini"}:${endpoint.model || ""}`;
        const now = Date.now();
        await updateCacheBranchSafe2(cache, resolvedSongId, (doc) => {
          const next = doc || { v: 2, songId: resolvedSongId };
          next.generated = {
            provider: providerStr,
            mode: "cloud_audio",
            lrc: parsed.lrcText,
            plainLines: parsed.plainLines,
            hasTimestamps: parsed.hasTimestamps,
            savedAt: now
          };
          next.updatedAt = now;
          return next;
        });
        if (sink2 && typeof sink2.applyGeneratedLyrics === "function") {
          sink2.applyGeneratedLyrics(
            resolvedSongId,
            parsed.lrcText,
            parsed.plainLines,
            parsed.hasTimestamps
          );
        }
        notifyState2(stateStore2, {
          songId: resolvedSongId,
          generateState: "done",
          hint: `\u6B4C\u8BCD\u751F\u6210\u5B8C\u6210\uFF08\u5171 ${parsed.plainLines.length} \u53E5\uFF09`,
          error: ""
        });
        return {
          ok: true,
          songId: resolvedSongId,
          mode: "cloud_audio",
          lrc: parsed.lrcText,
          plainLines: parsed.plainLines,
          hasTimestamps: parsed.hasTimestamps,
          provider: providerStr
        };
      } catch (err) {
        if (err && err.isCancelled) {
          notifyState2(stateStore2, {
            songId: resolvedSongId,
            generateState: "idle",
            hint: ""
          });
          return { ok: false, cancelled: true, songId: resolvedSongId };
        }
        const msg = mapGeneratorErrorMessage(err);
        notifyState2(stateStore2, {
          songId: resolvedSongId,
          generateState: "error",
          error: msg,
          hint: ""
        });
        return {
          ok: false,
          songId: resolvedSongId,
          errorCode: err && err.errorCode ? String(err.errorCode) : "",
          audioUnsupported: Boolean(err && err.audioUnsupported),
          error: msg
        };
      } finally {
        if (activeControllers.get(resolvedSongId) === controller) {
          activeControllers.delete(resolvedSongId);
        }
      }
    }
    return {
      generateTrack,
      cancelSong,
      cancelAll
    };
  }

  // src/align/pre-aligner.js
  var META_LINE_RE3 = /^\s*(作词|作曲|编曲|词|曲|演唱|歌手|制作人|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|出品|发行|监制|统筹|企划|文案|封面|OP|SP|Lyricist|Composer|Arranger|Producer)\s*[:：]/i;
  var TIME_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  function normLyricText2(text) {
    return String(text || "").replace(/\s+/g, "").toLowerCase();
  }
  function isBlankOrInterludeLine2(line) {
    return !line || !!line.isInterlude || !(line.originalLyric || "").trim();
  }
  function computeLineMaxEndMs2(lyrics, idx) {
    const line = lyrics[idx];
    const startMs = Math.max(0, Math.round(line?.time || 0));
    let hasBlankBetween = false;
    let nextNonEmptyTime = 0;
    let nextAnyTime = 0;
    for (let j = idx + 1; j < lyrics.length; j++) {
      const cand = lyrics[j];
      const t = Math.round(cand?.time || 0);
      if (t <= startMs) continue;
      if (!nextAnyTime) nextAnyTime = t;
      if (isBlankOrInterludeLine2(cand)) {
        hasBlankBetween = true;
      } else {
        nextNonEmptyTime = t;
        break;
      }
    }
    if (hasBlankBetween) {
      if (nextNonEmptyTime > startMs) return nextNonEmptyTime;
      const baseEnd = line?.duration > 150 ? startMs + Math.round(line.duration) : nextAnyTime;
      return Math.max(baseEnd || startMs + 5e3, startMs + 5e3);
    }
    if (line?.duration > 150) {
      const byDur = startMs + Math.round(line.duration);
      return nextNonEmptyTime > startMs ? Math.min(byDur, nextNonEmptyTime) : byDur;
    }
    if (nextNonEmptyTime > startMs) return nextNonEmptyTime;
    return startMs + 5e3;
  }
  function parseSimpleLrcForPreAlign(lrcText) {
    if (!lrcText || typeof lrcText !== "string") return [];
    const rawEntries = [];
    for (const rawLine of lrcText.split(/\r?\n/)) {
      const times = [];
      let m;
      TIME_TAG_RE.lastIndex = 0;
      while ((m = TIME_TAG_RE.exec(rawLine)) !== null) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const fracStr = m[3] || "0";
        const ms = fracStr.length === 1 ? parseInt(fracStr, 10) * 100 : fracStr.length === 2 ? parseInt(fracStr, 10) * 10 : parseInt(fracStr.slice(0, 3), 10);
        times.push(min * 6e4 + sec * 1e3 + ms);
      }
      if (!times.length) continue;
      const text = rawLine.replace(TIME_TAG_RE, "").replace(/\u3000/g, " ").trim();
      for (const t of times) {
        rawEntries.push({ time: t, originalLyric: text, isInterlude: !text });
      }
    }
    rawEntries.sort((a, b) => a.time - b.time);
    const payload = [];
    for (let i = 0; i < rawEntries.length; i++) {
      const line = rawEntries[i];
      if (!line.originalLyric || META_LINE_RE3.test(line.originalLyric)) continue;
      const startMs = Math.max(0, Math.round(line.time));
      let endMs = computeLineMaxEndMs2(rawEntries, i);
      if (endMs - startMs > 15e3) endMs = startMs + 15e3;
      if (endMs - startMs >= 200) {
        payload.push({ index: i, startMs, endMs, text: line.originalLyric });
      }
    }
    return payload;
  }
  function matchPreAlignItemsToLyrics(items, lyrics) {
    const map = /* @__PURE__ */ new Map();
    if (!Array.isArray(items) || !Array.isArray(lyrics)) return map;
    const used = /* @__PURE__ */ new Set();
    for (let i = 0; i < lyrics.length; i++) {
      const line = lyrics[i];
      if (isBlankOrInterludeLine2(line)) continue;
      const targetNorm = normLyricText2(line.originalLyric);
      if (!targetNorm) continue;
      const targetTime = Math.round(line.time || 0);
      let bestIdx = -1;
      let bestDiff = 351;
      for (let j = 0; j < items.length; j++) {
        if (used.has(j)) continue;
        if (normLyricText2(items[j]?.text) !== targetNorm) continue;
        const diff = Math.abs((items[j]?.t || 0) - targetTime);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = j;
        }
      }
      if (bestIdx >= 0) {
        used.add(bestIdx);
        map.set(i, items[bestIdx].words);
      }
    }
    return map;
  }
  function getNextTrackCandidate({ nativeBridge, findBestCacheAudio: findBestCacheAudio2 } = {}) {
    try {
      const st = nativeBridge?.getNcmStore?.()?.getState?.();
      if (!st) return null;
      const mode = st.playing?.playingMode || "";
      if (mode === "playOne") return null;
      const curId = String(
        st.playing?.resourceTrackId || st.playing?.curTrack?.id || nativeBridge?.getPlayingSongId?.() || ""
      );
      const list = st.playingList?.curPlayingList;
      if (!Array.isArray(list) || list.length < 2 || !curId || curId === "0") return null;
      const getId = (item) => String(item?.id || item?.resourceId || item?.track?.id || "");
      const curIdx = list.findIndex((x) => getId(x) === curId);
      if (curIdx < 0) return null;
      let nextItem = null;
      if (mode === "playRandom" || mode === "playAiRandom") {
        const curRand = Number(list[curIdx]?.randomOrder);
        if (Number.isFinite(curRand)) {
          let bestNext = null;
          let bestRand = Infinity;
          let minItem = null;
          let minRand = Infinity;
          for (const item of list) {
            const r = Number(item?.randomOrder);
            if (!Number.isFinite(r)) continue;
            if (r < minRand) {
              minRand = r;
              minItem = item;
            }
            if (r > curRand && r < bestRand) {
              bestRand = r;
              bestNext = item;
            }
          }
          nextItem = bestNext || minItem;
        }
      }
      if (!nextItem) {
        const nextIdx = curIdx + 1;
        if (nextIdx < list.length) nextItem = list[nextIdx];
        else if (mode === "playCycle") nextItem = list[0];
      }
      if (!nextItem) return null;
      const nextSongId = getId(nextItem);
      if (!nextSongId || nextSongId === "0" || nextSongId === curId) return null;
      let audioPath = "";
      const localFile = nextItem?.localTrack?.filename;
      if (localFile && typeof localFile === "string" && betterncm_native?.fs?.exists?.(localFile)) {
        audioPath = localFile;
      } else if (typeof nativeBridge?.resolveAudioSource === "function") {
        const info = nativeBridge.resolveAudioSource(nextSongId) || {};
        const candPath = info.audioPath || "";
        if (candPath && !/\.uc!?$/i.test(candPath) && betterncm_native?.fs?.exists?.(candPath)) {
          audioPath = candPath;
        }
      }
      if (audioPath) {
        return { songId: nextSongId, audioPath, cacheSize: 0 };
      }
      const cachedAudio = typeof findBestCacheAudio2 === "function" ? findBestCacheAudio2(nextSongId) : null;
      if (cachedAudio && cachedAudio.size > 262144) {
        return { songId: nextSongId, audioPath: "", cacheSize: cachedAudio.size };
      }
      return {
        songId: nextSongId,
        audioPath: "",
        cacheSize: cachedAudio ? cachedAudio.size : 0,
        notReadyYet: true
      };
    } catch {
      return null;
    }
  }
  function createPreAligner({
    getConfig: getConfig2,
    nativeBridge,
    cache,
    getNcmAudioCacheDir: getNcmAudioCacheDir2,
    findBestCacheAudio: findBestCacheAudio2,
    isMainBusy,
    getActiveSongId
  }) {
    let preAlignTimer = 0;
    let preAlignPollTimer = 0;
    let preAlignState = null;
    let preAlignLastDone = { key: "", audioSize: 0 };
    const preAlignSkippedSongs = /* @__PURE__ */ new Set();
    function stopPreAlign() {
      if (preAlignTimer) {
        clearTimeout(preAlignTimer);
        preAlignTimer = 0;
      }
      if (preAlignPollTimer) {
        clearInterval(preAlignPollTimer);
        preAlignPollTimer = 0;
      }
      preAlignState = null;
    }
    function schedulePreAlignNext(delayMs = 3500, attempt = 0) {
      const cfg = getConfig2?.();
      if (!cfg?.align?.enabled || cfg?.align?.preAlignNext === false) return;
      if (preAlignTimer) {
        clearTimeout(preAlignTimer);
        preAlignTimer = 0;
      }
      preAlignTimer = setTimeout(() => {
        preAlignTimer = 0;
        runPreAlignNext(attempt);
      }, delayMs);
    }
    async function fetchSimpleLrcForPreAlign(songId) {
      try {
        const domain = typeof window !== "undefined" && window?.APP_CONF?.domain || "https://music.163.com";
        const url = `${domain}/api/song/lyric/v1?tv=0&lv=0&rv=0&kv=0&yv=0&ytv=0&yrv=0&cp=false&id=${encodeURIComponent(songId)}`;
        const fetchFn = nativeBridge?.rawFetch || (typeof window !== "undefined" && typeof window.fetch === "function" ? window.fetch.bind(window) : null);
        if (!fetchFn) return null;
        const res = await fetchFn(url);
        if (!res || !res.ok) return null;
        const data = await res.json();
        if (data?.nolyric) {
          preAlignSkippedSongs.add(songId);
          return null;
        }
        if (data?.yrc?.lyric && data.yrc.lyric.trim()) {
          preAlignSkippedSongs.add(songId);
          return null;
        }
        const lrcStr = typeof data?.lrc === "string" ? data.lrc : data?.lrc?.lyric || "";
        if (!lrcStr.trim()) {
          preAlignSkippedSongs.add(songId);
          return null;
        }
        return parseSimpleLrcForPreAlign(lrcStr);
      } catch {
        return null;
      }
    }
    async function writePreAlignToCache(songId, profileId, payloadLines, alignedMap, partial, audioSize) {
      if (!cache?.updateSongCacheBranch) return;
      const items = [];
      for (const l of payloadLines) {
        const words = alignedMap.get(l.index);
        if (!words || !words.length) continue;
        items.push({ t: l.startMs, text: l.text, words });
      }
      if (!items.length) return;
      await cache.updateSongCacheBranch(songId, (doc) => {
        if (!doc.preAligned || typeof doc.preAligned !== "object") {
          doc.preAligned = {};
        }
        doc.preAligned[profileId] = {
          partial: !!partial,
          audioSize: audioSize || 0,
          items,
          savedAt: Date.now()
        };
        return doc;
      });
    }
    async function runPreAlignNext(attempt = 0) {
      const cfg = getConfig2?.();
      if (!cfg?.align?.enabled || cfg?.align?.preAlignNext === false) return;
      if (isMainBusy?.() || preAlignPollTimer) return;
      if (!nativeBridge?.checkNativeAvailable?.()) return;
      const st = nativeBridge.nativeCallJson("lyricforge.status");
      if (!st || !st.modelReady || st.busy) return;
      const cand = getNextTrackCandidate({ nativeBridge, findBestCacheAudio: findBestCacheAudio2 });
      if (!cand) return;
      const profileId = cfg.align.modelType || "nla_v3";
      if (preAlignSkippedSongs.has(cand.songId)) return;
      const doc = cache?.readSongCache ? await Promise.resolve(cache.readSongCache(cand.songId)) : null;
      if (doc?.aligned && typeof doc.aligned === "object") {
        const hasAnyAligned = Object.values(doc.aligned).some(
          (rec) => rec && rec.lines && Object.keys(rec.lines).length > 0 && (!rec.partial || cand.cacheSize > 0 && (rec.audioSize || 0) >= cand.cacheSize - 131072)
        );
        if (hasAnyAligned) return;
      }
      if (cand.notReadyYet) {
        if (attempt < 2) schedulePreAlignNext(18e3, attempt + 1);
        return;
      }
      const doneKey = `${cand.songId}:${profileId}`;
      if (preAlignLastDone.key === doneKey && preAlignLastDone.audioSize >= cand.cacheSize && cand.cacheSize > 0) {
        return;
      }
      const existingPre = doc?.preAligned?.[profileId];
      if (existingPre && Array.isArray(existingPre.items) && existingPre.items.length > 0 && (!existingPre.partial || cand.cacheSize > 0 && existingPre.audioSize >= cand.cacheSize - 131072)) {
        return;
      }
      const expectedActiveSong = getActiveSongId?.() || "";
      let payloadLines = await fetchSimpleLrcForPreAlign(cand.songId);
      if ((!payloadLines || !payloadLines.length) && doc?.generated?.lrc && doc.generated.hasTimestamps) {
        payloadLines = parseSimpleLrcForPreAlign(doc.generated.lrc);
      }
      if (!payloadLines || !payloadLines.length) return;
      if ((getActiveSongId?.() || "") !== expectedActiveSong || isMainBusy?.() || preAlignPollTimer) {
        return;
      }
      const st2 = nativeBridge.nativeCallJson("lyricforge.status");
      if (!st2 || !st2.modelReady || st2.busy) return;
      const ncmCacheDir = getNcmAudioCacheDir2?.() || "";
      const submitRes = nativeBridge.nativeCallJson("lyricforge.submit", [
        JSON.stringify({
          songId: cand.songId,
          audioPath: cand.audioPath,
          cacheDir: ncmCacheDir,
          playheadIdx: 0,
          useVocalSep: Boolean(getConfig2?.()?.align?.useVocalSep),
          lines: payloadLines
        })
      ]);
      if (!submitRes || !submitRes.ok || !submitRes.generation) return;
      preAlignState = {
        songId: cand.songId,
        profileId,
        gen: submitRes.generation,
        audioPath: cand.audioPath,
        audioSize: cand.cacheSize,
        payloadLines,
        alignedMap: /* @__PURE__ */ new Map(),
        fallbackCount: 0
      };
      let idleTicks = 0;
      preAlignPollTimer = setInterval(() => {
        if (!preAlignState || isMainBusy?.()) {
          stopPreAlign();
          return;
        }
        const res = nativeBridge.nativeCallJson("lyricforge.poll");
        if (!res || res.generation !== preAlignState.gen) {
          if (res && res.generation > preAlignState.gen) stopPreAlign();
          return;
        }
        if (Array.isArray(res.lines) && res.lines.length > 0) {
          idleTicks = 0;
          for (const item of res.lines) {
            if (!item || typeof item.index !== "number") continue;
            if (item.usedModel === false) preAlignState.fallbackCount++;
            if (Array.isArray(item.words) && item.words.length > 0) {
              preAlignState.alignedMap.set(item.index, item.words);
            }
          }
        } else if (!res.done) {
          idleTicks++;
          if (idleTicks >= 16) {
            const curSt = nativeBridge.nativeCallJson("lyricforge.status");
            if (curSt && !curSt.busy) stopPreAlign();
            return;
          }
        }
        if (res.done) {
          const doneState = preAlignState;
          stopPreAlign();
          preAlignLastDone = {
            key: `${doneState.songId}:${doneState.profileId}`,
            audioSize: doneState.audioSize
          };
          if (doneState.alignedMap.size > 0) {
            const partial = !doneState.audioPath && doneState.fallbackCount > 0;
            writePreAlignToCache(
              doneState.songId,
              doneState.profileId,
              doneState.payloadLines,
              doneState.alignedMap,
              partial,
              doneState.audioSize
            ).catch(() => {
            });
          }
        }
      }, 400);
    }
    return {
      schedulePreAlignNext,
      runPreAlignNext,
      stopPreAlign,
      skipSong: (songId) => {
        if (songId) preAlignSkippedSongs.add(String(songId));
      }
    };
  }

  // src/align/aligner-controller.js
  var KNOWN_MODEL_PROFILES = ["nla_v3", "sense_voice"];
  var MAX_CACHE_UPGRADE_RETRIES = 12;
  function fallbackHashString(str) {
    let h1 = 3735928559 ^ str.length;
    let h2 = 1103547991 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
    h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function fallbackComputeLrcHash(lyrics, isUnsynced) {
    const sig = (Array.isArray(lyrics) ? lyrics : []).map((l) => `${isUnsynced ? "U" : l.time}:${l.originalLyric || ""}`).join("\n");
    return fallbackHashString(sig);
  }
  function getProfileIdsOrdered(primaryId) {
    const ordered = [];
    if (primaryId && KNOWN_MODEL_PROFILES.includes(primaryId)) {
      ordered.push(primaryId);
    }
    for (const id of KNOWN_MODEL_PROFILES) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    return ordered;
  }
  function extractPlainLineEntries(lyrics, isUnsynced = false, parser = null) {
    if (!Array.isArray(lyrics) || lyrics.length === 0) return [];
    const blankCheck = parser?.isBlankOrInterludeLine || isBlankOrInterludeLine2;
    const maxEndFn = parser?.computeLineMaxEndMs || computeLineMaxEndMs2;
    const metaRe = parser?.META_LINE_RE || META_LINE_RE3;
    const payloadLines = [];
    for (let i = 0; i < lyrics.length; i++) {
      const line = lyrics[i];
      if (!isUnsynced && blankCheck(line)) continue;
      const text = (line?.originalLyric || "").trim();
      if (!text || metaRe.test(text)) continue;
      if (isUnsynced) {
        payloadLines.push({ index: i, startMs: 0, endMs: 0, text });
      } else {
        const startMs = Math.max(0, Math.round(line.time || 0));
        let endMs = maxEndFn(lyrics, i);
        if (endMs - startMs > 15e3) endMs = startMs + 15e3;
        if (endMs - startMs >= 200) {
          payloadLines.push({ index: i, startMs, endMs, text });
        }
      }
    }
    return payloadLines;
  }
  function detectGlobalLrcOffsetMs(lyrics, alignedByIndex, options = {}) {
    const modelType = options.modelType ?? "nla_v3";
    const autoFixLrcOffset = options.autoFixLrcOffset !== false;
    if (modelType !== "nla_v3" || !autoFixLrcOffset) return 0;
    if (!Array.isArray(lyrics) || !alignedByIndex) return 0;
    const entries = alignedByIndex instanceof Map ? Array.from(alignedByIndex.entries()) : Object.entries(alignedByIndex).map(([k, v]) => [Number(k), v]);
    const deltas = [];
    for (const [idx, words] of entries) {
      const line = lyrics[idx];
      if (!line || !Array.isArray(words) || words.length === 0) continue;
      const origTime = typeof line._lfOrigTime === "number" ? line._lfOrigTime : typeof line._laOrigTime === "number" ? line._laOrigTime : Number(line.time) || 0;
      const dynStart = Number(words[0]?.t);
      if (!Number.isFinite(dynStart) || dynStart < 0) continue;
      deltas.push(dynStart - origTime);
    }
    if (deltas.length < 5) return 0;
    deltas.sort((a, b) => a - b);
    const median = deltas[Math.floor(deltas.length / 2)];
    if (Math.abs(median) < 1500) return 0;
    let consistent = 0;
    for (const d of deltas) {
      if (Math.abs(d - median) <= 2500) consistent++;
    }
    if (consistent / deltas.length < 0.75) return 0;
    return Math.round(median);
  }
  function readNcmCacheContiguousSize2(ucPath, fileSize, ucProps = null) {
    try {
      const idxPath = ucPath.replace(/\.uc!?$/i, ".idx");
      if (idxPath === ucPath) return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
      const raw = typeof betterncm_native !== "undefined" ? betterncm_native?.fs?.readFileText?.(idxPath) : "";
      if (!raw) return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
      const parsed = JSON.parse(raw);
      const zones = Array.isArray(parsed?.zone) ? parsed.zone : null;
      if (!zones || zones.length === 0) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
      const ranges = [];
      for (const item of zones) {
        const parts = String(item || "").trim().split(/\s+/);
        if (parts.length < 2) continue;
        const s = Number(parts[0]);
        const e = Number(parts[1]);
        if (Number.isFinite(s) && Number.isFinite(e) && e >= s) ranges.push([s, e]);
      }
      if (!ranges.length) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
      ranges.sort((a, b) => a[0] - b[0]);
      if (ranges[0][0] !== 0) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
      let mergedEnd = ranges[0][1];
      for (let i = 1; i < ranges.length; i++) {
        if (ranges[i][0] <= mergedEnd + 1) {
          if (ranges[i][1] > mergedEnd) mergedEnd = ranges[i][1];
        } else {
          break;
        }
      }
      const prefix = Math.min(fileSize, mergedEnd + 1);
      const declared = Number(parsed?.size) || fileSize;
      const target = Math.max(fileSize, declared);
      const complete = target > 0 && prefix >= target;
      if (!complete && prefix < fileSize && typeof betterncm_native !== "undefined") {
        const resolvedUcProps = ucProps || betterncm_native?.fs?.getProperties?.(ucPath);
        const idxProps = betterncm_native?.fs?.getProperties?.(idxPath);
        const ucMtime = Number(resolvedUcProps?.lastModified) || 0;
        const idxMtime = Number(idxProps?.lastModified) || 0;
        if (ucMtime > 0 && idxMtime > 0 && ucMtime > idxMtime + 1e3) {
          return { size: fileSize, complete: false, hasIdx: true, staleIdx: true };
        }
      }
      return { size: prefix, complete, hasIdx: true, staleIdx: false };
    } catch {
      return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
    }
  }
  function defaultGetCurrentPlayTimeMs() {
    try {
      if (typeof document === "undefined") return 0;
      const slider = document.querySelector(
        "footer.should-hide-under-vinyl-mode #page_pc_mini_bar .slider-default"
      );
      if (!slider) return 0;
      const input = slider.querySelector('input[type="range"]');
      const duration = Number(input?.max);
      const pct = parseFloat(slider.style.getPropertyValue("--track-precent"));
      if (duration > 0 && Number.isFinite(pct)) return Math.round(duration * pct * 10);
      if (input && Number.isFinite(input.valueAsNumber)) return Math.round(input.valueAsNumber * 1e3);
    } catch {
    }
    return 0;
  }
  function findPlayheadLineIndex2(lyrics, nowMs) {
    if (!Array.isArray(lyrics) || !lyrics.length) return 0;
    let best = 0;
    for (let i = 0; i < lyrics.length; i++) {
      if ((lyrics[i].time || 0) <= nowMs) best = i;
      else break;
    }
    return best;
  }
  function resolveCanonicalSongId(detail, nativeBridge) {
    const fromPlaying = nativeBridge?.getPlayingSongId?.();
    if (fromPlaying && String(fromPlaying) !== "0") return String(fromPlaying);
    const fromMeta = nativeBridge?.getPlayingSongMeta?.()?.songId;
    if (fromMeta && String(fromMeta) !== "0") return String(fromMeta);
    if (detail?.songId && String(detail.songId) !== "0") return String(detail.songId);
    const hashHead = String(detail?.hash || "").split("-")[0];
    if (hashHead && hashHead !== "0") return hashHead;
    return "";
  }
  function createAlignController({ getConfig: getConfig2, nativeBridge, cache, sink: sink2, parser, events: events2 }) {
    let activeGeneration = 0;
    let activeSongId = "";
    let activeLrcHash = "";
    let activeProfileId = "";
    let activeRestoreProfileId = "";
    let activeLinesRef = null;
    let activePayloadLines = null;
    let activeLocalAudioPath = "";
    let activeSubmittedCacheSize = 0;
    let activeFallbackCount = 0;
    let activeCacheRetryCount = 0;
    let activeAppliedOnce = false;
    let activeAlignedMap = /* @__PURE__ */ new Map();
    let lastPlayheadIdx = -1;
    let pollTimer = 0;
    let cacheWaitTimer = 0;
    let pendingRunResolve = null;
    function emitAlignState(payload) {
      try {
        const normalized = Object.assign({}, payload, {
          state: payload?.state || payload?.status || "idle"
        });
        events2?.emit?.("align:state", normalized);
      } catch {
      }
    }
    function resolvePendingRun(result) {
      if (pendingRunResolve) {
        const fn = pendingRunResolve;
        pendingRunResolve = null;
        fn(result);
      }
    }
    function getNcmAudioCacheDir2() {
      if (typeof nativeBridge?.getNcmAudioCacheDir === "function") {
        return nativeBridge.getNcmAudioCacheDir() || "";
      }
      if (typeof nativeBridge?.getPaths === "function") {
        return nativeBridge.getPaths()?.ncmAudioCacheDir || "";
      }
      try {
        const root = (betterncm_native?.app?.datapath?.() || "").replace(/\//g, "\\").replace(/\\+$/, "");
        if (!root) return "";
        const idx = root.lastIndexOf("\\");
        const base = idx > 0 ? root.slice(0, idx) : root;
        return `${base}\\Data\\Local\\NetEase\\CloudMusic\\Cache\\Cache`;
      } catch {
        return "";
      }
    }
    function getModelDirForProfile2(profileId) {
      if (typeof nativeBridge?.getModelDir === "function") {
        return nativeBridge.getModelDir(profileId) || "";
      }
      const paths = nativeBridge?.getPaths?.();
      let modelsRoot = paths?.modelsRoot || "";
      if (!modelsRoot) {
        try {
          const dp = (betterncm_native?.app?.datapath?.() || "").replace(/\//g, "\\").replace(/\\+$/, "");
          if (dp) modelsRoot = `${dp}\\LyricForge\\models`;
        } catch {
        }
      }
      if (!modelsRoot) return "";
      const sub = profileId === "sense_voice" ? "sense-voice-small" : "nla-v3";
      return `${modelsRoot}\\${sub}`;
    }
    function configureNativeProfile(profileId) {
      if (!nativeBridge?.checkNativeAvailable?.()) return;
      if (typeof nativeBridge.configureModel === "function") {
        nativeBridge.configureModel(profileId);
        return;
      }
      const cfg = getConfig2?.() || {};
      if (typeof nativeBridge.syncNativeConfig === "function") {
        const overrideCfg = Object.assign({}, cfg, {
          align: Object.assign({}, cfg.align, { modelType: profileId })
        });
        nativeBridge.syncNativeConfig(overrideCfg);
        return;
      }
      const modelDir = getModelDirForProfile2(profileId);
      nativeBridge.nativeCall("lyricforge.configure", [
        JSON.stringify({
          modelType: profileId,
          modelDir,
          numThreads: cfg.align?.numThreads ?? 2,
          idleUnloadSec: Math.max(60, (cfg.align?.idleUnloadMin ?? 5) * 60)
        })
      ]);
    }
    function restoreNativeProfileIfNeeded() {
      if (activeRestoreProfileId) {
        const restoreTo = activeRestoreProfileId;
        activeRestoreProfileId = "";
        configureNativeProfile(restoreTo);
      }
    }
    function findBestCacheAudio2(songId) {
      if (!songId) return null;
      const hasBridgeFinder = typeof nativeBridge?.findBestCacheAudio === "function";
      if (hasBridgeFinder) {
        const found = nativeBridge.findBestCacheAudio(songId);
        if (found) return found;
      }
      const cacheDir = getNcmAudioCacheDir2();
      if (!cacheDir) return null;
      try {
        if (!hasBridgeFinder) {
          const files = typeof betterncm_native !== "undefined" && betterncm_native?.fs?.readDir?.(cacheDir) || [];
          const prefix = `${songId}-`;
          let best = null;
          for (const f of files) {
            const idx = Math.max(f.lastIndexOf("\\"), f.lastIndexOf("/"));
            const name = idx >= 0 ? f.slice(idx + 1) : f;
            if (!name.startsWith(prefix)) continue;
            if (!name.endsWith(".uc") && !name.endsWith(".uc!")) continue;
            const props = betterncm_native?.fs?.getProperties?.(f);
            const fileSize = Number(props?.size) || 0;
            const { size, complete, hasIdx, staleIdx } = readNcmCacheContiguousSize2(f, fileSize, props);
            if (!best || size > best.size) {
              best = { path: f, size, fileSize, complete, hasIdx, staleIdx: Boolean(staleIdx) };
            }
          }
          if (best) return best;
        }
        const nativePath = nativeBridge?.nativeCall?.("lyricforge.find_audio", [
          String(songId),
          cacheDir
        ]);
        if (nativePath && typeof nativePath === "string") {
          const props = betterncm_native?.fs?.getProperties?.(nativePath);
          const fileSize = Number(props?.size) || 0;
          const isUc = /\.uc!?$/i.test(nativePath);
          const { size, complete, hasIdx, staleIdx } = isUc ? readNcmCacheContiguousSize2(nativePath, fileSize, props) : { size: fileSize, complete: fileSize > 0, hasIdx: false, staleIdx: false };
          return { path: nativePath, size, fileSize, complete, hasIdx, staleIdx: Boolean(staleIdx) };
        }
        return null;
      } catch {
        return null;
      }
    }
    function stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = 0;
      }
    }
    function stopCacheWait() {
      if (cacheWaitTimer) {
        clearInterval(cacheWaitTimer);
        cacheWaitTimer = 0;
      }
    }
    const preAligner = createPreAligner({
      getConfig: getConfig2,
      nativeBridge,
      cache,
      getNcmAudioCacheDir: getNcmAudioCacheDir2,
      findBestCacheAudio: findBestCacheAudio2,
      isMainBusy: () => !!(pollTimer || cacheWaitTimer),
      getActiveSongId: () => activeSongId
    });
    function stopAll() {
      stopPolling();
      stopCacheWait();
      preAligner.stopPreAlign();
      restoreNativeProfileIfNeeded();
      activeGeneration = 0;
      if (nativeBridge?.checkNativeAvailable?.()) {
        nativeBridge.nativeCall("lyricforge.cancel");
      }
      resolvePendingRun({ ok: false, reason: "cancelled" });
    }
    function getPlayTimeMs() {
      if (typeof nativeBridge?.getCurrentPlayTimeMs === "function") {
        return nativeBridge.getCurrentPlayTimeMs();
      }
      return defaultGetCurrentPlayTimeMs();
    }
    function prepareDetailForSink(detail, alignedByIndex, profileId) {
      const cfg = getConfig2?.() || {};
      const wasUnsynced = !!detail?.unsynced;
      const lyrics = detail?.lyrics || [];
      let baseLyrics = lyrics;
      let hint = "";
      let globalOffsetMs = 0;
      if (wasUnsynced) {
        const times = new Array(lyrics.length).fill(-1);
        for (let i = 0; i < lyrics.length; i++) {
          const ws = alignedByIndex.get(i);
          if (Array.isArray(ws) && ws.length > 0 && Number.isFinite(Number(ws[0]?.t))) {
            times[i] = Math.max(0, Math.round(Number(ws[0].t)));
          }
        }
        const firstValid = times.findIndex((t) => t >= 0);
        if (firstValid < 0) return { ok: false };
        for (let i = 0; i < firstValid; i++) times[i] = 0;
        for (let i = firstValid + 1; i < times.length; i++) {
          if (times[i] >= 0) continue;
          let next = i + 1;
          while (next < times.length && times[next] < 0) next++;
          const prevT2 = times[i - 1];
          if (next < times.length) {
            const span = next - (i - 1);
            times[i] = Math.round(prevT2 + (times[next] - prevT2) / span);
          } else {
            times[i] = prevT2 + 2e3;
          }
        }
        let prevT = 0;
        for (let i = 0; i < times.length; i++) {
          if (times[i] < prevT) times[i] = prevT;
          prevT = times[i];
        }
        baseLyrics = lyrics.map((line, idx) => Object.assign({}, line, { time: times[idx] }));
        hint = "NLA v3 \u5DF2\u4E3A\u65E0\u65F6\u95F4\u8F74\u6B4C\u8BCD\u751F\u6210\u9010\u5B57\u65F6\u95F4\u8F74";
      } else {
        globalOffsetMs = detectGlobalLrcOffsetMs(lyrics, alignedByIndex, {
          modelType: profileId,
          autoFixLrcOffset: cfg.align?.autoFixLrcOffset !== false
        });
        if (globalOffsetMs !== 0) {
          const blankCheck = parser?.isBlankOrInterludeLine || isBlankOrInterludeLine2;
          baseLyrics = lyrics.map((line, idx) => {
            const origTime = typeof line._lfOrigTime === "number" ? line._lfOrigTime : typeof line._laOrigTime === "number" ? line._laOrigTime : Number(line.time) || 0;
            const words = alignedByIndex.get(idx);
            let newTime;
            if (Array.isArray(words) && words.length > 0 && Number.isFinite(Number(words[0]?.t))) {
              newTime = Math.max(0, Math.round(Number(words[0].t)));
            } else if (blankCheck(line) && idx === 0 && origTime <= 1e3) {
              newTime = origTime;
            } else {
              newTime = Math.max(0, Math.round(origTime + globalOffsetMs));
            }
            return Object.assign({}, line, { _lfOrigTime: origTime, time: newTime });
          });
          let prevT = 0;
          for (let i = 0; i < baseLyrics.length; i++) {
            if (baseLyrics[i].time < prevT) baseLyrics[i].time = prevT;
            prevT = baseLyrics[i].time;
          }
          for (let i = 0; i < baseLyrics.length - 1; i++) {
            const cur = baseLyrics[i];
            const nxt = baseLyrics[i + 1];
            const gap = Math.max(0, nxt.time - cur.time);
            if (blankCheck(cur) || typeof cur.duration === "number" && cur.duration > gap) {
              cur.duration = gap;
            }
          }
          const secStr = (globalOffsetMs > 0 ? "+" : "") + (globalOffsetMs / 1e3).toFixed(1) + "s";
          hint = `NLA v3 \u5DF2\u81EA\u52A8\u7EA0\u504F\u9519\u8F74 LRC\uFF08${secStr}\uFF09`;
        }
      }
      const detailForSink = Object.assign({}, detail, { lyrics: baseLyrics });
      return { ok: true, detailForSink, wasUnsynced, globalOffsetMs, hint };
    }
    function applyToSink(detail, alignedByIndex, songId, profileId) {
      if (!detail || !Array.isArray(detail.lyrics) || !sink2?.applyAlignedWords) return false;
      const prep = prepareDetailForSink(detail, alignedByIndex, profileId);
      if (!prep.ok) return false;
      const applied = sink2.applyAlignedWords(prep.detailForSink, alignedByIndex, {
        songId,
        modelType: profileId,
        wasUnsynced: prep.wasUnsynced,
        globalOffsetMs: prep.globalOffsetMs,
        baseLyrics: prep.detailForSink.lyrics,
        hint: prep.hint
      });
      if (applied && prep.hint) {
        emitAlignState({ songId, state: "done", hint: prep.hint });
      }
      return !!applied;
    }
    async function saveAlignedCache(songId, profileId, lrcHash, alignedMap, { partial, totalLines, audioSize, removePreAlign = false }) {
      if (!cache?.updateSongCacheBranch || !songId || !alignedMap || alignedMap.size === 0) return;
      const linesObj = {};
      alignedMap.forEach((words, idx) => {
        linesObj[String(idx)] = words;
      });
      await cache.updateSongCacheBranch(songId, (doc) => {
        if (!doc.aligned || typeof doc.aligned !== "object") {
          doc.aligned = {};
        }
        doc.aligned[profileId] = {
          lrcHash,
          partial: !!partial,
          totalLines: totalLines || 0,
          audioSize: audioSize || 0,
          lines: linesObj,
          savedAt: Date.now()
        };
        if (removePreAlign && doc.preAligned && typeof doc.preAligned === "object") {
          delete doc.preAligned[profileId];
        }
        return doc;
      });
    }
    function submitCurrentTrack(audioPath, cacheSizeSnapshot) {
      if (!activeLinesRef || !activePayloadLines || !activePayloadLines.length) return false;
      const nowMs = getPlayTimeMs();
      const playheadIdx = findPlayheadLineIndex2(activeLinesRef.lyrics, nowMs);
      lastPlayheadIdx = playheadIdx;
      activeLocalAudioPath = audioPath || "";
      activeSubmittedCacheSize = cacheSizeSnapshot || 0;
      activeFallbackCount = 0;
      activeAppliedOnce = false;
      activeAlignedMap = /* @__PURE__ */ new Map();
      const submitRes = nativeBridge.nativeCallJson("lyricforge.submit", [
        JSON.stringify({
          songId: activeSongId,
          audioPath: activeLocalAudioPath,
          cacheDir: getNcmAudioCacheDir2(),
          playheadIdx,
          unsynced: activeLinesRef?.unsynced ? 1 : 0,
          useVocalSep: Boolean(getConfig2?.()?.align?.useVocalSep),
          lines: activePayloadLines
        })
      ]);
      if (submitRes && submitRes.ok && submitRes.generation) {
        activeGeneration = submitRes.generation;
        emitAlignState({ songId: activeSongId, state: "running", hint: "", error: "" });
        startPolling();
        return true;
      }
      return false;
    }
    function waitForCacheAndSubmit(songId, isUpgradeRetry) {
      stopCacheWait();
      const expectedSongId = songId;
      const expectedDetail = activeLinesRef;
      const baselineSize = isUpgradeRetry ? activeSubmittedCacheSize : 0;
      let ticks = 0;
      let lastSeenSize = baselineSize;
      let stableTicks = 0;
      let noGrowthTicks = 0;
      const isInitialZeroUpgrade = isUpgradeRetry && activeAlignedMap.size === 0;
      const maxTicks = isUpgradeRetry ? isInitialZeroUpgrade ? 45 : 180 : 45;
      const intervalMs = isUpgradeRetry ? isInitialZeroUpgrade ? 1e3 : 2e3 : 1e3;
      if (!isUpgradeRetry) {
        emitAlignState({ songId: expectedSongId, state: "running", hint: "\u6B63\u5728\u7B49\u5F85\u97F3\u9891\u7F13\u5B58\u5C31\u7EEA..." });
      } else if (isInitialZeroUpgrade) {
        emitAlignState({ songId: expectedSongId, state: "running", hint: "\u97F3\u9891\u7F13\u51B2\u4E2D\uFF0C\u7B49\u5F85\u8DB3\u591F\u7247\u6BB5\u540E\u81EA\u52A8\u5BF9\u9F50..." });
      }
      cacheWaitTimer = setInterval(function() {
        if (activeSongId !== expectedSongId || activeLinesRef !== expectedDetail) {
          stopCacheWait();
          resolvePendingRun({ ok: false, reason: "song_changed" });
          return;
        }
        ticks++;
        const found = findBestCacheAudio2(expectedSongId);
        const curSize = found ? found.size : 0;
        if (!isUpgradeRetry) {
          const isUnsynced = !!expectedDetail?.unsynced;
          if (isUnsynced) {
            if (curSize > 262144) {
              if (curSize === lastSeenSize) stableTicks++;
              else stableTicks = 0;
              lastSeenSize = curSize;
              if (stableTicks >= 3 || ticks >= 20 && curSize > 1048576) {
                stopCacheWait();
                if (!submitCurrentTrack("", curSize)) {
                  restoreNativeProfileIfNeeded();
                  resolvePendingRun({ ok: false, reason: "submit_failed" });
                }
                return;
              }
            }
          } else {
            if (curSize > 262144) {
              stopCacheWait();
              if (!submitCurrentTrack("", curSize)) {
                restoreNativeProfileIfNeeded();
                resolvePendingRun({ ok: false, reason: "submit_failed" });
              }
              return;
            }
            if (curSize > 65536) {
              if (curSize === lastSeenSize) stableTicks++;
              else stableTicks = 0;
              lastSeenSize = curSize;
              if (stableTicks >= 2) {
                stopCacheWait();
                if (!submitCurrentTrack("", curSize)) {
                  restoreNativeProfileIfNeeded();
                  resolvePendingRun({ ok: false, reason: "submit_failed" });
                }
                return;
              }
            }
          }
        } else {
          if (curSize > baselineSize + 262144) {
            noGrowthTicks = 0;
            if (curSize === lastSeenSize) stableTicks++;
            else stableTicks = 0;
            lastSeenSize = curSize;
            const minJump = activeAlignedMap.size === 0 ? Math.max(1048576, Math.round(baselineSize * 0.5)) : Math.max(4194304, Math.round(baselineSize * 0.5));
            const grewEnough = curSize - baselineSize >= minJump;
            if (stableTicks >= 2 || grewEnough || ticks >= maxTicks - 1) {
              stopCacheWait();
              activeCacheRetryCount++;
              if (!submitCurrentTrack("", curSize)) {
                restoreNativeProfileIfNeeded();
                resolvePendingRun({ ok: false, reason: "submit_failed" });
              }
              return;
            }
          } else if (isInitialZeroUpgrade) {
            noGrowthTicks++;
          }
        }
        const stalledOnEmpty = isInitialZeroUpgrade && noGrowthTicks >= 20;
        if (ticks >= maxTicks || stalledOnEmpty) {
          stopCacheWait();
          restoreNativeProfileIfNeeded();
          if (!isUpgradeRetry) {
            const hint = "\u7B49\u5F85\u97F3\u9891\u7F13\u5B58\u8D85\u65F6\uFF0C\u8BF7\u786E\u8BA4\u6B4C\u66F2\u5DF2\u5F00\u59CB\u64AD\u653E";
            emitAlignState({ songId: expectedSongId, state: "error", error: hint, hint });
            resolvePendingRun({ ok: false, reason: hint });
          } else {
            const total = activePayloadLines ? activePayloadLines.length : 0;
            const isPartial = activeFallbackCount > 0 || total > 0 && activeAlignedMap.size < total;
            if (activeLrcHash && activeAlignedMap.size > 0) {
              saveAlignedCache(expectedSongId, activeProfileId, activeLrcHash, activeAlignedMap, {
                partial: isPartial,
                totalLines: total,
                audioSize: activeSubmittedCacheSize
              }).catch(() => {
              });
            }
            if (activeAlignedMap.size === 0) {
              emitAlignState({
                songId: expectedSongId,
                state: "error",
                error: "\u5BF9\u9F50\u672A\u4EA7\u51FA\u6709\u6548\u8BCD\u65F6\u95F4\u8F74",
                hint: "",
                alignedCount: 0,
                totalCount: total
              });
            }
            resolvePendingRun({
              ok: activeAlignedMap.size > 0,
              alignedCount: activeAlignedMap.size,
              partial: isPartial,
              reason: activeAlignedMap.size > 0 ? "" : "\u5BF9\u9F50\u672A\u4EA7\u51FA\u6709\u6548\u8BCD\u65F6\u95F4\u8F74"
            });
            preAligner.schedulePreAlignNext(3e3);
          }
        }
      }, intervalMs);
    }
    function startPolling() {
      stopPolling();
      let idleErrCheckTicks = 0;
      pollTimer = setInterval(function() {
        if (!activeGeneration || !activeLinesRef) {
          stopPolling();
          return;
        }
        const nowMs = getPlayTimeMs();
        const curIdx = findPlayheadLineIndex2(activeLinesRef.lyrics, nowMs);
        if (curIdx !== lastPlayheadIdx) {
          lastPlayheadIdx = curIdx;
          nativeBridge.nativeCall("lyricforge.playhead", [curIdx]);
        }
        const res = nativeBridge.nativeCallJson("lyricforge.poll");
        if (!res || res.generation !== activeGeneration) return;
        let nearPlayhead = false;
        let hasNewLines = false;
        if (Array.isArray(res.lines) && res.lines.length > 0) {
          for (const item of res.lines) {
            if (!item || typeof item.index !== "number") continue;
            if (item.usedModel === false) activeFallbackCount++;
            if (Array.isArray(item.words) && item.words.length > 0) {
              activeAlignedMap.set(item.index, item.words);
              hasNewLines = true;
              if (item.index >= curIdx - 1 && item.index <= curIdx + 3) {
                nearPlayhead = true;
              }
            }
          }
        }
        const hasRnpPatchApi = typeof window !== "undefined" && Boolean(
          window.RNPN?.lyrics && typeof window.RNPN.lyrics.snapshot === "function" && typeof window.RNPN.lyrics.patch === "function"
        );
        if (hasNewLines && (!activeAppliedOnce || nearPlayhead || res.done || hasRnpPatchApi && !activeLinesRef?.unsynced)) {
          activeAppliedOnce = true;
          applyToSink(activeLinesRef, activeAlignedMap, activeSongId, activeProfileId);
        } else if (res.done && activeAlignedMap.size > 0) {
          applyToSink(activeLinesRef, activeAlignedMap, activeSongId, activeProfileId);
        }
        if (!res.done && res.alignedCount === 0 && !hasNewLines) {
          idleErrCheckTicks++;
          if (idleErrCheckTicks >= 8) {
            idleErrCheckTicks = 0;
            const st = nativeBridge.nativeCallJson("lyricforge.status");
            if (st && !st.busy && st.lastError) {
              stopPolling();
              if (!activeLocalAudioPath && activeCacheRetryCount < MAX_CACHE_UPGRADE_RETRIES) {
                waitForCacheAndSubmit(activeSongId, true);
              } else {
                restoreNativeProfileIfNeeded();
                emitAlignState({ songId: activeSongId, state: "error", error: st.lastError, hint: st.lastError });
                resolvePendingRun({ ok: false, reason: st.lastError });
              }
              return;
            }
          }
        } else {
          idleErrCheckTicks = 0;
        }
        if (res.done) {
          stopPolling();
          const cacheSnap = !activeLocalAudioPath ? findBestCacheAudio2(activeSongId) : null;
          const nativePartialAudio = Boolean(res.partialAudio);
          const cacheGrewSinceSubmit = Boolean(
            cacheSnap && cacheSnap.size > activeSubmittedCacheSize + 65536
          );
          const missingIdxIncomplete = Boolean(
            cacheSnap && cacheSnap.hasIdx === false && activeFallbackCount > 0 && (nativePartialAudio || activeAlignedMap.size === 0 || cacheGrewSinceSubmit)
          );
          const idxIncomplete = Boolean(
            cacheSnap && !cacheSnap.complete && !(cacheSnap.staleIdx && res.partialAudio === false && activeAlignedMap.size > 0)
          );
          const cacheIncomplete = Boolean(
            idxIncomplete || nativePartialAudio || missingIdxIncomplete
          );
          if ((cacheIncomplete || !cacheSnap && activeFallbackCount > 0) && !activeLocalAudioPath && activeCacheRetryCount < MAX_CACHE_UPGRADE_RETRIES) {
            const total = activePayloadLines ? activePayloadLines.length : 0;
            if (activeLrcHash && activeAlignedMap.size > 0) {
              saveAlignedCache(activeSongId, activeProfileId, activeLrcHash, activeAlignedMap, {
                partial: true,
                totalLines: total,
                audioSize: activeSubmittedCacheSize
              }).catch(() => {
              });
            }
            waitForCacheAndSubmit(activeSongId, true);
          } else {
            const total = activePayloadLines ? activePayloadLines.length : 0;
            const isPartial = cacheIncomplete || activeFallbackCount > 0 || total > 0 && activeAlignedMap.size < total;
            const doneSongId = activeSongId;
            const doneProfileId = activeProfileId;
            const doneCount = activeAlignedMap.size;
            const finish = () => {
              restoreNativeProfileIfNeeded();
              emitAlignState({
                songId: doneSongId,
                state: doneCount > 0 ? "done" : "error",
                error: doneCount > 0 ? "" : "\u5BF9\u9F50\u672A\u4EA7\u51FA\u6709\u6548\u8BCD\u65F6\u95F4\u8F74",
                alignedCount: doneCount,
                totalCount: total
              });
              resolvePendingRun({
                ok: doneCount > 0,
                songId: doneSongId,
                modelType: doneProfileId,
                alignedCount: doneCount,
                totalCount: total,
                partial: isPartial,
                reason: doneCount > 0 ? "" : "\u5BF9\u9F50\u672A\u4EA7\u51FA\u6709\u6548\u8BCD\u65F6\u95F4\u8F74"
              });
              preAligner.schedulePreAlignNext(3e3);
            };
            if (activeLrcHash && doneCount > 0) {
              saveAlignedCache(doneSongId, doneProfileId, activeLrcHash, activeAlignedMap, {
                partial: isPartial,
                totalLines: total,
                audioSize: activeSubmittedCacheSize
              }).then(finish).catch(finish);
            } else {
              finish();
            }
          }
        }
      }, 250);
    }
    async function runAlignForDetail(detail, { force = false, preferModel = "" } = {}) {
      const cfg = getConfig2?.() || {};
      const configProfileId = cfg.align?.modelType || "nla_v3";
      const targetProfileId = preferModel || configProfileId;
      if (!force && !cfg.align?.enabled) {
        return { ok: false, reason: "\u5BF9\u9F50\u529F\u80FD\u672A\u542F\u7528" };
      }
      preAligner.stopPreAlign();
      const targetDetail = detail || (typeof window !== "undefined" ? window.currentLyrics : null);
      const lyrics = targetDetail?.lyrics;
      const isUnsynced = !!targetDetail?.unsynced;
      if (!targetDetail || !Array.isArray(lyrics) || lyrics.length === 0) {
        stopPolling();
        stopCacheWait();
        restoreNativeProfileIfNeeded();
        activeGeneration = 0;
        preAligner.schedulePreAlignNext(3500);
        return { ok: false, reason: "\u5F53\u524D\u6B4C\u66F2\u65E0\u6B4C\u8BCD" };
      }
      if (!force) {
        const alreadyKaraoke = lyrics.some(
          (l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0
        );
        if (alreadyKaraoke) {
          stopPolling();
          stopCacheWait();
          restoreNativeProfileIfNeeded();
          activeGeneration = 0;
          preAligner.schedulePreAlignNext(3500);
          return { ok: true, skipped: true, reason: "already_karaoke" };
        }
      }
      const songId = resolveCanonicalSongId(targetDetail, nativeBridge);
      if (!songId) {
        return { ok: false, reason: "\u65E0\u6CD5\u8BC6\u522B\u5F53\u524D\u6B4C\u66F2 ID" };
      }
      const computeHashFn = parser?.computeLrcHash || fallbackComputeLrcHash;
      const lrcHash = computeHashFn(lyrics, isUnsynced);
      const payloadLines = extractPlainLineEntries(lyrics, isUnsynced, parser);
      if (payloadLines.length === 0) {
        return { ok: false, reason: "\u6CA1\u6709\u53EF\u5BF9\u9F50\u7684\u6709\u6548\u6B4C\u8BCD\u884C" };
      }
      if (!force && cache?.readSongCache) {
        const doc = await Promise.resolve(cache.readSongCache(songId));
        let cachedRec = null;
        let cachedProfileId = targetProfileId;
        if (doc?.aligned && typeof doc.aligned === "object") {
          for (const pid of getProfileIdsOrdered(targetProfileId)) {
            const rec = doc.aligned[pid];
            if (rec && rec.lrcHash === lrcHash && rec.lines && Object.keys(rec.lines).length > 0) {
              cachedRec = rec;
              cachedProfileId = pid;
              break;
            }
          }
        }
        if (cachedRec) {
          const map = /* @__PURE__ */ new Map();
          for (const k of Object.keys(cachedRec.lines)) {
            map.set(Number(k), cachedRec.lines[k]);
          }
          if (map.size > 0) {
            const looksIncomplete = !!cachedRec.partial || payloadLines.length >= 4 && map.size < payloadLines.length - 1 && map.size < Math.ceil(payloadLines.length * 0.85);
            activeSongId = songId;
            applyToSink(targetDetail, map, songId, cachedProfileId);
            if (!looksIncomplete || isUnsynced && targetProfileId !== "nla_v3") {
              preAligner.schedulePreAlignNext(3500);
              return { ok: true, fromCache: true, alignedCount: map.size, songId };
            }
            stopPolling();
            stopCacheWait();
            resolvePendingRun({ ok: false, reason: "superseded" });
            activeProfileId = targetProfileId;
            activeLrcHash = lrcHash;
            activeLinesRef = targetDetail;
            activePayloadLines = payloadLines;
            activeLocalAudioPath = "";
            activeSubmittedCacheSize = cachedRec.audioSize || 0;
            activeFallbackCount = Math.max(1, payloadLines.length - map.size);
            activeCacheRetryCount = 0;
            activeAlignedMap = map;
            activeAppliedOnce = true;
            const curAudio = findBestCacheAudio2(songId);
            if (curAudio && curAudio.size > Math.max(262144, activeSubmittedCacheSize + 262144)) {
              submitCurrentTrack("", curAudio.size);
            } else {
              waitForCacheAndSubmit(songId, true);
            }
            return { ok: true, fromCache: true, partial: true, alignedCount: map.size, songId };
          }
        }
        let preCached = null;
        let preProfileId = targetProfileId;
        if (doc?.preAligned && typeof doc.preAligned === "object") {
          for (const pid of getProfileIdsOrdered(targetProfileId)) {
            const pre = doc.preAligned[pid];
            if (pre && Array.isArray(pre.items) && pre.items.length > 0) {
              preCached = pre;
              preProfileId = pid;
              break;
            }
          }
        }
        if (preCached) {
          const preMap = matchPreAlignItemsToLyrics(preCached.items, lyrics);
          if (preMap.size > 0) {
            applyToSink(targetDetail, preMap, songId, preProfileId);
            if (!preCached.partial || isUnsynced && targetProfileId !== "nla_v3") {
              activeSongId = songId;
              await saveAlignedCache(songId, preProfileId, lrcHash, preMap, {
                partial: !!preCached.partial,
                totalLines: payloadLines.length,
                audioSize: preCached.audioSize || 0,
                removePreAlign: true
              });
              preAligner.schedulePreAlignNext(3500);
              return { ok: true, fromCache: true, preAligned: true, alignedCount: preMap.size, songId };
            }
            stopPolling();
            stopCacheWait();
            resolvePendingRun({ ok: false, reason: "superseded" });
            activeSongId = songId;
            activeProfileId = targetProfileId;
            activeLrcHash = lrcHash;
            activeLinesRef = targetDetail;
            activePayloadLines = payloadLines;
            activeLocalAudioPath = "";
            activeSubmittedCacheSize = preCached.audioSize || 0;
            activeFallbackCount = Math.max(1, payloadLines.length - preMap.size);
            activeCacheRetryCount = 0;
            activeAppliedOnce = true;
            activeAlignedMap = preMap;
            await cache?.updateSongCacheBranch?.(songId, (d) => {
              if (d?.preAligned) delete d.preAligned[preProfileId];
              return d;
            });
            if (nativeBridge?.checkNativeAvailable?.()) {
              const curSt = nativeBridge.nativeCallJson("lyricforge.status");
              if (curSt && curSt.modelReady) {
                waitForCacheAndSubmit(songId, true);
              }
            }
            return { ok: true, fromCache: true, partial: true, alignedCount: preMap.size, songId };
          }
        }
      }
      if (isUnsynced && targetProfileId !== "nla_v3") {
        stopPolling();
        stopCacheWait();
        restoreNativeProfileIfNeeded();
        activeGeneration = 0;
        preAligner.schedulePreAlignNext(3500);
        return { ok: false, reason: "\u65E0\u65F6\u95F4\u8F74\u76F2\u5BF9\u9F50\u4EC5\u652F\u6301 NLA v3 \u6A21\u578B" };
      }
      if (!nativeBridge?.checkNativeAvailable?.()) {
        return { ok: false, reason: "\u539F\u751F\u5BF9\u9F50\u6A21\u5757\u672A\u5C31\u7EEA" };
      }
      let st = nativeBridge.nativeCallJson("lyricforge.status");
      const needTempSwitch = preferModel && st && st.modelType !== targetProfileId;
      if (needTempSwitch) {
        activeRestoreProfileId = configProfileId;
        configureNativeProfile(targetProfileId);
        st = nativeBridge.nativeCallJson("lyricforge.status");
      }
      if (!st || !st.modelReady) {
        restoreNativeProfileIfNeeded();
        const reason = targetProfileId === "nla_v3" ? "NLA v3 \u672A\u5C31\u7EEA\uFF0C\u5DF2\u8DF3\u8FC7\u9010\u5B57\u76F2\u5BF9\u9F50" : "\u5BF9\u9F50\u6A21\u578B\u672A\u4E0B\u8F7D\u6216\u672A\u5C31\u7EEA";
        emitAlignState({ songId, state: "idle", hint: reason });
        return { ok: false, reason };
      }
      stopPolling();
      stopCacheWait();
      resolvePendingRun({ ok: false, reason: "superseded" });
      let localAudioPath = "";
      const resolved = nativeBridge.resolveAudioSource?.(songId) || {};
      if (resolved.audioPath && !/\.uc!?$/i.test(resolved.audioPath)) {
        localAudioPath = resolved.audioPath;
      }
      activeSongId = songId;
      activeProfileId = targetProfileId;
      activeLrcHash = lrcHash;
      activeLinesRef = targetDetail;
      activePayloadLines = payloadLines;
      activeCacheRetryCount = 0;
      return new Promise((resolve) => {
        pendingRunResolve = resolve;
        if (localAudioPath) {
          if (!submitCurrentTrack(localAudioPath, 0)) {
            restoreNativeProfileIfNeeded();
            resolvePendingRun({ ok: false, reason: "\u63D0\u4EA4\u539F\u751F\u5BF9\u9F50\u4EFB\u52A1\u5931\u8D25" });
          }
          return;
        }
        const cachedAudio = findBestCacheAudio2(songId);
        const cacheSize = cachedAudio ? cachedAudio.size : Number(resolved.cacheSize) || 0;
        if (cacheSize > 262144) {
          if (!submitCurrentTrack("", cacheSize)) {
            restoreNativeProfileIfNeeded();
            resolvePendingRun({ ok: false, reason: "\u63D0\u4EA4\u539F\u751F\u5BF9\u9F50\u4EFB\u52A1\u5931\u8D25" });
          }
        } else {
          waitForCacheAndSubmit(songId, false);
        }
      });
    }
    function handleLyricsUpdated2(evOrDetail) {
      const detail = evOrDetail?.detail || evOrDetail || (typeof window !== "undefined" ? window.currentLyrics : null);
      return runAlignForDetail(detail, { force: false });
    }
    async function realignCurrentTrack({ force = true, preferModel = "" } = {}) {
      const detail = typeof window !== "undefined" ? window.currentLyrics : null;
      return runAlignForDetail(detail, { force, preferModel });
    }
    return {
      handleLyricsUpdated: handleLyricsUpdated2,
      realignCurrentTrack,
      stopAll,
      preAlignNext: (delayMs = 3500) => preAligner.schedulePreAlignNext(delayMs)
    };
  }

  // src/ui/topbar.js
  var ACTIVE_TASK_STRINGS = {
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
    active: true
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
      generate: "\u6B4C\u8BCD\u751F\u6210",
      align: "\u9010\u5B57\u5BF9\u9F50",
      translate: "\u6B4C\u8BCD\u7FFB\u8BD1",
      romanize: "\u97F3\u8BD1\u6CE8\u97F3"
    };
    const label = names[key] || key;
    const status = typeof val === "string" ? val : val && typeof val === "object" ? val.status : "";
    if (status === "preparing_audio") return `${label}\uFF08\u97F3\u9891\u7F16\u7801\u4E2D\uFF09`;
    if (status === "decoding") return `${label}\uFF08\u89E3\u7801\u97F3\u9891\u4E2D\uFF09`;
    if (status === "separating") return `${label}\uFF08\u4EBA\u58F0\u5206\u79BB\u4E2D\uFF09`;
    if (status === "vad") return `${label}\uFF08\u8BED\u97F3\u68C0\u6D4B\u4E2D\uFF09`;
    if (status === "transcribing") return `${label}\uFF08\u8BED\u97F3\u8BC6\u522B\u4E2D\uFF09`;
    if (status === "polishing") return `${label}\uFF08\u6DA6\u8272\u65AD\u53E5\u4E2D\uFF09`;
    if (val && typeof val === "object" && val.stageLabel) {
      return `${label}\uFF08${val.stageLabel}\uFF09`;
    }
    return `${label}\u4E2D\u2026`;
  }
  function createTopbar({ publicApi: publicApi2 = null, getPublicApi = null, getConfig: getConfig2 = null } = {}) {
    const el = document.createElement("div");
    el.className = "lf-topbar";
    const head = document.createElement("div");
    head.className = "lf-topbar-head";
    const songInfo = document.createElement("div");
    songInfo.className = "lf-song-info";
    const titleEl = document.createElement("div");
    titleEl.className = "lf-song-title";
    titleEl.textContent = "\u672A\u68C0\u6D4B\u5230\u6B63\u5728\u64AD\u653E\u7684\u6B4C\u66F2";
    const artistEl = document.createElement("div");
    artistEl.className = "lf-song-artist";
    songInfo.appendChild(titleEl);
    songInfo.appendChild(artistEl);
    const chipGroup = document.createElement("div");
    chipGroup.className = "lf-chip-group";
    const badgePure = createBadge("\u7EAF\u97F3\u4E50", "warn");
    const badgeUnsynced = createBadge("\u65E0\u65F6\u95F4\u8F74", "muted");
    const badgeKaraoke = createBadge("\u539F\u751F\u9010\u5B57", "ok");
    const badgeAmll = createBadge("AMLL", "ok");
    const badgeGen = createBadge("\u5DF2\u751F\u6210", "muted");
    const badgeAlign = createBadge("\u5DF2\u5BF9\u9F50", "muted");
    const badgeTrans = createBadge("\u5DF2\u8BD1", "muted");
    const badgeRoma = createBadge("\u5DF2\u97F3\u8BD1", "muted");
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
      return (typeof getPublicApi === "function" ? getPublicApi() : null) || publicApi2 || (typeof window !== "undefined" ? window.LyricForge : null) || null;
    }
    function ensureSubscribed() {
      const api = resolvePublicApi();
      if (!api) return null;
      if (api !== subscribedApi) {
        if (typeof unsubscribe === "function") {
          try {
            unsubscribe();
          } catch {
          }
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
            transientError = err?.message || String(err || "\u64CD\u4F5C\u6267\u884C\u5931\u8D25");
            refresh();
          });
        }
      } catch (err) {
        transientError = err?.message || String(err || "\u64CD\u4F5C\u6267\u884C\u5931\u8D25");
      }
      refresh();
    }
    const btnGenerate = createButton(
      "\u751F\u6210\u6B4C\u8BCD",
      () => invokeAction((api) => api?.actions?.generate?.({ force: true })),
      { variant: "primary" }
    );
    const btnTranslate = createButton(
      "\u7FFB\u8BD1",
      () => invokeAction((api) => api?.actions?.translate?.({ force: true }))
    );
    const btnRomanize = createButton(
      "\u97F3\u8BD1",
      () => invokeAction((api) => api?.actions?.romanize?.({ force: true }))
    );
    const btnRealign = createButton(
      "\u91CD\u65B0\u5BF9\u9F50",
      () => invokeAction((api) => api?.actions?.realign?.({ force: true }))
    );
    const btnCancel = createButton(
      "\u53D6\u6D88\u4EFB\u52A1",
      () => invokeAction((api) => api?.actions?.cancel?.()),
      { variant: "danger" }
    );
    const btnClearCache = createButton(
      "\u6E05\u9664\u7F13\u5B58",
      () => invokeAction((api) => api?.actions?.clearCurrentSongCache?.()),
      { variant: "danger" }
    );
    const rightActionsEl = document.createElement("div");
    rightActionsEl.className = "lf-topbar-actions-right";
    const btnWriteLyrics = createButton(
      "\u5199\u5165\u6B4C\u8BCD",
      () => invokeAction((api) => api?.actions?.writeLyricsToFile?.())
    );
    const btnEditLyrics = createButton("\u7F16\u8F91\u6B4C\u8BCD", () => {
      transientError = "";
      const api = ensureSubscribed();
      const editable = api?.actions?.getEditableLyrics?.();
      if (!editable || !editable.ok) {
        transientError = editable?.error || "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u53EF\u7F16\u8F91\u7684\u6B4C\u8BCD";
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
        }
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
        const cfg = typeof getConfig2 === "function" ? getConfig2() : null;
        if (cfg && cfg.general && cfg.general.enabled === false) return true;
      } catch {
      }
      return false;
    }
    function refresh() {
      const api = ensureSubscribed();
      const st = api?.getCurrentState?.() || null;
      const disabledByMaster = isPluginDisabled(st);
      const hasSong = Boolean(st && st.songId);
      if (!hasSong) {
        titleEl.textContent = "\u5F53\u524D\u672A\u5728\u64AD\u653E\u6B4C\u66F2";
        artistEl.textContent = "\u64AD\u653E\u6B4C\u66F2\u540E\u53EF\u5728\u6B64\u5FEB\u901F\u89E6\u53D1\u6B4C\u8BCD\u751F\u6210\u3001\u7FFB\u8BD1\u3001\u97F3\u8BD1\u4E0E\u5BF9\u9F50";
        badgePure.el.style.display = "none";
        badgeUnsynced.el.style.display = "none";
        badgeKaraoke.el.style.display = "none";
        badgeAmll.el.style.display = "none";
        badgeGen.set("\u5DF2\u751F\u6210", "muted");
        badgeAlign.set("\u5DF2\u5BF9\u9F50", "muted");
        badgeTrans.set("\u5DF2\u8BD1", "muted");
        badgeRoma.set("\u5DF2\u97F3\u8BD1", "muted");
        btnGenerate.disabled = true;
        btnTranslate.disabled = true;
        btnRomanize.disabled = true;
        btnRealign.disabled = true;
        btnCancel.disabled = true;
        btnClearCache.disabled = true;
        btnWriteLyrics.disabled = true;
        btnEditLyrics.disabled = true;
        btnClearCache.title = "\u6E05\u9664\u5F53\u524D\u6B4C\u66F2\u7684\u6B4C\u8BCD\u7F13\u5B58\u4E0E\u624B\u52A8\u7F16\u8F91\u7248\u672C";
        btnWriteLyrics.title = "\u64AD\u653E\u672C\u5730\u97F3\u6E90\u6B4C\u66F2\u540E\u53EF\u5C06\u9010\u53E5\u6B4C\u8BCD\u5199\u5165\u97F3\u9891\u6587\u4EF6\u5143\u6570\u636E";
        btnEditLyrics.title = "\u64AD\u653E\u6B4C\u66F2\u4E14\u5B58\u5728\u5B98\u65B9\u6216\u7F13\u5B58\u6B4C\u8BCD\u65F6\u53EF\u624B\u52A8\u7F16\u8F91";
        if (disabledByMaster) {
          statusEl.className = "lf-topbar-status";
          statusEl.textContent = "\u63D2\u4EF6\u5DF2\u5728\u901A\u7528\u8BBE\u7F6E\u4E2D\u505C\u7528";
        } else {
          statusEl.className = "lf-topbar-status" + (transientError ? " is-error" : "");
          statusEl.textContent = transientError || (api ? "\u7B49\u5F85\u6B4C\u66F2\u52A0\u8F7D\u2026" : "\u63D2\u4EF6\u521D\u59CB\u5316\u4E2D\u2026");
        }
        return;
      }
      titleEl.textContent = st.title ? String(st.title) : `\u6B4C\u66F2 #${st.songId}`;
      artistEl.textContent = st.artist ? `${st.artist} \xB7 ID ${st.songId}` : `ID ${st.songId}`;
      badgePure.el.style.display = st.isPureMusic ? "" : "none";
      badgeUnsynced.el.style.display = st.hasLyrics && st.isUnsynced ? "" : "none";
      badgeKaraoke.el.style.display = st.hasKaraoke ? "" : "none";
      const cacheInfo = st.cache || {};
      badgeAmll.el.style.display = cacheInfo.amll ? "" : "none";
      badgeGen.set("\u5DF2\u751F\u6210", cacheInfo.generated ? "ok" : "muted");
      badgeAlign.set("\u5DF2\u5BF9\u9F50", cacheInfo.aligned ? "ok" : "muted");
      badgeTrans.set("\u5DF2\u8BD1", cacheInfo.translated ? "ok" : "muted");
      badgeRoma.set("\u5DF2\u97F3\u8BD1", cacheInfo.romanized ? "ok" : "muted");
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
        st.hasSongCache || cacheInfo.amll || cacheInfo.generated || cacheInfo.aligned || cacheInfo.translated || cacheInfo.romanized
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
      btnClearCache.title = hasSongCache ? "\u6E05\u9664\u5F53\u524D\u6B4C\u66F2\u7684\u6B4C\u8BCD\u7F13\u5B58\u4E0E\u624B\u52A8\u7F16\u8F91\u7248\u672C" : "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u672C\u5730\u7F13\u5B58\u6216\u624B\u52A8\u7F16\u8F91\u8BB0\u5F55";
      if (!st.isLocalAudio) {
        btnWriteLyrics.title = st.isEncryptedNcm ? "\u52A0\u5BC6\u7684 .ncm \u6587\u4EF6\u4E0D\u652F\u6301\u5199\u5165\u5143\u6570\u636E" : "\u4EC5\u672C\u5730\u97F3\u6E90\u652F\u6301\u5C06\u9010\u53E5\u6B4C\u8BCD\u5199\u5165\u97F3\u9891\u6587\u4EF6\u5143\u6570\u636E";
      } else if (!canEdit) {
        btnWriteLyrics.title = "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u53EF\u5199\u5165\u7684\u6B4C\u8BCD";
      } else {
        btnWriteLyrics.title = "\u5C06\u5F53\u524D\u9010\u53E5\u6B4C\u8BCD\u5199\u5165\u672C\u5730\u97F3\u9891\u6587\u4EF6\u5143\u6570\u636E";
      }
      btnEditLyrics.title = canEdit ? "\u624B\u52A8\u7F16\u8F91\u5F53\u524D\u6B4C\u8BCD\u3001\u9010\u53E5\u65F6\u95F4\u6233\u4E0E\u8BD1\u6587" : "\u4EC5\u5728\u5DF2\u6709\u5B98\u65B9\u6B4C\u8BCD\u6216\u751F\u6210\u7684\u7F13\u5B58\u6B4C\u8BCD\u65F6\u53EF\u7528";
      if (disabledByMaster) {
        statusEl.className = "lf-topbar-status";
        statusEl.textContent = anyRunning ? `\u63D2\u4EF6\u5DF2\u5728\u901A\u7528\u8BBE\u7F6E\u4E2D\u505C\u7528 \xB7 \u6B63\u5728\u6536\u5C3E\uFF1A${activeLabels.join("\u3001")}` : "\u63D2\u4EF6\u5DF2\u5728\u901A\u7528\u8BBE\u7F6E\u4E2D\u505C\u7528";
        return;
      }
      const errText = transientError || st.error || "";
      const parts = [];
      if (activeLabels.length > 0) parts.push(`\u8FDB\u884C\u4E2D\uFF1A${activeLabels.join("\u3001")}`);
      if (st.hint) parts.push(st.hint);
      if (errText) {
        statusEl.className = "lf-topbar-status is-error";
        statusEl.textContent = parts.length > 0 ? `${errText} \xB7 ${parts.join(" \xB7 ")}` : errText;
      } else {
        statusEl.className = "lf-topbar-status";
        statusEl.textContent = parts.join(" \xB7 ") || (st.hasLyrics ? "\u5F53\u524D\u6B4C\u66F2\u6B4C\u8BCD\u5DF2\u5C31\u7EEA\uFF0C\u53EF\u968F\u65F6\u624B\u52A8\u91CD\u65B0\u751F\u6210\u3001\u7FFB\u8BD1\u6216\u5BF9\u9F50" : "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u6B4C\u8BCD\uFF0C\u53EF\u70B9\u51FB\u300C\u751F\u6210\u6B4C\u8BCD\u300D\u5F00\u59CB\u542C\u5199");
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
          } catch {
          }
          unsubscribe = null;
        }
        subscribedApi = null;
      }
    };
  }

  // src/ui/tab-generate.js
  var CLOUD_ASR_PROTOCOL_OPTIONS = [
    { value: "openai-audio", label: "OpenAI \u517C\u5BB9 (/audio/transcriptions)" },
    { value: "deepgram", label: "Deepgram (/v1/listen)" },
    { value: "elevenlabs", label: "ElevenLabs Scribe (/v1/speech-to-text)" }
  ];
  var CLOUD_ASR_LANG_OPTIONS = [
    { value: "auto", label: "auto \xB7 \u81EA\u52A8\u8BC6\u522B\u8BED\u79CD" },
    { value: "zh", label: "zh \xB7 \u4E2D\u6587" },
    { value: "en", label: "en \xB7 \u82F1\u8BED" },
    { value: "ja", label: "ja \xB7 \u65E5\u8BED" },
    { value: "ko", label: "ko \xB7 \u97E9\u8BED" }
  ];
  var BITRATE_OPTIONS = [
    { value: "32", label: "32 kbps\uFF08\u6781\u7701\u6D41\u91CF \xB7 \u5355\u58F0\u9053 16 kHz\uFF09" },
    { value: "40", label: "40 kbps\uFF08\u5747\u8861\u63A8\u8350 \xB7 \u5355\u58F0\u9053 16 kHz\uFF09" },
    { value: "48", label: "48 kbps\uFF08\u66F4\u9AD8\u97F3\u8D28 \xB7 \u5355\u58F0\u9053 16 kHz\uFF09" }
  ];
  var NVS_MODEL_OPTIONS = [
    { value: "nvs-m-v1", label: "NVS-M v1\uFF08~25.4 MB\uFF09" },
    { value: "nvs-p-v5", label: "NVS-P v5\uFF08~200.6 MB\uFF09" }
  ];
  var LOCAL_ASR_MODEL_OPTIONS = [
    { value: "sense_voice", label: "SenseVoice-small INT8\uFF08~228 MB\uFF09" },
    { value: "qwen3_asr", label: "Qwen3-ASR-0.6B INT8\uFF08~987 MB\uFF09" }
  ];
  var ROUTE_DESCRIPTIONS = {
    cloud_asr: "\u8C03\u7528\u4E91\u7AEF\u8BED\u97F3\u8F6C\u5199\u63A5\u53E3\uFF08OpenAI \u517C\u5BB9 / Deepgram / ElevenLabs\uFF09\u751F\u6210\u6B4C\u8BCD\uFF0C\u81EA\u52A8\u8854\u63A5\u9010\u5B57\u5BF9\u9F50",
    local_asr: "\u5168\u7A0B\u79BB\u7EBF\u8BED\u97F3\u68C0\u6D4B\u4E0E\u672C\u5730\u6A21\u578B\u8BC6\u522B\u751F\u6210\u6B4C\u8BCD\uFF0C\u81EA\u52A8\u8854\u63A5\u9010\u5B57\u5BF9\u9F50",
    cloud_audio: "\u7531\u652F\u6301\u539F\u751F\u97F3\u9891\u8F93\u5165\u7684\u5927\u6A21\u578B\u76F4\u63A5\u542C\u6B4C\u751F\u6210\u6B4C\u8BCD\uFF0C\u5B8C\u6210\u540E\u81EA\u52A8\u8854\u63A5\u9010\u5B57\u5BF9\u9F50\u4E0E\u7FFB\u8BD1"
  };
  var LOCAL_ASR_LANG_OPTIONS = [
    { value: "auto", label: "auto \xB7 \u81EA\u52A8\u8BC6\u522B\u8BED\u79CD" },
    { value: "zh", label: "zh \xB7 \u4E2D\u6587\uFF08\u666E\u901A\u8BDD\uFF09" },
    { value: "yue", label: "yue \xB7 \u7CA4\u8BED" },
    { value: "en", label: "en \xB7 \u82F1\u8BED" },
    { value: "ja", label: "ja \xB7 \u65E5\u8BED" },
    { value: "ko", label: "ko \xB7 \u97E9\u8BED" }
  ];
  var FALLBACK_PROFILES = {
    nvs_m_v1: {
      id: "nvs_m_v1",
      title: "NVS-M v1\uFF08\u6807\u51C6\u6863 \xB7 ~25.4 MB\uFF09",
      desc: "NeriPlayer STFT \u590D\u6570\u63A9\u7801\u4EBA\u58F0\u5206\u79BB\uFF0826,636,672 B\uFF0C~25.4 MB\uFF09",
      subdir: "nvs",
      defaultMirror: "github",
      mirrors: {
        github: { label: "GitHub \u5B98\u65B9" },
        ghproxy: { label: "GH-Proxy \u56FD\u5185\u955C\u50CF" }
      }
    },
    nvs_p_v5: {
      id: "nvs_p_v5",
      title: "NVS-P v5\uFF08\u6781\u81F4\u6863 \xB7 SDR 10.90 dB \xB7 ~200.6 MB\uFF09",
      desc: "NeriPlayer \u9AD8\u7CBE\u5EA6 F16 GGUF \u4EBA\u58F0\u5206\u79BB\uFF08210,359,392 B\uFF0C~200.6 MB\uFF09",
      subdir: "nvs",
      defaultMirror: "github",
      mirrors: {
        github: { label: "GitHub \u5B98\u65B9" },
        ghproxy: { label: "GH-Proxy \u56FD\u5185\u955C\u50CF" }
      }
    },
    silero_vad: {
      id: "silero_vad",
      title: "Silero VAD v5\uFF08\u8BED\u97F3\u7AEF\u70B9\u68C0\u6D4B \xB7 ~2.2 MB\uFF09",
      desc: "\u5207\u9664\u7EAF\u524D\u594F/\u95F4\u594F\u5E76\u5207\u5206\u4EBA\u58F0\u53E5\u6BB5\uFF0C\u6291\u5236\u672C\u5730 ASR \u5E7B\u89C9\uFF08~2.2 MB\uFF09",
      subdir: "silero-vad",
      defaultMirror: "ghproxy",
      mirrors: {
        github: { label: "GitHub \u5B98\u65B9" },
        ghproxy: { label: "GH-Proxy \u56FD\u5185\u955C\u50CF\uFF08\u63A8\u8350\uFF09" }
      }
    },
    sense_voice: {
      id: "sense_voice",
      title: "SenseVoice-small INT8\uFF08\u901A\u7528\u591A\u8BED \xB7 ~228 MB\uFF09",
      desc: "\u4E0E\u300C\u5BF9\u9F50\u300D\u5206\u9875\u5171\u4EAB\u6A21\u578B\u76EE\u5F55\uFF08sense-voice-small\uFF09\uFF0C\u652F\u6301\u4E2D/\u7CA4/\u82F1/\u65E5/\u97E9",
      subdir: "sense-voice-small",
      defaultMirror: "hf_mirror",
      mirrors: {
        hf_mirror: { label: "HF-Mirror \u56FD\u5185\u955C\u50CF\uFF08\u63A8\u8350\uFF09" },
        huggingface: { label: "HuggingFace \u5B98\u65B9" }
      }
    },
    qwen3_asr: {
      id: "qwen3_asr",
      title: "Qwen3-ASR-0.6B INT8\uFF08\u591A\u8BED LLM-ASR \xB7 ~987 MB\uFF09",
      desc: "16 kHz \u591A\u8BED\u9AD8\u7CBE\u5EA6\u79BB\u7EBF\u8BC6\u522B\uFF08conv_frontend + encoder + decoder + BPE\uFF09",
      subdir: "qwen3-asr-0.6b",
      defaultMirror: "hf_mirror",
      mirrors: {
        hf_mirror: { label: "HF-Mirror \u56FD\u5185\u955C\u50CF\uFF08\u63A8\u8350\uFF09" },
        huggingface: { label: "HuggingFace \u5B98\u65B9" }
      }
    }
  };
  function normalizeNvsModel2(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (s === "nvs-p-v5" || s === "nvs_p_v5" || s === "nvs-p-v1" || s === "nvs_p_v1") {
      return "nvs-p-v5";
    }
    return "nvs-m-v1";
  }
  function nvsModelToProfileId(nvsModel) {
    return normalizeNvsModel2(nvsModel) === "nvs-p-v5" ? "nvs_p_v5" : "nvs_m_v1";
  }
  function formatMB(bytes) {
    return `${((Number(bytes) || 0) / 1048576).toFixed(1)} MB`;
  }
  function createGenerateTab({
    getConfig: getConfig2,
    updateConfig: updateConfig2,
    saveConfig: saveConfig2,
    models,
    nativeBridge,
    events: events2
  } = {}) {
    const el = document.createElement("div");
    el.className = "lf-tab-panel";
    function emitConfigChanged(next) {
      if (events2 && typeof events2.emit === "function") {
        events2.emit("config-changed", next);
      }
    }
    function savePatch(genPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        generate: Object.assign({}, cur.generate || {}, genPatch)
      }) || Object.assign({}, cur, { generate: Object.assign({}, cur.generate || {}, genPatch) });
      saveConfig2?.();
      emitConfigChanged(next);
      return next;
    }
    function saveAlignMirrorPatch(svMirror) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        align: Object.assign({}, cur.align || {}, { svMirror })
      }) || Object.assign({}, cur, { align: Object.assign({}, cur.align || {}, { svMirror }) });
      saveConfig2?.();
      emitConfigChanged(next);
      return next;
    }
    function resolveProfileMeta(profileId) {
      const fromModels = typeof models?.getProfileById === "function" && models.getProfileById(profileId) || models?.MODEL_PROFILES?.[profileId] || null;
      const fb = FALLBACK_PROFILES[profileId] || FALLBACK_PROFILES.nvs_m_v1;
      if (!fromModels) return fb;
      return Object.assign({}, fb, fromModels, {
        mirrors: fromModels.mirrors && Object.keys(fromModels.mirrors).length > 0 ? fromModels.mirrors : fb.mirrors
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
        label: mirrors[k]?.label || k
      }));
    }
    const cfg = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
    const gen = cfg.generate || {};
    const initRoute = gen.route === "local_asr" ? "local_asr" : gen.route === "cloud_asr" ? "cloud_asr" : "cloud_audio";
    const initNvsModel = normalizeNvsModel2(gen.nvsModel);
    const initLocalAsrModel = gen.localAsrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
    const initCloudAsr = Object.assign(
      {
        protocol: "openai-audio",
        baseUrl: CLOUD_ASR_DEFAULTS["openai-audio"].baseUrl,
        apiKey: "",
        model: CLOUD_ASR_DEFAULTS["openai-audio"].model,
        language: "auto",
        prompt: ""
      },
      gen.cloudAsr || {}
    );
    const cardStrategy = createCard("\u751F\u6210\u65B9\u5F0F\u4E0E\u524D\u5904\u7406");
    const segGroup = document.createElement("div");
    segGroup.className = "lf-seg-group";
    const btnRouteCloudAsr = document.createElement("button");
    btnRouteCloudAsr.type = "button";
    btnRouteCloudAsr.className = "lf-seg-btn" + (initRoute === "cloud_asr" ? " active" : "");
    btnRouteCloudAsr.textContent = "\u4E91\u7AEF ASR";
    const btnRouteLocal = document.createElement("button");
    btnRouteLocal.type = "button";
    btnRouteLocal.className = "lf-seg-btn" + (initRoute === "local_asr" ? " active" : "");
    btnRouteLocal.textContent = "\u672C\u5730 ASR";
    const btnRouteCloud = document.createElement("button");
    btnRouteCloud.type = "button";
    btnRouteCloud.className = "lf-seg-btn" + (initRoute === "cloud_audio" ? " active" : "");
    btnRouteCloud.textContent = "\u539F\u751F\u97F3\u9891 LLM";
    segGroup.appendChild(btnRouteCloudAsr);
    segGroup.appendChild(btnRouteLocal);
    segGroup.appendChild(btnRouteCloud);
    function applyRouteVisibility(route) {
      const isCloudAudio = route === "cloud_audio";
      const isLocal = route === "local_asr";
      const isCloudAsr = route === "cloud_asr";
      btnRouteCloudAsr.classList.toggle("active", isCloudAsr);
      btnRouteLocal.classList.toggle("active", isLocal);
      btnRouteCloud.classList.toggle("active", isCloudAudio);
      rowRoute.setDesc(ROUTE_DESCRIPTIONS[route] || ROUTE_DESCRIPTIONS.cloud_asr);
      cardCloud.el.classList.toggle("is-hidden", !isCloudAudio);
      cardPrompt.el.classList.toggle("is-hidden", !isCloudAudio);
      cardLocalAsr.el.classList.toggle("is-hidden", !isLocal);
      cardCloudAsr.el.classList.toggle("is-hidden", !isCloudAsr);
      cardAsrPolish.el.classList.toggle("is-hidden", isCloudAudio);
    }
    btnRouteCloudAsr.addEventListener("click", () => {
      savePatch({ route: "cloud_asr" });
      applyRouteVisibility("cloud_asr");
    });
    btnRouteLocal.addEventListener("click", () => {
      savePatch({ route: "local_asr" });
      applyRouteVisibility("local_asr");
    });
    btnRouteCloud.addEventListener("click", () => {
      savePatch({ route: "cloud_audio" });
      applyRouteVisibility("cloud_audio");
    });
    const rowRoute = createRow(
      "\u6B4C\u8BCD\u751F\u6210\u8DEF\u7EBF",
      ROUTE_DESCRIPTIONS[initRoute] || ROUTE_DESCRIPTIONS.cloud_asr,
      segGroup
    );
    const swAuto = createSwitch(Boolean(gen.auto), (checked) => {
      savePatch({ auto: checked });
    });
    const rowAuto = createRow(
      "\u65E0\u6B4C\u8BCD\u65F6\u81EA\u52A8\u751F\u6210",
      "\u9ED8\u8BA4\u5173\u95ED\uFF0C\u81EA\u52A8\u8DF3\u8FC7\u7EAF\u97F3\u4E50\uFF1B\u9876\u90E8\u300C\u751F\u6210\u6B4C\u8BCD\u300D\u6309\u94AE\u59CB\u7EC8\u5F3A\u5236\u6267\u884C",
      swAuto.el
    );
    const GEN_AMLL_PRIORITY_DESCS = {
      official: "\u5B98\u65B9\u4F18\u5148\uFF1A\u4EC5\u5B98\u65B9\u65E0\u6B4C\u8BCD\u65F6\u4F7F\u7528 AMLL \u8BCD\u5E93\uFF08\u4EC5\u5728\u7EBF\u66F2\u76EE\uFF09\uFF0C\u672A\u547D\u4E2D\u518D\u56DE\u9000\u5F53\u524D\u751F\u6210\u8DEF\u7EBF",
      amll: "AMLL \u4F18\u5148\uFF1A\u5DF2\u6709\u5B98\u65B9\u6B4C\u8BCD\u65F6\u4E5F\u4F18\u5148\u4F7F\u7528 AMLL \u8BCD\u5E93\u539F\u8BCD\uFF08\u624B\u52A8\u7F16\u8F91\u7248\u4ECD\u4FDD\u6301\u6700\u9AD8\u4F18\u5148\u7EA7\uFF09"
    };
    const genAmllCollapse = document.createElement("div");
    genAmllCollapse.className = "lf-collapse" + (gen.useAmll ? "" : " is-hidden");
    const swGenAmll = createSwitch(Boolean(gen.useAmll), (checked) => {
      savePatch({ useAmll: checked });
      genAmllCollapse.classList.toggle("is-hidden", !checked);
    });
    const rowGenAmll = createRow(
      "\u4F7F\u7528 AMLL \u8BCD\u5E93",
      "\u7F51\u6613\u4E91\u5728\u7EBF\u66F2\u76EE\u53EF\u4F7F\u7528 AMLL \u5F00\u6E90\u8BCD\u5E93\u83B7\u53D6\u539F\u8BCD\uFF08\u672C\u5730\u6587\u4EF6\u4E0D\u53EF\u7528\uFF09\uFF1B\u672A\u547D\u4E2D\u65F6\u56DE\u9000\u5F53\u524D\u751F\u6210\u8DEF\u7EBF",
      swGenAmll.el
    );
    const genAmllPriorityGroup = document.createElement("div");
    genAmllPriorityGroup.className = "lf-seg-group";
    const genAmllPriorityBtns = /* @__PURE__ */ new Map();
    let rowGenAmllPriority = null;
    function syncGenAmllPriority(val) {
      const active = val === "amll" ? "amll" : "official";
      genAmllPriorityBtns.forEach((btn, k) => btn.classList.toggle("active", k === active));
      if (rowGenAmllPriority) {
        rowGenAmllPriority.setDesc(GEN_AMLL_PRIORITY_DESCS[active]);
      }
    }
    for (const it of [
      { value: "official", label: "\u5B98\u65B9\u4F18\u5148" },
      { value: "amll", label: "AMLL \u4F18\u5148" }
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lf-seg-btn";
      btn.textContent = it.label;
      btn.addEventListener("click", () => {
        savePatch({ amllPriority: it.value });
        syncGenAmllPriority(it.value);
      });
      genAmllPriorityBtns.set(it.value, btn);
      genAmllPriorityGroup.appendChild(btn);
    }
    const initGenAmllPriority = gen.amllPriority === "amll" ? "amll" : "official";
    rowGenAmllPriority = createRow(
      "\u5B98\u65B9\u4E0E AMLL \u4F18\u5148\u7EA7",
      GEN_AMLL_PRIORITY_DESCS[initGenAmllPriority],
      genAmllPriorityGroup
    );
    syncGenAmllPriority(initGenAmllPriority);
    genAmllCollapse.appendChild(rowGenAmllPriority.el);
    const badgeNvs = createBadge(
      gen.useVocalSep ? "\u5DF2\u542F\u7528" : "\u53EF\u9009",
      gen.useVocalSep ? "ok" : "muted"
    );
    const swVocalSep = createSwitch(Boolean(gen.useVocalSep), (checked) => {
      savePatch({ useVocalSep: checked });
      badgeNvs.set(checked ? "\u5DF2\u542F\u7528" : "\u53EF\u9009", checked ? "ok" : "muted");
    });
    const rowVocalSep = createRow(
      "\u751F\u6210\u524D\u5206\u79BB\u4EBA\u58F0\uFF08NVS\uFF09",
      "\u8BC6\u522B\u6216\u4E0A\u4F20\u524D\u5148\u63D0\u53D6\u7EAF\u4EBA\u58F0\u4EE5\u964D\u4F4E\u4F34\u594F\u5E72\u6270\uFF08\u4E09\u79CD\u8DEF\u7EBF\u5747\u9002\u7528\uFF0C\u9700\u5148\u5728\u4E0B\u65B9\u4E0B\u8F7D NVS \u6A21\u578B\uFF09",
      swVocalSep.el,
      { badgeEl: badgeNvs.el }
    );
    const nvsModelSelect = createGlassSelect(
      NVS_MODEL_OPTIONS,
      initNvsModel,
      (val) => {
        const normalized = normalizeNvsModel2(val);
        const nextCfg = savePatch({ nvsModel: normalized });
        nativeBridge?.syncNativeConfig?.(nextCfg);
        slotNvs.setProfile(nvsModelToProfileId(normalized));
        refreshStatus();
      },
      { width: "260px" }
    );
    const rowNvsModel = createRow(
      "NVS \u4EBA\u58F0\u5206\u79BB\u6863\u4F4D",
      "NVS-M v1 \u4F53\u79EF\u5C0F\u3001\u901F\u5EA6\u5FEB\uFF1BNVS-P v5 \u4EBA\u58F0\u66F4\u5E72\u51C0\uFF0C\u4F46\u6A21\u578B\u8F83\u5927\u3001\u8017\u65F6\u66F4\u957F",
      nvsModelSelect.el
    );
    cardStrategy.el.appendChild(rowRoute.el);
    cardStrategy.el.appendChild(rowAuto.el);
    cardStrategy.el.appendChild(rowGenAmll.el);
    cardStrategy.el.appendChild(genAmllCollapse);
    cardStrategy.el.appendChild(rowVocalSep.el);
    cardStrategy.el.appendChild(rowNvsModel.el);
    el.appendChild(cardStrategy.el);
    const cardCloud = createCard("\u539F\u751F\u97F3\u9891 LLM \u63A5\u53E3\u4E0E\u97F3\u9891\u538B\u7F29");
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
      "\u97F3\u9891\u538B\u7F29\u7801\u7387",
      "\u4E0A\u4F20\u524D\u81EA\u52A8\u538B\u7F29\u4E3A\u5355\u58F0\u9053 MP3\uFF08\u5F00\u542F\u4EBA\u58F0\u5206\u79BB\u65F6\u5148\u53BB\u4F34\u594F\uFF09\uFF0C\u7801\u7387\u8D8A\u4F4E\u8D8A\u7701\u6D41\u91CF",
      bitrateSelect.el
    );
    const endpointForm = createEndpointForm({
      endpoint: gen.endpoint,
      onChange: (nextEp) => {
        savePatch({ endpoint: nextEp });
      }
    });
    const endpointNote = document.createElement("div");
    endpointNote.className = "lf-note";
    endpointNote.textContent = "\u4E0D\u505A\u6A21\u578B\u767D\u540D\u5355\u9650\u5236\uFF1B\u82E5\u6240\u9009\u6A21\u578B\u4E0D\u652F\u6301\u97F3\u9891\u8F93\u5165\u5C06\u76F4\u63A5\u63D0\u793A\u3002\u751F\u6210\u5B8C\u6210\u540E\u4F1A\u81EA\u52A8\u8854\u63A5\u9010\u5B57\u5BF9\u9F50\u4E0E\u7FFB\u8BD1\u3002";
    cardCloud.el.appendChild(rowBitrate.el);
    cardCloud.el.appendChild(endpointForm.el);
    cardCloud.el.appendChild(endpointNote);
    el.appendChild(cardCloud.el);
    const cardPrompt = createCard("\u751F\u6210\u63D0\u793A\u8BCD");
    const promptEditor = createPromptEditor({
      label: "\u81EA\u5B9A\u4E49\u6B4C\u8BCD\u751F\u6210\u63D0\u793A\u8BCD",
      desc: "\u53EF\u8C03\u6574\u542C\u5199\u8BED\u8A00\u504F\u597D\u3001\u5206\u53E5\u98CE\u683C\u4E0E\u65F6\u95F4\u6233\u8981\u6C42\uFF1B\u5E95\u90E8\u683C\u5F0F\u7EA6\u675F\u4E0D\u53EF\u7F16\u8F91",
      value: gen.prompt || "",
      defaultText: DEFAULT_PROMPTS.generate,
      readonlyConstraint: FORMAT_CONSTRAINTS.generate,
      onSave: (val) => {
        savePatch({ prompt: val });
      },
      onReset: () => {
        savePatch({ prompt: "" });
      }
    });
    const rowPrompt = createRow("", "", promptEditor.el, { stack: true });
    rowPrompt.labelEl.style.display = "none";
    cardPrompt.el.appendChild(rowPrompt.el);
    el.appendChild(cardPrompt.el);
    const cardLocalAsr = createCard("\u672C\u5730 ASR \u4E0E\u8BED\u97F3\u68C0\u6D4B");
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
      "\u672C\u5730 ASR \u8BC6\u522B\u6A21\u578B",
      "SenseVoice-small \u8F7B\u91CF\u4E14\u4E0E\u5BF9\u9F50\u5171\u7528\u6A21\u578B\uFF1BQwen3-ASR-0.6B \u591A\u8BED\u79CD\u8BC6\u522B\u7CBE\u5EA6\u66F4\u9AD8",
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
      "\u8BC6\u522B\u8BED\u8A00\u63D0\u793A",
      "\u9ED8\u8BA4\u81EA\u52A8\u8BC6\u522B\u8BED\u79CD\uFF0C\u4E5F\u53EF\u624B\u52A8\u6307\u5B9A\u4E3B\u8BED\u79CD\u63D0\u5347\u51C6\u786E\u7387",
      localAsrLangSelect.el
    );
    const initThreshold = Number.isFinite(Number(gen.vadThreshold)) ? Math.min(0.9, Math.max(0.1, Number(gen.vadThreshold))) : 0.45;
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
      "\u4EBA\u58F0\u68C0\u6D4B\u7075\u654F\u5EA6\uFF08VAD \u9608\u503C\uFF09",
      "\u8FC7\u6EE4\u7EAF\u524D\u594F\u4E0E\u95F4\u594F\uFF0C\u51CF\u5C11\u8BEF\u8BC6\u522B\uFF1B\u9ED8\u8BA4 0.45\uFF0C\u6570\u503C\u8D8A\u4F4E\u8D8A\u654F\u611F",
      vadThresholdRange.el
    );
    const localAsrNote = document.createElement("div");
    localAsrNote.className = "lf-note";
    localAsrNote.textContent = "\u6D41\u7A0B\uFF1A\u4EBA\u58F0\u5206\u79BB\uFF08\u53EF\u9009\uFF09\u2192 \u8BED\u97F3\u68C0\u6D4B\u5207\u53E5 \u2192 \u672C\u5730\u8BC6\u522B\u4E0E\u667A\u80FD\u65AD\u53E5 \u2192 \u6587\u672C\u6DA6\u8272\uFF08\u53EF\u9009\uFF09\u2192 NLA v3 \u9010\u5B57\u5BF9\u9F50\u3002";
    cardLocalAsr.el.appendChild(rowLocalAsrModel.el);
    cardLocalAsr.el.appendChild(rowLocalAsrLang.el);
    cardLocalAsr.el.appendChild(rowVadThreshold.el);
    cardLocalAsr.el.appendChild(localAsrNote);
    el.appendChild(cardLocalAsr.el);
    const cardCloudAsr = createCard("\u4E91\u7AEF ASR \u63A5\u53E3\u4E0E\u97F3\u9891\u538B\u7F29");
    function saveCloudAsrPatch(patch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const curAsr = cur.generate && cur.generate.cloudAsr || initCloudAsr;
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
      "\u97F3\u9891\u538B\u7F29\u7801\u7387",
      "\u4E0A\u4F20\u524D\u81EA\u52A8\u538B\u7F29\u4E3A\u5355\u58F0\u9053 MP3\uFF08\u5F00\u542F\u4EBA\u58F0\u5206\u79BB\u65F6\u5148\u53BB\u4F34\u594F\u5E76\u590D\u7528\u4EBA\u58F0\u7F13\u5B58\uFF09",
      cloudAsrBitrateSelect.el
    );
    const cloudAsrProtoSelect = createGlassSelect(
      CLOUD_ASR_PROTOCOL_OPTIONS,
      initCloudAsr.protocol || "openai-audio",
      (val) => {
        const curCfg = (getConfig2?.() || {}).generate?.cloudAsr || initCloudAsr;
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
      "\u670D\u52A1\u534F\u8BAE",
      "OpenAI \u517C\u5BB9\u652F\u6301 OpenAI / Groq / \u7845\u57FA\u6D41\u52A8\u53CA\u81EA\u5EFA\u670D\u52A1\uFF1BDeepgram / ElevenLabs \u8D70\u5B98\u65B9\u63A5\u53E3",
      cloudAsrProtoSelect.el
    );
    const cloudAsrUrlInput = createTextInput({
      value: initCloudAsr.baseUrl,
      placeholder: "https://api.openai.com/v1",
      width: "280px",
      onCommit: (val) => saveCloudAsrPatch({ baseUrl: val.trim() })
    });
    const rowCloudAsrUrl = createRow(
      "Base URL",
      "\u586B\u5199\u63A5\u53E3\u6839\u5730\u5740\uFF0C\u8DEF\u5F84\u4F1A\u81EA\u52A8\u8865\u5168\uFF08\u4E5F\u53EF\u76F4\u63A5\u586B\u5199\u5B8C\u6574\u8F6C\u5199\u5730\u5740\uFF09",
      cloudAsrUrlInput.el
    );
    const cloudAsrKeyInput = createSecretInput({
      value: initCloudAsr.apiKey,
      placeholder: "\u586B\u5199 API Key\uFF08\u672C\u673A\u670D\u52A1\u7AEF\u53EF\u7559\u7A7A\uFF09",
      width: "280px",
      onCommit: (val) => saveCloudAsrPatch({ apiKey: val.trim() })
    });
    const rowCloudAsrKey = createRow(
      "API Key",
      "\u4EC5\u4FDD\u5B58\u5728\u672C\u673A\u914D\u7F6E\u4E2D\uFF0C\u6309\u6240\u9009\u534F\u8BAE\u81EA\u52A8\u9644\u52A0\u5BF9\u5E94\u9274\u6743\u8BF7\u6C42\u5934",
      cloudAsrKeyInput.el
    );
    const cloudAsrModelInput = createTextInput({
      value: initCloudAsr.model,
      placeholder: "whisper-1 / whisper-large-v3-turbo / nova-3 / scribe_v1",
      width: "280px",
      onCommit: (val) => saveCloudAsrPatch({ model: val.trim() })
    });
    const rowCloudAsrModel = createRow(
      "\u6A21\u578B\u540D\u79F0",
      "\u5E38\u7528\u5982 whisper-1\u3001gpt-4o-transcribe\u3001whisper-large-v3-turbo\u3001nova-3\u3001scribe_v1",
      cloudAsrModelInput.el
    );
    const cloudAsrLangSelect = createGlassSelect(
      CLOUD_ASR_LANG_OPTIONS,
      initCloudAsr.language || "auto",
      (val) => saveCloudAsrPatch({ language: val }),
      { width: "260px" }
    );
    const rowCloudAsrLang = createRow(
      "\u8BC6\u522B\u8BED\u8A00\u63D0\u793A",
      "\u9ED8\u8BA4\u81EA\u52A8\u8BC6\u522B\u8BED\u79CD\uFF0C\u4E5F\u53EF\u624B\u52A8\u6307\u5B9A\u4E3B\u8BED\u79CD",
      cloudAsrLangSelect.el
    );
    const cloudAsrPromptInput = createTextInput({
      value: initCloudAsr.prompt || "",
      placeholder: "\u53EF\u9009\uFF0C\u5982\u5E38\u89C1\u4E13\u6709\u540D\u8BCD\u6216\u98CE\u683C\u63D0\u793A",
      width: "280px",
      onCommit: (val) => saveCloudAsrPatch({ prompt: val })
    });
    const rowCloudAsrPrompt = createRow(
      "\u8BC6\u522B\u63D0\u793A\u8BCD\uFF08\u53EF\u9009\uFF09",
      "\u4EC5 OpenAI \u517C\u5BB9\u534F\u8BAE\u751F\u6548\uFF0C\u53EF\u7528\u4E8E\u5F15\u5BFC\u7B80\u7E41\u4F53\u6216\u5E38\u89C1\u4E13\u6709\u540D\u8BCD",
      cloudAsrPromptInput.el
    );
    rowCloudAsrPrompt.el.classList.toggle("is-hidden", (initCloudAsr.protocol || "openai-audio") !== "openai-audio");
    const cloudAsrNote = document.createElement("div");
    cloudAsrNote.className = "lf-note";
    cloudAsrNote.textContent = "\u6D41\u7A0B\uFF1A\u4EBA\u58F0\u5206\u79BB\uFF08\u53EF\u9009\uFF09\u2192 \u538B\u7F29\u4E0A\u4F20\u4E91\u7AEF\u8F6C\u5199 \u2192 \u667A\u80FD\u65AD\u53E5 \u2192 \u6587\u672C\u6DA6\u8272\uFF08\u53EF\u9009\uFF09\u2192 NLA v3 \u9010\u5B57\u5BF9\u9F50\u3002";
    cardCloudAsr.el.appendChild(rowCloudAsrBitrate.el);
    cardCloudAsr.el.appendChild(rowCloudAsrProto.el);
    cardCloudAsr.el.appendChild(rowCloudAsrUrl.el);
    cardCloudAsr.el.appendChild(rowCloudAsrKey.el);
    cardCloudAsr.el.appendChild(rowCloudAsrModel.el);
    cardCloudAsr.el.appendChild(rowCloudAsrLang.el);
    cardCloudAsr.el.appendChild(rowCloudAsrPrompt.el);
    cardCloudAsr.el.appendChild(cloudAsrNote);
    el.appendChild(cardCloudAsr.el);
    const cardAsrPolish = createCard("ASR \u6587\u672C\u6DA6\u8272\uFF08\u672C\u5730 / \u4E91\u7AEF\u5171\u7528\uFF09");
    const badgePolish = createBadge(
      gen.localAsrPolish ? "\u5DF2\u542F\u7528" : "\u672A\u542F\u7528",
      gen.localAsrPolish ? "ok" : "muted"
    );
    const swLocalPolish = createSwitch(Boolean(gen.localAsrPolish), (checked) => {
      savePatch({ localAsrPolish: checked });
      badgePolish.set(checked ? "\u5DF2\u542F\u7528" : "\u672A\u542F\u7528", checked ? "ok" : "muted");
      rowPolishPrompt.el.classList.toggle("is-hidden", !checked);
    });
    const rowLocalPolish = createRow(
      "\u4F7F\u7528\u6587\u672C LLM \u6DA6\u8272\u65AD\u53E5\u4E0E\u7EA0\u9519",
      "\u590D\u7528\u300C\u7FFB\u8BD1\u300D\u9875\u5DF2\u914D\u7F6E\u7684\u6A21\u578B\uFF0C\u5728\u5BF9\u9F50\u524D\u6309\u6F14\u5531\u8282\u594F\u65AD\u884C\u5E76\u4FEE\u6B63\u660E\u663E\u9519\u5B57\uFF1B\u672A\u914D\u7F6E\u6216\u5931\u8D25\u65F6\u81EA\u52A8\u56DE\u9000\u89C4\u5219\u5206\u53E5",
      swLocalPolish.el,
      { badgeEl: badgePolish.el }
    );
    const polishPromptEditor = createPromptEditor({
      label: "\u81EA\u5B9A\u4E49\u6DA6\u8272\u5206\u884C\u63D0\u793A\u8BCD",
      desc: "\u53EF\u5FAE\u8C03\u65AD\u884C\u957F\u5EA6\u504F\u597D\u4E0E\u9519\u5B57\u7EA0\u504F\u529B\u5EA6\uFF1B\u5E95\u90E8\u8F93\u51FA\u683C\u5F0F\u7EA6\u675F\u4E0D\u53EF\u7F16\u8F91",
      value: gen.polishPrompt || "",
      defaultText: DEFAULT_PROMPTS.polish,
      readonlyConstraint: FORMAT_CONSTRAINTS.polish,
      onSave: (val) => {
        savePatch({ polishPrompt: val });
      },
      onReset: () => {
        savePatch({ polishPrompt: "" });
      }
    });
    const rowPolishPrompt = createRow("", "", polishPromptEditor.el, { stack: true });
    rowPolishPrompt.labelEl.style.display = "none";
    rowPolishPrompt.el.classList.toggle("is-hidden", !gen.localAsrPolish);
    cardAsrPolish.el.appendChild(rowLocalPolish.el);
    cardAsrPolish.el.appendChild(rowPolishPrompt.el);
    el.appendChild(cardAsrPolish.el);
    const cardModels = createCard("\u672C\u5730\u6A21\u578B\u7BA1\u7406");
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
      const badge = createBadge("\u68C0\u6D4B\u4E2D...", "muted");
      head.appendChild(info);
      head.appendChild(badge.el);
      const controls = document.createElement("div");
      controls.className = "lf-model-slot-controls";
      const mirrorSelect = createGlassSelect(
        getMirrorOptions(profileId),
        resolveMirrorKey(profileId, getConfig2?.()),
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
        "\u4E0B\u8F7D\u6A21\u578B",
        () => {
          actionHint = "";
          if (!nativeBridge?.checkNativeAvailable?.()) {
            actionHint = "\u539F\u751F\u6A21\u5757\u5C1A\u672A\u52A0\u8F7D\uFF0C\u8BF7\u5148\u91CD\u542F\u7F51\u6613\u4E91\u52A0\u8F7D lyricforge_native.dll\u3002";
            refreshStatus();
            return;
          }
          const latestCfg = getConfig2?.() || {};
          nativeBridge?.syncNativeConfig?.(latestCfg);
          let ok = false;
          if (typeof models?.startProfileDownload === "function") {
            ok = models.startProfileDownload(profileId, latestCfg);
          } else if (nativeBridge?.nativeCallJson) {
            const res = nativeBridge.nativeCallJson("lyricforge.download_start", [
              JSON.stringify({ tag: profileId, files: [] })
            ]);
            ok = Boolean(res && res.ok);
          }
          if (!ok) {
            actionHint = "\u542F\u52A8\u4E0B\u8F7D\u5931\u8D25\uFF08\u53EF\u80FD\u5DF2\u6709\u53E6\u4E00\u6A21\u578B\u6B63\u5728\u4E0B\u8F7D\u4E2D\uFF09\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002";
          }
          refreshStatus();
        },
        { variant: "primary", small: true }
      );
      const btnCancel = createButton(
        "\u53D6\u6D88",
        () => {
          nativeBridge?.nativeCall?.("lyricforge.download_cancel");
          refreshStatus();
        },
        { small: true }
      );
      btnCancel.style.display = "none";
      const btnUnload = createButton(
        "\u5378\u8F7D\u5185\u5B58",
        () => {
          nativeBridge?.nativeCall?.("lyricforge.unload");
          setTimeout(refreshStatus, 180);
        },
        { small: true }
      );
      const btnDelete = createButton(
        "\u5220\u9664\u6A21\u578B",
        () => {
          const latestCfg = getConfig2?.() || {};
          if (typeof models?.deleteProfileFiles === "function") {
            models.deleteProfileFiles(profileId, latestCfg);
          } else {
            nativeBridge?.nativeCall?.("lyricforge.unload");
          }
          events2?.emit?.("models-changed");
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
        strong.textContent = `${slotTitle} \xB7 ${meta.title || profileId}`;
        small.textContent = meta.desc || "";
        dirLine.textContent = `\u5B58\u50A8\u76EE\u5F55\uFF1A${resolveModelDir(profileId)}`;
        mirrorSelect.setOptions(
          getMirrorOptions(profileId),
          resolveMirrorKey(profileId, getConfig2?.())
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
          badge.set("\u9700\u91CD\u542F\u52A0\u8F7D\u539F\u751F DLL", "warn");
          btnDownload.disabled = true;
          btnUnload.disabled = true;
          btnDelete.disabled = true;
          btnCancel.style.display = "none";
          progressWrap.classList.remove("show");
          statusLine.textContent = actionHint || "\u539F\u751F\u6A21\u5757\u672A\u52A0\u8F7D\uFF0C\u8BF7\u91CD\u542F\u7F51\u6613\u4E91\u5BA2\u6237\u7AEF\u751F\u6548\u3002";
          return;
        }
        const dl = st && st.download || {};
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
          badge.set("\u4E0B\u8F7D\u4E2D", "");
          btnDownload.style.display = "none";
          btnCancel.style.display = "";
          btnDelete.disabled = true;
          btnUnload.disabled = true;
          progressWrap.classList.add("show");
          const pct = dl.total > 0 ? Math.min(100, Math.round(dl.downloaded * 100 / dl.total)) : 0;
          progressFill.style.width = `${pct}%`;
          const idx = Number(dl.fileIndex) || 0;
          const tot = Number(dl.totalFiles) || 1;
          progressText.textContent = `\u6B63\u5728\u4E0B\u8F7D (${idx + 1}/${tot}) ${dl.currentFile || ""}\uFF1A${formatMB(
            dl.downloaded
          )}${dl.total > 0 ? ` / ${formatMB(dl.total)} (${pct}%)` : ""}`;
        } else {
          btnDownload.style.display = "";
          btnCancel.style.display = "none";
          progressWrap.classList.remove("show");
          if (ready) {
            badge.set(loaded ? "\u5DF2\u5C31\u7EEA \xB7 \u5DF2\u52A0\u8F7D" : "\u5DF2\u5C31\u7EEA", "ok");
            btnDownload.textContent = "\u91CD\u65B0\u4E0B\u8F7D";
            btnDownload.disabled = isOtherDownloading;
            btnDelete.disabled = isOtherDownloading;
            btnUnload.disabled = !loaded;
          } else {
            badge.set("\u672A\u4E0B\u8F7D", "warn");
            btnDownload.textContent = "\u4E0B\u8F7D\u6A21\u578B";
            btnDownload.disabled = isOtherDownloading;
            btnDelete.disabled = true;
            btnUnload.disabled = true;
          }
        }
        const parts = [];
        if (actionHint) parts.push(actionHint);
        if (isOtherDownloading) {
          parts.push(
            dlTag ? `\u53E6\u4E00\u6A21\u578B\uFF08${dlTag}\uFF09\u6B63\u5728\u4E0B\u8F7D\u4E2D\uFF0C\u5DF2\u7981\u7528\u5E76\u884C\u4E0B\u8F7D` : "\u5DF2\u6709\u6A21\u578B\u4E0B\u8F7D\u4EFB\u52A1\u8FDB\u884C\u4E2D\uFF0C\u8BF7\u7B49\u5F85\u5B8C\u6210"
          );
        }
        if (dl.failed && dl.error && dlTag === profileId) {
          parts.push(`\u4E0B\u8F7D\u5931\u8D25\uFF1A${dl.error}`);
        } else if (dl.done && !dl.active && dlTag === profileId) {
          parts.push("\u6A21\u578B\u4E0B\u8F7D\u5B8C\u6210\uFF0C\u53EF\u7ACB\u5373\u4F7F\u7528\u3002");
        }
        statusLine.textContent = parts.join(" \xB7 ");
      }
      syncProfileMetadata();
      return {
        el: wrap,
        setProfile,
        updateStatus
      };
    }
    const slotNvs = createModelSlot({
      slotTitle: "1. \u4EBA\u58F0\u5206\u79BB\uFF08NVS\uFF09",
      initialProfileId: nvsModelToProfileId(initNvsModel),
      onMirrorChange: (_pid, val) => {
        savePatch({ nvsMirror: val });
      }
    });
    const slotVad = createModelSlot({
      slotTitle: "2. \u8BED\u97F3\u7AEF\u70B9\u68C0\u6D4B\uFF08Silero VAD\uFF09",
      initialProfileId: "silero_vad",
      onMirrorChange: (_pid, val) => {
        savePatch({ vadMirror: val });
      }
    });
    const slotLocalAsr = createModelSlot({
      slotTitle: "3. \u672C\u5730\u8BED\u97F3\u8BC6\u522B",
      initialProfileId: initLocalAsrModel,
      onMirrorChange: (pid, val) => {
        if (pid === "sense_voice") {
          saveAlignMirrorPatch(val);
        } else {
          savePatch({ qwenAsrMirror: val });
        }
      }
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
      const latest = ((typeof getConfig2 === "function" ? getConfig2() : null) || {}).generate || {};
      const route = latest.route === "local_asr" ? "local_asr" : latest.route === "cloud_asr" ? "cloud_asr" : "cloud_audio";
      const nvsModel = normalizeNvsModel2(latest.nvsModel);
      const localAsrModel = latest.localAsrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
      const cloudAsr = Object.assign(
        {
          protocol: "openai-audio",
          baseUrl: CLOUD_ASR_DEFAULTS["openai-audio"].baseUrl,
          apiKey: "",
          model: CLOUD_ASR_DEFAULTS["openai-audio"].model,
          language: "auto",
          prompt: ""
        },
        latest.cloudAsr || {}
      );
      applyRouteVisibility(route);
      swAuto.setChecked(Boolean(latest.auto));
      swGenAmll.setChecked(Boolean(latest.useAmll));
      genAmllCollapse.classList.toggle("is-hidden", !latest.useAmll);
      syncGenAmllPriority(latest.amllPriority === "amll" ? "amll" : "official");
      swVocalSep.setChecked(Boolean(latest.useVocalSep));
      badgeNvs.set(
        latest.useVocalSep ? "\u5DF2\u542F\u7528" : "\u53EF\u9009",
        latest.useVocalSep ? "ok" : "muted"
      );
      nvsModelSelect.setValue(nvsModel);
      bitrateSelect.setValue(String(latest.audioBitrateKbps || 40));
      cloudAsrBitrateSelect.setValue(String(latest.audioBitrateKbps || 40));
      endpointForm.update(latest.endpoint);
      promptEditor.setContent({
        value: latest.prompt || "",
        defaultText: DEFAULT_PROMPTS.generate,
        readonlyConstraint: FORMAT_CONSTRAINTS.generate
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
      badgePolish.set(polishOn ? "\u5DF2\u542F\u7528" : "\u672A\u542F\u7528", polishOn ? "ok" : "muted");
      rowPolishPrompt.el.classList.toggle("is-hidden", !polishOn);
      polishPromptEditor.setContent({
        value: latest.polishPrompt || "",
        defaultText: DEFAULT_PROMPTS.polish,
        readonlyConstraint: FORMAT_CONSTRAINTS.polish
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
      refreshStatus
    };
  }

  // src/ui/tab-translate.js
  var PROMPT_SUBTABS = [
    {
      key: "translate",
      configField: "translatePrompt",
      tabLabel: "\u7FFB\u8BD1\u63D0\u793A\u8BCD",
      editorLabel: "\u4EC5\u7FFB\u8BD1\u63D0\u793A\u8BCD",
      editorDesc: "\u63A7\u5236\u4EC5\u7FFB\u8BD1\u65F6\u7684\u76EE\u6807\u8BED\u8A00\u4E0E\u6587\u98CE\uFF0C\u53EF\u5728\u63D0\u793A\u8BCD\u4E2D\u81EA\u7531\u6307\u5B9A\u8BED\u8A00"
    },
    {
      key: "romanize",
      configField: "romanizePrompt",
      tabLabel: "\u97F3\u8BD1\u63D0\u793A\u8BCD",
      editorLabel: "\u4EC5\u97F3\u8BD1\u63D0\u793A\u8BCD",
      editorDesc: "\u63A7\u5236\u4EC5\u97F3\u8BD1\u6216\u4F7F\u7528\u72EC\u7ACB\u6A21\u578B\u65F6\u7684\u6CE8\u97F3\u98CE\u683C\u4E0E\u89C4\u5219"
    },
    {
      key: "combined",
      configField: "combinedPrompt",
      tabLabel: "\u5408\u5E76\u8BF7\u6C42\u63D0\u793A\u8BCD",
      editorLabel: "\u7FFB\u8BD1 + \u97F3\u8BD1\u5408\u5E76\u63D0\u793A\u8BCD",
      editorDesc: "\u5171\u7528\u540C\u4E00\u6A21\u578B\u4E14\u540C\u65F6\u9700\u8981\u7FFB\u8BD1\u4E0E\u97F3\u8BD1\u65F6\uFF0C\u5355\u6B21\u8BF7\u6C42\u4E00\u5E76\u751F\u6210"
    }
  ];
  function createTranslateTab({ getConfig: getConfig2, updateConfig: updateConfig2, saveConfig: saveConfig2, events: events2 } = {}) {
    const el = document.createElement("div");
    el.className = "lf-tab-panel";
    function savePatch(trPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        translate: Object.assign({}, cur.translate || {}, trPatch)
      }) || Object.assign({}, cur, { translate: Object.assign({}, cur.translate || {}, trPatch) });
      saveConfig2?.();
      if (events2 && typeof events2.emit === "function") {
        events2.emit("config-changed", next);
      }
      return next;
    }
    const cfg = getConfig2() || {};
    const tr = cfg.translate || {};
    const cardStrategy = createCard("\u7FFB\u8BD1\u4E0E\u97F3\u8BD1\u7B56\u7565");
    const swAutoTranslate = createSwitch(tr.autoTranslate !== false, (checked) => {
      savePatch({ autoTranslate: checked });
    });
    const rowAutoTranslate = createRow(
      "\u81EA\u52A8\u7FFB\u8BD1\u5916\u8BED\u6B4C\u8BCD",
      "\u68C0\u6D4B\u5230\u5916\u8BED\u6B4C\u66F2\u4E14\u65E0\u5B98\u65B9\u8BD1\u6587\u65F6\u81EA\u52A8\u7FFB\u8BD1\uFF08\u8DF3\u8FC7\u7EAF\u97F3\u4E50\uFF09\uFF1B\u9876\u90E8\u300C\u7FFB\u8BD1\u300D\u6309\u94AE\u53EF\u624B\u52A8\u5F3A\u5236\u89E6\u53D1",
      swAutoTranslate.el
    );
    const swAutoRomanize = createSwitch(Boolean(tr.autoRomanize), (checked) => {
      savePatch({ autoRomanize: checked });
    });
    const rowAutoRomanize = createRow(
      "\u81EA\u52A8\u751F\u6210\u5916\u8BED\u97F3\u8BD1",
      "\u68C0\u6D4B\u5230\u5916\u8BED\u6B4C\u66F2\u4E14\u65E0\u5B98\u65B9\u97F3\u8BD1\u65F6\u81EA\u52A8\u6CE8\u97F3\uFF08\u8DF3\u8FC7\u7EAF\u97F3\u4E50\uFF09\uFF1B\u9876\u90E8\u300C\u97F3\u8BD1\u300D\u6309\u94AE\u53EF\u624B\u52A8\u5F3A\u5236\u89E6\u53D1",
      swAutoRomanize.el
    );
    const AMLL_TRANS_PRIORITY_DESCS = {
      official: "\u5B98\u65B9\u4F18\u5148\uFF1A\u4EC5\u65E0\u5B98\u65B9\u8BD1\u6587\u65F6\u4F7F\u7528 AMLL \u8BCD\u5E93\uFF0C\u672A\u547D\u4E2D\u518D\u56DE\u9000\u5927\u6A21\u578B\u7FFB\u8BD1",
      amll: "AMLL \u4F18\u5148\uFF1A\u5DF2\u6709\u5B98\u65B9\u8BD1\u6587\u65F6\u4E5F\u4F18\u5148\u4F7F\u7528 AMLL \u8BCD\u5E93\u8BD1\u6587"
    };
    const AMLL_ROMAN_PRIORITY_DESCS = {
      official: "\u5B98\u65B9\u4F18\u5148\uFF1A\u4EC5\u65E0\u5B98\u65B9\u97F3\u8BD1\u65F6\u4F7F\u7528 AMLL \u8BCD\u5E93\uFF0C\u672A\u547D\u4E2D\u518D\u56DE\u9000\u5927\u6A21\u578B\u97F3\u8BD1",
      amll: "AMLL \u4F18\u5148\uFF1A\u5DF2\u6709\u5B98\u65B9\u97F3\u8BD1\u65F6\u4E5F\u4F18\u5148\u4F7F\u7528 AMLL \u8BCD\u5E93\u97F3\u8BD1"
    };
    function createPrioritySeg(initVal, descs, onChange) {
      const group = document.createElement("div");
      group.className = "lf-seg-group";
      const btns = /* @__PURE__ */ new Map();
      let rowRef = null;
      const sync = (val) => {
        const active = val === "amll" ? "amll" : "official";
        btns.forEach((btn, k) => btn.classList.toggle("active", k === active));
        if (rowRef) rowRef.setDesc(descs[active]);
      };
      for (const it of [
        { value: "official", label: "\u5B98\u65B9\u4F18\u5148" },
        { value: "amll", label: "AMLL \u4F18\u5148" }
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
      rowRef = createRow("\u5B98\u65B9\u4E0E AMLL \u4F18\u5148\u7EA7", descs[activeInit], group);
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
      "\u8BD1\u6587\u4F7F\u7528 AMLL \u8BCD\u5E93",
      "\u4ECE AMLL \u5F00\u6E90\u8BCD\u5E93\u83B7\u53D6\u8BD1\u6587\uFF0C\u547D\u4E2D\u76EE\u6807\u8BED\u8A00\u76F4\u63A5\u91C7\u7528\u5E76\u514D\u53BB LLM \u8BF7\u6C42\uFF0C\u672A\u547D\u4E2D\u81EA\u52A8\u56DE\u9000",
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
      "AMLL \u8BD1\u6587\u8BED\u8A00",
      "\u4ECE AMLL TTML \u8BCD\u5E93\u4E2D\u4F18\u5148\u5339\u914D\u6307\u5B9A\u8BED\u8A00\u7684\u8BD1\u6587\uFF1B\u82E5\u8BCD\u5E93\u65E0\u8BE5\u8BED\u8A00\u5219\u56DE\u9000\u81F3\u5927\u6A21\u578B\u7FFB\u8BD1",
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
      "\u97F3\u8BD1\u4F7F\u7528 AMLL \u8BCD\u5E93",
      "\u4ECE AMLL \u5F00\u6E90\u8BCD\u5E93\u83B7\u53D6\u7F57\u9A6C\u97F3 / \u97F3\u8BD1\uFF0C\u547D\u4E2D\u76F4\u63A5\u91C7\u7528\u5E76\u514D\u53BB LLM \u8BF7\u6C42\uFF0C\u672A\u547D\u4E2D\u81EA\u52A8\u56DE\u9000",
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
      "\u9644\u5E26\u97F3\u9891\u8F85\u52A9\u7406\u89E3",
      "\u8BF7\u6C42\u65F6\u9644\u5E26\u538B\u7F29\u97F3\u9891\u8F85\u52A9\u628A\u63E1\u8BED\u5883\uFF1B\u4E0D\u652F\u6301\u97F3\u9891\u8F93\u5165\u7684\u6A21\u578B\u4F1A\u81EA\u52A8\u56DE\u9000\u4E3A\u7EAF\u6587\u672C",
      swAttachAudio.el
    );
    const thresholdRange = createRange(
      1,
      10,
      1,
      tr.foreignLineThreshold ?? 2,
      (v) => `${v} \u53E5`,
      (val) => {
        savePatch({ foreignLineThreshold: val });
      }
    );
    const rowThreshold = createRow(
      "\u5916\u8BED\u5224\u5B9A\u6700\u5C11\u53E5\u6570",
      "\u6B4C\u8BCD\u4E2D\u81F3\u5C11\u5305\u542B\u8BBE\u5B9A\u53E5\u6570\u7684\u975E\u4E2D\u6587\u5185\u5BB9\u65F6\u624D\u89E6\u53D1\u81EA\u52A8\u4EFB\u52A1\uFF08\u81EA\u52A8\u6392\u9664\u7A7A\u884C\u4E0E\u4F5C\u8BCD\u4F5C\u66F2\u7B49\u5143\u4FE1\u606F\uFF09\uFF0C\u9ED8\u8BA4 2 \u53E5",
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
    const cardEndpoint = createCard("\u7FFB\u8BD1\u6A21\u578B\u63A5\u53E3");
    const translateEndpointForm = createEndpointForm({
      endpoint: tr.endpoint,
      onChange: (nextEp) => {
        savePatch({ endpoint: nextEp });
      }
    });
    cardEndpoint.el.appendChild(translateEndpointForm.el);
    el.appendChild(cardEndpoint.el);
    const cardRomaEndpoint = createCard("\u97F3\u8BD1\u6A21\u578B\u63A5\u53E3");
    const romanizeCollapse = document.createElement("div");
    romanizeCollapse.className = "lf-collapse" + (tr.romanizeIndependent ? "" : " is-hidden");
    const swRomaIndependent = createSwitch(Boolean(tr.romanizeIndependent), (checked) => {
      savePatch({ romanizeIndependent: checked });
      romanizeCollapse.classList.toggle("is-hidden", !checked);
    });
    const rowRomaIndependent = createRow(
      "\u4F7F\u7528\u72EC\u7ACB\u97F3\u8BD1\u6A21\u578B",
      "\u9ED8\u8BA4\u5173\u95ED\uFF1A\u590D\u7528\u4E0A\u65B9\u7FFB\u8BD1\u6A21\u578B\u5E76\u5408\u5E76\u5355\u6B21\u8BF7\u6C42\uFF1B\u5F00\u542F\u540E\u53EF\u4F7F\u7528\u72EC\u7ACB\u63A5\u53E3\u5E76\u884C\u5904\u7406\u97F3\u8BD1",
      swRomaIndependent.el
    );
    const romanizeEndpointForm = createEndpointForm({
      endpoint: tr.romanizeEndpoint,
      onChange: (nextEp) => {
        savePatch({ romanizeEndpoint: nextEp });
      }
    });
    romanizeCollapse.appendChild(romanizeEndpointForm.el);
    cardRomaEndpoint.el.appendChild(rowRomaIndependent.el);
    cardRomaEndpoint.el.appendChild(romanizeCollapse);
    el.appendChild(cardRomaEndpoint.el);
    const cardPrompts = createCard("\u63D0\u793A\u8BCD\u6A21\u677F");
    const subTabsBar = document.createElement("div");
    subTabsBar.className = "lf-prompt-tabs";
    let activePromptKey = "translate";
    const subTabButtons = /* @__PURE__ */ new Map();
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
      }
    });
    function selectPromptTab(key) {
      activePromptKey = key;
      const meta = PROMPT_SUBTABS.find((t) => t.key === key) || PROMPT_SUBTABS[0];
      subTabButtons.forEach((btn, k) => {
        btn.classList.toggle("active", k === meta.key);
      });
      const latestTr = (getConfig2() || {}).translate || {};
      promptEditor.setContent({
        label: meta.editorLabel,
        desc: meta.editorDesc,
        value: latestTr[meta.configField] || "",
        defaultText: DEFAULT_PROMPTS[meta.key],
        readonlyConstraint: FORMAT_CONSTRAINTS[meta.key]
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
      const latest = (getConfig2() || {}).translate || {};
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
      refresh
    };
  }

  // src/ui/tab-align.js
  var AMLL_PRIORITY_DESCS = {
    official: "\u5B98\u65B9\u5DF2\u6709\u9010\u5B57\u6B4C\u8BCD\u65F6\u4FDD\u6301\u5B98\u65B9\u4E0D\u53D8\uFF1B\u5B98\u65B9\u7F3A\u5931\u9010\u5B57\u6216\u65E0\u6B4C\u8BCD\u65F6\u91C7\u7528 AMLL \u8BCD\u5E93",
    amll: "\u53EA\u8981 AMLL \u8BCD\u5E93\u547D\u4E2D\uFF0C\u4F18\u5148\u91C7\u7528 AMLL \u7CBE\u6821\u9010\u5B57\u3001\u8BD1\u6587\u4E0E\u97F3\u8BD1\uFF08\u624B\u52A8\u7F16\u8F91\u59CB\u7EC8\u4F18\u5148\uFF09"
  };
  function formatMB2(bytes) {
    return `${((Number(bytes) || 0) / 1048576).toFixed(1)} MB`;
  }
  function createAlignTab({
    getConfig: getConfig2,
    updateConfig: updateConfig2,
    saveConfig: saveConfig2,
    models,
    nativeBridge,
    publicApi: publicApi2,
    getPublicApi,
    events: events2
  }) {
    const resolvePublicApi = () => (typeof getPublicApi === "function" ? getPublicApi() : null) || publicApi2 || (typeof window !== "undefined" ? window.LyricForge : null) || null;
    const el = document.createElement("div");
    el.className = "lf-tab-panel";
    function saveAlignPatch(alignPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        align: Object.assign({}, cur.align || {}, alignPatch)
      }) || Object.assign({}, cur, { align: Object.assign({}, cur.align || {}, alignPatch) });
      saveConfig2?.();
      if (events2 && typeof events2.emit === "function") {
        events2.emit("config-changed", next);
      }
      return next;
    }
    function saveAmllPatch(amllPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        amll: Object.assign({}, cur.amll || {}, amllPatch)
      }) || Object.assign({}, cur, { amll: Object.assign({}, cur.amll || {}, amllPatch) });
      saveConfig2?.();
      if (events2 && typeof events2.emit === "function") {
        events2.emit("config-changed", next);
      }
      return next;
    }
    function syncNativeAllConfig(cfg2) {
      if (!nativeBridge?.checkNativeAvailable?.()) return;
      if (typeof nativeBridge.syncNativeConfig === "function") {
        nativeBridge.syncNativeConfig(cfg2);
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
            label: "NLA v3\uFF08\u63A8\u8350 \xB7 \u6B4C\u58F0\u4E13\u7CBE \xB7 ~8.6 MB\uFF09",
            title: "\u8BED\u97F3\u5BF9\u9F50\u6A21\u578B\uFF08NLA v3\uFF09",
            desc: "\u76F4\u63A5\u542C\u6DF7\u97F3 \xB7 20ms \u7CBE\u5EA6",
            mirrors: { github: { label: "GitHub \u5B98\u65B9" }, ghproxy: { label: "GH-Proxy \u56FD\u5185\u955C\u50CF" } },
            defaultMirror: "github"
          },
          {
            id: "sense_voice",
            label: "SenseVoice-small INT8\uFF08\u901A\u7528\u591A\u8BED \xB7 ~228 MB\uFF09",
            title: "\u8BED\u97F3\u5BF9\u9F50\u6A21\u578B\uFF08SenseVoice-small INT8\uFF09",
            desc: "ONNX Runtime \u901A\u7528\u591A\u8BED\u6A21\u578B",
            mirrors: { hf_mirror: { label: "HF-Mirror \u56FD\u5185\u955C\u50CF" }, huggingface: { label: "HuggingFace \u5B98\u65B9" } },
            defaultMirror: "hf_mirror"
          }
        );
      }
      return list;
    }
    function getProfile(cfg2) {
      if (models?.getActiveProfile) return models.getActiveProfile(cfg2);
      const list = getProfilesList();
      const id = cfg2?.align?.modelType || "nla_v3";
      return list.find((p) => p.id === id) || list[0];
    }
    function getMirrorOptions(profile) {
      const mirrors = profile?.mirrors || {};
      return Object.keys(mirrors).map((k) => ({
        value: k,
        label: mirrors[k]?.label || k
      }));
    }
    function getActiveMirror(cfg2, profile) {
      if (models?.getActiveMirrorKey) return models.getActiveMirrorKey(cfg2);
      const k = profile.id === "nla_v3" ? cfg2?.align?.nlaMirror : cfg2?.align?.svMirror;
      return profile.mirrors?.[k] ? k : profile.defaultMirror;
    }
    const cfg = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
    const alignCfg = cfg.align || {};
    const initProfile = getProfile(cfg);
    const modelBadge = createBadge("\u68C0\u6D4B\u4E2D...", "muted");
    const cardModel = createCard(initProfile.title || "\u8BED\u97F3\u5BF9\u9F50\u6A21\u578B\u7BA1\u7406", modelBadge.el);
    const modelSelect = createGlassSelect(
      getProfilesList().map((p) => ({ value: p.id, label: p.label })),
      initProfile.id,
      (val) => {
        const nextCfg = saveAlignPatch({ modelType: val });
        syncNativeAllConfig(nextCfg);
        const p = getProfile(nextCfg);
        cardModel.setTitle(p.title || "\u8BED\u97F3\u5BF9\u9F50\u6A21\u578B\u7BA1\u7406");
        rowModelType.setDesc(p.desc || "");
        rowModelCtrl.setDesc(models?.getActiveModelDir?.(nextCfg) || "");
        mirrorSelect.setOptions(getMirrorOptions(p), getActiveMirror(nextCfg, p));
        refreshStatus();
      },
      { width: "260px" }
    );
    const rowModelType = createRow("\u5BF9\u9F50\u6A21\u578B", initProfile.desc || "", modelSelect.el);
    const mirrorSelect = createGlassSelect(
      getMirrorOptions(initProfile),
      getActiveMirror(cfg, initProfile),
      (val) => {
        const p = getProfile(getConfig2());
        if (p.id === "nla_v3") saveAlignPatch({ nlaMirror: val });
        else saveAlignPatch({ svMirror: val });
      },
      { width: "260px" }
    );
    const rowMirror = createRow(
      "\u4E0B\u8F7D\u6E90\u955C\u50CF",
      "\u6A21\u578B\u6309\u9700\u4E0B\u8F7D\u81F3\u672C\u5730\u6570\u636E\u76EE\u5F55\uFF08SenseVoice \u4E0E\u672C\u5730 ASR \u5171\u7528\u6A21\u578B\u6587\u4EF6\uFF09",
      mirrorSelect.el
    );
    const modelActions = document.createElement("div");
    modelActions.className = "lf-actions";
    let modelActionHint = "";
    const btnDownload = createButton(
      "\u4E0B\u8F7D\u6A21\u578B",
      () => {
        modelActionHint = "";
        if (!nativeBridge?.checkNativeAvailable?.()) {
          modelActionHint = "\u539F\u751F\u6A21\u5757\u5C1A\u672A\u52A0\u8F7D\uFF0C\u8BF7\u5148\u91CD\u542F\u7F51\u6613\u4E91\u52A0\u8F7D lyricforge_native.dll\u3002";
          refreshStatus();
          return;
        }
        const latestCfg = getConfig2();
        const activeId = getProfile(latestCfg).id;
        syncNativeAllConfig(latestCfg);
        const ok = typeof models?.startProfileDownload === "function" ? models.startProfileDownload(activeId, latestCfg) : models?.startModelDownload?.(latestCfg);
        if (ok === false) {
          modelActionHint = "\u542F\u52A8\u6A21\u578B\u4E0B\u8F7D\u5931\u8D25\uFF08\u53EF\u80FD\u5DF2\u6709\u53E6\u4E00\u9879\u4E0B\u8F7D\u6B63\u5728\u8FDB\u884C\uFF09\uFF0C\u8BF7\u68C0\u67E5\u72B6\u6001\u540E\u91CD\u8BD5\u3002";
        }
        refreshStatus();
      },
      { variant: "primary" }
    );
    const btnCancelDl = createButton("\u53D6\u6D88", () => {
      nativeBridge?.nativeCall?.("lyricforge.download_cancel");
      refreshStatus();
    });
    btnCancelDl.style.display = "none";
    const btnUnload = createButton("\u5378\u8F7D\u5185\u5B58", () => {
      nativeBridge?.nativeCall?.("lyricforge.unload");
      setTimeout(refreshStatus, 180);
    });
    const btnDelete = createButton(
      "\u5220\u9664\u6A21\u578B",
      () => {
        const latestCfg = getConfig2();
        const activeId = getProfile(latestCfg).id;
        if (typeof models?.deleteProfileFiles === "function") {
          models.deleteProfileFiles(activeId, latestCfg);
        } else {
          models?.deleteModelFiles?.(latestCfg);
        }
        events2?.emit?.("models-changed");
        setTimeout(refreshStatus, 180);
      },
      { variant: "danger" }
    );
    modelActions.appendChild(btnDownload);
    modelActions.appendChild(btnCancelDl);
    modelActions.appendChild(btnUnload);
    modelActions.appendChild(btnDelete);
    const rowModelCtrl = createRow(
      "\u6A21\u578B\u76EE\u5F55\u4E0E\u64CD\u4F5C",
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
    const cardSched = createCard("\u5BF9\u9F50\u7B56\u7565");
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
      "\u81EA\u52A8\u9010\u5B57\u5BF9\u9F50",
      "\u5BF9\u65E0\u9010\u5B57\u65F6\u95F4\u8F74\u7684 LRC \u6B4C\u8BCD\u81EA\u52A8\u751F\u6210\u9010\u5B57\u8FDB\u5EA6\uFF0C\u4F18\u5148\u5BF9\u9F50\u5F53\u524D\u64AD\u653E\u4F4D\u7F6E\u9644\u8FD1",
      swEnabled.el
    );
    const swPreAlign = createSwitch(alignCfg.preAlignNext !== false, (checked) => {
      saveAlignPatch({ preAlignNext: checked });
    });
    const rowPreAlign = createRow(
      "\u7A7A\u95F2\u9884\u5BF9\u9F50\u4E0B\u4E00\u9996",
      "\u5F53\u524D\u6B4C\u66F2\u5B8C\u6210\u540E\uFF0C\u82E5\u4E0B\u4E00\u9996\u5DF2\u7F13\u5B58\u6216\u4E3A\u672C\u5730\u6587\u4EF6\uFF0C\u5219\u5728\u540E\u53F0\u63D0\u524D\u5BF9\u9F50\u4EE5\u5B9E\u73B0\u5207\u6B4C\u5373\u73B0",
      swPreAlign.el
    );
    const swAutoFix = createSwitch(alignCfg.autoFixLrcOffset !== false, (checked) => {
      saveAlignPatch({ autoFixLrcOffset: checked });
    });
    const rowAutoFix = createRow(
      "\u81EA\u52A8\u7EA0\u6B63\u9519\u8F74 LRC",
      "\u68C0\u6D4B\u5230\u5B98\u65B9 LRC \u6574\u4F53\u504F\u79FB\uFF08\u2265 1.5 \u79D2\uFF09\u65F6\u81EA\u52A8\u4FEE\u6B63\u65F6\u95F4\u8F74\uFF08\u4EC5 NLA v3 \u652F\u6301\uFF09",
      swAutoFix.el
    );
    const swAlignVocalSep = createSwitch(Boolean(alignCfg.useVocalSep), (checked) => {
      saveAlignPatch({ useVocalSep: checked });
    });
    const rowAlignVocalSep = createRow(
      "\u5BF9\u9F50\u524D\u5206\u79BB\u4EBA\u58F0\uFF08NVS\uFF09",
      "\u9ED8\u8BA4\u5173\u95ED\uFF1B\u5F00\u542F\u540E\u5728\u5BF9\u9F50\u524D\u63D0\u53D6\u7EAF\u4EBA\u58F0\u4EE5\u964D\u4F4E\u4F34\u594F\u5E72\u6270\uFF08\u590D\u7528\u751F\u6210\u9875\u5DF2\u4E0B\u8F7D\u7684 NVS \u6A21\u578B\u4E0E\u4EBA\u58F0\u7F13\u5B58\uFF0C\u672A\u4E0B\u8F7D\u65F6\u81EA\u52A8\u56DE\u9000\u76F4\u63A5\u5BF9\u9F50\uFF09",
      swAlignVocalSep.el
    );
    const notePerfMoved = document.createElement("div");
    notePerfMoved.className = "lf-note";
    notePerfMoved.textContent = "\u63A8\u7406\u7EBF\u7A0B\u6570\u3001\u7A7A\u95F2\u91CA\u653E\u5185\u5B58\u3001\u7F51\u7EDC\u4EE3\u7406\u4E0E\u7F13\u5B58\u7BA1\u7406\u4F4D\u4E8E\u300C\u901A\u7528\u300D\u5206\u9875\u3002";
    cardSched.el.appendChild(rowEnabled.el);
    cardSched.el.appendChild(rowPreAlign.el);
    cardSched.el.appendChild(rowAutoFix.el);
    cardSched.el.appendChild(rowAlignVocalSep.el);
    cardSched.el.appendChild(notePerfMoved);
    el.appendChild(cardSched.el);
    const amllCfg = cfg.amll || {};
    const cardAmll = createCard("AMLL \u9010\u5B57\u6B4C\u8BCD\u5E93");
    const amllDetailsWrap = document.createElement("div");
    amllDetailsWrap.className = "lf-collapse" + (amllCfg.enabled ? "" : " is-hidden");
    const swAmllEnabled = createSwitch(Boolean(amllCfg.enabled), (checked) => {
      saveAmllPatch({ enabled: checked });
      amllDetailsWrap.classList.toggle("is-hidden", !checked);
    });
    const rowAmllEnabled = createRow(
      "\u4F7F\u7528 AMLL \u8BCD\u5E93",
      "\u6309\u7F51\u6613\u4E91\u6B4C\u66F2 ID \u83B7\u53D6 AMLL \u5F00\u6E90 TTML \u9010\u5B57\u6B4C\u8BCD\u5E93\u4E2D\u7684\u7CBE\u6821\u9010\u5B57\u3001\u8BD1\u6587\u4E0E\u97F3\u8BD1",
      swAmllEnabled.el
    );
    const amllPriorityGroup = document.createElement("div");
    amllPriorityGroup.className = "lf-seg-group";
    const amllPriorityBtns = /* @__PURE__ */ new Map();
    const priorityItems = [
      { value: "official", label: "\u5B98\u65B9\u4F18\u5148" },
      { value: "amll", label: "AMLL \u4F18\u5148" }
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
      "\u5B98\u65B9\u4E0E AMLL \u4F18\u5148\u7EA7",
      AMLL_PRIORITY_DESCS[initPriority],
      amllPriorityGroup
    );
    syncPriorityVisual(initPriority);
    const swAmllPreferAlign = createSwitch(amllCfg.preferOverAlign !== false, (checked) => {
      saveAmllPatch({ preferOverAlign: checked });
    });
    const rowAmllPreferAlign = createRow(
      "\u4F18\u5148\u4E8E\u672C\u5730\u9010\u5B57\u5BF9\u9F50",
      "\u5F00\u542F\u65F6\u4F18\u5148\u4F7F\u7528 AMLL \u8BCD\u5E93\u7684\u9010\u5B57\u65F6\u95F4\u8F74\uFF0C\u672A\u547D\u4E2D\u518D\u8FD0\u884C\u672C\u5730\u5BF9\u9F50\u6A21\u578B\uFF1B\u5173\u95ED\u65F6\u4F18\u5148\u4F7F\u7528\u672C\u5730\u5BF9\u9F50",
      swAmllPreferAlign.el
    );
    amllDetailsWrap.appendChild(rowAmllPriority.el);
    amllDetailsWrap.appendChild(rowAmllPreferAlign.el);
    cardAmll.el.appendChild(rowAmllEnabled.el);
    cardAmll.el.appendChild(amllDetailsWrap);
    el.appendChild(cardAmll.el);
    function refreshStatus() {
      if (!nativeBridge?.checkNativeAvailable?.()) {
        modelBadge.set("\u9700\u91CD\u542F\u52A0\u8F7D\u539F\u751F DLL", "warn");
        btnDownload.disabled = true;
        btnUnload.disabled = true;
        btnDelete.disabled = true;
        btnCancelDl.style.display = "none";
        progressWrap.classList.remove("show");
        modelStatusLine.textContent = modelActionHint || "\u9996\u6B21\u90E8\u7F72\u6216\u66F4\u65B0 lyricforge_native.dll \u540E\uFF0C\u8BF7\u91CD\u542F\u7F51\u6613\u4E91\u5BA2\u6237\u7AEF\u751F\u6548\u3002";
        return;
      }
      const st = nativeBridge.nativeCallJson?.("lyricforge.status");
      if (!st) return;
      const latestCfg = getConfig2();
      const activeId = getProfile(latestCfg).id;
      const dl = st.download || {};
      const dlTag = String(dl.tag || "");
      const isThisDownloading = Boolean(dl.active && (!dlTag || dlTag === activeId));
      const isOtherDownloading = Boolean(dl.active && !isThisDownloading);
      const modelInfo = st.models && st.models[activeId];
      const ready = modelInfo ? Boolean(modelInfo.ready) : !st.modelType || st.modelType === activeId ? Boolean(st.modelReady) : false;
      const loaded = modelInfo ? Boolean(modelInfo.loaded) : !st.modelType || st.modelType === activeId ? Boolean(st.modelLoaded) : false;
      if (isThisDownloading) {
        modelBadge.set("\u6A21\u578B\u4E0B\u8F7D\u4E2D", "");
        btnDownload.style.display = "none";
        btnCancelDl.style.display = "";
        btnDelete.disabled = true;
        btnUnload.disabled = true;
        progressWrap.classList.add("show");
        const pct = dl.total > 0 ? Math.min(100, Math.round(dl.downloaded * 100 / dl.total)) : 0;
        progressFill.style.width = `${pct}%`;
        const idx = Number(dl.fileIndex) || 0;
        const tot = Number(dl.totalFiles) || 1;
        progressText.textContent = `\u6B63\u5728\u4E0B\u8F7D (${idx + 1}/${tot}) ${dl.currentFile || ""}\uFF1A${formatMB2(
          dl.downloaded
        )}${dl.total > 0 ? ` / ${formatMB2(dl.total)} (${pct}%)` : ""}`;
      } else {
        btnDownload.style.display = "";
        btnCancelDl.style.display = "none";
        progressWrap.classList.remove("show");
        if (ready) {
          modelBadge.set(loaded ? "\u6A21\u578B\u5DF2\u52A0\u8F7D" : "\u6A21\u578B\u5DF2\u5C31\u7EEA\uFF08\u6309\u9700\u52A0\u8F7D\uFF09", "ok");
          btnDownload.textContent = "\u91CD\u65B0\u4E0B\u8F7D";
          btnDownload.disabled = isOtherDownloading;
          btnDelete.disabled = isOtherDownloading;
          btnUnload.disabled = !loaded;
        } else {
          modelBadge.set("\u672A\u4E0B\u8F7D\u6A21\u578B", "warn");
          btnDownload.textContent = "\u4E0B\u8F7D\u6A21\u578B";
          btnDownload.disabled = isOtherDownloading;
          btnDelete.disabled = true;
          btnUnload.disabled = true;
        }
      }
      const parts = [];
      if (modelActionHint) parts.push(modelActionHint);
      if (isOtherDownloading) {
        parts.push(`\u53E6\u4E00\u6A21\u578B\uFF08${dlTag}\uFF09\u6B63\u5728\u4E0B\u8F7D\u4E2D\uFF0C\u5DF2\u9501\u5B9A\u5E76\u884C\u4E0B\u8F7D`);
      }
      if (dl.failed && dl.error && (!dlTag || dlTag === activeId)) {
        parts.push(`\u4E0B\u8F7D\u5931\u8D25\uFF1A${dl.error}`);
      } else if (dl.done && !dl.active && (!dlTag || dlTag === activeId)) {
        parts.push("\u6A21\u578B\u4E0B\u8F7D\u5B8C\u6210\uFF0C\u5207\u6B4C\u5373\u53EF\u81EA\u52A8\u9010\u5B57\u5BF9\u9F50\u3002");
      }
      if (st.busy) parts.push(`\u6B63\u5728\u5BF9\u9F50\u5F53\u524D\u6B4C\u66F2\uFF08${st.alignedCount || 0}/${st.totalCount || 0} \u53E5\uFF09`);
      else if (st.totalCount > 0 && st.alignedCount > 0) {
        parts.push(`\u6700\u8FD1\u5BF9\u9F50\uFF1A\u5DF2\u5B8C\u6210 ${st.alignedCount}/${st.totalCount} \u53E5`);
      }
      if (st.httpActiveCount > 0) parts.push(`\u6D3B\u8DC3 HTTP \u8BF7\u6C42\uFF1A${st.httpActiveCount}`);
      if (st.lastError) parts.push(`\u63D0\u793A\uFF1A${st.lastError}`);
      modelStatusLine.textContent = parts.join(" \xB7 ");
    }
    function refresh() {
      const latestCfg = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const latestAlign = latestCfg.align || {};
      const p = getProfile(latestCfg);
      cardModel.setTitle(p.title || "\u8BED\u97F3\u5BF9\u9F50\u6A21\u578B\u7BA1\u7406");
      modelSelect.setValue(p.id);
      rowModelType.setDesc(p.desc || "");
      rowModelCtrl.setDesc(models?.getActiveModelDir?.(latestCfg) || "");
      mirrorSelect.setOptions(getMirrorOptions(p), getActiveMirror(latestCfg, p));
      swEnabled.setChecked(latestAlign.enabled !== false);
      swPreAlign.setChecked(latestAlign.preAlignNext !== false);
      swAutoFix.setChecked(latestAlign.autoFixLrcOffset !== false);
      swAlignVocalSep.setChecked(Boolean(latestAlign.useVocalSep));
      const latestAmll = latestCfg.amll || {};
      const amllOn = Boolean(latestAmll.enabled);
      swAmllEnabled.setChecked(amllOn);
      amllDetailsWrap.classList.toggle("is-hidden", !amllOn);
      syncPriorityVisual(latestAmll.priority === "amll" ? "amll" : "official");
      swAmllPreferAlign.setChecked(latestAmll.preferOverAlign !== false);
      refreshStatus();
    }
    refreshStatus();
    return {
      el,
      refresh,
      refreshStatus
    };
  }

  // src/ui/tab-general.js
  var AMLL_BG_VOCAL_OPTIONS = [
    { value: "ignore", label: "\u5FFD\u7565\u80CC\u666F\u4EBA\u58F0" },
    { value: "inline", label: "\u4EE5\u62EC\u53F7\u9644\u5728\u884C\u5C3E" },
    { value: "separate", label: "\u62C6\u4E3A\u72EC\u7ACB\u884C" }
  ];
  var PROXY_MODE_OPTIONS = [
    { value: "system", label: "\u8DDF\u968F\u7CFB\u7EDF\u4EE3\u7406 / PAC" },
    { value: "none", label: "\u76F4\u8FDE\uFF08\u4E0D\u4F7F\u7528\u4EE3\u7406\uFF09" },
    { value: "custom", label: "\u81EA\u5B9A\u4E49 HTTP / HTTPS \u4EE3\u7406" }
  ];
  var STREAM_GRANULARITY_OPTIONS = [
    { value: "line", label: "\u9010\u53E5\u66F4\u65B0\uFF08\u5168\u5BBF\u4E3B\u901A\u7528\uFF09" },
    { value: "char", label: "\u9010\u5B57\u6D41\u5F0F\uFF08RNPN-Native \u4E13\u5C5E\uFF09" }
  ];
  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return "0 KB";
    if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1048576).toFixed(2)} MB`;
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
  var LYRIC_CACHE_SLIDER_MIN = 50;
  var LYRIC_CACHE_SLIDER_MAX = 2e3;
  var LYRIC_CACHE_SLIDER_STEP = 50;
  var LYRIC_CACHE_SLIDER_UNLIMITED = 2050;
  var VOCAL_CACHE_SLIDER_MIN = 5;
  var VOCAL_CACHE_SLIDER_MAX = 200;
  var VOCAL_CACHE_SLIDER_STEP = 5;
  var VOCAL_CACHE_SLIDER_UNLIMITED = 205;
  function limitToSlider(limit, min, max, unlimitedSentinel, fallback) {
    if (limit === 0) return unlimitedSentinel;
    const n = Number(limit);
    if (!Number.isFinite(n) || n < 0) return fallback;
    if (n > max) return unlimitedSentinel;
    return Math.max(min, Math.min(max, n));
  }
  function sliderToLimit(val, unlimitedSentinel) {
    return Number(val) >= unlimitedSentinel ? 0 : Math.round(Number(val));
  }
  function formatLimitText(limit, unit) {
    return limit === 0 ? "\u65E0\u9650\u5236" : `${limit} ${unit}`;
  }
  function createGeneralTab({
    getConfig: getConfig2,
    updateConfig: updateConfig2,
    saveConfig: saveConfig2,
    cache,
    nativeBridge,
    publicApi: publicApi2,
    getPublicApi,
    events: events2,
    onMasterToggle
  } = {}) {
    const resolvePublicApi = () => (typeof getPublicApi === "function" ? getPublicApi() : null) || publicApi2 || (typeof window !== "undefined" ? window.LyricForge : null) || null;
    const el = document.createElement("div");
    el.className = "lf-tab-panel";
    function emitConfigChanged(next) {
      if (events2 && typeof events2.emit === "function") {
        events2.emit("config-changed", next);
      }
    }
    function saveGeneralPatch(generalPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        general: Object.assign({}, cur.general || {}, generalPatch)
      }) || Object.assign({}, cur, { general: Object.assign({}, cur.general || {}, generalPatch) });
      saveConfig2?.();
      emitConfigChanged(next);
      return next;
    }
    function saveAlignPatch(alignPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        align: Object.assign({}, cur.align || {}, alignPatch)
      }) || Object.assign({}, cur, { align: Object.assign({}, cur.align || {}, alignPatch) });
      saveConfig2?.();
      emitConfigChanged(next);
      return next;
    }
    function saveProxyPatch(proxyPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        proxy: Object.assign({}, cur.proxy || {}, proxyPatch)
      }) || Object.assign({}, cur, { proxy: Object.assign({}, cur.proxy || {}, proxyPatch) });
      saveConfig2?.();
      emitConfigChanged(next);
      return next;
    }
    function saveCachePatch(cachePatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        cache: Object.assign({}, cur.cache || {}, cachePatch)
      }) || Object.assign({}, cur, { cache: Object.assign({}, cur.cache || {}, cachePatch) });
      saveConfig2?.();
      emitConfigChanged(next);
      return next;
    }
    function saveAmllPatch(amllPatch) {
      const cur = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const next = updateConfig2?.({
        amll: Object.assign({}, cur.amll || {}, amllPatch)
      }) || Object.assign({}, cur, { amll: Object.assign({}, cur.amll || {}, amllPatch) });
      saveConfig2?.();
      emitConfigChanged(next);
      return next;
    }
    const cfg = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
    const generalCfg = cfg.general || {};
    const cacheCfg = cfg.cache || {};
    const alignCfg = cfg.align || {};
    const proxyCfg = cfg.proxy || {};
    const initEnabled = generalCfg.enabled !== false;
    const masterBadge = createBadge(initEnabled ? "\u8FD0\u884C\u4E2D" : "\u5DF2\u505C\u7528", initEnabled ? "ok" : "warn");
    const cardMaster = createCard("\u63D2\u4EF6\u603B\u5F00\u5173", masterBadge.el);
    const swMaster = createSwitch(initEnabled, (checked) => {
      saveGeneralPatch({ enabled: checked });
      masterBadge.set(checked ? "\u8FD0\u884C\u4E2D" : "\u5DF2\u505C\u7528", checked ? "ok" : "warn");
      if (!checked) {
        try {
          resolvePublicApi()?.actions?.cancel?.();
        } catch {
        }
        try {
          nativeBridge?.nativeCall?.("lyricforge.cancel");
        } catch {
        }
        try {
          if (typeof nativeBridge?.localAsrCancel === "function") {
            nativeBridge.localAsrCancel(0);
          } else {
            nativeBridge?.nativeCallJson?.("lyricforge.local_asr_cancel", [0]);
          }
        } catch {
        }
      }
      if (typeof onMasterToggle === "function") {
        onMasterToggle(checked);
      }
    });
    const rowMaster = createRow(
      "\u542F\u7528 LyricForge",
      "\u5173\u95ED\u540E\u7ACB\u5373\u505C\u6B62\u5F53\u524D\u4EFB\u52A1\uFF0C\u5E76\u505C\u7528\u6B4C\u8BCD\u751F\u6210\u3001\u5BF9\u9F50\u4E0E\u7FFB\u8BD1\u529F\u80FD",
      swMaster.el
    );
    cardMaster.el.appendChild(rowMaster.el);
    el.appendChild(cardMaster.el);
    const cardPerf = createCard("\u6027\u80FD\u4E0E\u663E\u793A");
    const threadsRange = createRange(
      1,
      4,
      1,
      alignCfg.numThreads || 2,
      (v) => `${v} \u7EBF\u7A0B`,
      (val) => {
        const nextCfg = saveAlignPatch({ numThreads: val });
        nativeBridge?.syncNativeConfig?.(nextCfg);
      }
    );
    const rowThreads = createRow(
      "\u672C\u5730\u63A8\u7406\u7EBF\u7A0B\u6570",
      "\u4F5C\u7528\u4E8E\u672C\u5730\u5BF9\u9F50\u3001\u4EBA\u58F0\u5206\u79BB\u4E0E\u8BED\u97F3\u8BC6\u522B\uFF0C\u63A8\u8350 2 \u7EBF\u7A0B\u4EE5\u517C\u987E\u754C\u9762\u6D41\u7545\u5EA6",
      threadsRange.el
    );
    const idleRange = createRange(
      1,
      30,
      1,
      alignCfg.idleUnloadMin || 5,
      (v) => `${v} \u5206\u949F`,
      (val) => {
        const nextCfg = saveAlignPatch({ idleUnloadMin: val });
        nativeBridge?.syncNativeConfig?.(nextCfg);
      }
    );
    const rowIdle = createRow(
      "\u7A7A\u95F2\u81EA\u52A8\u91CA\u653E\u5185\u5B58",
      "\u65E0\u672C\u5730\u63A8\u7406\u4EFB\u52A1\u8FBE\u5230\u8BBE\u5B9A\u65F6\u957F\u540E\uFF0C\u81EA\u52A8\u5378\u8F7D\u6A21\u578B\u91CA\u653E\u5185\u5B58",
      idleRange.el
    );
    const rowFormatInfo = createRow(
      "\u652F\u6301\u7684\u97F3\u9891\u683C\u5F0F",
      "\u652F\u6301 FLAC / MP3 / WAV / AAC / OGG\u3001\u672C\u5730\u66F2\u5E93\u53CA\u7F51\u6613\u4E91 .ncm / .uc \u7F13\u5B58\uFF08\u4EC5\u5728\u5185\u5B58\u4E2D\u89E3\u5BC6\u89E3\u7801\uFF0C\u660E\u6587\u97F3\u9891\u4E0D\u843D\u76D8\uFF09"
    );
    const initGranularity = generalCfg.streamGranularity || cfg.translate && cfg.translate.streamGranularity || "line";
    const granularitySelect = createGlassSelect(
      STREAM_GRANULARITY_OPTIONS,
      initGranularity,
      (val) => {
        saveGeneralPatch({ streamGranularity: val });
      },
      { width: "260px" }
    );
    const rowGranularity = createRow(
      "\u6D41\u5F0F\u66F4\u65B0\u7C92\u5EA6",
      "\u63A7\u5236\u6B4C\u8BCD\u751F\u6210\u4E0E\u7FFB\u8BD1\u65F6\u7684\u4E0A\u5C4F\u8282\u594F\uFF1B\u9010\u5B57\u6D41\u5F0F\u4EC5\u5728 RNPN-Native \u4E0B\u751F\u6548\uFF0C\u5176\u4ED6\u6B4C\u8BCD\u63D2\u4EF6\u81EA\u52A8\u6309\u53E5\u66F4\u65B0",
      granularitySelect.el
    );
    cardPerf.el.appendChild(rowThreads.el);
    cardPerf.el.appendChild(rowIdle.el);
    cardPerf.el.appendChild(rowGranularity.el);
    cardPerf.el.appendChild(rowFormatInfo.el);
    el.appendChild(cardPerf.el);
    const cardProxy = createCard("\u7F51\u7EDC\u4EE3\u7406");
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
      "\u4EE3\u7406\u6A21\u5F0F",
      "\u4F5C\u7528\u4E8E\u4E91\u7AEF\u751F\u6210\u3001\u7FFB\u8BD1\u3001\u97F3\u8BD1\u53CA\u6A21\u578B\u4E0B\u8F7D\u7B49\u5168\u90E8\u7F51\u7EDC\u8BF7\u6C42",
      proxySelect.el
    );
    const proxyUrlInput = createTextInput({
      value: proxyCfg.url || "",
      placeholder: "127.0.0.1:7890 \u6216 http://127.0.0.1:7890",
      onCommit: (val) => {
        saveProxyPatch({ url: val.trim() });
      }
    });
    const rowProxyUrl = createRow(
      "\u81EA\u5B9A\u4E49\u4EE3\u7406\u5730\u5740",
      "\u4EC5\u652F\u6301 HTTP / HTTPS \u4EE3\u7406\u5730\u5740\uFF0C\u4E0D\u652F\u6301 SOCKS \u4EE3\u7406",
      proxyUrlInput.el
    );
    proxyUrlCollapse.appendChild(rowProxyUrl.el);
    cardProxy.el.appendChild(rowProxyMode.el);
    cardProxy.el.appendChild(proxyUrlCollapse);
    el.appendChild(cardProxy.el);
    const amllCfg = cfg.amll || {};
    const cardAmll = createCard("AMLL \u5F00\u6E90\u8BCD\u5E93");
    const amllBgSelect = createGlassSelect(
      AMLL_BG_VOCAL_OPTIONS,
      amllCfg.bgVocalMode || "ignore",
      (val) => {
        saveAmllPatch({ bgVocalMode: val });
      },
      { width: "220px" }
    );
    const rowAmllBgVocal = createRow(
      "\u80CC\u666F\u4EBA\u58F0\u5904\u7406",
      "\u63A7\u5236 AMLL TTML \u6B4C\u8BCD\u4E2D\u80CC\u666F\u548C\u58F0\u8F68\u7684\u5C55\u793A\u65B9\u5F0F\uFF0C\u5207\u6362\u540E\u5BF9\u5DF2\u7F13\u5B58\u6B4C\u66F2\u7ACB\u5373\u751F\u6548",
      amllBgSelect.el
    );
    const amllCustomCollapse = document.createElement("div");
    amllCustomCollapse.className = "lf-collapse" + (amllCfg.mirror === "custom" ? "" : " is-hidden");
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
      "\u8BCD\u5E93\u955C\u50CF\u6E90",
      "\u4F5C\u7528\u4E8E\u751F\u6210\u3001\u7FFB\u8BD1\u4E0E\u5BF9\u9F50\u9875\u7684 AMLL \u8BCD\u5E93\u62C9\u53D6\uFF0C\u9047\u7F51\u7EDC\u5F02\u5E38\u81EA\u52A8\u5C1D\u8BD5\u5907\u7528\u955C\u50CF",
      amllMirrorSelect.el
    );
    const amllCustomUrlInput = createTextInput({
      value: amllCfg.customUrlTemplate || "",
      placeholder: "https://example.com/ncm-lyrics/{id}.ttml",
      onCommit: (val) => {
        saveAmllPatch({ customUrlTemplate: val.trim() });
      }
    });
    const rowAmllCustomUrl = createRow(
      "\u81EA\u5B9A\u4E49\u955C\u50CF\u6A21\u677F",
      "\u4F7F\u7528 {id} \u4F5C\u4E3A\u7F51\u6613\u4E91\u6B4C\u66F2 ID \u5360\u4F4D\u7B26",
      amllCustomUrlInput.el
    );
    amllCustomCollapse.appendChild(rowAmllCustomUrl.el);
    cardAmll.el.appendChild(rowAmllBgVocal.el);
    cardAmll.el.appendChild(rowAmllMirror.el);
    cardAmll.el.appendChild(amllCustomCollapse);
    el.appendChild(cardAmll.el);
    const cardCache = createCard("\u672C\u5730\u7F13\u5B58\u7BA1\u7406");
    let cacheFeedback = "";
    const rowCacheStat = createRow("\u7F13\u5B58\u7EDF\u8BA1", "\u7EDF\u8BA1\u4E2D...");
    const initMaxLyric = cacheCfg.maxLyricCount === 0 ? 0 : Number.isFinite(Number(cacheCfg.maxLyricCount)) && Number(cacheCfg.maxLyricCount) > 0 ? Math.round(Number(cacheCfg.maxLyricCount)) : 500;
    const lyricLimitRange = createRange(
      LYRIC_CACHE_SLIDER_MIN,
      LYRIC_CACHE_SLIDER_UNLIMITED,
      LYRIC_CACHE_SLIDER_STEP,
      limitToSlider(initMaxLyric, LYRIC_CACHE_SLIDER_MIN, LYRIC_CACHE_SLIDER_MAX, LYRIC_CACHE_SLIDER_UNLIMITED, 500),
      (v) => v >= LYRIC_CACHE_SLIDER_UNLIMITED ? "\u65E0\u9650\u5236" : `${v} \u9996`,
      (val) => {
        const nextLimit = sliderToLimit(val, LYRIC_CACHE_SLIDER_UNLIMITED);
        saveCachePatch({ maxLyricCount: nextLimit });
        refreshStatus();
      }
    );
    const rowLyricLimit = createRow(
      "\u6B4C\u8BCD\u7F13\u5B58\u6570\u91CF\u4E0A\u9650",
      "\u5355\u66F2\u6B4C\u8BCD\uFF08\u751F\u6210 / \u5BF9\u9F50 / \u7FFB\u8BD1 / \u97F3\u8BD1\uFF09\u7F13\u5B58\u4E0A\u9650\uFF0C\u62D6\u81F3\u6700\u53F3\u7AEF\u4E3A\u65E0\u9650\u5236",
      lyricLimitRange.el
    );
    const initMaxVocal = cacheCfg.maxVocalCount === 0 ? 0 : Number.isFinite(Number(cacheCfg.maxVocalCount)) && Number(cacheCfg.maxVocalCount) > 0 ? Math.round(Number(cacheCfg.maxVocalCount)) : 30;
    const vocalLimitRange = createRange(
      VOCAL_CACHE_SLIDER_MIN,
      VOCAL_CACHE_SLIDER_UNLIMITED,
      VOCAL_CACHE_SLIDER_STEP,
      limitToSlider(initMaxVocal, VOCAL_CACHE_SLIDER_MIN, VOCAL_CACHE_SLIDER_MAX, VOCAL_CACHE_SLIDER_UNLIMITED, 30),
      (v) => v >= VOCAL_CACHE_SLIDER_UNLIMITED ? "\u65E0\u9650\u5236" : `${v} \u4EFD`,
      (val) => {
        const nextLimit = sliderToLimit(val, VOCAL_CACHE_SLIDER_UNLIMITED);
        const nextCfg = saveCachePatch({ maxVocalCount: nextLimit });
        nativeBridge?.syncNativeConfig?.(nextCfg);
        refreshStatus();
      }
    );
    const rowVocalLimit = createRow(
      "\u4EBA\u58F0\u5206\u79BB\u7F13\u5B58\u6570\u91CF\u4E0A\u9650",
      "NVS \u63D0\u53D6\u7684\u7EAF\u4EBA\u58F0\u7F13\u5B58\u4E0A\u9650\uFF08\u6BCF\u9996\u7EA6 7\u20138 MB\uFF09\uFF0C\u62D6\u81F3\u6700\u53F3\u7AEF\u4E3A\u65E0\u9650\u5236",
      vocalLimitRange.el
    );
    const cacheActions = document.createElement("div");
    cacheActions.className = "lf-actions";
    function handleClearCache(opts, desc) {
      if (!cache?.clearCache) return;
      const count = cache.clearCache(opts);
      cacheFeedback = `${desc}\uFF08\u5171\u5904\u7406 ${count} \u9879\uFF09`;
      refreshStatus();
    }
    const btnClearAll = createButton(
      "\u6E05\u7A7A\u5168\u90E8\u7F13\u5B58",
      () => handleClearCache({ branch: "all" }, "\u5DF2\u6E05\u7A7A\u5168\u90E8\u6B4C\u66F2\u7F13\u5B58"),
      { variant: "danger" }
    );
    const btnClearCurrent = createButton("\u6E05\u7A7A\u5F53\u524D\u66F2\u7F13\u5B58", () => {
      const songId = resolvePublicApi()?.getCurrentState?.()?.songId || nativeBridge?.getPlayingSongId?.() || "";
      if (!songId) {
        cacheFeedback = "\u5F53\u524D\u672A\u64AD\u653E\u6B4C\u66F2\uFF0C\u65E0\u6CD5\u5B9A\u4F4D\u5355\u66F2\u7F13\u5B58";
        refreshStatus();
        return;
      }
      handleClearCache({ branch: "all", songId }, `\u5DF2\u6E05\u7A7A\u5F53\u524D\u66F2\uFF08${songId}\uFF09\u7F13\u5B58`);
    });
    const btnClearTransRoma = createButton("\u4EC5\u6E05\u7A7A\u7FFB\u8BD1/\u97F3\u8BD1\u7F13\u5B58", () => {
      if (!cache?.clearCache) return;
      const nT = cache.clearCache({ branch: "translated" }) || 0;
      const nR = cache.clearCache({ branch: "romanized" }) || 0;
      cacheFeedback = `\u5DF2\u6E05\u7A7A\u7FFB\u8BD1/\u97F3\u8BD1\u7F13\u5B58\u5206\u652F\uFF08\u8BD1\u6587 ${nT} \u9879 \xB7 \u97F3\u8BD1 ${nR} \u9879\uFF0C\u5DF2\u4FDD\u7559\u751F\u6210\u4E0E\u5BF9\u9F50\u7F13\u5B58\uFF09`;
      refreshStatus();
    });
    const btnClearAlign = createButton("\u4EC5\u6E05\u7A7A\u5BF9\u9F50\u7F13\u5B58", () => {
      handleClearCache({ branch: "aligned" }, "\u5DF2\u6E05\u7A7A\u5BF9\u9F50\u7F13\u5B58\u5206\u652F\uFF08\u5DF2\u4FDD\u7559\u751F\u6210\u4E0E\u7FFB\u8BD1\u7F13\u5B58\uFF09");
    });
    const btnClearVocal = createButton("\u4EC5\u6E05\u7A7A\u4EBA\u58F0\u5206\u79BB\u7F13\u5B58", () => {
      handleClearCache({ branch: "vocal" }, "\u5DF2\u6E05\u7A7A\u4EBA\u58F0\u5206\u79BB WAV \u7F13\u5B58\uFF08\u4E0B\u6B21\u5F00\u542F NVS \u5C06\u91CD\u65B0\u5206\u79BB\uFF09");
    });
    cacheActions.appendChild(btnClearAll);
    cacheActions.appendChild(btnClearCurrent);
    cacheActions.appendChild(btnClearTransRoma);
    cacheActions.appendChild(btnClearAlign);
    cacheActions.appendChild(btnClearVocal);
    const rowCacheOps = createRow(
      "\u6E05\u7406\u7F13\u5B58",
      "\u6B4C\u8BCD\u5404\u5206\u652F\u72EC\u7ACB\u4FDD\u5B58\uFF1B\u6E05\u7406\u6B4C\u8BCD\u7F13\u5B58\u65F6\u9ED8\u8BA4\u4FDD\u7559\u4EBA\u58F0\u7F13\u5B58\uFF0C\u65B9\u4FBF\u91CD\u65B0\u751F\u6210\u65F6\u76F4\u63A5\u590D\u7528",
      cacheActions,
      { stack: true }
    );
    const cacheFeedbackLine = document.createElement("div");
    cacheFeedbackLine.className = "lf-status-line";
    cardCache.el.appendChild(rowCacheStat.el);
    cardCache.el.appendChild(rowLyricLimit.el);
    cardCache.el.appendChild(rowVocalLimit.el);
    cardCache.el.appendChild(rowCacheOps.el);
    cardCache.el.appendChild(cacheFeedbackLine);
    el.appendChild(cardCache.el);
    function refreshStatus() {
      const stats = cache?.getCacheStats?.() || { count: 0, cacheDir: "" };
      const latestCacheCfg = ((typeof getConfig2 === "function" ? getConfig2() : null) || {}).cache || {};
      const maxLyric = latestCacheCfg.maxLyricCount === 0 ? 0 : Number.isFinite(Number(latestCacheCfg.maxLyricCount)) && Number(latestCacheCfg.maxLyricCount) > 0 ? Math.round(Number(latestCacheCfg.maxLyricCount)) : typeof stats.maxLyricCount === "number" ? stats.maxLyricCount : 500;
      const maxVocal = latestCacheCfg.maxVocalCount === 0 ? 0 : Number.isFinite(Number(latestCacheCfg.maxVocalCount)) && Number(latestCacheCfg.maxVocalCount) > 0 ? Math.round(Number(latestCacheCfg.maxVocalCount)) : typeof stats.maxVocalCount === "number" ? stats.maxVocalCount : 30;
      const totalBytes = typeof stats.totalBytes === "number" ? stats.totalBytes : computeCacheDiskBytes(stats.cacheDir);
      const sizeText = totalBytes > 0 ? ` \xB7 \u5360\u7528 ${formatBytes(totalBytes)}` : "";
      const vocalCount = Number(stats.vocalCount) || 0;
      const vocalBytes = Number(stats.vocalBytes) || 0;
      const vocalSizeText = vocalCount > 0 ? ` \xB7 ${formatBytes(vocalBytes)}` : "";
      const vocalText = ` \xB7 \u4EBA\u58F0\u7F13\u5B58 ${vocalCount} \u4EFD\uFF08\u4E0A\u9650 ${formatLimitText(maxVocal, "\u4EFD")}${vocalSizeText}\uFF09`;
      const dirText = stats.cacheDir ? ` \xB7 ${stats.cacheDir}` : "";
      rowCacheStat.setDesc(
        `\u5DF2\u7F13\u5B58 ${stats.count || 0} \u9996\u6B4C\u66F2\uFF08\u4E0A\u9650 ${formatLimitText(maxLyric, "\u9996")}${sizeText}\uFF09${vocalText}${dirText}`
      );
      cacheFeedbackLine.textContent = cacheFeedback;
    }
    function refresh() {
      const latestCfg = (typeof getConfig2 === "function" ? getConfig2() : null) || {};
      const latestGeneral = latestCfg.general || {};
      const latestCache = latestCfg.cache || {};
      const latestAlign = latestCfg.align || {};
      const latestProxy = latestCfg.proxy || {};
      const isEnabled = latestGeneral.enabled !== false;
      swMaster.setChecked(isEnabled);
      masterBadge.set(isEnabled ? "\u8FD0\u884C\u4E2D" : "\u5DF2\u505C\u7528", isEnabled ? "ok" : "warn");
      threadsRange.setValue(latestAlign.numThreads || 2);
      idleRange.setValue(latestAlign.idleUnloadMin || 5);
      granularitySelect.setValue(
        latestGeneral.streamGranularity || latestCfg.translate && latestCfg.translate.streamGranularity || "line"
      );
      proxySelect.setValue(latestProxy.mode || "system");
      proxyUrlCollapse.classList.toggle("is-hidden", latestProxy.mode !== "custom");
      proxyUrlInput.setValue(latestProxy.url || "");
      const latestAmll = latestCfg.amll || {};
      amllBgSelect.setValue(latestAmll.bgVocalMode || "ignore");
      const amllMirror = latestAmll.mirror || "dimeta";
      amllMirrorSelect.setValue(amllMirror);
      amllCustomCollapse.classList.toggle("is-hidden", amllMirror !== "custom");
      amllCustomUrlInput.setValue(latestAmll.customUrlTemplate || "");
      const curMaxLyric = latestCache.maxLyricCount === 0 ? 0 : Number.isFinite(Number(latestCache.maxLyricCount)) && Number(latestCache.maxLyricCount) > 0 ? Math.round(Number(latestCache.maxLyricCount)) : 500;
      const curMaxVocal = latestCache.maxVocalCount === 0 ? 0 : Number.isFinite(Number(latestCache.maxVocalCount)) && Number(latestCache.maxVocalCount) > 0 ? Math.round(Number(latestCache.maxVocalCount)) : 30;
      lyricLimitRange.setValue(
        limitToSlider(curMaxLyric, LYRIC_CACHE_SLIDER_MIN, LYRIC_CACHE_SLIDER_MAX, LYRIC_CACHE_SLIDER_UNLIMITED, 500)
      );
      vocalLimitRange.setValue(
        limitToSlider(curMaxVocal, VOCAL_CACHE_SLIDER_MIN, VOCAL_CACHE_SLIDER_MAX, VOCAL_CACHE_SLIDER_UNLIMITED, 30)
      );
      refreshStatus();
    }
    refreshStatus();
    return {
      el,
      refresh,
      refreshStatus
    };
  }

  // src/ui/settings-panel.js
  var rememberedTab = "generate";
  var TABS = [
    { id: "generate", label: "\u751F\u6210" },
    { id: "translate", label: "\u7FFB\u8BD1" },
    { id: "align", label: "\u5BF9\u9F50" },
    { id: "general", label: "\u901A\u7528" }
  ];
  var REPO_URL = "https://github.com/Quqooo/LyricForge";
  var ISSUES_URL = "https://github.com/Quqooo/LyricForge/issues";
  function openExternalUrl(url) {
    try {
      if (typeof betterncm !== "undefined" && typeof betterncm?.ncm?.openUrl === "function") {
        betterncm.ncm.openUrl(url);
        return;
      }
    } catch {
    }
    try {
      if (typeof window !== "undefined" && typeof window.open === "function") {
        window.open(url, "_blank");
      }
    } catch {
    }
  }
  function createSettingsPanel(ctx) {
    const {
      getConfig: getConfig2,
      updateConfig: updateConfig2,
      saveConfig: saveConfig2,
      models,
      cache,
      nativeBridge,
      publicApi: publicApi2,
      getPublicApi,
      events: events2
    } = ctx || {};
    const resolvePublicApi = () => (typeof getPublicApi === "function" ? getPublicApi() : null) || publicApi2 || (typeof window !== "undefined" ? window.LyricForge : null) || null;
    const panel = document.createElement("div");
    panel.className = "lf-settings";
    const header = document.createElement("div");
    header.className = "lf-header";
    const titleWrap = document.createElement("div");
    titleWrap.className = "lf-header-title";
    const h2 = document.createElement("h2");
    h2.textContent = "LyricForge";
    const ver = document.createElement("span");
    ver.className = "lf-version";
    ver.textContent = `v${resolvePublicApi()?.version || "1.0.0"} \xB7 \u6B4C\u8BCD\u751F\u6210 \xB7 \u7FFB\u8BD1 \xB7 \u9010\u5B57\u5BF9\u9F50`;
    titleWrap.appendChild(h2);
    titleWrap.appendChild(ver);
    const headerRight = document.createElement("div");
    headerRight.className = "lf-header-right";
    const makeHeaderLink = (label, url, title) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lf-header-link";
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener("click", () => openExternalUrl(url));
      return btn;
    };
    const repoLink = makeHeaderLink("\u5F00\u6E90\u4ED3\u5E93", REPO_URL, "\u6253\u5F00 GitHub \u6E90\u7801\u4ED3\u5E93");
    const issuesLink = makeHeaderLink("\u95EE\u9898\u53CD\u9988", ISSUES_URL, "\u5728 GitHub Issues \u53CD\u9988\u95EE\u9898\u6216\u5EFA\u8BAE");
    const nativeBadge = createBadge("\u68C0\u6D4B\u539F\u751F\u7EC4\u4EF6\u2026", "muted");
    headerRight.appendChild(repoLink);
    headerRight.appendChild(issuesLink);
    headerRight.appendChild(nativeBadge.el);
    header.appendChild(titleWrap);
    header.appendChild(headerRight);
    panel.appendChild(header);
    const topbar = createTopbar({ publicApi: publicApi2, getPublicApi, getConfig: getConfig2 });
    panel.appendChild(topbar.el);
    const tabBar = document.createElement("div");
    tabBar.className = "lf-tabs";
    const tabContentHost = document.createElement("div");
    const tabButtons = /* @__PURE__ */ new Map();
    const tabViews = {
      generate: createGenerateTab({
        getConfig: getConfig2,
        updateConfig: updateConfig2,
        saveConfig: saveConfig2,
        models,
        nativeBridge,
        events: events2
      }),
      translate: createTranslateTab({
        getConfig: getConfig2,
        updateConfig: updateConfig2,
        saveConfig: saveConfig2,
        events: events2
      }),
      align: createAlignTab({
        getConfig: getConfig2,
        updateConfig: updateConfig2,
        saveConfig: saveConfig2,
        models,
        nativeBridge,
        publicApi: publicApi2,
        getPublicApi,
        events: events2
      }),
      general: createGeneralTab({
        getConfig: getConfig2,
        updateConfig: updateConfig2,
        saveConfig: saveConfig2,
        cache,
        nativeBridge,
        publicApi: publicApi2,
        getPublicApi,
        events: events2,
        onMasterToggle: () => {
          topbar.refresh();
        }
      })
    };
    function switchTab(tabId) {
      if (!tabViews[tabId]) tabId = "generate";
      rememberedTab = tabId;
      tabButtons.forEach((btn, id) => {
        btn.classList.toggle("active", id === tabId);
      });
      tabContentHost.textContent = "";
      tabContentHost.appendChild(tabViews[tabId].el);
      if (typeof tabViews[tabId].refresh === "function") {
        tabViews[tabId].refresh();
      }
    }
    for (let i = 0; i < TABS.length; i++) {
      const t = TABS[i];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lf-tab-btn" + (t.id === rememberedTab ? " active" : "");
      btn.textContent = t.label;
      btn.addEventListener("click", () => switchTab(t.id));
      tabButtons.set(t.id, btn);
      tabBar.appendChild(btn);
    }
    panel.appendChild(tabBar);
    panel.appendChild(tabContentHost);
    function syncNativeBadge() {
      if (nativeBridge?.checkNativeAvailable?.()) {
        nativeBadge.set("\u539F\u751F\u7EC4\u4EF6\u5C31\u7EEA", "ok");
      } else {
        nativeBadge.set("\u539F\u751F\u7EC4\u4EF6\u672A\u52A0\u8F7D", "warn");
      }
    }
    function refreshAll() {
      ver.textContent = `v${resolvePublicApi()?.version || "1.0.0"} \xB7 \u6B4C\u8BCD\u751F\u6210 \xB7 \u7FFB\u8BD1 \xB7 \u9010\u5B57\u5BF9\u9F50`;
      syncNativeBadge();
      topbar.refresh();
      const activeView = tabViews[rememberedTab];
      if (activeView && typeof activeView.refresh === "function") {
        activeView.refresh();
      }
    }
    switchTab(rememberedTab);
    syncNativeBadge();
    let everConnected = Boolean(panel.isConnected);
    let statusTimer = 0;
    function cleanup() {
      if (statusTimer) {
        clearInterval(statusTimer);
        statusTimer = 0;
      }
      topbar.destroy();
    }
    statusTimer = setInterval(function() {
      const connected = Boolean(panel.isConnected);
      if (connected) {
        const justConnected = !everConnected;
        everConnected = true;
        if (justConnected) {
          refreshAll();
          return;
        }
        syncNativeBadge();
        topbar.refresh();
        const activeView = tabViews[rememberedTab];
        if (activeView && typeof activeView.refreshStatus === "function") {
          activeView.refreshStatus();
        }
        return;
      }
      if (everConnected) {
        cleanup();
      }
    }, 800);
    return panel;
  }

  // src/ui/index.js
  var STYLE_ID = "lyricforge-style";
  async function injectStyleSheet(pluginPath) {
    if (typeof document === "undefined") return false;
    if (document.getElementById(STYLE_ID)) return true;
    const base = String(pluginPath || globalThis.plugin?.pluginPath || "").replace(/[\\/]+$/, "");
    if (!base) return false;
    const stylePath = `${base}/style.css`;
    let css = "";
    try {
      if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.readFileText) {
        css = betterncm_native.fs.readFileText(stylePath) || "";
      }
    } catch {
    }
    if (!css && typeof betterncm !== "undefined" && betterncm.fs?.readFileText) {
      try {
        css = await betterncm.fs.readFileText(stylePath) || "";
      } catch {
      }
    }
    if (!css) return false;
    if (document.getElementById(STYLE_ID)) return true;
    const el = document.createElement("style");
    el.id = STYLE_ID;
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
    return true;
  }
  function buildConfigUI({
    getConfig: getConfig2,
    updateConfig: updateConfig2,
    saveConfig: saveConfig2,
    models,
    cache,
    nativeBridge,
    publicApi: publicApi2,
    getPublicApi,
    events: events2
  }) {
    return createSettingsPanel({
      getConfig: getConfig2,
      updateConfig: updateConfig2,
      saveConfig: saveConfig2,
      models,
      cache,
      nativeBridge,
      publicApi: publicApi2,
      getPublicApi,
      events: events2
    });
  }

  // src/index.js
  function isPluginEnabled(cfgOverride = null) {
    const cfg = cfgOverride || getConfig();
    return cfg?.general?.enabled !== false;
  }
  function formatLrcTimestampMs2(ms) {
    const safe = Math.max(0, Math.round(Number(ms) || 0));
    const min = String(Math.floor(safe / 6e4)).padStart(2, "0");
    const sec = String(Math.floor(safe % 6e4 / 1e3)).padStart(2, "0");
    const milli = String(safe % 1e3).padStart(3, "0");
    return `[${min}:${sec}.${milli}]`;
  }
  function formatSyncedLrcFromLyrics(lyrics) {
    if (!Array.isArray(lyrics) || lyrics.length === 0) return "";
    const out = [];
    for (let i = 0; i < lyrics.length; i++) {
      const line = lyrics[i];
      if (!line) continue;
      const text = line.isInterlude ? "" : String(line.originalLyric || "").trim();
      out.push(`${formatLrcTimestampMs2(line.time)}${text}`);
    }
    return out.join("\n");
  }
  function getAmllPublicState(cfg = getConfig()) {
    const pluginEnabled = isPluginEnabled(cfg);
    const amllCfg = cfg?.amll || {};
    const configured = Boolean(amllCfg.enabled);
    return {
      enabled: Boolean(pluginEnabled && configured),
      configured,
      pluginEnabled,
      preferOverAlign: amllCfg.preferOverAlign !== false,
      priority: amllCfg.priority === "amll" ? "amll" : "official",
      bgVocalMode: String(amllCfg.bgVocalMode || "ignore")
    };
  }
  function readNativeStatusSafe() {
    try {
      if (!isNativeAvailable() && !checkNativeAvailable()) {
        return null;
      }
      return nativeCallJson("lyricforge.status");
    } catch {
      return null;
    }
  }
  function getCapabilitiesPublicState(cfg = getConfig(), nativeStatusOverride = void 0) {
    const pluginEnabled = isPluginEnabled(cfg);
    const st = nativeStatusOverride !== void 0 ? nativeStatusOverride : readNativeStatusSafe();
    const streamGranularity = (cfg?.general?.streamGranularity || cfg?.translate?.streamGranularity) === "char" ? "char" : "line";
    const amll = getAmllPublicState(cfg);
    const alignConfigured = cfg?.align?.enabled !== false;
    const alignModelType = String(cfg?.align?.modelType || "nla_v3");
    const alignModelInfo = st && st.models && st.models[alignModelType];
    const alignReady = Boolean(
      alignModelInfo ? alignModelInfo.ready : st && (st.modelType === alignModelType || !st.modelType) && st.modelReady
    );
    const alignState = {
      enabled: Boolean(pluginEnabled && alignConfigured),
      configured: alignConfigured,
      modelType: alignModelType,
      ready: alignReady
    };
    const genRoute = String(cfg?.generate?.route || "cloud_asr");
    const genAutoConfigured = Boolean(cfg?.generate?.auto);
    let genReady = false;
    if (genRoute === "cloud_audio") {
      genReady = isEndpointReady(cfg?.generate?.endpoint);
    } else if (genRoute === "cloud_asr") {
      genReady = isCloudAsrEndpointReady(cfg?.generate?.cloudAsr);
    } else if (genRoute === "local_asr") {
      const localModel = String(cfg?.generate?.localAsrModel || "qwen3_asr");
      const localInfo = st && st.models && st.models[localModel];
      genReady = Boolean(
        localInfo ? localInfo.ready : localModel === "sense_voice" && st && st.modelType === "sense_voice" && st.modelReady
      );
    }
    const generateState = {
      auto: Boolean(pluginEnabled && genAutoConfigured),
      autoConfigured: genAutoConfigured,
      route: genRoute,
      ready: genReady
    };
    const autoTranslateConfigured = Boolean(cfg?.translate?.autoTranslate);
    const autoRomanizeConfigured = Boolean(cfg?.translate?.autoRomanize);
    const translateReady = isEndpointReady(cfg?.translate?.endpoint);
    const romanizeReady = cfg?.translate?.romanizeIndependent ? isEndpointReady(cfg?.translate?.romanizeEndpoint) : translateReady;
    const translateState = {
      autoTranslate: Boolean(pluginEnabled && autoTranslateConfigured),
      autoTranslateConfigured,
      autoRomanize: Boolean(pluginEnabled && autoRomanizeConfigured),
      autoRomanizeConfigured,
      translateReady,
      romanizeReady
    };
    return {
      enabled: pluginEnabled,
      streamGranularity,
      amll,
      align: alignState,
      generate: generateState,
      translate: translateState,
      canGenerate: Boolean(pluginEnabled && generateState.ready),
      canTranslate: Boolean(pluginEnabled && translateState.translateReady),
      canRomanize: Boolean(pluginEnabled && translateState.romanizeReady),
      canAlign: Boolean(pluginEnabled && alignState.configured && alignState.ready)
    };
  }
  function resolveCurrentLyricSource({ songId, cur, sameSong, hasLyrics, doc, amllState }) {
    if (!hasLyrics) return "none";
    if (doc?.generated?.manual && doc?.generated?.lrc) return "manual";
    const contribSource = sameSong ? String(cur?.contributors?.lyricSource?.name || "") : "";
    if (contribSource === "AMLL TTML DB" || amllState?.enabled && Boolean(doc?.amll?.ttml) && amllAppliedSongs.has(songId)) {
      return "amll";
    }
    const metaFlags = songId ? getSongMetaFlags(songId) : null;
    if (doc?.generated?.lrc && (metaFlags?.noOfficialLyrics || metaFlags?.isPureMusic || sameSong && String(cur?.hash || "").includes("-lfgen"))) {
      return "generated";
    }
    if (contribSource === "Local") return "local";
    return "official";
  }
  function createStateStore({ events: events2 }) {
    const listeners = /* @__PURE__ */ new Set();
    const state = {
      songId: "",
      tasks: {
        generate: "idle",
        align: "idle",
        translate: "idle",
        romanize: "idle"
      },
      error: "",
      hint: ""
    };
    function getSnapshot() {
      const meta = getPlayingSongMeta();
      const songId = String(meta.songId || state.songId || "");
      const cur = typeof window !== "undefined" ? window.currentLyrics : null;
      const lyrics = Array.isArray(cur?.lyrics) ? cur.lyrics : [];
      const sameSong = !songId || !cur || String(cur.songId || "") === songId || typeof cur.hash === "string" && cur.hash.startsWith(`${songId}-`);
      const activeLyrics = sameSong ? lyrics : [];
      const hasLyrics = activeLyrics.some(
        (l) => !isBlankOrInterludeLine(l) && !isLyricMetadata(l.originalLyric)
      );
      const isUnsynced = Boolean(sameSong && cur?.unsynced);
      const isPureMusic = hasLyrics ? isPureMusicLines(activeLyrics) : Boolean(getSongMetaFlags(songId)?.isPureMusic);
      const hasKaraoke = activeLyrics.some(
        (l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0
      );
      const doc = songId ? readSongCache(songId) : null;
      const cacheState = {
        generated: Boolean(doc?.generated?.lrc),
        aligned: Boolean(
          doc?.aligned && Object.keys(doc.aligned).some((k) => {
            const rec = doc.aligned[k];
            return rec && rec.lines && Object.keys(rec.lines).length > 0;
          })
        ),
        translated: Boolean(
          doc?.translated?.lines && Object.keys(doc.translated.lines).length > 0
        ),
        romanized: Boolean(
          doc?.romanized?.lines && Object.keys(doc.romanized.lines).length > 0
        ),
        amll: Boolean(doc?.amll?.ttml)
      };
      const localAudio = songId ? resolveLocalAudioFile(songId) : { isLocalAudio: false, audioPath: "", isEncryptedNcm: false };
      const capabilities = getCapabilitiesPublicState();
      const amllState = capabilities.amll;
      const lyricSource = resolveCurrentLyricSource({
        songId,
        cur,
        sameSong,
        hasLyrics,
        doc,
        amllState
      });
      return {
        enabled: capabilities.enabled,
        streamGranularity: capabilities.streamGranularity,
        amll: amllState,
        capabilities,
        lyricSource,
        songId,
        title: meta.title || "",
        artist: meta.artist || "",
        hasLyrics,
        hasSongCache: Boolean(doc),
        canEditLyrics: hasLyrics || cacheState.generated,
        isLocalAudio: Boolean(localAudio.isLocalAudio),
        localAudioPath: localAudio.audioPath || "",
        isEncryptedNcm: Boolean(localAudio.isEncryptedNcm),
        isUnsynced,
        isPureMusic,
        hasKaraoke,
        tasks: Object.assign({}, state.tasks),
        cache: cacheState,
        error: state.error,
        hint: state.hint
      };
    }
    function notify() {
      const snap = getSnapshot();
      events2?.emit?.("state:changed", snap);
      const arr = Array.from(listeners);
      for (let i = 0; i < arr.length; i++) {
        try {
          arr[i](snap);
        } catch (err) {
          console.warn("[LyricForge] state listener \u5F02\u5E38:", err);
        }
      }
    }
    function setTask(songId, taskName, status, extra = {}) {
      if (songId && state.songId && String(songId) !== String(state.songId)) return;
      if (taskName && Object.prototype.hasOwnProperty.call(state.tasks, taskName)) {
        state.tasks[taskName] = status;
      }
      if (extra.error !== void 0) state.error = String(extra.error || "");
      if (extra.hint !== void 0) state.hint = String(extra.hint || "");
      notify();
    }
    function setHint(hint, songId = "") {
      if (songId && state.songId && String(songId) !== String(state.songId)) return;
      state.hint = String(hint || "");
      notify();
    }
    function setError(error, songId = "") {
      if (songId && state.songId && String(songId) !== String(state.songId)) return;
      state.error = String(error || "");
      notify();
    }
    function resetForSong(songId) {
      state.songId = String(songId || "");
      state.tasks = {
        generate: "idle",
        align: "idle",
        translate: "idle",
        romanize: "idle"
      };
      state.error = "";
      state.hint = "";
      notify();
    }
    function update(patch) {
      if (!patch || typeof patch !== "object") return;
      if (patch.songId && state.songId && String(patch.songId) !== String(state.songId)) return;
      if (patch.generateState !== void 0) state.tasks.generate = patch.generateState;
      if (patch.alignState !== void 0) state.tasks.align = patch.alignState;
      if (patch.translateState !== void 0) state.tasks.translate = patch.translateState;
      if (patch.romanizeState !== void 0) state.tasks.romanize = patch.romanizeState;
      if (patch.error !== void 0) state.error = String(patch.error || "");
      if (patch.hint !== void 0) state.hint = String(patch.hint || "");
      notify();
    }
    function subscribe(listener) {
      if (typeof listener !== "function") return () => {
      };
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
    return {
      getState: getSnapshot,
      update,
      setTask,
      setHint,
      setError,
      resetForSong,
      notify,
      subscribe
    };
  }
  var initialized = false;
  var storeUnsubscribe = null;
  var storeRetryTimer = 0;
  var autoGenCheckTimer = 0;
  var activeSongTrackId = "";
  var events = null;
  var sink = null;
  var stateStore = null;
  var translator = null;
  var generator = null;
  var align = null;
  var amllClient = null;
  var publicApi = null;
  var rnpnExtBridge = null;
  var lastAmllBgMode = "";
  var lastAmllMirrorSig = "";
  var generatingSongs = /* @__PURE__ */ new Set();
  var amllAppliedSongs = /* @__PURE__ */ new Map();
  function createGeneratePipelineRunner({
    getConfig: getCfgFn,
    cache: cacheApi,
    parser: parserApi,
    nativeBridge: bridgeApi,
    stateStore: storeApi,
    generator: genApi,
    align: alignApi,
    translator: transApi,
    generatingSongs: activeSet = /* @__PURE__ */ new Set()
  } = {}) {
    return async function runGeneratePipeline2({ songId, force = true } = {}) {
      if (!isPluginEnabled(typeof getCfgFn === "function" ? getCfgFn() : null)) {
        return { ok: false, reason: "PLUGIN_DISABLED" };
      }
      const sid = String(songId || bridgeApi?.getPlayingSongId?.() || "");
      if (!sid || sid === "0") {
        storeApi?.setError?.("\u672A\u68C0\u6D4B\u5230\u5F53\u524D\u64AD\u653E\u6B4C\u66F2");
        return { ok: false, reason: "NO_SONG" };
      }
      if (activeSet.has(sid)) {
        return { ok: false, reason: "ALREADY_RUNNING" };
      }
      if (!genApi) {
        return { ok: false, reason: "NOT_INITIALIZED" };
      }
      activeSet.add(sid);
      try {
        const genRes = await genApi.generateTrack({ songId: sid, force });
        if (!genRes || !genRes.ok) {
          return genRes || { ok: false };
        }
        if (bridgeApi?.getPlayingSongId?.() && bridgeApi.getPlayingSongId() !== sid) {
          return { ok: false, reason: "TRACK_CHANGED" };
        }
        if (!isPluginEnabled(typeof getCfgFn === "function" ? getCfgFn() : null)) {
          return { ok: false, reason: "PLUGIN_DISABLED" };
        }
        if (typeof window !== "undefined" && window.currentLyrics && Array.isArray(window.currentLyrics.lyrics)) {
          const genPlainSet = new Set(
            Array.isArray(genRes.plainLines) ? genRes.plainLines.map((t) => String(t || "").trim()) : []
          );
          const filtered = window.currentLyrics.lyrics.filter((line) => {
            const text = String(line?.originalLyric || "").trim();
            if (text === "\u6B4C\u8BCD\u4E0D\u652F\u6301\u6EDA\u52A8" && !genPlainSet.has(text)) {
              return false;
            }
            return true;
          });
          if (filtered.length !== window.currentLyrics.lyrics.length) {
            window.currentLyrics.lyrics = filtered;
          }
        }
        let alignRes = null;
        if (alignApi && typeof alignApi.realignCurrentTrack === "function") {
          alignRes = await alignApi.realignCurrentTrack({
            force: true,
            preferModel: "nla_v3"
          });
          if (alignRes?.reason === "cancelled" || alignRes?.reason === "superseded" || alignRes?.cancelled) {
            return { ok: false, reason: alignRes.reason || "cancelled" };
          }
          if (bridgeApi?.getPlayingSongId?.() && bridgeApi.getPlayingSongId() !== sid) {
            return { ok: false, reason: "TRACK_CHANGED" };
          }
          if (!alignRes || !alignRes.ok) {
            storeApi?.setHint?.("NLA v3 \u672A\u5C31\u7EEA\uFF0C\u5DF2\u8DF3\u8FC7\u9010\u5B57\u76F2\u5BF9\u9F50", sid);
          }
        }
        if (bridgeApi?.getPlayingSongId?.() && bridgeApi.getPlayingSongId() !== sid) {
          return { ok: false, reason: "TRACK_CHANGED" };
        }
        if (!isPluginEnabled(typeof getCfgFn === "function" ? getCfgFn() : null)) {
          return { ok: false, reason: "PLUGIN_DISABLED" };
        }
        if (alignRes && alignRes.ok) {
          const curAfterAlign = typeof window !== "undefined" ? window.currentLyrics : null;
          if (curAfterAlign && Array.isArray(curAfterAlign.lyrics) && curAfterAlign.lyrics.length > 0 && !curAfterAlign.unsynced) {
            const existingDoc = cacheApi?.readSongCache?.(sid);
            if (existingDoc?.generated && (existingDoc.generated.mode === "local_asr" || existingDoc.generated.hasTimestamps === false)) {
              const syncedLrc = formatSyncedLrcFromLyrics(curAfterAlign.lyrics);
              if (syncedLrc) {
                const syncedHash = parserApi?.computeLrcHash ? parserApi.computeLrcHash(curAfterAlign.lyrics, false) : "";
                const syncedModel = alignRes.modelType || "nla_v3";
                await cacheApi?.updateSongCacheBranch?.(sid, (doc) => {
                  if (!doc || !doc.generated) return doc;
                  doc.generated = Object.assign({}, doc.generated, {
                    lrc: syncedLrc,
                    hasTimestamps: true,
                    lrcHash: syncedHash,
                    syncedBy: syncedModel,
                    savedAt: Date.now()
                  });
                  if (syncedHash && doc.aligned && doc.aligned[syncedModel]) {
                    doc.aligned[syncedModel].lrcHash = syncedHash;
                  }
                  return doc;
                });
              }
            }
          }
        }
        const cfg = (typeof getCfgFn === "function" ? getCfgFn() : null) || {};
        const tCfg = cfg.translate || {};
        const cur = typeof window !== "undefined" ? window.currentLyrics : null;
        if (transApi && cur && Array.isArray(cur.lyrics) && cur.lyrics.length > 0 && (tCfg.autoTranslate || tCfg.autoRomanize)) {
          const foreign = parserApi.detectForeignLyrics(cur.lyrics, {
            threshold: tCfg.foreignLineThreshold
          });
          if (!foreign.isPureMusic && foreign.isForeign) {
            const needTranslate = Boolean(
              tCfg.autoTranslate && !parserApi.hasOfficialTranslation(cur.lyrics)
            );
            const needRomanize = Boolean(
              tCfg.autoRomanize && !parserApi.hasOfficialRomanization(cur.lyrics)
            );
            if (needTranslate || needRomanize) {
              await transApi.translateTrack({
                songId: sid,
                detail: cur,
                force: false,
                needTranslate,
                needRomanize
              });
            }
          }
        }
        storeApi?.notify?.();
        return { ok: true };
      } finally {
        activeSet.delete(sid);
      }
    };
  }
  async function runGeneratePipeline({ songId, force = true } = {}) {
    const runner = createGeneratePipelineRunner({
      getConfig,
      cache: cache_exports,
      parser: lyric_parser_exports,
      nativeBridge: native_bridge_exports,
      stateStore,
      generator,
      align,
      translator,
      generatingSongs
    });
    return runner({ songId, force });
  }
  function maybeTriggerAutoGenerate(songId, detailLyrics = null) {
    const cfg = getConfig();
    if (!isPluginEnabled(cfg) || !cfg?.generate?.auto) return;
    const sid = String(songId || getPlayingSongId() || "");
    if (!sid || sid === "0") return;
    if (generatingSongs.has(sid)) return;
    const cacheDoc = readSongCache(sid);
    if (cacheDoc?.generated?.lrc) return;
    const flags = getSongMetaFlags(sid);
    if (flags?.isPureMusic) return;
    if (Array.isArray(detailLyrics)) {
      const hasValid = detailLyrics.some(
        (l) => !isBlankOrInterludeLine(l) && !isLyricMetadata(l.originalLyric)
      );
      if (hasValid || isPureMusicLines(detailLyrics)) return;
    } else {
      if (!flags || !flags.noOfficialLyrics && !flags.code400 && !flags.uncollected) {
        return;
      }
    }
    runGeneratePipeline({ songId: sid, force: false });
  }
  function buildLinesFromCachedDoc(cacheDoc) {
    if (!cacheDoc?.generated?.lrc) return null;
    const hasTimestamps = cacheDoc.generated.hasTimestamps !== false;
    let lines = [];
    let unsynced = !hasTimestamps;
    if (hasTimestamps) {
      const entries = parseLrcEntries(cacheDoc.generated.lrc);
      if (entries.length > 0) {
        for (let i = 0; i < entries.length; i++) {
          const cur = entries[i];
          const next = entries[i + 1];
          const isBlank = Boolean(cur.isInterlude || !cur.originalLyric);
          const item = {
            time: cur.time,
            duration: next ? Math.max(0, next.time - cur.time) : isBlank ? 0 : 5e3,
            originalLyric: isBlank ? "" : cur.originalLyric
          };
          if (isBlank) item.isInterlude = true;
          lines.push(item);
        }
        unsynced = false;
      }
    }
    if (lines.length === 0) {
      const rawPlain = Array.isArray(cacheDoc.generated.plainLines) && cacheDoc.generated.plainLines.length > 0 ? cacheDoc.generated.plainLines : parsePlainLines(cacheDoc.generated.lrc);
      lines = rawPlain.map((t, idx) => ({
        time: idx === 0 ? 0 : 999999999,
        duration: 0,
        originalLyric: String(t || "").trim(),
        unsynced: true
      })).filter((l) => Boolean(l.originalLyric));
      unsynced = true;
    }
    if (lines.length === 0) return null;
    const tMap = cacheDoc.translated?.lines;
    const rMap = cacheDoc.romanized?.lines;
    for (let i = 0; i < lines.length; i++) {
      const tVal = tMap && typeof tMap[String(i)] === "string" ? tMap[String(i)].trim() : "";
      const rVal = rMap && typeof rMap[String(i)] === "string" ? rMap[String(i)].trim() : "";
      if (tVal) lines[i].translatedLyric = tVal;
      if (rVal) lines[i].romanLyric = rVal;
    }
    return { lyrics: lines, unsynced };
  }
  function resolveDisplayedLyricsForSong(songId, cacheDoc = null) {
    const sid = String(songId || "");
    const cur = typeof window !== "undefined" ? window.currentLyrics : null;
    const sameSong = !sid || !cur || String(cur.songId || "") === sid || typeof cur.hash === "string" && cur.hash.startsWith(`${sid}-`);
    if (sameSong && Array.isArray(cur?.lyrics) && cur.lyrics.length > 0) {
      const hasValid = cur.lyrics.some(
        (l) => !isBlankOrInterludeLine(l) && !isLyricMetadata(l.originalLyric)
      );
      if (hasValid) {
        return {
          lyrics: cur.lyrics,
          unsynced: Boolean(cur.unsynced),
          source: "current"
        };
      }
    }
    const doc = cacheDoc || (sid ? readSongCache(sid) : null);
    const fromCache = buildLinesFromCachedDoc(doc);
    if (fromCache) {
      return Object.assign({}, fromCache, { source: "cache" });
    }
    return null;
  }
  function isLocalAlignModelReady(cfg) {
    if (cfg?.align?.enabled === false) return false;
    if (!isNativeAvailable() && !checkNativeAvailable()) return false;
    const st = nativeCallJson("lyricforge.status");
    return Boolean(st && st.modelReady);
  }
  function buildAmllLinesForConfig(ttmlXml, cfg) {
    const amllCfg = cfg?.amll || {};
    const translationLang = cfg?.translate?.amllTranslationLang || "zh-CN";
    const parsed = parseAmllTtml(ttmlXml, {
      bgVocalMode: amllCfg?.bgVocalMode || "ignore",
      translationLang
    });
    if (!parsed.ok || !parsed.lines.length) return null;
    const preferOverAlign = amllCfg?.preferOverAlign !== false;
    const keepKaraoke = Boolean(
      amllCfg?.enabled && parsed.hasKaraoke && (preferOverAlign || amllCfg?.priority === "amll")
    );
    const keepTrans = Boolean(amllCfg?.enabled || cfg?.translate?.useAmllTranslation);
    const keepRoman = Boolean(amllCfg?.enabled || cfg?.translate?.useAmllRomanization);
    const lines = parsed.lines.map((l) => {
      const copy = Object.assign({}, l);
      if (!keepKaraoke) {
        delete copy.dynamicLyric;
        delete copy.dynamicLyricTime;
      }
      if (!keepTrans) {
        delete copy.translatedLyric;
      }
      if (!keepRoman) {
        delete copy.romanLyric;
      }
      return copy;
    });
    return {
      lines,
      hasKaraoke: keepKaraoke,
      parsed
    };
  }
  function continuePipelineAfterLyrics(songId, activeDetail, { skipAlign = false } = {}) {
    if (!initialized || !isPluginEnabled()) return;
    if (songId && getPlayingSongId() && getPlayingSongId() !== songId) {
      return;
    }
    maybeTriggerAutoGenerate(songId, activeDetail?.lyrics);
    if (!skipAlign) {
      align?.handleLyricsUpdated?.(activeDetail);
    }
    const translateDetail = typeof window !== "undefined" && window.currentLyrics && Array.isArray(window.currentLyrics.lyrics) && window.currentLyrics.lyrics.length > 0 && (!window.currentLyrics.songId || String(window.currentLyrics.songId) === songId) ? window.currentLyrics : activeDetail;
    const cfg = getConfig();
    if (translator && songId && songId !== "0" && Array.isArray(translateDetail?.lyrics) && translateDetail.lyrics.length > 0 && (cfg.translate.autoTranslate || cfg.translate.autoRomanize || cfg.translate.useAmllTranslation && cfg.translate.amllTranslationPriority === "amll" || cfg.translate.useAmllRomanization && cfg.translate.amllRomanizationPriority === "amll")) {
      const foreign = detectForeignLyrics(translateDetail.lyrics, {
        threshold: cfg.translate.foreignLineThreshold
      });
      if (!foreign.isPureMusic && foreign.isForeign) {
        const hasOffTrans = hasOfficialTranslation(translateDetail.lyrics);
        const hasOffRoman = hasOfficialRomanization(translateDetail.lyrics);
        const needTranslateLlm = Boolean(cfg.translate.autoTranslate && !hasOffTrans);
        const needRomanizeLlm = Boolean(cfg.translate.autoRomanize && !hasOffRoman);
        const overrideTransAmll = Boolean(
          cfg.translate.useAmllTranslation && cfg.translate.amllTranslationPriority === "amll"
        );
        const overrideRomanAmll = Boolean(
          cfg.translate.useAmllRomanization && cfg.translate.amllRomanizationPriority === "amll"
        );
        const tryAmllTrans = Boolean(
          cfg.translate.useAmllTranslation && (overrideTransAmll || !hasOffTrans)
        );
        const tryAmllRoman = Boolean(
          cfg.translate.useAmllRomanization && (overrideRomanAmll || !hasOffRoman)
        );
        if ((tryAmllTrans || tryAmllRoman) && isValidNcmNumericSongId(songId) && amllClient) {
          tryApplyAmllTranslationThenFallback({
            songId,
            detail: translateDetail,
            needTranslate: needTranslateLlm,
            needRomanize: needRomanizeLlm,
            tryAmllTrans,
            tryAmllRoman,
            overrideTranslation: overrideTransAmll,
            overrideRomanization: overrideRomanAmll,
            cfg
          });
        } else if (needTranslateLlm || needRomanizeLlm) {
          translator.translateTrack({
            songId,
            detail: translateDetail,
            force: false,
            needTranslate: needTranslateLlm,
            needRomanize: needRomanizeLlm
          });
        }
      }
    }
    stateStore?.notify?.();
  }
  async function tryApplyAmllTranslationThenFallback({
    songId,
    detail,
    needTranslate,
    needRomanize,
    tryAmllTrans,
    tryAmllRoman,
    overrideTranslation = false,
    overrideRomanization = false,
    cfg
  }) {
    const fallbackToLlm = (remTrans, remRoman) => {
      if (!remTrans && !remRoman) return;
      if (!initialized || !isPluginEnabled()) return;
      if (getPlayingSongId() && getPlayingSongId() !== songId) return;
      const liveDetail = typeof window !== "undefined" && window.currentLyrics && Array.isArray(window.currentLyrics.lyrics) && window.currentLyrics.lyrics.length > 0 && (!window.currentLyrics.songId || String(window.currentLyrics.songId) === songId) ? window.currentLyrics : detail;
      translator?.translateTrack?.({
        songId,
        detail: liveDetail,
        force: false,
        needTranslate: remTrans,
        needRomanize: remRoman
      });
    };
    try {
      let doc = readSongCache(songId);
      let ttmlXml = doc?.amll?.ttml || "";
      if (!ttmlXml) {
        const res = await amllClient.fetchTtml(songId);
        if (!initialized || !isPluginEnabled()) return;
        if (getPlayingSongId() && getPlayingSongId() !== songId) return;
        if (res && res.ok && res.ttml) {
          ttmlXml = res.ttml;
          await updateSongCacheBranch(songId, (curDoc) => {
            const next = Object.assign({}, curDoc || {});
            next.amll = {
              ttml: res.ttml,
              mirror: res.mirror || cfg?.amll?.mirror || "dimeta",
              fetchedAt: Date.now()
            };
            return next;
          });
        }
      }
      if (!ttmlXml) {
        fallbackToLlm(needTranslate, needRomanize);
        return;
      }
      const latestCfg = getConfig();
      const lang = latestCfg?.translate?.amllTranslationLang || "zh-CN";
      const liveDetail = typeof window !== "undefined" && window.currentLyrics && Array.isArray(window.currentLyrics.lyrics) && window.currentLyrics.lyrics.length > 0 && (!window.currentLyrics.songId || String(window.currentLyrics.songId) === songId) ? window.currentLyrics : detail;
      const matched = matchAmllTranslationsToLyrics(liveDetail.lyrics, ttmlXml, {
        translationLang: lang,
        needTranslate: tryAmllTrans,
        needRomanize: tryAmllRoman,
        overrideTranslation,
        overrideRomanization
      });
      if (matched.translatedApplied || matched.romanizedApplied) {
        const lrcHash = computeLrcHash(
          liveDetail.lyrics.map((l) => String(l?.originalLyric || "")).join("\n")
        );
        const overlayDoc = {};
        if (matched.translatedApplied) {
          overlayDoc.translated = {
            lines: matched.translatedLines,
            lrcHash,
            source: "amll",
            lang,
            updatedAt: Date.now()
          };
        }
        if (matched.romanizedApplied) {
          overlayDoc.romanized = {
            lines: matched.romanizedLines,
            lrcHash,
            source: "amll",
            updatedAt: Date.now()
          };
        }
        await updateSongCacheBranch(songId, (curDoc) => {
          const next = Object.assign({}, curDoc || {});
          if (overlayDoc.translated) next.translated = overlayDoc.translated;
          if (overlayDoc.romanized) next.romanized = overlayDoc.romanized;
          return next;
        });
        sink?.restoreCachedOverlay?.(liveDetail, overlayDoc, {
          songId,
          overwriteTranslated: overrideTranslation,
          overwriteRomanized: overrideRomanization
        });
        const labels = [];
        if (matched.translatedApplied) labels.push("\u8BD1\u6587");
        if (matched.romanizedApplied) labels.push("\u97F3\u8BD1");
        stateStore?.setHint?.(`\u5DF2\u4ECE AMLL \u8BCD\u5E93\u8865\u5168${labels.join("\u4E0E")}`, songId);
      }
      const remainTrans = Boolean(needTranslate && !matched.translatedApplied);
      const remainRoman = Boolean(needRomanize && !matched.romanizedApplied);
      fallbackToLlm(remainTrans, remainRoman);
    } catch {
      fallbackToLlm(needTranslate, needRomanize);
    }
  }
  function shouldAttemptAmll(songId, activeDetail, cacheDoc, cfg) {
    const amllCfg = cfg?.amll || {};
    const alignAmllEnabled = Boolean(amllCfg.enabled);
    const genAmllEnabled = Boolean(cfg?.generate?.useAmll);
    if (!alignAmllEnabled && !genAmllEnabled) return false;
    if (!isValidNcmNumericSongId(songId)) return false;
    if (cacheDoc?.generated?.manual && cacheDoc?.generated?.lrc) return false;
    const lyrics = Array.isArray(activeDetail?.lyrics) ? activeDetail.lyrics : [];
    const hasValidLyrics = lyrics.some(
      (l) => !isBlankOrInterludeLine(l) && !isLyricMetadata(l.originalLyric)
    );
    const hasKaraoke = lyrics.some(
      (l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0
    );
    if (genAmllEnabled) {
      const genPriority = cfg?.generate?.amllPriority === "amll" ? "amll" : "official";
      if (!hasValidLyrics || genPriority === "amll") {
        return true;
      }
    }
    if (!alignAmllEnabled) return false;
    const priority = amllCfg.priority === "amll" ? "amll" : "official";
    const preferOverAlign = amllCfg.preferOverAlign !== false;
    if (priority === "amll") {
      return true;
    }
    if (hasValidLyrics && hasKaraoke) {
      return false;
    }
    if (!hasValidLyrics) {
      return true;
    }
    if (preferOverAlign) {
      return true;
    }
    return !isLocalAlignModelReady(cfg);
  }
  function tryApplyAmllAndContinue(songId, activeDetail, cacheDoc, cfg) {
    const amllCfg = cfg?.amll || {};
    const modeSig = [
      amllCfg.enabled ? "1" : "0",
      amllCfg.bgVocalMode || "ignore",
      amllCfg.preferOverAlign !== false ? "1" : "0",
      amllCfg.priority || "official",
      cfg?.generate?.useAmll ? "1" : "0",
      cfg?.generate?.amllPriority || "official",
      cfg?.translate?.amllTranslationLang || "zh-CN"
    ].join(":");
    const applyTtmlPayload = (ttmlXml, fromCache) => {
      const built = buildAmllLinesForConfig(ttmlXml, cfg);
      if (!built) return false;
      const applied = sink.applyEditedLyrics(songId, built.lines, false);
      if (!applied) return false;
      amllAppliedSongs.set(songId, modeSig);
      const skipAlign = Boolean(built.hasKaraoke && amllCfg.preferOverAlign !== false);
      stateStore?.setHint?.(
        built.hasKaraoke ? fromCache ? "\u5DF2\u52A0\u8F7D\u7F13\u5B58\u7684 AMLL \u9010\u5B57\u6B4C\u8BCD" : "\u5DF2\u4ECE AMLL \u8BCD\u5E93\u52A0\u8F7D\u9010\u5B57\u6B4C\u8BCD" : "\u5DF2\u4ECE AMLL \u8BCD\u5E93\u52A0\u8F7D\u6B4C\u8BCD",
        songId
      );
      continuePipelineAfterLyrics(songId, applied, { skipAlign });
      return true;
    };
    if (cacheDoc?.amll?.ttml) {
      if (amllAppliedSongs.get(songId) === modeSig) {
        const hasKaraoke = Array.isArray(activeDetail?.lyrics) && activeDetail.lyrics.some((l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0);
        continuePipelineAfterLyrics(songId, activeDetail, {
          skipAlign: Boolean(hasKaraoke && amllCfg.preferOverAlign !== false)
        });
        return;
      }
      if (applyTtmlPayload(cacheDoc.amll.ttml, true)) {
        return;
      }
    }
    if (!amllClient) {
      continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
      return;
    }
    amllClient.fetchTrackTtml(songId).then(async (res) => {
      if (!initialized || !isPluginEnabled()) return;
      if (getPlayingSongId() && getPlayingSongId() !== songId) return;
      if (res && res.cancelled) return;
      if (res && res.ok && res.ttml) {
        const latestCfg = getConfig();
        if (!latestCfg?.amll?.enabled && !latestCfg?.generate?.useAmll) {
          continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
          return;
        }
        await updateSongCacheBranch(songId, (doc) => {
          const next = doc || { v: 2, songId };
          next.amll = {
            ttml: res.ttml,
            mirror: res.mirror || latestCfg.amll.mirror || "dimeta",
            savedAt: Date.now()
          };
          return next;
        });
        if (getPlayingSongId() && getPlayingSongId() !== songId) return;
        if (applyTtmlPayload(res.ttml, false)) {
          return;
        }
      }
      continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
    }).catch(() => {
      continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
    });
  }
  function handleLyricsUpdated(ev) {
    const detail = ev?.detail || (typeof window !== "undefined" ? window.currentLyrics : null);
    if (!detail || !sink || sink.isSelfEmitted(detail)) return;
    if (!initialized || !isPluginEnabled()) return;
    const songId = String(
      getPlayingSongId() || detail.songId || String(detail.hash || "").split("-")[0] || ""
    );
    if (songId && generatingSongs.has(songId)) return;
    let activeDetail = detail;
    let cacheDoc = null;
    if (songId && songId !== "0") {
      cacheDoc = readSongCache(songId);
      if (cacheDoc) {
        const hasValid = Array.isArray(detail.lyrics) && detail.lyrics.some(
          (l) => !isBlankOrInterludeLine(l) && !isLyricMetadata(l.originalLyric)
        );
        const isManualOverride = Boolean(cacheDoc.generated?.manual && cacheDoc.generated?.lrc);
        const curHash = Array.isArray(detail.lyrics) ? computeLrcHash(detail.lyrics, Boolean(detail.unsynced)) : "";
        const needsManualApply = isManualOverride && (!hasValid || !cacheDoc.generated.lrcHash || curHash !== cacheDoc.generated.lrcHash);
        if (needsManualApply) {
          const manualBuilt = buildLinesFromCachedDoc(cacheDoc);
          if (manualBuilt) {
            const applied = sink.applyEditedLyrics(songId, manualBuilt.lyrics, manualBuilt.unsynced);
            if (applied) {
              activeDetail = applied;
            }
          }
        } else if (!hasValid && cacheDoc.generated?.lrc) {
          const applied = sink.applyGeneratedLyrics(
            songId,
            cacheDoc.generated.lrc,
            cacheDoc.generated.plainLines || [],
            Boolean(cacheDoc.generated.hasTimestamps)
          );
          if (applied) {
            sink.restoreCachedOverlay(applied, cacheDoc, { songId });
            activeDetail = applied;
          }
        } else if (Array.isArray(detail.lyrics) && detail.lyrics.length > 0) {
          sink.restoreCachedOverlay(detail, cacheDoc, { songId });
        }
      }
    }
    const cfg = getConfig();
    if (songId && songId !== "0" && shouldAttemptAmll(songId, activeDetail, cacheDoc, cfg)) {
      tryApplyAmllAndContinue(songId, activeDetail, cacheDoc, cfg);
      return;
    }
    continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
  }
  function handleLbnLyricsUpdated(ev) {
    sink?.handleLbnLyricsUpdated?.(ev);
  }
  function onTrackChanged(nextSongId) {
    const prevId = activeSongTrackId;
    activeSongTrackId = String(nextSongId || "");
    if (autoGenCheckTimer) {
      clearTimeout(autoGenCheckTimer);
      autoGenCheckTimer = 0;
    }
    if (prevId && prevId !== activeSongTrackId) {
      translator?.cancelSong?.(prevId);
      generator?.cancelSong?.(prevId);
      amllClient?.cancelSong?.(prevId);
      align?.stopAll?.();
      sink?.clearCharBuffer?.();
    }
    stateStore?.resetForSong?.(activeSongTrackId);
    if (activeSongTrackId && isPluginEnabled() && getConfig()?.generate?.auto) {
      autoGenCheckTimer = setTimeout(() => {
        autoGenCheckTimer = 0;
        if (isPluginEnabled() && getPlayingSongId() === activeSongTrackId) {
          maybeTriggerAutoGenerate(activeSongTrackId);
        }
      }, 1500);
    }
  }
  function observeStoreTrackChanges() {
    const tryAttach = () => {
      const store = getNcmStore();
      if (!store || typeof store.subscribe !== "function") return false;
      activeSongTrackId = getPlayingSongId();
      if (activeSongTrackId) {
        stateStore?.resetForSong?.(activeSongTrackId);
      }
      storeUnsubscribe = store.subscribe(() => {
        const sid = getPlayingSongId();
        if (sid && sid !== activeSongTrackId) {
          onTrackChanged(sid);
        }
      });
      return true;
    };
    if (tryAttach()) return;
    let attempts = 0;
    storeRetryTimer = setInterval(() => {
      attempts++;
      if (tryAttach() || attempts >= 40) {
        clearInterval(storeRetryTimer);
        storeRetryTimer = 0;
      }
    }, 500);
  }
  function cancelAllActiveWork(songIdOverride = "") {
    if (autoGenCheckTimer) {
      clearTimeout(autoGenCheckTimer);
      autoGenCheckTimer = 0;
    }
    const sid = String(songIdOverride || activeSongTrackId || getPlayingSongId() || "");
    if (sid) {
      translator?.cancelSong?.(sid);
      generator?.cancelSong?.(sid);
      amllClient?.cancelSong?.(sid);
    }
    generator?.cancelAll?.();
    amllClient?.cancelAll?.();
    align?.stopAll?.();
    sink?.clearCharBuffer?.();
    if (isNativeAvailable()) {
      nativeCall("lyricforge.cancel");
      if (typeof localAsrCancel === "function") {
        localAsrCancel(0);
      } else {
        nativeCall("lyricforge.local_asr_cancel", [0]);
      }
    }
    stateStore?.resetForSong?.(sid);
  }
  function cleanupOnUnload() {
    uninstallFetchInterceptor();
    if (storeRetryTimer) {
      clearInterval(storeRetryTimer);
      storeRetryTimer = 0;
    }
    if (autoGenCheckTimer) {
      clearTimeout(autoGenCheckTimer);
      autoGenCheckTimer = 0;
    }
    try {
      storeUnsubscribe?.();
    } catch {
    }
    storeUnsubscribe = null;
    if (typeof document !== "undefined") {
      document.removeEventListener("lyrics-updated", handleLyricsUpdated);
      document.removeEventListener("lbn-lyrics-updated", handleLbnLyricsUpdated);
    }
    try {
      if (activeSongTrackId) {
        translator?.cancelSong?.(activeSongTrackId);
        generator?.cancelSong?.(activeSongTrackId);
        amllClient?.cancelSong?.(activeSongTrackId);
      }
      amllClient?.cancelAll?.();
      align?.stopAll?.();
      rnpnExtBridge?.dispose?.();
      rnpnExtBridge = null;
      sink?.dispose?.();
      events?.clear?.();
    } catch {
    }
    if (isNativeAvailable()) {
      nativeCall("lyricforge.cancel");
      if (typeof localAsrCancel === "function") {
        localAsrCancel(0);
      } else {
        nativeCall("lyricforge.local_asr_cancel", [0]);
      }
    }
  }
  if (typeof plugin !== "undefined" && typeof plugin.onLoad === "function") {
    plugin.onLoad(async function() {
      installFetchInterceptor({
        getConfig,
        cache: cache_exports,
        parser: lyric_parser_exports,
        getCurrentSongMeta: getPlayingSongMeta,
        onMetaRecorded(songId, flags) {
          if (!initialized || !isPluginEnabled()) return;
          if (getPlayingSongId() !== String(songId)) return;
          const curCfg = getConfig();
          if (flags && !flags.isPureMusic && (flags.noOfficialLyrics || flags.code400 || flags.uncollected)) {
            if ((curCfg?.amll?.enabled || curCfg?.generate?.useAmll) && isValidNcmNumericSongId(songId)) {
              const doc = readSongCache(songId);
              if (!doc?.generated?.lrc) {
                tryApplyAmllAndContinue(String(songId), { songId: String(songId), lyrics: [] }, doc, curCfg);
                return;
              }
            }
            if (curCfg?.generate?.auto) {
              maybeTriggerAutoGenerate(songId);
            }
          }
        }
      });
      document.addEventListener("lyrics-updated", handleLyricsUpdated);
      document.addEventListener("lbn-lyrics-updated", handleLbnLyricsUpdated);
      window.addEventListener("beforeunload", cleanupOnUnload, { once: true });
      const paths = await resolvePaths();
      setCacheDir(paths.cacheDir);
      await loadConfig();
      await injectStyleSheet(plugin.pluginPath);
      checkNativeAvailable();
      syncNativeConfig(getConfig(), paths);
      events = createEventBus();
      stateStore = createStateStore({ events });
      sink = createLyricSink({
        getConfig,
        getPlayingSongId,
        onMutated(info) {
          if (info?.hint) {
            stateStore.setHint(info.hint, info.songId || "");
          } else {
            stateStore.notify();
          }
        }
      });
      events.on("align:state", (payload) => {
        if (!payload) return;
        stateStore.setTask(payload.songId || "", "align", payload.state || "idle", {
          hint: payload.hint,
          error: payload.error
        });
      });
      events.on("align:hint", (payload) => {
        if (payload?.hint !== void 0) {
          stateStore.setHint(payload.hint, payload.songId || "");
        }
      });
      events.on("models-changed", () => {
        stateStore?.notify?.();
      });
      events.on("config-changed", (nextCfg) => {
        const effectiveCfg = nextCfg || getConfig();
        syncNativeConfig(effectiveCfg, getPaths());
        const nextMirrorSig = `${effectiveCfg?.amll?.mirror || "dimeta"}|${effectiveCfg?.amll?.customUrlTemplate || ""}`;
        if (nextMirrorSig !== lastAmllMirrorSig) {
          lastAmllMirrorSig = nextMirrorSig;
          amllClient?.clearNegativeCache?.();
        }
        const nextBgMode = String(effectiveCfg?.amll?.bgVocalMode || "ignore");
        const bgChanged = lastAmllBgMode && nextBgMode !== lastAmllBgMode;
        lastAmllBgMode = nextBgMode;
        if (!isPluginEnabled(effectiveCfg)) {
          cancelAllActiveWork(getPlayingSongId());
        } else {
          if (bgChanged && (effectiveCfg?.amll?.enabled || effectiveCfg?.generate?.useAmll)) {
            const sid = getPlayingSongId();
            const doc = sid ? readSongCache(sid) : null;
            if (doc?.amll?.ttml && !doc?.generated?.manual) {
              const built = buildAmllLinesForConfig(doc.amll.ttml, effectiveCfg);
              if (built) {
                sink.applyEditedLyrics(sid, built.lines, false);
              }
            }
          }
          stateStore?.notify?.();
        }
      });
      amllClient = createAmllClient({
        getConfig,
        nativeBridge: native_bridge_exports
      });
      const initCfg = getConfig();
      lastAmllBgMode = String(initCfg?.amll?.bgVocalMode || "ignore");
      lastAmllMirrorSig = `${initCfg?.amll?.mirror || "dimeta"}|${initCfg?.amll?.customUrlTemplate || ""}`;
      translator = createTranslator({
        getConfig,
        cache: cache_exports,
        sink,
        nativeBridge: native_bridge_exports,
        parser: lyric_parser_exports,
        stateStore
      });
      generator = createGenerator({
        getConfig,
        cache: cache_exports,
        sink,
        nativeBridge: native_bridge_exports,
        stateStore
      });
      align = createAlignController({
        getConfig,
        nativeBridge: native_bridge_exports,
        cache: cache_exports,
        sink,
        parser: lyric_parser_exports,
        events
      });
      const actions = {
        generate({ force = true } = {}) {
          if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
          return runGeneratePipeline({
            songId: getPlayingSongId(),
            force
          });
        },
        translate({ force = true } = {}) {
          if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
          const sid = getPlayingSongId();
          return translator.translateTrack({
            songId: sid,
            detail: window.currentLyrics,
            force,
            needTranslate: true,
            needRomanize: false
          });
        },
        romanize({ force = true } = {}) {
          if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
          const sid = getPlayingSongId();
          return translator.translateTrack({
            songId: sid,
            detail: window.currentLyrics,
            force,
            needTranslate: false,
            needRomanize: true
          });
        },
        realign({ force = true } = {}) {
          if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
          return align.realignCurrentTrack({ force });
        },
        cancel() {
          cancelAllActiveWork(getPlayingSongId());
          return { ok: true };
        },
        clearCurrentSongCache() {
          if (!isPluginEnabled()) return { ok: false, error: "\u63D2\u4EF6\u5DF2\u505C\u7528" };
          const sid = getPlayingSongId();
          if (!sid || sid === "0") {
            const msg = "\u672A\u68C0\u6D4B\u5230\u6B63\u5728\u64AD\u653E\u7684\u6B4C\u66F2";
            stateStore.setError(msg);
            return { ok: false, error: msg };
          }
          translator?.cancelSong?.(sid);
          generator?.cancelSong?.(sid);
          amllClient?.cancelSong?.(sid);
          amllClient?.clearNegativeCache?.(sid);
          amllAppliedSongs.delete(sid);
          align?.stopAll?.();
          sink?.clearCharBuffer?.();
          const removed = clearCache({ branch: "all", songId: sid }) || 0;
          stateStore.setError("", sid);
          stateStore.setHint(
            removed > 0 ? "\u5DF2\u6E05\u9664\u5F53\u524D\u6B4C\u66F2\u7F13\u5B58\u53CA\u624B\u52A8\u7F16\u8F91\u7248\u672C\uFF0C\u91CD\u65B0\u5207\u6B4C\u540E\u6062\u590D\u539F\u59CB\u6B4C\u8BCD" : "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u53EF\u6E05\u9664\u7684\u7F13\u5B58\u6216\u624B\u52A8\u7F16\u8F91\u8BB0\u5F55",
            sid
          );
          return { ok: true, songId: sid, removed };
        },
        writeLyricsToFile() {
          if (!isPluginEnabled()) return { ok: false, error: "\u63D2\u4EF6\u5DF2\u505C\u7528" };
          const sid = getPlayingSongId();
          if (!sid || sid === "0") {
            const msg = "\u672A\u68C0\u6D4B\u5230\u6B63\u5728\u64AD\u653E\u7684\u6B4C\u66F2";
            stateStore.setError(msg);
            return { ok: false, error: msg };
          }
          const local = resolveLocalAudioFile(sid);
          if (!local.isLocalAudio || !local.audioPath) {
            const msg = local.isEncryptedNcm ? "\u52A0\u5BC6\u7684 .ncm \u6587\u4EF6\u4E0D\u652F\u6301\u76F4\u63A5\u5199\u5165\u5143\u6570\u636E" : "\u4EC5\u672C\u5730\u97F3\u6E90\u652F\u6301\u5199\u5165\u97F3\u9891\u6587\u4EF6\u5143\u6570\u636E";
            stateStore.setError(msg, sid);
            return { ok: false, error: msg };
          }
          const resolved = resolveDisplayedLyricsForSong(sid);
          if (!resolved || !resolved.lyrics.length) {
            const msg = "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u53EF\u5199\u5165\u7684\u6B4C\u8BCD";
            stateStore.setError(msg, sid);
            return { ok: false, error: msg };
          }
          const lrcText = formatLyricsForAudioTag(resolved.lyrics, resolved.unsynced);
          if (!lrcText.trim()) {
            const msg = "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u6709\u6548\u9010\u53E5\u6B4C\u8BCD\u53EF\u5199\u5165";
            stateStore.setError(msg, sid);
            return { ok: false, error: msg };
          }
          const res = writeLyricsTag(local.audioPath, lrcText);
          if (!res || !res.ok) {
            const msg = res?.error || "\u5199\u5165\u6B4C\u8BCD\u5230\u97F3\u9891\u5143\u6570\u636E\u5931\u8D25";
            stateStore.setError(msg, sid);
            return { ok: false, error: msg, errorCode: res?.errorCode || "WRITE_FAILED" };
          }
          const fmtLabel = res.format ? String(res.format).toUpperCase() : "\u97F3\u9891";
          stateStore.setError("", sid);
          stateStore.setHint(`\u5DF2\u5C06\u9010\u53E5\u6B4C\u8BCD\u5199\u5165\u672C\u5730 ${fmtLabel} \u6587\u4EF6\u5143\u6570\u636E`, sid);
          return res;
        },
        getEditableLyrics() {
          const meta = getPlayingSongMeta();
          const sid = String(meta.songId || "");
          if (!sid || sid === "0") {
            return { ok: false, error: "\u672A\u68C0\u6D4B\u5230\u6B63\u5728\u64AD\u653E\u7684\u6B4C\u66F2" };
          }
          const resolved = resolveDisplayedLyricsForSong(sid);
          if (!resolved || !resolved.lyrics.length) {
            return { ok: false, error: "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u53EF\u7F16\u8F91\u7684\u6B4C\u8BCD" };
          }
          return {
            ok: true,
            songId: sid,
            title: meta.title || "",
            artist: meta.artist || "",
            unsynced: resolved.unsynced,
            source: resolved.source,
            text: serializeLyricsForEditor(resolved.lyrics, resolved.unsynced)
          };
        },
        async saveEditedLyrics(rawText, { triggerTranslate = false, triggerRomanize = false, triggerAlign = true } = {}) {
          if (!isPluginEnabled()) return { ok: false, error: "\u63D2\u4EF6\u5DF2\u505C\u7528" };
          const sid = getPlayingSongId();
          if (!sid || sid === "0") {
            return { ok: false, error: "\u672A\u68C0\u6D4B\u5230\u6B63\u5728\u64AD\u653E\u7684\u6B4C\u66F2" };
          }
          const parsed = parseEditedLyrics(rawText);
          if (!parsed.lines || parsed.lines.length === 0) {
            return { ok: false, error: "\u6B4C\u8BCD\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A\uFF0C\u8BF7\u81F3\u5C11\u4FDD\u7559\u4E00\u884C\u6709\u6548\u539F\u8BCD" };
          }
          translator?.cancelSong?.(sid);
          generator?.cancelSong?.(sid);
          amllClient?.cancelSong?.(sid);
          amllClient?.clearNegativeCache?.(sid);
          amllAppliedSongs.delete(sid);
          align?.stopAll?.();
          sink?.clearCharBuffer?.();
          const nextLrcHash = computeLrcHash(parsed.lines, parsed.unsynced);
          const cur = typeof window !== "undefined" ? window.currentLyrics : null;
          const sameCur = cur && Array.isArray(cur.lyrics) && (String(cur.songId || "") === sid || typeof cur.hash === "string" && cur.hash.startsWith(`${sid}-`));
          const prevLyrics = sameCur ? cur.lyrics : [];
          const prevLrcHash = prevLyrics.length ? computeLrcHash(prevLyrics, Boolean(cur?.unsynced)) : "";
          const sameHash = Boolean(prevLrcHash && prevLrcHash === nextLrcHash);
          const preserveAligned = !triggerAlign && sameHash;
          const preserveRoman = !triggerRomanize && sameHash;
          const hadPrevTrans = prevLyrics.some((l) => Boolean(String(l?.translatedLyric || "").trim()));
          const linesToPush = parsed.lines.map((line, idx) => {
            const item = Object.assign({}, line);
            if (preserveAligned && prevLyrics[idx] && Array.isArray(prevLyrics[idx].dynamicLyric) && prevLyrics[idx].dynamicLyric.length > 0 && String(prevLyrics[idx].originalLyric || "") === String(item.originalLyric || "")) {
              item.dynamicLyric = prevLyrics[idx].dynamicLyric;
              item.dynamicLyricTime = prevLyrics[idx].dynamicLyricTime;
            }
            if (preserveRoman && prevLyrics[idx] && String(prevLyrics[idx].romanLyric || "").trim() && String(prevLyrics[idx].originalLyric || "") === String(item.originalLyric || "")) {
              item.romanLyric = prevLyrics[idx].romanLyric;
            }
            return item;
          });
          const now = Date.now();
          const hasNewTrans = Object.keys(parsed.translatedLines).length > 0;
          await updateSongCacheBranch(sid, (doc) => {
            const next = doc || { v: 2, songId: sid };
            next.generated = {
              lrc: parsed.syncedLrc,
              plainLines: parsed.plainLines,
              hasTimestamps: !parsed.unsynced,
              lrcHash: nextLrcHash,
              mode: "manual",
              manual: true,
              savedAt: now
            };
            if (hasNewTrans) {
              next.translated = {
                lrcHash: nextLrcHash,
                provider: "manual",
                manual: true,
                lines: parsed.translatedLines,
                savedAt: now
              };
            } else if (hadPrevTrans || next.translated) {
              next.translated = {
                lrcHash: nextLrcHash,
                provider: "manual",
                manual: true,
                cleared: true,
                lines: {},
                savedAt: now
              };
            }
            if (!preserveRoman) {
              delete next.romanized;
            }
            if (!preserveAligned) {
              delete next.aligned;
              delete next.preAligned;
            }
            next.updatedAt = now;
            return next;
          });
          sink.applyEditedLyrics(sid, linesToPush, parsed.unsynced);
          const triggeredNames = [];
          if (triggerAlign) triggeredNames.push("\u5BF9\u9F50");
          if (triggerTranslate) triggeredNames.push("\u7FFB\u8BD1");
          if (triggerRomanize) triggeredNames.push("\u97F3\u8BD1");
          stateStore.setError("", sid);
          stateStore.setHint(
            triggeredNames.length > 0 ? `\u5DF2\u4FDD\u5B58\u624B\u52A8\u7F16\u8F91\u7684\u6B4C\u8BCD\uFF0C\u6B63\u5728\u6267\u884C${triggeredNames.join("\u3001")}\u2026` : "\u5DF2\u4FDD\u5B58\u624B\u52A8\u7F16\u8F91\u7684\u6B4C\u8BCD",
            sid
          );
          if (triggerAlign || triggerTranslate || triggerRomanize) {
            (async () => {
              try {
                if (triggerAlign && align && typeof align.realignCurrentTrack === "function") {
                  const alignRes = await align.realignCurrentTrack({
                    force: true,
                    preferModel: parsed.unsynced ? "nla_v3" : ""
                  });
                  if (parsed.unsynced && alignRes && alignRes.ok && getPlayingSongId() === sid) {
                    const curAfter = typeof window !== "undefined" ? window.currentLyrics : null;
                    if (curAfter && Array.isArray(curAfter.lyrics) && curAfter.lyrics.length > 0 && !curAfter.unsynced) {
                      const syncedLrc = formatSyncedLrcFromLyrics(curAfter.lyrics);
                      if (syncedLrc) {
                        const syncedHash = computeLrcHash(curAfter.lyrics, false);
                        const syncedModel = alignRes.modelType || "nla_v3";
                        await updateSongCacheBranch(sid, (d) => {
                          if (!d || !d.generated) return d;
                          d.generated = Object.assign({}, d.generated, {
                            lrc: syncedLrc,
                            hasTimestamps: true,
                            lrcHash: syncedHash,
                            syncedBy: syncedModel,
                            savedAt: Date.now()
                          });
                          if (syncedHash && d.aligned && d.aligned[syncedModel]) {
                            d.aligned[syncedModel].lrcHash = syncedHash;
                          }
                          if (syncedHash && d.translated) d.translated.lrcHash = syncedHash;
                          if (syncedHash && d.romanized) d.romanized.lrcHash = syncedHash;
                          return d;
                        });
                      }
                    }
                  }
                }
                if (!isPluginEnabled() || getPlayingSongId() !== sid) return;
                if ((triggerTranslate || triggerRomanize) && translator) {
                  await translator.translateTrack({
                    songId: sid,
                    detail: window.currentLyrics,
                    force: true,
                    needTranslate: Boolean(triggerTranslate),
                    needRomanize: Boolean(triggerRomanize)
                  });
                }
              } catch (err) {
                console.warn("[LyricForge] \u7F16\u8F91\u4FDD\u5B58\u540E\u8054\u52A8\u4EFB\u52A1\u5F02\u5E38:", err);
              }
            })();
          }
          return { ok: true, songId: sid, lineCount: linesToPush.length };
        }
      };
      publicApi = installPublicApi({
        getState: stateStore.getState,
        getAmllState: () => getAmllPublicState(),
        getCapabilities: () => getCapabilitiesPublicState(),
        actions,
        subscribe: stateStore.subscribe
      });
      rnpnExtBridge = createRnpnExtensionBridge({
        getPublicApi: () => publicApi || (typeof window !== "undefined" ? window.LyricForge : null),
        isEnabled: () => isPluginEnabled(),
        openEditor: (api) => {
          const editable = api?.actions?.getEditableLyrics?.();
          if (!editable || !editable.ok) {
            stateStore?.setError?.(editable?.error || "\u5F53\u524D\u6B4C\u66F2\u6682\u65E0\u53EF\u7F16\u8F91\u7684\u6B4C\u8BCD");
            return;
          }
          openLyricEditorModal({
            songId: editable.songId,
            title: editable.title,
            artist: editable.artist,
            initialText: editable.text || "",
            onSave: async (rawText, opts) => api?.actions?.saveEditedLyrics?.(rawText, opts)
          });
        },
        events
      });
      stateStore.notify();
      initialized = true;
      observeStoreTrackChanges();
      setTimeout(() => {
        if (!isPluginEnabled()) return;
        if (window.currentLyrics) {
          handleLyricsUpdated({ detail: window.currentLyrics });
        } else if (getPlayingSongId() && getConfig()?.generate?.auto) {
          maybeTriggerAutoGenerate(getPlayingSongId());
        }
      }, 800);
    });
    if (typeof plugin.onConfig === "function") {
      plugin.onConfig(function() {
        const api = publicApi || (typeof window !== "undefined" ? window.LyricForge : null);
        return buildConfigUI({
          getConfig,
          updateConfig,
          saveConfig,
          models: models_exports,
          cache: cache_exports,
          nativeBridge: native_bridge_exports,
          publicApi: api,
          getPublicApi: () => publicApi || (typeof window !== "undefined" ? window.LyricForge : null),
          events
        });
      });
    }
  }
})();
