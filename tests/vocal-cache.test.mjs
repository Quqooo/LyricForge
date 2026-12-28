import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  resolvePaths,
  getPaths,
  loadConfig,
  _resetConfigForTest,
} from "../src/core/config.js";
import * as cache from "../src/core/cache.js";
import { createGenerator } from "../src/llm/generator.js";

describe("vocal separation cache (JS integration)", () => {
  let tempRoot;
  let dataRoot;
  let prevNative;
  let prevBetterncm;

  beforeEach(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "lyricforge-vc-"));
    dataRoot = path.join(tempRoot, "BetterNCM");
    fs.mkdirSync(dataRoot, { recursive: true });
    prevNative = globalThis.betterncm_native;
    prevBetterncm = globalThis.betterncm;

    globalThis.betterncm_native = {
      app: { datapath: () => dataRoot },
      fs: {
        exists: (p) => fs.existsSync(p),
        mkdir: (p) => fs.mkdirSync(p, { recursive: true }),
        readFileText: (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""),
        writeFileText: (p, txt) => {
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, txt, "utf8");
        },
        readDir: (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).map((n) => path.join(dir, n)) : []),
        remove: (p) => {
          if (fs.existsSync(p)) fs.rmSync(p, { force: true });
        },
        getProperties: (p) => (fs.existsSync(p) ? { size: fs.statSync(p).size } : null),
      },
    };
    globalThis.betterncm = undefined;

    await resolvePaths();
    await loadConfig();
    cache.setCacheDir("");
    cache.setVocalCacheDir("");
  });

  afterEach(() => {
    cache.setCacheDir("");
    cache.setVocalCacheDir("");
    _resetConfigForTest({
      dataRoot: "",
      forgeRoot: "",
      cacheDir: "",
      vocalCacheDir: "",
      modelsRoot: "",
      runtimeDir: "",
      ncmAudioCacheDir: "",
    });
    globalThis.betterncm_native = prevNative;
    globalThis.betterncm = prevBetterncm;
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("creates vocal_cache directory, reports stats, preserves vocals on lyric clear, and clears selectively via branch='vocal'", async () => {
    const paths = getPaths();
    assert.ok(paths.vocalCacheDir.endsWith("\\LyricForge\\vocal_cache"));
    assert.equal(fs.existsSync(paths.vocalCacheDir), true);

    await cache.updateSongCacheBranch("1001", (doc) => {
      doc.generated = { lrc: "test", plainLines: ["test"], hasTimestamps: false };
      return doc;
    });

    const v1 = path.join(paths.vocalCacheDir, "1001__nvs-m-v1__16000.wav");
    const v2 = path.join(paths.vocalCacheDir, "2002__nvs-p-v5__16000.wav");
    fs.writeFileSync(v1, Buffer.alloc(1024, 1));
    fs.writeFileSync(v2, Buffer.alloc(2048, 2));

    const stats1 = cache.getCacheStats();
    assert.equal(stats1.count, 1);
    assert.equal(stats1.vocalCount, 2);
    assert.equal(stats1.vocalBytes, 3072);

    // Clearing lyric cache (branch='all') must preserve vocal_cache WAVs for regeneration reuse
    cache.clearCache({ branch: "all", songId: "1001" });
    assert.equal(fs.existsSync(v1), true);
    assert.equal(fs.existsSync(v2), true);

    // Clearing vocal cache for a single songId removes only matching prefix
    const removedOne = cache.clearCache({ branch: "vocal", songId: "1001" });
    assert.equal(removedOne, 1);
    assert.equal(fs.existsSync(v1), false);
    assert.equal(fs.existsSync(v2), true);

    // Clearing all vocal cache removes remaining entries
    const removedRest = cache.clearCache({ branch: "vocal" });
    assert.equal(removedRest, 1);
    assert.equal(fs.existsSync(v2), false);
    assert.equal(cache.getVocalCacheStats().count, 0);
  });

  it("forwards vocalCacheDir to both local_asr and cloud_audio requests", async () => {
    const localReqs = [];
    const httpReqs = [];
    const vDir = getPaths().vocalCacheDir;

    const genLocal = createGenerator({
      getConfig: () => ({
        generate: { route: "local_asr", useVocalSep: true, nvsModel: "nvs-m-v1", localAsrModel: "sense_voice" },
        align: { numThreads: 2 },
      }),
      cache,
      sink: { applyGeneratedLyrics() {} },
      nativeBridge: {
        getPlayingSongId: () => "vc-local",
        resolveAudioSource: () => ({ audioPath: "C:\\a.flac" }),
        getPaths: () => getPaths(),
      },
      localAsrTransport: {
        start: async (req) => {
          localReqs.push(req);
          return { ok: true, jobId: 1 };
        },
        poll: async () => ({ ok: true, state: "done", lines: [{ index: 0, startMs: 0, endMs: 1000, text: "hi" }] }),
        cancel: async () => ({ ok: true }),
      },
    });
    await genLocal.generateTrack({ songId: "vc-local", force: true });
    assert.equal(localReqs[0].vocalCacheDir, vDir);

    const genCloud = createGenerator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        generate: {
          route: "cloud_audio",
          useVocalSep: true,
          nvsModel: "nvs-p-v5",
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k", model: "m" },
        },
      }),
      cache,
      sink: { applyGeneratedLyrics() {} },
      nativeBridge: {
        getPlayingSongId: () => "vc-cloud",
        getPlayingSongMeta: () => ({ songId: "vc-cloud" }),
        resolveAudioSource: () => ({ audioPath: "C:\\b.flac" }),
        getPaths: () => getPaths(),
      },
      transport: {
        httpStart: async (req) => {
          httpReqs.push(req);
          return { ok: true, reqId: 1 };
        },
        httpPoll: async () => ({
          ok: true,
          state: "done",
          status: 200,
          headers: { "content-type": "application/json" },
          chunks: [JSON.stringify({ choices: [{ message: { content: "line one" } }] })],
        }),
        httpCancel: async () => ({ ok: true }),
      },
    });
    await genCloud.generateTrack({ songId: "vc-cloud", force: true });
    assert.equal(httpReqs[0].audioSource.vocalCacheDir, vDir);
  });
});
