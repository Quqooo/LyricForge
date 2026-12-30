// /api/song/lyric* 与 /api/cloud/lyric/get 源头拦截与 v2 缓存完整注入
// 必须在 plugin.onLoad 首行同步安装，避免错过启动恢复播放的首批请求

import * as defaultParser from "../core/lyric-parser.js";
import * as defaultCache from "../core/cache.js";
import { getConfig as defaultGetConfig } from "../core/config.js";
import { getActiveProfile } from "../core/models.js";
import { parseAmllTtml } from "../amll/index.js";

const MAX_META_FLAGS = 200;
const songMetaFlags = new Map();

let rawFetch = null;
let installed = false;
let deps = {
  getConfig: defaultGetConfig,
  cache: defaultCache,
  parser: defaultParser,
  getCurrentSongMeta: null,
  onMetaRecorded: null,
};

function setSongMetaFlag(songId, flags) {
  if (!songId) return;
  if (songMetaFlags.size >= MAX_META_FLAGS && !songMetaFlags.has(songId)) {
    const oldestKey = songMetaFlags.keys().next().value;
    if (oldestKey !== undefined) songMetaFlags.delete(oldestKey);
  }
  songMetaFlags.set(String(songId), Object.assign({ at: Date.now() }, flags));
}

export function getSongMetaFlags(songId) {
  if (!songId) return null;
  return songMetaFlags.get(String(songId)) || null;
}

export function clearSongMetaFlagsForTest() {
  songMetaFlags.clear();
}

export function extractLyricApiSongId(urlStr, init) {
  if (!urlStr || typeof urlStr !== "string") return "";
  if (!/\/api\/(?:song\/lyric|cloud\/lyric\/get)/i.test(urlStr)) return "";
  try {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://music.163.com";
    const u = new URL(urlStr, origin);
    let id = u.searchParams.get("id") || u.searchParams.get("songId") || "";
    if (!id && typeof init?.body === "string") {
      const params = new URLSearchParams(init.body);
      id = params.get("id") || params.get("songId") || "";
    }
    if (id && id !== "0") return String(id);
  } catch {}
  try {
    const fallbackId = deps.getCurrentSongMeta?.()?.songId || "";
    return fallbackId && fallbackId !== "0" ? String(fallbackId) : "";
  } catch {
    return "";
  }
}

function getProfileOrder(primaryId) {
  const all = ["nla_v3", "sense_voice"];
  const ordered = [];
  if (primaryId && all.includes(primaryId)) ordered.push(primaryId);
  for (let i = 0; i < all.length; i++) {
    if (!ordered.includes(all[i])) ordered.push(all[i]);
  }
  return ordered;
}

function isAlignedRecordComplete(rec) {
  if (!rec || rec.partial || !rec.lines || typeof rec.lines !== "object") return false;
  const lineKeys = Object.keys(rec.lines);
  if (!lineKeys.length) return false;
  const total = Number(rec.totalLines) || 0;
  if (total > 0 && lineKeys.length < Math.ceil(total * 0.85)) return false;
  return true;
}

function formatLrcTimestampMs(ms) {
  const safe = Math.max(0, Math.round(Number(ms) || 0));
  const min = String(Math.floor(safe / 60000)).padStart(2, "0");
  const sec = String(Math.floor((safe % 60000) / 1000)).padStart(2, "0");
  const milli = String(safe % 1000).padStart(3, "0");
  return `[${min}:${sec}.${milli}]`;
}

function synthesizeSyncedLrcFromAligned(generated, nlaRec, parser) {
  if (!isAlignedRecordComplete(nlaRec)) return "";
  const plainLines =
    Array.isArray(generated?.plainLines) && generated.plainLines.length > 0
      ? generated.plainLines
      : parser?.parsePlainLines
      ? parser.parsePlainLines(generated?.lrc || "")
      : [];

  if (plainLines.length > 0) {
    const times = new Array(plainLines.length).fill(-1);
    for (let i = 0; i < plainLines.length; i++) {
      const ws = nlaRec.lines[String(i)];
      if (Array.isArray(ws) && ws.length > 0) {
        const rawT = Number(ws[0]?.t ?? ws[0]?.time);
        if (Number.isFinite(rawT)) {
          times[i] = Math.max(0, Math.round(rawT));
        }
      }
    }
    const firstValid = times.findIndex((t) => t >= 0);
    if (firstValid < 0) return "";
    for (let i = 0; i < firstValid; i++) times[i] = 0;
    for (let i = firstValid + 1; i < times.length; i++) {
      if (times[i] >= 0) continue;
      let next = i + 1;
      while (next < times.length && times[next] < 0) next++;
      const prevT = times[i - 1];
      if (next < times.length) {
        times[i] = Math.round(prevT + (times[next] - prevT) / (next - (i - 1)));
      } else {
        times[i] = prevT + 2000;
      }
    }
    let prevT = 0;
    for (let i = 0; i < times.length; i++) {
      if (times[i] < prevT) times[i] = prevT;
      prevT = times[i];
    }
    const out = [];
    for (let i = 0; i < plainLines.length; i++) {
      const text = String(plainLines[i] || "").trim();
      if (!text) continue;
      out.push(`${formatLrcTimestampMs(times[i])}${text}`);
    }
    return out.join("\n");
  }

  const keys = Object.keys(nlaRec.lines)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  const out = [];
  let prevT = 0;
  for (let i = 0; i < keys.length; i++) {
    const ws = nlaRec.lines[String(keys[i])];
    if (!Array.isArray(ws) || !ws.length) continue;
    const text = ws.map((w) => String(w?.w ?? w?.word ?? "")).join("").trim();
    if (!text) continue;
    const rawT = Number(ws[0]?.t ?? ws[0]?.time ?? prevT);
    const t = Math.max(prevT, Math.round(Number.isFinite(rawT) ? rawT : prevT));
    prevT = t;
    out.push(`${formatLrcTimestampMs(t)}${text}`);
  }
  return out.join("\n");
}

function findMatchingAlignedYrc(lrcText, cacheDoc, activeProfileId, parser) {
  const aligned = cacheDoc?.aligned;
  if (aligned && typeof aligned === "object") {
    const order = getProfileOrder(activeProfileId);
    for (let i = 0; i < order.length; i++) {
      const rec = aligned[order[i]];
      if (!isAlignedRecordComplete(rec)) continue;
      const yrc = parser.synthesizeYrcFromLrc(lrcText, rec);
      if (yrc) return yrc;
    }
  }

  const preAligned = cacheDoc?.preAligned;
  if (preAligned && typeof preAligned === "object") {
    const order = getProfileOrder(activeProfileId);
    for (let i = 0; i < order.length; i++) {
      const pre = preAligned[order[i]];
      if (!pre || pre.partial || !Array.isArray(pre.items) || !pre.items.length) continue;
      const yrc = parser.synthesizeYrcFromLrc(lrcText, pre.items);
      if (yrc) return yrc;
    }
  }
  return "";
}

export function installFetchInterceptor(options = {}) {
  deps = {
    getConfig: options.getConfig || defaultGetConfig,
    cache: options.cache || defaultCache,
    parser: options.parser || defaultParser,
    getCurrentSongMeta: options.getCurrentSongMeta || null,
    onMetaRecorded: options.onMetaRecorded || null,
  };

  if (installed || typeof window === "undefined" || typeof window.fetch !== "function") {
    return;
  }

  rawFetch = window.fetch.bind(window);
  installed = true;

  window.fetch = async function patchedLyricForgeFetch(input, init) {
    const cfg = deps.getConfig?.() || {};
    if (cfg?.general?.enabled === false) {
      return rawFetch(input, init);
    }

    const res = await rawFetch(input, init);
    if (!res || !res.ok) return res;

    const reqUrl = typeof input === "string" ? input : input?.url || "";
    const songId = extractLyricApiSongId(reqUrl, init);
    if (!songId) return res;

    try {
      const data = await res.clone().json();
      if (!data || typeof data !== "object") return res;

      const parser = deps.parser;
      const isPureMusic = parser.isPureMusicPayload(data);
      const noOfficialLyrics = parser.isNoLyricsPayload(data);
      const metaFlag = {
        nolyric: Boolean(data.nolyric),
        uncollected: Boolean(data.uncollected),
        code400: data.data === -400,
        noOfficialLyrics,
        isPureMusic,
      };
      setSongMetaFlag(songId, metaFlag);
      try {
        deps.onMetaRecorded?.(songId, metaFlag);
      } catch {}

      const cacheDoc = deps.cache?.readSongCache?.(songId);
      if (!cacheDoc || typeof cacheDoc !== "object") return res;

      const isCloudShape =
        typeof data.lrc === "string" || /\/api\/cloud\/lyric\/get/i.test(reqUrl);
      const patched = Object.assign({}, data);
      let changed = false;

      // 0. 注入已缓存的 AMLL TTML 歌词（手动编辑优先于 AMLL；遵从官方/AMLL 优先级与逐字/原词开关）
      const isManualOverride = Boolean(cacheDoc.generated?.manual && cacheDoc.generated?.lrc);
      const amllCfg = cfg?.amll || {};
      const genAmllEnabled = Boolean(cfg?.generate?.useAmll);
      const genAmllPriority = cfg?.generate?.amllPriority === "amll" ? "amll" : "official";
      const alignAmllEnabled = Boolean(amllCfg.enabled);
      let appliedAmll = false;
      if (!isManualOverride && (alignAmllEnabled || genAmllEnabled) && cacheDoc.amll?.ttml) {
        const rawExistingYrc =
          typeof patched.yrc === "string" ? patched.yrc : patched?.yrc?.lyric || "";
        const hasOfficialYrc = Boolean(rawExistingYrc && rawExistingYrc.trim());
        const priority = amllCfg.priority === "amll" ? "amll" : "official";
        const preferOverAlign = amllCfg.preferOverAlign !== false;
        const shouldUseAlignAmll =
          alignAmllEnabled &&
          (priority === "amll" ||
            noOfficialLyrics ||
            isPureMusic ||
            (!hasOfficialYrc && (preferOverAlign || cfg?.align?.enabled === false)));
        const shouldUseGenAmll =
          genAmllEnabled &&
          (genAmllPriority === "amll" || noOfficialLyrics || isPureMusic);

        if (shouldUseAlignAmll || shouldUseGenAmll) {
          const amllParsed = parseAmllTtml(cacheDoc.amll.ttml, {
            bgVocalMode: amllCfg.bgVocalMode || "ignore",
            translationLang: cfg?.translate?.amllTranslationLang || "zh-CN",
          });
          if (amllParsed.ok && amllParsed.lrc) {
            patched.lrc = isCloudShape ? amllParsed.lrc : { version: 1, lyric: amllParsed.lrc };
            if (
              shouldUseAlignAmll &&
              amllParsed.hasKaraoke &&
              (preferOverAlign || priority === "amll")
            ) {
              patched.yrc = isCloudShape ? amllParsed.yrc : { version: 1, lyric: amllParsed.yrc };
            } else {
              delete patched.yrc;
            }
            const allowAmllTrans =
              shouldUseAlignAmll || Boolean(cfg?.translate?.useAmllTranslation);
            const forceAmllTrans =
              (shouldUseAlignAmll && priority === "amll") ||
              (Boolean(cfg?.translate?.useAmllTranslation) &&
                cfg?.translate?.amllTranslationPriority === "amll");
            if (allowAmllTrans && amllParsed.tlyric) {
              const curT =
                (typeof patched.tlyric === "string" ? patched.tlyric : patched?.tlyric?.lyric) ||
                (typeof patched.ytlrc === "string" ? patched.ytlrc : patched?.ytlrc?.lyric) ||
                "";
              if (forceAmllTrans || !curT.trim()) {
                patched.tlyric = isCloudShape
                  ? amllParsed.tlyric
                  : { version: 1, lyric: amllParsed.tlyric };
                delete patched.ytlrc;
              }
            } else if (shouldUseAlignAmll && priority === "amll") {
              delete patched.tlyric;
              delete patched.ytlrc;
            }

            const allowAmllRoman =
              shouldUseAlignAmll || Boolean(cfg?.translate?.useAmllRomanization);
            const forceAmllRoman =
              (shouldUseAlignAmll && priority === "amll") ||
              (Boolean(cfg?.translate?.useAmllRomanization) &&
                cfg?.translate?.amllRomanizationPriority === "amll");
            if (allowAmllRoman && amllParsed.romalrc) {
              const curR =
                (typeof patched.romalrc === "string"
                  ? patched.romalrc
                  : patched?.romalrc?.lyric) ||
                (typeof patched.yromalrc === "string"
                  ? patched.yromalrc
                  : patched?.yromalrc?.lyric) ||
                "";
              if (forceAmllRoman || !curR.trim()) {
                patched.romalrc = isCloudShape
                  ? amllParsed.romalrc
                  : { version: 1, lyric: amllParsed.romalrc };
                delete patched.yromalrc;
              }
            } else if (shouldUseAlignAmll && priority === "amll") {
              delete patched.romalrc;
              delete patched.yromalrc;
            }
            delete patched.nolyric;
            delete patched.uncollected;
            if (patched.data === -400) delete patched.data;
            if (patched.code !== 200) patched.code = 200;
            changed = true;
            appliedAmll = true;
          }
        }
      }

      // 1. 注入 generated 原词（官方无有效歌词时，或用户手动编辑覆盖时）
      // 若 generated 尚未写回时间戳但已有完整 aligned.nla_v3，则即时合成同步 LRC，实现 0ms 回放全量注入
      if (!appliedAmll && (noOfficialLyrics || isPureMusic || isManualOverride) && cacheDoc.generated?.lrc) {
        let genLrc = cacheDoc.generated.lrc;
        const genEntries = parser.parseLrcEntries(genLrc);
        if (
          (cacheDoc.generated.hasTimestamps === false || genEntries.length === 0) &&
          isAlignedRecordComplete(cacheDoc.aligned?.nla_v3)
        ) {
          const syncedGenLrc = synthesizeSyncedLrcFromAligned(
            cacheDoc.generated,
            cacheDoc.aligned.nla_v3,
            parser
          );
          if (syncedGenLrc) {
            genLrc = syncedGenLrc;
          }
        }
        if (isCloudShape) {
          patched.lrc = genLrc;
        } else {
          patched.lrc = { version: 1, lyric: genLrc };
        }
        if (isManualOverride) {
          // 手动修改原词后清空可能失配的官方 yrc，后续若存在匹配的本地对齐缓存会重新注入
          delete patched.yrc;
        }
        delete patched.nolyric;
        delete patched.uncollected;
        if (patched.data === -400) delete patched.data;
        if (patched.code !== 200) patched.code = 200;
        changed = true;
      }

      const lrcText =
        typeof patched.lrc === "string" ? patched.lrc : patched?.lrc?.lyric || "";
      if (!lrcText || !lrcText.trim()) {
        if (!changed) return res;
      } else {
        const lrcEntries = parser.parseLrcEntries(lrcText);
        const isSynced = lrcEntries.length > 0;

        // 2. 注入 yrc（官方无 yrc 且原词带时间轴时）
        const existingYrc =
          typeof patched.yrc === "string" ? patched.yrc : patched?.yrc?.lyric || "";
        if (
          isSynced &&
          (!existingYrc || !existingYrc.trim()) &&
          cfg?.align?.enabled !== false
        ) {
          const activeProfileId = getActiveProfile(cfg).id;
          const yrcText = findMatchingAlignedYrc(lrcText, cacheDoc, activeProfileId, parser);
          if (yrcText) {
            patched.yrc = isCloudShape ? yrcText : { version: 1, lyric: yrcText };
            changed = true;
          }
        }

        // 3. 仅当原词带时间轴时注入 tlyric / romalrc；无时间轴交由运行时 LyricSink amend 推送
        if (isSynced) {
          const existingT =
            (typeof patched.tlyric === "string" ? patched.tlyric : patched?.tlyric?.lyric) ||
            (typeof patched.ytlrc === "string" ? patched.ytlrc : patched?.ytlrc?.lyric) ||
            "";
          const manualTrans = Boolean(cacheDoc.translated?.manual);
          const amllTransOverride = Boolean(
            cacheDoc.translated?.source === "amll" &&
              cfg?.translate?.useAmllTranslation &&
              cfg?.translate?.amllTranslationPriority === "amll"
          );
          if (manualTrans && cacheDoc.translated?.cleared) {
            if (existingT.trim()) {
              delete patched.tlyric;
              delete patched.ytlrc;
              changed = true;
            }
          } else if ((manualTrans || amllTransOverride || !existingT.trim()) && cacheDoc.translated?.lines) {
            const tText = parser.synthesizeLrcFromLines(lrcText, cacheDoc.translated);
            if (tText) {
              patched.tlyric = isCloudShape ? tText : { version: 1, lyric: tText };
              if (manualTrans || amllTransOverride) delete patched.ytlrc;
              changed = true;
            }
          }

          const existingR =
            (typeof patched.romalrc === "string" ? patched.romalrc : patched?.romalrc?.lyric) ||
            (typeof patched.yromalrc === "string"
              ? patched.yromalrc
              : patched?.yromalrc?.lyric) ||
            "";
          const manualRoman = Boolean(cacheDoc.romanized?.manual);
          const amllRomanOverride = Boolean(
            cacheDoc.romanized?.source === "amll" &&
              cfg?.translate?.useAmllRomanization &&
              cfg?.translate?.amllRomanizationPriority === "amll"
          );
          if (manualRoman && cacheDoc.romanized?.cleared) {
            if (existingR.trim()) {
              delete patched.romalrc;
              delete patched.yromalrc;
              changed = true;
            }
          } else if ((manualRoman || amllRomanOverride || !existingR.trim()) && cacheDoc.romanized?.lines) {
            const rText = parser.synthesizeLrcFromLines(lrcText, cacheDoc.romanized);
            if (rText) {
              patched.romalrc = isCloudShape ? rText : { version: 1, lyric: rText };
              if (manualRoman || amllRomanOverride) delete patched.yromalrc;
              changed = true;
            }
          }
        }
      }

      if (!changed) return res;

      const headers = new Headers(res.headers);
      headers.delete("content-length");
      headers.delete("content-encoding");
      headers.set("content-type", "application/json; charset=utf-8");

      return new Response(JSON.stringify(patched), {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    } catch {
      return res;
    }
  };
}

export function uninstallFetchInterceptor() {
  if (installed && rawFetch && typeof window !== "undefined") {
    window.fetch = rawFetch;
    installed = false;
    rawFetch = null;
  }
}
