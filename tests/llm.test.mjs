import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { isAudioUnsupportedError } from "../src/llm/client.js";
import { createTaggedStreamParser } from "../src/llm/stream-parser.js";
import { createTranslator } from "../src/llm/translator.js";
import { createGenerator } from "../src/llm/generator.js";
import * as lyricParser from "../src/core/lyric-parser.js";

function feedTaggedParser(parser, chunks) {
  const push = parser.push || parser.feed || parser.write;
  const finish = parser.finish || parser.end || parser.flush;
  assert.equal(typeof push, "function", "parser must expose push/feed method");
  for (const c of chunks) {
    push.call(parser, c);
  }
  if (typeof finish === "function") {
    finish.call(parser);
  }
}

function createMockNativeHttp(handlerFn) {
  let nextReqId = 1;
  const activeReqs = new Map();
  const startedRequests = [];
  const cancelledReqIds = [];

  const callJson = (id, args = []) => {
    if (id === "lyricforge.http_start") {
      const req = JSON.parse(args[0]);
      const reqId = nextReqId++;
      startedRequests.push(req);
      const plan = handlerFn(req, reqId, startedRequests.length - 1);
      activeReqs.set(reqId, {
        pollIndex: 0,
        polls: plan.polls || [],
      });
      return { ok: true, reqId };
    }
    if (id === "lyricforge.http_poll") {
      const reqId = Number(args[0]);
      const entry = activeReqs.get(reqId);
      if (!entry) {
        return { ok: false, reqId, state: "cancelled", status: 0, chunks: [], error: "NOT_FOUND", errorCode: "NOT_FOUND" };
      }
      const step = entry.polls[Math.min(entry.pollIndex, entry.polls.length - 1)] || {
        ok: true,
        reqId,
        state: "done",
        status: 200,
        headers: {},
        chunks: [],
        error: "",
        errorCode: "",
      };
      entry.pollIndex++;
      return Object.assign({ ok: true, reqId, headers: {}, error: "", errorCode: "" }, step);
    }
    if (id === "lyricforge.http_cancel") {
      const reqId = Number(args[0]);
      cancelledReqIds.push(reqId);
      activeReqs.delete(reqId);
      return { ok: true };
    }
    return { ok: true };
  };

  return {
    startedRequests,
    cancelledReqIds,
    nativeBridge: {
      checkNativeAvailable: () => true,
      nativeCall: (id, args) => JSON.stringify(callJson(id, args)),
      nativeCallJson: callJson,
      resolveAudioSource: (songId) => ({
        audioPath: `C:\\mock\\${songId}.mp3`,
        isEncryptedNcm: false,
        cacheSize: 512000,
      }),
      getPlayingSongId: () => "song-1",
      getPlayingSongMeta: () => ({ songId: "song-1", title: "Mock Song", artist: "Tester", album: "Test" }),
    },
  };
}

function createMemoryCache() {
  const docs = new Map();
  return {
    docs,
    readSongCache(songId) {
      return docs.get(songId) || null;
    },
    async updateSongCacheBranch(songId, mutator) {
      const base = docs.get(songId) || { v: 2, songId, updatedAt: 0 };
      const cloned = JSON.parse(JSON.stringify(base));
      const next = mutator(cloned) || cloned;
      next.updatedAt = Date.now();
      docs.set(songId, next);
      return next;
    },
  };
}

function createRecordingStateStore() {
  const calls = [];
  const store = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return undefined;
        return (...args) => {
          calls.push({ prop: String(prop), args });
        };
      },
    }
  );
  return { calls, store };
}

describe("llm/stream-parser ([行号|T] / [行号|R])", () => {
  it("parses split chunks across [12|T] tag, space separator, CRLF, fences, and malformed lines", () => {
    const deltas = [];
    const parser = createTaggedStreamParser({
      songId: "s-10",
      totalLines: 15,
      onDelta: (d) => deltas.push(d),
    });

    feedTaggedParser(parser, [
      "```text\r\n",
      "这是一行废话说明\r\n",
      "[12|",
      "T",
      "]",
      " ",
      "第",
      "十二句\r\n",
      "[12|R] di shi ",
      "er ju\n",
      "[999|T] 越界行或容错\n",
      "[0|T]第零句无空格\n",
      "```\n",
    ]);

    const char12 = deltas.filter((d) => d.kind === "char" && d.lineIndex === 12 && d.field === "translatedLyric");
    assert.ok(char12.length >= 2);
    // Separator space right after "]" must NOT leak into first char delta
    assert.equal(char12[0].append, "第");
    assert.equal(char12[0].fullText, "第");

    const lines = deltas.filter((d) => d.kind === "line");
    assert.deepEqual(
      lines.map((d) => ({ lineIndex: d.lineIndex, field: d.field, text: d.text })),
      [
        { lineIndex: 12, field: "translatedLyric", text: "第十二句" },
        { lineIndex: 12, field: "romanLyric", text: "di shi er ju" },
        { lineIndex: 0, field: "translatedLyric", text: "第零句无空格" },
      ]
    );
    assert.ok(deltas.some((d) => d.kind === "done"));
  });

  it("flushes final line even without trailing newline", () => {
    const deltas = [];
    const parser = createTaggedStreamParser({
      songId: "s-11",
      totalLines: 2,
      onDelta: (d) => deltas.push(d),
    });
    feedTaggedParser(parser, ["[0|T] 尾行无换行"]);
    const line = deltas.find((d) => d.kind === "line" && d.lineIndex === 0);
    assert.ok(line);
    assert.equal(line.text, "尾行无换行");
  });
});

describe("llm/client isAudioUnsupportedError", () => {
  it("detects HTTP 4xx audio unsupported errors and ignores unrelated failures", () => {
    assert.equal(isAudioUnsupportedError(400, '{"error":{"message":"This model does not support input_audio"}}'), true);
    assert.equal(isAudioUnsupportedError(422, "unknown variant `input_audio`, expected `text`"), true);
    assert.equal(isAudioUnsupportedError(415, "Unsupported media type: audio/mp3"), true);
    assert.equal(isAudioUnsupportedError(404, "inlineData mimeType audio/mp3 not supported"), true);

    assert.equal(isAudioUnsupportedError(401, "Invalid API key for audio"), false);
    assert.equal(isAudioUnsupportedError(429, "Rate limit exceeded"), false);
    assert.equal(isAudioUnsupportedError(400, "Maximum context length exceeded"), false);
    assert.equal(isAudioUnsupportedError(500, "Internal server error input_audio"), false);
  });
});

describe("llm 4 protocols (URL, headers, payload, SSE & non-SSE fallback)", () => {
  const protocolCases = [
    {
      name: "openai-chat",
      endpoint: { protocol: "openai-chat", baseUrl: "https://api.example.com/v1/", apiKey: "sk-chat", model: "gpt-4o-mini" },
      expectedUrl: "https://api.example.com/v1/chat/completions",
      checkHeaders: (h) => assert.equal(h.Authorization, "Bearer sk-chat"),
      checkTextBody: (b) => {
        assert.equal(b.model, "gpt-4o-mini");
        assert.equal(b.stream, true);
        assert.ok(Array.isArray(b.messages));
      },
      checkAudioBody: (b) => {
        const userMsg = b.messages.find((m) => m.role === "user");
        assert.ok(Array.isArray(userMsg.content));
        const audioPart = userMsg.content.find((p) => p.type === "input_audio");
        assert.ok(audioPart);
        assert.equal(audioPart.input_audio.data, "{{AUDIO_BASE64}}");
        assert.equal(audioPart.input_audio.format, "mp3");
      },
      sseChunks: [
        'data: {"choices":[{"delta":{"content":"[0|T] "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"你好\\n"}}]}\n\n',
        "data: [DONE]\n\n",
      ],
      nonStreamJson: { choices: [{ message: { content: "[0|T] 你好" } }] },
    },
    {
      name: "openai-responses",
      endpoint: { protocol: "openai-responses", baseUrl: "https://api.example.com/v1/responses", apiKey: "sk-resp", model: "gpt-4.1" },
      expectedUrl: "https://api.example.com/v1/responses",
      checkHeaders: (h) => assert.equal(h.Authorization, "Bearer sk-resp"),
      checkTextBody: (b) => {
        assert.equal(b.model, "gpt-4.1");
        assert.equal(b.stream, true);
        assert.ok(b.input);
      },
      checkAudioBody: (b) => {
        const parts = b.input[0].content;
        const audioPart = parts.find((p) => p.type === "input_audio");
        assert.ok(audioPart);
        assert.equal(audioPart.input_audio.data, "{{AUDIO_BASE64}}");
      },
      sseChunks: [
        'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"[0|T] 你好\\n"}\n\n',
        'event: response.completed\ndata: {"type":"response.completed"}\n\n',
      ],
      nonStreamJson: { output_text: "[0|T] 你好" },
    },
    {
      name: "gemini",
      endpoint: { protocol: "gemini", baseUrl: "https://generativelanguage.googleapis.com", apiKey: "gm-key", model: "gemini-2.5-flash" },
      expectedUrl: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse",
      checkHeaders: (h) => assert.equal(h["x-goog-api-key"], "gm-key"),
      checkTextBody: (b) => {
        assert.ok(Array.isArray(b.contents));
      },
      checkAudioBody: (b) => {
        const parts = b.contents[0].parts;
        const audioPart = parts.find((p) => p.inlineData);
        assert.ok(audioPart);
        assert.equal(audioPart.inlineData.mimeType, "audio/mp3");
        assert.equal(audioPart.inlineData.data, "{{AUDIO_BASE64}}");
      },
      sseChunks: [
        'data: {"candidates":[{"content":{"parts":[{"text":"internal thought","thought":true},{"text":"[0|T] 你好\\n"}]}}]}\n\n',
      ],
      nonStreamJson: {
        candidates: [{ content: { parts: [{ text: "ignore me", thought: true }, { text: "[0|T] 你好" }] } }],
      },
    },
    {
      name: "anthropic",
      endpoint: { protocol: "anthropic", baseUrl: "https://api.anthropic.com", apiKey: "ant-key", model: "claude-sonnet-4-5" },
      expectedUrl: "https://api.anthropic.com/v1/messages",
      checkHeaders: (h) => {
        assert.equal(h["x-api-key"], "ant-key");
        assert.equal(h["anthropic-version"], "2023-06-01");
      },
      checkTextBody: (b) => {
        assert.equal(b.model, "claude-sonnet-4-5");
        assert.equal(b.stream, true);
        assert.ok(b.max_tokens >= 1024);
      },
      checkAudioBody: (b) => {
        const audioPart = b.messages[0].content.find((p) => p.type === "input_audio");
        assert.ok(audioPart);
        assert.equal(audioPart.source.type, "base64");
        assert.equal(audioPart.source.media_type, "audio/mp3");
        assert.equal(audioPart.source.data, "{{AUDIO_BASE64}}");
      },
      sseChunks: [
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"[0|T] 你好\\n"}}\n\n',
        'event: message_stop\ndata: {"type":"message_stop"}\n\n',
      ],
      nonStreamJson: { content: [{ type: "text", text: "[0|T] 你好" }] },
    },
  ];

  for (const tc of protocolCases) {
    it(`builds request and extracts SSE & non-SSE text for ${tc.name}`, async () => {
      for (const mode of ["sse", "non-sse", "audio"]) {
        const deltas = [];
        const cache = createMemoryCache();
        const { store } = createRecordingStateStore();
        const { startedRequests, nativeBridge } = createMockNativeHttp(() => ({
          polls:
            mode === "non-sse"
              ? [{ state: "done", status: 200, headers: { "content-type": "application/json" }, chunks: [JSON.stringify(tc.nonStreamJson)] }]
              : [{ state: "streaming", status: 200, headers: { "content-type": "text/event-stream" }, chunks: tc.sseChunks }, { state: "done", status: 200, chunks: [] }],
        }));

        const translator = createTranslator({
          getConfig: () => ({
            proxy: { mode: "system", url: "" },
            generate: { audioSampleRate: 16000, audioBitrateKbps: 40 },
            translate: {
              autoTranslate: true,
              autoRomanize: false,
              foreignLineThreshold: 1,
              attachAudio: mode === "audio",
              streamGranularity: "line",
              endpoint: tc.endpoint,
              romanizeIndependent: false,
              romanizeEndpoint: tc.endpoint,
              translatePrompt: "",
              romanizePrompt: "",
              combinedPrompt: "",
            },
          }),
          cache,
          sink: {
            pushStreamDelta: (d) => deltas.push(d),
          },
          nativeBridge,
          parser: lyricParser,
          stateStore: store,
        });

        await translator.translateTrack({
          songId: `s-${tc.name}-${mode}`,
          detail: {
            hash: `s-${tc.name}-orig`,
            unsynced: false,
            lyrics: [{ time: 1000, originalLyric: "Hello world" }],
          },
          force: true,
          needTranslate: true,
          needRomanize: false,
        });

        assert.equal(startedRequests.length, 1);
        const req = startedRequests[0];
        assert.equal(req.url, tc.expectedUrl);
        tc.checkHeaders(req.headers);
        const parsedBody = JSON.parse(req.body);
        if (mode === "audio") {
          assert.ok(req.audioSource);
          tc.checkAudioBody(parsedBody);
        } else {
          assert.equal(req.audioSource ?? null, null);
          tc.checkTextBody(parsedBody);
        }

        const lineDelta = deltas.find((d) => d.kind === "line" && d.field === "translatedLyric");
        assert.ok(lineDelta, `${tc.name} (${mode}) must emit translated line delta`);
        assert.equal(lineDelta.text, "你好");
      }
    });
  }
});

describe("llm/translator orchestration, endpoint check, and audio fallback", () => {
  it("validates isEndpointReady for remote vs loopback endpoints", () => {
    const translator = createTranslator({
      getConfig: () => ({}),
      cache: createMemoryCache(),
      sink: { pushStreamDelta: () => {} },
      nativeBridge: createMockNativeHttp(() => ({ polls: [] })).nativeBridge,
      parser: lyricParser,
    });

    assert.equal(translator.isEndpointReady({ baseUrl: "", model: "gpt-4o", apiKey: "sk-1" }), false);
    assert.equal(translator.isEndpointReady({ baseUrl: "https://api.openai.com/v1", model: "", apiKey: "sk-1" }), false);
    assert.equal(translator.isEndpointReady({ baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", apiKey: "" }), false);
    assert.equal(translator.isEndpointReady({ baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", apiKey: "sk-1" }), true);
    assert.equal(translator.isEndpointReady({ baseUrl: "http://127.0.0.1:3425/v1", model: "group/deepseek-flash", apiKey: "" }), true);
    assert.equal(translator.isEndpointReady({ baseUrl: "http://localhost:11434/v1", model: "qwen2.5", apiKey: "" }), true);
    assert.equal(translator.isEndpointReady({ baseUrl: "http://[::1]:8080/v1", model: "local", apiKey: "" }), true);
  });

  it("skips silently in auto mode and surfaces error in force mode when endpoint is not ready", async () => {
    const { startedRequests, nativeBridge } = createMockNativeHttp(() => ({ polls: [] }));
    const { store, calls } = createRecordingStateStore();
    const translator = createTranslator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        translate: {
          autoTranslate: true,
          autoRomanize: false,
          foreignLineThreshold: 1,
          attachAudio: false,
          streamGranularity: "line",
          endpoint: { protocol: "openai-chat", baseUrl: "https://api.openai.com/v1", apiKey: "", model: "gpt-4o-mini" },
          romanizeIndependent: false,
          romanizeEndpoint: {},
        },
      }),
      cache: createMemoryCache(),
      sink: { pushStreamDelta: () => {} },
      nativeBridge,
      parser: lyricParser,
      stateStore: store,
    });

    const detail = {
      hash: "nr-1",
      unsynced: false,
      lyrics: [
        { time: 1000, originalLyric: "Hello darkness" },
        { time: 4000, originalLyric: "My old friend" },
      ],
    };

    const autoRes = await translator.translateTrack({ songId: "nr-1", detail, force: false, needTranslate: true, needRomanize: false });
    assert.equal(startedRequests.length, 0);
    assert.equal(autoRes?.reason, "endpoint_not_ready");
    assert.equal(calls.length, 0, "auto mode must skip silently without setting error state");

    const forceRes = await translator.translateTrack({ songId: "nr-1", detail, force: true, needTranslate: true, needRomanize: false });
    assert.equal(startedRequests.length, 0);
    assert.equal(forceRes?.ok, false);
    assert.ok(calls.some((c) => JSON.stringify(c.args).includes("error")), "force mode must report error state");
  });

  it("auto-falls back to text-only request when attachAudio is rejected by upstream", async () => {
    const cache = createMemoryCache();
    const deltas = [];
    const { store } = createRecordingStateStore();
    const { startedRequests, nativeBridge } = createMockNativeHttp((_req, _id, idx) => {
      if (idx === 0) {
        return {
          polls: [
            {
              state: "done",
              status: 400,
              chunks: ['{"error":{"message":"unknown variant input_audio"}}'],
            },
          ],
        };
      }
      return {
        polls: [
          {
            state: "done",
            status: 200,
            chunks: ['data: {"choices":[{"delta":{"content":"[0|T] 回退成功\\n"}}]}\n\ndata: [DONE]\n\n'],
          },
        ],
      };
    });

    const translator = createTranslator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        generate: { audioSampleRate: 16000, audioBitrateKbps: 40 },
        translate: {
          autoTranslate: true,
          autoRomanize: false,
          foreignLineThreshold: 1,
          attachAudio: true,
          streamGranularity: "line",
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "magpie", model: "group/deepseek-flash" },
          romanizeIndependent: false,
          romanizeEndpoint: {},
          translatePrompt: "",
          romanizePrompt: "",
          combinedPrompt: "",
        },
      }),
      cache,
      sink: { pushStreamDelta: (d) => deltas.push(d) },
      nativeBridge,
      parser: lyricParser,
      stateStore: store,
    });

    await translator.translateTrack({
      songId: "fb-1",
      detail: {
        hash: "fb-1-orig",
        unsynced: false,
        lyrics: [{ time: 1000, originalLyric: "Hello world" }],
      },
      force: true,
      needTranslate: true,
      needRomanize: false,
    });

    assert.equal(startedRequests.length, 2);
    assert.ok(startedRequests[0].audioSource);
    assert.ok(startedRequests[0].body.includes("{{AUDIO_BASE64}}"));
    assert.equal(startedRequests[1].audioSource ?? null, null);
    assert.equal(startedRequests[1].body.includes("{{AUDIO_BASE64}}"), false);
    assert.equal(deltas.find((d) => d.kind === "line")?.text, "回退成功");
    assert.equal(cache.readSongCache("fb-1").translated.lines["0"], "回退成功");
  });

  it("merges translate+romanize into 1 request when sharing endpoint, and splits into 2 when romanizeIndependent=true", async () => {
    const lyrics = [
      { time: 0, originalLyric: "作词 : Test" }, // meta line skipped in prompt numbering
      { time: 1000, originalLyric: "Hello world" },
    ];

    // Case 1: Merged single request
    const cacheMerged = createMemoryCache();
    const deltasMerged = [];
    const mockMerged = createMockNativeHttp(() => ({
      polls: [
        {
          state: "done",
          status: 200,
          chunks: [
            'data: {"choices":[{"delta":{"content":"[0|T] 你好世界\\n[0|R] he lou wo er de\\n"}}]}\n\n',
            "data: [DONE]\n\n",
          ],
        },
      ],
    }));

    const tMerged = createTranslator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        translate: {
          autoTranslate: true,
          autoRomanize: true,
          foreignLineThreshold: 1,
          attachAudio: false,
          streamGranularity: "line",
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k", model: "m1" },
          romanizeIndependent: false,
          romanizeEndpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k2", model: "m2" },
          translatePrompt: "",
          romanizePrompt: "",
          combinedPrompt: "",
        },
      }),
      cache: cacheMerged,
      sink: { pushStreamDelta: (d) => deltasMerged.push(d) },
      nativeBridge: mockMerged.nativeBridge,
      parser: lyricParser,
      stateStore: createRecordingStateStore().store,
    });

    await tMerged.translateTrack({
      songId: "m-1",
      detail: { hash: "m-1", unsynced: false, lyrics },
      force: true,
      needTranslate: true,
      needRomanize: true,
    });

    assert.equal(mockMerged.startedRequests.length, 1);
    const savedMerged = cacheMerged.readSongCache("m-1");
    assert.equal(savedMerged.translated.lines["1"], "你好世界");
    assert.equal(savedMerged.romanized.lines["1"], "he lou wo er de");

    // Case 2: Split dual requests when romanizeIndependent=true
    const cacheSplit = createMemoryCache();
    const mockSplit = createMockNativeHttp((req) => {
      const body = JSON.parse(req.body);
      const isRoman = body.model === "m-roman";
      const line = isRoman ? "[0|R] ni hao\\n" : "[0|T] 你好\\n";
      return {
        polls: [
          {
            state: "done",
            status: 200,
            chunks: [`data: {"choices":[{"delta":{"content":"${line}"}}]}\n\ndata: [DONE]\n\n`],
          },
        ],
      };
    });

    const tSplit = createTranslator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        translate: {
          autoTranslate: true,
          autoRomanize: true,
          foreignLineThreshold: 1,
          attachAudio: false,
          streamGranularity: "line",
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k1", model: "m-trans" },
          romanizeIndependent: true,
          romanizeEndpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k2", model: "m-roman" },
          translatePrompt: "",
          romanizePrompt: "",
          combinedPrompt: "",
        },
      }),
      cache: cacheSplit,
      sink: { pushStreamDelta: () => {} },
      nativeBridge: mockSplit.nativeBridge,
      parser: lyricParser,
      stateStore: createRecordingStateStore().store,
    });

    await tSplit.translateTrack({
      songId: "s-split",
      detail: { hash: "s-split", unsynced: false, lyrics },
      force: true,
      needTranslate: true,
      needRomanize: true,
    });

    assert.equal(mockSplit.startedRequests.length, 2);
    const modelsUsed = mockSplit.startedRequests.map((r) => JSON.parse(r.body).model).sort();
    assert.deepEqual(modelsUsed, ["m-roman", "m-trans"]);
    const savedSplit = cacheSplit.readSongCache("s-split");
    assert.equal(savedSplit.translated.lines["1"], "你好");
    assert.equal(savedSplit.romanized.lines["1"], "ni hao");
  });
});

describe("llm/generator", () => {
  it("strips code fences, saves generated cache, and pushes via LyricSink", async () => {
    const cache = createMemoryCache();
    const applied = [];
    const { store } = createRecordingStateStore();
    const { startedRequests, nativeBridge } = createMockNativeHttp(() => ({
      polls: [
        {
          state: "done",
          status: 200,
          chunks: [
            'data: {"candidates":[{"content":{"parts":[{"text":"```lrc\\n[00:01.00]第一句\\n[00:05.00]第二句\\n```"}]}}]}\n\n',
          ],
        },
      ],
    }));

    const generator = createGenerator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        generate: {
          auto: false,
          useVocalSep: false,
          audioSampleRate: 16000,
          audioBitrateKbps: 40,
          endpoint: {
            protocol: "gemini",
            baseUrl: "https://generativelanguage.googleapis.com",
            apiKey: "gm-key",
            model: "custom-no-whitelist-model",
          },
          prompt: "",
        },
      }),
      cache,
      sink: {
        applyGeneratedLyrics: (songId, lrc, plainLines, hasTimestamps) => {
          applied.push({ songId, lrc, plainLines, hasTimestamps });
        },
      },
      nativeBridge,
      stateStore: store,
    });

    const res = await generator.generateTrack({ songId: "gen-1", force: true });
    assert.ok(res && res.ok !== false);
    assert.equal(startedRequests.length, 1);
    assert.ok(startedRequests[0].audioSource);
    assert.ok(startedRequests[0].body.includes("{{AUDIO_BASE64}}"));

    assert.equal(applied.length, 1);
    assert.equal(applied[0].songId, "gen-1");
    assert.equal(applied[0].hasTimestamps, true);
    assert.equal(applied[0].lrc.includes("```"), false);

    const saved = cache.readSongCache("gen-1");
    assert.ok(saved?.generated);
    assert.equal(saved.generated.lrc.includes("```"), false);
  });

  it("reports clear error and avoids saving cache when model rejects native audio", async () => {
    const cache = createMemoryCache();
    const applied = [];
    const { store, calls } = createRecordingStateStore();
    const { nativeBridge } = createMockNativeHttp(() => ({
      polls: [
        {
          state: "done",
          status: 400,
          chunks: ['{"error":{"message":"Model does not support audio input"}}'],
        },
      ],
    }));

    const generator = createGenerator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        generate: {
          auto: false,
          audioSampleRate: 16000,
          audioBitrateKbps: 40,
          endpoint: {
            protocol: "openai-chat",
            baseUrl: "http://127.0.0.1:3425/v1",
            apiKey: "magpie",
            model: "group/deepseek-flash",
          },
          prompt: "",
        },
      }),
      cache,
      sink: {
        applyGeneratedLyrics: (...args) => applied.push(args),
      },
      nativeBridge,
      stateStore: store,
    });

    const res = await generator.generateTrack({ songId: "gen-err", force: true });
    assert.equal(res?.ok, false);
    assert.equal(applied.length, 0);
    assert.equal(cache.readSongCache("gen-err"), null);
    const errText = JSON.stringify({ res, calls });
    assert.ok(errText.includes("不支持原生音频") || errText.includes("audio"), "should surface clear audio unsupported message");
  });
});
