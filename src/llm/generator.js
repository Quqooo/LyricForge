// 无模型白名单限制的原生音频 LLM / 本地离线 ASR / 云端 ASR 歌词生成器

import { streamLlmRequest } from "./client.js";
import {
  buildGenerateUserPrompt,
  buildPolishUserPrompt,
  buildSystemPrompt,
} from "./prompts.js";
import { isEndpointReady } from "./translator.js";
import { isCloudAsrEndpointReady, transcribeCloudAsr } from "./cloud-asr.js";
import { transcribeLocalLyrics, normalizeNvsModel } from "../local_asr/index.js";

const LRC_TIMESTAMP_RE = /^\s*\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/;
const LRC_METADATA_TAG_RE = /^\s*\[(ti|ar|al|by|offset|re|ve):[^\]]*\]\s*$/i;
const POLISH_SECTION_TAG_RE = /^\s*\[(?:verse|chorus|bridge|intro|outro|pre-?chorus|hook|rap|interlude|solo|part|主歌|副歌|间奏|前奏|尾奏|桥段)[^\]]*\]\s*$/i;
const POLISH_INDEX_PREFIX_RE = /^\s*(?:\[\d+(?:\|[A-Z])?\]|\d+[.)、])\s*/;

/**
 * 安全更新 stateStore
 */
function notifyState(stateStore, patch) {
  if (!stateStore) return;
  try {
    if (typeof stateStore.update === "function") {
      stateStore.update(patch);
    } else if (typeof stateStore.patch === "function") {
      stateStore.patch(patch);
    } else if (typeof stateStore.setState === "function") {
      stateStore.setState(patch);
    } else if (typeof stateStore.setTaskState === "function") {
      if (patch.generateState) stateStore.setTaskState("generate", patch.generateState);
      if (typeof patch.hint === "string" && typeof stateStore.setHint === "function") {
        stateStore.setHint(patch.hint);
      }
      if (typeof patch.error === "string" && typeof stateStore.setError === "function") {
        stateStore.setError(patch.error);
      }
    }
  } catch {
    // 忽略状态回调异常
  }
}

/**
 * 兼容调用 v2 缓存分支更新函数
 */
async function updateCacheBranchSafe(cache, songId, mutator) {
  if (!cache) return null;
  const fn = cache.updateSongCacheBranch || cache.updateBranch;
  if (typeof fn !== "function") return null;
  return fn(songId, mutator);
}

/**
 * 统一映射生成阶段与原生错误码为可读中文提示
 */
function mapGeneratorErrorMessage(err) {
  const code = err && err.errorCode ? String(err.errorCode) : "";
  if (code === "NVS_MODEL_MISSING") {
    return "NVS 人声分离模型文件缺失，请先在「生成」设置中下载对应 NVS 模型";
  }
  if (code === "VAD_MODEL_MISSING") {
    return "Silero VAD 模型文件缺失，请先在「生成」设置中下载 Silero VAD 模型";
  }
  if (code === "ASR_MODEL_MISSING") {
    return "本地 ASR 模型文件缺失，请先在「生成」设置中下载对应本地识别模型";
  }
  if (code === "NO_SPEECH_DETECTED") {
    return "未检测到有效人声片段（可能为纯音乐）";
  }
  if (code === "AUDIO_NOT_FOUND") {
    return "未找到当前歌曲的本地或缓存音频文件，无法执行音频听写";
  }
  const msg = err && err.message ? String(err.message) : "歌词生成失败";
  if (err && err.audioUnsupported) {
    return `当前模型不支持原生音频输入：${msg}`;
  }
  return msg;
}

/**
 * 剥离 Markdown 代码围栏并解析歌词行与时间戳状态
 * @param {string} rawText
 * @returns {{ lrcText: string, plainLines: string[], hasTimestamps: boolean }}
 */
export function parseGeneratedLyricsOutput(rawText) {
  const text = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!text) {
    return { lrcText: "", plainLines: [], hasTimestamps: false };
  }

  // 剥离成对或单侧 Markdown 代码围栏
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
    hasTimestamps,
  };
}

/**
 * 解析文本 LLM 润色分行输出，剥离代码围栏、误加时间戳、行号前缀与段落标记
 * @param {string} rawText
 * @returns {string[]}
 */
export function parsePolishedLyricsOutput(rawText) {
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
  // 正在吐出的半行若仍是未闭合的方括号前缀（如 "[00:12" 或 "[Verse"），暂缓显示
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

  if (
    trimmedTail &&
    !/^```/.test(trimmedTail) &&
    !LRC_METADATA_TAG_RE.test(trimmedTail) &&
    !/^\s*\[[^\]]*$/.test(trimmedTail)
  ) {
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
    hasTimestamps: parsedComplete.hasTimestamps || tailHasTs,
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

/**
 * 创建歌词生成器（支持 cloud_audio 与 local_asr 双路线）
 * @param {object} deps
 */
export function createGenerator({
  getConfig,
  cache,
  sink,
  nativeBridge,
  stateStore,
  transport,
  localAsrTransport,
}) {
  const activeControllers = new Map();

  function cancelSong(songId) {
    const key = String(songId || "");
    const ctrl = activeControllers.get(key);
    if (ctrl) {
      activeControllers.delete(key);
      try {
        ctrl.abort();
      } catch {
        // 忽略中断异常
      }
    }
    notifyState(stateStore, {
      songId: key,
      generateState: "idle",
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
        // 忽略中断异常
      }
      notifyState(stateStore, {
        songId: songKey,
        generateState: "idle",
      });
    }
  }

  async function polishAsrLinesIfEnabled({
    cfg,
    gCfg,
    resolvedSongId,
    rawPlainLines,
    streamGranularity,
    signal,
  }) {
    if (!gCfg.localAsrPolish) {
      return { finalLines: rawPlainLines, polished: false, polishNote: "" };
    }
    const polishEp = resolvePolishEndpoint(cfg);
    if (!polishEp) {
      return {
        finalLines: rawPlainLines,
        polished: false,
        polishNote: "（未配置可用文本 LLM，已使用规则分句）",
      };
    }

    notifyState(stateStore, {
      songId: resolvedSongId,
      generateState: "polishing",
      hint: "正在使用文本 LLM 润色分行与纠错...",
    });
    try {
      const songMeta =
        nativeBridge && typeof nativeBridge.getPlayingSongMeta === "function"
          ? nativeBridge.getPlayingSongMeta() || {}
          : {};
      const polishTransport =
        transport && typeof (transport.httpStart || transport.startHttp) === "function"
          ? transport
          : undefined;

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
          if (!sink || typeof sink.streamGeneratedLyrics !== "function") return;
          const snap = extractStreamingPolishSnapshot(collectedPolish);
          const compLen = snap.completedLines.length;
          const hasNewCompleted = compLen > lastPushedPolishCompleted;
          const hasNewTail =
            streamGranularity === "char" &&
            Boolean(snap.partialLine) &&
            snap.partialLine !== lastPushedPolishTail;

          if (hasNewCompleted) {
            lastPushedPolishCompleted = compLen;
            lastPushedPolishTail = "";
            const merged =
              compLen < rawPlainLines.length
                ? snap.completedLines.concat(rawPlainLines.slice(compLen))
                : snap.completedLines;
            sink.streamGeneratedLyrics(resolvedSongId, "", merged, false, {
              isPartialTail: false,
              granularity: streamGranularity,
            });
          }
          if (hasNewTail) {
            lastPushedPolishTail = snap.partialLine;
            const activeLines = snap.completedLines.concat([snap.partialLine]);
            const merged =
              activeLines.length < rawPlainLines.length
                ? activeLines.concat(rawPlainLines.slice(activeLines.length))
                : activeLines;
            sink.streamGeneratedLyrics(resolvedSongId, "", merged, false, {
              isPartialTail: true,
              granularity: streamGranularity,
            });
          }
        },
      });

      const candidateLines = parsePolishedLyricsOutput(
        collectedPolish || (polishRes && polishRes.text) || ""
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
        polishNote: "（LLM 润色结果异常，已回退规则分句）",
      };
    } catch (polishErr) {
      if (polishErr && polishErr.isCancelled) {
        throw polishErr;
      }
      console.warn("[LyricForge] ASR 文本 LLM 润色失败，已回退规则分句:", polishErr);
      return {
        finalLines: rawPlainLines,
        polished: false,
        polishNote: "（LLM 润色失败，已回退规则分句）",
      };
    }
  }

  /**
   * 为指定歌曲执行歌词生成（自动按 generate.route 路由至 cloud_audio / local_asr / cloud_asr）
   * @param {object} params
   */
  async function generateTrack({ songId, force = false } = {}) {
    const cfg = typeof getConfig === "function" ? getConfig() : {};
    const gCfg = cfg.generate || {};
    const route =
      gCfg.route === "local_asr"
        ? "local_asr"
        : gCfg.route === "cloud_asr"
          ? "cloud_asr"
          : "cloud_audio";
    const endpoint = gCfg.endpoint || {};
    const cloudAsrEndpoint = gCfg.cloudAsr || {};

    const resolvedSongId = String(
      songId || (nativeBridge && typeof nativeBridge.getPlayingSongId === "function" ? nativeBridge.getPlayingSongId() : "") || ""
    );

    if (!resolvedSongId) {
      return { ok: false, skipped: true, reason: "no_song_id" };
    }

    if (route === "cloud_audio" && !isEndpointReady(endpoint)) {
      const msg = "原生音频 LLM 端点未配置完整（需要 Base URL、模型名及 API Key）";
      if (force) {
        notifyState(stateStore, {
          songId: resolvedSongId,
          generateState: "error",
          error: msg,
        });
      }
      return { ok: false, skipped: !force, reason: "endpoint_not_ready", error: force ? msg : "" };
    }

    if (route === "cloud_asr" && !isCloudAsrEndpointReady(cloudAsrEndpoint)) {
      const msg = "云端 ASR 端点未配置完整（需要 Base URL、模型名及 API Key）";
      if (force) {
        notifyState(stateStore, {
          songId: resolvedSongId,
          generateState: "error",
          error: msg,
        });
      }
      return { ok: false, skipped: !force, reason: "endpoint_not_ready", error: force ? msg : "" };
    }

    // 取消同一首歌旧的生成请求
    cancelSong(resolvedSongId);
    const controller = new AbortController();
    activeControllers.set(resolvedSongId, controller);

    notifyState(stateStore, {
      songId: resolvedSongId,
      generateState: "running",
      hint:
        route === "local_asr"
          ? "正在准备本地音频与离线识别模型..."
          : route === "cloud_asr"
            ? "正在准备音频并请求云端 ASR 转写..."
            : "正在准备音频并请求生成歌词...",
      error: "",
    });

    try {
      let resolvedAudio = null;
      if (nativeBridge && typeof nativeBridge.resolveAudioSource === "function") {
        resolvedAudio = await nativeBridge.resolveAudioSource(resolvedSongId);
      }

      const pathsObj =
        nativeBridge && typeof nativeBridge.getPaths === "function"
          ? nativeBridge.getPaths() || {}
          : {};

      let ncmCacheDir = "";
      if (nativeBridge && typeof nativeBridge.getNcmAudioCacheDir === "function") {
        ncmCacheDir = nativeBridge.getNcmAudioCacheDir() || "";
      } else {
        ncmCacheDir = pathsObj.ncmAudioCacheDir || "";
      }

      const audioPath = (resolvedAudio && resolvedAudio.audioPath) || "";
      const modelsRoot = pathsObj.modelsRoot || "";
      const vocalCacheDir = pathsObj.vocalCacheDir || "";
      const nvsModel = normalizeNvsModel(gCfg.nvsModel);
      const nvsDir = modelsRoot ? `${modelsRoot}\\nvs` : "";

      if (route === "local_asr") {
        if (!audioPath && !ncmCacheDir) {
          const err = new Error("未找到当前歌曲的本地或缓存音频文件，无法执行音频听写");
          err.errorCode = "AUDIO_NOT_FOUND";
          throw err;
        }

        const asrModel = gCfg.localAsrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
        const injectedLocalTransport =
          localAsrTransport ||
          (transport && typeof (transport.start || transport.localAsrStart) === "function"
            ? transport
            : undefined);

        const streamedAsrLines = [];
        const streamGranularity = resolveStreamGranularity(cfg);

        const asrRes = await transcribeLocalLyrics({
          songId: resolvedSongId,
          audioPath,
          cacheDir: ncmCacheDir,
          vocalCacheDir,
          asrModel,
          langHint: gCfg.localAsrLang || "auto",
          useVocalSep: Boolean(gCfg.useVocalSep),
          nvsModel,
          vadThreshold: gCfg.vadThreshold !== undefined ? gCfg.vadThreshold : 0.45,
          numThreads: (cfg.align && cfg.align.numThreads) || 2,
          signal: controller.signal,
          nativeBridge,
          transport: injectedLocalTransport,
          onLine: (lineObj) => {
            if (!lineObj || !lineObj.text) return;
            streamedAsrLines.push(lineObj.text);
            if (sink && typeof sink.streamGeneratedLyrics === "function") {
              sink.streamGeneratedLyrics(
                resolvedSongId,
                "",
                streamedAsrLines,
                false,
                { isPartialTail: false, granularity: streamGranularity }
              );
            }
          },
          onProgress: (prog) => {
            if (!prog || !prog.state) return;
            if (prog.state === "decoding") {
              notifyState(stateStore, {
                songId: resolvedSongId,
                generateState: "decoding",
                hint: prog.stageLabel || "正在解码音频...",
              });
            } else if (prog.state === "separating") {
              const fallbackHint =
                prog.nvsTotal > 0
                  ? `正在分离人声 (${prog.nvsDone}/${prog.nvsTotal})...`
                  : "正在分离人声...";
              notifyState(stateStore, {
                songId: resolvedSongId,
                generateState: "separating",
                hint: prog.stageLabel || fallbackHint,
              });
            } else if (prog.state === "vad") {
              notifyState(stateStore, {
                songId: resolvedSongId,
                generateState: "vad",
                hint: prog.stageLabel || "正在检测人声片段 (Silero VAD)...",
              });
            } else if (prog.state === "transcribing") {
              const fallbackHint =
                prog.segTotal > 0
                  ? `正在本地转写歌词 (${prog.segDone}/${prog.segTotal})...`
                  : "正在本地转写歌词...";
              notifyState(stateStore, {
                songId: resolvedSongId,
                generateState: "transcribing",
                hint: prog.stageLabel || fallbackHint,
              });
            }
          },
        });

        const rawPlainLines = Array.isArray(asrRes && asrRes.plainLines) ? asrRes.plainLines : [];
        if (rawPlainLines.length === 0) {
          const err = new Error("未检测到有效人声片段（可能为纯音乐）");
          err.errorCode = "NO_SPEECH_DETECTED";
          throw err;
        }

        const { finalLines, polished, polishNote } = await polishAsrLinesIfEnabled({
          cfg,
          gCfg,
          resolvedSongId,
          rawPlainLines,
          streamGranularity,
          signal: controller.signal,
        });

        const plainText = finalLines.join("\n");
        const roughLrc = (asrRes && asrRes.roughLrc) || "";
        const providerStr = polished ? `local:${asrModel}+llm` : `local:${asrModel}`;
        const now = Date.now();

        await updateCacheBranchSafe(cache, resolvedSongId, (doc) => {
          const next = doc || { v: 2, songId: resolvedSongId };
          next.generated = {
            provider: providerStr,
            mode: "local_asr",
            polished,
            lrc: plainText,
            roughLrc,
            plainLines: finalLines,
            hasTimestamps: false,
            savedAt: now,
          };
          next.updatedAt = now;
          return next;
        });

        // hasTimestamps = false 保证 window.currentLyrics.unsynced = true，驱动 NLA v3 无约束盲对齐
        if (sink && typeof sink.applyGeneratedLyrics === "function") {
          sink.applyGeneratedLyrics(resolvedSongId, plainText, finalLines, false);
        }

        notifyState(stateStore, {
          songId: resolvedSongId,
          generateState: "done",
          hint: polished
            ? `本地识别并润色完成（共 ${finalLines.length} 句）`
            : `本地识别完成（共 ${finalLines.length} 句）${polishNote}`,
          error: "",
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
          provider: providerStr,
        };
      }

      if (route === "cloud_asr") {
        const audioSource = {
          songId: resolvedSongId,
          audioPath,
          cacheDir: ncmCacheDir,
          targetSampleRate: gCfg.audioSampleRate || 16000,
          bitrateKbps: gCfg.audioBitrateKbps || 40,
          maxDurationSec: 600,
          useVocalSep: Boolean(gCfg.useVocalSep),
          nvsModel,
        };
        if (nvsDir) audioSource.nvsDir = nvsDir;
        if (vocalCacheDir) audioSource.vocalCacheDir = vocalCacheDir;

        const streamGranularity = resolveStreamGranularity(cfg);
        const asrRes = await transcribeCloudAsr({
          endpoint: cloudAsrEndpoint,
          audioSource,
          proxy: cfg.proxy,
          signal: controller.signal,
          nativeBridge,
          transport,
          onProgress: (prog) => {
            if (!prog) return;
            if (prog.state === "separating") {
              notifyState(stateStore, {
                songId: resolvedSongId,
                generateState: "separating",
                hint: "正在分离人声...",
              });
            } else if (prog.state === "preparing_audio") {
              notifyState(stateStore, {
                songId: resolvedSongId,
                generateState: "preparing_audio",
                hint: "正在解码并压缩音频...",
              });
            } else if (prog.state === "connecting" || prog.state === "streaming") {
              notifyState(stateStore, {
                songId: resolvedSongId,
                generateState: "transcribing",
                hint: "正在云端 ASR 转写歌词...",
              });
            }
          },
        });

        const rawPlainLines = Array.isArray(asrRes && asrRes.plainLines) ? asrRes.plainLines : [];
        if (rawPlainLines.length === 0) {
          const err = new Error("云端 ASR 未识别出有效人声歌词（可能为纯音乐）");
          err.errorCode = "NO_SPEECH_DETECTED";
          throw err;
        }

        // 先将云端 ASR 初稿上屏，若开启润色则流式原地更新
        if (gCfg.localAsrPolish && sink && typeof sink.streamGeneratedLyrics === "function") {
          sink.streamGeneratedLyrics(resolvedSongId, "", rawPlainLines, false, {
            isPartialTail: false,
            granularity: streamGranularity,
          });
        }

        const { finalLines, polished, polishNote } = await polishAsrLinesIfEnabled({
          cfg,
          gCfg,
          resolvedSongId,
          rawPlainLines,
          streamGranularity,
          signal: controller.signal,
        });

        const plainText = finalLines.join("\n");
        const roughLrc = (asrRes && asrRes.roughLrc) || "";
        const protoName = cloudAsrEndpoint.protocol || "openai-audio";
        const modelName = cloudAsrEndpoint.model || "";
        const providerStr = polished
          ? `cloud_asr:${protoName}:${modelName}+llm`
          : `cloud_asr:${protoName}:${modelName}`;
        const now = Date.now();

        await updateCacheBranchSafe(cache, resolvedSongId, (doc) => {
          const next = doc || { v: 2, songId: resolvedSongId };
          next.generated = {
            provider: providerStr,
            mode: "cloud_asr",
            polished,
            lrc: plainText,
            roughLrc,
            plainLines: finalLines,
            hasTimestamps: false,
            savedAt: now,
          };
          next.updatedAt = now;
          return next;
        });

        // hasTimestamps = false 驱动 NLA v3 无时间轴盲对齐产出 20ms 逐字时间轴
        if (sink && typeof sink.applyGeneratedLyrics === "function") {
          sink.applyGeneratedLyrics(resolvedSongId, plainText, finalLines, false);
        }

        notifyState(stateStore, {
          songId: resolvedSongId,
          generateState: "done",
          hint: polished
            ? `云端 ASR 识别并润色完成（共 ${finalLines.length} 句）`
            : `云端 ASR 识别完成（共 ${finalLines.length} 句）${polishNote}`,
          error: "",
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
          provider: providerStr,
        };
      }

      // route === "cloud_audio"
      const audioSource = {
        songId: resolvedSongId,
        audioPath,
        cacheDir: ncmCacheDir,
        targetSampleRate: gCfg.audioSampleRate || 16000,
        bitrateKbps: gCfg.audioBitrateKbps || 40,
        maxDurationSec: 600,
        useVocalSep: Boolean(gCfg.useVocalSep),
        nvsModel,
      };
      if (nvsDir) {
        audioSource.nvsDir = nvsDir;
      }
      if (vocalCacheDir) {
        audioSource.vocalCacheDir = vocalCacheDir;
      }

      const songMeta = (nativeBridge && typeof nativeBridge.getPlayingSongMeta === "function")
        ? (nativeBridge.getPlayingSongMeta() || {})
        : {};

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
            notifyState(stateStore, {
              songId: resolvedSongId,
              generateState: "separating",
              hint: "正在分离人声...",
            });
          } else if (prog.state === "preparing_audio") {
            notifyState(stateStore, {
              songId: resolvedSongId,
              generateState: "preparing_audio",
              hint: "正在解码并压缩音频...",
            });
          } else if (prog.state === "streaming") {
            notifyState(stateStore, {
              songId: resolvedSongId,
              generateState: "running",
              hint: "正在生成歌词...",
            });
          }
        },
        onTextDelta: (chunk) => {
          collectedText += chunk;
          if (!sink || typeof sink.streamGeneratedLyrics !== "function") return;
          const snap = extractStreamingGeneratedSnapshot(collectedText);
          const compLen = snap.completedPlain.length;
          const hasNewCompleted = compLen > lastPushedGenCompleted;
          const hasNewTail =
            streamGranularity === "char" &&
            Boolean(snap.partialBody) &&
            snap.partialBody !== lastPushedGenTail;

          if (hasNewCompleted) {
            lastPushedGenCompleted = compLen;
            lastPushedGenTail = "";
            sink.streamGeneratedLyrics(
              resolvedSongId,
              snap.completedLrc,
              snap.completedPlain,
              snap.completedHasTs,
              { isPartialTail: false, granularity: streamGranularity }
            );
          }
          if (hasNewTail) {
            lastPushedGenTail = snap.partialBody;
            const nextLrc = snap.completedLrc
              ? `${snap.completedLrc}\n${snap.partialLine}`
              : snap.partialLine;
            const nextPlain = snap.completedPlain.concat([snap.partialBody]);
            sink.streamGeneratedLyrics(
              resolvedSongId,
              nextLrc,
              nextPlain,
              snap.hasTimestamps,
              { isPartialTail: true, granularity: streamGranularity }
            );
          }
        },
      });

      const finalText = collectedText || (res && res.text) || "";
      const parsed = parseGeneratedLyricsOutput(finalText);
      if (parsed.plainLines.length === 0) {
        const emptyMsg = "模型未返回有效歌词文本（结果为空或仅包含无效格式）";
        notifyState(stateStore, {
          songId: resolvedSongId,
          generateState: "error",
          error: emptyMsg,
          hint: "",
        });
        return { ok: false, songId: resolvedSongId, error: emptyMsg };
      }

      const providerStr = `${endpoint.protocol || "gemini"}:${endpoint.model || ""}`;
      const now = Date.now();
      await updateCacheBranchSafe(cache, resolvedSongId, (doc) => {
        const next = doc || { v: 2, songId: resolvedSongId };
        next.generated = {
          provider: providerStr,
          mode: "cloud_audio",
          lrc: parsed.lrcText,
          plainLines: parsed.plainLines,
          hasTimestamps: parsed.hasTimestamps,
          savedAt: now,
        };
        next.updatedAt = now;
        return next;
      });

      if (sink && typeof sink.applyGeneratedLyrics === "function") {
        sink.applyGeneratedLyrics(
          resolvedSongId,
          parsed.lrcText,
          parsed.plainLines,
          parsed.hasTimestamps
        );
      }

      notifyState(stateStore, {
        songId: resolvedSongId,
        generateState: "done",
        hint: `歌词生成完成（共 ${parsed.plainLines.length} 句）`,
        error: "",
      });

      return {
        ok: true,
        songId: resolvedSongId,
        mode: "cloud_audio",
        lrc: parsed.lrcText,
        plainLines: parsed.plainLines,
        hasTimestamps: parsed.hasTimestamps,
        provider: providerStr,
      };
    } catch (err) {
      if (err && err.isCancelled) {
        notifyState(stateStore, {
          songId: resolvedSongId,
          generateState: "idle",
          hint: "",
        });
        return { ok: false, cancelled: true, songId: resolvedSongId };
      }

      const msg = mapGeneratorErrorMessage(err);

      notifyState(stateStore, {
        songId: resolvedSongId,
        generateState: "error",
        error: msg,
        hint: "",
      });

      return {
        ok: false,
        songId: resolvedSongId,
        errorCode: err && err.errorCode ? String(err.errorCode) : "",
        audioUnsupported: Boolean(err && err.audioUnsupported),
        error: msg,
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
    cancelAll,
  };
}
