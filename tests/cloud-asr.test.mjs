import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildCloudAsrRequest,
  isCloudAsrEndpointReady,
  normalizeCloudAsrUrl,
  parseCloudAsrResponse,
  transcribeCloudAsr,
} from "../src/llm/cloud-asr.js";
import { createGenerator } from "../src/llm/generator.js";
import { updateConfig, _resetConfigForTest } from "../src/core/config.js";

describe("cloud-asr protocols (openai-audio, deepgram, elevenlabs)", () => {
  it("normalizes URLs and validates endpoint readiness including loopback", () => {
    assert.equal(
      normalizeCloudAsrUrl("openai-audio", "https://api.openai.com/v1"),
      "https://api.openai.com/v1/audio/transcriptions"
    );
    assert.equal(
      normalizeCloudAsrUrl("openai-audio", "https://api.siliconflow.cn/v1/audio/transcriptions"),
      "https://api.siliconflow.cn/v1/audio/transcriptions"
    );
    assert.equal(
      normalizeCloudAsrUrl("deepgram", "https://api.deepgram.com", { model: "nova-3", utterances: "true" }),
      "https://api.deepgram.com/v1/listen?model=nova-3&utterances=true"
    );
    assert.equal(
      normalizeCloudAsrUrl("elevenlabs", "https://api.elevenlabs.io"),
      "https://api.elevenlabs.io/v1/speech-to-text"
    );

    assert.equal(
      isCloudAsrEndpointReady({ baseUrl: "https://api.openai.com/v1", model: "whisper-1", apiKey: "" }),
      false
    );
    assert.equal(
      isCloudAsrEndpointReady({ baseUrl: "http://127.0.0.1:8000/v1", model: "whisper-1", apiKey: "" }),
      true
    );
    assert.equal(
      isCloudAsrEndpointReady({ baseUrl: "https://api.deepgram.com", model: "nova-3", apiKey: "dg-key" }),
      true
    );
  });

  it("builds multipart and binary Native HTTP payloads accurately for all 3 protocols", () => {
    const baseAudio = { songId: "1001", audioPath: "D:\\a.mp3", bitrateKbps: 40, useVocalSep: true };

    const openaiReq = buildCloudAsrRequest({
      endpoint: {
        protocol: "openai-audio",
        baseUrl: "https://api.groq.com/openai/v1",
        apiKey: "gsk_test",
        model: "whisper-large-v3-turbo",
        language: "zh",
        prompt: "歌词",
      },
      audioSource: baseAudio,
    });
    assert.equal(openaiReq.url, "https://api.groq.com/openai/v1/audio/transcriptions");
    assert.equal(openaiReq.headers.Authorization, "Bearer gsk_test");
    assert.equal(openaiReq.audioSource.bodyMode, "multipart");
    assert.equal(openaiReq.audioSource.fileFieldName, "file");
    assert.deepEqual(openaiReq.audioSource.formFields, [
      { name: "model", value: "whisper-large-v3-turbo" },
      { name: "response_format", value: "verbose_json" },
      { name: "language", value: "zh" },
      { name: "prompt", value: "歌词" },
    ]);

    const dgReq = buildCloudAsrRequest({
      endpoint: {
        protocol: "deepgram",
        baseUrl: "https://api.deepgram.com",
        apiKey: "dg_secret",
        model: "nova-3",
        language: "auto",
      },
      audioSource: baseAudio,
    });
    assert.ok(dgReq.url.startsWith("https://api.deepgram.com/v1/listen?"));
    assert.ok(dgReq.url.includes("model=nova-3"));
    assert.ok(dgReq.url.includes("detect_language=true"));
    assert.equal(dgReq.headers.Authorization, "Token dg_secret");
    assert.equal(dgReq.audioSource.bodyMode, "binary");
    assert.equal(dgReq.audioSource.contentType, "audio/mpeg");

    const elReq = buildCloudAsrRequest({
      endpoint: {
        protocol: "elevenlabs",
        baseUrl: "https://api.elevenlabs.io",
        apiKey: "xi_secret",
        model: "scribe_v1",
        language: "ja",
      },
      audioSource: baseAudio,
    });
    assert.equal(elReq.url, "https://api.elevenlabs.io/v1/speech-to-text");
    assert.equal(elReq.headers["xi-api-key"], "xi_secret");
    assert.equal(elReq.audioSource.bodyMode, "multipart");
    assert.deepEqual(elReq.audioSource.formFields, [
      { name: "model_id", value: "scribe_v1" },
      { name: "tag_audio_events", value: "false" },
      { name: "language_code", value: "ja" },
    ]);
  });

  it("parses openai-audio, deepgram utterances, and elevenlabs words into clean lyric lines", () => {
    const oai = parseCloudAsrResponse(
      "openai-audio",
      JSON.stringify({
        segments: [
          { start: 1.2, end: 3.5, text: "Hello world! How are you?" },
          { start: 4.0, end: 6.2, text: "Singing in the rain." },
        ],
      })
    );
    assert.deepEqual(oai.plainLines, ["Hello world!", "How are you?", "Singing in the rain"]);
    assert.ok(oai.roughLrc.includes("[00:01.20]Hello world!"));

    const dg = parseCloudAsrResponse(
      "deepgram",
      JSON.stringify({
        results: {
          utterances: [
            { start: 2.5, end: 5.0, transcript: "Night falls over the ocean." },
            { start: 6.0, end: 8.5, transcript: "Calling through the light." },
          ],
        },
      })
    );
    assert.deepEqual(dg.plainLines, ["Night falls over the ocean", "Calling through the light"]);
    assert.ok(dg.roughLrc.includes("[00:02.50]Night falls over the ocean"));

    const el = parseCloudAsrResponse(
      "elevenlabs",
      JSON.stringify({
        text: "First line second line",
        words: [
          { text: "First", type: "word", start: 1.0, end: 1.3 },
          { text: " ", type: "spacing", start: 1.3, end: 1.35 },
          { text: "line", type: "word", start: 1.35, end: 1.7 },
          { text: "Second", type: "word", start: 3.0, end: 3.4 },
          { text: " ", type: "spacing", start: 3.4, end: 3.45 },
          { text: "line", type: "word", start: 3.45, end: 3.9 },
        ],
      })
    );
    assert.deepEqual(el.plainLines, ["First line", "Second line"]);
    assert.ok(el.roughLrc.includes("[00:01.00]First line"));
    assert.ok(el.roughLrc.includes("[00:03.00]Second line"));
  });

  it("auto-falls back from verbose_json to json for openai-audio endpoints that reject verbose_json", async () => {
    const startPayloads = [];
    let callNum = 0;
    const transport = {
      async httpStart(payload) {
        startPayloads.push(payload);
        callNum++;
        return { ok: true, reqId: callNum };
      },
      async httpPoll(reqId) {
        if (reqId === 1) {
          return {
            ok: true,
            state: "done",
            status: 400,
            chunks: [JSON.stringify({ error: { message: "response_format 'verbose_json' is not supported for this model" } })],
          };
        }
        return {
          ok: true,
          state: "done",
          status: 200,
          chunks: [JSON.stringify({ text: "第一句歌词。第二句歌词！" })],
        };
      },
      async httpCancel() {
        return { ok: true };
      },
    };

    const res = await transcribeCloudAsr({
      endpoint: {
        protocol: "openai-audio",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "sk-test",
        model: "gpt-4o-transcribe",
      },
      audioSource: { songId: "99", audioPath: "D:\\99.mp3" },
      transport,
    });

    assert.equal(startPayloads.length, 2);
    assert.equal(
      startPayloads[0].audioSource.formFields.find((f) => f.name === "response_format").value,
      "verbose_json"
    );
    assert.equal(
      startPayloads[1].audioSource.formFields.find((f) => f.name === "response_format").value,
      "json"
    );
    assert.deepEqual(res.plainLines, ["第一句歌词", "第二句歌词！"]);
  });

  it("integrates route='cloud_asr' in config and generator (with optional LLM polish & unsynced sink push)", async () => {
    _resetConfigForTest();
    const cfg = updateConfig({
      generate: {
        route: "cloud_asr",
        useVocalSep: true,
        localAsrPolish: true,
        cloudAsr: {
          protocol: "deepgram",
          baseUrl: "https://api.deepgram.com",
          apiKey: "dg-123",
          model: "nova-3",
        },
      },
      translate: {
        endpoint: {
          protocol: "openai-chat",
          baseUrl: "http://127.0.0.1:3425/v1",
          apiKey: "k",
          model: "m",
        },
      },
    });
    assert.equal(cfg.generate.route, "cloud_asr");
    assert.equal(cfg.generate.cloudAsr.protocol, "deepgram");

    let cachedDoc = null;
    let appliedArgs = null;
    let reqCounter = 0;

    const gen = createGenerator({
      getConfig: () => cfg,
      cache: {
        async updateSongCacheBranch(_sid, mut) {
          cachedDoc = mut({});
          return cachedDoc;
        },
      },
      sink: {
        streamGeneratedLyrics() {},
        applyGeneratedLyrics(songId, lrc, plainLines, hasTimestamps) {
          appliedArgs = { songId, lrc, plainLines, hasTimestamps };
        },
      },
      nativeBridge: {
        getPlayingSongId: () => "8801",
        getPlayingSongMeta: () => ({ songId: "8801", title: "Abyss" }),
        resolveAudioSource: () => ({ audioPath: "D:\\8801.flac" }),
        getPaths: () => ({ modelsRoot: "D:\\M", vocalCacheDir: "D:\\V", ncmAudioCacheDir: "D:\\C" }),
      },
      transport: {
        async httpStart(payload) {
          reqCounter++;
          if (reqCounter === 1) {
            assert.equal(payload.audioSource.bodyMode, "binary");
            assert.equal(payload.audioSource.useVocalSep, true);
            assert.equal(payload.audioSource.vocalCacheDir, "D:\\V");
          }
          return { ok: true, reqId: reqCounter };
        },
        async httpPoll(reqId) {
          if (reqId === 1) {
            return {
              ok: true,
              state: "done",
              status: 200,
              chunks: [
                JSON.stringify({
                  results: {
                    utterances: [{ start: 1.0, end: 4.0, transcript: "raw lyric one raw lyric two" }],
                  },
                }),
              ],
            };
          }
          return {
            ok: true,
            state: "done",
            status: 200,
            chunks: ['data: {"choices":[{"delta":{"content":"Polished lyric one\\nPolished lyric two\\n"}}]}\n\ndata: [DONE]\n\n'],
          };
        },
        async httpCancel() {
          return { ok: true };
        },
      },
    });

    const res = await gen.generateTrack({ songId: "8801", force: true });
    assert.equal(res.ok, true);
    assert.equal(res.mode, "cloud_asr");
    assert.equal(res.polished, true);
    assert.deepEqual(res.plainLines, ["Polished lyric one", "Polished lyric two"]);
    assert.equal(appliedArgs.hasTimestamps, false);
    assert.equal(cachedDoc.generated.mode, "cloud_asr");
    assert.equal(cachedDoc.generated.provider, "cloud_asr:deepgram:nova-3+llm");
  });
});
