// 歌词手动编辑器编解码、音频元数据 LRC 导出与语法高亮分词器（兼容 Chrome 91）

import {
  META_LINE_RE,
  isBlankOrInterludeLine,
  isLyricMetadata,
} from "./lyric-parser.js";

const LRC_HEADER_TAG_RE =
  /^\[(ar|al|ti|au|length|by|offset|re|tool|ve|la|id|kana):[^\]]*\]$/i;
const TIME_TOKEN_RE = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/;
const SUSPECT_TIME_RE = /^\[(\d{1,3}:[^\]]*)\]/;
const TRANS_TAG_RE = /^\[(译|tr|t)\](?:\s)?/i;
const ROMAN_TAG_RE = /^\[(音|ro|r)\](?:\s)?/i;

export function formatEditorTimestamp(ms, { centiseconds = false } = {}) {
  const safe = Math.max(0, Math.round(Number(ms) || 0));
  const min = String(Math.floor(safe / 60000)).padStart(2, "0");
  const sec = String(Math.floor((safe % 60000) / 1000)).padStart(2, "0");
  if (centiseconds) {
    const cs = Math.floor((safe % 1000) / 10);
    return `[${min}:${sec}.${String(cs).padStart(2, "0")}]`;
  }
  const milli = String(safe % 1000).padStart(3, "0");
  return `[${min}:${sec}.${milli}]`;
}

function parseTimestampMatch(minStr, secStr, fracStr) {
  const min = parseInt(minStr, 10);
  const sec = parseInt(secStr, 10);
  if (!Number.isFinite(min) || !Number.isFinite(sec) || sec >= 60) {
    return -1;
  }
  const frac = fracStr || "0";
  const ms =
    frac.length === 1
      ? parseInt(frac, 10) * 100
      : frac.length === 2
      ? parseInt(frac, 10) * 10
      : parseInt(frac.slice(0, 3), 10);
  if (!Number.isFinite(ms)) return -1;
  return min * 60000 + sec * 1000 + ms;
}

/**
 * 导出用于写入本地音频文件元数据的逐句 LRC 文本（完整保留空行/间奏时间轴，不包含音译）
 * - 有时间轴：标准 [mm:ss.xx] 逐句 LRC；空行保留 [mm:ss.xx]；若含译文则以同时间戳紧随其后
 * - 无时间轴：纯文本逐行输出（保留空行）
 */
export function formatLyricsForAudioTag(lyrics, unsynced = false) {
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

/**
 * 将当前显示的歌词数组序列化为编辑器可编辑文本（完整保留逐句时间戳、空行与译文，不包含音译）
 * - 有时间轴：采用标准同时间戳双行 LRC（无需 [译] 前缀，同时间戳第二行自动识别并染色为译文；空行保留 [mm:ss.xxx]）
 * - 无时间轴：译文保留 [译] 标记以区分原文与译文
 */
export function serializeLyricsForEditor(lyrics, unsynced = false) {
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
      if (trans) out.push(`[译] ${trans}`);
    } else {
      const ts = formatEditorTimestamp(line.time, { centiseconds: false });
      out.push(`${ts}${orig}`);
      if (trans) out.push(`${ts}${trans}`);
    }
  }
  return out.join("\n");
}

/**
 * 解析编辑器文本为标准歌词结构、缓存映射与告警信息
 */
export function parseEditedLyrics(rawText) {
  const text = String(rawText ?? "");
  const rawLines = text.split(/\r?\n/);

  const origEntries = [];
  const transEntries = [];
  const romanEntries = [];
  const warnings = [];
  const seenOrigTimeCounts = new Map();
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
          message: `第 ${lineNum} 行时间戳秒数超出范围：${tm[0]}`,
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
          message: `第 ${lineNum} 行时间戳格式无效：${sm[0]}`,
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
      // 带时间戳的空行（间奏/段落结束标记）完整保留，不再过滤
      if (role === "orig" && times.length > 0) {
        hasAnyTimestamp = true;
        for (let t = 0; t < times.length; t++) {
          lastOrigOrder = origEntries.length;
          origEntries.push({
            order: lastOrigOrder,
            time: times[t],
            hasTime: true,
            originalLyric: "",
            isInterlude: true,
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
            // 同时间戳第二行自动识别为译文（标准双语 LRC）
            seenOrigTimeCounts.set(tsVal, 2);
            transEntries.push({
              time: tsVal,
              hasTime: true,
              prevOrigOrder: lastOrigOrder,
              text: rest,
              lineNumber: lineNum,
            });
          } else {
            seenOrigTimeCounts.set(tsVal, seenCount + 1);
            lastOrigOrder = origEntries.length;
            origEntries.push({
              order: lastOrigOrder,
              time: tsVal,
              hasTime: true,
              originalLyric: rest,
            });
          }
        }
      } else {
        lastOrigOrder = origEntries.length;
        origEntries.push({
          order: lastOrigOrder,
          time: null,
          hasTime: false,
          originalLyric: rest,
        });
        if (!hasBadTime && hasAnyTimestamp) {
          warnings.push({
            lineNumber: lineNum,
            message: `第 ${lineNum} 行缺少时间戳，将按上下文顺序归位`,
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
            lineNumber: lineNum,
          });
        }
      } else {
        transEntries.push({
          time: null,
          hasTime: false,
          prevOrigOrder: lastOrigOrder,
          text: rest,
          lineNumber: lineNum,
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
            lineNumber: lineNum,
          });
        }
      } else {
        romanEntries.push({
          time: null,
          hasTime: false,
          prevOrigOrder: lastOrigOrder,
          text: rest,
          lineNumber: lineNum,
        });
      }
    }
  }

  const unsynced = !hasAnyTimestamp;
  const lines = [];
  const origOrderToLineIdx = new Map();

  if (unsynced) {
    for (let i = 0; i < origEntries.length; i++) {
      const e = origEntries[i];
      origOrderToLineIdx.set(e.order, i);
      lines.push({
        time: i === 0 ? 0 : 999999999,
        duration: 0,
        originalLyric: e.originalLyric,
        unsynced: true,
      });
    }
  } else {
    // 补全有时间轴稿件中个别漏写时间戳的原词行（沿用上一行时间戳）
    let prevT = 0;
    const normalized = origEntries.map((e) => {
      const t = e.hasTime ? e.time : prevT;
      prevT = t;
      return {
        order: e.order,
        time: t,
        originalLyric: e.originalLyric,
        isInterlude: Boolean(e.isInterlude || !e.originalLyric),
      };
    });
    normalized.sort((a, b) => (a.time !== b.time ? a.time - b.time : a.order - b.order));

    for (let i = 0; i < normalized.length; i++) {
      const cur = normalized[i];
      const next = normalized[i + 1];
      const dur = next ? Math.max(0, next.time - cur.time) : cur.isInterlude ? 0 : 5000;
      origOrderToLineIdx.set(cur.order, i);
      const item = {
        time: cur.time,
        duration: dur,
        originalLyric: cur.originalLyric,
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
          message: `第 ${item.lineNumber} 行未找到对应的原词行`,
        });
        continue;
      }

      let targetIdx = -1;
      if (!unsynced && item.hasTime) {
        // 1. 优先精确/近似匹配（<= 50ms），优先未填充且与前序原词距离最近的行
        let bestExact = -1;
        let bestExactDiff = 51;
        let bestExactOrderDist = Infinity;
        const preferredIdx = origOrderToLineIdx.has(item.prevOrigOrder)
          ? origOrderToLineIdx.get(item.prevOrigOrder)
          : -1;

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
              if (diff < bestExactDiff || (diff === bestExactDiff && orderDist < bestExactOrderDist)) {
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
          // 2. 若无精确时间戳匹配（如修改了原词或译文时间轴），吸附到时间最近的原词行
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
          message: `第 ${item.lineNumber} 行缺少对应的原词行`,
        });
        continue;
      }

      if (targetIdx >= 0 && targetIdx < lines.length) {
        lines[targetIdx][fieldName] = lines[targetIdx][fieldName]
          ? `${lines[targetIdx][fieldName]} / ${item.text}`
          : item.text;
        map[String(targetIdx)] = lines[targetIdx][fieldName];
      }
    }
    return map;
  }

  const translatedLines = attachSecondary(transEntries, "translatedLyric");
  const romanizedLines = attachSecondary(romanEntries, "romanLyric");

  const plainLines = lines.filter((l) => !l.isInterlude && l.originalLyric).map((l) => l.originalLyric);
  const blankCount = lines.filter((l) => l.isInterlude || !l.originalLyric).length;
  const syncedLrc = unsynced
    ? plainLines.join("\n")
    : lines.map((l) => `${formatEditorTimestamp(l.time)}${l.originalLyric || ""}`).join("\n");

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
      unsynced,
    },
  };
}

/**
 * 单行语法高亮分词（用于透明 textarea + 高亮 pre 叠层渲染）
 * @param {string} line
 * @param {{ roleHint?: "" | "trans" | "roman" }} [opts]
 */
export function tokenizeLyricLineForHighlight(line, { roleHint = "" } = {}) {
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

/**
 * 整篇文档感知的语法高亮分词（自动将同时间戳第二行识别为译文并染色）
 */
export function tokenizeDocumentForHighlight(rawText) {
  const lines = String(rawText ?? "").split("\n");
  const seenTimeCounts = new Map();
  const out = new Array(lines.length);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    let roleHint = "";

    if (
      trimmed &&
      !trimmed.startsWith("#") &&
      !trimmed.startsWith("//") &&
      !LRC_HEADER_TAG_RE.test(trimmed)
    ) {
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
