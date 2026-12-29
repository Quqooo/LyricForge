import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  formatLyricsForAudioTag,
  serializeLyricsForEditor,
  parseEditedLyrics,
  tokenizeLyricLineForHighlight,
  tokenizeDocumentForHighlight,
} from "../src/core/lyric-editor-codec.js";
import { createTopbar } from "../src/ui/topbar.js";
import {
  installFetchInterceptor,
  uninstallFetchInterceptor,
  clearSongMetaFlagsForTest,
} from "../src/sink/fetch-interceptor.js";
import * as cache from "../src/core/cache.js";
import * as parser from "../src/core/lyric-parser.js";
import { createLyricSink } from "../src/sink/lyric-sink.js";

function createDomEnv() {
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
      this._target = new EventTarget();
      this.style = {};
      this.disabled = false;
      this.checked = false;
      this.value = "";
      this.type = "";
      this.title = "";
      this.scrollTop = 0;
      this.scrollLeft = 0;
      this.attrs = {};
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
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
        this.parentNode = null;
      }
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
    click() {
      const ev = new Event("click");
      Object.defineProperty(ev, "target", { value: this });
      this.dispatchEvent(ev);
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    }
    querySelectorAll(selector) {
      const parts = String(selector || "").trim().split(/\s+/).filter(Boolean);
      const matchesOne = (node, sel) => {
        if (sel.startsWith(".")) {
          const classes = sel.slice(1).split(".").filter(Boolean);
          return classes.every((c) => node.classList.contains(c));
        }
        return node.tagName === sel.toUpperCase();
      };
      const collect = (root, sel) => {
        const res = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (matchesOne(c, sel)) res.push(c);
            walk(c);
          }
        };
        walk(root);
        return res;
      };
      if (parts.length === 0) return [];
      let current = collect(this, parts[0]);
      for (let i = 1; i < parts.length; i++) {
        const nextSet = new Set();
        for (const node of current) {
          for (const match of collect(node, parts[i])) nextSet.add(match);
        }
        current = Array.from(nextSet);
      }
      return current;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  const body = new MockElement("body");
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  globalThis.document = {
    body,
    documentElement: body,
    createElement: (tag) => new MockElement(tag),
    createTextNode: (text) => {
      const el = new MockElement("#text");
      el.textContent = text;
      return el;
    },
    addEventListener: (t, fn, o) => docTarget.addEventListener(t, fn, o),
    removeEventListener: (t, fn, o) => docTarget.removeEventListener(t, fn, o),
    dispatchEvent: (ev) => docTarget.dispatchEvent(ev),
  };
  globalThis.window = globalThis;

  return {
    body,
    cleanup() {
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
    },
  };
}

describe("lyric editor codec & syntax highlighter", () => {
  it("round-trips synced lyrics with blank lines and translations cleanly and omits romanization", () => {
    const input = [
      { time: 500, originalLyric: "", isInterlude: true },
      {
        time: 12340,
        originalLyric: "Breaking my wings in half",
        translatedLyric: "折断我的双翼",
        romanLyric: "brei-king mai wings",
      },
      { time: 15000, originalLyric: "", isInterlude: true },
      {
        time: 16800,
        originalLyric: "Falling into the abyss",
        translatedLyric: "坠入深渊之中",
      },
    ];

    const serialized = serializeLyricsForEditor(input, false);
    assert.equal(
      serialized,
      "[00:00.500]\n[00:12.340]Breaking my wings in half\n[00:12.340]折断我的双翼\n[00:15.000]\n[00:16.800]Falling into the abyss\n[00:16.800]坠入深渊之中"
    );

    const parsed = parseEditedLyrics(serialized);
    assert.equal(parsed.unsynced, false);
    assert.equal(parsed.lines.length, 4);
    assert.equal(parsed.stats.originalCount, 2);
    assert.equal(parsed.stats.blankCount, 2);
    assert.equal(parsed.lines[0].isInterlude, true);
    assert.equal(parsed.lines[0].time, 500);
    assert.equal(parsed.lines[1].time, 12340);
    assert.equal(parsed.lines[1].originalLyric, "Breaking my wings in half");
    assert.equal(parsed.lines[1].translatedLyric, "折断我的双翼");
    assert.equal(parsed.lines[1].romanLyric, undefined);
    assert.equal(parsed.lines[2].isInterlude, true);
    assert.equal(parsed.lines[2].time, 15000);
    assert.equal(parsed.lines[3].time, 16800);
    assert.equal(parsed.lines[3].translatedLyric, "坠入深渊之中");
    assert.equal(parsed.warnings.length, 0);

    const docToks = tokenizeDocumentForHighlight(serialized);
    assert.deepEqual(
      docToks[2].map((t) => t.type),
      ["time", "text-trans"]
    );
  });

  it("allows manually re-aligning translation timestamps to another original line without [译]", () => {
    const edited = [
      "[00:10.000]First line",
      "[00:20.000]Second line",
      "[00:10.000]第一句译文（修正了时间戳）",
      "[00:20.000]第二句译文",
    ].join("\n");

    const parsed = parseEditedLyrics(edited);
    assert.equal(parsed.lines[0].translatedLyric, "第一句译文（修正了时间戳）");
    assert.equal(parsed.lines[1].translatedLyric, "第二句译文");
    assert.deepEqual(parsed.translatedLines, {
      "0": "第一句译文（修正了时间戳）",
      "1": "第二句译文",
    });
  });

  it("handles unsynced lyrics and warns on malformed timestamps", () => {
    const unsynced = parseEditedLyrics("Line A\n[译] 译文 A\nLine B");
    assert.equal(unsynced.unsynced, true);
    assert.equal(unsynced.lines.length, 2);
    assert.equal(unsynced.lines[0].translatedLyric, "译文 A");

    const badTokens = tokenizeLyricLineForHighlight("[00:75.00]Oops");
    assert.equal(badTokens[0].type, "time-invalid");

    const goodTokens = tokenizeLyricLineForHighlight("[00:12.340][译] 你好世界");
    assert.deepEqual(
      goodTokens.map((t) => t.type),
      ["time", "tag-trans", "text-trans"]
    );
  });

  it("formats line-by-line LRC for embedded audio file tags preserving blank lines without romanization", () => {
    const lrc = formatLyricsForAudioTag(
      [
        { time: 12345, originalLyric: "Hello", translatedLyric: "你好", romanLyric: "he-lo" },
        { time: 15000, originalLyric: "", isInterlude: true },
        { time: 18500, originalLyric: "World", romanLyric: "wa-ru-do" },
      ],
      false
    );
    assert.equal(lrc, "[00:12.34]Hello\n[00:12.34]你好\n[00:15.00]\n[00:18.50]World");
  });
});

describe("blank-line preservation and alignment overlap reconciliation", () => {
  it("preserves untouched blanks, shrinks partially occupied blanks, and removes fully occupied blanks", () => {
    const lyrics = [
      { time: 500, duration: 9500, originalLyric: "", isInterlude: true },
      {
        time: 10000,
        duration: 4000,
        originalLyric: "Line 1",
        dynamicLyric: [{ word: "Line 1", time: 10000, duration: 3000 }], // ends 13000 <= 14000 (untouched)
      },
      { time: 14000, duration: 6000, originalLyric: "", isInterlude: true },
      {
        time: 20000,
        duration: 4000,
        originalLyric: "Line 2",
        dynamicLyric: [{ word: "Line 2", time: 20000, duration: 6500 }], // ends 26500 in (24000, 30000) (partial)
      },
      { time: 24000, duration: 6000, originalLyric: "", isInterlude: true },
      {
        time: 30000,
        duration: 4000,
        originalLyric: "Line 3",
        dynamicLyric: [{ word: "Line 3", time: 30000, duration: 10000 }], // ends 40000 >= 40000 (full)
      },
      { time: 34000, duration: 6000, originalLyric: "", isInterlude: true },
      {
        time: 40000,
        duration: 3000,
        originalLyric: "Line 4",
        dynamicLyric: [{ word: "Line 4", time: 40000, duration: 2000 }],
      },
    ];

    const res = parser.reconcileBlankLinesAfterAlign(lyrics);
    assert.equal(res.changed, true);
    assert.equal(res.structuralChanged, true);
    // Leading blank + Line 1 + untouched blank + Line 2 + shrunk blank + Line 3 + Line 4 (Line 3's blank removed)
    assert.equal(res.lyrics.length, 7);
    assert.equal(res.lyrics[0].time, 500);
    assert.equal(res.lyrics[2].time, 14000);
    assert.equal(res.lyrics[2].duration, 6000);
    assert.equal(res.lyrics[4].time, 26500);
    assert.equal(res.lyrics[4].duration, 3500);
    assert.equal(res.lyrics[3].duration, 6500);
    assert.equal(res.lyrics[5].originalLyric, "Line 3");
    assert.equal(res.lyrics[6].originalLyric, "Line 4");
  });

  it("synthesizeYrcFromLrc retains untouched blanks, shrinks partial overlaps, and drops fully occupied blanks", () => {
    const lrc = [
      "[00:10.00]Alpha",
      "[00:14.00]",
      "[00:20.00]Beta",
      "[00:24.00]",
      "[00:30.00]Gamma",
      "[00:34.00]",
      "[00:40.00]Delta",
    ].join("\n");

    const alignedRec = {
      lines: {
        "0": [{ w: "Alpha", t: 10000, d: 3000 }], // ends 13000 -> blank stays [14000,6000]
        "2": [{ w: "Beta", t: 20000, d: 6500 }], // ends 26500 -> blank shrinks to [26500,3500]
        "4": [{ w: "Gamma", t: 30000, d: 10000 }], // ends 40000 -> blank removed
        "6": [{ w: "Delta", t: 40000, d: 2000 }],
      },
    };

    const yrc = parser.synthesizeYrcFromLrc(lrc, alignedRec);
    const yrcLines = yrc.split("\n");
    assert.equal(yrcLines.length, 6);
    assert.equal(yrcLines[1], "[14000,6000]");
    assert.equal(yrcLines[3], "[26500,3500]");
    assert.ok(yrcLines[4].includes("Gamma"));
    assert.ok(yrcLines[5].includes("Delta"));
  });

  it("LyricSink.applyAlignedWords reconciles blank lines via RNPN.lyrics.replace when shrunk or removed", () => {
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    const prevCur = globalThis.currentLyrics;
    const target = new EventTarget();
    globalThis.document = {
      dispatchEvent: (e) => target.dispatchEvent(e),
      addEventListener: (t, fn, o) => target.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => target.removeEventListener(t, fn, o),
    };
    globalThis.window = globalThis;

    let replacedPayload = null;
    const initialRows = [
      { rowId: "r0", time: 10000, duration: 4000, originalLyric: "First" },
      { rowId: "r1", time: 14000, duration: 6000, originalLyric: "", isInterlude: true },
      { rowId: "r2", time: 20000, duration: 4000, originalLyric: "Second" },
    ];
    globalThis.currentLyrics = {
      songId: "555",
      hash: "555-orig",
      unsynced: false,
      lyrics: initialRows.map((r) => Object.assign({}, r)),
    };
    globalThis.RNPN = {
      lyrics: {
        snapshot: () => ({
          songId: "555",
          revision: 1,
          structure: 1,
          trackToken: "tok",
          unsynced: false,
          rows: initialRows,
        }),
        patch: () => ({ accepted: true }),
        replace: (req) => {
          replacedPayload = req;
          globalThis.currentLyrics.lyrics = req.lyrics;
          return { accepted: true };
        },
      },
    };

    try {
      const sink = createLyricSink({
        getConfig: () => ({ general: { streamGranularity: "line" } }),
        getPlayingSongId: () => "555",
      });
      const alignedMap = new Map([
        [0, [{ w: "First", t: 10000, d: 6000 }]], // ends 16000 -> shrinks blank [14000..20000] to [16000..20000]
        [2, [{ w: "Second", t: 20000, d: 2000 }]],
      ]);
      const ok = sink.applyAlignedWords(globalThis.currentLyrics, alignedMap, { songId: "555" });
      assert.equal(ok, true);
      assert.ok(replacedPayload, "should call RNPN.lyrics.replace when blank line time is shrunk");
      assert.equal(replacedPayload.lyrics.length, 3);
      assert.equal(replacedPayload.lyrics[1].time, 16000);
      assert.equal(replacedPayload.lyrics[1].duration, 4000);
      sink.dispose();
    } finally {
      delete globalThis.RNPN;
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
      globalThis.currentLyrics = prevCur;
    }
  });
});

describe("topbar right-aligned buttons & lyric editor modal", () => {
  let dom;

  beforeEach(() => {
    dom = createDomEnv();
  });

  afterEach(() => {
    dom.cleanup();
  });

  it("enables 写入歌词 only on local audio and opens syntax-highlighted modal with 对齐 checked by default", async () => {
    let currentState = {
      enabled: true,
      songId: "9001",
      title: "Test Track",
      artist: "Artist",
      hasLyrics: true,
      canEditLyrics: true,
      isLocalAudio: false,
      cache: { generated: false, aligned: false, translated: false, romanized: false },
      tasks: {},
    };
    let savedCall = null;
    let writeCount = 0;
    let clearCacheCount = 0;
    const listeners = new Set();

    const api = {
      getCurrentState: () => currentState,
      subscribe: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      actions: {
        clearCurrentSongCache: () => {
          clearCacheCount++;
          currentState = Object.assign({}, currentState, {
            hasSongCache: false,
            cache: { generated: false, aligned: false, translated: false, romanized: false },
          });
          for (const fn of listeners) fn(currentState);
          return { ok: true, removed: 1 };
        },
        writeLyricsToFile: () => {
          writeCount++;
          return { ok: true, format: "flac" };
        },
        getEditableLyrics: () => ({
          ok: true,
          songId: "9001",
          title: "Test Track",
          artist: "Artist",
          text: "[00:01.000]Hello\n[00:01.000]你好",
        }),
        saveEditedLyrics: async (raw, opts) => {
          savedCall = { raw, opts };
          return { ok: true };
        },
      },
    };

    const topbar = createTopbar({ publicApi: api });
    const actionsRow = topbar.el.querySelector(".lf-topbar-actions");
    const directLeftBtns = actionsRow.children.filter((el) => el.tagName === "BUTTON");
    assert.deepEqual(
      directLeftBtns.map((b) => b.textContent),
      ["生成歌词", "翻译", "音译", "重新对齐", "取消任务", "清除缓存"]
    );
    const btnClearCache = directLeftBtns[5];
    assert.equal(btnClearCache.disabled, true, "清除缓存 should be disabled when song has no cache");

    // Simulate cached/manual edit present -> 清除缓存 becomes enabled and clears on click
    currentState = Object.assign({}, currentState, {
      hasSongCache: true,
      cache: { generated: true, aligned: false, translated: false, romanized: false },
    });
    for (const fn of listeners) fn(currentState);
    assert.equal(btnClearCache.disabled, false, "清除缓存 should be enabled when song has cache");
    btnClearCache.click();
    assert.equal(clearCacheCount, 1);
    assert.equal(btnClearCache.disabled, true, "清除缓存 should disable after cache is cleared");

    const rightGroup = topbar.el.querySelector(".lf-topbar-actions-right");
    assert.ok(rightGroup, "right-aligned button container should exist");
    const rightBtns = rightGroup.querySelectorAll("button");
    assert.deepEqual(
      rightBtns.map((b) => b.textContent),
      ["写入歌词", "编辑歌词"]
    );

    const [btnWrite, btnEdit] = rightBtns;
    assert.equal(btnWrite.disabled, true, "写入歌词 must be disabled for non-local audio");
    assert.equal(btnEdit.disabled, false, "编辑歌词 must be enabled when lyrics exist");

    // Switch to local audio -> 写入歌词 becomes enabled
    currentState = Object.assign({}, currentState, { isLocalAudio: true });
    for (const fn of listeners) fn(currentState);
    assert.equal(btnWrite.disabled, false, "写入歌词 must be enabled for local audio");

    btnWrite.click();
    assert.equal(writeCount, 1);

    // Open editor modal
    btnEdit.click();
    const modal = dom.body.querySelector(".lf-lyric-editor-modal");
    assert.ok(modal, "lyric editor modal should mount on document.body");

    // Verify syntax highlight tokens rendered (no [译] tag, translation text tinted)
    assert.ok(modal.querySelectorAll(".lf-tok-time").length >= 2);
    assert.equal(modal.querySelectorAll(".lf-tok-tag-trans").length, 0);
    assert.equal(modal.querySelectorAll(".lf-tok-text-trans").length, 1);

    // Verify 3 checkboxes with 对齐 default checked
    const checks = modal.querySelectorAll(".lf-check input");
    assert.equal(checks.length, 3);
    assert.equal(checks[0].checked, false, "翻译 should be unchecked by default");
    assert.equal(checks[1].checked, false, "音译 should be unchecked by default");
    assert.equal(checks[2].checked, true, "对齐 should be checked by default");

    // Edit text, check 翻译 too, click 保存
    const textarea = modal.querySelector(".lf-editor-input");
    textarea.value = "[00:01.200]Hello Fixed\n[00:01.200]你好修正";
    checks[0].checked = true;

    const saveBtn = modal
      .querySelectorAll(".lf-modal-actions button")
      .find((b) => b.textContent === "保存");
    assert.ok(saveBtn);
    saveBtn.click();
    await new Promise((r) => setTimeout(r, 10));

    assert.ok(savedCall, "saveEditedLyrics should have been called");
    assert.equal(savedCall.raw, "[00:01.200]Hello Fixed\n[00:01.200]你好修正");
    assert.deepEqual(savedCall.opts, {
      triggerTranslate: true,
      triggerRomanize: false,
      triggerAlign: true,
    });
    assert.equal(dom.body.querySelector(".lf-lyric-editor-modal"), null, "modal should close after save");

    topbar.destroy();
  });

  it("enables 编辑歌词 when only cached generated lyrics exist and disables when no lyrics exist", () => {
    let state = {
      enabled: true,
      songId: "9002",
      hasLyrics: false,
      canEditLyrics: false,
      isLocalAudio: false,
      cache: { generated: false, aligned: false, translated: false, romanized: false },
      tasks: {},
    };
    const api = {
      getCurrentState: () => state,
      actions: {},
    };
    const topbar = createTopbar({ publicApi: api });
    const btnEdit = topbar.el
      .querySelectorAll(".lf-topbar-actions-right button")
      .find((b) => b.textContent === "编辑歌词");
    assert.equal(btnEdit.disabled, true);

    state = Object.assign({}, state, {
      canEditLyrics: true,
      cache: { generated: true, aligned: false, translated: false, romanized: false },
    });
    topbar.refresh();
    assert.equal(btnEdit.disabled, false);
    topbar.destroy();
  });
});

describe("fetch-interceptor manual edit override", () => {
  let tmpDir;
  let prevWin;
  let prevNative;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-manual-override-"));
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

  it("overrides official lrc/yrc/tlyric when manual edit exists in v2 cache", async () => {
    const manualLrc = "[00:01.000]Edited Official Line";
    const manualHash = parser.computeLrcHash(parser.parseLrcEntries(manualLrc), false);
    await cache.updateSongCacheBranch("777", (doc) => {
      doc.generated = {
        lrc: manualLrc,
        plainLines: ["Edited Official Line"],
        hasTimestamps: true,
        lrcHash: manualHash,
        mode: "manual",
        manual: true,
      };
      doc.translated = {
        lrcHash: manualHash,
        provider: "manual",
        manual: true,
        lines: { "0": "手动修正译文" },
      };
      return doc;
    });

    globalThis.window = {
      location: { origin: "https://music.163.com" },
      fetch: async () =>
        new Response(
          JSON.stringify({
            code: 200,
            lrc: { version: 1, lyric: "[00:01.00]Original Official Line" },
            yrc: { version: 1, lyric: "[1000,500](1000,500,0)Original" },
            tlyric: { version: 1, lyric: "[00:01.00]旧官译" },
          }),
          { status: 200 }
        ),
    };

    installFetchInterceptor({
      getConfig: () => ({ align: { enabled: true, modelType: "nla_v3" } }),
      cache,
      parser,
    });

    const resp = await (await globalThis.window.fetch("https://music.163.com/api/song/lyric/v1?id=777")).json();
    assert.equal(resp.lrc.lyric, manualLrc);
    assert.equal(resp.yrc, undefined, "stale official yrc should be cleared when original lyrics are manually edited");
    assert.ok(resp.tlyric.lyric.includes("手动修正译文"));
  });
});
