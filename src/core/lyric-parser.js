// LRC/YRC 解析、合成、哈希与正向外语歌词判定

export const META_LINE_RE =
  /^\s*(作词|作曲|编曲|词|曲|演唱|歌手|制作人|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|出品|发行|监制|统筹|企划|文案|封面|OP|SP|Lyricist|Composer|Arranger|Producer)\s*[:：]/i;

const META_TIME_RE = /^\[(?:\d+:)?\d+(?:[.:]\d+)?-\d+\]/;
const LRC_TAG_RE = /^(?:\[(?:ar|al|ti|au|length|by|offset|re|tool|ve|la|id|kana):[^\]]*\]\s*)+$/i;
const CJK_CHAR_RE = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u309F\u30A0-\u30FF]/;
const LEADING_PUNCT_RE =
  /^([.,!?;:，。！？；：、…—–~～·•"“”()（）\[\]【】{}《》〈〉「」『』]+)(.*)$/s;
const TRAILING_PUNCT_RE =
  /^(.*?)([.,!?;:，。！？；：、…—–~～·•"“”()（）\[\]【】{}《》〈〉「」『』]+)(\s*)$/s;

export function hashString(str) {
  const s = String(str || "");
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function computeLrcHash(lyrics, isUnsynced = false) {
  if (!Array.isArray(lyrics)) return hashString("");
  const lrcSig = lyrics
    .map((l) => `${isUnsynced ? "U" : l?.time ?? 0}:${l?.originalLyric || ""}`)
    .join("\n");
  return hashString(lrcSig);
}

export function isLyricMetadata(text) {
  const line = String(text || "")
    .trim()
    .replace(/^(?:\[[\d:.]+\]\s*)+/, "");
  if (!line) return false;
  if (META_TIME_RE.test(line) || LRC_TAG_RE.test(line) || META_LINE_RE.test(line)) return true;
  if (!line.startsWith("{") || !line.endsWith("}")) return false;
  try {
    const record = JSON.parse(line);
    return (
      Number.isFinite(record.t) &&
      Array.isArray(record.c) &&
      record.c.every((part) => typeof part?.tx === "string")
    );
  } catch {
    return false;
  }
}

export function isBlankOrInterludeLine(line) {
  return !line || Boolean(line.isInterlude) || !String(line.originalLyric || "").trim();
}

export function normLyricText(t) {
  return String(t || "").replace(/\s+/g, "").toLowerCase();
}

export function parseLrcEntries(lrcText) {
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
      const ms =
        fracStr.length === 1
          ? parseInt(fracStr, 10) * 100
          : fracStr.length === 2
          ? parseInt(fracStr, 10) * 10
          : parseInt(fracStr.slice(0, 3), 10);
      times.push(min * 60000 + sec * 1000 + ms);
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

export function parsePlainLines(text) {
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

const PURE_MUSIC_TEXT_RE = /^纯音乐[，,\s]*请欣赏[!！。.]?$/;

export function isPureMusicLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return true;
  let validCount = 0;
  let pureMarker = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const text = String(line?.originalLyric ?? line?.lyric ?? "").trim();
    if (!text || isLyricMetadata(text)) continue;
    if (PURE_MUSIC_TEXT_RE.test(text) || Number(line?.time) === 5940000) {
      pureMarker = true;
      continue;
    }
    validCount++;
  }
  return validCount === 0 && (pureMarker || lines.length > 0);
}

export function parsePureMusic(dataOrText) {
  if (typeof dataOrText === "string") {
    const entries = parseLrcEntries(dataOrText);
    if (entries.length > 0) return isPureMusicLines(entries);
    const plain = parsePlainLines(dataOrText).map((t) => ({ time: 0, originalLyric: t }));
    return plain.length > 0 && isPureMusicLines(plain);
  }
  return isPureMusicPayload(dataOrText);
}

export function isPureMusicPayload(data) {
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
      if (PURE_MUSIC_TEXT_RE.test(t) || entries[i].time === 5940000) {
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

export function isNoLyricsPayload(data) {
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

function makeDynamicWord(text, time, duration) {
  const item = { time, duration, flag: 0, word: text };
  if (CJK_CHAR_RE.test(text)) item.isCJK = true;
  if (/\s$/.test(text)) item.endsWithSpace = true;
  return item;
}

export function buildDynamicLyricWords(words, maxEndMs) {
  const out = [];
  let nonPunctCount = 0;
  let clampedZeroCount = 0;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w) continue;
    const raw = String(w.w !== undefined ? w.w : w.word ?? "");
    if (!raw) continue;
    const origStart = Number(w.t !== undefined ? w.t : w.time ?? 0);
    let start = origStart;
    let dur = Math.max(0, Number(w.d !== undefined ? w.d : w.duration ?? 0));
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

export function alignedRecordToItems(alignedRec) {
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
      words,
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

/**
 * 在保留所有空行/间奏行的前提下，按对齐后的逐字结束时间动态调和后续空行：
 * - 未占用空行时间：完整保留原空行
 * - 部分占用空行时间：将空行起始时间后移至上一句逐字结束时间并缩减其持续时长
 * - 完全占用空行时间：移除该空行
 */
export function reconcileBlankLinesAfterAlign(lyrics) {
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

    // 收集紧跟在当前有词行之后的连续空行
    let k = i + 1;
    while (k < lyrics.length && isBlankOrInterludeLine(lyrics[k])) {
      k++;
    }

    if (k === i + 1 || alignedEnd < 0) {
      out.push(cur);
      i++;
      continue;
    }

    const nextNonBlankStart =
      k < lyrics.length ? Math.max(0, Math.round(Number(lyrics[k].time) || 0)) : -1;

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
        // 空行时间被完全占用，移除该空行
        structuralChanged = true;
      } else {
        // 空行时间被部分占用，后移起点并缩减持续时长
        const shrunk = Object.assign({}, b, { time: alignedEnd });
        if (bEnd >= 0) {
          shrunk.duration = Math.max(0, bEnd - alignedEnd);
        }
        keptBlanks.push(shrunk);
        timeAdjusted = true;
      }
    }

    // 同步延长当前有词行的 duration 覆盖至逐字结束（不超过下一句起点）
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
    structuralChanged,
  };
}

export function synthesizeYrcFromLrc(lrcText, cachedItemsOrRecord) {
  const entries = parseLrcEntries(lrcText);
  const cachedItems = Array.isArray(cachedItemsOrRecord)
    ? cachedItemsOrRecord
    : alignedRecordToItems(cachedItemsOrRecord);
  if (!entries.length || !cachedItems.length) return "";

  const used = new Set();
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
        isInterlude: true,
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
          dynamicLyric: dynWords,
        });
        continue;
      }
    }

    const fallbackDur = Math.max(200, maxEndMs - startMs);
    builtLines.push({
      time: startMs,
      duration: fallbackDur,
      originalLyric: line.originalLyric,
      fallbackSingle: true,
    });
  }

  if (matchedCount === 0) return "";
  if (
    eligibleCount >= 4 &&
    matchedCount < eligibleCount - 1 &&
    matchedCount < Math.ceil(eligibleCount * 0.85)
  ) {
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
  const min = String(Math.floor(safe / 60000)).padStart(2, "0");
  const sec = String(Math.floor((safe % 60000) / 1000)).padStart(2, "0");
  const milli = String(safe % 1000).padStart(3, "0");
  return `[${min}:${sec}.${milli}]`;
}

// 模拟 RNPN-Native processLyric 规范化行序（用于对齐 runtime 行下标与原始 LRC 行下标）
function normalizeEntriesLikeRnpn(entries) {
  const result = [];
  let isSpace = false;
  for (let i = 0; i < entries.length; i++) {
    const cur = entries[i];
    if (!cur.originalLyric || !cur.originalLyric.trim()) {
      const next = entries[i + 1];
      if (next && next.time - cur.time > 5000 && !isSpace) {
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
  if (result.length && result[0].time > 5000) {
    result.unshift({ time: 500, originalLyric: "", isInterlude: true });
  }
  return result;
}

export function synthesizeLrcFromLines(lrcText, linesMapOrRecord) {
  const entries = parseLrcEntries(lrcText);
  if (!entries.length) return "";

  const isRecordWrapper =
    linesMapOrRecord &&
    typeof linesMapOrRecord === "object" &&
    !(linesMapOrRecord instanceof Map) &&
    !Array.isArray(linesMapOrRecord) &&
    linesMapOrRecord.lines &&
    typeof linesMapOrRecord.lines === "object";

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
  } else if (
    processed.length !== entries.length &&
    processed[0] &&
    !processed[0].originalLyric &&
    !getMappedText(0) &&
    getMappedText(1)
  ) {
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

// ── 正向外语歌词判定（§4.4）─────────────────────────────────────────────────
const STRIP_BRACKET_RE = /\([^)]*\)|（[^）]*）|\[[^\]]*\]|【[^】]*】/g;
const KANA_RE = /[\u3040-\u309F\u30A0-\u30FF]/g;
const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g;
const OTHER_FOREIGN_SCRIPT_RE =
  /[\u0400-\u04FF\u0E00-\u0E7F\u0600-\u06FF\u0900-\u097F\u0370-\u03FF]/g;
const HANZI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/g;
const LATIN_CHAR_RE = /[A-Za-z\u00C0-\u024F]/g;
const ENGLISH_WORD_RE = /[A-Za-z\u00C0-\u024F]{2,}/g;

export function isForeignLine(text) {
  const cleaned = String(text || "").replace(STRIP_BRACKET_RE, " ").trim();
  if (!cleaned) return false;

  const kanaMatches = (cleaned.match(KANA_RE) || []).filter((ch) => ch !== "ー");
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

export function detectForeignLyrics(lines, { threshold = 2 } = {}) {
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
    eligibleLineCount,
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

export function hasOfficialTranslation(lines) {
  return countFieldLyrics(lines, "translatedLyric");
}

export function hasOfficialRomanization(lines) {
  return countFieldLyrics(lines, "romanLyric");
}
