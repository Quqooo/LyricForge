import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import openaiChat from "../src/llm/protocols/openai-chat.js";
import openaiResponses from "../src/llm/protocols/openai-responses.js";
import gemini from "../src/llm/protocols/gemini.js";
import anthropic from "../src/llm/protocols/anthropic.js";
import { streamLlmRequest, isThinkingUnsupportedError } from "../src/llm/client.js";
import {
  DEFAULT_CONFIG,
  resolvePaths,
  loadConfig,
  updateConfig,
  saveConfig,
  _resetConfigForTest,
} from "../src/core/config.js";
import * as cache from "../src/core/cache.js";
import { syncNativeConfig } from "../src/core/native-bridge.js";

describe("LLM explicit thinkingLevel across all 4 protocols", () => {
  it("explicitly sends off/low/medium/high and omits on auto for openai-chat", () => {
    const baseEp = { protocol: "openai-chat", baseUrl: "https://api.example.com/v1", apiKey: "k", model: "gpt-5" };
    // Default (unspecified) must explicitly pass off -> reasoning_effort: "none"
    const defBody = JSON.parse(openaiChat.buildRequest({ endpoint: baseEp, userPrompt: "hi" }).body);
    assert.equal(defBody.reasoning_effort, "none");

    const lowBody = JSON.parse(
      openaiChat.buildRequest({ endpoint: { ...baseEp, thinkingLevel: "low" }, userPrompt: "hi" }).body
    );
    assert.equal(lowBody.reasoning_effort, "low");

    const highBody = JSON.parse(
      openaiChat.buildRequest({ endpoint: { ...baseEp, thinkingLevel: "high" }, userPrompt: "hi" }).body
    );
    assert.equal(highBody.reasoning_effort, "high");

    const autoBody = JSON.parse(
      openaiChat.buildRequest({ endpoint: { ...baseEp, thinkingLevel: "auto" }, userPrompt: "hi" }).body
    );
    assert.equal("reasoning_effort" in autoBody, false);
  });

  it("explicitly sends reasoning.effort for openai-responses", () => {
    const baseEp = { protocol: "openai-responses", baseUrl: "https://api.example.com/v1", apiKey: "k", model: "gpt-5" };
    const offBody = JSON.parse(openaiResponses.buildRequest({ endpoint: baseEp, userPrompt: "hi" }).body);
    assert.deepEqual(offBody.reasoning, { effort: "none" });

    const medBody = JSON.parse(
      openaiResponses.buildRequest({ endpoint: { ...baseEp, thinkingLevel: "medium" }, userPrompt: "hi" }).body
    );
    assert.deepEqual(medBody.reasoning, { effort: "medium" });

    const autoBody = JSON.parse(
      openaiResponses.buildRequest({ endpoint: { ...baseEp, thinkingLevel: "auto" }, userPrompt: "hi" }).body
    );
    assert.equal("reasoning" in autoBody, false);
  });

  it("explicitly sends thinkingBudget for Gemini 2.5 and thinkingLevel for Gemini 3", () => {
    const ep25 = { protocol: "gemini", baseUrl: "https://generativelanguage.googleapis.com", apiKey: "k", model: "gemini-2.5-flash" };
    const off25 = JSON.parse(gemini.buildRequest({ endpoint: ep25, userPrompt: "hi" }).body);
    assert.deepEqual(off25.generationConfig.thinkingConfig, { thinkingBudget: 0 });

    const med25 = JSON.parse(
      gemini.buildRequest({ endpoint: { ...ep25, thinkingLevel: "medium" }, userPrompt: "hi", maxTokens: 2048 }).body
    );
    assert.equal(med25.generationConfig.maxOutputTokens, 2048);
    assert.deepEqual(med25.generationConfig.thinkingConfig, { thinkingBudget: 8192 });

    const ep3 = { ...ep25, model: "gemini-3-flash-preview" };
    const off3 = JSON.parse(gemini.buildRequest({ endpoint: ep3, userPrompt: "hi" }).body);
    assert.deepEqual(off3.generationConfig.thinkingConfig, { thinkingLevel: "minimal" });

    const high3 = JSON.parse(
      gemini.buildRequest({ endpoint: { ...ep3, thinkingLevel: "high" }, userPrompt: "hi" }).body
    );
    assert.deepEqual(high3.generationConfig.thinkingConfig, { thinkingLevel: "high" });

    const auto25 = JSON.parse(
      gemini.buildRequest({ endpoint: { ...ep25, thinkingLevel: "auto" }, userPrompt: "hi" }).body
    );
    assert.equal(auto25.generationConfig, undefined);
  });

  it("explicitly sends thinking disabled/enabled and raises max_tokens above budget for anthropic", () => {
    const baseEp = { protocol: "anthropic", baseUrl: "https://api.anthropic.com", apiKey: "k", model: "claude-sonnet-4-5" };
    const offBody = JSON.parse(anthropic.buildRequest({ endpoint: baseEp, userPrompt: "hi" }).body);
    assert.deepEqual(offBody.thinking, { type: "disabled" });
    assert.equal(offBody.max_tokens, 4096);

    const highBody = JSON.parse(
      anthropic.buildRequest({ endpoint: { ...baseEp, thinkingLevel: "high" }, userPrompt: "hi", maxTokens: 4096 }).body
    );
    assert.deepEqual(highBody.thinking, { type: "enabled", budget_tokens: 10240 });
    assert.ok(highBody.max_tokens > 10240);

    const autoBody = JSON.parse(
      anthropic.buildRequest({ endpoint: { ...baseEp, thinkingLevel: "auto" }, userPrompt: "hi" }).body
    );
    assert.equal("thinking" in autoBody, false);
  });

  it("auto-retries without thinking field when default 'off' is rejected by a non-thinking endpoint", async () => {
    assert.equal(isThinkingUnsupportedError(400, "Unrecognized request argument: reasoning_effort"), true);
    assert.equal(isThinkingUnsupportedError(400, "Invalid API key"), false);

    const reqBodies = [];
    let callNum = 0;
    const res = await streamLlmRequest({
      endpoint: {
        protocol: "openai-chat",
        baseUrl: "http://127.0.0.1:3425/v1",
        apiKey: "k",
        model: "legacy-model",
        thinkingLevel: "off",
      },
      userPrompt: "hello",
      transport: {
        httpStart: async (req) => {
          callNum++;
          reqBodies.push(JSON.parse(req.body));
          return { ok: true, reqId: callNum };
        },
        httpPoll: async (reqId) => {
          if (reqId === 1) {
            return {
              ok: true,
              state: "done",
              status: 400,
              chunks: [JSON.stringify({ error: { message: "Unsupported parameter: reasoning_effort" } })],
            };
          }
          return {
            ok: true,
            state: "done",
            status: 200,
            chunks: [JSON.stringify({ choices: [{ message: { content: "ok-fallback" } }] })],
          };
        },
        httpCancel: async () => ({ ok: true }),
      },
    });

    assert.equal(reqBodies.length, 2);
    assert.equal(reqBodies[0].reasoning_effort, "none");
    assert.equal("reasoning_effort" in reqBodies[1], false);
    assert.equal(res.text, "ok-fallback");
  });
});

describe("configurable lyric & vocal cache limits (including unlimited=0)", () => {
  let tempRoot;
  let dataRoot;
  let prevNative;
  let prevBetterncm;
  let nativeCalls;

  beforeEach(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "lyricforge-lim-"));
    dataRoot = path.join(tempRoot, "BetterNCM");
    fs.mkdirSync(dataRoot, { recursive: true });
    prevNative = globalThis.betterncm_native;
    prevBetterncm = globalThis.betterncm;
    nativeCalls = [];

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
      native_plugin: {
        getRegisteredAPIs: () => ["lyricforge.status", "lyricforge.configure"],
        call: (id, args = []) => {
          nativeCalls.push({ id, args });
          return JSON.stringify({ ok: true });
        },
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

  it("defaults thinkingLevel to 'off' and cache limits to 500/30, and honors custom finite vs unlimited(0) pruning", async () => {
    assert.equal(DEFAULT_CONFIG.generate.endpoint.thinkingLevel, "off");
    assert.equal(DEFAULT_CONFIG.translate.endpoint.thinkingLevel, "off");
    assert.equal(DEFAULT_CONFIG.translate.romanizeEndpoint.thinkingLevel, "off");
    assert.equal(DEFAULT_CONFIG.cache.maxLyricCount, 500);
    assert.equal(DEFAULT_CONFIG.cache.maxVocalCount, 30);

    // Finite lyric limit = 2 -> writing 4 songs prunes down to 2
    updateConfig({ cache: { maxLyricCount: 2, maxVocalCount: 15 } });
    for (let i = 1; i <= 4; i++) {
      await cache.updateSongCacheBranch(`s-${i}`, (doc) => {
        doc.generated = { lrc: `line ${i}` };
        return doc;
      });
    }
    assert.equal(cache.getCacheStats().count, 2);
    assert.equal(cache.getCacheStats().maxLyricCount, 2);

    // Unlimited lyric limit = 0 -> writing 5 more songs keeps all without pruning
    updateConfig({ cache: { maxLyricCount: 0, maxVocalCount: 0 } });
    await saveConfig();
    for (let i = 5; i <= 9; i++) {
      await cache.updateSongCacheBranch(`s-${i}`, (doc) => {
        doc.generated = { lrc: `line ${i}` };
        return doc;
      });
    }
    assert.equal(cache.getCacheStats().count, 7);
    assert.equal(cache.getCacheStats().maxLyricCount, 0);
    assert.equal(cache.getCacheStats().maxVocalCount, 0);

    // syncNativeConfig forwards maxVocalCacheFiles: 0 (unlimited)
    syncNativeConfig();
    const cfgCall = nativeCalls.find((c) => c.id === "lyricforge.configure");
    assert.ok(cfgCall);
    const payload = JSON.parse(cfgCall.args[0]);
    assert.equal(payload.maxVocalCacheFiles, 0);

    // Reloading config preserves unlimited (0) and thinkingLevel
    updateConfig({ generate: { endpoint: { thinkingLevel: "high" } } });
    await saveConfig();
    const reloaded = await loadConfig();
    assert.equal(reloaded.cache.maxLyricCount, 0);
    assert.equal(reloaded.cache.maxVocalCount, 0);
    assert.equal(reloaded.generate.endpoint.thinkingLevel, "high");
  });
});
