// 无模型白名单限制的原生音频歌词生成器

import { streamLlmRequest } from "./client.js";
import { buildGenerateUserPrompt, buildSystemPrompt } from "./prompts.js";
import { isEndpointReady } from "./translator.js";

const LRC_TIMESTAMP_RE = /^\s*\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/;
const LRC_METADATA_TAG_RE = /^\s*\[(ti|ar|al|by|offset|re|ve):[^\]]*\]\s*$/i;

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
 * 剥离 Markdown 代码围栏并解析歌词行与时间戳状态
 * @param {string} rawText
 * @returns {{ lrcText: string, plainLines: string[], hasTimestamps: boolean }}
 */
export function parseGeneratedLyricsOutput(rawText) {
  let text = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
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
 * 创建原生音频歌词生成器
 * @param {object} deps
 */
export function createGenerator({
  getConfig,
  cache,
  sink,
  nativeBridge,
  stateStore,
  transport,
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

  /**
   * 为指定歌曲执行云端原生音频歌词生成
   * @param {object} params
   */
  async function generateTrack({ songId, force = false } = {}) {
    const cfg = typeof getConfig === "function" ? getConfig() : {};
    const gCfg = cfg.generate || {};
    const endpoint = gCfg.endpoint || {};

    const resolvedSongId = String(
      songId || (nativeBridge && typeof nativeBridge.getPlayingSongId === "function" ? nativeBridge.getPlayingSongId() : "") || ""
    );

    if (!resolvedSongId) {
      return { ok: false, skipped: true, reason: "no_song_id" };
    }

    if (!isEndpointReady(endpoint)) {
      const msg = "生成模型端点未配置完整（需要 Base URL、模型名及 API Key）";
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
      hint: "正在准备音频并请求生成歌词...",
      error: "",
    });

    try {
      let resolvedAudio = null;
      if (nativeBridge && typeof nativeBridge.resolveAudioSource === "function") {
        resolvedAudio = await nativeBridge.resolveAudioSource(resolvedSongId);
      }

      let ncmCacheDir = "";
      if (nativeBridge && typeof nativeBridge.getNcmAudioCacheDir === "function") {
        ncmCacheDir = nativeBridge.getNcmAudioCacheDir() || "";
      } else if (nativeBridge && typeof nativeBridge.getPaths === "function") {
        const p = nativeBridge.getPaths();
        ncmCacheDir = (p && p.ncmAudioCacheDir) || "";
      }

      const audioSource = {
        songId: resolvedSongId,
        audioPath: (resolvedAudio && resolvedAudio.audioPath) || "",
        cacheDir: ncmCacheDir,
        targetSampleRate: gCfg.audioSampleRate || 16000,
        bitrateKbps: gCfg.audioBitrateKbps || 40,
        maxDurationSec: 600,
        useVocalSep: Boolean(gCfg.useVocalSep),
      };

      const songMeta = (nativeBridge && typeof nativeBridge.getPlayingSongMeta === "function")
        ? (nativeBridge.getPlayingSongMeta() || {})
        : {};

      const systemPrompt = buildSystemPrompt("generate", gCfg.prompt);
      const userPrompt = buildGenerateUserPrompt(songMeta);

      let collectedText = "";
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
          if (prog && prog.state === "preparing_audio") {
            notifyState(stateStore, {
              songId: resolvedSongId,
              hint: "正在解码并压缩音频...",
            });
          } else if (prog && prog.state === "streaming") {
            notifyState(stateStore, {
              songId: resolvedSongId,
              hint: "正在生成歌词...",
            });
          }
        },
        onTextDelta: (chunk) => {
          collectedText += chunk;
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

      let msg = err && err.message ? err.message : "歌词生成失败";
      if (err && err.audioUnsupported) {
        msg = `当前模型不支持原生音频输入：${msg}`;
      } else if (err && err.errorCode === "AUDIO_NOT_FOUND") {
        msg = "未找到当前歌曲的本地或缓存音频文件，无法执行音频听写";
      }

      notifyState(stateStore, {
        songId: resolvedSongId,
        generateState: "error",
        error: msg,
        hint: "",
      });

      return {
        ok: false,
        songId: resolvedSongId,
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
  };
}
