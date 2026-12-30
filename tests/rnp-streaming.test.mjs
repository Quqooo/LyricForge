import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

import { createLyricSink } from "../src/sink/lyric-sink.js";
import { createRnpnExtensionBridge, RNPN_LYRICS_MENU_ITEMS } from "../src/sink/rnpn-extension.js";
import { createGenerator } from "../src/llm/generator.js";
import { createAlignController, readNcmCacheContiguousSize } from "../src/align/index.js";
import * as parser from "../src/core/lyric-parser.js";

function installMockRnpnLyrics(getSongId) {
  let rev = 1;
  let structure = 1;
  const patchCalls = [];
  const replaceCalls = [];

  const snapshot = () => {
    const sid = String(getSongId() || "");
    const cur = globalThis.currentLyrics;
    if (!sid || !cur || !Array.isArray(cur.lyrics)) return null;
    if (String(cur.songId || "") !== sid && !String(cur.hash || "").startsWith(`${sid}-`)) {
      return null;
    }
    return {
      songId: sid,
      revision: rev,
      structure,
      trackToken: `tok.${sid}`,
      unsynced: Boolean(cur.unsynced),
      rows: cur.lyrics.map((line, i) => Object.assign({}, line, { rowId: `${structure}.${i}` })),
    };
  };

  const lyricsApi = {
    snapshot,
    patch(req) {
      const sheet = snapshot();
      if (
        !sheet ||
        req.songId !== sheet.songId ||
        req.revision !== sheet.revision ||
        req.structure !== sheet.structure ||
        req.trackToken !== sheet.trackToken ||
        !Array.isArray(req.edits) ||
        req.edits.length === 0
      ) {
        return { requestId: "r:bad", accepted: false, revision: rev, reason: "invalid", applied: Promise.resolve("invalid") };
      }
      const rows = globalThis.currentLyrics.lyrics.slice();
      for (const edit of req.edits) {
        const parts = String(edit.rowId || "").split(".");
        const idx = Number(parts[1]);
        if (Number(parts[0]) !== structure || !rows[idx]) {
          return { requestId: "r:badrow", accepted: false, revision: rev, reason: "invalid", applied: Promise.resolve("invalid") };
        }
        rows[idx] = Object.assign({}, rows[idx], { [edit.field]: edit.value });
      }
      patchCalls.push(req);
      rev++;
      const next = Object.assign({}, globalThis.currentLyrics, {
        songId: sheet.songId,
        hash: `${sheet.songId}-rnp${rev}`,
        lyrics: rows,
        amend: true,
      });
      globalThis.currentLyrics = next;
      globalThis.document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: next }));
      return { requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") };
    },
    replace(req) {
      const sheet = snapshot();
      if (
        !sheet ||
        req.songId !== sheet.songId ||
        req.revision !== sheet.revision ||
        req.structure !== sheet.structure ||
        req.trackToken !== sheet.trackToken
      ) {
        return { requestId: "r:badrep", accepted: false, revision: rev, reason: "stale", applied: Promise.resolve("stale") };
      }
      replaceCalls.push(req);
      rev++;
      structure++;
      const next = Object.assign({}, globalThis.currentLyrics, {
        songId: sheet.songId,
        hash: `${sheet.songId}-rnp${rev}`,
        lyrics: req.lyrics.map((r) => Object.assign({}, r, { unsynced: Boolean(req.unsynced) })),
        unsynced: Boolean(req.unsynced),
        amend: false,
      });
      globalThis.currentLyrics = next;
      globalThis.document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: next }));
      return { requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") };
    },
  };

  globalThis.RNPN = { apiVersion: 1, lyrics: lyricsApi };
  return { patchCalls, replaceCalls };
}

describe("RNPN-Native unified window.RNPN.lyrics streaming & align retry", () => {
  let prevWin;
  let prevDoc;
  let prevCur;
  let prevRNPN;
  let docTarget;

  beforeEach(() => {
    prevWin = globalThis.window;
    prevDoc = globalThis.document;
    prevCur = globalThis.currentLyrics;
    prevRNPN = globalThis.RNPN;
    docTarget = new EventTarget();
    globalThis.document = {
      dispatchEvent: (ev) => docTarget.dispatchEvent(ev),
      addEventListener: (t, fn, o) => docTarget.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => docTarget.removeEventListener(t, fn, o),
    };
    globalThis.window = globalThis;
    globalThis.currentLyrics = null;
    delete globalThis.RNPN;
  });

  afterEach(() => {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.currentLyrics = prevCur;
    if (prevRNPN === undefined) delete globalThis.RNPN;
    else globalThis.RNPN = prevRNPN;
  });

  it("downgrades char mode to line-level updates when RNPN-Native (window.RNPN.lyrics) is absent", async () => {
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

  it("marks synchronous lyrics-updated fired inside window.RNPN.lyrics.patch as self-emitted", () => {
    const { patchCalls } = installMockRnpnLyrics(() => "502");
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
    assert.equal(patchCalls[0].edits[0].rowId, "1.0");
    assert.equal(sawExternal, false, "events dispatched synchronously by RNPN.lyrics.patch must be treated as self-emitted");
    assert.equal(globalThis.currentLyrics.lyrics[0].translatedLyric, "第零行译文");
    sink.dispose();
  });

  it("streams cloud_audio LLM generation live via RNPN.lyrics (char & line) and suppresses partial frames on LBN", async () => {
    const { patchCalls, replaceCalls } = installMockRnpnLyrics(() => "601");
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
    assert.ok(replaceCalls.length >= 1, "growing lines should stream via RNPN.lyrics.replace");
    assert.ok(patchCalls.length >= 1, "char-level tail updates should stream via RNPN.lyrics.patch");
    assert.ok(lbnEvents.length >= 2, "LBN should receive line-level updates on completed lines");
    assert.equal(globalThis.currentLyrics.lyrics.length, 2);
    assert.equal(globalThis.currentLyrics.lyrics[1].originalLyric, "第二句流式完成");
    sink.dispose();
  });

  it("streams local_asr lines incrementally as segments arrive and patches in-place during LLM polish", async () => {
    const { patchCalls, replaceCalls } = installMockRnpnLyrics(() => "602");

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
    assert.ok(replaceCalls.length >= 1, "local ASR incremental growth should push via RNPN.lyrics.replace");
    assert.ok(patchCalls.length >= 1, "in-place polish updates should push via RNPN.lyrics.patch");
    sink.dispose();
  });

  it("aligner immediately patches distant newly aligned lines via RNPN.lyrics.patch dynamicLyric", async () => {
    const { patchCalls } = installMockRnpnLyrics(() => "603");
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
    assert.ok(patchCalls.length >= 2, "each newly aligned batch should immediately patch via RNPN.lyrics.patch");
    assert.ok(patchCalls.some((c) => c.edits.some((e) => e.rowId === "1.5" && e.field === "dynamicLyric")));
    assert.ok(Array.isArray(globalThis.currentLyrics.lyrics[5].dynamicLyric));
    sink.dispose();
  });

  it("retries alignment when .idx is missing and partialAudio returns 0 initial aligned lines", async () => {
    const { patchCalls } = installMockRnpnLyrics(() => "3452391485");
    globalThis.currentLyrics = {
      songId: "3452391485",
      hash: "3452391485-orig",
      unsynced: false,
      lyrics: [
        { time: 500, duration: 41623, originalLyric: "" },
        { time: 42123, duration: 2591, originalLyric: "Calling through the light," },
      ],
    };

    const sink = createLyricSink({
      getConfig: () => ({ general: { streamGranularity: "line" } }),
      getPlayingSongId: () => "3452391485",
    });

    let cacheBytes = 500_000;
    let submitCount = 0;
    const alignStates = [];

    const align = createAlignController({
      getConfig: () => ({
        align: { enabled: true, modelType: "nla_v3", autoFixLrcOffset: false },
      }),
      nativeBridge: {
        checkNativeAvailable: () => true,
        getPlayingSongId: () => "3452391485",
        resolveAudioSource: () => ({ audioPath: "D:\\C\\3452391485-1999.uc", isEncryptedNcm: false, cacheSize: cacheBytes }),
        findBestCacheAudio: () => ({
          path: "D:\\C\\3452391485-1999.uc",
          size: cacheBytes,
          fileSize: cacheBytes,
          complete: true,
          hasIdx: false,
        }),
        getPaths: () => ({ ncmAudioCacheDir: "D:\\C" }),
        nativeCall: () => JSON.stringify({ ok: true }),
        nativeCallJson: (id) => {
          if (id === "lyricforge.status") return { modelType: "nla_v3", modelReady: true, busy: false };
          if (id === "lyricforge.submit") {
            submitCount++;
            if (submitCount === 1) {
              setTimeout(() => {
                cacheBytes = 50_801_364;
              }, 300);
            }
            return { ok: true, generation: 100 + submitCount };
          }
          if (id === "lyricforge.poll") {
            if (submitCount === 1) {
              return {
                generation: 101,
                songId: "3452391485",
                done: true,
                partialAudio: true,
                audioDurMs: 2500,
                alignedCount: 1,
                totalCount: 1,
                lines: [{ index: 1, usedModel: false, words: [] }],
              };
            }
            return {
              generation: 102,
              songId: "3452391485",
              done: true,
              partialAudio: false,
              audioDurMs: 248371,
              alignedCount: 1,
              totalCount: 1,
              lines: [
                {
                  index: 1,
                  usedModel: true,
                  words: [
                    { w: "Calling ", t: 42140, d: 520 },
                    { w: "through ", t: 42660, d: 420 },
                    { w: "the ", t: 43080, d: 240 },
                    { w: "light,", t: 43320, d: 900 },
                  ],
                },
              ],
            };
          }
          return { ok: true };
        },
      },
      cache: { readSongCache: () => null, async updateSongCacheBranch() {} },
      sink,
      parser,
      events: { emit: (ev, payload) => { if (ev === "align:state") alignStates.push(payload); } },
    });

    const res = await align.realignCurrentTrack({ force: true });
    assert.equal(submitCount, 2, "should retry once .uc grows after partialAudio intro run");
    assert.equal(res.ok, true);
    assert.equal(res.alignedCount, 1);
    assert.ok(!alignStates.some((s) => s.state === "error"), "must not emit false error during buffering retry");
    assert.ok(patchCalls.some((c) => c.edits.some((e) => e.rowId === "1.1" && e.field === "dynamicLyric")));
    assert.ok(Array.isArray(globalThis.currentLyrics.lyrics[1].dynamicLyric));
    sink.dispose();
  });

  it("detects stale .idx when .uc lastModified is newer and finishes alignment without retry hang", () => {
    const prevNative = globalThis.betterncm_native;
    try {
      globalThis.betterncm_native = {
        fs: {
          readFileText: (p) =>
            p.endsWith(".idx")
              ? JSON.stringify({ size: "41714711", t: true, zone: ["0 1353577"] })
              : "",
          getProperties: (p) =>
            p.endsWith(".idx")
              ? { size: 49, lastModified: 13443022603234 }
              : { size: 41714711, lastModified: 13443022805351 },
        },
      };

      const staleInfo = readNcmCacheContiguousSize("D:\\C\\3361587226-999.uc", 41714711);
      assert.equal(staleInfo.staleIdx, true);
      assert.equal(staleInfo.size, 41714711);
      assert.equal(staleInfo.hasIdx, true);

      // When .idx is fresh (same/newer mtime), keep honoring zone prefix
      globalThis.betterncm_native.fs.getProperties = (p) =>
        p.endsWith(".idx")
          ? { size: 49, lastModified: 13443022805351 }
          : { size: 41714711, lastModified: 13443022805351 };
      const freshInfo = readNcmCacheContiguousSize("D:\\C\\3361587226-999.uc", 41714711);
      assert.equal(freshInfo.staleIdx, false);
      assert.equal(freshInfo.size, 1353578);
      assert.equal(freshInfo.complete, false);
    } finally {
      if (prevNative === undefined) delete globalThis.betterncm_native;
      else globalThis.betterncm_native = prevNative;
    }
  });

  it("preserves contributors metadata when dispatching generated or edited lyrics without RNPN.lyrics", () => {
    delete globalThis.RNPN;
    const contributors = {
      original: { name: "Lyricist", userid: 1 },
      roles: [{ roleName: "作词 / 作曲", artistMetaList: [{ artistName: "Author" }] }],
    };
    globalThis.currentLyrics = {
      songId: "701",
      hash: "701-orig",
      lyrics: [],
      contributors,
    };

    const emitted = [];
    globalThis.document.addEventListener("lyrics-updated", (e) => emitted.push(e.detail));

    const sink = createLyricSink({
      getConfig: () => ({ general: { streamGranularity: "line" } }),
      getPlayingSongId: () => "701",
    });

    sink.applyGeneratedLyrics("701", "[00:01.000]Generated line", [], true);
    assert.equal(emitted.length, 1);
    assert.deepEqual(emitted[0].contributors, contributors);
    assert.deepEqual(globalThis.currentLyrics.contributors, contributors);

    sink.applyEditedLyrics("701", [{ time: 1000, duration: 2000, originalLyric: "Edited line" }], false);
    assert.equal(emitted.length, 2);
    assert.deepEqual(emitted[1].contributors, contributors);
    assert.deepEqual(globalThis.currentLyrics.contributors, contributors);

    // Switching to another song must NOT inherit previous song's contributors
    sink.applyGeneratedLyrics("702", "[00:01.000]Other song", [], true);
    assert.equal(emitted.length, 3);
    assert.equal(emitted[2].contributors, undefined);

    sink.dispose();
  });

  it("mounts LyricForge actions into RNPN-Native menu.lyrics with per-item settings toggles", () => {
    const mounted = new Map();
    const actionsMap = new Map();
    let settingsGroup = null;
    let settingsChangeCb = null;
    let settingsVals = {};
    let disposedExt = false;

    globalThis.window = globalThis;
    globalThis.RNPN = {
      apiVersion: 1,
      supports: (cap) => ["slots.v1", "menus.v1", "settings.v1"].includes(cap),
      register: ({ id, apiVersion }) => {
        assert.equal(id, "lyricforge");
        assert.equal(apiVersion, 1);
        return {
          id,
          batch: (fn) => fn(),
          mount: (slot, comp) => {
            assert.equal(slot, "menu.lyrics");
            assert.equal(comp.type, "button");
            mounted.set(comp.id, comp);
            return {
              update: () => {},
              dispose: () => mounted.delete(comp.id),
            };
          },
          onAction: (name, cb) => {
            actionsMap.set(name, cb);
            return () => actionsMap.delete(name);
          },
          settings: (group, cb) => {
            settingsGroup = group;
            settingsChangeCb = cb;
            settingsVals = {};
            for (const f of group.fields) settingsVals[f.id] = f.initial;
            return {
              values: () => Object.assign({}, settingsVals),
              dispose: () => { settingsGroup = null; },
            };
          },
          dispose: () => {
            disposedExt = true;
            mounted.clear();
          },
        };
      },
    };

    const invoked = [];
    const mockPublicApi = {
      isEnabled: () => true,
      actions: {
        generate: () => invoked.push("generate"),
        translate: () => invoked.push("translate"),
        romanize: () => invoked.push("romanize"),
        realign: () => invoked.push("realign"),
        writeLyricsToFile: () => invoked.push("write"),
        clearCurrentSongCache: () => invoked.push("clear"),
        cancel: () => invoked.push("cancel"),
      },
    };

    const bridge = createRnpnExtensionBridge({
      getPublicApi: () => mockPublicApi,
      isEnabled: () => true,
      openEditor: () => invoked.push("edit"),
    });

    assert.equal(bridge.isConnected(), true);
    assert.equal(settingsGroup.label, "LyricForge");
    assert.equal(settingsGroup.fields.length, RNPN_LYRICS_MENU_ITEMS.length);
    // By default 7 items have initial=true and menu_cancel has initial=false
    assert.equal(mounted.has("lf_generate"), true);
    assert.equal(mounted.has("lf_edit"), true);
    assert.equal(mounted.has("lf_cancel"), false);

    // Triggering menu action invokes LyricForge action
    actionsMap.get("lf_generate")();
    actionsMap.get("lf_edit")();
    assert.deepEqual(invoked, ["generate", "edit"]);

    // Toggling individual settings mounts/unmounts menu items dynamically
    settingsVals.menu_generate = false;
    settingsVals.menu_cancel = true;
    settingsChangeCb(Object.assign({}, settingsVals), "menu_generate");
    assert.equal(mounted.has("lf_generate"), false);
    assert.equal(mounted.has("lf_cancel"), true);

    bridge.dispose();
    assert.equal(disposedExt, true);
    assert.equal(mounted.size, 0);
  });
});
