import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import { setTimeout as delay } from "node:timers/promises";

import {
  installFetchInterceptor,
  uninstallFetchInterceptor,
  getSongMetaFlags,
  clearSongMetaFlagsForTest,
} from "../src/sink/fetch-interceptor.js";
import { createLyricSink } from "../src/sink/lyric-sink.js";
import { createSettingsPanel } from "../src/ui/settings-panel.js";
import * as cache from "../src/core/cache.js";
import * as parser from "../src/core/lyric-parser.js";
import { streamLlmRequest, extractErrorMessage } from "../src/llm/client.js";
import { createTaggedStreamParser } from "../src/llm/stream-parser.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

describe("challenger regression: fetch-interceptor & cache shapes", () => {
  let tmpDir;
  let prevWindow;
  let prevBetterncmNative;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-challenger-fetch-"));
    cache.setCacheDir(tmpDir);
    clearSongMetaFlagsForTest();

    prevWindow = globalThis.window;
    prevBetterncmNative = globalThis.betterncm_native;

    globalThis.betterncm_native = {
      fs: {
        exists: (p) => fs.existsSync(p),
        mkdir: (p) => fs.mkdirSync(p, { recursive: true }),
        readFileText: (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""),
        writeFileText: (p, t) => {
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, t, "utf8");
        },
        readDir: (d) => (fs.existsSync(d) ? fs.readdirSync(d).map((x) => path.join(d, x)) : []),
        getProperties: (p) => (fs.existsSync(p) ? { size: fs.statSync(p).size } : null),
        remove: (p) => fs.rmSync(p, { force: true }),
      },
    };
  });

  afterEach(() => {
    uninstallFetchInterceptor();
    globalThis.window = prevWindow;
    globalThis.betterncm_native = prevBetterncmNative;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("injects cloud-shape string lrc/tlyric/yrc and records -400 meta flags without leaking tlyric on unsynced lyrics", async () => {
    const lrcStr = "[00:01.00]Hello\n[00:05.00]World";
    const entries = parser.parseLrcEntries(lrcStr);
    const lrcHash = parser.computeLrcHash(entries, false);

    await cache.updateSongCacheBranch("200", (doc) => {
      doc.aligned = {
        nla_v3: {
          lrcHash,
          partial: false,
          totalLines: 2,
          lines: {
            "0": [{ w: "Hello", t: 1000, d: 500 }],
            "1": [{ w: "World", t: 5000, d: 500 }],
          },
        },
      };
      doc.translated = {
        lrcHash,
        lines: { "0": "你好", "1": "世界" },
      };
      return doc;
    });

    await cache.updateSongCacheBranch("300", (doc) => {
      doc.generated = {
        lrc: "Unsynced line one\nUnsynced line two",
        plainLines: ["Unsynced line one", "Unsynced line two"],
        hasTimestamps: false,
      };
      doc.translated = {
        lrcHash: parser.computeLrcHash(
          [{ originalLyric: "Unsynced line one" }, { originalLyric: "Unsynced line two" }],
          true
        ),
        lines: { "0": "无轴译文1", "1": "无轴译文2" },
      };
      return doc;
    });

    globalThis.window = {
      location: { origin: "https://music.163.com" },
      fetch: async (url) => {
        if (url.includes("id=200")) {
          return new Response(JSON.stringify({ code: 200, lrc: lrcStr }), { status: 200 });
        }
        if (url.includes("id=300")) {
          return new Response(JSON.stringify({ code: 200, data: -400 }), { status: 200 });
        }
        return new Response(JSON.stringify({ code: 200, data: -400 }), { status: 200 });
      },
    };

    installFetchInterceptor({
      getConfig: () => ({ align: { enabled: true, modelType: "nla_v3" } }),
      cache,
      parser,
    });

    // 1. Cloud shape string injection
    const r200 = await (await globalThis.window.fetch("https://music.163.com/api/cloud/lyric/get?id=200")).json();
    assert.equal(typeof r200.yrc, "string");
    assert.equal(typeof r200.tlyric, "string");
    assert.ok(r200.tlyric.includes("你好"));

    // 2. -400 with cached unsynced generated lyrics: injects lrc, skips tlyric at fetch stage
    const r300 = await (await globalThis.window.fetch("https://music.163.com/api/song/lyric/v1?id=300")).json();
    assert.equal(r300.lrc.lyric, "Unsynced line one\nUnsynced line two");
    assert.equal(r300.tlyric, undefined);

    // 3. -400 without cache records code400 & noOfficialLyrics flags
    await globalThis.window.fetch("https://music.163.com/api/song/lyric/v1?id=404");
    const flags = getSongMetaFlags("404");
    assert.equal(flags?.code400, true);
    assert.equal(flags?.noOfficialLyrics, true);
  });
});

describe("challenger regression: LLM SSE split-CR, abort isolation & stream-parser", () => {
  it("handles CRLF split across chunks and suppresses stale chunks after AbortSignal", async () => {
    const ctrl = new AbortController();
    let poll = 0;
    const deltas = [];

    const p = streamLlmRequest({
      endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "magpie", model: "m" },
      userPrompt: "hi",
      signal: ctrl.signal,
      minPollMs: 5,
      maxPollMs: 10,
      transport: {
        httpStart: async () => ({ ok: true, reqId: 1 }),
        httpCancel: async () => ({ ok: true }),
        httpPoll: async () => {
          poll++;
          if (poll === 1) {
            return { ok: true, state: "streaming", status: 200, chunks: ['data: {"choices":[{"delta":{"content":"OK"}}]}\r'] };
          }
          if (poll === 2) {
            return { ok: true, state: "streaming", status: 200, chunks: ['\n\r\ndata: {"choices":[{"delta":{"content":"2"}}]}\n\n'] };
          }
          ctrl.abort();
          return { ok: true, state: "streaming", status: 200, chunks: ['data: {"choices":[{"delta":{"content":"STALE"}}]}\n\n'] };
        },
      },
      onTextDelta: (t) => deltas.push(t),
    });

    await assert.rejects(p, (err) => Boolean(err?.isCancelled));
    assert.deepEqual(deltas, ["OK", "2"]);
  });

  it("extracts nested error message from CodeArts/OpenAI-style 400 payload", () => {
    const raw = JSON.stringify({
      error: {
        message: "CodeArts: request param validation error ... ChatCompletionContentPartImageParam",
        type: "upstream_error",
      },
    });
    assert.ok(extractErrorMessage(raw).includes("CodeArts: request param validation error"));
  });

  it("tagged stream parser ignores code fences and handles emoji surrogate output cleanly", () => {
    const out = [];
    const sp = createTaggedStreamParser({
      songId: "em-1",
      totalLines: 2,
      onDelta: (d) => out.push(d),
    });
    sp.push("```lrc\r\n[0|T] 🎵音乐");
    sp.push("开始\r\n[1|R] la ");
    sp.push("la\r\n```");
    sp.finish();

    const lines = out.filter((d) => d.kind === "line");
    assert.deepEqual(
      lines.map((l) => [l.lineIndex, l.field, l.text]),
      [
        [0, "translatedLyric", "🎵音乐开始"],
        [1, "romanLyric", "la la"],
      ]
    );
  });
});

describe("challenger regression: static Chrome 91, M3 stub & zero-legacy-code constraints", () => {
  function walkFiles(dir) {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (["node_modules", ".build", "dist", "third_party", ".git"].includes(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walkFiles(full));
      else out.push(full);
    }
    return out;
  }

  it("uses zero Chrome 92+ JS/CSS features and zero legacy lyricaligner.* runtime code", () => {
    const srcFiles = walkFiles(path.join(REPO_ROOT, "src"));
    const nativeFiles = walkFiles(path.join(REPO_ROOT, "native"));

    for (const f of srcFiles) {
      const text = fs.readFileSync(f, "utf8");
      assert.equal(/\.\s*at\s*\(/.test(text), false, `${path.relative(REPO_ROOT, f)} must not use .at()`);
      assert.equal(/\bObject\.hasOwn\b/.test(text), false, `${path.relative(REPO_ROOT, f)} must not use Object.hasOwn`);
      assert.equal(/\bstructuredClone\b/.test(text), false, `${path.relative(REPO_ROOT, f)} must not use structuredClone`);
    }

    for (const f of [...srcFiles, ...nativeFiles]) {
      const codeOnly = fs
        .readFileSync(f, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      assert.equal(/lyricaligner\./i.test(codeOnly), false, `${path.relative(REPO_ROOT, f)} contains legacy lyricaligner. call`);
      assert.equal(/LyricAlignCache/.test(codeOnly), false, `${path.relative(REPO_ROOT, f)} contains LyricAlignCache`);
    }

    const css = fs.readFileSync(path.join(REPO_ROOT, "style.css"), "utf8");
    assert.equal(/:has\s*\(/.test(css), false);
    assert.equal(/@starting-style/.test(css), false);
    assert.equal(/color\s*\(\s*from\b/.test(css), false);

    // Verify onTrackChanged cancels align & clears char buffer
    const indexJs = fs.readFileSync(path.join(REPO_ROOT, "src/index.js"), "utf8");
    const trackFn = indexJs.slice(indexJs.indexOf("function onTrackChanged"), indexJs.indexOf("function observeStoreTrackChanges"));
    assert.ok(trackFn.includes("align?.stopAll"), "onTrackChanged must cancel align");
    assert.ok(trackFn.includes("sink?.clearCharBuffer"), "onTrackChanged must clear char buffer");
  });
});

describe("challenger regression: track-switch race guards (applyAlignedWords & char timer)", () => {
  let prevDoc;
  let prevWin;
  let prevCurrentLyrics;

  beforeEach(() => {
    prevDoc = globalThis.document;
    prevWin = globalThis.window;
    prevCurrentLyrics = globalThis.currentLyrics;
    const target = new EventTarget();
    globalThis.document = {
      dispatchEvent: (e) => target.dispatchEvent(e),
      addEventListener: (t, fn, o) => target.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => target.removeEventListener(t, fn, o),
    };
    globalThis.window = globalThis;
    globalThis.currentLyrics = null;
  });

  afterEach(() => {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.currentLyrics = prevCurrentLyrics;
  });

  it("blocks delayed applyAlignedWords when playing songId already changed to a no-lyrics track", () => {
    let activeId = "1001";
    const sink = createLyricSink({
      getConfig: () => ({ translate: { streamGranularity: "line" } }),
      getPlayingSongId: () => activeId,
    });

    const detailA = {
      songId: "1001",
      hash: "1001-orig",
      unsynced: false,
      lyrics: [{ time: 1000, duration: 1500, originalLyric: "Song A" }],
    };
    const alignedMap = new Map([[0, [{ w: "Song A", t: 1000, d: 500 }]]]);

    // Switch to song 1002 (no lyrics, so window.currentLyrics is null)
    activeId = "1002";
    globalThis.currentLyrics = null;

    const applied = sink.applyAlignedWords(detailA, alignedMap, { songId: "1001" });
    assert.equal(applied, false);
    assert.equal(globalThis.currentLyrics, null);
    sink.dispose();
  });

  it("suppresses stale 40ms char RNPN.lyrics.patch after track switch or clearCharBuffer", async () => {
    let activeId = "2001";
    const patches = [];
    let rev = 1;
    globalThis.RNPN = {
      apiVersion: 1,
      lyrics: {
        snapshot: () =>
          globalThis.currentLyrics
            ? {
                songId: activeId,
                revision: rev,
                structure: 1,
                trackToken: `tok.${activeId}`,
                unsynced: false,
                rows: globalThis.currentLyrics.lyrics.map((l, i) => Object.assign({}, l, { rowId: `1.${i}` })),
              }
            : null,
        patch: (req) => {
          patches.push(req);
          rev++;
          return { requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") };
        },
        replace: () => {
          rev++;
          return { requestId: `r:${rev}`, accepted: true, revision: rev, applied: Promise.resolve("applied") };
        },
      },
    };

    try {
      const sink = createLyricSink({
        getConfig: () => ({ general: { streamGranularity: "char" } }),
        getPlayingSongId: () => activeId,
      });

      globalThis.currentLyrics = {
        songId: "2001",
        hash: "2001-orig",
        lyrics: [{ time: 1000, originalLyric: "Line 0" }],
      };

      sink.pushStreamDelta(
        { kind: "char", songId: "2001", lineIndex: 0, field: "translatedLyric", append: "A", fullText: "A" },
        { granularity: "char" }
      );

      // Switch to 2002 before 40ms timer fires
      activeId = "2002";
      globalThis.currentLyrics = {
        songId: "2002",
        hash: "2002-orig",
        lyrics: [{ time: 1000, originalLyric: "New Song" }],
      };

      await delay(70);
      assert.equal(patches.some((p) => p.songId === "2001"), false);

      // Also test explicit clearCharBuffer() while staying on same song
      sink.pushStreamDelta(
        { kind: "char", songId: "2002", lineIndex: 0, field: "translatedLyric", append: "B", fullText: "B" },
        { granularity: "char" }
      );
      sink.clearCharBuffer();
      await delay(70);
      assert.equal(patches.length, 0);

      sink.dispose();
    } finally {
      delete globalThis.RNPN;
    }
  });
});

describe("challenger regression: UI settings-panel delayed mount lifecycle", () => {
  let prevDoc;
  let prevWin;

  function makeMockNode(tag) {
    const node = {
      tagName: String(tag || "div").toUpperCase(),
      className: "",
      textContent: "",
      style: {
        setProperty(k, v) { this[k] = v; },
      },
      children: [],
      isConnected: false,
      disabled: false,
      type: "",
      value: "",
      checked: false,
      placeholder: "",
      classList: {
        _set: new Set(),
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) this._set.delete(c);
            else this._set.add(c);
          } else if (force) this._set.add(c);
          else this._set.delete(c);
        },
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      setAttribute() {},
      addEventListener() {},
      removeEventListener() {},
      contains() { return false; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { top: 100, bottom: 130 }; },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
    };
    return node;
  }

  beforeEach(() => {
    prevDoc = globalThis.document;
    prevWin = globalThis.window;
    globalThis.document = {
      createElement: (tag) => makeMockNode(tag),
      createElementNS: (_ns, tag) => makeMockNode(tag),
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll: () => [],
    };
    globalThis.window = { innerHeight: 900 };
  });

  afterEach(() => {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  });

  it("survives >800ms pre-mount delay, binds late publicApi on connect, and unsubscribes on disconnect", async () => {
    let lateApi = null;
    let subscribeCalls = 0;
    let unsubscribeCalls = 0;
    let listenerFn = null;

    const panel = createSettingsPanel({
      getConfig: () => ({ generate: { endpoint: {} }, translate: { endpoint: {} }, align: {} }),
      updateConfig: () => {},
      saveConfig: () => {},
      models: { MODEL_PROFILES: {}, getActiveProfile: () => ({ id: "nla_v3", mirrors: {} }), getActiveModelDir: () => "" },
      cache: { getCacheStats: () => ({ count: 0, cacheDir: "" }) },
      nativeBridge: { checkNativeAvailable: () => false },
      publicApi: null,
      getPublicApi: () => lateApi,
      events: { emit() {} },
    });

    // Panel starts detached (isConnected=false); wait >800ms before mounting
    assert.equal(panel.isConnected, false);
    await delay(950);

    // Late publicApi becomes ready and panel mounts
    lateApi = {
      version: "0.1.0",
      getCurrentState: () => ({
        songId: "555",
        title: "Mounted Track",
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
        subscribeCalls++;
        listenerFn = fn;
        return () => { unsubscribeCalls++; };
      },
    };
    panel.isConnected = true;

    // Wait for 800ms poll to detect connection & attach lateApi
    await delay(950);
    assert.equal(subscribeCalls, 1, "panel must not prematurely clear timer before first mount");
    assert.equal(typeof listenerFn, "function");

    // Now detach after having been connected -> must clean up & unsubscribe
    panel.isConnected = false;
    await delay(950);
    assert.equal(unsubscribeCalls, 1, "panel must unsubscribe once disconnected after mount");
  });
});
