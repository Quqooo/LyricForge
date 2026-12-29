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
  _resetConfigForTest,
} from "../src/core/config.js";
import * as models from "../src/core/models.js";
import * as cache from "../src/core/cache.js";
import * as parser from "../src/core/lyric-parser.js";
import { createLyricSink } from "../src/sink/lyric-sink.js";
import {
  installFetchInterceptor,
  uninstallFetchInterceptor,
  clearSongMetaFlagsForTest,
} from "../src/sink/fetch-interceptor.js";
import { createSettingsPanel } from "../src/ui/settings-panel.js";
import {
  transcribeLocalLyrics,
  normalizeNvsModel,
  formatRoughLrc,
} from "../src/local_asr/index.js";
import { createGenerator } from "../src/llm/generator.js";
import { createTranslator } from "../src/llm/translator.js";
import { createAlignController } from "../src/align/index.js";
import { createGeneratePipelineRunner } from "../src/index.js";

function cloneJson(v) {
  return JSON.parse(JSON.stringify(v));
}

function createCoreTestEnv() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "lyricforge-m3-"));
  const dataRoot = path.join(tempRoot, "BetterNCM");
  fs.mkdirSync(dataRoot, { recursive: true });

  const storage = new Map();
  const prev = {
    localStorage: globalThis.localStorage,
    betterncm_native: globalThis.betterncm_native,
    betterncm: globalThis.betterncm,
    window: globalThis.window,
    document: globalThis.document,
    currentLyrics: globalThis.currentLyrics,
  };

  globalThis.localStorage = {
    getItem: (k) => (storage.has(String(k)) ? storage.get(String(k)) : null),
    setItem: (k, v) => storage.set(String(k), String(v)),
    removeItem: (k) => storage.delete(String(k)),
    clear: () => storage.clear(),
  };

  const nativeCalls = [];
  const fsOps = [];

  globalThis.betterncm_native = {
    app: {
      datapath: () => dataRoot,
    },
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
        fsOps.push({ op: "remove", path: p });
        if (fs.existsSync(p)) fs.rmSync(p, { force: true });
      },
      getProperties: (p) => (fs.existsSync(p) ? { size: fs.statSync(p).size } : null),
    },
    native_plugin: {
      getRegisteredAPIs: () => [
        "lyricforge.status",
        "lyricforge.configure",
        "lyricforge.download_start",
        "lyricforge.download_cancel",
        "lyricforge.unload",
        "lyricforge.local_asr_start",
        "lyricforge.local_asr_poll",
        "lyricforge.local_asr_cancel",
      ],
      call: (id, args = []) => {
        nativeCalls.push({ id, args });
        if (id === "lyricforge.status") {
          return JSON.stringify({ modelType: "nla_v3", modelReady: false, busy: false });
        }
        return JSON.stringify({ ok: true });
      },
    },
  };

  globalThis.betterncm = {
    app: { getDataPath: async () => dataRoot },
    fs: {
      mkdir: async (dir) => fs.mkdirSync(dir, { recursive: true }),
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
    addEventListener: (t, fn, o) => docTarget.addEventListener(t, fn, o),
    removeEventListener: (t, fn, o) => docTarget.removeEventListener(t, fn, o),
  };
  globalThis.window = globalThis;
  globalThis.currentLyrics = null;

  return {
    tempRoot,
    dataRoot,
    storage,
    nativeCalls,
    fsOps,
    cleanup() {
      _resetConfigForTest({
        dataRoot: "",
        forgeRoot: "",
        cacheDir: "",
        modelsRoot: "",
        ncmAudioCacheDir: "",
      });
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

function createInteractiveMockDom() {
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
        setProperty: (k, v) => {
          this.style[k] = v;
        },
        removeProperty: (k) => {
          delete this.style[k];
        },
      };
      this.disabled = false;
      this.checked = false;
      this.value = "";
      this.type = "";
      this.placeholder = "";
      this.attrs = {};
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
    click() {
      const ev = new Event("click");
      Object.defineProperty(ev, "target", { value: this });
      this.dispatchEvent(ev);
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    }
    getAttribute(k) {
      return this.attrs[k] ?? null;
    }
    getBoundingClientRect() {
      return { top: 100, bottom: 130 };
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

  return {
    createElement: (tag) => new MockElement(tag),
    createElementNS: (_ns, tag) => new MockElement(tag),
    addEventListener: (t, fn, o) => docTarget.addEventListener(t, fn, o),
    removeEventListener: (t, fn, o) => docTarget.removeEventListener(t, fn, o),
    dispatchEvent: (e) => docTarget.dispatchEvent(e),
    querySelectorAll: () => [],
    getElementById: () => null,
  };
}

describe("M3: core/config + core/models", () => {
  let env;

  beforeEach(async () => {
    env = createCoreTestEnv();
    await resolvePaths();
  });

  afterEach(() => {
    env.cleanup();
  });

  it("exposes M3 config defaults, clamps vadThreshold [0.1, 0.9], and normalizes nvsModel aliases", async () => {
    const cfg = await loadConfig();
    assert.equal(cfg.general.enabled, true);
    assert.equal(cfg.generate.route, "cloud_audio");
    assert.equal(cfg.generate.useVocalSep, false);
    assert.equal(cfg.generate.nvsModel, "nvs-m-v1");
    assert.equal(cfg.generate.nvsMirror, "github");
    assert.equal(cfg.generate.localAsrModel, "sense_voice");
    assert.equal(cfg.generate.localAsrLang, "auto");
    assert.equal(cfg.generate.qwenAsrMirror, "hf_mirror");
    assert.equal(cfg.generate.vadMirror, "ghproxy");
    assert.equal(cfg.generate.vadThreshold, 0.45);

    const nvsAliases = ["nvs-p-v1", "nvs_p_v1", "nvs-p-v5", "nvs_p_v5"];
    for (const alias of nvsAliases) {
      const updated = updateConfig({ generate: { nvsModel: alias } });
      assert.equal(updated.generate.nvsModel, "nvs-p-v5");
    }
    assert.equal(updateConfig({ generate: { nvsModel: "unknown" } }).generate.nvsModel, "nvs-m-v1");

    assert.equal(updateConfig({ generate: { vadThreshold: 0.01 } }).generate.vadThreshold, 0.1);
    assert.equal(updateConfig({ generate: { vadThreshold: 0.99 } }).generate.vadThreshold, 0.9);
    assert.equal(updateConfig({ generate: { vadThreshold: 0.62 } }).generate.vadThreshold, 0.62);
    assert.equal(updateConfig({ generate: { vadThreshold: "" } }).generate.vadThreshold, 0.45);

    updateConfig({
      general: { enabled: false },
      generate: { route: "local_asr", useVocalSep: true, localAsrModel: "qwen3_asr", localAsrLang: "ja" },
    });
    await saveConfig();

    const reloaded = await loadConfig();
    assert.equal(reloaded.general.enabled, false);
    assert.equal(reloaded.generate.route, "local_asr");
    assert.equal(reloaded.generate.useVocalSep, true);
    assert.equal(reloaded.generate.localAsrModel, "qwen3_asr");
    assert.equal(reloaded.generate.localAsrLang, "ja");
  });

  it("resolves M3 MODEL_PROFILES, directories, mirrors, tagged downloads, and unloads before delete", async () => {
    await loadConfig();
    const modelsRoot = path.join(env.dataRoot, "LyricForge", "models");

    assert.ok(models.MODEL_PROFILES.nvs_m_v1);
    assert.ok(models.MODEL_PROFILES.nvs_p_v5);
    assert.ok(models.MODEL_PROFILES.silero_vad);
    assert.ok(models.MODEL_PROFILES.qwen3_asr);

    assert.equal(models.getProfileById("nvs-p-v1")?.id, "nvs_p_v5");
    assert.equal(models.getProfileById("nvs_p_v1")?.id, "nvs_p_v5");
    assert.equal(models.getProfileById("nvs-m-v1")?.id, "nvs_m_v1");
    assert.equal(models.getProfileById("silero-vad")?.id, "silero_vad");
    assert.equal(models.getProfileById("qwen3-asr")?.id, "qwen3_asr");
    assert.equal(models.getProfileById("does_not_exist"), null);

    assert.equal(models.getModelDirForProfile("nvs-p-v1", modelsRoot), `${modelsRoot}\\nvs`);
    assert.equal(models.getModelDirForProfile("silero_vad", modelsRoot), `${modelsRoot}\\silero-vad`);
    assert.equal(models.getModelDirForProfile("qwen3_asr", modelsRoot), `${modelsRoot}\\qwen3-asr-0.6b`);

    assert.equal(models.getMirrorKeyForProfile("nvs_p_v5"), "github");
    assert.equal(models.getMirrorKeyForProfile("silero_vad"), "ghproxy");
    assert.equal(models.getMirrorKeyForProfile("qwen3_asr"), "hf_mirror");

    // When runtime\onnxruntime.dll is absent, downloading an ONNX model automatically prepends ORT runtime ZIP
    const dlOk = models.startProfileDownload("qwen3_asr", getConfig(), modelsRoot);
    assert.equal(dlOk, true);
    const dlCall = env.nativeCalls.find((c) => c.id === "lyricforge.download_start");
    assert.ok(dlCall);
    const dlPayload = JSON.parse(dlCall.args[0]);
    assert.equal(dlPayload.tag, "qwen3_asr");
    assert.equal(dlPayload.files.length, 7);
    assert.ok(dlPayload.files[0].destPath.endsWith("\\runtime\\onnxruntime.dll"));
    assert.equal(dlPayload.files[0].extractEntry, models.ONNX_RUNTIME_PROFILE.extractEntry);
    assert.equal(dlPayload.files[0].sha256, models.ONNX_RUNTIME_PROFILE.sha256);
    assert.ok(dlPayload.files.some((f) => f.destPath.endsWith("\\qwen3-asr-0.6b\\decoder.int8.onnx")));
    assert.ok(dlPayload.files.some((f) => f.destPath.endsWith("\\qwen3-asr-0.6b\\tokenizer\\vocab.json")));

    // Non-ORT models (e.g., nvs_m_v1) never prepend onnxruntime.dll
    const nvsDlOk = models.startProfileDownload("nvs_m_v1", getConfig(), modelsRoot);
    assert.equal(nvsDlOk, true);
    const nvsDlCall = env.nativeCalls.filter((c) => c.id === "lyricforge.download_start").pop();
    const nvsDlPayload = JSON.parse(nvsDlCall.args[0]);
    assert.equal(nvsDlPayload.files.length, 1);

    // Once runtime\onnxruntime.dll exists, ONNX models skip ORT download (only 6 files)
    const rtDir = path.join(path.dirname(modelsRoot), "runtime");
    fs.mkdirSync(rtDir, { recursive: true });
    fs.writeFileSync(path.join(rtDir, "onnxruntime.dll"), "stub-ort", "utf8");
    const dlOk2 = models.startProfileDownload("qwen3_asr", getConfig(), modelsRoot);
    assert.equal(dlOk2, true);
    const dlCall2 = env.nativeCalls.filter((c) => c.id === "lyricforge.download_start").pop();
    const dlPayload2 = JSON.parse(dlCall2.args[0]);
    assert.equal(dlPayload2.files.length, 6);

    // Seed dummy NVS file and verify deleteProfileFiles calls lyricforge.unload BEFORE removing file
    const nvsDir = path.join(modelsRoot, "nvs");
    const nvsFile = path.join(nvsDir, "nvs-p-v5-f16.gguf");
    fs.mkdirSync(nvsDir, { recursive: true });
    fs.writeFileSync(nvsFile, "stub-gguf", "utf8");

    const callEvents = [];
    const origCall = globalThis.betterncm_native.native_plugin.call;
    const origRemove = globalThis.betterncm_native.fs.remove;
    globalThis.betterncm_native.native_plugin.call = (id, args) => {
      callEvents.push(`native:${id}`);
      return origCall(id, args);
    };
    globalThis.betterncm_native.fs.remove = (p) => {
      callEvents.push(`remove:${path.basename(p)}`);
      return origRemove(p);
    };

    const deleted = models.deleteProfileFiles("nvs-p-v1", getConfig(), modelsRoot);
    assert.equal(deleted, true);
    assert.equal(fs.existsSync(nvsFile), false);
    const unloadIdx = callEvents.indexOf("native:lyricforge.unload");
    const removeIdx = callEvents.indexOf("remove:nvs-p-v5-f16.gguf");
    assert.ok(unloadIdx >= 0 && removeIdx > unloadIdx, "unload must execute before file removal");
  });
});

describe("M3: ui/settings-panel 4-tab UI", () => {
  let prevDoc;
  let prevWin;
  let prevNative;
  let mountedPanels;

  beforeEach(() => {
    prevDoc = globalThis.document;
    prevWin = globalThis.window;
    prevNative = globalThis.betterncm_native;
    globalThis.document = createInteractiveMockDom();
    globalThis.window = { innerHeight: 900 };
    mountedPanels = [];
  });

  afterEach(async () => {
    if (mountedPanels.length > 0) {
      await delay(860);
      for (const p of mountedPanels) {
        p.isConnected = false;
      }
      await delay(860);
    }
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.betterncm_native = prevNative;
  });

  function createHarness(initialCfg = {}) {
    let cfg = cloneJson(Object.assign({}, DEFAULT_CONFIG, initialCfg));
    const syncNativeCalls = [];
    const nativeCalls = [];
    const clearCacheCalls = [];
    const cancelActionCalls = [];
    let statusObj = {
      modelType: cfg.align.modelType,
      modelReady: true,
      modelLoaded: false,
      busy: false,
      download: { active: false, tag: "" },
      models: {
        nla_v3: { ready: true, loaded: false },
        sense_voice: { ready: false, loaded: false },
        nvs_m_v1: { ready: true, loaded: false },
        nvs_p_v5: { ready: false, loaded: false },
        silero_vad: { ready: false, loaded: false },
        qwen3_asr: { ready: false, loaded: false },
      },
    };

    const listeners = new Set();
    const publicApi = {
      version: "0.1.0",
      getCurrentState: () => ({
        enabled: cfg.general.enabled !== false,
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
      actions: {
        generate: () => {},
        translate: () => {},
        romanize: () => {},
        realign: () => {},
        cancel: () => {
          cancelActionCalls.push("cancel");
        },
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };

    const nativeBridge = {
      checkNativeAvailable: () => true,
      getPlayingSongId: () => "888",
      syncNativeConfig: (nextCfg) => {
        syncNativeCalls.push(cloneJson(nextCfg));
        return true;
      },
      nativeCall: (id, args = []) => {
        nativeCalls.push({ id, args });
        if (id === "lyricforge.status") return JSON.stringify(statusObj);
        return JSON.stringify({ ok: true });
      },
      nativeCallJson: (id, args = []) => {
        nativeCalls.push({ id, args });
        if (id === "lyricforge.status") return cloneJson(statusObj);
        return { ok: true };
      },
      localAsrCancel: (jobId) => {
        nativeCalls.push({ id: "lyricforge.local_asr_cancel", args: [jobId] });
        return { ok: true };
      },
    };

    globalThis.betterncm_native = {
      native_plugin: {
        getRegisteredAPIs: () => ["lyricforge.status", "lyricforge.download_start", "lyricforge.unload"],
        call: (id, args) => nativeBridge.nativeCall(id, args),
      },
      fs: {
        exists: () => false,
        readDir: () => [],
        remove: () => {},
      },
    };

    const panel = createSettingsPanel({
      getConfig: () => cfg,
      updateConfig: (patch) => {
        for (const k of Object.keys(patch || {})) {
          if (patch[k] && typeof patch[k] === "object" && !Array.isArray(patch[k])) {
            cfg[k] = Object.assign({}, cfg[k] || {}, patch[k]);
          } else {
            cfg[k] = patch[k];
          }
        }
        return cfg;
      },
      saveConfig: () => {},
      models,
      cache: {
        getCacheStats: () => ({ count: 3, totalBytes: 2048, cacheDir: "C:\\cache" }),
        clearCache: (opts) => {
          clearCacheCalls.push(opts);
          return 1;
        },
      },
      nativeBridge,
      publicApi,
      getPublicApi: () => publicApi,
      events: { emit: () => {} },
    });

    panel.isConnected = true;
    mountedPanels.push(panel);

    return {
      panel,
      getCfg: () => cfg,
      setStatus: (nextStatus) => {
        statusObj = Object.assign({}, statusObj, nextStatus);
      },
      syncNativeCalls,
      nativeCalls,
      clearCacheCalls,
      cancelActionCalls,
    };
  }

  function findRowByTitle(root, titlePrefix) {
    return root.querySelectorAll(".lf-row").find((r) => {
      const strong = r.querySelector("strong");
      return strong && strong.textContent.startsWith(titlePrefix);
    });
  }

  function selectGlassOption(selectEl, matchText) {
    const opt = selectEl.querySelectorAll(".lf-select-option").find((o) =>
      o.textContent.includes(matchText)
    );
    assert.ok(opt, `glass option containing "${matchText}" not found`);
    opt.click();
  }

  it("renders 4 tabs and supports generate route/ASR/NVS switching and tag-scoped model actions", async () => {
    const h = createHarness();
    const tabBtns = h.panel.querySelectorAll(".lf-tab-btn");
    assert.deepEqual(
      tabBtns.map((b) => b.textContent),
      ["生成", "翻译", "对齐", "通用"]
    );

    // Ensure starting on "生成"
    tabBtns[0].click();

    // NVS switch is enabled on cloud_audio route
    const vocalRow = findRowByTitle(h.panel, "生成前使用 NVS 分离人声");
    const vocalInput = vocalRow.querySelector("input");
    assert.equal(vocalInput.disabled, false);
    vocalInput.checked = true;
    vocalInput.dispatchEvent(new Event("change"));
    assert.equal(h.getCfg().generate.useVocalSep, true);

    // Route switching: cloud_audio -> local_asr -> cloud_asr -> local_asr
    const btnLocal = h.panel.querySelectorAll(".lf-seg-btn").find((b) => b.textContent.trim() === "本地ASR");
    const btnCloudAsr = h.panel.querySelectorAll(".lf-seg-btn").find((b) => b.textContent.trim() === "云端ASR");
    assert.ok(btnLocal && btnCloudAsr);
    btnCloudAsr.click();
    assert.equal(h.getCfg().generate.route, "cloud_asr");
    btnLocal.click();
    assert.equal(h.getCfg().generate.route, "local_asr");

    const cards = h.panel.querySelectorAll(".lf-card");
    const cloudCard = cards.find((c) => c.querySelector(".lf-card-title")?.textContent.includes("云端原生音频端点"));
    const localCard = cards.find((c) => c.querySelector(".lf-card-title")?.textContent.includes("本地ASR 与 Silero VAD"));
    const cloudAsrCard = cards.find((c) => c.querySelector(".lf-card-title")?.textContent.includes("云端ASR 接口"));
    assert.equal(cloudCard.classList.contains("is-hidden"), true);
    assert.equal(localCard.classList.contains("is-hidden"), false);
    assert.equal(cloudAsrCard.classList.contains("is-hidden"), true);

    // NVS switch remains enabled on local_asr route
    assert.equal(vocalInput.disabled, false);

    // NVS preset switching: nvs-m-v1 -> nvs-p-v5
    const nvsRow = findRowByTitle(h.panel, "NVS 人声分离档位");
    selectGlassOption(nvsRow.querySelector(".lf-select"), "NVS-P v5");
    assert.equal(h.getCfg().generate.nvsModel, "nvs-p-v5");
    assert.ok(h.syncNativeCalls.some((c) => c.generate.nvsModel === "nvs-p-v5"));

    // ASR model switching: sense_voice -> qwen3_asr
    const asrRow = findRowByTitle(h.panel, "本地 ASR 识别模型");
    selectGlassOption(asrRow.querySelector(".lf-select"), "Qwen3-ASR-0.6B");
    assert.equal(h.getCfg().generate.localAsrModel, "qwen3_asr");

    // Verify slot 3 updated to Qwen3-ASR and click download
    const slots = h.panel.querySelectorAll(".lf-model-slot");
    assert.equal(slots.length, 3);
    assert.ok(slots[2].textContent.includes("Qwen3-ASR-0.6B"));

    const dlBtnQwen = slots[2].querySelectorAll("button").find((b) => b.textContent.includes("下载"));
    dlBtnQwen.click();
    const startCall = h.nativeCalls.find((c) => c.id === "lyricforge.download_start");
    assert.ok(startCall);
    assert.equal(JSON.parse(startCall.args[0]).tag, "qwen3_asr");

    // Simulate active download for qwen3_asr -> slots 0 and 1 must disable their download buttons (single-download collision)
    h.setStatus({
      download: {
        active: true,
        tag: "qwen3_asr",
        fileIndex: 0,
        totalFiles: 6,
        currentFile: "conv_frontend.onnx",
        downloaded: 1024 * 1024,
        total: 4 * 1024 * 1024,
      },
    });
    // Wait for 800ms timer to invoke refreshStatus
    await delay(860);

    const cancelBtnQwen = slots[2].querySelectorAll("button").find((b) => b.textContent === "取消");
    const dlBtnNvs = slots[0].querySelectorAll("button").find((b) => b.textContent.includes("下载"));
    const dlBtnVad = slots[1].querySelectorAll("button").find((b) => b.textContent.includes("下载"));
    assert.equal(cancelBtnQwen.style.display, "");
    assert.equal(slots[2].querySelector(".lf-progress-wrap").classList.contains("show"), true);
    assert.equal(slots[0].querySelector(".lf-progress-wrap").classList.contains("show"), false);
    assert.equal(dlBtnNvs.disabled, true);
    assert.equal(dlBtnVad.disabled, true);

    cancelBtnQwen.click();
    assert.ok(h.nativeCalls.some((c) => c.id === "lyricforge.download_cancel"));

    // Simulate idle with nvs_p_v5 ready -> delete triggers unload
    h.setStatus({
      download: { active: false, tag: "" },
      models: {
        nla_v3: { ready: true, loaded: false },
        sense_voice: { ready: false, loaded: false },
        nvs_m_v1: { ready: true, loaded: false },
        nvs_p_v5: { ready: true, loaded: false },
        silero_vad: { ready: false, loaded: false },
        qwen3_asr: { ready: false, loaded: false },
      },
    });
    await delay(860);
    const delBtnNvs = slots[0].querySelectorAll("button").find((b) => b.textContent === "删除模型");
    assert.equal(delBtnNvs.disabled, false);
    delBtnNvs.click();
    assert.ok(h.nativeCalls.some((c) => c.id === "lyricforge.unload"));

    // Switch back to cloud_audio
    const btnCloud = h.panel.querySelectorAll(".lf-seg-btn").find((b) => b.textContent.trim() === "原生音频LLM");
    btnCloud.click();
    assert.equal(h.getCfg().generate.route, "cloud_audio");
    assert.equal(cloudCard.classList.contains("is-hidden"), false);
  });

  it("supports general tab controls (master switch, perf, proxy, v2 cache) and align tab syncNativeConfig", () => {
    const h = createHarness();
    const tabBtns = h.panel.querySelectorAll(".lf-tab-btn");

    // 1. Align tab uses syncNativeConfig instead of partial lyricforge.configure
    tabBtns[2].click(); // "对齐"
    const alignModelRow = findRowByTitle(h.panel, "对齐模型");
    selectGlassOption(alignModelRow.querySelector(".lf-select"), "SenseVoice-small");
    assert.equal(h.getCfg().align.modelType, "sense_voice");
    assert.ok(
      h.syncNativeCalls.some((c) => c.align.modelType === "sense_voice"),
      "对齐 tab must call syncNativeConfig"
    );
    assert.equal(
      h.nativeCalls.some((c) => c.id === "lyricforge.configure"),
      false,
      "对齐 tab must not bypass syncNativeConfig with partial configure"
    );

    // 2. General tab controls
    tabBtns[3].click(); // "通用"

    // Performance sliders -> syncNativeConfig
    const threadsRow = findRowByTitle(h.panel, "原生推理线程数");
    const threadsInput = threadsRow.querySelector("input");
    threadsInput.value = "4";
    threadsInput.dispatchEvent(new Event("change"));
    assert.equal(h.getCfg().align.numThreads, 4);

    const idleRow = findRowByTitle(h.panel, "空闲自动卸载模型");
    const idleInput = idleRow.querySelector("input");
    idleInput.value = "12";
    idleInput.dispatchEvent(new Event("change"));
    assert.equal(h.getCfg().align.idleUnloadMin, 12);
    assert.ok(h.syncNativeCalls.some((c) => c.align.numThreads === 4 && c.align.idleUnloadMin === 12));

    // Proxy mode + custom URL
    const proxyRow = findRowByTitle(h.panel, "代理模式");
    selectGlassOption(proxyRow.querySelector(".lf-select"), "custom");
    assert.equal(h.getCfg().proxy.mode, "custom");
    const proxyUrlRow = findRowByTitle(h.panel, "自定义代理地址");
    const proxyUrlInput = proxyUrlRow.querySelector("input");
    proxyUrlInput.value = "http://127.0.0.1:7890";
    proxyUrlInput.dispatchEvent(new Event("change"));
    assert.equal(h.getCfg().proxy.url, "http://127.0.0.1:7890");

    // Cache buttons
    const cacheBtns = h.panel.querySelectorAll(".lf-card").find((c) =>
      c.querySelector(".lf-card-title")?.textContent.includes("本地分片缓存管理")
    ).querySelectorAll("button");
    cacheBtns.find((b) => b.textContent === "清空全部缓存").click();
    cacheBtns.find((b) => b.textContent === "清空当前曲缓存").click();
    cacheBtns.find((b) => b.textContent === "仅清空翻译/音译缓存").click();
    cacheBtns.find((b) => b.textContent === "仅清空对齐缓存").click();
    assert.deepEqual(h.clearCacheCalls, [
      { branch: "all" },
      { branch: "all", songId: "888" },
      { branch: "translated" },
      { branch: "romanized" },
      { branch: "aligned" },
    ]);

    // Master switch -> false cancels tasks and disables topbar action buttons
    const masterRow = findRowByTitle(h.panel, "启用 LyricForge 插件");
    const masterInput = masterRow.querySelector("input");
    masterInput.checked = false;
    masterInput.dispatchEvent(new Event("change"));

    assert.equal(h.getCfg().general.enabled, false);
    assert.ok(h.cancelActionCalls.length >= 1);
    assert.ok(h.nativeCalls.some((c) => c.id === "lyricforge.cancel"));
    assert.ok(h.nativeCalls.some((c) => c.id === "lyricforge.local_asr_cancel"));

    const topbarStatus = h.panel.querySelector(".lf-topbar-status");
    const topbarBtns = h.panel.querySelector(".lf-topbar-actions").querySelectorAll("button");
    assert.ok(topbarStatus.textContent.includes("插件已在通用设置中停用"));
    assert.equal(
      topbarBtns.filter((b) => b.textContent !== "取消任务").every((b) => b.disabled === true),
      true
    );

    // Restore tab selection to "生成" for subsequent tests
    tabBtns[0].click();
  });
});

describe("M3: local_asr + generator + closed-loop pipeline + fetch-interceptor", () => {
  let env;

  beforeEach(async () => {
    env = createCoreTestEnv();
    const paths = await resolvePaths();
    cache.setCacheDir(paths.cacheDir);
    await loadConfig();
    clearSongMetaFlagsForTest();
  });

  afterEach(() => {
    uninstallFetchInterceptor();
    env.cleanup();
  });

  it("transcribeLocalLyrics streams progress & incremental lines, formats roughLrc, and cancels via AbortSignal", async () => {
    assert.equal(normalizeNvsModel("nvs-p-v1"), "nvs-p-v5");
    assert.equal(normalizeNvsModel("nvs_p_v1"), "nvs-p-v5");
    assert.equal(normalizeNvsModel("nvs-m-v1"), "nvs-m-v1");
    assert.equal(
      formatRoughLrc([
        { startMs: 1230, text: "First line" },
        { startMs: 65040, text: "Second line" },
      ]),
      "[00:01.23] First line\n[01:05.04] Second line"
    );

    const states = [];
    const streamedLines = [];
    let pollStep = 0;

    const res = await transcribeLocalLyrics({
      songId: "track-1",
      audioPath: "C:\\music\\track-1.flac",
      asrModel: "qwen3_asr",
      langHint: "en",
      useVocalSep: true,
      nvsModel: "nvs-p-v1",
      vadThreshold: 0.45,
      minPollMs: 10,
      maxPollMs: 20,
      transport: {
        start: async (req) => {
          assert.equal(req.nvsModel, "nvs-p-v5");
          assert.equal(req.asrModel, "qwen3_asr");
          assert.equal(req.useVocalSep, true);
          return { ok: true, jobId: 42 };
        },
        poll: async (jobId) => {
          assert.equal(jobId, 42);
          pollStep++;
          if (pollStep === 1) return { ok: true, state: "decoding", stageLabel: "解码中", lines: [] };
          if (pollStep === 2) return { ok: true, state: "separating", nvsDone: 1, nvsTotal: 2, lines: [] };
          if (pollStep === 3) return { ok: true, state: "vad", lines: [] };
          if (pollStep === 4) {
            return {
              ok: true,
              state: "transcribing",
              segDone: 1,
              segTotal: 2,
              lines: [{ index: 0, startMs: 1000, endMs: 3200, text: "Hello world" }],
            };
          }
          return {
            ok: true,
            state: "done",
            segDone: 2,
            segTotal: 2,
            lines: [
              // Repeat index 0 to verify deduplication, plus new index 1
              { index: 0, startMs: 1000, endMs: 3200, text: "Hello world" },
              { index: 1, startMs: 4000, endMs: 6500, text: "Second line" },
            ],
          };
        },
        cancel: async () => ({ ok: true }),
      },
      onProgress: (p) => states.push(p.state),
      onLine: (line) => streamedLines.push(line),
    });

    assert.equal(res.ok, true);
    assert.deepEqual(states, ["decoding", "separating", "vad", "transcribing", "done"]);
    assert.equal(streamedLines.length, 2);
    assert.deepEqual(res.plainLines, ["Hello world", "Second line"]);
    assert.equal(res.roughLrc, "[00:01.00] Hello world\n[00:04.00] Second line");

    // AbortSignal immediate cancellation
    const ctrl = new AbortController();
    const cancelledJobIds = [];
    let abortPollCount = 0;
    const cancelPromise = transcribeLocalLyrics({
      songId: "track-abort",
      audioPath: "C:\\music\\track-abort.mp3",
      signal: ctrl.signal,
      minPollMs: 10,
      maxPollMs: 20,
      transport: {
        start: async () => ({ ok: true, jobId: 77 }),
        poll: async () => {
          abortPollCount++;
          if (abortPollCount === 1) {
            setTimeout(() => ctrl.abort(), 5);
            return { ok: true, state: "separating", nvsDone: 1, nvsTotal: 10, lines: [] };
          }
          return { ok: true, state: "separating", nvsDone: 2, nvsTotal: 10, lines: [] };
        },
        cancel: async (jobId) => {
          cancelledJobIds.push(jobId);
          return { ok: true };
        },
      },
    });

    await assert.rejects(cancelPromise, (err) => Boolean(err?.isCancelled));
    assert.deepEqual(cancelledJobIds, [77]);
  });

  it("generator handles cloud_audio NVS fields + NVS_MODEL_MISSING and local_asr unsynced output", async () => {
    // 1. cloud_audio with useVocalSep + nvsModel normalization + NVS_MODEL_MISSING mapping
    const httpReqs = [];
    const sink = createLyricSink({
      getConfig: () => ({ translate: { streamGranularity: "line" } }),
      getPlayingSongId: () => "cloud-1",
    });

    const genCloud = createGenerator({
      getConfig: () => ({
        proxy: { mode: "system", url: "" },
        generate: {
          route: "cloud_audio",
          useVocalSep: true,
          nvsModel: "nvs-p-v1",
          audioSampleRate: 16000,
          audioBitrateKbps: 40,
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k", model: "m" },
        },
      }),
      cache,
      sink,
      nativeBridge: {
        getPlayingSongId: () => "cloud-1",
        getPlayingSongMeta: () => ({ songId: "cloud-1", title: "Cloud", artist: "A" }),
        resolveAudioSource: () => ({ audioPath: "C:\\a.flac", isEncryptedNcm: false, cacheSize: 0 }),
        getPaths: () => ({ modelsRoot: "D:\\LF\\models", ncmAudioCacheDir: "D:\\NCM" }),
      },
      transport: {
        httpStart: async (req) => {
          httpReqs.push(req);
          return { ok: true, reqId: 1 };
        },
        httpPoll: async () => ({
          ok: true,
          state: "error",
          status: 0,
          errorCode: "NVS_MODEL_MISSING",
          error: "NVS model missing",
        }),
        httpCancel: async () => ({ ok: true }),
      },
    });

    const errRes = await genCloud.generateTrack({ songId: "cloud-1", force: true });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.errorCode, "NVS_MODEL_MISSING");
    assert.ok(errRes.error.includes("NVS 人声分离模型文件缺失"));
    assert.equal(httpReqs[0].audioSource.useVocalSep, true);
    assert.equal(httpReqs[0].audioSource.nvsModel, "nvs-p-v5");
    assert.equal(httpReqs[0].audioSource.nvsDir, "D:\\LF\\models\\nvs");

    // 2. local_asr saves mode: "local_asr", hasTimestamps: false, and sets window.currentLyrics.unsynced = true
    const genLocal = createGenerator({
      getConfig: () => ({
        generate: {
          route: "local_asr",
          useVocalSep: true,
          nvsModel: "nvs-m-v1",
          localAsrModel: "sense_voice",
          localAsrLang: "en",
          vadThreshold: 0.45,
        },
        align: { numThreads: 2 },
      }),
      cache,
      sink,
      nativeBridge: {
        getPlayingSongId: () => "local-1",
        resolveAudioSource: () => ({ audioPath: "C:\\local-1.mp3", isEncryptedNcm: false, cacheSize: 0 }),
        getPaths: () => ({ modelsRoot: "D:\\LF\\models", ncmAudioCacheDir: "D:\\NCM" }),
      },
      localAsrTransport: {
        start: async () => ({ ok: true, jobId: 9 }),
        poll: async () => ({
          ok: true,
          state: "done",
          lines: [
            { index: 0, startMs: 1200, endMs: 3200, text: "Hello darkness" },
            { index: 1, startMs: 4200, endMs: 6500, text: "My old friend" },
          ],
        }),
        cancel: async () => ({ ok: true }),
      },
    });

    const localRes = await genLocal.generateTrack({ songId: "local-1", force: true });
    assert.equal(localRes.ok, true);
    assert.equal(localRes.mode, "local_asr");
    assert.equal(localRes.hasTimestamps, false);
    assert.equal(globalThis.currentLyrics.unsynced, true);

    const doc = cache.readSongCache("local-1");
    assert.equal(doc.generated.mode, "local_asr");
    assert.equal(doc.generated.hasTimestamps, false);
    assert.ok(doc.generated.roughLrc.includes("[00:01.20] Hello darkness"));

    sink.dispose();
  });

  it("executes full closed loop (local_asr -> NLA v3 blind align -> reconcile generated.lrc -> translate -> v2 cache -> 0ms replay) and honors master switch", async () => {
    const songId = "loop-900";
    let cfg = {
      general: { enabled: true },
      proxy: { mode: "system", url: "" },
      generate: {
        route: "local_asr",
        useVocalSep: true,
        nvsModel: "nvs-m-v1",
        localAsrModel: "sense_voice",
        localAsrLang: "en",
        vadThreshold: 0.45,
      },
      translate: {
        autoTranslate: true,
        autoRomanize: false,
        foreignLineThreshold: 2,
        attachAudio: false,
        streamGranularity: "line",
        endpoint: {
          protocol: "openai-chat",
          baseUrl: "http://127.0.0.1:3425/v1",
          apiKey: "magpie",
          model: "group/deepseek-flash",
        },
        romanizeIndependent: false,
        romanizeEndpoint: {},
      },
      align: {
        enabled: true,
        modelType: "nla_v3",
        autoFixLrcOffset: true,
        numThreads: 2,
        idleUnloadMin: 5,
      },
    };

    const submitPayloads = [];
    const sink = createLyricSink({
      getConfig: () => cfg,
      getPlayingSongId: () => songId,
    });

    const nativeBridge = {
      checkNativeAvailable: () => true,
      getPlayingSongId: () => songId,
      getPlayingSongMeta: () => ({ songId, title: "Loop Song", artist: "Artist" }),
      resolveAudioSource: () => ({ audioPath: "C:\\music\\loop-900.flac", isEncryptedNcm: false, cacheSize: 4096000 }),
      getPaths: () => ({ modelsRoot: "D:\\LF\\models", ncmAudioCacheDir: "D:\\NCM" }),
      nativeCall: () => JSON.stringify({ ok: true }),
      nativeCallJson: (id, args = []) => {
        if (id === "lyricforge.status") {
          return { modelType: "nla_v3", modelReady: true, busy: false };
        }
        if (id === "lyricforge.submit") {
          submitPayloads.push(JSON.parse(args[0]));
          return { ok: true, generation: 11 };
        }
        if (id === "lyricforge.poll") {
          return {
            generation: 11,
            songId,
            done: true,
            alignedCount: 2,
            totalCount: 2,
            lines: [
              { index: 0, usedModel: true, words: [{ w: "Hello ", t: 1500, d: 400 }, { w: "world", t: 1900, d: 500 }] },
              { index: 1, usedModel: true, words: [{ w: "Good ", t: 5200, d: 400 }, { w: "night", t: 5600, d: 500 }] },
            ],
          };
        }
        return { ok: true };
      },
    };

    const generator = createGenerator({
      getConfig: () => cfg,
      cache,
      sink,
      nativeBridge,
      localAsrTransport: {
        start: async () => ({ ok: true, jobId: 33 }),
        poll: async () => ({
          ok: true,
          state: "done",
          lines: [
            { index: 0, startMs: 1000, endMs: 3000, text: "Hello world" },
            { index: 1, startMs: 5000, endMs: 7000, text: "Good night" },
          ],
        }),
        cancel: async () => ({ ok: true }),
      },
    });

    const align = createAlignController({
      getConfig: () => cfg,
      nativeBridge,
      cache,
      sink,
      parser,
    });

    const translator = createTranslator({
      getConfig: () => cfg,
      cache,
      sink,
      nativeBridge,
      parser,
      transport: {
        httpStart: async () => ({ ok: true, reqId: 1 }),
        httpPoll: async () => ({
          ok: true,
          state: "done",
          status: 200,
          chunks: [
            'data: {"choices":[{"delta":{"content":"[0|T] 你好世界\\n[1|T] 晚安\\n"}}]}\n\ndata: [DONE]\n\n',
          ],
        }),
        httpCancel: async () => ({ ok: true }),
      },
    });

    const runner = createGeneratePipelineRunner({
      getConfig: () => cfg,
      cache,
      parser,
      nativeBridge,
      stateStore: { notify() {}, setHint() {}, setError() {} },
      generator,
      align,
      translator,
    });

    const runRes = await runner({ songId, force: true });
    assert.equal(runRes.ok, true);

    // NLA v3 submitted with unsynced: 1 (unconstrained blind alignment)
    assert.equal(submitPayloads.length, 1);
    assert.equal(submitPayloads[0].unsynced, 1);

    // Check reconciled v2 cache
    const doc = cache.readSongCache(songId);
    assert.equal(doc.generated.hasTimestamps, true);
    assert.equal(doc.generated.syncedBy, "nla_v3");
    assert.ok(doc.generated.lrc.includes("[00:01.500]Hello world"));
    assert.ok(doc.generated.lrc.includes("[00:05.200]Good night"));
    assert.ok(doc.aligned?.nla_v3?.lines?.["0"]);
    assert.ok(doc.generated.lrcHash, "reconciled generated.lrcHash must be populated");
    assert.equal(
      doc.aligned.nla_v3.lrcHash,
      doc.generated.lrcHash,
      "aligned.nla_v3.lrcHash must match NLA-synced generated.lrcHash (not stale unsynced hash)"
    );
    assert.equal(doc.translated?.lrcHash, doc.generated.lrcHash);
    assert.equal(doc.translated?.lines?.["0"], "你好世界");
    assert.equal(doc.translated?.lines?.["1"], "晚安");

    // Seed unsynced fallback song ("loop-fallback") where generated.hasTimestamps is false alongside complete aligned.nla_v3
    const fallbackLyrics = [
      { time: 1000, originalLyric: "First line" },
      { time: 4000, originalLyric: "Second line" },
    ];
    const fallbackHash = parser.computeLrcHash(fallbackLyrics, false);
    await cache.updateSongCacheBranch("loop-fallback", (d) => {
      d.generated = {
        mode: "local_asr",
        lrc: "First line\nSecond line",
        plainLines: ["First line", "Second line"],
        hasTimestamps: false,
      };
      d.aligned = {
        nla_v3: {
          lrcHash: fallbackHash,
          partial: false,
          totalLines: 2,
          lines: {
            "0": [{ w: "First", t: 1000, d: 400 }, { w: " line", t: 1400, d: 400 }],
            "1": [{ w: "Second", t: 4000, d: 400 }, { w: " line", t: 4400, d: 400 }],
          },
        },
      };
      d.translated = { lrcHash: fallbackHash, lines: { "0": "第一句", "1": "第二句" } };
      d.romanized = { lrcHash: fallbackHash, lines: { "0": "di yi ju", "1": "di er ju" } };
      return d;
    });

    // Install fetch-interceptor for 0ms replay verification
    globalThis.window = {
      location: { origin: "https://music.163.com" },
      fetch: async () => new Response(JSON.stringify({ code: 200, data: -400 }), { status: 200 }),
    };
    installFetchInterceptor({
      getConfig: () => cfg,
      cache,
      parser,
    });

    const replay1 = await (await globalThis.window.fetch(`https://music.163.com/api/song/lyric/v1?id=${songId}`)).json();
    assert.ok(replay1.lrc?.lyric?.includes("[00:01.500]Hello world"));
    assert.ok(replay1.yrc?.lyric?.includes("(1500,400,0)Hello "));
    assert.ok(replay1.tlyric?.lyric?.includes("你好世界"));

    const replayFallback = await (await globalThis.window.fetch("https://music.163.com/api/cloud/lyric/get?id=loop-fallback")).json();
    assert.ok(replayFallback.lrc.includes("[00:01.000]First line"));
    assert.ok(replayFallback.yrc.includes("(1000,400,0)First"));
    assert.ok(replayFallback.tlyric.includes("第一句"));
    assert.ok(replayFallback.romalrc.includes("di yi ju"));

    // Master switch disabled: fetch-interceptor bypasses cache injection and pipeline blocks
    cfg.general.enabled = false;
    const bypassed = await (await globalThis.window.fetch(`https://music.163.com/api/song/lyric/v1?id=${songId}`)).json();
    assert.equal(bypassed.data, -400);
    assert.equal(bypassed.yrc, undefined);

    const disabledRun = await runner({ songId, force: true });
    assert.deepEqual(disabledRun, { ok: false, reason: "PLUGIN_DISABLED" });

    align.stopAll();
    sink.dispose();
  });

  it("completes NLA v3 alignment promptly without 6-minute stall when .uc cache is already complete despite fallback lines", async () => {
    const songId = "complete-uc-1";
    const ncmCacheDir = path.join(env.tempRoot, "NcmCache");
    fs.mkdirSync(ncmCacheDir, { recursive: true });
    const ucPath = path.join(ncmCacheDir, `${songId}-999-test.uc`);
    const idxPath = path.join(ncmCacheDir, `${songId}-999-test.idx`);
    const fakeBytes = Buffer.alloc(524288, 0xa3);
    fs.writeFileSync(ucPath, fakeBytes);
    fs.writeFileSync(idxPath, JSON.stringify({ size: String(fakeBytes.length), t: true, zone: [`0 ${fakeBytes.length - 1}`] }));

    const cfg = {
      general: { enabled: true },
      align: { enabled: true, modelType: "nla_v3", autoFixLrcOffset: true, numThreads: 2, idleUnloadMin: 5 },
    };

    const sink = createLyricSink({
      getConfig: () => cfg,
      getPlayingSongId: () => songId,
    });

    globalThis.window.currentLyrics = {
      songId,
      hash: `${songId}-lfgen`,
      unsynced: true,
      lyrics: [
        { time: 0, duration: 0, originalLyric: "First recognized line", unsynced: true },
        { time: 999999999, duration: 0, originalLyric: "Unmatched instrumental fragment", unsynced: true },
      ],
    };

    const nativeBridge = {
      checkNativeAvailable: () => true,
      getPlayingSongId: () => songId,
      getPlayingSongMeta: () => ({ songId, title: "Complete UC", artist: "Tester" }),
      getNcmAudioCacheDir: () => ncmCacheDir,
      resolveAudioSource: () => ({ audioPath: "", isEncryptedNcm: false, cacheSize: fakeBytes.length }),
      getPaths: () => ({ modelsRoot: path.join(env.dataRoot, "LyricForge", "models"), ncmAudioCacheDir: ncmCacheDir }),
      nativeCall: () => JSON.stringify({ ok: true }),
      nativeCallJson: (id) => {
        if (id === "lyricforge.status") return { modelType: "nla_v3", modelReady: true, busy: false };
        if (id === "lyricforge.submit") return { ok: true, generation: 21 };
        if (id === "lyricforge.poll") {
          return {
            generation: 21,
            songId,
            done: true,
            alignedCount: 2,
            totalCount: 2,
            lines: [
              { index: 0, usedModel: true, words: [{ w: "First", t: 1000, d: 400 }, { w: " recognized", t: 1400, d: 400 }] },
              { index: 1, usedModel: false, words: [] },
            ],
          };
        }
        return { ok: true };
      },
    };

    const align = createAlignController({
      getConfig: () => cfg,
      nativeBridge,
      cache,
      sink,
      parser,
    });

    try {
      const res = await Promise.race([
        align.realignCurrentTrack({ force: true, preferModel: "nla_v3" }),
        delay(1200).then(() => ({ ok: false, reason: "STALLED_ON_COMPLETE_UC" })),
      ]);
      assert.equal(res.ok, true, `Expected prompt completion on complete .uc cache, got: ${JSON.stringify(res)}`);
      assert.notEqual(res.reason, "STALLED_ON_COMPLETE_UC");
      const doc = cache.readSongCache(songId);
      assert.ok(doc?.aligned?.nla_v3?.lines?.["0"], "aligned.nla_v3 should be persisted immediately");
    } finally {
      align.stopAll();
      sink.dispose();
    }
  });

  it("ignores external lyrics-updated re-emissions while runGeneratePipeline owns the song (prevents superseded align & premature unsynced translation)", async () => {
    const songId = "repro-rnp-1";
    const ncmCacheDir = path.join(env.tempRoot, "NcmCacheRnp");
    fs.mkdirSync(ncmCacheDir, { recursive: true });
    const ucPath = path.join(ncmCacheDir, `${songId}-999-test.uc`);
    const idxPath = path.join(ncmCacheDir, `${songId}-999-test.idx`);
    const fakeBytes = Buffer.alloc(524288, 0xa3);
    fs.writeFileSync(ucPath, fakeBytes);
    fs.writeFileSync(idxPath, JSON.stringify({ size: String(fakeBytes.length), t: true, zone: [`0 ${fakeBytes.length - 1}`] }));

    const forgeDir = path.join(env.dataRoot, "LyricForge");
    fs.mkdirSync(forgeDir, { recursive: true });
    fs.writeFileSync(
      path.join(forgeDir, "config.json"),
      JSON.stringify({
        v: 2,
        general: { enabled: true },
        generate: { route: "local_asr", useVocalSep: false, localAsrModel: "sense_voice" },
        translate: {
          autoTranslate: true,
          autoRomanize: false,
          foreignLineThreshold: 1,
          endpoint: { protocol: "openai-chat", baseUrl: "http://127.0.0.1:3425/v1", apiKey: "magpie", model: "group/deepseek-flash" },
        },
        align: { enabled: true, modelType: "nla_v3" },
      })
    );

    const prevPlugin = globalThis.plugin;
    const prevDoc = globalThis.document;
    const prevEvent = globalThis.Event;
    const docTarget = new EventTarget();
    const headChildren = [];

    globalThis.document = {
      head: { appendChild: (el) => headChildren.push(el) },
      getElementById: () => null,
      createElement: () => ({ id: "", textContent: "", style: {} }),
      dispatchEvent: (ev) => docTarget.dispatchEvent(ev),
      addEventListener: (t, fn, o) => docTarget.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => docTarget.removeEventListener(t, fn, o),
    };

    const winTarget = new EventTarget();
    globalThis.window = Object.assign(globalThis, {
      location: { origin: "https://music.163.com" },
      fetch: async () => new Response(JSON.stringify({ code: 200, data: -400 }), { status: 200 }),
      addEventListener: (t, fn, o) => winTarget.addEventListener(t, fn, o),
      removeEventListener: (t, fn, o) => winTarget.removeEventListener(t, fn, o),
      dispatchEvent: (ev) => winTarget.dispatchEvent(ev),
      currentLyrics: { songId, hash: `${songId}-init`, unsynced: false, lyrics: [] },
    });

    // Override betterncm_native & betterncm so src/index.js resolves to env.dataRoot and our mock native bridge
    globalThis.betterncm_native.app.datapath = () => env.dataRoot;
    globalThis.betterncm.app.getDataPath = async () => env.dataRoot;
    globalThis.betterncm.fs.readFileText = async () => "";

    let submitCount = 0;
    let pollCount = 0;
    const translatedPayloads = [];
    globalThis.betterncm_native.native_plugin.call = (id, args = []) => {
      if (id === "lyricforge.status") {
        return JSON.stringify({ modelType: "nla_v3", modelReady: true, busy: false });
      }
      if (id === "lyricforge.find_audio") {
        return ucPath;
      }
      if (id === "lyricforge.local_asr_start") {
        return JSON.stringify({ ok: true, jobId: 77 });
      }
      if (id === "lyricforge.local_asr_poll") {
        return JSON.stringify({
          ok: true,
          jobId: 77,
          state: "done",
          lines: [
            { index: 0, startMs: 1000, endMs: 2500, text: "Hello world" },
            { index: 1, startMs: 3000, endMs: 5000, text: "Good night" },
          ],
        });
      }
      if (id === "lyricforge.submit") {
        submitCount++;
        return JSON.stringify({ ok: true, generation: 50 + submitCount });
      }
      if (id === "lyricforge.poll") {
        pollCount++;
        if (pollCount === 1) {
          return JSON.stringify({ generation: 50 + submitCount, songId, done: false, alignedCount: 0, totalCount: 2, lines: [] });
        }
        return JSON.stringify({
          generation: 50 + submitCount,
          songId,
          done: true,
          alignedCount: 2,
          totalCount: 2,
          lines: [
            { index: 0, usedModel: true, words: [{ w: "Hello", t: 1200, d: 400 }, { w: " world", t: 1600, d: 500 }] },
            { index: 1, usedModel: true, words: [{ w: "Good", t: 3200, d: 400 }, { w: " night", t: 3600, d: 500 }] },
          ],
        });
      }
      if (id === "lyricforge.http_start") {
        const req = JSON.parse(args[0]);
        translatedPayloads.push(req.body);
        return JSON.stringify({ ok: true, reqId: 88 });
      }
      if (id === "lyricforge.http_poll") {
        return JSON.stringify({
          ok: true,
          reqId: 88,
          state: "done",
          status: 200,
          chunks: ['data: {"choices":[{"delta":{"content":"[0|T] 你好世界\\n[1|T] 晚安\\n"}}]}\n\ndata: [DONE]\n\n'],
        });
      }
      return JSON.stringify({ ok: true });
    };

    let onLoadFn = null;
    globalThis.plugin = {
      pluginPath: path.resolve(import.meta.dirname, ".."),
      onLoad: (fn) => { onLoadFn = fn; },
      onConfig: () => {},
    };

    // Simulate external RNP plugin reacting to unsynced lyrics-updated by prepending "歌词不支持滚动" and re-emitting
    let simulatedRnpOnce = false;
    let rnpTimer = 0;
    const onExternalLyrics = (ev) => {
      if (simulatedRnpOnce) return;
      if (ev?.detail?.unsynced && ev.detail.hash === `${songId}-lfgen`) {
        simulatedRnpOnce = true;
        rnpTimer = setTimeout(() => {
          rnpTimer = 0;
          if (!globalThis.window || !globalThis.document) return;
          const rnpDetail = {
            songId,
            hash: `${songId}-rnp-rewritten`,
            unsynced: true,
            lyrics: [
              { time: 0, duration: 999999999, originalLyric: "歌词不支持滚动", unsynced: true },
              ...ev.detail.lyrics,
            ],
          };
          globalThis.window.currentLyrics = rnpDetail;
          globalThis.document.dispatchEvent(new CustomEvent("lyrics-updated", { detail: rnpDetail }));
        }, 30);
      }
    };
    globalThis.document.addEventListener("lyrics-updated", onExternalLyrics);

    try {
      await import(`../src/index.js?repro=${Date.now()}`);
      assert.equal(typeof onLoadFn, "function");
      await onLoadFn();
      // Sync local ncmAudioCacheDir via path override so findBestCacheAudio sees our temp .uc file
      // (resolvePaths uses dataRoot parent + \Data\Local\NetEase\CloudMusic\Cache\Cache)
      const ncmParentCache = path.join(env.tempRoot, "Data", "Local", "NetEase", "CloudMusic", "Cache", "Cache");
      fs.mkdirSync(ncmParentCache, { recursive: true });
      fs.copyFileSync(ucPath, path.join(ncmParentCache, `${songId}-999-test.uc`));
      fs.copyFileSync(idxPath, path.join(ncmParentCache, `${songId}-999-test.idx`));

      const genRes = await globalThis.window.LyricForge.actions.generate({ force: true });
      assert.equal(genRes.ok, true, `Expected generate pipeline ok, got: ${JSON.stringify(genRes)}`);
      assert.equal(submitCount, 1, "NLA v3 alignment must not be superseded by external lyrics-updated");
      const doc = cache.readSongCache(songId);
      assert.ok(doc?.aligned?.nla_v3?.lines?.["0"], "aligned.nla_v3 must be saved");
      assert.equal(doc?.generated?.hasTimestamps, true, "generated.lrc must be reconciled with NLA timestamps");
      assert.equal(
        translatedPayloads.some((b) => b.includes("歌词不支持滚动")),
        false,
        "Premature translation must not run on RNP-injected unsynced notice"
      );
    } finally {
      if (rnpTimer) clearTimeout(rnpTimer);
      globalThis.document.removeEventListener("lyrics-updated", onExternalLyrics);
      globalThis.window.dispatchEvent(new prevEvent("beforeunload"));
      await delay(850);
      globalThis.plugin = prevPlugin;
      globalThis.document = prevDoc;
    }
  });
});
