// 对齐控制器：逐字对齐、流式缓冲补算、错轴纠偏、无时间轴盲对齐与跨模型缓存复用
import {
  META_LINE_RE,
  isBlankOrInterludeLine,
  computeLineMaxEndMs,
  matchPreAlignItemsToLyrics,
  createPreAligner,
} from "./pre-aligner.js";

const CJK_CHAR_RE = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u309F\u30A0-\u30FF]/;
const LEADING_PUNCT_RE =
  /^([.,!?;:，。！？；：、…—–~～·•"“”()（）\[\]【】{}《》〈〉「」『』]+)(.*)$/s;
const TRAILING_PUNCT_RE =
  /^(.*?)([.,!?;:，。！？；：、…—–~～·•"“”()（）\[\]【】{}《》〈〉「」『』]+)(\s*)$/s;

const KNOWN_MODEL_PROFILES = ["nla_v3", "sense_voice"];
const MAX_CACHE_UPGRADE_RETRIES = 12;

/**
 * 稳定双 32-bit 字符串哈希（与 core/lyric-parser.js 算法保持一致）
 */
function fallbackHashString(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((4294967296 * (2097151 & h2)) + (h1 >>> 0)).toString(36);
}

function fallbackComputeLrcHash(lyrics, isUnsynced) {
  const sig = (Array.isArray(lyrics) ? lyrics : [])
    .map((l) => `${isUnsynced ? "U" : l.time}:${l.originalLyric || ""}`)
    .join("\n");
  return fallbackHashString(sig);
}

/**
 * 按优先级排列候选模型档案（优先主模型，回退其余模型）
 */
export function getProfileIdsOrdered(primaryId) {
  const ordered = [];
  if (primaryId && KNOWN_MODEL_PROFILES.includes(primaryId)) {
    ordered.push(primaryId);
  }
  for (const id of KNOWN_MODEL_PROFILES) {
    if (!ordered.includes(id)) ordered.push(id);
  }
  return ordered;
}

/**
 * 构造单个动态词块对象
 */
export function makeDynamicWord(text, time, duration) {
  const item = { time, duration, flag: 0, word: text };
  if (CJK_CHAR_RE.test(text)) item.isCJK = true;
  if (/\s$/.test(text)) item.endsWithSpace = true;
  return item;
}

/**
 * 拆分词首/词尾标点为 0ms 块，并对越界时间进行尾部钳位回退
 * @param {Array<{w: string, t: number, d: number}>} words
 * @param {number} maxEndMs
 * @returns {Array}
 */
export function buildDynamicLyricWords(words, maxEndMs) {
  if (!Array.isArray(words) || !words.length) return [];
  const out = [];
  let nonPunctCount = 0;
  let clampedZeroCount = 0;

  for (const w of words) {
    const raw = String(w?.w ?? "");
    if (!raw) continue;
    let start = w.t;
    let dur = Math.max(0, w.d || 0);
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

/**
 * 从歌词行数组提取用于 Native 对齐的有效行列表
 * @param {Array} lyrics
 * @param {boolean} isUnsynced
 * @param {object|null} parser
 * @returns {Array<{index: number, startMs: number, endMs: number, text: string}>}
 */
export function extractPlainLineEntries(lyrics, isUnsynced = false, parser = null) {
  if (!Array.isArray(lyrics) || lyrics.length === 0) return [];
  const blankCheck = parser?.isBlankOrInterludeLine || isBlankOrInterludeLine;
  const maxEndFn = parser?.computeLineMaxEndMs || computeLineMaxEndMs;
  const metaRe = parser?.META_LINE_RE || META_LINE_RE;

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
      if (endMs - startMs > 15000) endMs = startMs + 15000;
      if (endMs - startMs >= 200) {
        payloadLines.push({ index: i, startMs, endMs, text });
      }
    }
  }
  return payloadLines;
}

/**
 * 仅在 NLA v3 模式下检测全局一致的官方 LRC 错轴（中位数 >= 1500ms 且 >= 75% 一致性），
 * 返回中位数偏移量（ms）；未达标时返回 0。
 * @param {Array} lyrics
 * @param {Map|Object} alignedByIndex
 * @param {{modelType?: string, autoFixLrcOffset?: boolean}} options
 * @returns {number}
 */
export function detectGlobalLrcOffsetMs(lyrics, alignedByIndex, options = {}) {
  const modelType = options.modelType ?? "nla_v3";
  const autoFixLrcOffset = options.autoFixLrcOffset !== false;
  if (modelType !== "nla_v3" || !autoFixLrcOffset) return 0;
  if (!Array.isArray(lyrics) || !alignedByIndex) return 0;

  const entries =
    alignedByIndex instanceof Map
      ? Array.from(alignedByIndex.entries())
      : Object.entries(alignedByIndex).map(([k, v]) => [Number(k), v]);

  const deltas = [];
  for (const [idx, words] of entries) {
    const line = lyrics[idx];
    if (!line || !Array.isArray(words) || words.length === 0) continue;
    const origTime =
      typeof line._lfOrigTime === "number"
        ? line._lfOrigTime
        : typeof line._laOrigTime === "number"
        ? line._laOrigTime
        : Number(line.time) || 0;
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

/**
 * 解析网易云 .uc/.uc! 同名 .idx 的 zone 字段，返回从字节 0 起算的连续已下载字节数
 */
export function readNcmCacheContiguousSize(ucPath, fileSize, ucProps = null) {
  try {
    const idxPath = ucPath.replace(/\.uc!?$/i, ".idx");
    if (idxPath === ucPath) return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
    const raw =
      typeof betterncm_native !== "undefined" ? betterncm_native?.fs?.readFileText?.(idxPath) : "";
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
      if (ucMtime > 0 && idxMtime > 0 && ucMtime > idxMtime + 1000) {
        return { size: fileSize, complete: false, hasIdx: true, staleIdx: true };
      }
    }
    return { size: prefix, complete, hasIdx: true, staleIdx: false };
  } catch {
    return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
  }
}

/**
 * 解析当前播放进度（ms）
 */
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
    if (input && Number.isFinite(input.valueAsNumber)) return Math.round(input.valueAsNumber * 1000);
  } catch {}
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

/**
 * 规范提取当前歌曲 songId（严禁仅依赖 detail.hash.split("-")[0]）
 */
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

/**
 * 创建对齐控制器
 */
export function createAlignController({ getConfig, nativeBridge, cache, sink, parser, events }) {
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
  let activeAlignedMap = new Map();
  let lastPlayheadIdx = -1;
  let pollTimer = 0;
  let cacheWaitTimer = 0;
  let pendingRunResolve = null;

  function emitAlignState(payload) {
    try {
      const normalized = Object.assign({}, payload, {
        state: payload?.state || payload?.status || "idle",
      });
      events?.emit?.("align:state", normalized);
    } catch {}
  }

  function resolvePendingRun(result) {
    if (pendingRunResolve) {
      const fn = pendingRunResolve;
      pendingRunResolve = null;
      fn(result);
    }
  }

  function getNcmAudioCacheDir() {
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

  function getModelDirForProfile(profileId) {
    if (typeof nativeBridge?.getModelDir === "function") {
      return nativeBridge.getModelDir(profileId) || "";
    }
    const paths = nativeBridge?.getPaths?.();
    let modelsRoot = paths?.modelsRoot || "";
    if (!modelsRoot) {
      try {
        const dp = (betterncm_native?.app?.datapath?.() || "").replace(/\//g, "\\").replace(/\\+$/, "");
        if (dp) modelsRoot = `${dp}\\LyricForge\\models`;
      } catch {}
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
    const cfg = getConfig?.() || {};
    if (typeof nativeBridge.syncNativeConfig === "function") {
      const overrideCfg = Object.assign({}, cfg, {
        align: Object.assign({}, cfg.align, { modelType: profileId }),
      });
      nativeBridge.syncNativeConfig(overrideCfg);
      return;
    }
    const modelDir = getModelDirForProfile(profileId);
    nativeBridge.nativeCall("lyricforge.configure", [
      JSON.stringify({
        modelType: profileId,
        modelDir,
        numThreads: cfg.align?.numThreads ?? 2,
        idleUnloadSec: Math.max(60, (cfg.align?.idleUnloadMin ?? 5) * 60),
      }),
    ]);
  }

  function restoreNativeProfileIfNeeded() {
    if (activeRestoreProfileId) {
      const restoreTo = activeRestoreProfileId;
      activeRestoreProfileId = "";
      configureNativeProfile(restoreTo);
    }
  }

  function findBestCacheAudio(songId) {
    if (!songId) return null;
    const hasBridgeFinder = typeof nativeBridge?.findBestCacheAudio === "function";
    if (hasBridgeFinder) {
      const found = nativeBridge.findBestCacheAudio(songId);
      if (found) return found;
    }
    const cacheDir = getNcmAudioCacheDir();
    if (!cacheDir) return null;
    try {
      if (!hasBridgeFinder) {
        const files =
          (typeof betterncm_native !== "undefined" && betterncm_native?.fs?.readDir?.(cacheDir)) || [];
        const prefix = `${songId}-`;
        let best = null;
        for (const f of files) {
          const idx = Math.max(f.lastIndexOf("\\"), f.lastIndexOf("/"));
          const name = idx >= 0 ? f.slice(idx + 1) : f;
          if (!name.startsWith(prefix)) continue;
          if (!name.endsWith(".uc") && !name.endsWith(".uc!")) continue;
          const props = betterncm_native?.fs?.getProperties?.(f);
          const fileSize = Number(props?.size) || 0;
          const { size, complete, hasIdx, staleIdx } = readNcmCacheContiguousSize(f, fileSize, props);
          if (!best || size > best.size) {
            best = { path: f, size, fileSize, complete, hasIdx, staleIdx: Boolean(staleIdx) };
          }
        }
        if (best) return best;
      }

      // 兜底调用 lyricforge.find_audio
      const nativePath = nativeBridge?.nativeCall?.("lyricforge.find_audio", [
        String(songId),
        cacheDir,
      ]);
      if (nativePath && typeof nativePath === "string") {
        const props = betterncm_native?.fs?.getProperties?.(nativePath);
        const fileSize = Number(props?.size) || 0;
        const isUc = /\.uc!?$/i.test(nativePath);
        const { size, complete, hasIdx, staleIdx } = isUc
          ? readNcmCacheContiguousSize(nativePath, fileSize, props)
          : { size: fileSize, complete: fileSize > 0, hasIdx: false, staleIdx: false };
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
    getConfig,
    nativeBridge,
    cache,
    getNcmAudioCacheDir,
    findBestCacheAudio,
    isMainBusy: () => !!(pollTimer || cacheWaitTimer),
    getActiveSongId: () => activeSongId,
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
    const cfg = getConfig?.() || {};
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
        const prevT = times[i - 1];
        if (next < times.length) {
          const span = next - (i - 1);
          times[i] = Math.round(prevT + (times[next] - prevT) / span);
        } else {
          times[i] = prevT + 2000;
        }
      }
      let prevT = 0;
      for (let i = 0; i < times.length; i++) {
        if (times[i] < prevT) times[i] = prevT;
        prevT = times[i];
      }
      baseLyrics = lyrics.map((line, idx) => Object.assign({}, line, { time: times[idx] }));
      hint = "NLA v3 已为无时间轴歌词生成逐字时间轴";
    } else {
      globalOffsetMs = detectGlobalLrcOffsetMs(lyrics, alignedByIndex, {
        modelType: profileId,
        autoFixLrcOffset: cfg.align?.autoFixLrcOffset !== false,
      });
      if (globalOffsetMs !== 0) {
        const blankCheck = parser?.isBlankOrInterludeLine || isBlankOrInterludeLine;
        baseLyrics = lyrics.map((line, idx) => {
          const origTime =
            typeof line._lfOrigTime === "number"
              ? line._lfOrigTime
              : typeof line._laOrigTime === "number"
              ? line._laOrigTime
              : Number(line.time) || 0;
          const words = alignedByIndex.get(idx);
          let newTime;
          if (Array.isArray(words) && words.length > 0 && Number.isFinite(Number(words[0]?.t))) {
            newTime = Math.max(0, Math.round(Number(words[0].t)));
          } else if (blankCheck(line) && idx === 0 && origTime <= 1000) {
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
          if (blankCheck(cur) || (typeof cur.duration === "number" && cur.duration > gap)) {
            cur.duration = gap;
          }
        }
        const secStr = (globalOffsetMs > 0 ? "+" : "") + (globalOffsetMs / 1000).toFixed(1) + "s";
        hint = `NLA v3 已自动纠偏错轴 LRC（${secStr}）`;
      }
    }

    const detailForSink = Object.assign({}, detail, { lyrics: baseLyrics });
    return { ok: true, detailForSink, wasUnsynced, globalOffsetMs, hint };
  }

  function applyToSink(detail, alignedByIndex, songId, profileId) {
    if (!detail || !Array.isArray(detail.lyrics) || !sink?.applyAlignedWords) return false;
    const prep = prepareDetailForSink(detail, alignedByIndex, profileId);
    if (!prep.ok) return false;

    const applied = sink.applyAlignedWords(prep.detailForSink, alignedByIndex, {
      songId,
      modelType: profileId,
      wasUnsynced: prep.wasUnsynced,
      globalOffsetMs: prep.globalOffsetMs,
      baseLyrics: prep.detailForSink.lyrics,
      hint: prep.hint,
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
        savedAt: Date.now(),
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
    const playheadIdx = findPlayheadLineIndex(activeLinesRef.lyrics, nowMs);
    lastPlayheadIdx = playheadIdx;
    activeLocalAudioPath = audioPath || "";
    activeSubmittedCacheSize = cacheSizeSnapshot || 0;
    activeFallbackCount = 0;
    activeAppliedOnce = false;
    activeAlignedMap = new Map();

    const submitRes = nativeBridge.nativeCallJson("lyricforge.submit", [
      JSON.stringify({
        songId: activeSongId,
        audioPath: activeLocalAudioPath,
        cacheDir: getNcmAudioCacheDir(),
        playheadIdx,
        unsynced: activeLinesRef?.unsynced ? 1 : 0,
        useVocalSep: Boolean(getConfig?.()?.align?.useVocalSep),
        lines: activePayloadLines,
      }),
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
    const maxTicks = isUpgradeRetry ? (isInitialZeroUpgrade ? 45 : 180) : 45;
    const intervalMs = isUpgradeRetry ? (isInitialZeroUpgrade ? 1000 : 2000) : 1000;

    if (!isUpgradeRetry) {
      emitAlignState({ songId: expectedSongId, state: "running", hint: "正在等待音频缓存就绪..." });
    } else if (isInitialZeroUpgrade) {
      emitAlignState({ songId: expectedSongId, state: "running", hint: "音频缓冲中，等待足够片段后自动对齐..." });
    }

    cacheWaitTimer = setInterval(function () {
      if (activeSongId !== expectedSongId || activeLinesRef !== expectedDetail) {
        stopCacheWait();
        resolvePendingRun({ ok: false, reason: "song_changed" });
        return;
      }
      ticks++;
      const found = findBestCacheAudio(expectedSongId);
      const curSize = found ? found.size : 0;

      if (!isUpgradeRetry) {
        const isUnsynced = !!expectedDetail?.unsynced;
        if (isUnsynced) {
          if (curSize > 262144) {
            if (curSize === lastSeenSize) stableTicks++;
            else stableTicks = 0;
            lastSeenSize = curSize;
            if (stableTicks >= 3 || (ticks >= 20 && curSize > 1048576)) {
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

          const minJump =
            activeAlignedMap.size === 0
              ? Math.max(1048576, Math.round(baselineSize * 0.5))
              : Math.max(4194304, Math.round(baselineSize * 0.5));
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
          const hint = "等待音频缓存超时，请确认歌曲已开始播放";
          emitAlignState({ songId: expectedSongId, state: "error", error: hint, hint });
          resolvePendingRun({ ok: false, reason: hint });
        } else {
          const total = activePayloadLines ? activePayloadLines.length : 0;
          const isPartial =
            activeFallbackCount > 0 || (total > 0 && activeAlignedMap.size < total);
          if (activeLrcHash && activeAlignedMap.size > 0) {
            saveAlignedCache(expectedSongId, activeProfileId, activeLrcHash, activeAlignedMap, {
              partial: isPartial,
              totalLines: total,
              audioSize: activeSubmittedCacheSize,
            }).catch(() => {});
          }
          if (activeAlignedMap.size === 0) {
            emitAlignState({
              songId: expectedSongId,
              state: "error",
              error: "对齐未产出有效词时间轴",
              hint: "",
              alignedCount: 0,
              totalCount: total,
            });
          }
          resolvePendingRun({
            ok: activeAlignedMap.size > 0,
            alignedCount: activeAlignedMap.size,
            partial: isPartial,
            reason: activeAlignedMap.size > 0 ? "" : "对齐未产出有效词时间轴",
          });
          preAligner.schedulePreAlignNext(3000);
        }
      }
    }, intervalMs);
  }

  function startPolling() {
    stopPolling();
    let idleErrCheckTicks = 0;
    pollTimer = setInterval(function () {
      if (!activeGeneration || !activeLinesRef) {
        stopPolling();
        return;
      }

      const nowMs = getPlayTimeMs();
      const curIdx = findPlayheadLineIndex(activeLinesRef.lyrics, nowMs);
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

      const hasRnpPatchApi =
        typeof window !== "undefined" &&
        Boolean(
          window.RNPN?.lyrics &&
            typeof window.RNPN.lyrics.snapshot === "function" &&
            typeof window.RNPN.lyrics.patch === "function"
        );
      if (hasNewLines && (!activeAppliedOnce || nearPlayhead || res.done || (hasRnpPatchApi && !activeLinesRef?.unsynced))) {
        activeAppliedOnce = true;
        applyToSink(activeLinesRef, activeAlignedMap, activeSongId, activeProfileId);
      } else if (res.done && activeAlignedMap.size > 0) {
        applyToSink(activeLinesRef, activeAlignedMap, activeSongId, activeProfileId);
      }

      // 若早期 .uc 残片导致原生端报错中止，则转入缓存增长重试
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
        const cacheSnap = !activeLocalAudioPath ? findBestCacheAudio(activeSongId) : null;
        const nativePartialAudio = Boolean(res.partialAudio);
        const cacheGrewSinceSubmit = Boolean(
          cacheSnap && cacheSnap.size > activeSubmittedCacheSize + 65536
        );
        // 网易云 3.x 流式下载 .uc 期间通常尚未落盘 .idx，此时不可将无 .idx 误判为完整缓存；
        // 若 Native 报告解码音频短于歌词末句，或缓存已增长 / 无 .idx 且未产出有效词，则继续等待缓存补算
        const missingIdxIncomplete = Boolean(
          cacheSnap &&
            cacheSnap.hasIdx === false &&
            activeFallbackCount > 0 &&
            (nativePartialAudio || activeAlignedMap.size === 0 || cacheGrewSinceSubmit)
        );
        const idxIncomplete = Boolean(
          cacheSnap &&
            !cacheSnap.complete &&
            !(cacheSnap.staleIdx && res.partialAudio === false && activeAlignedMap.size > 0)
        );
        const cacheIncomplete = Boolean(
          idxIncomplete || nativePartialAudio || missingIdxIncomplete
        );

        if (
          (cacheIncomplete || (!cacheSnap && activeFallbackCount > 0)) &&
          !activeLocalAudioPath &&
          activeCacheRetryCount < MAX_CACHE_UPGRADE_RETRIES
        ) {
          const total = activePayloadLines ? activePayloadLines.length : 0;
          if (activeLrcHash && activeAlignedMap.size > 0) {
            saveAlignedCache(activeSongId, activeProfileId, activeLrcHash, activeAlignedMap, {
              partial: true,
              totalLines: total,
              audioSize: activeSubmittedCacheSize,
            }).catch(() => {});
          }
          waitForCacheAndSubmit(activeSongId, true);
        } else {
          const total = activePayloadLines ? activePayloadLines.length : 0;
          const isPartial =
            cacheIncomplete ||
            activeFallbackCount > 0 ||
            (total > 0 && activeAlignedMap.size < total);
          const doneSongId = activeSongId;
          const doneProfileId = activeProfileId;
          const doneCount = activeAlignedMap.size;

          const finish = () => {
            restoreNativeProfileIfNeeded();
            emitAlignState({
              songId: doneSongId,
              state: doneCount > 0 ? "done" : "error",
              error: doneCount > 0 ? "" : "对齐未产出有效词时间轴",
              alignedCount: doneCount,
              totalCount: total,
            });
            resolvePendingRun({
              ok: doneCount > 0,
              songId: doneSongId,
              modelType: doneProfileId,
              alignedCount: doneCount,
              totalCount: total,
              partial: isPartial,
              reason: doneCount > 0 ? "" : "对齐未产出有效词时间轴",
            });
            preAligner.schedulePreAlignNext(3000);
          };

          if (activeLrcHash && doneCount > 0) {
            saveAlignedCache(doneSongId, doneProfileId, activeLrcHash, activeAlignedMap, {
              partial: isPartial,
              totalLines: total,
              audioSize: activeSubmittedCacheSize,
            })
              .then(finish)
              .catch(finish);
          } else {
            finish();
          }
        }
      }
    }, 250);
  }

  /**
   * 内部对齐核心流程（同时支撑自动触发与强制重对齐）
   */
  async function runAlignForDetail(detail, { force = false, preferModel = "" } = {}) {
    const cfg = getConfig?.() || {};
    const configProfileId = cfg.align?.modelType || "nla_v3";
    const targetProfileId = preferModel || configProfileId;

    if (!force && !cfg.align?.enabled) {
      return { ok: false, reason: "对齐功能未启用" };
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
      return { ok: false, reason: "当前歌曲无歌词" };
    }

    // 非强制模式下，已有逐字歌词（YRC/QRC）的歌曲跳过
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
      return { ok: false, reason: "无法识别当前歌曲 ID" };
    }

    const computeHashFn = parser?.computeLrcHash || fallbackComputeLrcHash;
    const lrcHash = computeHashFn(lyrics, isUnsynced);
    const payloadLines = extractPlainLineEntries(lyrics, isUnsynced, parser);
    if (payloadLines.length === 0) {
      return { ok: false, reason: "没有可对齐的有效歌词行" };
    }

    // 非强制模式：先尝试命中 v2 缓存（aligned 优先当前模型，回退其他模型，再回退 preAligned）
    if (!force && cache?.readSongCache) {
      const doc = await Promise.resolve(cache.readSongCache(songId));
      // 1. 尝试 aligned 分支
      let cachedRec = null;
      let cachedProfileId = targetProfileId;
      if (doc?.aligned && typeof doc.aligned === "object") {
        for (const pid of getProfileIdsOrdered(targetProfileId)) {
          const rec = doc.aligned[pid];
          if (
            rec &&
            rec.lrcHash === lrcHash &&
            rec.lines &&
            Object.keys(rec.lines).length > 0
          ) {
            cachedRec = rec;
            cachedProfileId = pid;
            break;
          }
        }
      }
      if (cachedRec) {
        const map = new Map();
        for (const k of Object.keys(cachedRec.lines)) {
          map.set(Number(k), cachedRec.lines[k]);
        }
        if (map.size > 0) {
          const looksIncomplete =
            !!cachedRec.partial ||
            (payloadLines.length >= 4 &&
              map.size < payloadLines.length - 1 &&
              map.size < Math.ceil(payloadLines.length * 0.85));
          activeSongId = songId;
          applyToSink(targetDetail, map, songId, cachedProfileId);
          if (!looksIncomplete || (isUnsynced && targetProfileId !== "nla_v3")) {
            preAligner.schedulePreAlignNext(3500);
            return { ok: true, fromCache: true, alignedCount: map.size, songId };
          }
          // 残缺缓存：先展示已对齐前半段，再继续补算尾段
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

          const curAudio = findBestCacheAudio(songId);
          if (curAudio && curAudio.size > Math.max(262144, activeSubmittedCacheSize + 262144)) {
            submitCurrentTrack("", curAudio.size);
          } else {
            waitForCacheAndSubmit(songId, true);
          }
          return { ok: true, fromCache: true, partial: true, alignedCount: map.size, songId };
        }
      }

      // 2. 尝试 preAligned 分支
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
          if (!preCached.partial || (isUnsynced && targetProfileId !== "nla_v3")) {
            activeSongId = songId;
            await saveAlignedCache(songId, preProfileId, lrcHash, preMap, {
              partial: !!preCached.partial,
              totalLines: payloadLines.length,
              audioSize: preCached.audioSize || 0,
              removePreAlign: true,
            });
            preAligner.schedulePreAlignNext(3500);
            return { ok: true, fromCache: true, preAligned: true, alignedCount: preMap.size, songId };
          }
          // 预对齐仅覆盖前缀：秒出前半段后转入缓存增长补全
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

    // 无时间轴实时盲对齐仅支持 NLA v3
    if (isUnsynced && targetProfileId !== "nla_v3") {
      stopPolling();
      stopCacheWait();
      restoreNativeProfileIfNeeded();
      activeGeneration = 0;
      preAligner.schedulePreAlignNext(3500);
      return { ok: false, reason: "无时间轴盲对齐仅支持 NLA v3 模型" };
    }

    // 检查 Native DLL 与目标模型就绪状态
    if (!nativeBridge?.checkNativeAvailable?.()) {
      return { ok: false, reason: "原生对齐模块未就绪" };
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
      const reason =
        targetProfileId === "nla_v3"
          ? "NLA v3 未就绪，已跳过逐字盲对齐"
          : "对齐模型未下载或未就绪";
      emitAlignState({ songId, state: "idle", hint: reason });
      return { ok: false, reason };
    }

    stopPolling();
    stopCacheWait();
    resolvePendingRun({ ok: false, reason: "superseded" });

    // 解析音频路径（区分永久本地音频与流式 .uc 缓存）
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
          resolvePendingRun({ ok: false, reason: "提交原生对齐任务失败" });
        }
        return;
      }

      const cachedAudio = findBestCacheAudio(songId);
      const cacheSize = cachedAudio ? cachedAudio.size : Number(resolved.cacheSize) || 0;
      if (cacheSize > 262144) {
        if (!submitCurrentTrack("", cacheSize)) {
          restoreNativeProfileIfNeeded();
          resolvePendingRun({ ok: false, reason: "提交原生对齐任务失败" });
        }
      } else {
        waitForCacheAndSubmit(songId, false);
      }
    });
  }

  function handleLyricsUpdated(evOrDetail) {
    const detail = evOrDetail?.detail || evOrDetail || (typeof window !== "undefined" ? window.currentLyrics : null);
    return runAlignForDetail(detail, { force: false });
  }

  async function realignCurrentTrack({ force = true, preferModel = "" } = {}) {
    const detail = typeof window !== "undefined" ? window.currentLyrics : null;
    return runAlignForDetail(detail, { force, preferModel });
  }

  return {
    handleLyricsUpdated,
    realignCurrentTrack,
    stopAll,
    preAlignNext: (delayMs = 3500) => preAligner.schedulePreAlignNext(delayMs),
  };
}
