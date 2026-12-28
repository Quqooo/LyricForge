// 翻译与音译编排器（支持单次合并流式请求、独立端点拆分与音频不支持自动回退）

import { streamLlmRequest } from "./client.js";
import { createTaggedStreamParser } from "./stream-parser.js";
import { buildSystemPrompt, formatIndexedLyricsInput } from "./prompts.js";

const DEFAULT_META_LINE_RE =
  /^\s*(作词|作曲|编曲|词|曲|演唱|歌手|制作人|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|出品|发行|监制|统筹|企划|文案|封面|OP|SP|Lyricist|Composer|Arranger|Producer)\s*[:：]/i;
const JSON_CREDIT_LINE_RE = /^\s*\{"t":\d+,"c":\[/i;

/**
 * 判断 Base URL 主机是否为本机回环地址
 * @param {string} baseUrl
 * @returns {boolean}
 */
function isLoopbackBaseUrl(baseUrl) {
  try {
    const parsed = new URL(String(baseUrl || "").trim());
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * 检查端点是否就绪（baseUrl/model 非空，且具备 apiKey 或为本机回环端点）
 * @param {object} endpoint
 * @returns {boolean}
 */
export function isEndpointReady(endpoint) {
  if (!endpoint || typeof endpoint !== "object") return false;
  const baseUrl = typeof endpoint.baseUrl === "string" ? endpoint.baseUrl.trim() : "";
  const model = typeof endpoint.model === "string" ? endpoint.model.trim() : "";
  if (!baseUrl || !model) return false;
  const apiKey = typeof endpoint.apiKey === "string" ? endpoint.apiKey.trim() : "";
  if (apiKey) return true;
  return isLoopbackBaseUrl(baseUrl);
}

/**
 * 安全更新 stateStore（兼容多种可能的状态存储实现）
 * @param {object} stateStore
 * @param {object} patch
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
      if (patch.translateState) stateStore.setTaskState("translate", patch.translateState);
      if (patch.romanizeState) stateStore.setTaskState("romanize", patch.romanizeState);
      if (typeof patch.hint === "string" && typeof stateStore.setHint === "function") {
        stateStore.setHint(patch.hint);
      }
      if (typeof patch.error === "string" && typeof stateStore.setError === "function") {
        stateStore.setError(patch.error);
      }
    }
  } catch {
    // 忽略 UI 状态回调异常，保证业务流不被打断
  }
}

/**
 * 兼容调用 v2 缓存分支更新函数
 * @param {object} cache
 * @param {string} songId
 * @param {Function} mutator
 */
async function updateCacheBranchSafe(cache, songId, mutator) {
  if (!cache) return null;
  const fn = cache.updateSongCacheBranch || cache.updateBranch;
  if (typeof fn !== "function") return null;
  return fn(songId, mutator);
}

/**
 * 兜底空行/间奏行判定
 */
function fallbackIsBlankOrInterlude(line) {
  const text = String((line && (line.originalLyric || line.text)) || "").trim();
  if (!text) return true;
  if (line && line.isInterlude) return true;
  if (/^([♪♫~～·•\-_.…\s]+|interlude|music|instrumental)$/i.test(text)) return true;
  return false;
}

/**
 * 兜底官方翻译判定（>=2 行或 >=30% 视为已有官译）
 */
function fallbackHasOfficialField(lines, fieldName, parser) {
  if (!Array.isArray(lines) || lines.length === 0) return false;
  const isBlank = (parser && typeof parser.isBlankOrInterludeLine === "function")
    ? parser.isBlankOrInterludeLine
    : fallbackIsBlankOrInterlude;
  const metaRe = (parser && parser.META_LINE_RE) || DEFAULT_META_LINE_RE;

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
  return filled >= 2 || (filled / eligible) >= 0.3;
}

/**
 * 兜底 lrcHash 计算
 */
function computeSafeLrcHash(lyrics, isUnsynced, parser) {
  if (parser && typeof parser.computeLrcHash === "function") {
    return parser.computeLrcHash(lyrics, Boolean(isUnsynced));
  }
  const sig = (Array.isArray(lyrics) ? lyrics : [])
    .map((l) => `${isUnsynced ? "U" : (l && l.time) || 0}:${(l && (l.originalLyric || l.text)) || ""}`)
    .join("\n");
  let h = 2166136261;
  for (let i = 0; i < sig.length; i++) {
    h ^= sig.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * 构建翻译/音译任务行索引映射（排除空行、间奏与元信息行）
 * @param {Array<object>} lyrics
 * @param {object} parser
 * @returns {Array<{ promptIndex: number, lineIndex: number, text: string }>}
 */
function buildIndexedLines(lyrics, parser) {
  const isBlank = (parser && typeof parser.isBlankOrInterludeLine === "function")
    ? parser.isBlankOrInterludeLine
    : fallbackIsBlankOrInterlude;
  const metaRe = (parser && parser.META_LINE_RE) || DEFAULT_META_LINE_RE;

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
      text: orig,
    });
  }
  return result;
}

/**
 * 创建翻译与音译编排控制器
 * @param {object} deps
 */
export function createTranslator({
  getConfig,
  cache,
  sink,
  nativeBridge,
  parser,
  stateStore,
  transport,
}) {
  // 按 songId 追踪进行中的 AbortController，支持切歌或手动立即中止
  const activeControllers = new Map();

  function registerController(songId, controller) {
    const key = String(songId || "");
    let set = activeControllers.get(key);
    if (!set) {
      set = new Set();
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

  /**
   * 立即取消指定歌曲所有进行中的翻译/音译请求
   * @param {string} songId
   */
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
          // 忽略中断异常
        }
      }
    }
    notifyState(stateStore, {
      songId: key,
      translateState: "idle",
      romanizeState: "idle",
    });
  }

  /**
   * 构造供附带音频模式使用的 audioSource（若本地/缓存探测可用）
   */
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
        ncmCacheDir = (p && p.ncmAudioCacheDir) || "";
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
      targetSampleRate: (cfg && cfg.generate && cfg.generate.audioSampleRate) || 16000,
      bitrateKbps: (cfg && cfg.generate && cfg.generate.audioBitrateKbps) || 40,
      maxDurationSec: 600,
      useVocalSep: false,
    };
  }

  /**
   * 执行单次流式任务（支持附带音频失败自动回退纯文本）
   */
  async function executeSingleStream({
    songId,
    kind,
    endpoint,
    customPrompt,
    indexedLines,
    songMeta,
    cfg,
    allowAudio,
    audioSource,
  }) {
    const controller = new AbortController();
    registerController(songId, controller);

    const granularity =
      (cfg && cfg.general && cfg.general.streamGranularity) ||
      (cfg && cfg.translate && cfg.translate.streamGranularity) ||
      "line";
    const systemPrompt = buildSystemPrompt(kind, customPrompt);
    const userPrompt = formatIndexedLyricsInput(indexedLines, songMeta);

    const translatedLines = {};
    const romanizedLines = {};
    let audioFallbackHint = "";

    const runAttempt = async (withAudioNow) => {
      // 每次尝试独立构建解析器，防止回退重跑时污染行状态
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
            if (sink && typeof sink.pushStreamDelta === "function") {
              sink.pushStreamDelta(
                Object.assign({}, delta, { lineIndex: realIndex }),
                { granularity }
              );
            }
          } else if (sink && typeof sink.pushStreamDelta === "function") {
            sink.pushStreamDelta(delta, { granularity });
          }
        },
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
          },
        });
        streamParser.finish();
        Object.assign(translatedLines, attemptTranslated);
        Object.assign(romanizedLines, attemptRomanized);
      } catch (err) {
        if (err && err.isCancelled) {
          throw err;
        }
        streamParser.fail(err && err.message ? err.message : "请求失败");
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
        audioFallbackHint = "模型不支持音频输入，已自动回退纯文本翻译";
        notifyState(stateStore, {
          songId: String(songId),
          hint: audioFallbackHint,
        });
        await runAttempt(false);
      }

      return {
        translatedLines,
        romanizedLines,
        hint: audioFallbackHint,
        provider: `${endpoint.protocol || "openai-chat"}:${endpoint.model || ""}`,
      };
    } finally {
      unregisterController(songId, controller);
    }
  }

  /**
   * 编排执行整首歌曲的翻译与音译
   * @param {object} params
   */
  async function translateTrack({
    songId,
    detail = null,
    force = false,
    needTranslate,
    needRomanize,
  } = {}) {
    const cfg = typeof getConfig === "function" ? getConfig() : {};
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

    let wantTranslate = typeof needTranslate === "boolean"
      ? needTranslate
      : (force ? true : Boolean(tCfg.autoTranslate));
    let wantRomanize = typeof needRomanize === "boolean"
      ? needRomanize
      : (force ? false : Boolean(tCfg.autoRomanize));

    // 自动模式执行正向外语判定与官译/官音译去重
    if (!force) {
      const threshold = typeof tCfg.foreignLineThreshold === "number" && tCfg.foreignLineThreshold >= 1
        ? tCfg.foreignLineThreshold
        : 2;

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
        const hasOffT = (parser && typeof parser.hasOfficialTranslation === "function")
          ? parser.hasOfficialTranslation(lyrics)
          : fallbackHasOfficialField(lyrics, "translatedLyric", parser);
        if (hasOffT) wantTranslate = false;
      }
      if (wantRomanize) {
        const hasOffR = (parser && typeof parser.hasOfficialRomanization === "function")
          ? parser.hasOfficialRomanization(lyrics)
          : fallbackHasOfficialField(lyrics, "romanLyric", parser);
        if (hasOffR) wantRomanize = false;
      }
    }

    if (!wantTranslate && !wantRomanize) {
      return { ok: true, skipped: true, reason: "already_present" };
    }

    const tEndpoint = tCfg.endpoint || {};
    const rEndpoint = tCfg.romanizeIndependent ? (tCfg.romanizeEndpoint || {}) : tEndpoint;

    if (wantTranslate && !isEndpointReady(tEndpoint)) {
      if (force) {
        notifyState(stateStore, {
          songId: resolvedSongId,
          translateState: "error",
          error: "翻译模型端点未配置完整（需要 Base URL、模型名及 API Key）",
        });
      }
      wantTranslate = false;
    }

    if (wantRomanize && !isEndpointReady(rEndpoint)) {
      if (force) {
        notifyState(stateStore, {
          songId: resolvedSongId,
          romanizeState: "error",
          error: "音译模型端点未配置完整（需要 Base URL、模型名及 API Key）",
        });
      }
      wantRomanize = false;
    }

    if (!wantTranslate && !wantRomanize) {
      return { ok: false, skipped: !force, reason: "endpoint_not_ready" };
    }

    const songMeta = (nativeBridge && typeof nativeBridge.getPlayingSongMeta === "function")
      ? (nativeBridge.getPlayingSongMeta() || {})
      : {};
    const lrcHash = computeSafeLrcHash(lyrics, isUnsynced, parser);

    const allowAudio = Boolean(tCfg.attachAudio);
    const audioSource = allowAudio ? await resolveOptionalAudioSource(resolvedSongId, cfg) : null;

    const isCombined = wantTranslate && wantRomanize && !tCfg.romanizeIndependent;
    notifyState(stateStore, {
      songId: resolvedSongId,
      translateState: wantTranslate ? "running" : undefined,
      romanizeState: wantRomanize ? "running" : undefined,
      error: "",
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
          audioSource,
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
              audioSource,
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
              audioSource,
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
            savedAt: now,
          };
        }
        if (romanizedResult && Object.keys(romanizedResult.lines).length > 0) {
          next.romanized = {
            lrcHash,
            provider: romanizedResult.provider,
            lines: romanizedResult.lines,
            savedAt: now,
          };
        }
        next.updatedAt = now;
        return next;
      });

      notifyState(stateStore, {
        songId: resolvedSongId,
        translateState: wantTranslate ? "done" : undefined,
        romanizeState: wantRomanize ? "done" : undefined,
        hint: lastHint,
        error: "",
      });

      return {
        ok: true,
        songId: resolvedSongId,
        combined: isCombined,
        translatedCount: translatedResult ? Object.keys(translatedResult.lines).length : 0,
        romanizedCount: romanizedResult ? Object.keys(romanizedResult.lines).length : 0,
        hint: lastHint,
      };
    } catch (err) {
      if (err && err.isCancelled) {
        notifyState(stateStore, {
          songId: resolvedSongId,
          translateState: wantTranslate ? "idle" : undefined,
          romanizeState: wantRomanize ? "idle" : undefined,
        });
        return { ok: false, cancelled: true, songId: resolvedSongId };
      }

      const msg = err && err.message ? err.message : "翻译/音译请求失败";
      notifyState(stateStore, {
        songId: resolvedSongId,
        translateState: wantTranslate ? "error" : undefined,
        romanizeState: wantRomanize ? "error" : undefined,
        error: msg,
      });
      return { ok: false, error: msg, songId: resolvedSongId };
    }
  }

  return {
    translateTrack,
    cancelSong,
    isEndpointReady,
  };
}
