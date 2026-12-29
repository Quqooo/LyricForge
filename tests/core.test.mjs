import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { setTimeout as delay } from "node:timers/promises";

import {
  DEFAULT_CONFIG,
  resolvePaths,
  loadConfig,
  getConfig,
  updateConfig,
  saveConfig,
} from "../src/core/config.js";
import {
  safeCacheId,
  readSongCache,
  updateSongCacheBranch,
  clearCache,
  getCacheStats,
} from "../src/core/cache.js";
import {
  hashString,
  computeLrcHash,
  parseLrcEntries,
  isPureMusicPayload,
  isNoLyricsPayload,
  synthesizeYrcFromLrc,
  synthesizeLrcFromLines,
  detectForeignLyrics,
  hasOfficialTranslation,
  hasOfficialRomanization,
} from "../src/core/lyric-parser.js";
import { createLyricSink } from "../src/sink/lyric-sink.js";
import { createSettingsPanel } from "../src/ui/settings-panel.js";
import * as models from "../src/core/models.js";

function cloneJson(v) {
  return JSON.parse(JSON.stringify(v));
}

function createTestEnv() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "lyricforge-core-"));
  const dataRoot = path.join(tempRoot, "BetterNCM");
  fs.mkdirSync(dataRoot, { recursive: true });

  const storage = new Map();
  const readStorageKeys = [];

  const prev = {
    localStorage: globalThis.localStorage,
    betterncm_native: globalThis.betterncm_native,
    betterncm: globalThis.betterncm,
    window: globalThis.window,
    document: globalThis.document,
    currentLyrics: globalThis.currentLyrics,
  };

  globalThis.localStorage = {
    getItem(key) {
      readStorageKeys.push(String(key));
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, val) {
      storage.set(String(key), String(val));
    },
    removeItem(key) {
      storage.delete(String(key));
    },
    clear() {
      storage.clear();
    },
  };

  globalThis.betterncm_native = {
    app: {
      datapath: () => dataRoot,
    },
    fs: {
      exists: (p) => fs.existsSync(p),
      readFileText: (p) => fs.readFileSync(p, "utf8"),
      writeFileText: (p, txt) => {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, txt, "utf8");
      },
      readDir: (dir) => {
        if (!fs.existsSync(dir)) return [];
        return fs.readdirSync(dir).map((name) => path.join(dir, name));
      },
      remove: (p) => {
        if (fs.existsSync(p)) fs.rmSync(p, { force: true });
      },
      getProperties: (p) => {
        if (!fs.existsSync(p)) return null;
        return { size: fs.statSync(p).size };
      },
    },
  };

  globalThis.betterncm = {
    app: {
      getDataPath: async () => dataRoot,
    },
    fs: {
      mkdir: async (dir) => {
        fs.mkdirSync(dir, { recursive: true });
      },
      writeFileText: async (p, txt) => {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, txt, "utf8");
      },
      readFileText: async (p) => fs.readFileSync(p, "utf8"),
    },
  };

  const docTarget = new EventTarget();
  globalThis.document = {
    dispatchEvent: (ev) => docTarget.dispatchEvent(ev),
    addEventListener: (type, fn, opts) => docTarget.addEventListener(type, fn, opts),
    removeEventListener: (type, fn, opts) => docTarget.removeEventListener(type, fn, opts),
  };
  globalThis.window = globalThis;
  globalThis.currentLyrics = null;

  return {
    tempRoot,
    dataRoot,
    storage,
    readStorageKeys,
    cleanup() {
      globalThis.localStorage = prev.localStorage;
      globalThis.betterncm_native = prev.betterncm_native;
      globalThis.betterncm = prev.betterncm;
      globalThis.window = prev.window;
      globalThis.document = prev.document;
      globalThis.currentLyrics = prev.currentLyrics;
      fs.rmSync(tempRoot, { recursive: true, force: true });
    },
  };
}

describe("core/config", () => {
  let env;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  it("initializes directory tree and returns DEFAULT_CONFIG on clean profile", async () => {
    const paths = await resolvePaths();
    assert.equal(paths.forgeRoot, path.join(env.dataRoot, "LyricForge"));
    assert.equal(paths.cacheDir, path.join(paths.forgeRoot, "cache"));
    assert.equal(paths.modelsRoot, path.join(paths.forgeRoot, "models"));
    assert.equal(fs.existsSync(paths.forgeRoot), true);
    assert.equal(fs.existsSync(paths.cacheDir), true);
    assert.equal(fs.existsSync(paths.modelsRoot), true);

    // Ensure clean reset via empty valid config when testing defaults
    const cfg = await loadConfig();
    assert.equal(cfg.v, 2);
    assert.equal(cfg.proxy.mode, "system");
    assert.equal(cfg.generate.auto, false);
    assert.equal(cfg.generate.endpoint.protocol, "gemini");
    assert.equal(cfg.translate.autoTranslate, false);
    assert.equal(cfg.translate.autoRomanize, false);
    assert.equal(cfg.translate.foreignLineThreshold, 2);
    assert.equal(cfg.translate.attachAudio, false);
    assert.equal(cfg.translate.streamGranularity, "char");
    assert.equal(cfg.translate.romanizeIndependent, false);
    assert.equal(cfg.align.modelType, "nla_v3");
    assert.equal(cfg.align.enabled, true);
  });

  it("recovers gracefully from invalid JSON in config.json and localStorage", async () => {
    const paths = await resolvePaths();
    const cfgPath = path.join(paths.forgeRoot, "config.json");

    // Case 1: config.json corrupt, localStorage valid -> fallback to localStorage
    fs.writeFileSync(cfgPath, "{corrupt json!!!", "utf8");
    env.storage.set(
      "lyricforge.config.v2",
      JSON.stringify({
        proxy: { mode: "custom", url: "http://127.0.0.1:7890" },
        translate: { foreignLineThreshold: 4 },
      })
    );
    const recoveredFromLs = await loadConfig();
    assert.equal(recoveredFromLs.proxy.mode, "custom");
    assert.equal(recoveredFromLs.proxy.url, "http://127.0.0.1:7890");
    assert.equal(recoveredFromLs.translate.foreignLineThreshold, 4);
    assert.equal(recoveredFromLs.generate.auto, DEFAULT_CONFIG.generate.auto);

    // Case 2: both config.json and localStorage corrupt -> recover to DEFAULT_CONFIG
    fs.writeFileSync(cfgPath, "not-json", "utf8");
    env.storage.set("lyricforge.config.v2", "<<<broken>>>");
    const recoveredDefault = await loadConfig();
    assert.deepEqual(recoveredDefault, DEFAULT_CONFIG);
  });

  it("persists config consistently to both config.json and localStorage", async () => {
    const paths = await resolvePaths();
    await loadConfig();

    updateConfig({
      generate: { auto: true, audioBitrateKbps: 48 },
      translate: { attachAudio: true, romanizeIndependent: true },
    });
    await saveConfig();

    const cfgPath = path.join(paths.forgeRoot, "config.json");
    assert.equal(fs.existsSync(cfgPath), true);

    const fileJson = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    const lsJson = JSON.parse(env.storage.get("lyricforge.config.v2"));
    assert.deepEqual(fileJson, lsJson);
    assert.equal(fileJson.generate.auto, true);
    assert.equal(fileJson.generate.audioBitrateKbps, 48);
    assert.equal(fileJson.generate.endpoint.protocol, "gemini");
    assert.equal(fileJson.translate.attachAudio, true);
    assert.equal(fileJson.translate.romanizeIndependent, true);
    assert.equal(getConfig().generate.auto, true);
  });

  it("never reads or migrates legacy lyricaligner.* keys or LyricAlignCache", async () => {
    const paths = await resolvePaths();
    // Seed legacy LyricAligner artifacts
    env.storage.set(
      "lyricaligner.config.v1",
      JSON.stringify({ enabled: false, modelType: "sense_voice", numThreads: 4 })
    );
    const legacyCacheDir = path.join(env.dataRoot, "LyricAlignCache");
    fs.mkdirSync(legacyCacheDir, { recursive: true });
    fs.writeFileSync(
      path.join(legacyCacheDir, "12345_nla3_abc.json"),
      JSON.stringify({ v: 1, songId: "12345", lines: { "0": [{ w: "旧", t: 0, d: 100 }] } }),
      "utf8"
    );

    const cfg = await loadConfig();
    assert.equal(cfg.align.modelType, "nla_v3");
    assert.equal(cfg.align.numThreads, 2);
    assert.equal(cfg.align.enabled, true);
    assert.equal(
      env.readStorageKeys.some((k) => k.startsWith("lyricaligner.")),
      false,
      "must not read legacy lyricaligner.* storage keys"
    );
    assert.equal(readSongCache("12345"), null);
    assert.equal(fs.existsSync(path.join(paths.cacheDir, "12345.json")), false);
  });
});

describe("core/cache (v2 sharded cache)", () => {
  let env;
  let paths;

  beforeEach(async () => {
    env = createTestEnv();
    paths = await resolvePaths();
    await loadConfig();
  });

  afterEach(() => {
    env.cleanup();
  });

  it("sanitizes non-numeric and special songIds via safeCacheId", () => {
    const weirdId = 'local:F:\\Music\\Test Song?*"<>|/01.flac';
    const safe = safeCacheId(weirdId);
    assert.ok(safe.length > 0);
    assert.equal(/[\\/:*?"<>|\s]/.test(safe), false);
    assert.equal(safeCacheId("123456"), "123456");
  });

  it("serializes concurrent updateSongCacheBranch calls without overwriting sibling branches", async () => {
    const songId = "local:track/alpha 1";

    await Promise.all([
      updateSongCacheBranch(songId, (doc) => {
        doc.aligned = {
          ...(doc.aligned || {}),
          nla_v3: {
            lrcHash: "hash1",
            partial: false,
            totalLines: 2,
            lines: { "0": [{ w: "你", t: 100, d: 200 }] },
            savedAt: 1000,
          },
        };
        return doc;
      }),
      updateSongCacheBranch(songId, (doc) => {
        doc.translated = {
          lrcHash: "hash1",
          provider: "openai-chat:gpt-4o-mini",
          lines: { "0": "You" },
          savedAt: 1001,
        };
        return doc;
      }),
      updateSongCacheBranch(songId, (doc) => {
        doc.romanized = {
          lrcHash: "hash1",
          provider: "openai-chat:gpt-4o-mini",
          lines: { "0": "ni" },
          savedAt: 1002,
        };
        return doc;
      }),
    ]);

    const cached = readSongCache(songId);
    assert.ok(cached);
    assert.equal(cached.v, 2);
    assert.equal(cached.aligned.nla_v3.lines["0"][0].w, "你");
    assert.equal(cached.translated.lines["0"], "You");
    assert.equal(cached.romanized.lines["0"], "ni");
  });

  it("prunes oldest cache entries when exceeding MAX_CACHE_FILES (500)", async () => {
    const baseTime = Date.now() - 1_000_000;
    for (let i = 0; i < 502; i++) {
      const id = `song_${String(i).padStart(3, "0")}`;
      const fp = path.join(paths.cacheDir, `${id}.json`);
      fs.writeFileSync(
        fp,
        JSON.stringify({ v: 2, songId: id, updatedAt: baseTime + i * 1000 }),
        "utf8"
      );
      const ts = new Date(baseTime + i * 1000);
      fs.utimesSync(fp, ts, ts);
    }

    await updateSongCacheBranch("song_502", (doc) => {
      doc.generated = { lrc: "[00:00.00]hi", plainLines: ["hi"], hasTimestamps: true, savedAt: Date.now() };
      return doc;
    });

    const stats = getCacheStats();
    assert.ok(stats.count <= 500, `expected <= 500 files after LRU prune, got ${stats.count}`);
    assert.equal(readSongCache("song_000"), null);
    assert.equal(readSongCache("song_001"), null);
    assert.ok(readSongCache("song_502"));
    assert.ok(readSongCache("song_501"));
  });

  it("clears cache selectively by branch and songId", async () => {
    for (const sid of ["s1", "s2"]) {
      await updateSongCacheBranch(sid, (doc) => {
        doc.generated = { lrc: "[00:01.00]a", plainLines: ["a"], hasTimestamps: true, savedAt: 1 };
        doc.aligned = { nla_v3: { lrcHash: "h", partial: false, totalLines: 1, lines: { "0": [{ w: "a", t: 1000, d: 200 }] } } };
        doc.translated = { lrcHash: "h", lines: { "0": "A" } };
        doc.romanized = { lrcHash: "h", lines: { "0": "a" } };
        return doc;
      });
    }

    clearCache({ branch: "translated", songId: "s1" });
    assert.equal(readSongCache("s1").translated, undefined);
    assert.ok(readSongCache("s1").aligned?.nla_v3);
    assert.ok(readSongCache("s1").romanized);
    assert.ok(readSongCache("s2").translated);

    clearCache({ branch: "aligned" });
    assert.equal(readSongCache("s1").aligned, undefined);
    assert.equal(readSongCache("s2").aligned, undefined);
    assert.ok(readSongCache("s1").generated);

    clearCache({ branch: "all", songId: "s1" });
    assert.equal(readSongCache("s1"), null);
    assert.ok(readSongCache("s2"));

    const removed = clearCache({ branch: "all" });
    assert.ok(removed >= 1);
    assert.equal(getCacheStats().count, 0);
  });
});

describe("core/lyric-parser", () => {
  it("computes stable lrcHash and parses LRC & pure music payloads", () => {
    const lrc = "[00:01.00]Hello\n[00:05.50]World";
    const entries = parseLrcEntries(lrc);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].time, 1000);
    assert.equal(entries[1].time, 5500);

    const h1 = computeLrcHash(entries, false);
    const h2 = computeLrcHash(entries, true);
    assert.ok(h1 && typeof h1 === "string");
    assert.notEqual(h1, h2);
    assert.equal(hashString("abc"), hashString("abc"));

    assert.equal(isPureMusicPayload({ nolyric: true }), true);
    assert.equal(isPureMusicPayload({ lrc: { lyric: "[99:00.00]纯音乐，请欣赏" } }), true);
    assert.equal(isPureMusicPayload({ lrc: { lyric: "[00:01.00]真实歌词" } }), false);
    assert.equal(isNoLyricsPayload({ uncollected: true, lrc: { lyric: "" } }), true);
    assert.equal(isNoLyricsPayload({ nolyric: true }), false);
    assert.equal(isNoLyricsPayload({ lrc: { lyric: "[00:01.00]真实歌词" } }), false);
  });

  it("synthesizes YRC from LRC + cached items and falls back on partial coverage", () => {
    const lrc = [
      "[00:00.00]作词 : 测试",
      "[00:01.00]第一句歌词",
      "[00:05.00]第二句歌词",
      "[00:09.00]第三句歌词",
      "[00:13.00]第四句歌词",
    ].join("\n");

    const fullItems = [
      { t: 1000, text: "第一句歌词", words: [{ w: "第", t: 1000, d: 200 }, { w: "一句", t: 1200, d: 300 }, { w: "歌词", t: 1500, d: 500 }] },
      { t: 5000, text: "第二句歌词", words: [{ w: "第二句", t: 5000, d: 400 }, { w: "歌词", t: 5400, d: 400 }] },
      { t: 9000, text: "第三句歌词", words: [{ w: "第三句", t: 9000, d: 400 }, { w: "歌词", t: 9400, d: 400 }] },
      { t: 13000, text: "第四句歌词", words: [{ w: "第四句", t: 13000, d: 400 }, { w: "歌词", t: 13400, d: 400 }] },
    ];

    const yrc = synthesizeYrcFromLrc(lrc, fullItems);
    assert.ok(yrc.includes("[1000,1000](1000,200,0)第(1200,300,0)一句(1500,500,0)歌词"));
    assert.equal(yrc.includes("作词 : 测试"), false, "meta line should be skipped during YRC synthesis");

    // Only 1 of 4 eligible lines matched (< 85%) -> must return empty string
    const partialYrc = synthesizeYrcFromLrc(lrc, fullItems.slice(0, 1));
    assert.equal(partialYrc, "");
  });

  it("synthesizes LRC from lyric text and translation/romanization map", () => {
    const lrcText = "[00:01.00]Hello\n[00:03.00]\n[01:05.50]World";
    const synthesized = synthesizeLrcFromLines(lrcText, { "0": "你好", "2": "世界" });
    const parsed = parseLrcEntries(synthesized);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].time, 1000);
    assert.equal(parsed[0].originalLyric, "你好");
    assert.equal(parsed[1].time, 65500);
    assert.equal(parsed[1].originalLyric, "世界");
  });

  it("detects foreign lyrics positively with configurable threshold", () => {
    const makeLines = (texts) => texts.map((t, i) => ({ time: i * 3000, originalLyric: t, isInterlude: false }));

    // Pure Chinese -> 0 foreign lines
    const zh = detectForeignLyrics(makeLines(["山川湖海都是你", "微风轻轻吹过耳畔", "作词 : 小明"]));
    assert.equal(zh.isPureMusic, false);
    assert.equal(zh.foreignLineCount, 0);
    assert.equal(zh.isForeign, false);

    // Chinese with 1 English word -> 0 foreign lines
    const zhWithWord = detectForeignLyrics(makeLines(["我喜欢这种 feeling", "今天心情特别 happy"]));
    assert.equal(zhWithWord.foreignLineCount, 0);
    assert.equal(zhWithWord.isForeign, false);

    // Pure music -> isPureMusic: true, isForeign: false
    const pure = detectForeignLyrics([{ time: 5940000, originalLyric: "纯音乐，请欣赏", isInterlude: false }]);
    assert.equal(pure.isPureMusic, true);
    assert.equal(pure.isForeign, false);

    // Japanese kana >= 2 lines
    const ja = detectForeignLyrics(makeLines(["作词 : RADWIMPS", "夢灯籠が揺れる", "君の名前を呼ぶ"]));
    assert.equal(ja.foreignLineCount, 2);
    assert.equal(ja.isForeign, true);

    // Korean Hangul >= 2 lines
    const ko = detectForeignLyrics(makeLines(["오늘도 너를 생각해", "사랑한다는 말로"]));
    assert.equal(ko.foreignLineCount, 2);
    assert.equal(ko.isForeign, true);

    // English >= 2 lines
    const en = detectForeignLyrics(makeLines(["Hello darkness my old friend", "I have come to talk with you again"]));
    assert.equal(en.foreignLineCount, 2);
    assert.equal(en.isForeign, true);

    // Threshold configurability: 1 foreign line with threshold=2 vs threshold=1
    const singleEn = makeLines(["Only one English sentence here", "这一句是纯正的中文歌词"]);
    assert.equal(detectForeignLyrics(singleEn, { threshold: 2 }).isForeign, false);
    assert.equal(detectForeignLyrics(singleEn, { threshold: 1 }).isForeign, true);
  });

  it("checks official translation and romanization coverage", () => {
    const noTrans = [
      { originalLyric: "Line 1" },
      { originalLyric: "Line 2" },
      { originalLyric: "Line 3" },
      { originalLyric: "Line 4" },
    ];
    assert.equal(hasOfficialTranslation(noTrans), false);
    assert.equal(hasOfficialRomanization(noTrans), false);

    const withOne = cloneJson(noTrans);
    withOne[0].translatedLyric = "行1";
    assert.equal(hasOfficialTranslation(withOne), false); // 1/4 = 25% < 30% and < 2

    const withTwo = cloneJson(withOne);
    withTwo[1].translatedLyric = "行2";
    withTwo[0].romanLyric = "hang 1";
    withTwo[1].romanLyric = "hang 2";
    assert.equal(hasOfficialTranslation(withTwo), true);
    assert.equal(hasOfficialRomanization(withTwo), true);
  });
});

describe("sink/lyric-sink", () => {
  let env;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => {
    env.cleanup();
  });

  it("line mode writes window.currentLyrics, sets amend=true, and dispatches events", async () => {
    let granularity = "line";
    const sink = createLyricSink({
      getConfig: () => ({ translate: { streamGranularity: granularity } }),
      getPlayingSongId: () => "100",
    });

    globalThis.currentLyrics = {
      hash: "100-base",
      unsynced: false,
      lyrics: [
        { time: 1000, originalLyric: "Hello" },
        { time: 4000, originalLyric: "World" },
      ],
    };

    const lyricsEvents = [];
    const lbnEvents = [];
    const patchEvents = [];
    globalThis.document.addEventListener("lyrics-updated", (e) => lyricsEvents.push(e.detail));
    globalThis.document.addEventListener("lbn-lyrics-updated", (e) => lbnEvents.push(e.detail));
    globalThis.document.addEventListener("lyricforge-patch", (e) => patchEvents.push(e.detail));

    // char deltas must be ignored in line mode
    sink.pushStreamDelta({
      kind: "char",
      songId: "100",
      lineIndex: 0,
      field: "translatedLyric",
      append: "你",
      fullText: "你",
    });
    assert.equal(patchEvents.length, 0);

    sink.pushStreamDelta({
      kind: "line",
      songId: "100",
      lineIndex: 0,
      field: "translatedLyric",
      text: "你好",
    });
    sink.pushStreamDelta({ kind: "done", songId: "100", totalLines: 2 });

    await delay(280);
    assert.equal(globalThis.currentLyrics.lyrics[0].translatedLyric, "你好");
    assert.equal(globalThis.currentLyrics.amend, true);
    assert.ok(lyricsEvents.length >= 1);
    assert.equal(lyricsEvents[lyricsEvents.length - 1], globalThis.currentLyrics);
    assert.equal(lyricsEvents[lyricsEvents.length - 1].amend, true);
    assert.ok(lbnEvents.length >= 1);
    assert.equal(lbnEvents[lbnEvents.length - 1].amend, true);

    sink.dispose();
  });

  it("applyAlignedWords preserves concurrently written translatedLyric and romanLyric", () => {
    const sink = createLyricSink({
      getConfig: () => ({ translate: { streamGranularity: "line" } }),
      getPlayingSongId: () => "100",
    });

    const staleDetail = {
      hash: "100-orig",
      unsynced: false,
      lyrics: [
        { time: 1000, duration: 2000, originalLyric: "Hello" },
        { time: 4000, duration: 2000, originalLyric: "World" },
      ],
    };

    // Simulate concurrent translation/romanization already written into live window.currentLyrics
    globalThis.currentLyrics = {
      hash: "100-orig",
      unsynced: false,
      lyrics: [
        { time: 1000, duration: 2000, originalLyric: "Hello", translatedLyric: "你好", romanLyric: "ni hao" },
        { time: 4000, duration: 2000, originalLyric: "World", translatedLyric: "世界", romanLyric: "shi jie" },
      ],
    };

    const alignedByIndex = new Map([
      [0, [{ w: "Hel", t: 1000, d: 300 }, { w: "lo", t: 1300, d: 400 }]],
      [1, [{ w: "World", t: 4000, d: 500 }]],
    ]);

    const applied = sink.applyAlignedWords(staleDetail, alignedByIndex, { songId: "100" });
    assert.equal(applied, true);
    assert.ok(globalThis.currentLyrics.hash.startsWith("100-lf"));
    assert.ok(Array.isArray(globalThis.currentLyrics.lyrics[0].dynamicLyric));
    assert.equal(globalThis.currentLyrics.lyrics[0].translatedLyric, "你好");
    assert.equal(globalThis.currentLyrics.lyrics[0].romanLyric, "ni hao");
    assert.equal(globalThis.currentLyrics.lyrics[1].translatedLyric, "世界");
    assert.equal(globalThis.currentLyrics.lyrics[1].romanLyric, "shi jie");

    sink.dispose();
  });

  it("char mode throttles and merges patches within 40ms via window.RNPN.lyrics.patch", async () => {
    const patches = [];
    const lbnEvents = [];
    let rev = 1;
    const structure = 1;
    const trackToken = "tok.300";
    globalThis.document.addEventListener("lbn-lyrics-updated", (e) => lbnEvents.push(e.detail));

    globalThis.currentLyrics = {
      songId: "300",
      hash: "300-base",
      unsynced: false,
      lyrics: [{ time: 1000, originalLyric: "Hello" }],
    };

    const snapshot = () => ({
      songId: "300",
      revision: rev,
      structure,
      trackToken,
      unsynced: Boolean(globalThis.currentLyrics?.unsynced),
      rows: (globalThis.currentLyrics?.lyrics || []).map((l, i) => Object.assign({}, l, { rowId: `${structure}.${i}` })),
    });

    globalThis.RNPN = {
      apiVersion: 1,
      lyrics: {
        snapshot,
        patch: (req) => {
          if (req.revision !== rev || req.structure !== structure || req.trackToken !== trackToken) {
            return { requestId: "r:bad", accepted: false, revision: rev, reason: "stale", applied: Promise.resolve("stale") };
          }
          patches.push(req);
          const rows = globalThis.currentLyrics.lyrics.slice();
          for (const edit of req.edits) {
            const idx = Number(String(edit.rowId).split(".")[1]);
            rows[idx] = Object.assign({}, rows[idx], { [edit.field]: edit.value });
          }
          rev++;
          globalThis.currentLyrics = Object.assign({}, globalThis.currentLyrics, {
            lyrics: rows,
            amend: true,
          });
          globalThis.document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: globalThis.currentLyrics }));
          return { requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") };
        },
        replace: () => ({ requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") }),
      },
    };

    try {
      const sink = createLyricSink({
        getConfig: () => ({ general: { streamGranularity: "char" } }),
        getPlayingSongId: () => "300",
      });

      sink.pushStreamDelta({
        kind: "char",
        songId: "300",
        lineIndex: 0,
        field: "translatedLyric",
        append: "你",
        fullText: "你",
      });
      sink.pushStreamDelta({
        kind: "char",
        songId: "300",
        lineIndex: 0,
        field: "translatedLyric",
        append: "好",
        fullText: "你好",
      });

      await delay(70);
      assert.equal(patches.length, 1, "consecutive char deltas within 40ms should coalesce into 1 RNPN.lyrics.patch call");
      assert.equal(patches[0].songId, "300");
      assert.equal(patches[0].edits[0].rowId, "1.0");
      assert.equal(patches[0].edits[0].field, "translatedLyric");
      assert.equal(patches[0].edits[0].value, "你好");
      assert.equal(lbnEvents.length, 0, "partial char delta must not spam lbn-lyrics-updated");

      sink.pushStreamDelta({
        kind: "line",
        songId: "300",
        lineIndex: 0,
        field: "translatedLyric",
        text: "你好世界",
      });
      await delay(70);
      assert.equal(globalThis.currentLyrics.lyrics[0].translatedLyric, "你好世界");
      assert.equal(lbnEvents.length, 1, "line completion should trigger line-level lbn-lyrics-updated");

      sink.dispose();
    } finally {
      delete globalThis.RNPN;
    }
  });

  it("applyGeneratedLyrics marks line-level unsynced=true when hasTimestamps=false", () => {
    const sink = createLyricSink({
      getConfig: () => ({ translate: { streamGranularity: "line" } }),
      getPlayingSongId: () => "200",
    });

    const events = [];
    globalThis.document.addEventListener("lyrics-updated", (e) => events.push(e.detail));

    sink.applyGeneratedLyrics("200", "", ["第一句纯文本", "第二句纯文本"], false);
    assert.ok(globalThis.currentLyrics);
    assert.equal(globalThis.currentLyrics.hash, "200-lfgen");
    assert.equal(globalThis.currentLyrics.unsynced, true);
    assert.equal(globalThis.currentLyrics.lyrics.length, 2);
    assert.equal(globalThis.currentLyrics.lyrics[0].unsynced, true);
    assert.equal(globalThis.currentLyrics.lyrics[0].originalLyric, "第一句纯文本");
    assert.equal(events.length, 1);

    sink.dispose();
  });

  it("ignores stale applyAlignedWords after switching to another song without lyrics", () => {
    let playingSongId = "100";
    const sink = createLyricSink({
      getConfig: () => ({ translate: { streamGranularity: "line" } }),
      getPlayingSongId: () => playingSongId,
    });

    const staleDetail100 = {
      hash: "100-orig",
      unsynced: false,
      lyrics: [{ time: 1000, duration: 2000, originalLyric: "Old song line" }],
    };

    // Track changed to "999" (which has no lyrics yet)
    playingSongId = "999";
    globalThis.currentLyrics = null;

    const applied = sink.applyAlignedWords(
      staleDetail100,
      new Map([[0, [{ w: "Old", t: 1000, d: 300 }]]]),
      { songId: "100" }
    );
    assert.equal(applied, false);
    assert.equal(globalThis.currentLyrics, null);

    sink.dispose();
  });

  it("drops buffered char mode 40ms patches when track changes before timer fires", async () => {
    let playingSongId = "300";
    const patches = [];
    let rev = 1;
    globalThis.RNPN = {
      apiVersion: 1,
      lyrics: {
        snapshot: () =>
          globalThis.currentLyrics
            ? {
                songId: playingSongId,
                revision: rev,
                structure: 1,
                trackToken: `tok.${playingSongId}`,
                unsynced: false,
                rows: globalThis.currentLyrics.lyrics.map((l, i) => Object.assign({}, l, { rowId: `1.${i}` })),
              }
            : null,
        patch: (req) => {
          patches.push(req);
          rev++;
          return { requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") };
        },
        replace: () => ({ requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") }),
      },
    };

    try {
      const sink = createLyricSink({
        getConfig: () => ({ general: { streamGranularity: "char" } }),
        getPlayingSongId: () => playingSongId,
      });

      globalThis.currentLyrics = {
        songId: "300",
        hash: "300-base",
        unsynced: false,
        lyrics: [{ time: 1000, originalLyric: "Hello" }],
      };

      sink.pushStreamDelta({
        kind: "char",
        songId: "300",
        lineIndex: 0,
        field: "translatedLyric",
        append: "你",
        fullText: "你",
      });

      // Switch track before 40ms debounce timer fires
      playingSongId = "999";
      globalThis.currentLyrics = null;

      await delay(70);
      assert.equal(patches.length, 0, "stale RNPN.lyrics.patch must not be invoked after track switch");

      sink.dispose();
    } finally {
      delete globalThis.RNPN;
    }
  });
});

describe("ui/settings-panel lifecycle regression", () => {
  let prevDoc;
  let prevWin;
  let prevNative;

  function createMockDom() {
    const docTarget = new EventTarget();
    class MockClassList {
      constructor(el) {
        this.el = el;
      }
      _list() {
        return String(this.el.className || "").split(/\s+/).filter(Boolean);
      }
      add(...names) {
        const set = new Set(this._list());
        for (const n of names) set.add(n);
        this.el.className = Array.from(set).join(" ");
      }
      remove(...names) {
        const rm = new Set(names);
        this.el.className = this._list().filter((x) => !rm.has(x)).join(" ");
      }
      toggle(name, force) {
        const set = new Set(this._list());
        const has = set.has(name);
        const on = force === undefined ? !has : Boolean(force);
        if (on) set.add(name);
        else set.delete(name);
        this.el.className = Array.from(set).join(" ");
        return on;
      }
      contains(name) {
        return this._list().includes(name);
      }
    }

    class MockElement {
      constructor(tagName) {
        this.tagName = String(tagName || "div").toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.className = "";
        this.classList = new MockClassList(this);
        this._text = "";
        this._connected = false;
        this._target = new EventTarget();
        this.style = {
          setProperty: () => {},
          removeProperty: () => {},
        };
        this.disabled = false;
        this.checked = false;
        this.value = "";
      }
      get isConnected() {
        return this._connected || Boolean(this.parentNode && this.parentNode.isConnected);
      }
      set isConnected(val) {
        this._connected = Boolean(val);
      }
      get textContent() {
        if (this.children.length === 0) return this._text;
        return this._text + this.children.map((c) => c.textContent).join("");
      }
      set textContent(v) {
        this._text = String(v ?? "");
        this.children = [];
      }
      appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
      }
      insertBefore(child, ref) {
        child.parentNode = this;
        const idx = this.children.indexOf(ref);
        if (idx >= 0) this.children.splice(idx, 0, child);
        else this.children.push(child);
        return child;
      }
      remove() {
        if (this.parentNode) {
          this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
          this.parentNode = null;
        }
      }
      contains(node) {
        if (node === this) return true;
        return this.children.some((c) => c.contains(node));
      }
      addEventListener(t, fn, o) {
        this._target.addEventListener(t, fn, o);
      }
      removeEventListener(t, fn, o) {
        this._target.removeEventListener(t, fn, o);
      }
      dispatchEvent(ev) {
        return this._target.dispatchEvent(ev);
      }
      setAttribute() {}
      getAttribute() {
        return null;
      }
      querySelectorAll(cls) {
        const out = [];
        const wantClass = cls.startsWith(".") ? cls.slice(1) : "";
        const wantTag = !wantClass ? cls.toUpperCase() : "";
        const walk = (node) => {
          for (const c of node.children) {
            if ((wantClass && c.classList.contains(wantClass)) || (wantTag && c.tagName === wantTag)) {
              out.push(c);
            }
            walk(c);
          }
        };
        walk(this);
        return out;
      }
      querySelector(cls) {
        return this.querySelectorAll(cls)[0] || null;
      }
    }

    return {
      createElement: (tag) => new MockElement(tag),
      createElementNS: (_ns, tag) => new MockElement(tag),
      addEventListener: (t, fn, o) => docTarget.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => docTarget.removeEventListener(t, fn, o),
      dispatchEvent: (e) => docTarget.dispatchEvent(e),
      getElementById: () => null,
    };
  }

  beforeEach(() => {
    prevDoc = globalThis.document;
    prevWin = globalThis.window;
    prevNative = globalThis.betterncm_native;
    globalThis.document = createMockDom();
    globalThis.window = { LyricForge: null };
    globalThis.betterncm_native = {
      native_plugin: {
        getRegisteredAPIs: () => ["lyricforge.status"],
        call: () => JSON.stringify({ modelType: "nla_v3", modelReady: false, busy: false }),
      },
      fs: { exists: () => false, readDir: () => [] },
    };
  });

  afterEach(() => {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.betterncm_native = prevNative;
  });

  it("keeps polling alive while detached before initial mount, then binds window.LyricForge and enables topbar buttons once connected", async () => {
    let subscribeCount = 0;
    let unsubscribeCount = 0;
    const listeners = new Set();

    const panel = createSettingsPanel({
      getConfig: () => cloneJson(DEFAULT_CONFIG),
      updateConfig: () => cloneJson(DEFAULT_CONFIG),
      saveConfig: () => {},
      models,
      cache: { getCacheStats: () => ({ count: 0, cacheDir: "." }), clearCache: () => 0 },
      nativeBridge: {
        checkNativeAvailable: () => true,
        nativeCallJson: () => ({ modelType: "nla_v3", modelReady: false, busy: false }),
        getPlayingSongId: () => "888",
        getPaths: () => ({ modelsRoot: ".", cacheDir: "." }),
      },
      publicApi: null, // Created before onLoad finished
      events: null,
    });

    const titleEl = panel.querySelector(".lf-song-title");
    const actionBtns = panel.querySelector(".lf-topbar-actions").querySelectorAll("button");
    assert.equal(panel.isConnected, false);
    assert.equal(actionBtns.every((b) => b.disabled === true), true);

    // Wait > 800ms while still detached (must NOT prematurely destroy interval!)
    await delay(950);

    // Now onLoad completes and sets window.LyricForge, then BetterNCM mounts panel to DOM
    globalThis.window.LyricForge = {
      version: "0.1.0",
      getCurrentState: () => ({
        songId: "888",
        title: "Test Track",
        artist: "Tester",
        hasLyrics: true,
        isUnsynced: false,
        isPureMusic: false,
        hasKaraoke: false,
        tasks: { generate: "idle", align: "idle", translate: "idle", romanize: "idle" },
        cache: { generated: false, aligned: false, translated: false, romanized: false },
        error: "",
        hint: "",
      }),
      actions: { generate() {}, translate() {}, romanize() {}, realign() {}, cancel() {} },
      subscribe(fn) {
        subscribeCount++;
        listeners.add(fn);
        return () => {
          unsubscribeCount++;
          listeners.delete(fn);
        };
      },
    };
    panel.isConnected = true;

    await delay(900);
    assert.ok(subscribeCount >= 1, "topbar should subscribe once window.LyricForge becomes available");
    assert.equal(titleEl.textContent, "Test Track");
    assert.equal(actionBtns.some((b) => b.disabled === false), true, "topbar action buttons must become enabled");

    // Unmount after having been connected -> must cleanup interval and unsubscribe
    panel.isConnected = false;
    await delay(900);
    assert.ok(unsubscribeCount >= 1, "panel unmount after connection should unsubscribe topbar");
  });
});
