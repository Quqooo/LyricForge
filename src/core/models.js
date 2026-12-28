// 模型档案清单与下载/删除封装
// 全新目录：<BETTERNCM_PROFILE>\LyricForge\models\（绝不触碰 LyricAligner\models）

import { getConfig, getPaths } from "./config.js";
import { nativeCall, nativeCallJson, checkNativeAvailable } from "./native-bridge.js";

export const ONNX_RUNTIME_PROFILE = {
  id: "onnx_runtime",
  version: "1.20.1",
  sha256: "4cb41e89b8bf30578e1dd95e9c40292d61974a4bfcd666409302c4f0c5aa8ce0",
  extractEntry: "onnxruntime-win-x64-1.20.1/lib/onnxruntime.dll",
  mirrors: {
    github: "https://github.com/microsoft/onnxruntime/releases/download/v1.20.1/onnxruntime-win-x64-1.20.1.zip",
    ghproxy: "https://gh-proxy.org/https://github.com/microsoft/onnxruntime/releases/download/v1.20.1/onnxruntime-win-x64-1.20.1.zip",
  },
};

export const MODEL_PROFILES = {
  nla_v3: {
    id: "nla_v3",
    requiresOrt: false,
    label: "NLA v3（推荐 · 歌声专精 · ~8.6 MB）",
    title: "语音对齐模型（NLA v3 · 中/粤/英/日四语 · 歌声专精）",
    desc: "直接听混音 · 20ms 精度 · 自带发声收尾与双模型核对（约 8.6 MB）",
    subdir: "nla-v3",
    defaultMirror: "github",
    mirrors: {
      github: {
        label: "GitHub 官方",
        baseUrl: "https://github.com/cwuom/NeriPlayer/releases/download/lyric-alignment-v3",
      },
      ghproxy: {
        label: "GH-Proxy 国内镜像",
        baseUrl: "https://gh-proxy.org/https://github.com/cwuom/NeriPlayer/releases/download/lyric-alignment-v3",
      },
    },
    files: (baseUrl, dir) => [
      { label: "nla-pron-v3.bin (四语读音表, ~4.0 MB)", url: `${baseUrl}/nla-pron-v3.bin`, destPath: `${dir}\\nla-pron-v3.bin` },
      { label: "nla-t-v3.pte (主模型, ~2.3 MB)", url: `${baseUrl}/nla-t-v3.pte`, destPath: `${dir}\\nla-t-v3.pte` },
      { label: "nla-c-v3.pte (复核模型, ~2.3 MB)", url: `${baseUrl}/nla-c-v3.pte`, destPath: `${dir}\\nla-c-v3.pte` },
    ],
    deleteFiles: ["nla-t-v3.pte", "nla-c-v3.pte", "nla-pron-v3.bin"],
  },
  sense_voice: {
    id: "sense_voice",
    requiresOrt: true,
    label: "SenseVoice-small INT8（通用多语 · ~228 MB）",
    title: "语音对齐模型（SenseVoice-small INT8 · 中/英/日/韩/粤）",
    desc: "ONNX Runtime 通用多语模型（约 228 MB，含韩语）",
    subdir: "sense-voice-small",
    defaultMirror: "hf_mirror",
    mirrors: {
      hf_mirror: {
        label: "HF-Mirror 国内镜像（推荐）",
        baseUrl: "https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main",
      },
      huggingface: {
        label: "HuggingFace 官方",
        baseUrl: "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main",
      },
    },
    files: (baseUrl, dir) => [
      { label: "tokens.txt (词表)", url: `${baseUrl}/tokens.txt`, destPath: `${dir}\\tokens.txt` },
      { label: "model.int8.onnx (SenseVoice-small INT8, ~228 MB)", url: `${baseUrl}/model.int8.onnx`, destPath: `${dir}\\model.int8.onnx` },
    ],
    deleteFiles: ["model.int8.onnx", "model.onnx", "tokens.txt"],
  },
  nvs_m_v1: {
    id: "nvs_m_v1",
    requiresOrt: false,
    label: "NVS-M v1（标准档 · ~25.4 MB）",
    title: "人声分离模型（NVS-M v1 · 标准档）",
    desc: "NeriPlayer STFT 复数掩码人声分离（26,636,672 B，~25.4 MB）",
    subdir: "nvs",
    defaultMirror: "github",
    mirrors: {
      github: {
        label: "GitHub 官方",
        baseUrl: "https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4",
      },
      ghproxy: {
        label: "GH-Proxy 国内镜像",
        baseUrl: "https://gh-proxy.org/https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4",
      },
    },
    files: (baseUrl, dir) => [
      {
        label: "nvs-m-v1.pte (标准档人声分离, ~25.4 MB)",
        url: `${baseUrl}/nvs-m-v1.pte`,
        destPath: `${dir}\\nvs-m-v1.pte`,
      },
    ],
    deleteFiles: ["nvs-m-v1.pte"],
  },
  nvs_p_v5: {
    id: "nvs_p_v5",
    requiresOrt: false,
    label: "NVS-P v5（极致档 · SDR 10.90 dB · ~200.6 MB）",
    title: "人声分离模型（NVS-P v5 · 极致档）",
    desc: "NeriPlayer 高精度 F16 GGUF 人声分离（210,359,392 B，~200.6 MB）",
    subdir: "nvs",
    defaultMirror: "github",
    mirrors: {
      github: {
        label: "GitHub 官方",
        baseUrl: "https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4",
      },
      ghproxy: {
        label: "GH-Proxy 国内镜像",
        baseUrl: "https://gh-proxy.org/https://github.com/cwuom/NeriPlayer/releases/download/vocal-separation-v4",
      },
    },
    files: (baseUrl, dir) => [
      {
        label: "nvs-p-v5-f16.gguf (极致档人声分离, ~200.6 MB)",
        url: `${baseUrl}/nvs-p-v5-f16.gguf`,
        destPath: `${dir}\\nvs-p-v5-f16.gguf`,
      },
    ],
    deleteFiles: ["nvs-p-v5-f16.gguf"],
  },
  silero_vad: {
    id: "silero_vad",
    requiresOrt: true,
    label: "Silero VAD v5（语音端点检测 · ~2.2 MB）",
    title: "语音活动检测模型（Silero VAD v5）",
    desc: "切除纯前奏/间奏并切分人声句段（2,313,101 B，~2.2 MB）",
    subdir: "silero-vad",
    defaultMirror: "ghproxy",
    mirrors: {
      github: {
        label: "GitHub 官方",
        baseUrl: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models",
      },
      ghproxy: {
        label: "GH-Proxy 国内镜像（推荐）",
        baseUrl: "https://gh-proxy.org/https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models",
      },
    },
    files: (baseUrl, dir) => [
      {
        label: "silero_vad.onnx (Silero VAD v5, ~2.2 MB)",
        url: `${baseUrl}/silero_vad_v5.onnx`,
        destPath: `${dir}\\silero_vad.onnx`,
      },
    ],
    deleteFiles: ["silero_vad.onnx"],
  },
  qwen3_asr: {
    id: "qwen3_asr",
    requiresOrt: true,
    label: "Qwen3-ASR-0.6B INT8（多语 LLM-ASR · ~987 MB）",
    title: "本地离线 ASR 模型（Qwen3-ASR-0.6B INT8）",
    desc: "16 kHz 多语高精度离线识别（conv_frontend + encoder + decoder + BPE tokenizer，约 987 MB）",
    subdir: "qwen3-asr-0.6b",
    defaultMirror: "hf_mirror",
    mirrors: {
      hf_mirror: {
        label: "HF-Mirror 国内镜像（推荐）",
        baseUrl: "https://hf-mirror.com/csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25/resolve/main",
      },
      huggingface: {
        label: "HuggingFace 官方",
        baseUrl: "https://huggingface.co/csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25/resolve/main",
      },
    },
    files: (baseUrl, dir) => [
      {
        label: "conv_frontend.onnx (前端卷积, ~44.1 MB)",
        url: `${baseUrl}/conv_frontend.onnx`,
        destPath: `${dir}\\conv_frontend.onnx`,
      },
      {
        label: "encoder.int8.onnx (音频编码器, ~182.5 MB)",
        url: `${baseUrl}/encoder.int8.onnx`,
        destPath: `${dir}\\encoder.int8.onnx`,
      },
      {
        label: "decoder.int8.onnx (自回归解码器, ~755.9 MB)",
        url: `${baseUrl}/decoder.int8.onnx`,
        destPath: `${dir}\\decoder.int8.onnx`,
      },
      {
        label: "tokenizer/vocab.json (BPE 词表, ~2.78 MB)",
        url: `${baseUrl}/tokenizer/vocab.json`,
        destPath: `${dir}\\tokenizer\\vocab.json`,
      },
      {
        label: "tokenizer/merges.txt (BPE 合并规则, ~1.67 MB)",
        url: `${baseUrl}/tokenizer/merges.txt`,
        destPath: `${dir}\\tokenizer\\merges.txt`,
      },
      {
        label: "tokenizer/tokenizer_config.json (分词配置, ~12.5 KB)",
        url: `${baseUrl}/tokenizer/tokenizer_config.json`,
        destPath: `${dir}\\tokenizer\\tokenizer_config.json`,
      },
    ],
    deleteFiles: [
      "conv_frontend.onnx",
      "encoder.int8.onnx",
      "decoder.int8.onnx",
      "tokenizer\\vocab.json",
      "tokenizer\\merges.txt",
      "tokenizer\\tokenizer_config.json",
    ],
  },
};

// M3 本地人声分离与本地 ASR 目录映射
export const M3_RESERVED_MODEL_SUBDIRS = {
  nvs: "nvs",
  sileroVad: "silero-vad",
  qwen3Asr: "qwen3-asr-0.6b",
};

const PROFILE_ID_ALIASES = {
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
  "qwen3-asr": "qwen3_asr",
};

export function resolveProfileId(profileId) {
  const raw = String(profileId || "").trim();
  if (!raw) return "";
  if (PROFILE_ID_ALIASES[raw]) return PROFILE_ID_ALIASES[raw];
  const lower = raw.toLowerCase();
  return PROFILE_ID_ALIASES[lower] || raw;
}

export function getProfileById(profileId) {
  const resolved = resolveProfileId(profileId);
  return (resolved && MODEL_PROFILES[resolved]) || null;
}

export function getModelDirForProfile(profileId, modelsRootOverride = "") {
  const profile = getProfileById(profileId);
  if (!profile) return "";
  const modelsRoot = modelsRootOverride || getPaths().modelsRoot || ".\\LyricForge\\models";
  return `${modelsRoot}\\${profile.subdir}`;
}

export function getMirrorKeyForProfile(profileId, cfgOverride = null) {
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

export function getRuntimeDir(modelsRootOverride = "") {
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

export function isOrtRuntimePresent(modelsRootOverride = "") {
  const ortPath = `${getRuntimeDir(modelsRootOverride)}\\onnxruntime.dll`;
  try {
    if (typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.exists === "function") {
      return Boolean(betterncm_native.fs.exists(ortPath));
    }
  } catch {}
  return false;
}

export function buildOrtDownloadItem(mirrorKey = "ghproxy", modelsRootOverride = "") {
  const useCnMirror = mirrorKey === "ghproxy" || mirrorKey === "hf_mirror";
  const url = useCnMirror ? ONNX_RUNTIME_PROFILE.mirrors.ghproxy : ONNX_RUNTIME_PROFILE.mirrors.github;
  const destPath = `${getRuntimeDir(modelsRootOverride)}\\onnxruntime.dll`;
  return {
    label: `onnxruntime.dll (ONNX Runtime ${ONNX_RUNTIME_PROFILE.version}, ~5.4 MB ZIP)`,
    url,
    destPath,
    extractEntry: ONNX_RUNTIME_PROFILE.extractEntry,
    sha256: ONNX_RUNTIME_PROFILE.sha256,
  };
}

export function startProfileDownload(profileId, cfgOverride = null, modelsRootOverride = "") {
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
    JSON.stringify({ tag: profile.id, files }),
  ]);
  return Boolean(res && res.ok);
}

export function deleteProfileFiles(profileId, cfgOverride = null, modelsRootOverride = "") {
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
    } catch {}
  }
  return true;
}

export function getActiveProfile(cfgOverride = null) {
  const cfg = cfgOverride || getConfig();
  const modelType = cfg?.align?.modelType || "nla_v3";
  return MODEL_PROFILES[modelType] || MODEL_PROFILES.nla_v3;
}

export function getActiveModelDir(cfgOverride = null, modelsRootOverride = "") {
  const profile = getActiveProfile(cfgOverride);
  const modelsRoot = modelsRootOverride || getPaths().modelsRoot || ".\\LyricForge\\models";
  return `${modelsRoot}\\${profile.subdir}`;
}

export function getActiveMirrorKey(cfgOverride = null) {
  const cfg = cfgOverride || getConfig();
  const profile = getActiveProfile(cfg);
  return getMirrorKeyForProfile(profile.id, cfg);
}

export function startModelDownload(cfgOverride = null, modelsRootOverride = "") {
  const cfg = cfgOverride || getConfig();
  const profile = getActiveProfile(cfg);
  return startProfileDownload(profile.id, cfg, modelsRootOverride);
}

export function deleteModelFiles(cfgOverride = null, modelsRootOverride = "") {
  const cfg = cfgOverride || getConfig();
  const profile = getActiveProfile(cfg);
  return deleteProfileFiles(profile.id, cfg, modelsRootOverride);
}
