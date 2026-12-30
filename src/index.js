// LyricForge 插件总装配入口与全链路串联编排

import {
  resolvePaths,
  getPaths,
  loadConfig,
  getConfig,
  updateConfig,
  saveConfig,
} from "./core/config.js";
import { createEventBus } from "./core/events.js";
import * as cache from "./core/cache.js";
import * as parser from "./core/lyric-parser.js";
import {
  formatLyricsForAudioTag,
  serializeLyricsForEditor,
  parseEditedLyrics,
} from "./core/lyric-editor-codec.js";
import * as models from "./core/models.js";
import * as nativeBridge from "./core/native-bridge.js";
import {
  installFetchInterceptor,
  uninstallFetchInterceptor,
  getSongMetaFlags,
} from "./sink/fetch-interceptor.js";
import { createLyricSink } from "./sink/lyric-sink.js";
import { installPublicApi } from "./sink/public-api.js";
import { createRnpnExtensionBridge } from "./sink/rnpn-extension.js";
import { openLyricEditorModal } from "./ui/lyric-editor-modal.js";
import { createTranslator, isEndpointReady } from "./llm/translator.js";
import { createGenerator } from "./llm/generator.js";
import { isCloudAsrEndpointReady } from "./llm/cloud-asr.js";
import { createAlignController } from "./align/index.js";
import {
  createAmllClient,
  isValidNcmNumericSongId,
  parseAmllTtml,
  matchAmllTranslationsToLyrics,
} from "./amll/index.js";
import { injectStyleSheet, buildConfigUI } from "./ui/index.js";

export function isPluginEnabled(cfgOverride = null) {
  const cfg = cfgOverride || getConfig();
  return cfg?.general?.enabled !== false;
}

function formatLrcTimestampMs(ms) {
  const safe = Math.max(0, Math.round(Number(ms) || 0));
  const min = String(Math.floor(safe / 60000)).padStart(2, "0");
  const sec = String(Math.floor((safe % 60000) / 1000)).padStart(2, "0");
  const milli = String(safe % 1000).padStart(3, "0");
  return `[${min}:${sec}.${milli}]`;
}

export function formatSyncedLrcFromLyrics(lyrics) {
  if (!Array.isArray(lyrics) || lyrics.length === 0) return "";
  const out = [];
  for (let i = 0; i < lyrics.length; i++) {
    const line = lyrics[i];
    if (!line) continue;
    const text = line.isInterlude ? "" : String(line.originalLyric || "").trim();
    out.push(`${formatLrcTimestampMs(line.time)}${text}`);
  }
  return out.join("\n");
}

export function getAmllPublicState(cfg = getConfig()) {
  const pluginEnabled = isPluginEnabled(cfg);
  const amllCfg = cfg?.amll || {};
  const configured = Boolean(amllCfg.enabled);
  return {
    enabled: Boolean(pluginEnabled && configured),
    configured,
    pluginEnabled,
    preferOverAlign: amllCfg.preferOverAlign !== false,
    priority: amllCfg.priority === "amll" ? "amll" : "official",
    bgVocalMode: String(amllCfg.bgVocalMode || "ignore"),
  };
}

function readNativeStatusSafe() {
  try {
    if (!nativeBridge.isNativeAvailable() && !nativeBridge.checkNativeAvailable()) {
      return null;
    }
    return nativeBridge.nativeCallJson("lyricforge.status");
  } catch {
    return null;
  }
}

export function getCapabilitiesPublicState(cfg = getConfig(), nativeStatusOverride = undefined) {
  const pluginEnabled = isPluginEnabled(cfg);
  const st = nativeStatusOverride !== undefined ? nativeStatusOverride : readNativeStatusSafe();
  const streamGranularity =
    (cfg?.general?.streamGranularity || cfg?.translate?.streamGranularity) === "char"
      ? "char"
      : "line";

  const amll = getAmllPublicState(cfg);

  const alignConfigured = cfg?.align?.enabled !== false;
  const alignModelType = String(cfg?.align?.modelType || "nla_v3");
  const alignModelInfo = st && st.models && st.models[alignModelType];
  const alignReady = Boolean(
    alignModelInfo
      ? alignModelInfo.ready
      : st && (st.modelType === alignModelType || !st.modelType) && st.modelReady
  );
  const alignState = {
    enabled: Boolean(pluginEnabled && alignConfigured),
    configured: alignConfigured,
    modelType: alignModelType,
    ready: alignReady,
  };

  const genRoute = String(cfg?.generate?.route || "cloud_asr");
  const genAutoConfigured = Boolean(cfg?.generate?.auto);
  let genReady = false;
  if (genRoute === "cloud_audio") {
    genReady = isEndpointReady(cfg?.generate?.endpoint);
  } else if (genRoute === "cloud_asr") {
    genReady = isCloudAsrEndpointReady(cfg?.generate?.cloudAsr);
  } else if (genRoute === "local_asr") {
    const localModel = String(cfg?.generate?.localAsrModel || "qwen3_asr");
    const localInfo = st && st.models && st.models[localModel];
    genReady = Boolean(
      localInfo
        ? localInfo.ready
        : localModel === "sense_voice" && st && st.modelType === "sense_voice" && st.modelReady
    );
  }
  const generateState = {
    auto: Boolean(pluginEnabled && genAutoConfigured),
    autoConfigured: genAutoConfigured,
    route: genRoute,
    ready: genReady,
  };

  const autoTranslateConfigured = Boolean(cfg?.translate?.autoTranslate);
  const autoRomanizeConfigured = Boolean(cfg?.translate?.autoRomanize);
  const translateReady = isEndpointReady(cfg?.translate?.endpoint);
  const romanizeReady = cfg?.translate?.romanizeIndependent
    ? isEndpointReady(cfg?.translate?.romanizeEndpoint)
    : translateReady;
  const translateState = {
    autoTranslate: Boolean(pluginEnabled && autoTranslateConfigured),
    autoTranslateConfigured,
    autoRomanize: Boolean(pluginEnabled && autoRomanizeConfigured),
    autoRomanizeConfigured,
    translateReady,
    romanizeReady,
  };

  return {
    enabled: pluginEnabled,
    streamGranularity,
    amll,
    align: alignState,
    generate: generateState,
    translate: translateState,
    canGenerate: Boolean(pluginEnabled && generateState.ready),
    canTranslate: Boolean(pluginEnabled && translateState.translateReady),
    canRomanize: Boolean(pluginEnabled && translateState.romanizeReady),
    canAlign: Boolean(pluginEnabled && alignState.configured && alignState.ready),
  };
}

function resolveCurrentLyricSource({ songId, cur, sameSong, hasLyrics, doc, amllState }) {
  if (!hasLyrics) return "none";
  if (doc?.generated?.manual && doc?.generated?.lrc) return "manual";
  const contribSource = sameSong ? String(cur?.contributors?.lyricSource?.name || "") : "";
  if (
    contribSource === "AMLL TTML DB" ||
    (amllState?.enabled && Boolean(doc?.amll?.ttml) && amllAppliedSongs.has(songId))
  ) {
    return "amll";
  }
  const metaFlags = songId ? getSongMetaFlags(songId) : null;
  if (
    doc?.generated?.lrc &&
    (metaFlags?.noOfficialLyrics ||
      metaFlags?.isPureMusic ||
      (sameSong && String(cur?.hash || "").includes("-lfgen")))
  ) {
    return "generated";
  }
  if (contribSource === "Local") return "local";
  return "official";
}

function createStateStore({ events }) {
  const listeners = new Set();
  const state = {
    songId: "",
    tasks: {
      generate: "idle",
      align: "idle",
      translate: "idle",
      romanize: "idle",
    },
    error: "",
    hint: "",
  };

  function getSnapshot() {
    const meta = nativeBridge.getPlayingSongMeta();
    const songId = String(meta.songId || state.songId || "");
    const cur = typeof window !== "undefined" ? window.currentLyrics : null;
    const lyrics = Array.isArray(cur?.lyrics) ? cur.lyrics : [];
    const sameSong =
      !songId ||
      !cur ||
      String(cur.songId || "") === songId ||
      (typeof cur.hash === "string" && cur.hash.startsWith(`${songId}-`));
    const activeLyrics = sameSong ? lyrics : [];
    const hasLyrics = activeLyrics.some(
      (l) => !parser.isBlankOrInterludeLine(l) && !parser.isLyricMetadata(l.originalLyric)
    );
    const isUnsynced = Boolean(sameSong && cur?.unsynced);
    const isPureMusic = hasLyrics
      ? parser.isPureMusicLines(activeLyrics)
      : Boolean(getSongMetaFlags(songId)?.isPureMusic);
    const hasKaraoke = activeLyrics.some(
      (l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0
    );

    const doc = songId ? cache.readSongCache(songId) : null;
    const cacheState = {
      generated: Boolean(doc?.generated?.lrc),
      aligned: Boolean(
        doc?.aligned &&
          Object.keys(doc.aligned).some((k) => {
            const rec = doc.aligned[k];
            return rec && rec.lines && Object.keys(rec.lines).length > 0;
          })
      ),
      translated: Boolean(
        doc?.translated?.lines && Object.keys(doc.translated.lines).length > 0
      ),
      romanized: Boolean(
        doc?.romanized?.lines && Object.keys(doc.romanized.lines).length > 0
      ),
      amll: Boolean(doc?.amll?.ttml),
    };
    const localAudio = songId
      ? nativeBridge.resolveLocalAudioFile(songId)
      : { isLocalAudio: false, audioPath: "", isEncryptedNcm: false };

    const capabilities = getCapabilitiesPublicState();
    const amllState = capabilities.amll;
    const lyricSource = resolveCurrentLyricSource({
      songId,
      cur,
      sameSong,
      hasLyrics,
      doc,
      amllState,
    });

    return {
      enabled: capabilities.enabled,
      streamGranularity: capabilities.streamGranularity,
      amll: amllState,
      capabilities,
      lyricSource,
      songId,
      title: meta.title || "",
      artist: meta.artist || "",
      hasLyrics,
      hasSongCache: Boolean(doc),
      canEditLyrics: hasLyrics || cacheState.generated,
      isLocalAudio: Boolean(localAudio.isLocalAudio),
      localAudioPath: localAudio.audioPath || "",
      isEncryptedNcm: Boolean(localAudio.isEncryptedNcm),
      isUnsynced,
      isPureMusic,
      hasKaraoke,
      tasks: Object.assign({}, state.tasks),
      cache: cacheState,
      error: state.error,
      hint: state.hint,
    };
  }

  function notify() {
    const snap = getSnapshot();
    events?.emit?.("state:changed", snap);
    const arr = Array.from(listeners);
    for (let i = 0; i < arr.length; i++) {
      try {
        arr[i](snap);
      } catch (err) {
        console.warn("[LyricForge] state listener 异常:", err);
      }
    }
  }

  function setTask(songId, taskName, status, extra = {}) {
    if (songId && state.songId && String(songId) !== String(state.songId)) return;
    if (taskName && Object.prototype.hasOwnProperty.call(state.tasks, taskName)) {
      state.tasks[taskName] = status;
    }
    if (extra.error !== undefined) state.error = String(extra.error || "");
    if (extra.hint !== undefined) state.hint = String(extra.hint || "");
    notify();
  }

  function setHint(hint, songId = "") {
    if (songId && state.songId && String(songId) !== String(state.songId)) return;
    state.hint = String(hint || "");
    notify();
  }

  function setError(error, songId = "") {
    if (songId && state.songId && String(songId) !== String(state.songId)) return;
    state.error = String(error || "");
    notify();
  }

  function resetForSong(songId) {
    state.songId = String(songId || "");
    state.tasks = {
      generate: "idle",
      align: "idle",
      translate: "idle",
      romanize: "idle",
    };
    state.error = "";
    state.hint = "";
    notify();
  }

  function update(patch) {
    if (!patch || typeof patch !== "object") return;
    if (patch.songId && state.songId && String(patch.songId) !== String(state.songId)) return;
    if (patch.generateState !== undefined) state.tasks.generate = patch.generateState;
    if (patch.alignState !== undefined) state.tasks.align = patch.alignState;
    if (patch.translateState !== undefined) state.tasks.translate = patch.translateState;
    if (patch.romanizeState !== undefined) state.tasks.romanize = patch.romanizeState;
    if (patch.error !== undefined) state.error = String(patch.error || "");
    if (patch.hint !== undefined) state.hint = String(patch.hint || "");
    notify();
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    getState: getSnapshot,
    update,
    setTask,
    setHint,
    setError,
    resetForSong,
    notify,
    subscribe,
  };
}

let initialized = false;
let storeUnsubscribe = null;
let storeRetryTimer = 0;
let autoGenCheckTimer = 0;
let activeSongTrackId = "";

let events = null;
let sink = null;
let stateStore = null;
let translator = null;
let generator = null;
let align = null;
let amllClient = null;
let publicApi = null;
let rnpnExtBridge = null;
let lastAmllBgMode = "";
let lastAmllMirrorSig = "";

const generatingSongs = new Set();
const amllAppliedSongs = new Map(); // songId -> bgVocalMode signature

export function createGeneratePipelineRunner({
  getConfig: getCfgFn,
  cache: cacheApi,
  parser: parserApi,
  nativeBridge: bridgeApi,
  stateStore: storeApi,
  generator: genApi,
  align: alignApi,
  translator: transApi,
  generatingSongs: activeSet = new Set(),
} = {}) {
  return async function runGeneratePipeline({ songId, force = true } = {}) {
    if (!isPluginEnabled(typeof getCfgFn === "function" ? getCfgFn() : null)) {
      return { ok: false, reason: "PLUGIN_DISABLED" };
    }
    const sid = String(songId || bridgeApi?.getPlayingSongId?.() || "");
    if (!sid || sid === "0") {
      storeApi?.setError?.("未检测到当前播放歌曲");
      return { ok: false, reason: "NO_SONG" };
    }
    if (activeSet.has(sid)) {
      return { ok: false, reason: "ALREADY_RUNNING" };
    }
    if (!genApi) {
      return { ok: false, reason: "NOT_INITIALIZED" };
    }

    activeSet.add(sid);
    try {
      const genRes = await genApi.generateTrack({ songId: sid, force });
      if (!genRes || !genRes.ok) {
        return genRes || { ok: false };
      }

      // 若生成期间已切歌或插件已停用，则终止后续串联
      if (bridgeApi?.getPlayingSongId?.() && bridgeApi.getPlayingSongId() !== sid) {
        return { ok: false, reason: "TRACK_CHANGED" };
      }
      if (!isPluginEnabled(typeof getCfgFn === "function" ? getCfgFn() : null)) {
        return { ok: false, reason: "PLUGIN_DISABLED" };
      }

      // 防御性剥离外部插件（如 RNP）在无时间轴歌词生成后注入的「歌词不支持滚动」占位行
      if (
        typeof window !== "undefined" &&
        window.currentLyrics &&
        Array.isArray(window.currentLyrics.lyrics)
      ) {
        const genPlainSet = new Set(
          Array.isArray(genRes.plainLines)
            ? genRes.plainLines.map((t) => String(t || "").trim())
            : []
        );
        const filtered = window.currentLyrics.lyrics.filter((line) => {
          const text = String(line?.originalLyric || "").trim();
          if (text === "歌词不支持滚动" && !genPlainSet.has(text)) {
            return false;
          }
          return true;
        });
        if (filtered.length !== window.currentLyrics.lyrics.length) {
          window.currentLyrics.lyrics = filtered;
        }
      }

      // 1. 严格先执行 NLA v3 无时间轴盲对齐
      let alignRes = null;
      if (alignApi && typeof alignApi.realignCurrentTrack === "function") {
        alignRes = await alignApi.realignCurrentTrack({
          force: true,
          preferModel: "nla_v3",
        });
        if (
          alignRes?.reason === "cancelled" ||
          alignRes?.reason === "superseded" ||
          alignRes?.cancelled
        ) {
          return { ok: false, reason: alignRes.reason || "cancelled" };
        }
        if (bridgeApi?.getPlayingSongId?.() && bridgeApi.getPlayingSongId() !== sid) {
          return { ok: false, reason: "TRACK_CHANGED" };
        }
        if (!alignRes || !alignRes.ok) {
          storeApi?.setHint?.("NLA v3 未就绪，已跳过逐字盲对齐", sid);
        }
      }

      if (bridgeApi?.getPlayingSongId?.() && bridgeApi.getPlayingSongId() !== sid) {
        return { ok: false, reason: "TRACK_CHANGED" };
      }
      if (!isPluginEnabled(typeof getCfgFn === "function" ? getCfgFn() : null)) {
        return { ok: false, reason: "PLUGIN_DISABLED" };
      }

      // 2. NLA v3 盲对齐完成后，若 generated 尚未携带同步时间戳，将对齐后的行时间戳回写至 generated.lrc
      // 保证与 aligned.nla_v3 零毫秒对齐及后续 translated.lrcHash 完全一致
      if (alignRes && alignRes.ok) {
        const curAfterAlign = typeof window !== "undefined" ? window.currentLyrics : null;
        if (
          curAfterAlign &&
          Array.isArray(curAfterAlign.lyrics) &&
          curAfterAlign.lyrics.length > 0 &&
          !curAfterAlign.unsynced
        ) {
          const existingDoc = cacheApi?.readSongCache?.(sid);
          if (
            existingDoc?.generated &&
            (existingDoc.generated.mode === "local_asr" ||
              existingDoc.generated.hasTimestamps === false)
          ) {
            const syncedLrc = formatSyncedLrcFromLyrics(curAfterAlign.lyrics);
            if (syncedLrc) {
              const syncedHash = parserApi?.computeLrcHash
                ? parserApi.computeLrcHash(curAfterAlign.lyrics, false)
                : "";
              const syncedModel = alignRes.modelType || "nla_v3";
              await cacheApi?.updateSongCacheBranch?.(sid, (doc) => {
                if (!doc || !doc.generated) return doc;
                doc.generated = Object.assign({}, doc.generated, {
                  lrc: syncedLrc,
                  hasTimestamps: true,
                  lrcHash: syncedHash,
                  syncedBy: syncedModel,
                  savedAt: Date.now(),
                });
                if (syncedHash && doc.aligned && doc.aligned[syncedModel]) {
                  doc.aligned[syncedModel].lrcHash = syncedHash;
                }
                return doc;
              });
            }
          }
        }
      }

      // 3. 对齐落定并稳定 lrcHash 后，再判定外语歌词自动串联翻译 / 音译
      const cfg = (typeof getCfgFn === "function" ? getCfgFn() : null) || {};
      const tCfg = cfg.translate || {};
      const cur = typeof window !== "undefined" ? window.currentLyrics : null;
      if (
        transApi &&
        cur &&
        Array.isArray(cur.lyrics) &&
        cur.lyrics.length > 0 &&
        (tCfg.autoTranslate || tCfg.autoRomanize)
      ) {
        const foreign = parserApi.detectForeignLyrics(cur.lyrics, {
          threshold: tCfg.foreignLineThreshold,
        });
        if (!foreign.isPureMusic && foreign.isForeign) {
          const needTranslate = Boolean(
            tCfg.autoTranslate && !parserApi.hasOfficialTranslation(cur.lyrics)
          );
          const needRomanize = Boolean(
            tCfg.autoRomanize && !parserApi.hasOfficialRomanization(cur.lyrics)
          );
          if (needTranslate || needRomanize) {
            await transApi.translateTrack({
              songId: sid,
              detail: cur,
              force: false,
              needTranslate,
              needRomanize,
            });
          }
        }
      }

      storeApi?.notify?.();
      return { ok: true };
    } finally {
      activeSet.delete(sid);
    }
  };
}

async function runGeneratePipeline({ songId, force = true } = {}) {
  const runner = createGeneratePipelineRunner({
    getConfig,
    cache,
    parser,
    nativeBridge,
    stateStore,
    generator,
    align,
    translator,
    generatingSongs,
  });
  return runner({ songId, force });
}

function maybeTriggerAutoGenerate(songId, detailLyrics = null) {
  const cfg = getConfig();
  if (!isPluginEnabled(cfg) || !cfg?.generate?.auto) return;
  const sid = String(songId || nativeBridge.getPlayingSongId() || "");
  if (!sid || sid === "0") return;
  if (generatingSongs.has(sid)) return;

  const cacheDoc = cache.readSongCache(sid);
  if (cacheDoc?.generated?.lrc) return;

  const flags = getSongMetaFlags(sid);
  if (flags?.isPureMusic) return;

  if (Array.isArray(detailLyrics)) {
    const hasValid = detailLyrics.some(
      (l) => !parser.isBlankOrInterludeLine(l) && !parser.isLyricMetadata(l.originalLyric)
    );
    if (hasValid || parser.isPureMusicLines(detailLyrics)) return;
  } else {
    // 尚无 lyrics-updated 时，仅在服务端已明确返回无歌词或 -400 时自动触发
    if (!flags || (!flags.noOfficialLyrics && !flags.code400 && !flags.uncollected)) {
      return;
    }
  }

  runGeneratePipeline({ songId: sid, force: false });
}

function buildLinesFromCachedDoc(cacheDoc) {
  if (!cacheDoc?.generated?.lrc) return null;
  const hasTimestamps = cacheDoc.generated.hasTimestamps !== false;
  let lines = [];
  let unsynced = !hasTimestamps;
  if (hasTimestamps) {
    const entries = parser.parseLrcEntries(cacheDoc.generated.lrc);
    if (entries.length > 0) {
      for (let i = 0; i < entries.length; i++) {
        const cur = entries[i];
        const next = entries[i + 1];
        const isBlank = Boolean(cur.isInterlude || !cur.originalLyric);
        const item = {
          time: cur.time,
          duration: next ? Math.max(0, next.time - cur.time) : isBlank ? 0 : 5000,
          originalLyric: isBlank ? "" : cur.originalLyric,
        };
        if (isBlank) item.isInterlude = true;
        lines.push(item);
      }
      unsynced = false;
    }
  }
  if (lines.length === 0) {
    const rawPlain =
      Array.isArray(cacheDoc.generated.plainLines) && cacheDoc.generated.plainLines.length > 0
        ? cacheDoc.generated.plainLines
        : parser.parsePlainLines(cacheDoc.generated.lrc);
    lines = rawPlain.map((t, idx) => ({
      time: idx === 0 ? 0 : 999999999,
      duration: 0,
      originalLyric: String(t || "").trim(),
      unsynced: true,
    })).filter((l) => Boolean(l.originalLyric));
    unsynced = true;
  }
  if (lines.length === 0) return null;

  const tMap = cacheDoc.translated?.lines;
  const rMap = cacheDoc.romanized?.lines;
  for (let i = 0; i < lines.length; i++) {
    const tVal = tMap && typeof tMap[String(i)] === "string" ? tMap[String(i)].trim() : "";
    const rVal = rMap && typeof rMap[String(i)] === "string" ? rMap[String(i)].trim() : "";
    if (tVal) lines[i].translatedLyric = tVal;
    if (rVal) lines[i].romanLyric = rVal;
  }
  return { lyrics: lines, unsynced };
}

function resolveDisplayedLyricsForSong(songId, cacheDoc = null) {
  const sid = String(songId || "");
  const cur = typeof window !== "undefined" ? window.currentLyrics : null;
  const sameSong =
    !sid ||
    !cur ||
    String(cur.songId || "") === sid ||
    (typeof cur.hash === "string" && cur.hash.startsWith(`${sid}-`));
  if (sameSong && Array.isArray(cur?.lyrics) && cur.lyrics.length > 0) {
    const hasValid = cur.lyrics.some(
      (l) => !parser.isBlankOrInterludeLine(l) && !parser.isLyricMetadata(l.originalLyric)
    );
    if (hasValid) {
      return {
        lyrics: cur.lyrics,
        unsynced: Boolean(cur.unsynced),
        source: "current",
      };
    }
  }
  const doc = cacheDoc || (sid ? cache.readSongCache(sid) : null);
  const fromCache = buildLinesFromCachedDoc(doc);
  if (fromCache) {
    return Object.assign({}, fromCache, { source: "cache" });
  }
  return null;
}

function isLocalAlignModelReady(cfg) {
  if (cfg?.align?.enabled === false) return false;
  if (!nativeBridge.isNativeAvailable() && !nativeBridge.checkNativeAvailable()) return false;
  const st = nativeBridge.nativeCallJson("lyricforge.status");
  return Boolean(st && st.modelReady);
}

function buildAmllLinesForConfig(ttmlXml, cfg) {
  const amllCfg = cfg?.amll || {};
  const translationLang = cfg?.translate?.amllTranslationLang || "zh-CN";
  const parsed = parseAmllTtml(ttmlXml, {
    bgVocalMode: amllCfg?.bgVocalMode || "ignore",
    translationLang,
  });
  if (!parsed.ok || !parsed.lines.length) return null;
  const preferOverAlign = amllCfg?.preferOverAlign !== false;
  const keepKaraoke = Boolean(
    amllCfg?.enabled && parsed.hasKaraoke && (preferOverAlign || amllCfg?.priority === "amll")
  );
  const keepTrans = Boolean(amllCfg?.enabled || cfg?.translate?.useAmllTranslation);
  const keepRoman = Boolean(amllCfg?.enabled || cfg?.translate?.useAmllRomanization);
  const lines = parsed.lines.map((l) => {
    const copy = Object.assign({}, l);
    if (!keepKaraoke) {
      delete copy.dynamicLyric;
      delete copy.dynamicLyricTime;
    }
    if (!keepTrans) {
      delete copy.translatedLyric;
    }
    if (!keepRoman) {
      delete copy.romanLyric;
    }
    return copy;
  });
  return {
    lines,
    hasKaraoke: keepKaraoke,
    parsed,
  };
}

function continuePipelineAfterLyrics(songId, activeDetail, { skipAlign = false } = {}) {
  if (!initialized || !isPluginEnabled()) return;
  if (songId && nativeBridge.getPlayingSongId() && nativeBridge.getPlayingSongId() !== songId) {
    return;
  }

  // 检查自动生成（空歌词且非纯音乐）
  maybeTriggerAutoGenerate(songId, activeDetail?.lyrics);

  // 交由对齐控制器
  if (!skipAlign) {
    align?.handleLyricsUpdated?.(activeDetail);
  }

  // 交由翻译/音译控制器（正向外语判定，自动模式忽略纯音乐；含本地曲命中 generated 缓存后的补译检查）
  const translateDetail =
    typeof window !== "undefined" &&
    window.currentLyrics &&
    Array.isArray(window.currentLyrics.lyrics) &&
    window.currentLyrics.lyrics.length > 0 &&
    (!window.currentLyrics.songId || String(window.currentLyrics.songId) === songId)
      ? window.currentLyrics
      : activeDetail;
  const cfg = getConfig();
  if (
    translator &&
    songId &&
    songId !== "0" &&
    Array.isArray(translateDetail?.lyrics) &&
    translateDetail.lyrics.length > 0 &&
    (cfg.translate.autoTranslate ||
      cfg.translate.autoRomanize ||
      (cfg.translate.useAmllTranslation && cfg.translate.amllTranslationPriority === "amll") ||
      (cfg.translate.useAmllRomanization && cfg.translate.amllRomanizationPriority === "amll"))
  ) {
    const foreign = parser.detectForeignLyrics(translateDetail.lyrics, {
      threshold: cfg.translate.foreignLineThreshold,
    });
    if (!foreign.isPureMusic && foreign.isForeign) {
      const hasOffTrans = parser.hasOfficialTranslation(translateDetail.lyrics);
      const hasOffRoman = parser.hasOfficialRomanization(translateDetail.lyrics);
      const needTranslateLlm = Boolean(cfg.translate.autoTranslate && !hasOffTrans);
      const needRomanizeLlm = Boolean(cfg.translate.autoRomanize && !hasOffRoman);
      const overrideTransAmll = Boolean(
        cfg.translate.useAmllTranslation && cfg.translate.amllTranslationPriority === "amll"
      );
      const overrideRomanAmll = Boolean(
        cfg.translate.useAmllRomanization && cfg.translate.amllRomanizationPriority === "amll"
      );
      const tryAmllTrans = Boolean(
        cfg.translate.useAmllTranslation && (overrideTransAmll || !hasOffTrans)
      );
      const tryAmllRoman = Boolean(
        cfg.translate.useAmllRomanization && (overrideRomanAmll || !hasOffRoman)
      );

      if ((tryAmllTrans || tryAmllRoman) && isValidNcmNumericSongId(songId) && amllClient) {
        tryApplyAmllTranslationThenFallback({
          songId,
          detail: translateDetail,
          needTranslate: needTranslateLlm,
          needRomanize: needRomanizeLlm,
          tryAmllTrans,
          tryAmllRoman,
          overrideTranslation: overrideTransAmll,
          overrideRomanization: overrideRomanAmll,
          cfg,
        });
      } else if (needTranslateLlm || needRomanizeLlm) {
        translator.translateTrack({
          songId,
          detail: translateDetail,
          force: false,
          needTranslate: needTranslateLlm,
          needRomanize: needRomanizeLlm,
        });
      }
    }
  }

  stateStore?.notify?.();
}

async function tryApplyAmllTranslationThenFallback({
  songId,
  detail,
  needTranslate,
  needRomanize,
  tryAmllTrans,
  tryAmllRoman,
  overrideTranslation = false,
  overrideRomanization = false,
  cfg,
}) {
  const fallbackToLlm = (remTrans, remRoman) => {
    if (!remTrans && !remRoman) return;
    if (!initialized || !isPluginEnabled()) return;
    if (nativeBridge.getPlayingSongId() && nativeBridge.getPlayingSongId() !== songId) return;
    const liveDetail =
      typeof window !== "undefined" &&
      window.currentLyrics &&
      Array.isArray(window.currentLyrics.lyrics) &&
      window.currentLyrics.lyrics.length > 0 &&
      (!window.currentLyrics.songId || String(window.currentLyrics.songId) === songId)
        ? window.currentLyrics
        : detail;
    translator?.translateTrack?.({
      songId,
      detail: liveDetail,
      force: false,
      needTranslate: remTrans,
      needRomanize: remRoman,
    });
  };

  try {
    let doc = cache.readSongCache(songId);
    let ttmlXml = doc?.amll?.ttml || "";
    if (!ttmlXml) {
      const res = await amllClient.fetchTtml(songId);
      if (!initialized || !isPluginEnabled()) return;
      if (nativeBridge.getPlayingSongId() && nativeBridge.getPlayingSongId() !== songId) return;
      if (res && res.ok && res.ttml) {
        ttmlXml = res.ttml;
        await cache.updateSongCacheBranch(songId, (curDoc) => {
          const next = Object.assign({}, curDoc || {});
          next.amll = {
            ttml: res.ttml,
            mirror: res.mirror || cfg?.amll?.mirror || "dimeta",
            fetchedAt: Date.now(),
          };
          return next;
        });
      }
    }

    if (!ttmlXml) {
      fallbackToLlm(needTranslate, needRomanize);
      return;
    }

    const latestCfg = getConfig();
    const lang = latestCfg?.translate?.amllTranslationLang || "zh-CN";
    const liveDetail =
      typeof window !== "undefined" &&
      window.currentLyrics &&
      Array.isArray(window.currentLyrics.lyrics) &&
      window.currentLyrics.lyrics.length > 0 &&
      (!window.currentLyrics.songId || String(window.currentLyrics.songId) === songId)
        ? window.currentLyrics
        : detail;

    const matched = matchAmllTranslationsToLyrics(liveDetail.lyrics, ttmlXml, {
      translationLang: lang,
      needTranslate: tryAmllTrans,
      needRomanize: tryAmllRoman,
      overrideTranslation,
      overrideRomanization,
    });

    if (matched.translatedApplied || matched.romanizedApplied) {
      const lrcHash = parser.computeLrcHash(
        liveDetail.lyrics.map((l) => String(l?.originalLyric || "")).join("\n")
      );
      const overlayDoc = {};
      if (matched.translatedApplied) {
        overlayDoc.translated = {
          lines: matched.translatedLines,
          lrcHash,
          source: "amll",
          lang,
          updatedAt: Date.now(),
        };
      }
      if (matched.romanizedApplied) {
        overlayDoc.romanized = {
          lines: matched.romanizedLines,
          lrcHash,
          source: "amll",
          updatedAt: Date.now(),
        };
      }
      await cache.updateSongCacheBranch(songId, (curDoc) => {
        const next = Object.assign({}, curDoc || {});
        if (overlayDoc.translated) next.translated = overlayDoc.translated;
        if (overlayDoc.romanized) next.romanized = overlayDoc.romanized;
        return next;
      });
      sink?.restoreCachedOverlay?.(liveDetail, overlayDoc, {
        songId,
        overwriteTranslated: overrideTranslation,
        overwriteRomanized: overrideRomanization,
      });
      const labels = [];
      if (matched.translatedApplied) labels.push("译文");
      if (matched.romanizedApplied) labels.push("音译");
      stateStore?.setHint?.(`已从 AMLL 词库补全${labels.join("与")}`, songId);
    }

    const remainTrans = Boolean(needTranslate && !matched.translatedApplied);
    const remainRoman = Boolean(needRomanize && !matched.romanizedApplied);
    fallbackToLlm(remainTrans, remainRoman);
  } catch {
    fallbackToLlm(needTranslate, needRomanize);
  }
}

function shouldAttemptAmll(songId, activeDetail, cacheDoc, cfg) {
  const amllCfg = cfg?.amll || {};
  const alignAmllEnabled = Boolean(amllCfg.enabled);
  const genAmllEnabled = Boolean(cfg?.generate?.useAmll);
  if (!alignAmllEnabled && !genAmllEnabled) return false;
  if (!isValidNcmNumericSongId(songId)) return false;
  // 手动编辑版本始终拥有最高优先级，不被 AMLL 覆盖
  if (cacheDoc?.generated?.manual && cacheDoc?.generated?.lrc) return false;

  const lyrics = Array.isArray(activeDetail?.lyrics) ? activeDetail.lyrics : [];
  const hasValidLyrics = lyrics.some(
    (l) => !parser.isBlankOrInterludeLine(l) && !parser.isLyricMetadata(l.originalLyric)
  );
  const hasKaraoke = lyrics.some(
    (l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0
  );

  // 生成页「使用 AMLL 词库」判定（无歌词时或 AMLL 优先时）
  if (genAmllEnabled) {
    const genPriority = cfg?.generate?.amllPriority === "amll" ? "amll" : "official";
    if (!hasValidLyrics || genPriority === "amll") {
      return true;
    }
  }

  if (!alignAmllEnabled) return false;

  const priority = amllCfg.priority === "amll" ? "amll" : "official";
  const preferOverAlign = amllCfg.preferOverAlign !== false;

  if (priority === "amll") {
    return true;
  }
  // 官方优先模式：官方已有逐字时保持官方不变
  if (hasValidLyrics && hasKaraoke) {
    return false;
  }
  if (!hasValidLyrics) {
    return true;
  }
  if (preferOverAlign) {
    return true;
  }
  // 不优先于本地逐字时，仅在本地对齐关闭或模型未就绪时回退 AMLL
  return !isLocalAlignModelReady(cfg);
}

function tryApplyAmllAndContinue(songId, activeDetail, cacheDoc, cfg) {
  const amllCfg = cfg?.amll || {};
  const modeSig = [
    amllCfg.enabled ? "1" : "0",
    amllCfg.bgVocalMode || "ignore",
    amllCfg.preferOverAlign !== false ? "1" : "0",
    amllCfg.priority || "official",
    cfg?.generate?.useAmll ? "1" : "0",
    cfg?.generate?.amllPriority || "official",
    cfg?.translate?.amllTranslationLang || "zh-CN",
  ].join(":");

  const applyTtmlPayload = (ttmlXml, fromCache) => {
    const built = buildAmllLinesForConfig(ttmlXml, cfg);
    if (!built) return false;
    const applied = sink.applyEditedLyrics(songId, built.lines, false);
    if (!applied) return false;
    amllAppliedSongs.set(songId, modeSig);
    const skipAlign = Boolean(built.hasKaraoke && amllCfg.preferOverAlign !== false);
    stateStore?.setHint?.(
      built.hasKaraoke
        ? (fromCache ? "已加载缓存的 AMLL 逐字歌词" : "已从 AMLL 词库加载逐字歌词")
        : "已从 AMLL 词库加载歌词",
      songId
    );
    continuePipelineAfterLyrics(songId, applied, { skipAlign });
    return true;
  };

  if (cacheDoc?.amll?.ttml) {
    if (amllAppliedSongs.get(songId) === modeSig) {
      const hasKaraoke = Array.isArray(activeDetail?.lyrics) &&
        activeDetail.lyrics.some((l) => Array.isArray(l?.dynamicLyric) && l.dynamicLyric.length > 0);
      continuePipelineAfterLyrics(songId, activeDetail, {
        skipAlign: Boolean(hasKaraoke && amllCfg.preferOverAlign !== false),
      });
      return;
    }
    if (applyTtmlPayload(cacheDoc.amll.ttml, true)) {
      return;
    }
  }

  if (!amllClient) {
    continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
    return;
  }

  amllClient
    .fetchTrackTtml(songId)
    .then(async (res) => {
      if (!initialized || !isPluginEnabled()) return;
      if (nativeBridge.getPlayingSongId() && nativeBridge.getPlayingSongId() !== songId) return;
      if (res && res.cancelled) return;

      if (res && res.ok && res.ttml) {
        const latestCfg = getConfig();
        if (!latestCfg?.amll?.enabled && !latestCfg?.generate?.useAmll) {
          continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
          return;
        }
        await cache.updateSongCacheBranch(songId, (doc) => {
          const next = doc || { v: 2, songId };
          next.amll = {
            ttml: res.ttml,
            mirror: res.mirror || latestCfg.amll.mirror || "dimeta",
            savedAt: Date.now(),
          };
          return next;
        });
        if (nativeBridge.getPlayingSongId() && nativeBridge.getPlayingSongId() !== songId) return;
        if (applyTtmlPayload(res.ttml, false)) {
          return;
        }
      }

      continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
    })
    .catch(() => {
      continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
    });
}

function handleLyricsUpdated(ev) {
  const detail = ev?.detail || (typeof window !== "undefined" ? window.currentLyrics : null);
  if (!detail || !sink || sink.isSelfEmitted(detail)) return;
  if (!initialized || !isPluginEnabled()) return;

  const songId = String(
    nativeBridge.getPlayingSongId() ||
      detail.songId ||
      String(detail.hash || "").split("-")[0] ||
      ""
  );

  // 生成流水线正在接管当前歌曲时，忽略外部插件（如 RNP/LBN）改写并重发的 lyrics-updated，
  // 防止打断 NLA v3 盲对齐或对无时间轴占位行提前触发翻译
  if (songId && generatingSongs.has(songId)) return;

  let activeDetail = detail;
  let cacheDoc = null;

  // 本地曲目或绕过 fetch 场景：从 v2 缓存补全 generated / manual / translated / romanized
  if (songId && songId !== "0") {
    cacheDoc = cache.readSongCache(songId);
    if (cacheDoc) {
      const hasValid =
        Array.isArray(detail.lyrics) &&
        detail.lyrics.some(
          (l) => !parser.isBlankOrInterludeLine(l) && !parser.isLyricMetadata(l.originalLyric)
        );
      const isManualOverride = Boolean(cacheDoc.generated?.manual && cacheDoc.generated?.lrc);
      const curHash = Array.isArray(detail.lyrics)
        ? parser.computeLrcHash(detail.lyrics, Boolean(detail.unsynced))
        : "";
      const needsManualApply =
        isManualOverride &&
        (!hasValid || !cacheDoc.generated.lrcHash || curHash !== cacheDoc.generated.lrcHash);

      if (needsManualApply) {
        const manualBuilt = buildLinesFromCachedDoc(cacheDoc);
        if (manualBuilt) {
          const applied = sink.applyEditedLyrics(songId, manualBuilt.lyrics, manualBuilt.unsynced);
          if (applied) {
            activeDetail = applied;
          }
        }
      } else if (!hasValid && cacheDoc.generated?.lrc) {
        const applied = sink.applyGeneratedLyrics(
          songId,
          cacheDoc.generated.lrc,
          cacheDoc.generated.plainLines || [],
          Boolean(cacheDoc.generated.hasTimestamps)
        );
        if (applied) {
          sink.restoreCachedOverlay(applied, cacheDoc, { songId });
          activeDetail = applied;
        }
      } else if (Array.isArray(detail.lyrics) && detail.lyrics.length > 0) {
        sink.restoreCachedOverlay(detail, cacheDoc, { songId });
      }
    }
  }

  const cfg = getConfig();
  if (songId && songId !== "0" && shouldAttemptAmll(songId, activeDetail, cacheDoc, cfg)) {
    tryApplyAmllAndContinue(songId, activeDetail, cacheDoc, cfg);
    return;
  }

  continuePipelineAfterLyrics(songId, activeDetail, { skipAlign: false });
}

function handleLbnLyricsUpdated(ev) {
  sink?.handleLbnLyricsUpdated?.(ev);
}

function onTrackChanged(nextSongId) {
  const prevId = activeSongTrackId;
  activeSongTrackId = String(nextSongId || "");
  if (autoGenCheckTimer) {
    clearTimeout(autoGenCheckTimer);
    autoGenCheckTimer = 0;
  }

  if (prevId && prevId !== activeSongTrackId) {
    translator?.cancelSong?.(prevId);
    generator?.cancelSong?.(prevId);
    amllClient?.cancelSong?.(prevId);
    align?.stopAll?.();
    sink?.clearCharBuffer?.();
  }
  stateStore?.resetForSong?.(activeSongTrackId);

  if (activeSongTrackId && isPluginEnabled() && getConfig()?.generate?.auto) {
    autoGenCheckTimer = setTimeout(() => {
      autoGenCheckTimer = 0;
      if (isPluginEnabled() && nativeBridge.getPlayingSongId() === activeSongTrackId) {
        maybeTriggerAutoGenerate(activeSongTrackId);
      }
    }, 1500);
  }
}

function observeStoreTrackChanges() {
  const tryAttach = () => {
    const store = nativeBridge.getNcmStore();
    if (!store || typeof store.subscribe !== "function") return false;
    activeSongTrackId = nativeBridge.getPlayingSongId();
    if (activeSongTrackId) {
      stateStore?.resetForSong?.(activeSongTrackId);
    }
    storeUnsubscribe = store.subscribe(() => {
      const sid = nativeBridge.getPlayingSongId();
      if (sid && sid !== activeSongTrackId) {
        onTrackChanged(sid);
      }
    });
    return true;
  };

  if (tryAttach()) return;
  let attempts = 0;
  storeRetryTimer = setInterval(() => {
    attempts++;
    if (tryAttach() || attempts >= 40) {
      clearInterval(storeRetryTimer);
      storeRetryTimer = 0;
    }
  }, 500);
}

function cancelAllActiveWork(songIdOverride = "") {
  if (autoGenCheckTimer) {
    clearTimeout(autoGenCheckTimer);
    autoGenCheckTimer = 0;
  }
  const sid = String(songIdOverride || activeSongTrackId || nativeBridge.getPlayingSongId() || "");
  if (sid) {
    translator?.cancelSong?.(sid);
    generator?.cancelSong?.(sid);
    amllClient?.cancelSong?.(sid);
  }
  generator?.cancelAll?.();
  amllClient?.cancelAll?.();
  align?.stopAll?.();
  sink?.clearCharBuffer?.();
  if (nativeBridge.isNativeAvailable()) {
    nativeBridge.nativeCall("lyricforge.cancel");
    if (typeof nativeBridge.localAsrCancel === "function") {
      nativeBridge.localAsrCancel(0);
    } else {
      nativeBridge.nativeCall("lyricforge.local_asr_cancel", [0]);
    }
  }
  stateStore?.resetForSong?.(sid);
}

function cleanupOnUnload() {
  uninstallFetchInterceptor();
  if (storeRetryTimer) {
    clearInterval(storeRetryTimer);
    storeRetryTimer = 0;
  }
  if (autoGenCheckTimer) {
    clearTimeout(autoGenCheckTimer);
    autoGenCheckTimer = 0;
  }
  try {
    storeUnsubscribe?.();
  } catch {}
  storeUnsubscribe = null;

  if (typeof document !== "undefined") {
    document.removeEventListener("lyrics-updated", handleLyricsUpdated);
    document.removeEventListener("lbn-lyrics-updated", handleLbnLyricsUpdated);
  }

  try {
    if (activeSongTrackId) {
      translator?.cancelSong?.(activeSongTrackId);
      generator?.cancelSong?.(activeSongTrackId);
      amllClient?.cancelSong?.(activeSongTrackId);
    }
    amllClient?.cancelAll?.();
    align?.stopAll?.();
    rnpnExtBridge?.dispose?.();
    rnpnExtBridge = null;
    sink?.dispose?.();
    events?.clear?.();
  } catch {}

  if (nativeBridge.isNativeAvailable()) {
    nativeBridge.nativeCall("lyricforge.cancel");
    if (typeof nativeBridge.localAsrCancel === "function") {
      nativeBridge.localAsrCancel(0);
    } else {
      nativeBridge.nativeCall("lyricforge.local_asr_cancel", [0]);
    }
  }
}

if (typeof plugin !== "undefined" && typeof plugin.onLoad === "function") {
  plugin.onLoad(async function () {
    // 1. 同步首行即安装 fetch 拦截与全局监听，绝不等待异步路径/配置初始化
    installFetchInterceptor({
      getConfig,
      cache,
      parser,
      getCurrentSongMeta: nativeBridge.getPlayingSongMeta,
      onMetaRecorded(songId, flags) {
        if (!initialized || !isPluginEnabled()) return;
        if (nativeBridge.getPlayingSongId() !== String(songId)) return;
        const curCfg = getConfig();
        if (
          flags &&
          !flags.isPureMusic &&
          (flags.noOfficialLyrics || flags.code400 || flags.uncollected)
        ) {
          if ((curCfg?.amll?.enabled || curCfg?.generate?.useAmll) && isValidNcmNumericSongId(songId)) {
            const doc = cache.readSongCache(songId);
            if (!doc?.generated?.lrc) {
              tryApplyAmllAndContinue(String(songId), { songId: String(songId), lyrics: [] }, doc, curCfg);
              return;
            }
          }
          if (curCfg?.generate?.auto) {
            maybeTriggerAutoGenerate(songId);
          }
        }
      },
    });
    document.addEventListener("lyrics-updated", handleLyricsUpdated);
    document.addEventListener("lbn-lyrics-updated", handleLbnLyricsUpdated);
    window.addEventListener("beforeunload", cleanupOnUnload, { once: true });

    // 2. 初始化路径、配置、样式与 Native 桥接
    const paths = await resolvePaths();
    cache.setCacheDir(paths.cacheDir);
    await loadConfig();
    await injectStyleSheet(plugin.pluginPath);
    nativeBridge.checkNativeAvailable();
    nativeBridge.syncNativeConfig(getConfig(), paths);

    // 3. 装配核心服务与各业务模块
    events = createEventBus();
    stateStore = createStateStore({ events });
    sink = createLyricSink({
      getConfig,
      getPlayingSongId: nativeBridge.getPlayingSongId,
      onMutated(info) {
        if (info?.hint) {
          stateStore.setHint(info.hint, info.songId || "");
        } else {
          stateStore.notify();
        }
      },
    });

    events.on("align:state", (payload) => {
      if (!payload) return;
      stateStore.setTask(payload.songId || "", "align", payload.state || "idle", {
        hint: payload.hint,
        error: payload.error,
      });
    });
    events.on("align:hint", (payload) => {
      if (payload?.hint !== undefined) {
        stateStore.setHint(payload.hint, payload.songId || "");
      }
    });
    events.on("models-changed", () => {
      stateStore?.notify?.();
    });
    events.on("config-changed", (nextCfg) => {
      const effectiveCfg = nextCfg || getConfig();
      nativeBridge.syncNativeConfig(effectiveCfg, getPaths());
      const nextMirrorSig = `${effectiveCfg?.amll?.mirror || "dimeta"}|${effectiveCfg?.amll?.customUrlTemplate || ""}`;
      if (nextMirrorSig !== lastAmllMirrorSig) {
        lastAmllMirrorSig = nextMirrorSig;
        amllClient?.clearNegativeCache?.();
      }
      const nextBgMode = String(effectiveCfg?.amll?.bgVocalMode || "ignore");
      const bgChanged = lastAmllBgMode && nextBgMode !== lastAmllBgMode;
      lastAmllBgMode = nextBgMode;

      if (!isPluginEnabled(effectiveCfg)) {
        cancelAllActiveWork(nativeBridge.getPlayingSongId());
      } else {
        // 若正在播放的歌曲已缓存 AMLL TTML 且切换了背景人声模式，即时重解析并刷新显示
        if (bgChanged && (effectiveCfg?.amll?.enabled || effectiveCfg?.generate?.useAmll)) {
          const sid = nativeBridge.getPlayingSongId();
          const doc = sid ? cache.readSongCache(sid) : null;
          if (doc?.amll?.ttml && !doc?.generated?.manual) {
            const built = buildAmllLinesForConfig(doc.amll.ttml, effectiveCfg);
            if (built) {
              sink.applyEditedLyrics(sid, built.lines, false);
            }
          }
        }
        stateStore?.notify?.();
      }
    });

    amllClient = createAmllClient({
      getConfig,
      nativeBridge,
    });
    const initCfg = getConfig();
    lastAmllBgMode = String(initCfg?.amll?.bgVocalMode || "ignore");
    lastAmllMirrorSig = `${initCfg?.amll?.mirror || "dimeta"}|${initCfg?.amll?.customUrlTemplate || ""}`;

    translator = createTranslator({
      getConfig,
      cache,
      sink,
      nativeBridge,
      parser,
      stateStore,
    });
    generator = createGenerator({
      getConfig,
      cache,
      sink,
      nativeBridge,
      stateStore,
    });
    align = createAlignController({
      getConfig,
      nativeBridge,
      cache,
      sink,
      parser,
      events,
    });

    const actions = {
      generate({ force = true } = {}) {
        if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
        return runGeneratePipeline({
          songId: nativeBridge.getPlayingSongId(),
          force,
        });
      },
      translate({ force = true } = {}) {
        if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
        const sid = nativeBridge.getPlayingSongId();
        return translator.translateTrack({
          songId: sid,
          detail: window.currentLyrics,
          force,
          needTranslate: true,
          needRomanize: false,
        });
      },
      romanize({ force = true } = {}) {
        if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
        const sid = nativeBridge.getPlayingSongId();
        return translator.translateTrack({
          songId: sid,
          detail: window.currentLyrics,
          force,
          needTranslate: false,
          needRomanize: true,
        });
      },
      realign({ force = true } = {}) {
        if (!isPluginEnabled()) return { ok: false, reason: "PLUGIN_DISABLED" };
        return align.realignCurrentTrack({ force });
      },
      cancel() {
        cancelAllActiveWork(nativeBridge.getPlayingSongId());
        return { ok: true };
      },
      clearCurrentSongCache() {
        if (!isPluginEnabled()) return { ok: false, error: "插件已停用" };
        const sid = nativeBridge.getPlayingSongId();
        if (!sid || sid === "0") {
          const msg = "未检测到正在播放的歌曲";
          stateStore.setError(msg);
          return { ok: false, error: msg };
        }
        translator?.cancelSong?.(sid);
        generator?.cancelSong?.(sid);
        amllClient?.cancelSong?.(sid);
        amllClient?.clearNegativeCache?.(sid);
        amllAppliedSongs.delete(sid);
        align?.stopAll?.();
        sink?.clearCharBuffer?.();

        const removed = cache.clearCache({ branch: "all", songId: sid }) || 0;
        stateStore.setError("", sid);
        stateStore.setHint(
          removed > 0
            ? "已清除当前歌曲缓存及手动编辑版本，重新切歌后恢复原始歌词"
            : "当前歌曲暂无可清除的缓存或手动编辑记录",
          sid
        );
        return { ok: true, songId: sid, removed };
      },
      writeLyricsToFile() {
        if (!isPluginEnabled()) return { ok: false, error: "插件已停用" };
        const sid = nativeBridge.getPlayingSongId();
        if (!sid || sid === "0") {
          const msg = "未检测到正在播放的歌曲";
          stateStore.setError(msg);
          return { ok: false, error: msg };
        }
        const local = nativeBridge.resolveLocalAudioFile(sid);
        if (!local.isLocalAudio || !local.audioPath) {
          const msg = local.isEncryptedNcm
            ? "加密的 .ncm 文件不支持直接写入元数据"
            : "仅本地音源支持写入音频文件元数据";
          stateStore.setError(msg, sid);
          return { ok: false, error: msg };
        }
        const resolved = resolveDisplayedLyricsForSong(sid);
        if (!resolved || !resolved.lyrics.length) {
          const msg = "当前歌曲暂无可写入的歌词";
          stateStore.setError(msg, sid);
          return { ok: false, error: msg };
        }
        const lrcText = formatLyricsForAudioTag(resolved.lyrics, resolved.unsynced);
        if (!lrcText.trim()) {
          const msg = "当前歌曲暂无有效逐句歌词可写入";
          stateStore.setError(msg, sid);
          return { ok: false, error: msg };
        }
        const res = nativeBridge.writeLyricsTag(local.audioPath, lrcText);
        if (!res || !res.ok) {
          const msg = res?.error || "写入歌词到音频元数据失败";
          stateStore.setError(msg, sid);
          return { ok: false, error: msg, errorCode: res?.errorCode || "WRITE_FAILED" };
        }
        const fmtLabel = res.format ? String(res.format).toUpperCase() : "音频";
        stateStore.setError("", sid);
        stateStore.setHint(`已将逐句歌词写入本地 ${fmtLabel} 文件元数据`, sid);
        return res;
      },
      getEditableLyrics() {
        const meta = nativeBridge.getPlayingSongMeta();
        const sid = String(meta.songId || "");
        if (!sid || sid === "0") {
          return { ok: false, error: "未检测到正在播放的歌曲" };
        }
        const resolved = resolveDisplayedLyricsForSong(sid);
        if (!resolved || !resolved.lyrics.length) {
          return { ok: false, error: "当前歌曲暂无可编辑的歌词" };
        }
        return {
          ok: true,
          songId: sid,
          title: meta.title || "",
          artist: meta.artist || "",
          unsynced: resolved.unsynced,
          source: resolved.source,
          text: serializeLyricsForEditor(resolved.lyrics, resolved.unsynced),
        };
      },
      async saveEditedLyrics(
        rawText,
        { triggerTranslate = false, triggerRomanize = false, triggerAlign = true } = {}
      ) {
        if (!isPluginEnabled()) return { ok: false, error: "插件已停用" };
        const sid = nativeBridge.getPlayingSongId();
        if (!sid || sid === "0") {
          return { ok: false, error: "未检测到正在播放的歌曲" };
        }
        const parsed = parseEditedLyrics(rawText);
        if (!parsed.lines || parsed.lines.length === 0) {
          return { ok: false, error: "歌词内容不能为空，请至少保留一行有效原词" };
        }

        // 先停止旧的进行中任务，防止异步回写覆盖刚刚保存的手动修订
        translator?.cancelSong?.(sid);
        generator?.cancelSong?.(sid);
        amllClient?.cancelSong?.(sid);
        amllClient?.clearNegativeCache?.(sid);
        amllAppliedSongs.delete(sid);
        align?.stopAll?.();
        sink?.clearCharBuffer?.();

        const nextLrcHash = parser.computeLrcHash(parsed.lines, parsed.unsynced);
        const cur = typeof window !== "undefined" ? window.currentLyrics : null;
        const sameCur =
          cur &&
          Array.isArray(cur.lyrics) &&
          (String(cur.songId || "") === sid ||
            (typeof cur.hash === "string" && cur.hash.startsWith(`${sid}-`)));
        const prevLyrics = sameCur ? cur.lyrics : [];
        const prevLrcHash = prevLyrics.length
          ? parser.computeLrcHash(prevLyrics, Boolean(cur?.unsynced))
          : "";
        const sameHash = Boolean(prevLrcHash && prevLrcHash === nextLrcHash);
        const preserveAligned = !triggerAlign && sameHash;
        const preserveRoman = !triggerRomanize && sameHash;

        const hadPrevTrans = prevLyrics.some((l) => Boolean(String(l?.translatedLyric || "").trim()));

        const linesToPush = parsed.lines.map((line, idx) => {
          const item = Object.assign({}, line);
          if (
            preserveAligned &&
            prevLyrics[idx] &&
            Array.isArray(prevLyrics[idx].dynamicLyric) &&
            prevLyrics[idx].dynamicLyric.length > 0 &&
            String(prevLyrics[idx].originalLyric || "") === String(item.originalLyric || "")
          ) {
            item.dynamicLyric = prevLyrics[idx].dynamicLyric;
            item.dynamicLyricTime = prevLyrics[idx].dynamicLyricTime;
          }
          if (
            preserveRoman &&
            prevLyrics[idx] &&
            String(prevLyrics[idx].romanLyric || "").trim() &&
            String(prevLyrics[idx].originalLyric || "") === String(item.originalLyric || "")
          ) {
            item.romanLyric = prevLyrics[idx].romanLyric;
          }
          return item;
        });

        const now = Date.now();
        const hasNewTrans = Object.keys(parsed.translatedLines).length > 0;

        await cache.updateSongCacheBranch(sid, (doc) => {
          const next = doc || { v: 2, songId: sid };
          next.generated = {
            lrc: parsed.syncedLrc,
            plainLines: parsed.plainLines,
            hasTimestamps: !parsed.unsynced,
            lrcHash: nextLrcHash,
            mode: "manual",
            manual: true,
            savedAt: now,
          };

          if (hasNewTrans) {
            next.translated = {
              lrcHash: nextLrcHash,
              provider: "manual",
              manual: true,
              lines: parsed.translatedLines,
              savedAt: now,
            };
          } else if (hadPrevTrans || next.translated) {
            next.translated = {
              lrcHash: nextLrcHash,
              provider: "manual",
              manual: true,
              cleared: true,
              lines: {},
              savedAt: now,
            };
          }

          if (!preserveRoman) {
            delete next.romanized;
          }

          if (!preserveAligned) {
            delete next.aligned;
            delete next.preAligned;
          }
          next.updatedAt = now;
          return next;
        });

        sink.applyEditedLyrics(sid, linesToPush, parsed.unsynced);

        const triggeredNames = [];
        if (triggerAlign) triggeredNames.push("对齐");
        if (triggerTranslate) triggeredNames.push("翻译");
        if (triggerRomanize) triggeredNames.push("音译");

        stateStore.setError("", sid);
        stateStore.setHint(
          triggeredNames.length > 0
            ? `已保存手动编辑的歌词，正在执行${triggeredNames.join("、")}…`
            : "已保存手动编辑的歌词",
          sid
        );

        // 异步衔接勾选的后置任务（对齐优先，保证无时间轴盲对齐后译文/音译与最终 lrcHash 对齐）
        if (triggerAlign || triggerTranslate || triggerRomanize) {
          (async () => {
            try {
              if (triggerAlign && align && typeof align.realignCurrentTrack === "function") {
                const alignRes = await align.realignCurrentTrack({
                  force: true,
                  preferModel: parsed.unsynced ? "nla_v3" : "",
                });
                if (
                  parsed.unsynced &&
                  alignRes &&
                  alignRes.ok &&
                  nativeBridge.getPlayingSongId() === sid
                ) {
                  const curAfter = typeof window !== "undefined" ? window.currentLyrics : null;
                  if (curAfter && Array.isArray(curAfter.lyrics) && curAfter.lyrics.length > 0 && !curAfter.unsynced) {
                    const syncedLrc = formatSyncedLrcFromLyrics(curAfter.lyrics);
                    if (syncedLrc) {
                      const syncedHash = parser.computeLrcHash(curAfter.lyrics, false);
                      const syncedModel = alignRes.modelType || "nla_v3";
                      await cache.updateSongCacheBranch(sid, (d) => {
                        if (!d || !d.generated) return d;
                        d.generated = Object.assign({}, d.generated, {
                          lrc: syncedLrc,
                          hasTimestamps: true,
                          lrcHash: syncedHash,
                          syncedBy: syncedModel,
                          savedAt: Date.now(),
                        });
                        if (syncedHash && d.aligned && d.aligned[syncedModel]) {
                          d.aligned[syncedModel].lrcHash = syncedHash;
                        }
                        if (syncedHash && d.translated) d.translated.lrcHash = syncedHash;
                        if (syncedHash && d.romanized) d.romanized.lrcHash = syncedHash;
                        return d;
                      });
                    }
                  }
                }
              }

              if (!isPluginEnabled() || nativeBridge.getPlayingSongId() !== sid) return;
              if ((triggerTranslate || triggerRomanize) && translator) {
                await translator.translateTrack({
                  songId: sid,
                  detail: window.currentLyrics,
                  force: true,
                  needTranslate: Boolean(triggerTranslate),
                  needRomanize: Boolean(triggerRomanize),
                });
              }
            } catch (err) {
              console.warn("[LyricForge] 编辑保存后联动任务异常:", err);
            }
          })();
        }

        return { ok: true, songId: sid, lineCount: linesToPush.length };
      },
    };

    publicApi = installPublicApi({
      getState: stateStore.getState,
      getAmllState: () => getAmllPublicState(),
      getCapabilities: () => getCapabilitiesPublicState(),
      actions,
      subscribe: stateStore.subscribe,
    });
    rnpnExtBridge = createRnpnExtensionBridge({
      getPublicApi: () => publicApi || (typeof window !== "undefined" ? window.LyricForge : null),
      isEnabled: () => isPluginEnabled(),
      openEditor: (api) => {
        const editable = api?.actions?.getEditableLyrics?.();
        if (!editable || !editable.ok) {
          stateStore?.setError?.(editable?.error || "当前歌曲暂无可编辑的歌词");
          return;
        }
        openLyricEditorModal({
          songId: editable.songId,
          title: editable.title,
          artist: editable.artist,
          initialText: editable.text || "",
          onSave: async (rawText, opts) => api?.actions?.saveEditedLyrics?.(rawText, opts),
        });
      },
      events,
    });
    stateStore.notify();

    initialized = true;
    observeStoreTrackChanges();

    // 若启动时 RNP 已有歌词，补触发一次流水线
    setTimeout(() => {
      if (!isPluginEnabled()) return;
      if (window.currentLyrics) {
        handleLyricsUpdated({ detail: window.currentLyrics });
      } else if (nativeBridge.getPlayingSongId() && getConfig()?.generate?.auto) {
        maybeTriggerAutoGenerate(nativeBridge.getPlayingSongId());
      }
    }, 800);
  });

  if (typeof plugin.onConfig === "function") {
    plugin.onConfig(function () {
      const api = publicApi || (typeof window !== "undefined" ? window.LyricForge : null);
      return buildConfigUI({
        getConfig,
        updateConfig,
        saveConfig,
        models,
        cache,
        nativeBridge,
        publicApi: api,
        getPublicApi: () =>
          publicApi || (typeof window !== "undefined" ? window.LyricForge : null),
        events,
      });
    });
  }
}
