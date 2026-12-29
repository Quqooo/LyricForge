// BetterNCM Native API 封装、NCM Redux Store 探测与音频源解析
// 全部原生调用严格使用 lyricforge.* 命名空间

import { getConfig, getPaths } from "./config.js";
import { getActiveModelDir, getActiveProfile, getModelDirForProfile } from "./models.js";

let nativeAvailable = false;

export function nativeCall(id, args = []) {
  try {
    if (typeof betterncm_native === "undefined" || !betterncm_native.native_plugin?.call) {
      return null;
    }
    return betterncm_native.native_plugin.call(id, args);
  } catch (err) {
    console.warn("[LyricForge] nativeCall 失败:", id, err);
    return null;
  }
}

export function nativeCallJson(id, args = []) {
  const raw = nativeCall(id, args);
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function checkNativeAvailable() {
  try {
    const list =
      (typeof betterncm_native !== "undefined" && betterncm_native.native_plugin?.getRegisteredAPIs?.()) ||
      [];
    nativeAvailable = Array.isArray(list) && list.includes("lyricforge.status");
    if (!nativeAvailable) {
      const st = nativeCallJson("lyricforge.status");
      nativeAvailable = Boolean(st && typeof st.modelReady === "boolean");
    }
  } catch {
    nativeAvailable = false;
  }
  return nativeAvailable;
}

export function isNativeAvailable() {
  return nativeAvailable;
}

export function syncNativeConfig(cfgOverride = null, pathsOverride = null) {
  if (!nativeAvailable && !checkNativeAvailable()) return false;
  const cfg = cfgOverride || getConfig();
  const paths = pathsOverride || getPaths();
  const modelsRoot = paths.modelsRoot || "";
  const profile = getActiveProfile(cfg);
  const modelDir = getActiveModelDir(cfg, modelsRoot);
  const nvsDir = getModelDirForProfile("nvs_m_v1", modelsRoot);
  const vadDir = getModelDirForProfile("silero_vad", modelsRoot);
  const vadPath = vadDir ? `${vadDir}\\silero_vad.onnx` : "";
  const svDir = getModelDirForProfile("sense_voice", modelsRoot);
  const qwenAsrDir = getModelDirForProfile("qwen3_asr", modelsRoot);
  const rawNvsModel = String(cfg?.generate?.nvsModel || "").trim().toLowerCase();
  const nvsModel =
    rawNvsModel === "nvs-p-v5" ||
    rawNvsModel === "nvs_p_v5" ||
    rawNvsModel === "nvs-p-v1" ||
    rawNvsModel === "nvs_p_v1"
      ? "nvs-p-v5"
      : "nvs-m-v1";
  const rawVadThresh = Number(cfg?.generate?.vadThreshold);
  const vadThreshold = Number.isFinite(rawVadThresh)
    ? Math.min(0.9, Math.max(0.1, rawVadThresh))
    : 0.45;

  const rawMaxVocal = cfg?.cache?.maxVocalCount;
  const maxVocalCacheFiles =
    rawMaxVocal === 0
      ? 0
      : Number.isFinite(Number(rawMaxVocal)) && Number(rawMaxVocal) > 0
        ? Math.round(Number(rawMaxVocal))
        : 30;

  const res = nativeCallJson("lyricforge.configure", [
    JSON.stringify({
      modelType: profile.id,
      modelDir,
      runtimeDir: paths.runtimeDir || "",
      vocalCacheDir: paths.vocalCacheDir || "",
      maxVocalCacheFiles,
      numThreads: cfg?.align?.numThreads || 2,
      idleUnloadSec: Math.max(60, (cfg?.align?.idleUnloadMin || 5) * 60),
      nvsModel,
      nvsDir,
      vadPath,
      svDir,
      qwenAsrDir,
      vadThreshold,
    }),
  ]);
  return Boolean(res && res.ok);
}

export function localAsrStart(reqObj) {
  if (!nativeAvailable && !checkNativeAvailable()) {
    return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "原生模块未加载" };
  }
  const payload = typeof reqObj === "string" ? reqObj : JSON.stringify(reqObj || {});
  return (
    nativeCallJson("lyricforge.local_asr_start", [payload]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "调用 lyricforge.local_asr_start 失败",
    }
  );
}

export function localAsrPoll(jobId) {
  if (!nativeAvailable && !checkNativeAvailable()) {
    return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "原生模块未加载" };
  }
  return (
    nativeCallJson("lyricforge.local_asr_poll", [Number(jobId) || 0]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "调用 lyricforge.local_asr_poll 失败",
    }
  );
}

export function localAsrCancel(jobId = 0) {
  if (!nativeAvailable && !checkNativeAvailable()) {
    return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "原生模块未加载" };
  }
  return (
    nativeCallJson("lyricforge.local_asr_cancel", [Number(jobId) || 0]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "调用 lyricforge.local_asr_cancel 失败",
    }
  );
}

export function writeLyricsTag(audioPath, lyrics) {
  if (!nativeAvailable && !checkNativeAvailable()) {
    return { ok: false, errorCode: "NATIVE_UNAVAILABLE", error: "原生模块未加载" };
  }
  const payload = JSON.stringify({
    audioPath: String(audioPath || ""),
    lyrics: String(lyrics || ""),
  });
  return (
    nativeCallJson("lyricforge.write_lyrics_tag", [payload]) || {
      ok: false,
      errorCode: "NATIVE_CALL_FAILED",
      error: "调用 lyricforge.write_lyrics_tag 失败",
    }
  );
}

export function getNcmAudioCacheDir() {
  return getPaths().ncmAudioCacheDir || "";
}

export function getNcmStore() {
  try {
    const root = document.getElementById("root")?._reactRootContainer?._internalRoot?.current;
    if (!root) return null;
    const queue = [root];
    for (let i = 0; queue.length && i < 180; i++) {
      const fiber = queue.shift();
      const store = fiber?.memoizedProps?.store || fiber?.memoizedState?.element?.props?.store;
      if (store && typeof store.getState === "function") return store;
      if (fiber?.child) queue.push(fiber.child);
      if (fiber?.sibling) queue.push(fiber.sibling);
    }
  } catch {}
  return null;
}

export function getPlayingSongId() {
  try {
    const st = getNcmStore()?.getState?.();
    const id =
      st?.playing?.resourceTrackId ||
      st?.playing?.curTrack?.id ||
      st?.playing?.curPlaying?.id ||
      "";
    if (id && String(id) !== "0") return String(id);
  } catch {}
  try {
    const cur = window.currentLyrics;
    if (cur?.songId && String(cur.songId) !== "0") return String(cur.songId);
    const hashId = String(cur?.hash || "").split("-")[0];
    if (hashId && hashId !== "0") return hashId;
  } catch {}
  return "";
}

export function getPlayingSongMeta() {
  const songId = getPlayingSongId();
  let title = "";
  let artist = "";
  let album = "";
  try {
    const st = getNcmStore()?.getState?.();
    const track = st?.playing?.curTrack || st?.playing?.curPlaying?.track || st?.playing?.curPlaying;
    if (track) {
      title = String(track.name || track.title || track.localTrack?.name || "");
      const arList = track.artists || track.ar;
      if (Array.isArray(arList) && arList.length) {
        artist = arList.map((a) => a?.name || "").filter(Boolean).join(" / ");
      } else if (track.artistName) {
        artist = String(track.artistName);
      } else if (track.localTrack?.artist) {
        artist = String(track.localTrack.artist);
      }
      album = String(track.album?.name || track.al?.name || track.localTrack?.album || "");
    }
  } catch {}
  return { songId, title, artist, album };
}

export function getCurrentPlayTimeMs() {
  try {
    const slider = document.querySelector("footer.should-hide-under-vinyl-mode #page_pc_mini_bar .slider-default");
    if (!slider) return 0;
    const input = slider.querySelector('input[type="range"]');
    const duration = Number(input?.max);
    const pct = parseFloat(slider.style.getPropertyValue("--track-precent"));
    if (duration > 0 && Number.isFinite(pct)) return Math.round(duration * pct * 10);
    if (input && Number.isFinite(input.valueAsNumber)) return Math.round(input.valueAsNumber * 1000);
  } catch {}
  return 0;
}

export function findPlayheadLineIndex(lyrics, nowMs) {
  if (!Array.isArray(lyrics) || !lyrics.length) return 0;
  let best = 0;
  for (let i = 0; i < lyrics.length; i++) {
    if ((lyrics[i].time || 0) <= nowMs) best = i;
    else break;
  }
  return best;
}

// 解析网易云 .uc/.uc! 同名 .idx 的 zone 字段，返回从字节 0 起算的连续已下载字节数
export function readNcmCacheContiguousSize(ucPath, fileSize, ucProps = null) {
  try {
    const idxPath = ucPath.replace(/\.uc!?$/i, ".idx");
    if (idxPath === ucPath) return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
    const raw =
      typeof betterncm_native !== "undefined" ? betterncm_native.fs?.readFileText?.(idxPath) : "";
    if (!raw) return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
    const parsed = JSON.parse(raw);
    const zones = Array.isArray(parsed?.zone) ? parsed.zone : null;
    if (!zones || zones.length === 0) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
    const ranges = [];
    for (let i = 0; i < zones.length; i++) {
      const parts = String(zones[i] || "").trim().split(/\s+/);
      if (parts.length < 2) continue;
      const s = Number(parts[0]);
      const e = Number(parts[1]);
      if (Number.isFinite(s) && Number.isFinite(e) && e >= s) ranges.push([s, e]);
    }
    if (!ranges.length) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
    ranges.sort((a, b) => a[0] - b[0]);
    if (ranges[0][0] !== 0) return { size: 0, complete: false, hasIdx: true, staleIdx: false };
    let mergedEnd = ranges[0][1];
    for (let i = 1; i < ranges.length; i++) {
      if (ranges[i][0] <= mergedEnd + 1) {
        if (ranges[i][1] > mergedEnd) mergedEnd = ranges[i][1];
      } else {
        break;
      }
    }
    const prefix = Math.min(fileSize, mergedEnd + 1);
    const declared = Number(parsed?.size) || fileSize;
    const target = Math.max(fileSize, declared);
    const complete = target > 0 && prefix >= target;
    if (!complete && prefix < fileSize && typeof betterncm_native !== "undefined") {
      const resolvedUcProps = ucProps || betterncm_native.fs?.getProperties?.(ucPath);
      const idxProps = betterncm_native.fs?.getProperties?.(idxPath);
      const ucMtime = Number(resolvedUcProps?.lastModified) || 0;
      const idxMtime = Number(idxProps?.lastModified) || 0;
      // 网易云 3.x 继续写入 .uc 时常延迟刷新 .idx；若 .uc 修改时间明显晚于 .idx，交由 Native 按实际非零数据探测
      if (ucMtime > 0 && idxMtime > 0 && ucMtime > idxMtime + 1000) {
        return { size: fileSize, complete: false, hasIdx: true, staleIdx: true };
      }
    }
    return { size: prefix, complete, hasIdx: true, staleIdx: false };
  } catch {
    return { size: fileSize, complete: true, hasIdx: false, staleIdx: false };
  }
}

export function findBestCacheAudio(songId, cacheDirOverride = "") {
  const ncmAudioCacheDir = cacheDirOverride || getNcmAudioCacheDir();
  if (!songId || !ncmAudioCacheDir) return null;
  try {
    const files =
      (typeof betterncm_native !== "undefined" && betterncm_native.fs?.readDir?.(ncmAudioCacheDir)) || [];
    const prefix = `${songId}-`;
    let best = null;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const idx = Math.max(f.lastIndexOf("\\"), f.lastIndexOf("/"));
      const name = idx >= 0 ? f.slice(idx + 1) : f;
      if (!name.startsWith(prefix)) continue;
      if (!name.endsWith(".uc") && !name.endsWith(".uc!")) continue;
      const props = betterncm_native.fs?.getProperties?.(f);
      const fileSize = Number(props?.size) || 0;
      const info = readNcmCacheContiguousSize(f, fileSize, props);
      if (!best || info.size > best.size) {
        best = {
          path: f,
          size: info.size,
          fileSize,
          complete: info.complete,
          hasIdx: info.hasIdx,
          staleIdx: Boolean(info.staleIdx),
        };
      }
    }
    return best;
  } catch {
    return null;
  }
}

// 轻量探测当前歌曲是否具有可写本地音源（不扫描流媒体 .uc 缓存目录，适合高频 UI 刷新）
export function resolveLocalAudioFile(songId) {
  const id = String(songId || "");
  let audioPath = "";
  let isEncryptedNcm = false;

  const hasFsExists =
    typeof betterncm_native !== "undefined" && typeof betterncm_native.fs?.exists === "function";
  const existsOnDisk = (fp) => (!hasFsExists ? Boolean(fp) : Boolean(fp && betterncm_native.fs.exists(fp)));

  try {
    const st = getNcmStore()?.getState?.();
    if (st) {
      const curId = String(
        st.playing?.resourceTrackId || st.playing?.curTrack?.id || st.playing?.curPlaying?.id || ""
      );
      const curLocal = st.playing?.curPlaying?.localTrack;
      if ((!id || curId === id) && curLocal?.filename && typeof curLocal.filename === "string") {
        if (curLocal.encryptFile || /\.ncm$/i.test(curLocal.filename)) {
          isEncryptedNcm = true;
          audioPath = curLocal.filename;
        } else if (!/\.uc!?$/i.test(curLocal.filename) && existsOnDisk(curLocal.filename)) {
          return { isLocalAudio: true, audioPath: curLocal.filename, isEncryptedNcm: false };
        }
      }

      const localEntries = id ? st["async:localList"]?.localMap?.[id] : null;
      if (Array.isArray(localEntries)) {
        for (let i = 0; i < localEntries.length; i++) {
          const entry = localEntries[i];
          const fp = entry?.audioFile || entry?.filename || "";
          if (!fp || typeof fp !== "string" || /\.uc!?$/i.test(fp)) continue;
          if (entry.encryptFile || /\.ncm$/i.test(fp)) {
            isEncryptedNcm = true;
            if (!audioPath) audioPath = fp;
            continue;
          }
          if (existsOnDisk(fp)) {
            return { isLocalAudio: true, audioPath: fp, isEncryptedNcm: false };
          }
        }
      }

      const dlEntry = id ? st.download?.trackMap?.[id] : null;
      const dlPath = dlEntry?.filePath || dlEntry?.audioFile || dlEntry?.path || "";
      if (dlPath && typeof dlPath === "string" && !/\.uc!?$/i.test(dlPath)) {
        if (dlEntry?.encryptFile || /\.ncm$/i.test(dlPath)) {
          isEncryptedNcm = true;
          if (!audioPath) audioPath = dlPath;
        } else if (existsOnDisk(dlPath)) {
          return { isLocalAudio: true, audioPath: dlPath, isEncryptedNcm: false };
        }
      }
    }
  } catch {}

  return { isLocalAudio: false, audioPath, isEncryptedNcm };
}

// 严格按 §4.9 顺序探测本地与缓存音频源：
// playing.curPlaying.localTrack.filename -> async:localList.localMap[songId] -> download.trackMap[songId] -> findBestCacheAudio(songId)
export function resolveAudioSource(songId, cacheDirOverride = "") {
  const id = String(songId || "");
  let audioPath = "";
  let isEncryptedNcm = false;
  let cacheSize = 0;

  try {
    const st = getNcmStore()?.getState?.();
    if (st) {
      const curId = String(
        st.playing?.resourceTrackId || st.playing?.curTrack?.id || st.playing?.curPlaying?.id || ""
      );
      const curLocal = st.playing?.curPlaying?.localTrack;
      if ((!id || curId === id) && curLocal?.filename && typeof curLocal.filename === "string") {
        if (curLocal.encryptFile || /\.ncm$/i.test(curLocal.filename)) {
          isEncryptedNcm = true;
          audioPath = curLocal.filename;
        } else {
          return { audioPath: curLocal.filename, isEncryptedNcm: false, cacheSize: 0 };
        }
      }

      const localEntries = st["async:localList"]?.localMap?.[id];
      if (Array.isArray(localEntries)) {
        for (let i = 0; i < localEntries.length; i++) {
          const entry = localEntries[i];
          const fp = entry?.audioFile || entry?.filename || "";
          if (!fp || typeof fp !== "string") continue;
          if (entry.encryptFile || /\.ncm$/i.test(fp)) {
            isEncryptedNcm = true;
            if (!audioPath) audioPath = fp;
            continue;
          }
          if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.exists?.(fp)) {
            return { audioPath: fp, isEncryptedNcm: false, cacheSize: 0 };
          }
          if (!audioPath) audioPath = fp;
        }
      }

      const dlEntry = st.download?.trackMap?.[id];
      const dlPath = dlEntry?.filePath || dlEntry?.audioFile || dlEntry?.path || "";
      if (dlPath && typeof dlPath === "string") {
        if (dlEntry?.encryptFile || /\.ncm$/i.test(dlPath)) {
          isEncryptedNcm = true;
          if (!audioPath) audioPath = dlPath;
        } else if (!audioPath) {
          audioPath = dlPath;
        }
      }
    }
  } catch {}

  if (!audioPath && id) {
    const cached = findBestCacheAudio(id, cacheDirOverride);
    if (cached) {
      audioPath = cached.path;
      cacheSize = cached.size || 0;
    }
  }

  return { audioPath, isEncryptedNcm, cacheSize };
}
