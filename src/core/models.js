// 模型档案清单与下载/删除封装
// 全新目录：<BETTERNCM_PROFILE>\LyricForge\models\（绝不触碰 LyricAligner\models）

import { getConfig, getPaths } from "./config.js";
import { nativeCall, nativeCallJson, checkNativeAvailable } from "./native-bridge.js";

export const MODEL_PROFILES = {
  nla_v3: {
    id: "nla_v3",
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
};

// M3 二期本地人声分离与本地 ASR 目录预留
export const M3_RESERVED_MODEL_SUBDIRS = {
  nvs: "nvs",
  sileroVad: "silero-vad",
  qwen3Asr: "qwen3-asr-0.6b",
};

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
  const key = profile.id === "nla_v3" ? cfg?.align?.nlaMirror : cfg?.align?.svMirror;
  return profile.mirrors[key] ? key : profile.defaultMirror;
}

export function startModelDownload(cfgOverride = null, modelsRootOverride = "") {
  if (!checkNativeAvailable()) return false;
  const cfg = cfgOverride || getConfig();
  const profile = getActiveProfile(cfg);
  const dir = getActiveModelDir(cfg, modelsRootOverride);
  const mirrorKey = getActiveMirrorKey(cfg);
  const mirror = profile.mirrors[mirrorKey] || Object.values(profile.mirrors)[0];
  const files = profile.files(mirror.baseUrl, dir);
  const res = nativeCallJson("lyricforge.download_start", [JSON.stringify({ files })]);
  return Boolean(res && res.ok);
}

export function deleteModelFiles(cfgOverride = null, modelsRootOverride = "") {
  nativeCall("lyricforge.unload");
  const cfg = cfgOverride || getConfig();
  const profile = getActiveProfile(cfg);
  const dir = getActiveModelDir(cfg, modelsRootOverride);
  for (let i = 0; i < profile.deleteFiles.length; i++) {
    const p = `${dir}\\${profile.deleteFiles[i]}`;
    try {
      if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(p)) {
        betterncm_native.fs.remove?.(p);
      }
    } catch {}
  }
}
