// 云端 ASR 语音转写适配层：
// 支持 3 种主流同步 REST 协议（复用 Native WinHTTP + NVS 人声分离缓存 + Shine MP3 编码）：
// 1. openai-audio : OpenAI 兼容 POST /audio/transcriptions (multipart/form-data)
// 2. deepgram     : Deepgram Pre-recorded POST /v1/listen (raw binary body)
// 3. elevenlabs   : ElevenLabs Scribe POST /v1/speech-to-text (multipart/form-data)

import {
  createLlmError,
  createNativeTransport,
  extractErrorMessage,
} from "./client.js";
import { splitAsrLines } from "../local_asr/line-splitter.js";

const LOOPBACK_HOST_RE = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1)$/i;

export const CLOUD_ASR_PROTOCOLS = ["openai-audio", "deepgram", "elevenlabs"];

export const CLOUD_ASR_DEFAULTS = {
  "openai-audio": {
    baseUrl: "https://api.openai.com/v1",
    model: "whisper-1",
  },
  deepgram: {
    baseUrl: "https://api.deepgram.com",
    model: "nova-3",
  },
  elevenlabs: {
    baseUrl: "https://api.elevenlabs.io",
    model: "scribe_v1",
  },
};

function trimTrailingSlash(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

function isLoopbackUrl(baseUrl) {
  try {
    const u = new URL(String(baseUrl || "").trim());
    return LOOPBACK_HOST_RE.test(u.hostname || "");
  } catch {
    return false;
  }
}

export function isCloudAsrEndpointReady(endpoint) {
  if (!endpoint || typeof endpoint !== "object") return false;
  const baseUrl = String(endpoint.baseUrl || "").trim();
  const model = String(endpoint.model || "").trim();
  const apiKey = String(endpoint.apiKey || "").trim();
  if (!baseUrl || !model) return false;
  if (!apiKey && !isLoopbackUrl(baseUrl)) return false;
  return true;
}

export function normalizeCloudAsrUrl(protocol, baseUrl, queryParams = null) {
  const trimmed = trimTrailingSlash(baseUrl);
  if (!trimmed) return "";
  let url = trimmed;
  if (protocol === "deepgram") {
    if (!/\/listen(\?.*)?$/i.test(trimmed)) {
      url = /\/v\d+$/i.test(trimmed) ? `${trimmed}/listen` : `${trimmed}/v1/listen`;
    }
  } else if (protocol === "elevenlabs") {
    if (!/\/speech-to-text(\?.*)?$/i.test(trimmed)) {
      url = /\/v\d+$/i.test(trimmed)
        ? `${trimmed}/speech-to-text`
        : `${trimmed}/v1/speech-to-text`;
    }
  } else {
    // openai-audio
    if (!/\/audio\/transcriptions(\?.*)?$/i.test(trimmed)) {
      url = `${trimmed}/audio/transcriptions`;
    }
  }

  if (queryParams && typeof queryParams === "object") {
    const pairs = [];
    const keys = Object.keys(queryParams);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = queryParams[k];
      if (v === undefined || v === null || v === "") continue;
      pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
    if (pairs.length > 0) {
      url += (url.includes("?") ? "&" : "?") + pairs.join("&");
    }
  }
  return url;
}

function formatRoughLrc(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return "";
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const text = String(line && line.text ? line.text : "").trim();
    if (!text) continue;
    const ms = Math.max(0, Math.round(Number(line.startMs) || 0));
    const min = Math.floor(ms / 60000);
    const sec = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    const tag = `[${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}]`;
    out.push(`${tag}${text}`);
  }
  return out.join("\n");
}

function buildAudioPayload(audioSource, overrides) {
  return Object.assign(
    {
      songId: "",
      audioPath: "",
      cacheDir: "",
      targetSampleRate: 16000,
      bitrateKbps: 40,
      maxDurationSec: 600,
      useVocalSep: false,
      nvsModel: "nvs-m-v1",
    },
    audioSource || {},
    overrides || {}
  );
}

/**
 * 构造云端 ASR 请求载荷（供 Native WinHTTP 执行）
 */
export function buildCloudAsrRequest({
  endpoint,
  audioSource,
  proxy,
  responseFormatOverride = "",
}) {
  const ep = endpoint || {};
  const protocol = CLOUD_ASR_PROTOCOLS.includes(ep.protocol) ? ep.protocol : "openai-audio";
  const defaults = CLOUD_ASR_DEFAULTS[protocol];
  const baseUrl = String(ep.baseUrl || defaults.baseUrl).trim();
  const model = String(ep.model || defaults.model).trim();
  const apiKey = String(ep.apiKey || "").trim();
  const language = String(ep.language || "").trim();
  const hasExplicitLang = Boolean(language && language.toLowerCase() !== "auto");
  const prompt = String(ep.prompt || "").trim();

  const headers = { Accept: "application/json" };
  let url = "";
  let audioSpec = null;

  if (protocol === "deepgram") {
    if (apiKey) headers.Authorization = `Token ${apiKey}`;
    const q = {
      model,
      smart_format: "true",
      utterances: "true",
      punctuate: "true",
    };
    if (hasExplicitLang) q.language = language;
    else q.detect_language = "true";
    url = normalizeCloudAsrUrl("deepgram", baseUrl, q);
    audioSpec = buildAudioPayload(audioSource, {
      bodyMode: "binary",
      contentType: "audio/mpeg",
    });
  } else if (protocol === "elevenlabs") {
    if (apiKey) headers["xi-api-key"] = apiKey;
    url = normalizeCloudAsrUrl("elevenlabs", baseUrl);
    const formFields = [
      { name: "model_id", value: model },
      { name: "tag_audio_events", value: "false" },
    ];
    if (hasExplicitLang) {
      formFields.push({ name: "language_code", value: language });
    }
    audioSpec = buildAudioPayload(audioSource, {
      bodyMode: "multipart",
      fileFieldName: "file",
      fileName: "audio.mp3",
      contentType: "audio/mpeg",
      formFields,
    });
  } else {
    // openai-audio
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    url = normalizeCloudAsrUrl("openai-audio", baseUrl);
    const fmt = responseFormatOverride || "verbose_json";
    const formFields = [
      { name: "model", value: model },
      { name: "response_format", value: fmt },
    ];
    if (hasExplicitLang) {
      formFields.push({ name: "language", value: language });
    }
    if (prompt) {
      formFields.push({ name: "prompt", value: prompt });
    }
    audioSpec = buildAudioPayload(audioSource, {
      bodyMode: "multipart",
      fileFieldName: "file",
      fileName: "audio.mp3",
      contentType: "audio/mpeg",
      formFields,
    });
  }

  return {
    method: "POST",
    url,
    headers,
    body: "",
    proxy: proxy || { mode: "system", url: "" },
    timeoutMs: { connect: 15000, send: 60000, receive: 180000 },
    audioSource: audioSpec,
  };
}

function groupElevenLabsWords(words) {
  const segments = [];
  let curTokens = [];
  let segStartMs = 0;
  let segEndMs = 0;
  let prevEndSec = -1;

  const flush = () => {
    const text = curTokens.join("").replace(/\s+/g, " ").trim();
    if (text) {
      segments.push({ startMs: segStartMs, endMs: Math.max(segStartMs, segEndMs), text });
    }
    curTokens = [];
    segStartMs = 0;
    segEndMs = 0;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w || typeof w !== "object") continue;
    if (w.type && w.type !== "word" && w.type !== "spacing") continue;
    const text = String(w.text || "");
    if (!text) continue;
    const sSec = Number(w.start);
    const eSec = Number(w.end);
    const hasTimes = Number.isFinite(sSec) && sSec >= 0;

    if (
      curTokens.length > 0 &&
      hasTimes &&
      prevEndSec >= 0 &&
      sSec - prevEndSec >= 0.65
    ) {
      flush();
    }

    if (curTokens.length === 0 && hasTimes) {
      segStartMs = Math.round(sSec * 1000);
    }
    curTokens.push(text);
    if (Number.isFinite(eSec) && eSec >= 0) {
      segEndMs = Math.round(eSec * 1000);
      prevEndSec = eSec;
    } else if (hasTimes) {
      segEndMs = Math.round(sSec * 1000);
      prevEndSec = sSec;
    }

    if (/[。！？!?；;]\s*$/.test(text)) {
      flush();
    }
  }
  flush();
  return segments;
}

/**
 * 解析 3 种云端 ASR 协议的响应文本为标准化歌词行与粗时间戳 LRC
 */
export function parseCloudAsrResponse(protocol, bodyText) {
  const raw = String(bodyText || "").trim();
  if (!raw) {
    return { lines: [], plainLines: [], roughLrc: "", rawText: "" };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // 兼容部分 OpenAI 兼容服务端返回纯文本
    const split = splitAsrLines([{ startMs: 0, endMs: 0, text: raw }]);
    return {
      lines: split,
      plainLines: split.map((l) => l.text),
      roughLrc: formatRoughLrc(split),
      rawText: raw,
    };
  }

  const rawSegments = [];

  if (protocol === "deepgram") {
    const utterances = parsed?.results?.utterances;
    if (Array.isArray(utterances) && utterances.length > 0) {
      for (let i = 0; i < utterances.length; i++) {
        const u = utterances[i];
        const text = String(u?.transcript || "").trim();
        if (!text) continue;
        rawSegments.push({
          startMs: Math.max(0, Math.round((Number(u.start) || 0) * 1000)),
          endMs: Math.max(0, Math.round((Number(u.end) || 0) * 1000)),
          text,
        });
      }
    }
    if (rawSegments.length === 0) {
      const alt = parsed?.results?.channels?.[0]?.alternatives?.[0];
      const paragraphs = alt?.paragraphs?.paragraphs;
      if (Array.isArray(paragraphs)) {
        for (let i = 0; i < paragraphs.length; i++) {
          const sents = paragraphs[i]?.sentences;
          if (!Array.isArray(sents)) continue;
          for (let j = 0; j < sents.length; j++) {
            const s = sents[j];
            const text = String(s?.text || "").trim();
            if (!text) continue;
            rawSegments.push({
              startMs: Math.max(0, Math.round((Number(s.start) || 0) * 1000)),
              endMs: Math.max(0, Math.round((Number(s.end) || 0) * 1000)),
              text,
            });
          }
        }
      }
      if (rawSegments.length === 0 && alt?.transcript) {
        rawSegments.push({ startMs: 0, endMs: 0, text: String(alt.transcript).trim() });
      }
    }
  } else if (protocol === "elevenlabs") {
    if (Array.isArray(parsed?.words) && parsed.words.length > 0) {
      const grouped = groupElevenLabsWords(parsed.words);
      for (let i = 0; i < grouped.length; i++) {
        rawSegments.push(grouped[i]);
      }
    }
    if (rawSegments.length === 0 && parsed?.text) {
      rawSegments.push({ startMs: 0, endMs: 0, text: String(parsed.text).trim() });
    }
  } else {
    // openai-audio
    if (Array.isArray(parsed?.segments) && parsed.segments.length > 0) {
      for (let i = 0; i < parsed.segments.length; i++) {
        const seg = parsed.segments[i];
        const text = String(seg?.text || "").trim();
        if (!text) continue;
        rawSegments.push({
          startMs: Math.max(0, Math.round((Number(seg.start) || 0) * 1000)),
          endMs: Math.max(0, Math.round((Number(seg.end) || 0) * 1000)),
          text,
        });
      }
    } else if (typeof parsed?.text === "string" && parsed.text.trim()) {
      rawSegments.push({ startMs: 0, endMs: 0, text: parsed.text.trim() });
    }
  }

  const lines = splitAsrLines(rawSegments);
  return {
    lines,
    plainLines: lines.map((l) => l.text),
    roughLrc: formatRoughLrc(lines),
    rawText: lines.map((l) => l.text).join("\n"),
  };
}

function sleepWithSignal(ms, signal) {
  if (signal && signal.aborted) {
    return Promise.reject(createLlmError({ message: "请求已取消", isCancelled: true }));
  }
  return new Promise((resolve, reject) => {
    let timer = 0;
    const onAbort = () => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(createLlmError({ message: "请求已取消", isCancelled: true }));
    };
    timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function executeRawHttp({ reqPayload, signal, nativeBridge, transport, onProgress }) {
  const activeTransport = transport || createNativeTransport(nativeBridge);
  if (signal && signal.aborted) {
    throw createLlmError({ message: "请求已取消", isCancelled: true });
  }

  const startRes = await activeTransport.httpStart(reqPayload);
  if (!startRes || !startRes.ok || !(startRes.reqId > 0)) {
    throw createLlmError({
      status: 0,
      errorCode: (startRes && startRes.errorCode) || "HTTP_START_FAILED",
      message: (startRes && startRes.error) || "启动云端 ASR 请求失败",
    });
  }

  const reqId = startRes.reqId;
  let cancelledByClient = false;
  const triggerCancel = () => {
    if (cancelledByClient) return;
    cancelledByClient = true;
    try {
      Promise.resolve(activeTransport.httpCancel(reqId)).catch(() => {});
    } catch {}
  };

  if (signal) {
    if (signal.aborted) {
      triggerCancel();
      throw createLlmError({ message: "请求已取消", isCancelled: true });
    }
    signal.addEventListener("abort", triggerCancel, { once: true });
  }

  let body = "";
  let lastStatus = 0;
  let lastAudioInfo = null;
  let pollDelay = 30;

  try {
    while (true) {
      if (signal && signal.aborted) {
        triggerCancel();
        throw createLlmError({ message: "请求已取消", isCancelled: true });
      }
      const poll = await activeTransport.httpPoll(reqId);
      if (!poll) {
        throw createLlmError({ status: lastStatus, errorCode: "POLL_EMPTY", message: "轮询云端 ASR 响应失败" });
      }
      if (typeof poll.status === "number" && poll.status > 0) lastStatus = poll.status;
      if (poll.audioInfo) lastAudioInfo = poll.audioInfo;

      const state = String(poll.state || "");
      if (typeof onProgress === "function") {
        onProgress({ state, status: lastStatus, audioInfo: lastAudioInfo });
      }

      if (Array.isArray(poll.chunks) && poll.chunks.length > 0) {
        for (let i = 0; i < poll.chunks.length; i++) {
          if (typeof poll.chunks[i] === "string") body += poll.chunks[i];
        }
        pollDelay = 25;
      } else {
        pollDelay = Math.min(80, pollDelay + 10);
      }

      if (state === "cancelled") {
        throw createLlmError({ status: lastStatus, isCancelled: true, message: "请求已取消" });
      }
      if (state === "error") {
        const msg = extractErrorMessage(body, poll.error || `HTTP ${lastStatus || "网络"} 错误`);
        throw createLlmError({
          status: lastStatus,
          errorCode: poll.errorCode || "HTTP_ERROR",
          bodyText: body,
          message: msg,
        });
      }
      if (state === "done") {
        if (lastStatus >= 400 || lastStatus === 0) {
          const msg = extractErrorMessage(body, `云端 ASR 接口返回 HTTP ${lastStatus}`);
          throw createLlmError({
            status: lastStatus,
            errorCode: `HTTP_${lastStatus}`,
            bodyText: body,
            message: msg,
          });
        }
        return { body, status: lastStatus, audioInfo: lastAudioInfo };
      }

      await sleepWithSignal(pollDelay, signal);
    }
  } finally {
    if (signal) signal.removeEventListener("abort", triggerCancel);
  }
}

/**
 * 执行云端 ASR 音频转写（OpenAI 兼容在 verbose_json 被拒时自动降级为 json 重试）
 */
export async function transcribeCloudAsr({
  endpoint,
  audioSource,
  proxy,
  signal,
  nativeBridge,
  transport,
  onProgress,
}) {
  const protocol = CLOUD_ASR_PROTOCOLS.includes(endpoint?.protocol)
    ? endpoint.protocol
    : "openai-audio";

  const firstPayload = buildCloudAsrRequest({ endpoint, audioSource, proxy });
  try {
    const res = await executeRawHttp({
      reqPayload: firstPayload,
      signal,
      nativeBridge,
      transport,
      onProgress,
    });
    return Object.assign(
      { protocol, status: res.status, audioInfo: res.audioInfo },
      parseCloudAsrResponse(protocol, res.body)
    );
  } catch (err) {
    // OpenAI 兼容协议：部分模型（如 gpt-4o-transcribe）不支持 verbose_json，自动降级为 json 重试
    if (
      protocol === "openai-audio" &&
      !err?.isCancelled &&
      (err?.status === 400 || err?.status === 422) &&
      /response_format|verbose_json|unsupported|invalid/i.test(
        `${err.message || ""} ${err.bodyText || ""}`
      )
    ) {
      const fallbackPayload = buildCloudAsrRequest({
        endpoint,
        audioSource,
        proxy,
        responseFormatOverride: "json",
      });
      const res = await executeRawHttp({
        reqPayload: fallbackPayload,
        signal,
        nativeBridge,
        transport,
        onProgress,
      });
      return Object.assign(
        { protocol, status: res.status, audioInfo: res.audioInfo },
        parseCloudAsrResponse(protocol, res.body)
      );
    }
    throw err;
  }
}
