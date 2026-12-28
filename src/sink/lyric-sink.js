// LyricSink 推送层：
// - line 模式（默认）：原地写入 window.currentLyrics.lyrics[i] + amend: true 派发 lyrics-updated / lbn-lyrics-updated
// - char 模式（完整预留）：40ms 节流合并后派发 lyricforge-patch 自定义事件，并在行完成时同步写入 currentLyrics
// - applyAlignedWords：合并对齐结果时必须保留最新的 translatedLyric / romanLyric
// - applyGeneratedLyrics：生成后标准化注入 window.currentLyrics（无时间轴时标注 lyrics[0].unsynced = true）
// - LBN 覆写防护：阻止第三方异步请求将已增强歌词覆盖回素版

import {
  buildDynamicLyricWords,
  computeLineMaxEndMs,
  isBlankOrInterludeLine,
  isLyricMetadata,
  parseLrcEntries,
  parsePlainLines,
} from "../core/lyric-parser.js";

export function createLyricSink({ getConfig, getPlayingSongId, onMutated } = {}) {
  const selfEmittedDetails = new WeakSet();
  const charPatchMap = new Map(); // key: `${lineIndex}:${field}` -> patch
  let charTimer = 0;
  let charSongId = "";
  let patchRev = 0;
  let disposed = false;

  function resolveCurrentSongId() {
    const fromGetter = typeof getPlayingSongId === "function" ? getPlayingSongId() : "";
    if (fromGetter && String(fromGetter) !== "0") return String(fromGetter);
    const cur = typeof window !== "undefined" ? window.currentLyrics : null;
    if (cur?.songId && String(cur.songId) !== "0") return String(cur.songId);
    const hashId = String(cur?.hash || "").split("-")[0];
    return hashId && hashId !== "0" ? hashId : "";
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

  function dispatchAmendEvents(cur) {
    if (!cur || typeof document === "undefined") return;
    cur.amend = true;
    selfEmittedDetails.add(cur);
    document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: cur }));

    const lbnDetail = {
      lyrics: cur.lyrics,
      unsynced: Boolean(cur.unsynced),
      amend: true,
    };
    selfEmittedDetails.add(lbnDetail);
    document.dispatchEvent(new CustomEvent("lbn-lyrics-updated", { detail: lbnDetail }));
  }

  function flushCharPatches(songIdOverride = "") {
    if (charTimer) {
      clearTimeout(charTimer);
      charTimer = 0;
    }
    if (charPatchMap.size === 0 || typeof document === "undefined") {
      charPatchMap.clear();
      return;
    }
    const targetSongId = String(songIdOverride || charSongId || resolveCurrentSongId() || "");
    const liveSongId =
      typeof getPlayingSongId === "function" ? String(getPlayingSongId() || "") : "";
    const patches = Array.from(charPatchMap.values());
    charPatchMap.clear();
    if (liveSongId && liveSongId !== "0" && targetSongId && liveSongId !== targetSongId) {
      charSongId = "";
      return;
    }
    document.dispatchEvent(
      new CustomEvent("lyricforge-patch", {
        detail: {
          songId: targetSongId,
          rev: ++patchRev,
          patches,
        },
      })
    );
  }

  function clearCharBuffer() {
    if (charTimer) {
      clearTimeout(charTimer);
      charTimer = 0;
    }
    charPatchMap.clear();
    charSongId = "";
  }

  function pushStreamDelta(delta, opts = {}) {
    if (disposed || !delta || typeof delta !== "object") return false;
    const cfg = typeof getConfig === "function" ? getConfig() : null;
    const granularity = opts.granularity || cfg?.translate?.streamGranularity || "line";
    const songId = String(delta.songId || resolveCurrentSongId() || "");

    if (delta.kind === "done") {
      if (granularity === "char") flushCharPatches(songId);
      if (typeof onMutated === "function") {
        onMutated({ type: "stream-done", songId, totalLines: delta.totalLines || 0 });
      }
      return true;
    }
    if (delta.kind === "error") {
      if (granularity === "char") flushCharPatches(songId);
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
    if (field !== "translatedLyric" && field !== "romanLyric") return false;

    if (granularity === "char") {
      const isFinal = delta.kind === "line";
      const text = isFinal ? String(delta.text ?? "") : String(delta.fullText ?? "");
      if (isFinal) {
        cur.lyrics[lineIdx][field] = text;
      }
      if (charSongId && charSongId !== songId) {
        clearCharBuffer();
      }
      charSongId = songId;
      charPatchMap.set(`${lineIdx}:${field}`, {
        index: lineIdx,
        field,
        text,
        final: isFinal,
      });
      if (!charTimer) {
        charTimer = setTimeout(() => {
          flushCharPatches(charSongId);
        }, 40);
      }
      return true;
    }

    // 默认 line 模式：忽略 char 增量，仅接收 line 完成事件并原地写入
    if (delta.kind !== "line") return false;
    cur.lyrics[lineIdx][field] = String(delta.text ?? "");
    dispatchAmendEvents(cur);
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

    let baseLyrics = Array.isArray(options.baseLyrics) ? options.baseLyrics : detail.lyrics;

    // 若调用方未提前做无时间轴插值，在此兜底处理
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

    // 关键：读取合并时最新的 window.currentLyrics?.lyrics 保留已写入的 translatedLyric / romanLyric
    const liveCur = typeof window !== "undefined" ? window.currentLyrics : null;
    const liveLyrics =
      liveCur &&
      Array.isArray(liveCur.lyrics) &&
      liveCur.lyrics.length === baseLyrics.length &&
      isSameSongLyrics(liveCur, songId)
        ? liveCur.lyrics
        : null;

    let changed = false;
    const nextLyrics = baseLyrics.map((line, idx) => {
      const mergedLine = Object.assign({}, line);
      if (wasUnsynced && mergedLine.unsynced) {
        delete mergedLine.unsynced;
      }
      if (liveLyrics && liveLyrics[idx]) {
        if (liveLyrics[idx].translatedLyric && !mergedLine.translatedLyric) {
          mergedLine.translatedLyric = liveLyrics[idx].translatedLyric;
        }
        if (liveLyrics[idx].romanLyric && !mergedLine.romanLyric) {
          mergedLine.romanLyric = liveLyrics[idx].romanLyric;
        }
        if (liveLyrics[idx].translatedLyric && line.translatedLyric !== liveLyrics[idx].translatedLyric) {
          mergedLine.translatedLyric = liveLyrics[idx].translatedLyric;
        }
        if (liveLyrics[idx].romanLyric && line.romanLyric !== liveLyrics[idx].romanLyric) {
          mergedLine.romanLyric = liveLyrics[idx].romanLyric;
        }
      }

      const words = alignedByIndex.get(idx);
      if (!words || !words.length) return mergedLine;

      const maxEndMs = computeLineMaxEndMs(baseLyrics, idx);
      const dynamicLyric = buildDynamicLyricWords(words, maxEndMs);
      if (!dynamicLyric.length) return mergedLine;

      changed = true;
      mergedLine.dynamicLyric = dynamicLyric;
      mergedLine.dynamicLyricTime = dynamicLyric[0].time;
      return mergedLine;
    });

    if (!changed) return false;

    const nextHash = `${songId}-lf${alignedByIndex.size}`;
    const updated = Object.assign({}, detail, {
      songId,
      hash: nextHash,
      lyrics: nextLyrics,
      unsynced: false,
      amend: !wasUnsynced,
    });

    selfEmittedDetails.add(updated);
    if (typeof window !== "undefined") {
      window.currentLyrics = updated;
    }
    if (typeof document !== "undefined") {
      document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: updated }));
      const lbnDetail = {
        lyrics: nextLyrics,
        unsynced: false,
        amend: !wasUnsynced,
      };
      selfEmittedDetails.add(lbnDetail);
      document.dispatchEvent(new CustomEvent("lbn-lyrics-updated", { detail: lbnDetail }));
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

  function applyGeneratedLyrics(songId, lrcText, plainLines = [], hasTimestamps = false) {
    if (disposed) return null;
    const sid = String(songId || resolveCurrentSongId() || "0");
    let lines = [];

    if (hasTimestamps && lrcText) {
      const entries = parseLrcEntries(lrcText);
      for (let i = 0; i < entries.length; i++) {
        const cur = entries[i];
        const next = entries[i + 1];
        const dur = next ? Math.max(0, next.time - cur.time) : 5000;
        lines.push({
          time: cur.time,
          duration: dur,
          originalLyric: cur.originalLyric,
        });
      }
    }

    const synced = lines.length > 0;
    if (!synced) {
      const rawLines =
        Array.isArray(plainLines) && plainLines.length > 0
          ? plainLines
          : parsePlainLines(lrcText || "");
      lines = rawLines.map((text, idx) => ({
        time: idx === 0 ? 0 : 999999999,
        duration: 0,
        originalLyric: String(text || "").trim(),
        unsynced: true,
      }));
    }

    if (lines.length === 0) return null;

    const updated = {
      songId: sid,
      hash: `${sid}-lfgen`,
      lyrics: lines,
      unsynced: !synced,
      amend: false,
    };

    selfEmittedDetails.add(updated);
    if (typeof window !== "undefined") {
      window.currentLyrics = updated;
    }
    if (typeof document !== "undefined") {
      document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: updated }));
      const lbnDetail = {
        lyrics: lines,
        unsynced: !synced,
        amend: false,
      };
      selfEmittedDetails.add(lbnDetail);
      document.dispatchEvent(new CustomEvent("lbn-lyrics-updated", { detail: lbnDetail }));
    }

    if (typeof onMutated === "function") {
      onMutated({ type: "generated", songId: sid, unsynced: !synced, lineCount: lines.length });
    }
    return updated;
  }

  function restoreCachedOverlay(detail, cacheDoc, options = {}) {
    if (disposed || !detail || !Array.isArray(detail.lyrics) || !cacheDoc) return false;
    const lyrics = detail.lyrics;
    let changed = false;

    const applyMap = (linesMap, field) => {
      if (!linesMap || typeof linesMap !== "object") return;
      for (let i = 0; i < lyrics.length; i++) {
        const line = lyrics[i];
        if (isBlankOrInterludeLine(line) || isLyricMetadata(line.originalLyric)) continue;
        if (line[field]) continue;
        const val = linesMap[String(i)];
        if (typeof val === "string" && val.trim()) {
          line[field] = val.trim();
          changed = true;
        }
      }
    };

    if (cacheDoc.translated?.lines) {
      applyMap(cacheDoc.translated.lines, "translatedLyric");
    }
    if (cacheDoc.romanized?.lines) {
      applyMap(cacheDoc.romanized.lines, "romanLyric");
    }

    if (!changed) return false;

    const songId = String(options.songId || detail.songId || String(detail.hash || "").split("-")[0] || "");
    if (songId && !detail.songId) detail.songId = songId;
    dispatchAmendEvents(detail);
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
      const lbnDetail = {
        lyrics: snapshot.lyrics,
        unsynced: Boolean(snapshot.unsynced),
        amend: true,
      };
      selfEmittedDetails.add(lbnDetail);
      document.dispatchEvent(new CustomEvent("lbn-lyrics-updated", { detail: lbnDetail }));
    }, 0);
  }

  function isSelfEmitted(detail) {
    return Boolean(detail && selfEmittedDetails.has(detail));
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
    applyGeneratedLyrics,
    restoreCachedOverlay,
    handleLbnLyricsUpdated,
    clearCharBuffer,
    isSelfEmitted,
    dispose,
  };
}
