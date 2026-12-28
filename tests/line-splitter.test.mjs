import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  measureLyricUnits,
  cleanLyricLine,
  splitSentenceText,
  splitAsrLine,
  splitAsrLines,
} from "../src/local_asr/line-splitter.js";
import { transcribeLocalLyrics } from "../src/local_asr/index.js";
import { createGenerator, parsePolishedLyricsOutput } from "../src/llm/generator.js";

describe("local_asr/line-splitter", () => {
  it("splits Qwen3-ASR multi-sentence punctuated rap blocks into balanced lyric lines", () => {
    const sample1 =
      "即使伤口带着痛，痛得不能动，但他还是不停追寻他心中的梦。感觉非常浓，拿心能把控，那就丢下彷徨，希望都在预料中。";
    const out1 = splitSentenceText(sample1);
    assert.deepEqual(out1, [
      "即使伤口带着痛，痛得不能动",
      "但他还是不停追寻他心中的梦",
      "感觉非常浓，拿心能把控",
      "那就丢下彷徨，希望都在预料中",
    ]);

    const sample2 =
      "每到夜深，都会对住快嘅问自己：究竟我准备好未？定系要从头再嚟。每当所有嘅一切问题都指向我，现实与幻象，梦想总以拉开距离。唉，算啦。";
    const out2 = splitSentenceText(sample2);
    assert.deepEqual(out2, [
      "每到夜深，都会对住快嘅问自己",
      "究竟我准备好未？",
      "定系要从头再嚟",
      "每当所有嘅一切问题都指向我",
      "现实与幻象，梦想总以拉开距离",
      "唉，算啦",
    ]);
  });

  it("splits unpunctuated SenseVoice Cantonese rap walls via clause starters and length bounds", () => {
    const rapWall =
      "系我又喺度继续讲就算每次做得几好人哋都会话唔仿不如擒到我一把然后俾到我粒糖但系起码我有做唔系净系得个讲所以我必须重新振作将所有难题打破";
    const lines = splitSentenceText(rapWall);
    assert.ok(lines.length >= 3, `expected >= 3 lines, got ${lines.length}: ${JSON.stringify(lines)}`);
    for (const line of lines) {
      assert.ok(
        measureLyricUnits(line) <= 26,
        `line too long (${measureLyricUnits(line)}): ${line}`
      );
      assert.ok(measureLyricUnits(line) >= 5, `line too short: ${line}`);
    }
    assert.equal(lines.join(""), rapWall);
  });

  it("handles English sentences, preserves abbreviations/decimals, and splits long unpunctuated lines at spaces", () => {
    const abbr = "Mr. Brightside ran 3.14 miles. Wait for me!";
    assert.deepEqual(splitSentenceText(abbr), [
      "Mr. Brightside ran 3.14 miles",
      "Wait for me!",
    ]);

    const longEn =
      "Walking down the empty street tonight thinking about every single promise that we made before the summer ended";
    const splitEn = splitSentenceText(longEn);
    assert.ok(splitEn.length >= 2);
    for (const line of splitEn) {
      assert.ok(measureLyricUnits(line) <= 26);
    }
    assert.equal(splitEn.join(" "), longEn);
  });

  it("cleans trailing soft punctuation while keeping expressive ? and !", () => {
    assert.equal(cleanLyricLine("，你好世界。"), "你好世界");
    assert.equal(cleanLyricLine("你准备好了吗？"), "你准备好了吗？");
    assert.equal(cleanLyricLine("冲啊！"), "冲啊！");
    assert.equal(cleanLyricLine("Hello world."), "Hello world");
    assert.equal(cleanLyricLine("Wait..."), "Wait...");
  });

  it("interpolates monotonic rough timestamps proportionally across split sub-lines", () => {
    const subs = splitAsrLine({
      startMs: 10000,
      endMs: 20000,
      text: "第一句在这里结束。第二句长度差不多。",
    });
    assert.equal(subs.length, 2);
    assert.equal(subs[0].startMs, 10000);
    assert.equal(subs[1].endMs, 20000);
    assert.ok(subs[0].endMs > 10000 && subs[0].endMs < 20000);
    assert.equal(subs[0].endMs, subs[1].startMs);

    const batch = splitAsrLines([
      { startMs: 0, endMs: 4000, text: "第一句。第二句。" },
      { startMs: 5000, endMs: 8000, text: "第三句" },
    ]);
    assert.deepEqual(
      batch.map((b) => ({ index: b.index, text: b.text })),
      [
        { index: 0, text: "第一句" },
        { index: 1, text: "第二句" },
        { index: 2, text: "第三句" },
      ]
    );
  });

  it("integrates line splitting inside transcribeLocalLyrics while deduplicating raw segment indices", async () => {
    let polls = 0;
    const streamed = [];
    const res = await transcribeLocalLyrics({
      songId: "split-1",
      audioPath: "C:\\a.mp3",
      minPollMs: 5,
      maxPollMs: 10,
      transport: {
        start: async () => ({ ok: true, jobId: 5 }),
        poll: async () => {
          polls++;
          if (polls === 1) {
            return {
              ok: true,
              state: "transcribing",
              lines: [
                { index: 0, startMs: 1000, endMs: 9000, text: "第一句唱完。第二句接着唱。" },
              ],
            };
          }
          return {
            ok: true,
            state: "done",
            lines: [
              // Repeat raw index 0 -> must not duplicate sub-lines
              { index: 0, startMs: 1000, endMs: 9000, text: "第一句唱完。第二句接着唱。" },
              { index: 1, startMs: 10000, endMs: 14000, text: "第三句收尾。" },
            ],
          };
        },
        cancel: async () => ({ ok: true }),
      },
      onLine: (l) => streamed.push(l.text),
    });

    assert.deepEqual(res.plainLines, ["第一句唱完", "第二句接着唱", "第三句收尾"]);
    assert.deepEqual(streamed, ["第一句唱完", "第二句接着唱", "第三句收尾"]);
    assert.equal(res.lines[0].index, 0);
    assert.equal(res.lines[1].index, 1);
    assert.equal(res.lines[2].index, 2);
  });
});

describe("local_asr optional text LLM polish", () => {
  it("parsePolishedLyricsOutput strips fences, section headers, timestamps, and index prefixes", () => {
    const raw = [
      "```text",
      "[Verse 1]",
      "[00:01.20] 每到夜深都会对着镜问自己",
      "2. 究竟我准备好未？",
      "[0|T] 定系要从头再嚟",
      "```",
    ].join("\n");
    assert.deepEqual(parsePolishedLyricsOutput(raw), [
      "每到夜深都会对着镜问自己",
      "究竟我准备好未？",
      "定系要从头再嚟",
    ]);
  });

  it("reuses translate.endpoint for text-only polish and updates cache + sink", async () => {
    const httpReqs = [];
    const applied = [];
    const savedDocs = new Map();
    const states = [];

    const gen = createGenerator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        generate: {
          route: "local_asr",
          localAsrModel: "sense_voice",
          localAsrPolish: true,
          polishPrompt: "",
          endpoint: { protocol: "gemini", baseUrl: "", apiKey: "", model: "" },
        },
        translate: {
          endpoint: {
            protocol: "openai-chat",
            baseUrl: "http://127.0.0.1:3425/v1",
            apiKey: "sk-trans",
            model: "gpt-4o-mini",
          },
        },
        align: { numThreads: 2 },
      }),
      cache: {
        async updateSongCacheBranch(sid, mut) {
          const next = mut(savedDocs.get(sid) || { v: 2, songId: sid });
          savedDocs.set(sid, next);
          return next;
        },
      },
      sink: {
        applyGeneratedLyrics(sid, lrc, plainLines, hasTs) {
          applied.push({ sid, lrc, plainLines, hasTs });
        },
      },
      stateStore: {
        update(patch) {
          if (patch.generateState) states.push(patch.generateState);
        },
      },
      nativeBridge: {
        getPlayingSongId: () => "p-1",
        getPlayingSongMeta: () => ({ songId: "p-1", title: "重生 REBORN", artist: "Tester" }),
        resolveAudioSource: () => ({ audioPath: "C:\\p-1.mp3" }),
        getPaths: () => ({ modelsRoot: "D:\\M", ncmAudioCacheDir: "D:\\C" }),
      },
      localAsrTransport: {
        start: async () => ({ ok: true, jobId: 1 }),
        poll: async () => ({
          ok: true,
          state: "done",
          lines: [
            { index: 0, startMs: 1000, endMs: 5000, text: "每个夜深都会对住快镜慢自己" },
            { index: 1, startMs: 5000, endMs: 9000, text: "感觉非常浓拿心能把控" },
          ],
        }),
        cancel: async () => ({ ok: true }),
      },
      transport: {
        httpStart: async (req) => {
          httpReqs.push(req);
          return { ok: true, reqId: 10 };
        },
        httpPoll: async () => ({
          ok: true,
          state: "done",
          status: 200,
          headers: { "content-type": "application/json" },
          chunks: [
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: "每到夜深都会对住块镜问自己\n感觉非常浓\n内心能把控",
                  },
                },
              ],
            }),
          ],
        }),
        httpCancel: async () => ({ ok: true }),
      },
    });

    const res = await gen.generateTrack({ songId: "p-1", force: true });
    assert.equal(res.ok, true);
    assert.equal(res.polished, true);
    assert.equal(res.provider, "local:sense_voice+llm");
    assert.equal(httpReqs.length, 1);
    assert.equal(httpReqs[0].audioSource, null);
    assert.ok(states.includes("polishing"));
    assert.deepEqual(res.plainLines, [
      "每到夜深都会对住块镜问自己",
      "感觉非常浓",
      "内心能把控",
    ]);
    assert.equal(applied[0].hasTs, false);
    assert.equal(savedDocs.get("p-1").generated.polished, true);
  });

  it("gracefully falls back to rule-split local ASR lines if polish LLM fails or truncates output", async () => {
    const gen = createGenerator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        generate: {
          route: "local_asr",
          localAsrModel: "qwen3_asr",
          localAsrPolish: true,
        },
        translate: {
          endpoint: {
            protocol: "openai-chat",
            baseUrl: "http://127.0.0.1:3425/v1",
            apiKey: "sk-trans",
            model: "gpt-4o-mini",
          },
        },
        align: { numThreads: 2 },
      }),
      cache: { async updateSongCacheBranch(_sid, mut) { return mut({}); } },
      sink: { applyGeneratedLyrics() {} },
      nativeBridge: {
        getPlayingSongId: () => "p-2",
        resolveAudioSource: () => ({ audioPath: "C:\\p-2.mp3" }),
        getPaths: () => ({ modelsRoot: "D:\\M", ncmAudioCacheDir: "D:\\C" }),
      },
      localAsrTransport: {
        start: async () => ({ ok: true, jobId: 2 }),
        poll: async () => ({
          ok: true,
          state: "done",
          lines: [
            { index: 0, startMs: 1000, endMs: 6000, text: "第一句保留下来。第二句也要保留。" },
          ],
        }),
        cancel: async () => ({ ok: true }),
      },
      transport: {
        httpStart: async () => ({ ok: true, reqId: 11 }),
        httpPoll: async () => ({
          ok: true,
          state: "error",
          status: 500,
          error: "upstream 500",
        }),
        httpCancel: async () => ({ ok: true }),
      },
    });

    const res = await gen.generateTrack({ songId: "p-2", force: true });
    assert.equal(res.ok, true);
    assert.equal(res.polished, false);
    assert.equal(res.provider, "local:qwen3_asr");
    assert.deepEqual(res.plainLines, ["第一句保留下来", "第二句也要保留"]);
  });
});
