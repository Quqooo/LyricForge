import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

import { createLyricSink } from "../src/sink/lyric-sink.js";
import { createGenerator } from "../src/llm/generator.js";
import { createAlignController } from "../src/align/index.js";
import * as parser from "../src/core/lyric-parser.js";

function installMockRnpLyrics(getSongId) {
  let rev = 1;
  const patchCalls = [];
  const replaceCalls = [];

  const api = {
    version() {
      const sid = String(getSongId() || "");
      const cur = globalThis.currentLyrics;
      if (!sid || !cur || !Array.isArray(cur.lyrics)) return null;
      if (String(cur.songId || "") !== sid && !String(cur.hash || "").startsWith(`${sid}-`)) {
        return null;
      }
      return { songId: sid, revision: rev };
    },
    patch(req) {
      const v = api.version();
      if (!v || req.songId !== v.songId || req.revision !== v.revision) return false;
      const rows = globalThis.currentLyrics.lyrics.slice();
      for (const p of req.patches) {
        if (!rows[p.index]) return false;
        rows[p.index] = Object.assign({}, rows[p.index], { [p.field]: p.value });
      }
      patchCalls.push(req);
      rev++;
      const next = Object.assign({}, globalThis.currentLyrics, {
        songId: v.songId,
        hash: `${v.songId}-rnp${rev}`,
        lyrics: rows,
        amend: true,
      });
      globalThis.currentLyrics = next;
      globalThis.document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: next }));
      return true;
    },
    replace(req) {
      const v = api.version();
      if (!v || req.songId !== v.songId || req.revision !== v.revision) return false;
      replaceCalls.push(req);
      rev++;
      const next = Object.assign({}, globalThis.currentLyrics, {
        songId: v.songId,
        hash: `${v.songId}-rnp${rev}`,
        lyrics: req.lyrics.map((r) => Object.assign({}, r, { unsynced: Boolean(req.unsynced) })),
        unsynced: Boolean(req.unsynced),
        amend: false,
      });
      globalThis.currentLyrics = next;
      globalThis.document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: next }));
      return true;
    },
  };

  globalThis.rnpLyrics = api;
  return { patchCalls, replaceCalls };
}

describe("RNPN-Native official window.rnpLyrics streaming & multi-host degradation", () => {
  let prevWin;
  let prevDoc;
  let prevCur;
  let prevRnp;
  let docTarget;

  beforeEach(() => {
    prevWin = globalThis.window;
    prevDoc = globalThis.document;
    prevCur = globalThis.currentLyrics;
    prevRnp = globalThis.rnpLyrics;
    docTarget = new EventTarget();
    globalThis.document = {
      dispatchEvent: (ev) => docTarget.dispatchEvent(ev),
      addEventListener: (t, fn, o) => docTarget.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => docTarget.removeEventListener(t, fn, o),
    };
    globalThis.window = globalThis;
    globalThis.currentLyrics = null;
    delete globalThis.rnpLyrics;
  });

  afterEach(() => {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.currentLyrics = prevCur;
    if (prevRnp === undefined) delete globalThis.rnpLyrics;
    else globalThis.rnpLyrics = prevRnp;
  });

  it("downgrades char mode to line-level updates when RNPN-Native (window.rnpLyrics) is absent", async () => {
    const lyricsEvents = [];
    const lbnEvents = [];
    globalThis.document.addEventListener("lyrics-updated", (e) => lyricsEvents.push(e.detail));
    globalThis.document.addEventListener("lbn-lyrics-updated", (e) => lbnEvents.push(e.detail));

    globalThis.currentLyrics = {
      songId: "501",
      hash: "501-orig",
      unsynced: false,
      lyrics: [{ time: 1000, originalLyric: "Hello" }],
    };

    const sink = createLyricSink({
      getConfig: () => ({ general: { streamGranularity: "char" } }),
      getPlayingSongId: () => "501",
    });

    // Partial char deltas must be ignored on non-RNPN hosts
    const pushedChar = sink.pushStreamDelta({
      kind: "char",
      songId: "501",
      lineIndex: 0,
      field: "translatedLyric",
      append: "你",
      fullText: "你",
    });
    assert.equal(pushedChar, false);
    await delay(60);
    assert.equal(lyricsEvents.length, 0);
    assert.equal(lbnEvents.length, 0);

    // Line completion immediately triggers universal line-level update
    const pushedLine = sink.pushStreamDelta({
      kind: "line",
      songId: "501",
      lineIndex: 0,
      field: "translatedLyric",
      text: "你好\t世界",
    });
    assert.equal(pushedLine, true);
    assert.equal(globalThis.currentLyrics.lyrics[0].translatedLyric, "你好 世界");
    assert.equal(lyricsEvents.length, 1);
    assert.equal(lbnEvents.length, 1);

    sink.dispose();
  });

  it("marks synchronous lyrics-updated fired inside window.rnpLyrics.patch as self-emitted", () => {
    const { patchCalls } = installMockRnpLyrics(() => "502");
    globalThis.currentLyrics = {
      songId: "502",
      hash: "502-orig",
      unsynced: false,
      lyrics: [{ time: 1000, originalLyric: "Line 0" }],
    };

    const sink = createLyricSink({
      getConfig: () => ({ general: { streamGranularity: "line" } }),
      getPlayingSongId: () => "502",
    });

    let sawExternal = false;
    globalThis.document.addEventListener("lyrics-updated", (e) => {
      if (!sink.isSelfEmitted(e.detail)) sawExternal = true;
    });

    sink.pushStreamDelta({
      kind: "line",
      songId: "502",
      lineIndex: 0,
      field: "translatedLyric",
      text: "第零行译文",
    });

    assert.equal(patchCalls.length, 1);
    assert.equal(sawExternal, false, "events dispatched synchronously by rnpLyrics.patch must be treated as self-emitted");
    assert.equal(globalThis.currentLyrics.lyrics[0].translatedLyric, "第零行译文");
    sink.dispose();
  });

  it("streams cloud_audio LLM generation live via rnpLyrics (char & line) and suppresses partial frames on LBN", async () => {
    const { patchCalls, replaceCalls } = installMockRnpLyrics(() => "601");
    const lbnEvents = [];
    globalThis.document.addEventListener("lbn-lyrics-updated", (e) => lbnEvents.push(e.detail));

    const sink = createLyricSink({
      getConfig: () => ({ general: { streamGranularity: "char" } }),
      getPlayingSongId: () => "601",
    });

    let pollCount = 0;
    const gen = createGenerator({
      getConfig: () => ({
        general: { streamGranularity: "char" },
        proxy: { mode: "system", url: "" },
        generate: {
          route: "cloud_audio",
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k", model: "m" },
        },
      }),
      cache: { async updateSongCacheBranch(_sid, mut) { return mut({}); } },
      sink,
      nativeBridge: {
        getPlayingSongId: () => "601",
        getPlayingSongMeta: () => ({ songId: "601", title: "Cloud Stream" }),
        resolveAudioSource: () => ({ audioPath: "C:\\601.mp3" }),
        getPaths: () => ({ modelsRoot: "D:\\M", ncmAudioCacheDir: "D:\\C" }),
      },
      transport: {
        httpStart: async () => ({ ok: true, reqId: 1 }),
        httpPoll: async () => {
          pollCount++;
          if (pollCount === 1) {
            return {
              ok: true,
              state: "streaming",
              status: 200,
              chunks: ['data: {"choices":[{"delta":{"content":"第一句完整\\n第二"}}]}\n\n'],
            };
          }
          if (pollCount === 2) {
            await delay(55);
            return {
              ok: true,
              state: "streaming",
              status: 200,
              chunks: ['data: {"choices":[{"delta":{"content":"句流式"}}]}\n\n'],
            };
          }
          return {
            ok: true,
            state: "done",
            status: 200,
            chunks: ['data: {"choices":[{"delta":{"content":"完成\\n"}}]}\n\ndata: [DONE]\n\n'],
          };
        },
        httpCancel: async () => ({ ok: true }),
      },
    });

    const res = await gen.generateTrack({ songId: "601", force: true });
    assert.equal(res.ok, true);
    assert.deepEqual(res.plainLines, ["第一句完整", "第二句流式完成"]);
    assert.ok(replaceCalls.length >= 1, "growing lines should stream via rnpLyrics.replace");
    assert.ok(patchCalls.length >= 1, "char-level tail updates should stream via rnpLyrics.patch");
    assert.ok(lbnEvents.length >= 2, "LBN should receive line-level updates on completed lines");
    assert.equal(globalThis.currentLyrics.lyrics.length, 2);
    assert.equal(globalThis.currentLyrics.lyrics[1].originalLyric, "第二句流式完成");
    sink.dispose();
  });

  it("streams local_asr lines incrementally as segments arrive and patches in-place during LLM polish", async () => {
    const { patchCalls, replaceCalls } = installMockRnpLyrics(() => "602");

    const sink = createLyricSink({
      getConfig: () => ({ general: { streamGranularity: "char" } }),
      getPlayingSongId: () => "602",
    });

    let asrPolls = 0;
    let polishPolls = 0;
    const gen = createGenerator({
      getConfig: () => ({
        general: { streamGranularity: "char" },
        proxy: { mode: "system", url: "" },
        generate: {
          route: "local_asr",
          localAsrModel: "sense_voice",
          localAsrPolish: true,
        },
        translate: {
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k", model: "m" },
        },
        align: { numThreads: 2 },
      }),
      cache: { async updateSongCacheBranch(_sid, mut) { return mut({}); } },
      sink,
      nativeBridge: {
        getPlayingSongId: () => "602",
        getPlayingSongMeta: () => ({ songId: "602" }),
        resolveAudioSource: () => ({ audioPath: "C:\\602.mp3" }),
        getPaths: () => ({ modelsRoot: "D:\\M", ncmAudioCacheDir: "D:\\C" }),
      },
      localAsrTransport: {
        start: async () => ({ ok: true, jobId: 1 }),
        poll: async () => {
          asrPolls++;
          if (asrPolls === 1) {
            return {
              ok: true,
              state: "transcribing",
              lines: [{ index: 0, startMs: 1000, endMs: 3000, text: "草稿第一句" }],
            };
          }
          return {
            ok: true,
            state: "done",
            lines: [
              { index: 0, startMs: 1000, endMs: 3000, text: "草稿第一句" },
              { index: 1, startMs: 3500, endMs: 6000, text: "草稿第二句" },
            ],
          };
        },
        cancel: async () => ({ ok: true }),
      },
      transport: {
        httpStart: async () => ({ ok: true, reqId: 9 }),
        httpPoll: async () => {
          polishPolls++;
          if (polishPolls === 1) {
            return {
              ok: true,
              state: "streaming",
              status: 200,
              chunks: ['data: {"choices":[{"delta":{"content":"润色第一句\\n润色"}}]}\n\n'],
            };
          }
          await delay(55);
          return {
            ok: true,
            state: "done",
            status: 200,
            chunks: ['data: {"choices":[{"delta":{"content":"第二句\\n"}}]}\n\ndata: [DONE]\n\n'],
          };
        },
        httpCancel: async () => ({ ok: true }),
      },
    });

    const res = await gen.generateTrack({ songId: "602", force: true });
    assert.equal(res.ok, true);
    assert.equal(res.polished, true);
    assert.deepEqual(res.plainLines, ["润色第一句", "润色第二句"]);
    assert.ok(replaceCalls.length >= 1, "local ASR incremental growth should push via rnpLyrics.replace");
    assert.ok(patchCalls.length >= 1, "in-place polish updates should push via rnpLyrics.patch");
    sink.dispose();
  });

  it("aligner immediately patches distant newly aligned lines via rnpLyrics.patch dynamicLyric", async () => {
    const { patchCalls } = installMockRnpLyrics(() => "603");
    globalThis.currentLyrics = {
      songId: "603",
      hash: "603-orig",
      unsynced: false,
      lyrics: [
        { time: 1000, duration: 2000, originalLyric: "Line 0" },
        { time: 4000, duration: 2000, originalLyric: "Line 1" },
        { time: 7000, duration: 2000, originalLyric: "Line 2" },
        { time: 10000, duration: 2000, originalLyric: "Line 3" },
        { time: 13000, duration: 2000, originalLyric: "Line 4" },
        { time: 16000, duration: 2000, originalLyric: "Line 5" },
      ],
    };

    const sink = createLyricSink({
      getConfig: () => ({ general: { streamGranularity: "char" } }),
      getPlayingSongId: () => "603",
    });

    let pollCount = 0;
    const align = createAlignController({
      getConfig: () => ({
        align: { enabled: true, modelType: "sense_voice", autoFixLrcOffset: false },
      }),
      nativeBridge: {
        checkNativeAvailable: () => true,
        getPlayingSongId: () => "603",
        resolveAudioSource: () => ({ audioPath: "C:\\603.mp3", isEncryptedNcm: false, cacheSize: 100000 }),
        getPaths: () => ({ ncmAudioCacheDir: "D:\\C" }),
        nativeCall: () => JSON.stringify({ ok: true }),
        nativeCallJson: (id) => {
          if (id === "lyricforge.status") return { modelType: "sense_voice", modelReady: true, busy: false };
          if (id === "lyricforge.submit") return { ok: true, generation: 21 };
          if (id === "lyricforge.poll") {
            pollCount++;
            if (pollCount === 1) {
              return {
                generation: 21,
                songId: "603",
                done: false,
                alignedCount: 1,
                totalCount: 6,
                lines: [{ index: 0, usedModel: true, words: [{ w: "Line ", t: 1000, d: 500 }, { w: "0", t: 1500, d: 500 }] }],
              };
            }
            if (pollCount === 2) {
              // Distant line index 5 (far from playhead 0) should still patch immediately via rnpLyrics.patch!
              return {
                generation: 21,
                songId: "603",
                done: false,
                alignedCount: 2,
                totalCount: 6,
                lines: [{ index: 5, usedModel: true, words: [{ w: "Line ", t: 16000, d: 500 }, { w: "5", t: 16500, d: 500 }] }],
              };
            }
            return {
              generation: 21,
              songId: "603",
              done: true,
              alignedCount: 2,
              totalCount: 6,
              lines: [],
            };
          }
          return { ok: true };
        },
      },
      cache: { readSongCache: () => null, async updateSongCacheBranch() {} },
      sink,
      parser,
    });

    await align.realignCurrentTrack({ force: true });
    assert.ok(patchCalls.length >= 2, "each newly aligned batch should immediately patch via rnpLyrics.patch");
    assert.ok(patchCalls.some((c) => c.patches.some((p) => p.index === 5 && p.field === "dynamicLyric")));
    assert.ok(Array.isArray(globalThis.currentLyrics.lyrics[5].dynamicLyric));
    sink.dispose();
  });
});
