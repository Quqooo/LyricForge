// LyricSink 推送层：
// - 正式接入 RNPN-Native 统一接口 window.RNPN.lyrics ({ snapshot, patch, replace, preview })
// - char 模式（逐字级流式增量）：仅在检测到 window.RNPN.lyrics 时启用，40ms 节流合并后调用 patch；
//   对于网易云原生与其他歌词显示插件（如 LyricBarNext），始终保持通用源替换与逐句级更新（仅在行定稿时派发）
// - line 模式（默认）：全宿主通用，每完成一句或一批对齐结果即刻原地增量更新
// - applyAlignedWords：合并对齐结果时必须保留最新的 translatedLyric / romanLyric，优先走局部行 dynamicLyric patch
// - streamGeneratedLyrics / applyGeneratedLyrics：支持云端听写、本地 ASR、LLM 润色全链路流式上屏与终态落定
// - LBN 覆写防护：阻止第三方异步请求将已增强歌词覆盖回素版

import {
  buildDynamicLyricWords,
  computeLineMaxEndMs,
  isBlankOrInterludeLine,
  isLyricMetadata,
  parseLrcEntries,
  parsePlainLines,
  reconcileBlankLinesAfterAlign,
} from "../core/lyric-parser.js";

const MAX_RNP_TEXT_LEN = 2048;
const MAX_RNP_TIME = 2147483647;

export function getRnpLyricsApi() {
  if (typeof window === "undefined") return null;
  const api = window.RNPN?.lyrics;
  if (
    api &&
    typeof api.snapshot === "function" &&
    typeof api.patch === "function" &&
    typeof api.replace === "function"
  ) {
    return api;
  }
  return null;
}

export function sanitizeRnpText(raw) {
  const s = String(raw ?? "")
    .replace(/[\r\n\t\0]+/g, " ")
    .trim();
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
  for (let i = 0; i < rows.length && out.length < 5000; i++) {
    const r = rows[i];
    if (!r || typeof r !== "object") continue;
    let time = clampRnpTime(r.time);
    if (!unsynced && time < lastTime) time = lastTime;
    lastTime = time;
    const nextRow = Object.assign({}, r, {
      time,
      originalLyric: sanitizeRnpText(r.originalLyric ?? ""),
    });
    if (nextRow.duration != null) {
      nextRow.duration = clampRnpTime(nextRow.duration);
    }
    if (nextRow.translatedLyric !== undefined) {
      nextRow.translatedLyric = sanitizeRnpText(nextRow.translatedLyric);
    }
    if (nextRow.romanLyric !== undefined) {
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

export function createLyricSink({ getConfig, getPlayingSongId, onMutated } = {}) {
  const selfEmittedDetails = new WeakSet();
  const charPatchMap = new Map(); // key: `${lineIndex}:${field}` -> { index, field, value, final }
  let charTimer = 0;
  let charSongId = "";
  let selfDispatchDepth = 0;
  let disposed = false;

  function resolveCurrentSongId() {
    const fromGetter = typeof getPlayingSongId === "function" ? getPlayingSongId() : "";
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
    const cfg = typeof getConfig === "function" ? getConfig() : null;
    const raw = cfg?.general?.streamGranularity || cfg?.translate?.streamGranularity || "line";
    return raw === "char" ? "char" : "line";
  }

  // 逐字级流式更新仅适配 RNPN-Native（window.RNPN.lyrics）；其余宿主自动保持逐句级更新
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
    const activeId = typeof getPlayingSongId === "function" ? String(getPlayingSongId() || "") : "";
    return Boolean(activeId && activeId === sid);
  }

  function dispatchLbnOnly(cur, amend = true) {
    if (!cur || !Array.isArray(cur.lyrics) || typeof document === "undefined") return;
    const lbnDetail = {
      lyrics: cur.lyrics,
      unsynced: Boolean(cur.unsynced),
      amend: Boolean(amend),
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
        edits,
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
        unsynced: Boolean(unsynced),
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
    const liveSongId =
      typeof getPlayingSongId === "function" ? String(getPlayingSongId() || "") : "";
    const items = Array.from(charPatchMap.values());
    charPatchMap.clear();

    if (liveSongId && liveSongId !== "0" && targetSongId && liveSongId !== targetSongId) {
      charSongId = "";
      return;
    }

    const rnpPatches = items.map((it) => ({
      index: it.index,
      field: it.field,
      value: it.value,
    }));
    const hasFinal = items.some((it) => it.final);

    const patchedViaRnp = tryRnpPatch(targetSongId, rnpPatches);
    if (patchedViaRnp) {
      // RNPN-Native 已收到 40ms 逐字增量补丁；其余歌词插件仅在行完成时接收逐句更新
      if (hasFinal && typeof window !== "undefined" && window.currentLyrics) {
        dispatchLbnOnly(window.currentLyrics, true);
      }
      return;
    }

    // 兜底：若 window.RNPN.lyrics 暂不可用或版本未同步，仅在包含完整行时触发通用逐句更新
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
      final: Boolean(isFinal || (prev && prev.final)),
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
      const text = sanitizeRnpText(isFinal ? delta.text : delta.fullText);
      enqueueCharPatch(songId, lineIdx, field, text, isFinal);
      if (isFinal && typeof onMutated === "function") {
        onMutated({ type: "stream-line", songId, lineIndex: lineIdx, field });
      }
      return true;
    }

    // 通用 line 模式（或非 RNPN-Native 宿主）：忽略 char 增量，仅接收 line 完成事件并立即推送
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
    const liveSongId =
      typeof getPlayingSongId === "function" ? String(getPlayingSongId() || "") : "";
    if (liveSongId && liveSongId !== "0" && songId && songId !== "0" && liveSongId !== songId) {
      return false;
    }
    const wasUnsynced =
      options.wasUnsynced !== undefined ? Boolean(options.wasUnsynced) : Boolean(detail.unsynced);
    const globalOffsetMs = Number(options.globalOffsetMs) || 0;

    // 先落定积压的逐字译文草稿，避免对齐更新丢弃最新译文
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
        const prevT = times[i - 1];
        if (next < times.length) {
          times[i] = Math.round(prevT + (times[next] - prevT) / (next - (i - 1)));
        } else {
          times[i] = prevT + 2000;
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
    const liveLyrics =
      sameLiveCur && liveCur.lyrics.length === baseLyrics.length
        ? liveCur.lyrics
        : null;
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

    // 保留所有空行：仅在对齐逐字结束时间占用下一句空行时自动缩减空行时长，全占用才移除
    const reconciled = reconcileBlankLinesAfterAlign(nextLyrics);
    const finalLyrics = reconciled.lyrics;

    // 1. 优先走 RNPN-Native 正式接口（仅逐字变化走局部 patch；无时间轴/全局纠偏/空行时间缩减或移除时走 replace）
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
        amend: !wasUnsynced && !reconciled.structuralChanged,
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
        hint: options.hint || "",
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
        const dur = next ? Math.max(0, next.time - cur.time) : 5000;
        const item = {
          time: cur.time,
          duration: dur,
          originalLyric: sanitizeRnpText(cur.originalLyric),
        };
        if (cur.isInterlude || !item.originalLyric) {
          item.isInterlude = true;
        }
        lines.push(item);
      }
    }

    const synced = lines.length > 0;
    if (!synced) {
      const rawLines =
        Array.isArray(plainLines) && plainLines.length > 0
          ? plainLines
          : parsePlainLines(lrcText || "");
      lines = rawLines
        .map((text, idx) => ({
          time: idx === 0 ? 0 : 999999999,
          duration: 0,
          originalLyric: sanitizeRnpText(text),
          unsynced: true,
        }))
        .filter((l) => Boolean(l.originalLyric));
    }
    return { lines, synced };
  }

  function commitGeneratedLines(songId, lines, synced, { isStreaming = false, isPartialTail = false } = {}) {
    if (disposed || !Array.isArray(lines) || lines.length === 0) return null;
    const sid = String(songId || resolveCurrentSongId() || "0");
    const liveSongId =
      typeof getPlayingSongId === "function" ? String(getPlayingSongId() || "") : "";
    if (isStreaming && liveSongId && liveSongId !== "0" && sid && sid !== "0" && liveSongId !== sid) {
      return null;
    }

    const cur = typeof window !== "undefined" ? window.currentLyrics : null;
    const sameCur = isSameSongLyrics(cur, sid);
    const hasRnp = Boolean(getRnpLyricsApi());

    // 非 RNPN-Native 宿主屏蔽半句逐字中间帧，仅在完整句或终态落定时更新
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

    // 首次无歌词曲目（window.RNPN.lyrics.snapshot() 为 null）或非 RNPN-Native 宿主：通用全量派发
    const updated = {
      songId: sid,
      hash: isStreaming ? `${sid}-lfgen-s${lines.length}` : `${sid}-lfgen`,
      lyrics: sanitizeRowsForRnp(lines, !synced),
      unsynced: !synced,
      amend: false,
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

  /**
   * 生成 / 本地 ASR / LLM 润色阶段的实时流式推送入口
   * - isPartialTail === true 时仅在 RNPN-Native + char 模式下触发逐字增量推送
   * - isPartialTail === false 时全宿主立即触发逐句推送
   */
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
      isPartialTail,
    });
  }

  function applyGeneratedLyrics(songId, lrcText, plainLines = [], hasTimestamps = false) {
    if (disposed) return null;
    flushCharPatches(songId);
    const { lines, synced } = buildGeneratedLineObjects(lrcText, plainLines, hasTimestamps);
    if (lines.length === 0) return null;
    return commitGeneratedLines(songId, lines, synced, {
      isStreaming: false,
      isPartialTail: false,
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
        amend: false,
      };
    }

    const cur = typeof window !== "undefined" ? window.currentLyrics : null;
    const sameCur = isSameSongLyrics(cur, sid);
    const updated = {
      songId: sid,
      hash: `${sid}-lfedit-${Date.now()}`,
      lyrics: cleanRows,
      unsynced: isUnsynced,
      amend: false,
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

  function handleLbnLyricsUpdated(ev) {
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

    const lostOverlay =
      (curHasKaraoke && !dHasKaraoke) ||
      (curHasTrans && !dHasTrans) ||
      (curHasRoman && !dHasRoman);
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
      if (disposed || (typeof window !== "undefined" && window.currentLyrics !== snapshot)) return;
      dispatchLbnOnly(snapshot, true);
    }, 0);
  }

  function isSelfEmitted(detail) {
    return Boolean(selfDispatchDepth > 0 || (detail && selfEmittedDetails.has(detail)));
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
    handleLbnLyricsUpdated,
    clearCharBuffer,
    isSelfEmitted,
    dispose,
  };
}
