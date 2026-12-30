import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import { DEFAULT_CONFIG } from "../src/core/config.js";
import * as cache from "../src/core/cache.js";
import * as parser from "../src/core/lyric-parser.js";
import {
  parseTtmlTimeMs,
  parseAmllTtml,
  matchAmllTranslationsToLyrics,
  buildAmllUrl,
  createAmllClient,
} from "../src/amll/index.js";
import {
  installFetchInterceptor,
  uninstallFetchInterceptor,
  clearSongMetaFlagsForTest,
} from "../src/sink/fetch-interceptor.js";
import { installPublicApi } from "../src/sink/public-api.js";
import { getAmllPublicState, getCapabilitiesPublicState } from "../src/index.js";

const SAMPLE_TTML = `<?xml version="1.0" encoding="utf-8"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
  <body>
    <div>
      <p begin="00:10.000" end="00:13.500" ttm:agent="v1">
        <span begin="00:10.000" end="00:10.600">Hello</span> <span begin="00:10.650" end="00:11.500">world</span>
        <span ttm:role="x-bg" begin="00:11.800" end="00:13.200"><span begin="00:11.800" end="00:12.400">oh</span> <span begin="00:12.500" end="00:13.200">yeah</span><span ttm:role="x-translation" xml:lang="zh-CN">哦耶</span></span>
        <span ttm:role="x-translation" xml:lang="en">English</span>
        <span ttm:role="x-translation" xml:lang="zh-CN">你好世界</span>
        <span ttm:role="x-roman">he-lo world</span>
      </p>
      <p begin="00:15.000" end="00:18.000" ttm:agent="v1">
        <span begin="00:15.000" end="00:16.000">歌</span><span begin="00:16.000" end="00:17.500">词</span>
        <span ttm:role="x-bg" begin="00:17.500" end="00:18.000"><span begin="00:17.500" end="00:18.000">(和声)</span></span>
        <span ttm:role="x-translation" xml:lang="zh-Hans">简体译文</span>
      </p>
    </div>
  </body>
</tt>`;

describe("AMLL TTML parser & bgVocalMode", () => {
  it("parses all TTML timestamp variants accurately", () => {
    assert.equal(parseTtmlTimeMs("00:10.250"), 10250);
    assert.equal(parseTtmlTimeMs("01:02:03.456"), 3723456);
    assert.equal(parseTtmlTimeMs("12.5s"), 12500);
    assert.equal(parseTtmlTimeMs("500ms"), 500);
    assert.equal(parseTtmlTimeMs("5.2"), 5200);
    assert.equal(parseTtmlTimeMs(""), -1);
  });

  it("ignores x-bg by default, preserves spaces between English spans, and prefers zh translation", () => {
    const res = parseAmllTtml(SAMPLE_TTML, { bgVocalMode: "ignore" });
    assert.equal(res.ok, true);
    assert.equal(res.hasKaraoke, true);
    assert.equal(res.hasTranslation, true);
    assert.equal(res.hasRomanization, true);
    assert.equal(res.lines.length, 2);

    assert.equal(res.lines[0].originalLyric, "Hello world");
    assert.equal(res.lines[0].translatedLyric, "你好世界");
    assert.equal(res.lines[0].romanLyric, "he-lo world");
    assert.equal(res.lines[0].dynamicLyric.length, 2);
    assert.equal(res.lines[0].dynamicLyric[0].word, "Hello ");
    assert.equal(res.lines[0].dynamicLyric[1].word, "world");

    assert.equal(res.lines[1].originalLyric, "歌词");
    assert.equal(res.lines[1].translatedLyric, "简体译文");
    assert.ok(res.yrc.includes("(10000,600,0)Hello "));
  });

  it("appends x-bg in parentheses at line end when bgVocalMode='inline' without double-wrapping", () => {
    const res = parseAmllTtml(SAMPLE_TTML, { bgVocalMode: "inline" });
    assert.equal(res.ok, true);
    assert.equal(res.lines.length, 2);
    assert.equal(res.lines[0].originalLyric, "Hello world (oh yeah)");
    assert.equal(res.lines[0].translatedLyric, "你好世界 (哦耶)");
    // Second line already has parens "(和声)" -> must not become "((和声))"
    assert.equal(res.lines[1].originalLyric, "歌词 (和声)");
  });

  it("splits x-bg into independent sorted lines when bgVocalMode='separate'", () => {
    const res = parseAmllTtml(SAMPLE_TTML, { bgVocalMode: "separate" });
    assert.equal(res.ok, true);
    assert.equal(res.lines.length, 4);
    assert.equal(res.lines[0].originalLyric, "Hello world");
    assert.equal(res.lines[1].originalLyric, "(oh yeah)");
    assert.equal(res.lines[1].time, 11800);
    assert.equal(res.lines[1].translatedLyric, "(哦耶)");
    assert.equal(res.lines[2].originalLyric, "歌词");
    assert.equal(res.lines[3].originalLyric, "(和声)");
  });
});

describe("AMLL client mirror fallback & 404 negative cache", () => {
  it("builds mirror and custom URLs safely", () => {
    assert.equal(
      buildAmllUrl("123456", "dimeta"),
      "https://amll.mirror.dimeta.top/api/db/ncm-lyrics/123456.ttml"
    );
    assert.equal(
      buildAmllUrl("123456", "custom", "https://my.cdn/amll/{id}.ttml"),
      "https://my.cdn/amll/123456.ttml"
    );
    assert.equal(buildAmllUrl("local_abc", "dimeta"), "");
  });

  it("caches 404 misses and falls back to secondary mirror on 5xx errors", async () => {
    const requestedUrls = [];
    let nextId = 1;
    const reqMap = new Map();

    const transport = {
      async httpStart(req) {
        requestedUrls.push(req.url);
        const id = nextId++;
        reqMap.set(id, req.url);
        return { ok: true, reqId: id };
      },
      async httpPoll(id) {
        const url = reqMap.get(id) || "";
        if (url.includes("40404")) {
          return { ok: true, state: "done", status: 404, chunks: ["Not Found"] };
        }
        if (url.includes("dimeta")) {
          return { ok: true, state: "done", status: 502, chunks: ["Bad Gateway"] };
        }
        return { ok: true, state: "done", status: 200, chunks: [SAMPLE_TTML] };
      },
      async httpCancel() {
        return { ok: true };
      },
    };

    const client = createAmllClient({
      getConfig: () => ({ amll: { enabled: true, mirror: "dimeta" }, proxy: { mode: "system" } }),
      transport,
    });

    // 1. 404 should stop immediately and hit negative cache on second call
    const miss1 = await client.fetchTrackTtml("40404");
    assert.equal(miss1.ok, false);
    assert.equal(miss1.notFound, true);
    const miss2 = await client.fetchTrackTtml("40404");
    assert.equal(miss2.cachedNotFound, true);
    assert.equal(requestedUrls.filter((u) => u.includes("40404")).length, 1);

    // 2. 502 on dimeta should fall back to bikonoo and succeed
    const hit = await client.fetchTrackTtml("2039120674");
    assert.equal(hit.ok, true);
    assert.equal(hit.mirror, "bikonoo");
    assert.ok(hit.ttml.includes("Hello"));
  });
});

describe("AMLL defaults & fetch-interceptor priority matrix", () => {
  let tmpDir;
  let prevWin;
  let prevNative;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-amll-fetch-"));
    cache.setCacheDir(tmpDir);
    clearSongMetaFlagsForTest();
    prevWin = globalThis.window;
    prevNative = globalThis.betterncm_native;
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
    globalThis.window = prevWin;
    globalThis.betterncm_native = prevNative;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("matches exact requested AMLL config defaults", () => {
    assert.equal(DEFAULT_CONFIG.amll.enabled, false);
    assert.equal(DEFAULT_CONFIG.amll.preferOverAlign, true);
    assert.equal(DEFAULT_CONFIG.amll.priority, "official");
    assert.equal(DEFAULT_CONFIG.amll.bgVocalMode, "ignore");
  });

  it("respects official vs amll priority and keeps manual edits highest priority", async () => {
    await cache.updateSongCacheBranch("888", (doc) => {
      doc.amll = { ttml: SAMPLE_TTML, mirror: "dimeta", savedAt: Date.now() };
      return doc;
    });

    let activeCfg = {
      align: { enabled: true, modelType: "nla_v3" },
      amll: { enabled: true, priority: "official", preferOverAlign: true, bgVocalMode: "ignore" },
    };

    let serverPayload = {
      code: 200,
      lrc: { version: 1, lyric: "[00:01.00]Official Line" },
      yrc: { version: 1, lyric: "[1000,500](1000,500,0)Official" },
    };

    globalThis.window = {
      location: { origin: "https://music.163.com" },
      fetch: async () => new Response(JSON.stringify(serverPayload), { status: 200 }),
    };

    installFetchInterceptor({
      getConfig: () => activeCfg,
      cache,
      parser,
    });

    // 1. Official priority + official has YRC -> keep official untouched
    const r1 = await (await globalThis.window.fetch("https://music.163.com/api/song/lyric/v1?id=888")).json();
    assert.equal(r1.lrc.lyric, "[00:01.00]Official Line");
    assert.ok(r1.yrc.lyric.includes("Official"));

    // 2. Official priority + official has NO YRC + preferOverAlign=true -> inject AMLL YRC & tlyric
    serverPayload = { code: 200, lrc: { version: 1, lyric: "[00:01.00]Official LRC Only" } };
    const r2 = await (await globalThis.window.fetch("https://music.163.com/api/song/lyric/v1?id=888")).json();
    assert.ok(r2.yrc.lyric.includes("Hello "));
    assert.ok(r2.tlyric.lyric.includes("你好世界"));

    // 3. AMLL priority + official has YRC -> override official with AMLL
    activeCfg.amll.priority = "amll";
    serverPayload = {
      code: 200,
      lrc: { version: 1, lyric: "[00:01.00]Official Line" },
      yrc: { version: 1, lyric: "[1000,500](1000,500,0)Official" },
    };
    const r3 = await (await globalThis.window.fetch("https://music.163.com/api/song/lyric/v1?id=888")).json();
    assert.ok(r3.yrc.lyric.includes("Hello "));

    // 4. Manual edit always overrides AMLL even when priority='amll'
    await cache.updateSongCacheBranch("888", (doc) => {
      doc.generated = {
        lrc: "[00:01.000]User Manual Lyric",
        plainLines: ["User Manual Lyric"],
        hasTimestamps: true,
        manual: true,
        mode: "manual",
      };
      return doc;
    });
    const r4 = await (await globalThis.window.fetch("https://music.163.com/api/song/lyric/v1?id=888")).json();
    assert.equal(r4.lrc.lyric, "[00:01.000]User Manual Lyric");
  });

  it("exposes window.LyricForge.isAmllEnabled() and getAmllState() for RNPN-Native", () => {
    let cfg = {
      general: { enabled: true },
      amll: {
        enabled: false,
        preferOverAlign: true,
        priority: "official",
        bgVocalMode: "ignore",
      },
    };
    globalThis.window = {};
    const api = installPublicApi({
      getState: () => ({ enabled: cfg.general.enabled, amll: getAmllPublicState(cfg) }),
      getAmllState: () => getAmllPublicState(cfg),
    });

    assert.equal(globalThis.window.LyricForge, api);
    assert.equal(api.isAmllEnabled(), false);
    assert.deepEqual(api.getAmllState(), {
      enabled: false,
      configured: false,
      pluginEnabled: true,
      preferOverAlign: true,
      priority: "official",
      bgVocalMode: "ignore",
    });

    cfg.amll.enabled = true;
    cfg.amll.priority = "amll";
    cfg.amll.bgVocalMode = "inline";
    assert.equal(api.isAmllEnabled(), true);
    assert.deepEqual(api.getAmllState(), {
      enabled: true,
      configured: true,
      pluginEnabled: true,
      preferOverAlign: true,
      priority: "amll",
      bgVocalMode: "inline",
    });
    assert.equal(api.getCurrentState().amll.enabled, true);

    // Master switch off disables effective AMLL status while preserving configured=true
    cfg.general.enabled = false;
    assert.equal(api.isAmllEnabled(), false);
    assert.equal(api.getAmllState().configured, true);
    assert.equal(api.getAmllState().pluginEnabled, false);
  });

  it("exposes sanitized window.LyricForge.isEnabled() and getCapabilities() without leaking secrets", () => {
    const cfg = {
      general: { enabled: true, streamGranularity: "char" },
      amll: {
        enabled: true,
        preferOverAlign: true,
        priority: "official",
        bgVocalMode: "separate",
        customUrlTemplate: "https://secret.example/{id}.ttml",
      },
      align: { enabled: true, modelType: "nla_v3" },
      generate: {
        auto: true,
        route: "cloud_asr",
        localAsrModel: "qwen3_asr",
        cloudAsr: {
          protocol: "openai-audio",
          baseUrl: "https://api.openai.com/v1",
          apiKey: "sk-secret-asr-key",
          model: "whisper-1",
        },
        endpoint: {
          protocol: "gemini",
          baseUrl: "https://generativelanguage.googleapis.com",
          apiKey: "sk-secret-gen-key",
          model: "gemini-2.5-flash",
        },
      },
      translate: {
        autoTranslate: true,
        autoRomanize: false,
        romanizeIndependent: true,
        endpoint: {
          protocol: "openai-responses",
          baseUrl: "https://api.openai.com/v1",
          apiKey: "sk-secret-trans-key",
          model: "gpt-4o-mini",
        },
        romanizeEndpoint: {
          protocol: "openai-chat",
          baseUrl: "https://api.openai.com/v1",
          apiKey: "",
          model: "gpt-4o-mini",
        },
      },
    };
    const nativeStatus = {
      modelType: "nla_v3",
      modelReady: true,
      models: {
        nla_v3: { ready: true },
        qwen3_asr: { ready: false },
      },
    };

    globalThis.window = {};
    const api = installPublicApi({
      getState: () => ({
        enabled: cfg.general.enabled,
        capabilities: getCapabilitiesPublicState(cfg, nativeStatus),
      }),
      getAmllState: () => getAmllPublicState(cfg),
      getCapabilities: () => getCapabilitiesPublicState(cfg, nativeStatus),
    });

    assert.equal(api.isEnabled(), true);
    const caps = api.getCapabilities();
    assert.equal(caps.enabled, true);
    assert.equal(caps.streamGranularity, "char");
    assert.equal(caps.amll.enabled, true);
    assert.equal(caps.amll.bgVocalMode, "separate");
    assert.deepEqual(caps.align, {
      enabled: true,
      configured: true,
      modelType: "nla_v3",
      ready: true,
    });
    assert.deepEqual(caps.generate, {
      auto: true,
      autoConfigured: true,
      route: "cloud_asr",
      ready: true,
    });
    assert.deepEqual(caps.translate, {
      autoTranslate: true,
      autoTranslateConfigured: true,
      autoRomanize: false,
      autoRomanizeConfigured: false,
      translateReady: true,
      romanizeReady: false,
    });
    assert.equal(caps.canGenerate, true);
    assert.equal(caps.canTranslate, true);
    assert.equal(caps.canRomanize, false);
    assert.equal(caps.canAlign, true);

    // Ensure no API keys, URLs, or custom templates leak into the public snapshot
    const serialized = JSON.stringify(caps);
    assert.equal(serialized.includes("sk-secret"), false);
    assert.equal(serialized.includes("secret.example"), false);
    assert.equal(serialized.includes("api.openai.com"), false);

    // Switching generate route to local_asr reflects qwen3_asr readiness (false)
    cfg.generate.route = "local_asr";
    assert.equal(api.getCapabilities().canGenerate, false);
    nativeStatus.models.qwen3_asr.ready = true;
    assert.equal(api.getCapabilities().canGenerate, true);

    // Master switch off disables all effective flags while keeping configured values
    cfg.general.enabled = false;
    const disabledCaps = api.getCapabilities();
    assert.equal(api.isEnabled(), false);
    assert.equal(disabledCaps.canGenerate, false);
    assert.equal(disabledCaps.canTranslate, false);
    assert.equal(disabledCaps.canAlign, false);
    assert.equal(disabledCaps.align.enabled, false);
    assert.equal(disabledCaps.align.configured, true);
    assert.equal(disabledCaps.generate.auto, false);
    assert.equal(disabledCaps.generate.autoConfigured, true);
  });

  it("supports AMLL translation language selection and independent translation/romanization matching", () => {
    assert.equal(DEFAULT_CONFIG.generate.useAmll, false);
    assert.equal(DEFAULT_CONFIG.generate.amllPriority, "official");
    assert.equal(DEFAULT_CONFIG.translate.useAmllTranslation, false);
    assert.equal(DEFAULT_CONFIG.translate.amllTranslationPriority, "official");
    assert.equal(DEFAULT_CONFIG.translate.useAmllRomanization, false);
    assert.equal(DEFAULT_CONFIG.translate.amllRomanizationPriority, "official");
    assert.equal(DEFAULT_CONFIG.translate.amllTranslationLang, "zh-CN");

    const multiLangTtml = `<?xml version="1.0" encoding="utf-8"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
  <body>
    <div>
      <p begin="00:01.000" end="00:03.000">
        <span begin="00:01.000" end="00:02.000">Hello</span>
        <span begin="00:02.000" end="00:03.000">world</span>
        <span ttm:role="x-translation" xml:lang="zh-CN">你好世界</span>
        <span ttm:role="x-translation" xml:lang="zh-TW">你好世界（繁）</span>
        <span ttm:role="x-translation" xml:lang="ja">こんにちは世界</span>
        <span ttm:role="x-roman">ha lo wo ru do</span>
      </p>
    </div>
  </body>
</tt>`;

    const zhCn = parseAmllTtml(multiLangTtml, { translationLang: "zh-CN" });
    assert.equal(zhCn.lines[0].translatedLyric, "你好世界");

    const zhTw = parseAmllTtml(multiLangTtml, { translationLang: "zh-TW" });
    assert.equal(zhTw.lines[0].translatedLyric, "你好世界（繁）");

    const ja = parseAmllTtml(multiLangTtml, { translationLang: "ja" });
    assert.equal(ja.lines[0].translatedLyric, "こんにちは世界");

    const ko = parseAmllTtml(multiLangTtml, { translationLang: "ko" });
    assert.equal(ko.lines[0].translatedLyric, undefined);

    const target = [{ time: 1150, duration: 2000, originalLyric: "Hello world" }];
    // Independent translation only
    const mTrans = matchAmllTranslationsToLyrics(target, multiLangTtml, {
      translationLang: "zh-TW",
      needTranslate: true,
      needRomanize: false,
    });
    assert.equal(mTrans.translatedApplied, true);
    assert.equal(mTrans.romanizedApplied, false);
    assert.equal(mTrans.translatedLines["0"], "你好世界（繁）");

    // Independent romanization only
    const mRoman = matchAmllTranslationsToLyrics(target, multiLangTtml, {
      translationLang: "ko",
      needTranslate: false,
      needRomanize: true,
    });
    assert.equal(mRoman.translatedApplied, false);
    assert.equal(mRoman.romanizedApplied, true);
    assert.equal(mRoman.romanizedLines["0"], "ha lo wo ru do");

    // Missing requested language triggers clean fallback (translatedApplied = false)
    const mMissLang = matchAmllTranslationsToLyrics(target, multiLangTtml, {
      translationLang: "ko",
      needTranslate: true,
      needRomanize: false,
    });
    assert.equal(mMissLang.translatedApplied, false);

    // AMLL priority overrides existing official translation when overrideTranslation=true
    const targetWithOfficial = [
      { time: 1150, duration: 2000, originalLyric: "Hello world", translatedLyric: "官方旧译" },
    ];
    const mKeepOfficial = matchAmllTranslationsToLyrics(targetWithOfficial, multiLangTtml, {
      translationLang: "zh-CN",
      needTranslate: true,
      overrideTranslation: false,
    });
    assert.equal(mKeepOfficial.translatedApplied, false);
    const mOverrideOfficial = matchAmllTranslationsToLyrics(targetWithOfficial, multiLangTtml, {
      translationLang: "zh-CN",
      needTranslate: true,
      overrideTranslation: true,
    });
    assert.equal(mOverrideOfficial.translatedApplied, true);
    assert.equal(mOverrideOfficial.translatedLines["0"], "你好世界");
  });
});
