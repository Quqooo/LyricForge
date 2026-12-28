import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

import { createAlignController } from "../src/align/index.js";
import { detectGlobalLrcOffsetMs } from "../src/align/aligner-controller.js";
import {
  parseSimpleLrcForPreAlign,
  matchPreAlignItemsToLyrics,
} from "../src/align/pre-aligner.js";
import * as lyricParser from "../src/core/lyric-parser.js";

const { buildDynamicLyricWords, computeLrcHash } = lyricParser;

describe("align/detectGlobalLrcOffsetMs", () => {
  function makeLinesAndAligned(pairs) {
    const lyrics = pairs.map(([origTime]) => ({
      time: origTime,
      originalLyric: "Line",
      isInterlude: false,
    }));
    const aligned = new Map();
    pairs.forEach(([, dynTime], idx) => {
      if (dynTime !== null) {
        aligned.set(idx, [{ w: "Line", t: dynTime, d: 400 }]);
      }
    });
    return { lyrics, aligned };
  }

  it("returns 0 when fewer than 5 aligned lines are present", () => {
    const { lyrics, aligned } = makeLinesAndAligned([
      [1000, 11000],
      [4000, 14000],
      [7000, 17000],
      [10000, 20000],
    ]);
    assert.equal(detectGlobalLrcOffsetMs(lyrics, aligned, { modelType: "nla_v3", autoFixLrcOffset: true }), 0);
  });

  it("returns 0 when median offset magnitude is under 1500ms", () => {
    const { lyrics, aligned } = makeLinesAndAligned([
      [1000, 2200],
      [4000, 5100],
      [7000, 8200],
      [10000, 10900],
      [13000, 14100],
      [16000, 17000],
    ]);
    assert.equal(detectGlobalLrcOffsetMs(lyrics, aligned, { modelType: "nla_v3", autoFixLrcOffset: true }), 0);
  });

  it("returns 0 when consistency within ±2500ms is below 75%", () => {
    // 4 lines at +10000ms, 2 lines at -4000ms => 4/6 = 66.7% < 75%
    const { lyrics, aligned } = makeLinesAndAligned([
      [10000, 20000],
      [14000, 24000],
      [18000, 28000],
      [22000, 32000],
      [26000, 22000],
      [30000, 26000],
    ]);
    assert.equal(detectGlobalLrcOffsetMs(lyrics, aligned, { modelType: "nla_v3", autoFixLrcOffset: true }), 0);
  });

  it("returns rounded median offset when >= 5 lines, |median| >= 1500ms, and >= 75% consistent", () => {
    // Positive shift (~ +10000ms, 5/6 = 83.3% consistent)
    const pos = makeLinesAndAligned([
      [1000, 11000],
      [4000, 14200],
      [7000, 16800],
      [10000, 20100],
      [13000, 23000],
      [16000, 16000], // single outlier
    ]);
    const posOffset = detectGlobalLrcOffsetMs(pos.lyrics, pos.aligned, {
      modelType: "nla_v3",
      autoFixLrcOffset: true,
    });
    assert.ok(posOffset >= 9800 && posOffset <= 10200, `unexpected offset ${posOffset}`);

    // Negative shift (~ -8500ms, 5/5 = 100% consistent)
    const neg = makeLinesAndAligned([
      [20000, 11500],
      [24000, 15500],
      [28000, 19500],
      [32000, 23400],
      [36000, 27600],
    ]);
    const negOffset = detectGlobalLrcOffsetMs(neg.lyrics, neg.aligned, {
      modelType: "nla_v3",
      autoFixLrcOffset: true,
    });
    assert.ok(negOffset <= -8400 && negOffset >= -8600, `unexpected negative offset ${negOffset}`);
  });

  it("disables offset correction when modelType is not nla_v3 or autoFixLrcOffset is false", () => {
    const { lyrics, aligned } = makeLinesAndAligned([
      [1000, 11000],
      [4000, 14000],
      [7000, 17000],
      [10000, 20000],
      [13000, 23000],
    ]);
    assert.equal(detectGlobalLrcOffsetMs(lyrics, aligned, { modelType: "sense_voice", autoFixLrcOffset: true }), 0);
    assert.equal(detectGlobalLrcOffsetMs(lyrics, aligned, { modelType: "nla_v3", autoFixLrcOffset: false }), 0);
  });
});

describe("core/buildDynamicLyricWords", () => {
  it("splits leading/trailing punctuation into 0ms blocks and aligns punctuation time", () => {
    const words = [
      { w: "“Hello,", t: 1000, d: 400 },
      { w: "world!”", t: 1500, d: 500 },
    ];
    const dyn = buildDynamicLyricWords(words, 2500);
    assert.deepEqual(
      dyn.map((x) => ({ word: x.word, time: x.time, duration: x.duration })),
      [
        { word: "“", time: 1000, duration: 0 },
        { word: "Hello", time: 1000, duration: 400 },
        { word: ",", time: 1500, duration: 0 },
        { word: "world", time: 1500, duration: 500 },
        { word: "!”", time: 2000, duration: 0 },
      ]
    );
  });

  it("clamps trailing durations to maxEndMs", () => {
    const words = [
      { w: "One", t: 1000, d: 500 },
      { w: "Two!", t: 1600, d: 800 },
    ];
    const dyn = buildDynamicLyricWords(words, 2000);
    assert.equal(dyn[1].word, "Two");
    assert.equal(dyn[1].time, 1600);
    assert.equal(dyn[1].duration, 400);
    assert.equal(dyn[2].word, "!");
    assert.equal(dyn[2].time, 2000);
    assert.equal(dyn[2].duration, 0);
  });

  it("returns empty array to fallback when >= 60% of words are clamped to zero at maxEndMs", () => {
    const words = [
      { w: "First", t: 1000, d: 300 },
      { w: "Second", t: 2500, d: 300 },
      { w: "Third", t: 3000, d: 300 },
    ];
    const dyn = buildDynamicLyricWords(words, 2000);
    assert.deepEqual(dyn, []);
  });
});

describe("align/pre-aligner", () => {
  it("parseSimpleLrcForPreAlign parses multi-timestamps, skips meta/blank/short lines, and caps at 15s", () => {
    const lrc = [
      "[00:00.00]作词 : 测试作者",
      "[00:01.00][00:25.00]Chorus line",
      "[00:05.00]",
      "[00:06.00]TooShort",
      "[00:06.10]Verse two",
      "[00:50.00]Final long line",
    ].join("\n");

    const parsed = parseSimpleLrcForPreAlign(lrc);
    // Expected valid lines: Chorus@1000 (end 5000), Verse two@6100 (end 21100 capped at 15s), Chorus@25000 (end 40000 capped), Final@50000 (end <= 65000)
    assert.equal(parsed.some((x) => x.text.includes("作词")), false);
    assert.equal(parsed.some((x) => x.text === "TooShort"), false);
    const chorusTimes = parsed.filter((x) => x.text === "Chorus line").map((x) => x.startMs);
    assert.deepEqual(chorusTimes, [1000, 25000]);
    for (const item of parsed) {
      assert.ok(item.endMs - item.startMs >= 200);
      assert.ok(item.endMs - item.startMs <= 15000);
    }
  });

  it("matchPreAlignItemsToLyrics matches normalized text uniquely within 350ms tolerance", () => {
    const items = [
      { t: 1120, text: "Hello World", words: [{ w: "Hello ", t: 1120, d: 400 }, { w: "World", t: 1520, d: 400 }] },
      { t: 20100, text: "Hello World", words: [{ w: "Hello ", t: 20100, d: 400 }, { w: "World", t: 20500, d: 400 }] },
      { t: 30900, text: "Far Away", words: [{ w: "Far Away", t: 30900, d: 500 }] },
    ];
    const lyrics = [
      { time: 1000, originalLyric: "hello  world", isInterlude: false },
      { time: 5000, originalLyric: "", isInterlude: true },
      { time: 20000, originalLyric: "HELLO WORLD", isInterlude: false },
      { time: 30000, originalLyric: "Far Away", isInterlude: false }, // 900ms diff > 350ms -> no match
    ];

    const matched = matchPreAlignItemsToLyrics(items, lyrics);
    assert.equal(matched.size, 2);
    assert.equal(matched.get(0)[0].t, 1120);
    assert.equal(matched.get(2)[0].t, 20100);
    assert.equal(matched.has(1), false);
    assert.equal(matched.has(3), false);
  });
});

describe("align/createAlignController integration", () => {
  let prevDoc;
  let prevWin;

  beforeEach(() => {
    prevDoc = globalThis.document;
    prevWin = globalThis.window;
    const target = new EventTarget();
    globalThis.document = {
      dispatchEvent: (e) => target.dispatchEvent(e),
      addEventListener: (t, fn, o) => target.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => target.removeEventListener(t, fn, o),
      querySelector: () => null,
    };
    globalThis.window = globalThis;
  });

  afterEach(() => {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  });

  it("uses v2 aligned cache on handleLyricsUpdated without invoking native submit", async () => {
    const lyrics = [
      { time: 1000, duration: 2000, originalLyric: "Hello", isInterlude: false },
      { time: 4000, duration: 2000, originalLyric: "World", isInterlude: false },
    ];
    const lrcHash = computeLrcHash(lyrics, false);
    const submitCalls = [];
    const appliedCalls = [];

    const controller = createAlignController({
      getConfig: () => ({
        align: {
          enabled: true,
          preAlignNext: false,
          autoFixLrcOffset: true,
          modelType: "nla_v3",
          numThreads: 2,
          idleUnloadMin: 5,
        },
      }),
      nativeBridge: {
        checkNativeAvailable: () => true,
        getPlayingSongId: () => "555",
        resolveAudioSource: () => ({ audioPath: "C:\\music\\555.mp3", isEncryptedNcm: false, cacheSize: 1024000 }),
        nativeCall: () => null,
        nativeCallJson: (id) => {
          if (id === "lyricforge.submit") submitCalls.push(id);
          return { modelType: "nla_v3", modelReady: true, busy: false };
        },
      },
      cache: {
        readSongCache: () => ({
          v: 2,
          songId: "555",
          aligned: {
            nla_v3: {
              lrcHash,
              partial: false,
              totalLines: 2,
              lines: {
                "0": [{ w: "Hello", t: 1000, d: 500 }],
                "1": [{ w: "World", t: 4000, d: 500 }],
              },
            },
          },
        }),
        updateSongCacheBranch: async () => ({}),
      },
      sink: {
        applyAlignedWords: (detail, map, opts) => {
          appliedCalls.push({ detail, map, opts });
          return true;
        },
      },
      parser: lyricParser,
    });

    await controller.handleLyricsUpdated({ hash: "555-orig", unsynced: false, lyrics });
    assert.equal(submitCalls.length, 0);
    assert.equal(appliedCalls.length, 1);
    assert.equal(appliedCalls[0].map.get(0)[0].w, "Hello");
    assert.equal(appliedCalls[0].map.get(1)[0].w, "World");
    controller.stopAll();
  });

  it("realignCurrentTrack blind-aligns unsynced lyrics with nla_v3 and persists v2 cache", async () => {
    const lyrics = [
      { time: 0, originalLyric: "First line", unsynced: true },
      { time: 0, originalLyric: "Second line", unsynced: true },
    ];
    globalThis.currentLyrics = { hash: "777-lfgen", unsynced: true, lyrics };

    const submitPayloads = [];
    const savedBranches = [];
    const appliedCalls = [];
    let pollCount = 0;

    const controller = createAlignController({
      getConfig: () => ({
        align: {
          enabled: false, // Even if auto-align is disabled, forced blind align with preferModel should run
          preAlignNext: false,
          autoFixLrcOffset: true,
          modelType: "sense_voice",
          numThreads: 2,
          idleUnloadMin: 5,
        },
      }),
      nativeBridge: {
        checkNativeAvailable: () => true,
        getPlayingSongId: () => "777",
        resolveAudioSource: () => ({ audioPath: "C:\\music\\777.mp3", isEncryptedNcm: false, cacheSize: 2048000 }),
        nativeCall: () => '{"ok":true}',
        nativeCallJson: (id, args) => {
          if (id === "lyricforge.status") {
            return { modelType: "nla_v3", modelReady: true, busy: false };
          }
          if (id === "lyricforge.submit") {
            submitPayloads.push(JSON.parse(args[0]));
            return { ok: true, generation: 9 };
          }
          if (id === "lyricforge.poll") {
            pollCount++;
            return {
              generation: 9,
              songId: "777",
              done: true,
              alignedCount: 2,
              totalCount: 2,
              lines: [
                { index: 0, usedModel: true, words: [{ w: "First", t: 1200, d: 300 }, { w: " line", t: 1500, d: 400 }] },
                { index: 1, usedModel: true, words: [{ w: "Second", t: 4200, d: 300 }, { w: " line", t: 4500, d: 400 }] },
              ],
            };
          }
          return { ok: true };
        },
      },
      cache: {
        readSongCache: () => null,
        updateSongCacheBranch: async (songId, mutator) => {
          const doc = mutator({ v: 2, songId, updatedAt: 0 });
          savedBranches.push(doc);
          return doc;
        },
      },
      sink: {
        applyAlignedWords: (detail, map, opts) => {
          appliedCalls.push({ detail, map, opts });
          return true;
        },
      },
      parser: lyricParser,
    });

    const res = await controller.realignCurrentTrack({ force: true, preferModel: "nla_v3" });
    // Wait briefly if polling runs asynchronously via 250ms timer
    if (pollCount === 0) {
      await delay(320);
    }

    assert.ok(res && res.ok !== false);
    assert.equal(submitPayloads.length, 1);
    assert.equal(submitPayloads[0].songId, "777");
    assert.ok(appliedCalls.length >= 1);
    assert.ok(savedBranches.length >= 1);
    assert.ok(savedBranches[0].aligned?.nla_v3);
    controller.stopAll();
  });
});
