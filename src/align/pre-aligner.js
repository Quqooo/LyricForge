// 队列下一首空闲预对齐与纯 LRC 预解析/匹配工具

export const META_LINE_RE =
  /^\s*(作词|作曲|编曲|词|曲|演唱|歌手|制作人|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|出品|发行|监制|统筹|企划|文案|封面|OP|SP|Lyricist|Composer|Arranger|Producer)\s*[:：]/i;

const TIME_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/**
 * 规范化歌词文本用于模糊匹配（去除空白并转小写）
 */
export function normLyricText(text) {
  return String(text || "").replace(/\s+/g, "").toLowerCase();
}

/**
 * 判断是否为空行或间奏行
 */
export function isBlankOrInterludeLine(line) {
  return !line || !!line.isInterlude || !(line.originalLyric || "").trim();
}

/**
 * 计算第 idx 句歌词允许的最大结束时间（ms）：
 * - 若与下一句非空歌词之间存在空白行/间奏行分隔，最多延展到下一句非空歌词开始时间
 * - 否则限制在本句结束时间与下一句开始时间的较小值以内
 */
export function computeLineMaxEndMs(lyrics, idx) {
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
    return Math.max(baseEnd || startMs + 5000, startMs + 5000);
  }

  if (line?.duration > 150) {
    const byDur = startMs + Math.round(line.duration);
    return nextNonEmptyTime > startMs ? Math.min(byDur, nextNonEmptyTime) : byDur;
  }
  if (nextNonEmptyTime > startMs) return nextNonEmptyTime;
  return startMs + 5000;
}

/**
 * 将标准 LRC 文本解析为预对齐所需的条目列表
 * @param {string} lrcText
 * @returns {Array<{index: number, startMs: number, endMs: number, text: string}>}
 */
export function parseSimpleLrcForPreAlign(lrcText) {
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
      const ms =
        fracStr.length === 1
          ? parseInt(fracStr, 10) * 100
          : fracStr.length === 2
          ? parseInt(fracStr, 10) * 10
          : parseInt(fracStr.slice(0, 3), 10);
      times.push(min * 60000 + sec * 1000 + ms);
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
    if (!line.originalLyric || META_LINE_RE.test(line.originalLyric)) continue;
    const startMs = Math.max(0, Math.round(line.time));
    let endMs = computeLineMaxEndMs(rawEntries, i);
    if (endMs - startMs > 15000) endMs = startMs + 15000;
    if (endMs - startMs >= 200) {
      payload.push({ index: i, startMs, endMs, text: line.originalLyric });
    }
  }
  return payload;
}

/**
 * 将预对齐条目匹配回当前歌词行列表（文本精确匹配 + 时间差 <= 350ms）
 * @param {Array<{t: number, text: string, words: Array}>} items
 * @param {Array<{time?: number, originalLyric?: string, isInterlude?: boolean}>} lyrics
 * @returns {Map<number, Array>}
 */
export function matchPreAlignItemsToLyrics(items, lyrics) {
  const map = new Map();
  if (!Array.isArray(items) || !Array.isArray(lyrics)) return map;
  const used = new Set();
  for (let i = 0; i < lyrics.length; i++) {
    const line = lyrics[i];
    if (isBlankOrInterludeLine(line)) continue;
    const targetNorm = normLyricText(line.originalLyric);
    if (!targetNorm) continue;
    const targetTime = Math.round(line.time || 0);
    let bestIdx = -1;
    let bestDiff = 351;
    for (let j = 0; j < items.length; j++) {
      if (used.has(j)) continue;
      if (normLyricText(items[j]?.text) !== targetNorm) continue;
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

/**
 * 从网易云 Store 获取下一首待预对齐候选歌曲
 */
export function getNextTrackCandidate({ nativeBridge, findBestCacheAudio } = {}) {
  try {
    const st = nativeBridge?.getNcmStore?.()?.getState?.();
    if (!st) return null;
    const mode = st.playing?.playingMode || "";
    if (mode === "playOne") return null;

    const curId = String(
      st.playing?.resourceTrackId ||
        st.playing?.curTrack?.id ||
        nativeBridge?.getPlayingSongId?.() ||
        ""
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

    const cachedAudio =
      typeof findBestCacheAudio === "function" ? findBestCacheAudio(nextSongId) : null;
    if (cachedAudio && cachedAudio.size > 262144) {
      return { songId: nextSongId, audioPath: "", cacheSize: cachedAudio.size };
    }
    return {
      songId: nextSongId,
      audioPath: "",
      cacheSize: cachedAudio ? cachedAudio.size : 0,
      notReadyYet: true,
    };
  } catch {
    return null;
  }
}

/**
 * 创建空闲预对齐管理器
 */
export function createPreAligner({
  getConfig,
  nativeBridge,
  cache,
  getNcmAudioCacheDir,
  findBestCacheAudio,
  isMainBusy,
  getActiveSongId,
}) {
  let preAlignTimer = 0;
  let preAlignPollTimer = 0;
  let preAlignState = null;
  let preAlignLastDone = { key: "", audioSize: 0 };
  const preAlignSkippedSongs = new Set();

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
    const cfg = getConfig?.();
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
      const domain = (typeof window !== "undefined" && window?.APP_CONF?.domain) || "https://music.163.com";
      const url = `${domain}/api/song/lyric/v1?tv=0&lv=0&rv=0&kv=0&yv=0&ytv=0&yrv=0&cp=false&id=${encodeURIComponent(songId)}`;
      const fetchFn =
        nativeBridge?.rawFetch ||
        (typeof window !== "undefined" && typeof window.fetch === "function"
          ? window.fetch.bind(window)
          : null);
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
      const lrcStr = typeof data?.lrc === "string" ? data.lrc : (data?.lrc?.lyric || "");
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
        savedAt: Date.now(),
      };
      return doc;
    });
  }

  async function runPreAlignNext(attempt = 0) {
    const cfg = getConfig?.();
    if (!cfg?.align?.enabled || cfg?.align?.preAlignNext === false) return;
    if (isMainBusy?.() || preAlignPollTimer) return;
    if (!nativeBridge?.checkNativeAvailable?.()) return;

    const st = nativeBridge.nativeCallJson("lyricforge.status");
    if (!st || !st.modelReady || st.busy) return;

    const cand = getNextTrackCandidate({ nativeBridge, findBestCacheAudio });
    if (!cand) return;

    const profileId = cfg.align.modelType || "nla_v3";
    if (preAlignSkippedSongs.has(cand.songId)) return;

    // 读取 v2 缓存：若已有有效对齐分支，则无需重复预对齐
    const doc = cache?.readSongCache
      ? await Promise.resolve(cache.readSongCache(cand.songId))
      : null;
    if (doc?.aligned && typeof doc.aligned === "object") {
      const hasAnyAligned = Object.values(doc.aligned).some(
        (rec) =>
          rec &&
          rec.lines &&
          Object.keys(rec.lines).length > 0 &&
          (!rec.partial || (cand.cacheSize > 0 && (rec.audioSize || 0) >= cand.cacheSize - 131072))
      );
      if (hasAnyAligned) return;
    }

    // 网易云通常在当前曲播到中段后才预缓存下一首，未就绪时延迟重试
    if (cand.notReadyYet) {
      if (attempt < 2) schedulePreAlignNext(18000, attempt + 1);
      return;
    }

    const doneKey = `${cand.songId}:${profileId}`;
    if (
      preAlignLastDone.key === doneKey &&
      preAlignLastDone.audioSize >= cand.cacheSize &&
      cand.cacheSize > 0
    ) {
      return;
    }

    const existingPre = doc?.preAligned?.[profileId];
    if (
      existingPre &&
      Array.isArray(existingPre.items) &&
      existingPre.items.length > 0 &&
      (!existingPre.partial || (cand.cacheSize > 0 && existingPre.audioSize >= cand.cacheSize - 131072))
    ) {
      return;
    }

    const expectedActiveSong = getActiveSongId?.() || "";
    let payloadLines = await fetchSimpleLrcForPreAlign(cand.songId);
    // 若官方无歌词但本地存在生成歌词且带时间戳，也可作为预对齐目标
    if ((!payloadLines || !payloadLines.length) && doc?.generated?.lrc && doc.generated.hasTimestamps) {
      payloadLines = parseSimpleLrcForPreAlign(doc.generated.lrc);
    }
    if (!payloadLines || !payloadLines.length) return;

    // 异步拉词期间若已切歌或主任务启动，立即放弃
    if ((getActiveSongId?.() || "") !== expectedActiveSong || isMainBusy?.() || preAlignPollTimer) {
      return;
    }
    const st2 = nativeBridge.nativeCallJson("lyricforge.status");
    if (!st2 || !st2.modelReady || st2.busy) return;

    const ncmCacheDir = getNcmAudioCacheDir?.() || "";
    const submitRes = nativeBridge.nativeCallJson("lyricforge.submit", [
      JSON.stringify({
        songId: cand.songId,
        audioPath: cand.audioPath,
        cacheDir: ncmCacheDir,
        playheadIdx: 0,
        useVocalSep: Boolean(getConfig?.()?.align?.useVocalSep),
        lines: payloadLines,
      }),
    ]);
    if (!submitRes || !submitRes.ok || !submitRes.generation) return;

    preAlignState = {
      songId: cand.songId,
      profileId,
      gen: submitRes.generation,
      audioPath: cand.audioPath,
      audioSize: cand.cacheSize,
      payloadLines,
      alignedMap: new Map(),
      fallbackCount: 0,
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
          audioSize: doneState.audioSize,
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
          ).catch(() => {});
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
    },
  };
}
