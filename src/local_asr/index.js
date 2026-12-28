// M3 本地人声分离（NVS）+ Silero VAD + 本地轻量离线 ASR 调度层

import { splitAsrLine, splitAsrLines, splitSentenceText } from "./line-splitter.js";

export { splitAsrLine, splitAsrLines, splitSentenceText };

export const M3_STATUS = {
  implemented: true,
  reason: "",
};

/**
 * 规范化 NVS 模型档位名称（兼容别名 "nvs-p-v1" / "nvs_p_v1" -> "nvs-p-v5"）
 * @param {string} model
 * @returns {"nvs-m-v1" | "nvs-p-v5"}
 */
export function normalizeNvsModel(model) {
  const norm = String(model || "").trim().toLowerCase();
  if (norm === "nvs-p-v5" || norm === "nvs_p_v5" || norm === "nvs-p-v1" || norm === "nvs_p_v1") {
    return "nvs-p-v5";
  }
  return "nvs-m-v1";
}

/**
 * 格式化粗时间戳为标准 LRC 标签 [mm:ss.xx]
 * @param {number} ms
 * @returns {string}
 */
export function formatRoughLrcTimestamp(ms) {
  const safeMs = Math.max(0, Math.round(Number(ms) || 0));
  const min = String(Math.floor(safeMs / 60000)).padStart(2, "0");
  const sec = String(Math.floor((safeMs % 60000) / 1000)).padStart(2, "0");
  const cs = String(Math.floor((safeMs % 1000) / 10)).padStart(2, "0");
  return `[${min}:${sec}.${cs}]`;
}

/**
 * 根据识别结果列表生成带粗时间边界的 LRC 文本
 * @param {Array<{ startMs: number, endMs?: number, text: string }>} lines
 * @returns {string}
 */
export function formatRoughLrc(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return "";
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const item = lines[i];
    if (!item) continue;
    const text = String(item.text || "").trim();
    if (!text) continue;
    out.push(`${formatRoughLrcTimestamp(item.startMs)} ${text}`);
  }
  return out.join("\n");
}

/**
 * 构造统一的本地 ASR 错误对象
 * @param {object} info
 * @returns {Error}
 */
export function createLocalAsrError(info) {
  const isCancelled = Boolean(info && info.isCancelled);
  const err = new Error(info && info.message ? String(info.message) : "本地 ASR 转写失败");
  err.name = isCancelled ? "AbortError" : "LocalAsrError";
  err.errorCode = info && info.errorCode ? String(info.errorCode) : "";
  err.isCancelled = isCancelled;
  err.cancelled = isCancelled;
  return err;
}

/**
 * 检查本地 ASR 原生能力是否可用
 * @param {object} [nativeBridge]
 * @returns {boolean}
 */
export function isLocalAsrAvailable(nativeBridge) {
  if (!nativeBridge || typeof nativeBridge !== "object") return false;
  if (typeof nativeBridge.localAsrStart === "function") return true;
  if (typeof nativeBridge.isNativeAvailable === "function" && nativeBridge.isNativeAvailable()) {
    return true;
  }
  if (typeof nativeBridge.checkNativeAvailable === "function") {
    try {
      return Boolean(nativeBridge.checkNativeAvailable());
    } catch {
      return false;
    }
  }
  return false;
}

function callJsonCompat(nativeBridge, apiId, args) {
  if (typeof nativeBridge.nativeCallJson === "function") {
    return nativeBridge.nativeCallJson(apiId, args);
  }
  if (typeof nativeBridge.nativeCall === "function") {
    const raw = nativeBridge.nativeCall(apiId, args);
    if (!raw || typeof raw !== "string") return raw || null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * 基于 nativeBridge 创建本地 ASR 原生传输适配器
 * @param {object} nativeBridge
 * @returns {{ start: Function, poll: Function, cancel: Function }}
 */
export function createLocalAsrTransport(nativeBridge) {
  if (!nativeBridge || typeof nativeBridge !== "object") {
    throw createLocalAsrError({
      errorCode: "NATIVE_UNAVAILABLE",
      message: "缺少有效的 nativeBridge 实例，无法启动本地识别",
    });
  }
  const hasHelper =
    typeof nativeBridge.localAsrStart === "function" &&
    typeof nativeBridge.localAsrPoll === "function";
  const hasCall =
    typeof nativeBridge.nativeCallJson === "function" ||
    typeof nativeBridge.nativeCall === "function";

  if (!hasHelper && !hasCall) {
    throw createLocalAsrError({
      errorCode: "NATIVE_UNAVAILABLE",
      message: "原生桥接不支持本地 ASR 调用",
    });
  }

  return {
    async start(reqPayload) {
      if (typeof nativeBridge.localAsrStart === "function") {
        return nativeBridge.localAsrStart(reqPayload);
      }
      return callJsonCompat(nativeBridge, "lyricforge.local_asr_start", [
        JSON.stringify(reqPayload),
      ]);
    },
    async poll(jobId) {
      if (typeof nativeBridge.localAsrPoll === "function") {
        return nativeBridge.localAsrPoll(jobId);
      }
      return callJsonCompat(nativeBridge, "lyricforge.local_asr_poll", [jobId]);
    },
    async cancel(jobId) {
      if (typeof nativeBridge.localAsrCancel === "function") {
        return nativeBridge.localAsrCancel(jobId);
      }
      return callJsonCompat(nativeBridge, "lyricforge.local_asr_cancel", [jobId]);
    },
  };
}

function normalizeInjectedTransport(transport, nativeBridge) {
  if (transport && typeof transport === "object") {
    const start = transport.start || transport.localAsrStart;
    const poll = transport.poll || transport.localAsrPoll;
    const cancel = transport.cancel || transport.localAsrCancel;
    if (typeof start === "function" && typeof poll === "function") {
      return {
        start: (req) => start.call(transport, req),
        poll: (jobId) => poll.call(transport, jobId),
        cancel: typeof cancel === "function" ? (jobId) => cancel.call(transport, jobId) : async () => ({ ok: true }),
      };
    }
  }
  return createLocalAsrTransport(nativeBridge);
}

function sleepWithSignal(ms, signal) {
  if (signal && signal.aborted) {
    return Promise.reject(
      createLocalAsrError({
        errorCode: "CANCELLED",
        message: "本地识别已取消",
        isCancelled: true,
      })
    );
  }
  return new Promise((resolve, reject) => {
    let timer = 0;
    const onAbort = () => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(
        createLocalAsrError({
          errorCode: "CANCELLED",
          message: "本地识别已取消",
          isCancelled: true,
        })
      );
    };
    timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

/**
 * 执行本地离线 ASR 歌词识别（44.1/48kHz 解码 -> 可选 NVS -> 16kHz + Silero VAD -> SenseVoice/Qwen3-ASR）
 * @param {object} options
 * @returns {Promise<{ ok: boolean, jobId: number, lines: Array, plainLines: string[], roughLrc: string, asrModel: string, nvsModel: string }>}
 */
export async function transcribeLocalLyrics({
  songId = "",
  audioPath = "",
  cacheDir = "",
  vocalCacheDir = "",
  asrModel = "sense_voice",
  langHint = "auto",
  useVocalSep = false,
  nvsModel = "nvs-m-v1",
  vadThreshold = 0.45,
  numThreads = 2,
  signal,
  nativeBridge,
  transport,
  onProgress,
  onLine,
  minPollMs = 40,
  maxPollMs = 120,
} = {}) {
  if (signal && signal.aborted) {
    throw createLocalAsrError({
      errorCode: "CANCELLED",
      message: "本地识别已取消",
      isCancelled: true,
    });
  }

  const activeTransport = normalizeInjectedTransport(transport, nativeBridge);

  const safeAsrModel = asrModel === "qwen3_asr" ? "qwen3_asr" : "sense_voice";
  const normalizedNvsModel = normalizeNvsModel(nvsModel);
  const safeVadThreshold = Math.min(0.9, Math.max(0.1, Number(vadThreshold) || 0.45));
  const safeThreads = Math.min(4, Math.max(1, Math.round(Number(numThreads) || 2)));

  const reqPayload = {
    songId: String(songId || ""),
    audioPath: String(audioPath || ""),
    cacheDir: String(cacheDir || ""),
    asrModel: safeAsrModel,
    langHint: String(langHint || "auto"),
    useVocalSep: Boolean(useVocalSep),
    nvsModel: normalizedNvsModel,
    vadThreshold: safeVadThreshold,
    numThreads: safeThreads,
  };
  if (vocalCacheDir) {
    reqPayload.vocalCacheDir = String(vocalCacheDir);
  }

  const startRes = await activeTransport.start(reqPayload);
  if (!startRes || !startRes.ok || !(startRes.jobId > 0)) {
    throw createLocalAsrError({
      errorCode: (startRes && startRes.errorCode) || "LOCAL_ASR_START_FAILED",
      message: (startRes && startRes.error) || "启动本地 ASR 任务失败",
    });
  }

  const jobId = startRes.jobId;
  let cancelledByClient = false;
  const triggerCancel = () => {
    if (cancelledByClient) return;
    cancelledByClient = true;
    try {
      Promise.resolve(activeTransport.cancel(jobId)).catch(() => {});
    } catch {
      // 忽略取消时的同步异常
    }
  };

  if (signal) {
    if (signal.aborted) {
      triggerCancel();
      throw createLocalAsrError({
        errorCode: "CANCELLED",
        message: "本地识别已取消",
        isCancelled: true,
      });
    }
    signal.addEventListener("abort", triggerCancel, { once: true });
  }

  const lines = [];
  const seenIndices = new Set();
  let pollDelay = Math.max(10, minPollMs);
  const pollMax = Math.max(pollDelay, maxPollMs);

  try {
    while (true) {
      if (signal && signal.aborted) {
        triggerCancel();
        throw createLocalAsrError({
          errorCode: "CANCELLED",
          message: "本地识别已取消",
          isCancelled: true,
        });
      }

      const pollRes = await activeTransport.poll(jobId);
      if (signal && signal.aborted) {
        triggerCancel();
        throw createLocalAsrError({
          errorCode: "CANCELLED",
          message: "本地识别已取消",
          isCancelled: true,
        });
      }

      if (!pollRes || typeof pollRes !== "object") {
        throw createLocalAsrError({
          errorCode: "POLL_INVALID_RESPONSE",
          message: "本地 ASR 轮询返回无效结果",
        });
      }

      if (pollRes.state === "cancelled") {
        throw createLocalAsrError({
          errorCode: pollRes.errorCode || "CANCELLED",
          message: pollRes.error || "本地识别已取消",
          isCancelled: true,
        });
      }

      if (pollRes.state === "error" || pollRes.ok === false) {
        throw createLocalAsrError({
          errorCode: pollRes.errorCode || "LOCAL_ASR_ERROR",
          message: pollRes.error || "本地 ASR 识别失败",
        });
      }

      let hadNewLines = false;
      const incoming = Array.isArray(pollRes.lines) ? pollRes.lines : [];
      for (let i = 0; i < incoming.length; i++) {
        const rawItem = incoming[i];
        if (!rawItem || typeof rawItem !== "object") continue;
        const text = String(rawItem.text || "").trim();
        if (!text) continue;

        const rawIdx = typeof rawItem.index === "number" ? rawItem.index : seenIndices.size;
        if (seenIndices.has(rawIdx)) continue;
        seenIndices.add(rawIdx);

        const subLines = splitAsrLine({
          startMs: rawItem.startMs,
          endMs: rawItem.endMs,
          text,
        });

        for (let j = 0; j < subLines.length; j++) {
          const lineObj = {
            index: lines.length,
            rawIndex: rawIdx,
            subIndex: j,
            startMs: subLines[j].startMs,
            endMs: subLines[j].endMs,
            text: subLines[j].text,
          };
          lines.push(lineObj);
          hadNewLines = true;
          if (typeof onLine === "function") {
            onLine(lineObj, lines.length);
          }
        }
      }

      if (typeof onProgress === "function" && pollRes.state) {
        onProgress({
          state: String(pollRes.state),
          stageLabel: String(pollRes.stageLabel || ""),
          nvsDone: Number(pollRes.nvsDone) || 0,
          nvsTotal: Number(pollRes.nvsTotal) || 0,
          segDone: Number(pollRes.segDone) || 0,
          segTotal: Number(pollRes.segTotal) || 0,
          lineCount: lines.length,
        });
      }

      if (pollRes.state === "done") {
        lines.sort((a, b) => {
          if (a.rawIndex !== b.rawIndex) return a.rawIndex - b.rawIndex;
          if (a.subIndex !== b.subIndex) return a.subIndex - b.subIndex;
          return a.index - b.index;
        });
        for (let i = 0; i < lines.length; i++) {
          lines[i].index = i;
        }
        const plainLines = lines.map((l) => l.text);
        const roughLrc = formatRoughLrc(lines);
        if (plainLines.length === 0) {
          throw createLocalAsrError({
            errorCode: "NO_SPEECH_DETECTED",
            message: "未检测到有效人声片段（可能为纯音乐）",
          });
        }
        return {
          ok: true,
          jobId,
          lines,
          plainLines,
          roughLrc,
          asrModel: safeAsrModel,
          nvsModel: normalizedNvsModel,
        };
      }

      if (hadNewLines) {
        pollDelay = Math.max(10, minPollMs);
      } else {
        pollDelay = Math.min(pollMax, pollDelay + 15);
      }

      await sleepWithSignal(pollDelay, signal);
    }
  } finally {
    if (signal) {
      signal.removeEventListener("abort", triggerCancel);
    }
  }
}
