// v2 单曲分片缓存管理：独立保存 generated / aligned / preAligned / translated / romanized
// 所有分支写入通过 per-songId 串行锁 + 锁内重读磁盘，保证并发绝对不互相覆盖

import { getConfig, getPaths } from "./config.js";

export const MAX_CACHE_FILES = 500;
export const DEFAULT_MAX_VOCAL_CACHE_FILES = 30;

export function getMaxLyricCacheCount() {
  const raw = getConfig()?.cache?.maxLyricCount;
  if (raw === 0) return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : MAX_CACHE_FILES;
}

export function getMaxVocalCacheCount() {
  const raw = getConfig()?.cache?.maxVocalCount;
  if (raw === 0) return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : DEFAULT_MAX_VOCAL_CACHE_FILES;
}

const songWriteQueues = new Map();
let customCacheDir = "";
let customVocalCacheDir = "";

export function setCacheDir(dir) {
  customCacheDir = String(dir || "").replace(/\//g, "\\").replace(/\\+$/, "");
}

export function getCacheDir() {
  return customCacheDir || getPaths().cacheDir || "";
}

export function setVocalCacheDir(dir) {
  customVocalCacheDir = String(dir || "").replace(/\//g, "\\").replace(/\\+$/, "");
}

export function getVocalCacheDir() {
  return customVocalCacheDir || getPaths().vocalCacheDir || "";
}

export function safeCacheId(songId) {
  const cleaned = String(songId ?? "0").replace(/[\\/:*?"<>|\s]/g, "_");
  return cleaned || "0";
}

export function getCachePath(songId) {
  const dir = getCacheDir();
  if (!dir) return "";
  return `${dir}\\${safeCacheId(songId)}.json`;
}

async function ensureCacheDir() {
  const dir = getCacheDir();
  if (!dir) return;
  try {
    if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(dir)) return;
    if (typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.mkdir === "function") {
      betterncm_native.fs.mkdir(dir);
      if (betterncm_native.fs?.exists?.(dir)) return;
    }
    if (typeof betterncm !== "undefined" && typeof betterncm.fs?.mkdir === "function") {
      await betterncm.fs.mkdir(dir);
    }
  } catch {}
}

function listCacheFilesSync() {
  const dir = getCacheDir();
  if (!dir) return [];
  try {
    if (typeof betterncm_native === "undefined" || !betterncm_native.fs?.exists?.(dir)) return [];
    const files = betterncm_native.fs.readDir?.(dir) || [];
    return files.filter((f) => typeof f === "string" && f.endsWith(".json"));
  } catch {
    return [];
  }
}

function readJsonFileSync(filePath) {
  try {
    if (!filePath || typeof betterncm_native === "undefined") return null;
    if (!betterncm_native.fs?.exists?.(filePath)) return null;
    const raw = betterncm_native.fs.readFileText?.(filePath);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.v === 2) {
      return parsed;
    }
  } catch {}
  return null;
}

function writeJsonFileSync(filePath, obj) {
  const serialized = JSON.stringify(obj);
  if (typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.writeFileText === "function") {
    betterncm_native.fs.writeFileText(filePath, serialized);
    return true;
  }
  return false;
}

export function readSongCache(songId) {
  const p = getCachePath(songId);
  if (!p) return null;
  return readJsonFileSync(p);
}

function pruneCacheIfNeeded() {
  const maxFiles = getMaxLyricCacheCount();
  if (maxFiles <= 0) return;
  const files = listCacheFilesSync();
  if (files.length <= maxFiles) return;

  const entries = files.map((filePath) => {
    let ts = 0;
    const doc = readJsonFileSync(filePath);
    if (doc && Number.isFinite(Number(doc.updatedAt))) {
      ts = Number(doc.updatedAt);
    } else {
      try {
        const props = betterncm_native?.fs?.getProperties?.(filePath);
        ts = Number(props?.mtime || props?.modified || 0);
      } catch {}
    }
    return { filePath, ts };
  });

  entries.sort((a, b) => a.ts - b.ts);
  const removeCount = entries.length - maxFiles;
  for (let i = 0; i < removeCount; i++) {
    try {
      betterncm_native?.fs?.remove?.(entries[i].filePath);
    } catch {}
  }
}

export function updateSongCacheBranch(songId, mutatorFn) {
  const key = safeCacheId(songId);
  const prev = songWriteQueues.get(key) || Promise.resolve();

  const task = prev
    .catch(() => {})
    .then(async () => {
      await ensureCacheDir();
      const targetPath = getCachePath(songId);
      if (!targetPath) {
        throw new Error("cacheDir 未初始化");
      }

      const existing = readJsonFileSync(targetPath);
      const doc = existing
        ? existing
        : {
            v: 2,
            songId: String(songId),
            updatedAt: 0,
          };

      const mutated = typeof mutatorFn === "function" ? await mutatorFn(doc) : doc;
      const nextDoc = mutated && typeof mutated === "object" ? mutated : doc;
      nextDoc.v = 2;
      nextDoc.songId = String(songId);
      nextDoc.updatedAt = Date.now();

      if (!writeJsonFileSync(targetPath, nextDoc)) {
        if (typeof betterncm !== "undefined" && typeof betterncm.fs?.writeFileText === "function") {
          await betterncm.fs.writeFileText(targetPath, JSON.stringify(nextDoc));
        }
      }
      pruneCacheIfNeeded();
      return nextDoc;
    });

  const tracked = task.finally(() => {
    if (songWriteQueues.get(key) === tracked) {
      songWriteQueues.delete(key);
    }
  });
  songWriteQueues.set(key, tracked);
  return tracked;
}

const CACHE_BRANCH_KEYS = ["generated", "aligned", "preAligned", "translated", "romanized", "amll"];

function hasAnyBranchData(doc) {
  for (let i = 0; i < CACHE_BRANCH_KEYS.length; i++) {
    const val = doc[CACHE_BRANCH_KEYS[i]];
    if (!val || typeof val !== "object") continue;
    if (CACHE_BRANCH_KEYS[i] === "aligned" || CACHE_BRANCH_KEYS[i] === "preAligned") {
      if (Object.keys(val).length > 0) return true;
    } else {
      return true;
    }
  }
  return false;
}

export function clearCache({ branch = "all", songId = "" } = {}) {
  if (branch === "vocal") {
    return clearVocalCache({ songId });
  }
  const targetFiles = songId
    ? (() => {
        const p = getCachePath(songId);
        return p && typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(p) ? [p] : [];
      })()
    : listCacheFilesSync();

  if (branch === "all") {
    let removed = 0;
    for (let i = 0; i < targetFiles.length; i++) {
      try {
        betterncm_native?.fs?.remove?.(targetFiles[i]);
        removed++;
      } catch {}
    }
    return removed;
  }

  let affected = 0;
  for (let i = 0; i < targetFiles.length; i++) {
    const filePath = targetFiles[i];
    const doc = readJsonFileSync(filePath);
    if (!doc) continue;

    let changed = false;
    if (branch === "aligned") {
      if (doc.aligned !== undefined) {
        delete doc.aligned;
        changed = true;
      }
      if (doc.preAligned !== undefined) {
        delete doc.preAligned;
        changed = true;
      }
    } else if (doc[branch] !== undefined) {
      delete doc[branch];
      changed = true;
    }

    if (!changed) continue;
    affected++;

    if (!hasAnyBranchData(doc)) {
      try {
        betterncm_native?.fs?.remove?.(filePath);
      } catch {}
    } else {
      doc.updatedAt = Date.now();
      writeJsonFileSync(filePath, doc);
    }
  }
  return affected;
}

function listVocalCacheFilesSync() {
  const dir = getVocalCacheDir();
  if (!dir) return [];
  try {
    if (typeof betterncm_native === "undefined" || !betterncm_native.fs?.exists?.(dir)) return [];
    const files = betterncm_native.fs.readDir?.(dir) || [];
    return files.filter((f) => typeof f === "string" && /\.wav$/i.test(f));
  } catch {
    return [];
  }
}

export function clearVocalCache({ songId = "" } = {}) {
  const files = listVocalCacheFilesSync();
  if (files.length === 0) return 0;
  const prefix = songId ? `${safeCacheId(songId)}__` : "";
  let removed = 0;
  for (let i = 0; i < files.length; i++) {
    const filePath = files[i];
    if (prefix) {
      const base = filePath.split(/[\\/]/).pop() || "";
      if (!base.startsWith(prefix)) continue;
    }
    try {
      betterncm_native?.fs?.remove?.(filePath);
      removed++;
    } catch {}
  }
  return removed;
}

export function getVocalCacheStats() {
  const vocalCacheDir = getVocalCacheDir();
  const files = listVocalCacheFilesSync();
  let totalBytes = 0;
  for (let i = 0; i < files.length; i++) {
    try {
      const props = betterncm_native?.fs?.getProperties?.(files[i]);
      totalBytes += Number(props?.size) || 0;
    } catch {}
  }
  return {
    count: files.length,
    totalBytes,
    vocalCacheDir,
  };
}

export function getCacheStats() {
  const cacheDir = getCacheDir();
  const files = listCacheFilesSync();
  const vocal = getVocalCacheStats();
  return {
    count: files.length,
    cacheDir,
    maxLyricCount: getMaxLyricCacheCount(),
    vocalCount: vocal.count,
    vocalBytes: vocal.totalBytes,
    vocalCacheDir: vocal.vocalCacheDir,
    maxVocalCount: getMaxVocalCacheCount(),
  };
}
