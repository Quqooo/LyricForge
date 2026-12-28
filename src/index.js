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
import * as models from "./core/models.js";
import * as nativeBridge from "./core/native-bridge.js";
import {
  installFetchInterceptor,
  uninstallFetchInterceptor,
  getSongMetaFlags,
} from "./sink/fetch-interceptor.js";
import { createLyricSink } from "./sink/lyric-sink.js";
import { installPublicApi } from "./sink/public-api.js";
import { createTranslator } from "./llm/translator.js";
import { createGenerator } from "./llm/generator.js";
import { createAlignController } from "./align/index.js";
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
    const text = String(line.originalLyric || "").trim();
    if (!text && !line.isInterlude) continue;
    out.push(`${formatLrcTimestampMs(line.time)}${text}`);
  }
  return out.join("\n");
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
    };

    return {
      enabled: isPluginEnabled(),
      songId,
      title: meta.title || "",
      artist: meta.artist || "",
      hasLyrics,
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
let publicApi = null;

const generatingSongs = new Set();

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

  // 本地曲目或绕过 fetch 场景：从 v2 缓存补全 generated / translated / romanized
  if (songId && songId !== "0") {
    const cacheDoc = cache.readSongCache(songId);
    if (cacheDoc) {
      const hasValid =
        Array.isArray(detail.lyrics) &&
        detail.lyrics.some(
          (l) => !parser.isBlankOrInterludeLine(l) && !parser.isLyricMetadata(l.originalLyric)
        );
      if (!hasValid && cacheDoc.generated?.lrc) {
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

  // 检查自动生成（空歌词且非纯音乐）
  maybeTriggerAutoGenerate(songId, activeDetail.lyrics);

  // 交由对齐控制器
  align?.handleLyricsUpdated?.(activeDetail);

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
    Array.isArray(translateDetail.lyrics) &&
    translateDetail.lyrics.length > 0 &&
    (cfg.translate.autoTranslate || cfg.translate.autoRomanize)
  ) {
    const foreign = parser.detectForeignLyrics(translateDetail.lyrics, {
      threshold: cfg.translate.foreignLineThreshold,
    });
    if (!foreign.isPureMusic && foreign.isForeign) {
      const needTranslate = Boolean(
        cfg.translate.autoTranslate && !parser.hasOfficialTranslation(translateDetail.lyrics)
      );
      const needRomanize = Boolean(
        cfg.translate.autoRomanize && !parser.hasOfficialRomanization(translateDetail.lyrics)
      );
      if (needTranslate || needRomanize) {
        translator.translateTrack({
          songId,
          detail: translateDetail,
          force: false,
          needTranslate,
          needRomanize,
        });
      }
    }
  }

  stateStore?.notify?.();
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
  }
  generator?.cancelAll?.();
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
    }
    align?.stopAll?.();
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
        if (
          flags &&
          !flags.isPureMusic &&
          (flags.noOfficialLyrics || flags.code400 || flags.uncollected) &&
          getConfig()?.generate?.auto &&
          nativeBridge.getPlayingSongId() === String(songId)
        ) {
          maybeTriggerAutoGenerate(songId);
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
    events.on("config-changed", (nextCfg) => {
      const effectiveCfg = nextCfg || getConfig();
      nativeBridge.syncNativeConfig(effectiveCfg, getPaths());
      if (!isPluginEnabled(effectiveCfg)) {
        cancelAllActiveWork(nativeBridge.getPlayingSongId());
      } else {
        stateStore?.notify?.();
      }
    });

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
    };

    publicApi = installPublicApi({
      getState: stateStore.getState,
      actions,
      subscribe: stateStore.subscribe,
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
