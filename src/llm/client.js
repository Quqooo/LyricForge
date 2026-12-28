// Native WinHTTP 流式 HTTP 客户端、SSE 行缓冲与错误分类

import { getProtocol } from "./protocols/index.js";

const AUDIO_UNSUPPORTED_RE =
  /input_audio|inlineData|audio.*not\s+support|unsupported.*(media|mime|modal|audio|content\s*type)|multimodal|does\s+not\s+support\s+audio|unknown\s+variant.*input_audio|invalid.*content.*type/i;

const THINKING_UNSUPPORTED_RE =
  /reasoning_effort|thinkingConfig|thinking_budget|thinking_level|budget_tokens|(?:unknown|unrecognized|unsupported|unexpected|extra|invalid).*(?:reasoning|thinking)|(?:reasoning|thinking).*(?:not\s+support|unsupported|unrecognized|unknown|invalid|cannot\s+be\s+disabled)/i;

const MAX_RAW_BODY_BYTES = 8 * 1024 * 1024;

/**
 * 构造统一的 LLM 请求错误对象
 * @param {object} info
 * @returns {Error}
 */
export function createLlmError(info) {
  const err = new Error(info && info.message ? String(info.message) : "LLM 请求失败");
  err.name = info && info.isCancelled ? "AbortError" : "LlmRequestError";
  err.status = info && typeof info.status === "number" ? info.status : 0;
  err.errorCode = info && info.errorCode ? String(info.errorCode) : "";
  err.bodyText = info && info.bodyText ? String(info.bodyText) : "";
  err.audioUnsupported = Boolean(info && info.audioUnsupported);
  err.isCancelled = Boolean(info && info.isCancelled);
  return err;
}

/**
 * 从响应文本或 JSON 中提取可读错误消息
 * @param {string} bodyText
 * @param {string} [fallback=""]
 * @returns {string}
 */
export function extractErrorMessage(bodyText, fallback = "") {
  const raw = typeof bodyText === "string" ? bodyText.trim() : "";
  if (!raw) return fallback;

  try {
    let parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      parsed = parsed[0];
    }
    if (parsed && typeof parsed === "object") {
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        return parsed.error.trim();
      }
      if (parsed.error && typeof parsed.error === "object") {
        const nested =
          parsed.error.message ||
          parsed.error.detail ||
          parsed.error.reason ||
          parsed.error.status ||
          parsed.error.type;
        if (typeof nested === "string" && nested.trim()) {
          return nested.trim();
        }
      }
      const top = parsed.message || parsed.detail || parsed.msg || parsed.reason;
      if (typeof top === "string" && top.trim()) {
        return top.trim();
      }
    }
  } catch {
    // 非 JSON 文本直接按纯文本兜底截取
  }

  const plain = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!plain) return fallback;
  return plain.length > 300 ? `${plain.slice(0, 300)}...` : plain;
}

/**
 * 判断错误是否为模型/接口不支持音频输入
 * @param {number} status
 * @param {string} bodyText
 * @returns {boolean}
 */
export function isAudioUnsupportedError(status, bodyText) {
  if (status !== 400 && status !== 404 && status !== 415 && status !== 422) {
    return false;
  }
  const raw = typeof bodyText === "string" ? bodyText : "";
  const extracted = extractErrorMessage(raw, raw);
  return AUDIO_UNSUPPORTED_RE.test(extracted) || AUDIO_UNSUPPORTED_RE.test(raw);
}

/**
 * 判断错误是否为模型/接口不支持显式思考等级参数
 * @param {number} status
 * @param {string} bodyText
 * @returns {boolean}
 */
export function isThinkingUnsupportedError(status, bodyText) {
  if (status !== 400 && status !== 422) {
    return false;
  }
  const raw = typeof bodyText === "string" ? bodyText : "";
  const extracted = extractErrorMessage(raw, raw);
  return THINKING_UNSUPPORTED_RE.test(extracted) || THINKING_UNSUPPORTED_RE.test(raw);
}

/**
 * 创建基于 nativeBridge 的默认 WinHTTP 传输实现
 * @param {object} nativeBridge
 * @returns {{ httpStart: Function, httpPoll: Function, httpCancel: Function }}
 */
export function createNativeTransport(nativeBridge) {
  if (!nativeBridge || typeof nativeBridge.nativeCallJson !== "function") {
    throw new Error("缺少有效的 nativeBridge.nativeCallJson 实例");
  }
  return {
    async httpStart(reqPayload) {
      return nativeBridge.nativeCallJson("lyricforge.http_start", [JSON.stringify(reqPayload)]);
    },
    async httpPoll(reqId) {
      return nativeBridge.nativeCallJson("lyricforge.http_poll", [reqId]);
    },
    async httpCancel(reqId) {
      return nativeBridge.nativeCallJson("lyricforge.http_cancel", [reqId]);
    },
  };
}

/**
 * 可取消的延时等待
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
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
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

/**
 * 检查单行 SSE data 是否可独立构成完整 JSON 或 [DONE]
 * 用于兼容部分缺失空行分隔的非标 SSE 服务
 * @param {string} line
 * @returns {boolean}
 */
function isStandaloneSseData(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed === "[DONE]") return true;
  if (trimmed.charAt(0) !== "{" && trimmed.charAt(0) !== "[") return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

/**
 * 底层 WinHTTP 流式轮询与 SSE 解析执行器
 * @param {object} options
 * @returns {Promise<{ text: string, status: number, audioInfo: object|null }>}
 */
export async function streamHttpRequest({
  reqPayload,
  protocol,
  signal,
  nativeBridge,
  transport,
  onTextDelta,
  onProgress,
  minPollMs = 25,
  maxPollMs = 60,
}) {
  const activeTransport = transport || createNativeTransport(nativeBridge);

  if (signal && signal.aborted) {
    throw createLlmError({ message: "请求已取消", isCancelled: true });
  }

  const startRes = await activeTransport.httpStart(reqPayload);
  if (!startRes || !startRes.ok || !(startRes.reqId > 0)) {
    throw createLlmError({
      status: 0,
      errorCode: (startRes && startRes.errorCode) || "HTTP_START_FAILED",
      message: (startRes && startRes.error) || "启动原生 HTTP 请求失败",
    });
  }

  const reqId = startRes.reqId;
  let cancelledByClient = false;
  const triggerCancel = () => {
    if (cancelledByClient) return;
    cancelledByClient = true;
    try {
      Promise.resolve(activeTransport.httpCancel(reqId)).catch(() => {});
    } catch {
      // 忽略取消时的同步异常
    }
  };

  if (signal) {
    if (signal.aborted) {
      triggerCancel();
      throw createLlmError({ message: "请求已取消", isCancelled: true });
    }
    signal.addEventListener("abort", triggerCancel, { once: true });
  }

  let pollDelay = Math.max(10, minPollMs);
  const pollMax = Math.max(pollDelay, maxPollMs);

  let lastStatus = 0;
  let lastAudioInfo = null;
  let rawBody = "";
  let sseBuffer = "";
  let trailingCr = false;
  let currentEvent = "";
  let dataLines = [];
  let sawSseData = false;
  let totalEmittedText = "";
  let streamErrorMsg = "";
  let sseStreamDone = false;

  const dispatchSseEvent = () => {
    if (dataLines.length === 0) {
      currentEvent = "";
      return;
    }
    const dataStr = dataLines.join("\n");
    const evName = currentEvent;
    currentEvent = "";
    dataLines = [];

    const parsed = protocol.parseSseEvent({ event: evName, data: dataStr });
    if (!parsed) return;
    if (parsed.error) {
      streamErrorMsg = parsed.error;
    }
    if (typeof parsed.text === "string" && parsed.text.length > 0) {
      totalEmittedText += parsed.text;
      if (typeof onTextDelta === "function") {
        onTextDelta(parsed.text);
      }
    }
    if (parsed.done) {
      sseStreamDone = true;
    }
  };

  const processSseLine = (line) => {
    if (line === "") {
      dispatchSseEvent();
      return;
    }
    if (line.charAt(0) === ":") {
      return;
    }
    if (line.indexOf("event:") === 0) {
      currentEvent = line.slice(6).trim();
      return;
    }
    if (line.indexOf("data:") === 0) {
      sawSseData = true;
      const content = line.charAt(5) === " " ? line.slice(6) : line.slice(5);
      if (dataLines.length === 1 && !currentEvent && isStandaloneSseData(dataLines[0])) {
        dispatchSseEvent();
      }
      dataLines.push(content);
    }
  };

  const feedChunk = (chunk) => {
    if (typeof chunk !== "string" || chunk.length === 0) return;

    if (rawBody.length < MAX_RAW_BODY_BYTES) {
      const remain = MAX_RAW_BODY_BYTES - rawBody.length;
      rawBody += chunk.length > remain ? chunk.slice(0, remain) : chunk;
    }

    let text = chunk;
    if (trailingCr) {
      trailingCr = false;
      if (text.charAt(0) !== "\n") {
        text = `\n${text}`;
      }
    }
    if (text.length > 0 && text.charAt(text.length - 1) === "\r") {
      trailingCr = true;
      text = text.slice(0, -1);
    }
    const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    sseBuffer += normalized;

    let idx = sseBuffer.indexOf("\n");
    while (idx >= 0) {
      const line = sseBuffer.slice(0, idx);
      sseBuffer = sseBuffer.slice(idx + 1);
      processSseLine(line);
      idx = sseBuffer.indexOf("\n");
    }
  };

  const flushSseTail = () => {
    if (trailingCr) {
      trailingCr = false;
      processSseLine(sseBuffer);
      sseBuffer = "";
    }
    if (sseBuffer.length > 0) {
      processSseLine(sseBuffer);
      sseBuffer = "";
    }
    dispatchSseEvent();
  };

  try {
    while (true) {
      if (signal && signal.aborted) {
        triggerCancel();
        throw createLlmError({ message: "请求已取消", isCancelled: true });
      }

      const pollRes = await activeTransport.httpPoll(reqId);
      if (signal && signal.aborted) {
        triggerCancel();
        throw createLlmError({ message: "请求已取消", isCancelled: true });
      }

      if (!pollRes || typeof pollRes !== "object") {
        throw createLlmError({
          status: lastStatus,
          errorCode: "POLL_INVALID_RESPONSE",
          message: "HTTP 轮询返回无效结果",
        });
      }

      if (typeof pollRes.status === "number" && pollRes.status > 0) {
        lastStatus = pollRes.status;
      }
      if (pollRes.audioInfo) {
        lastAudioInfo = pollRes.audioInfo;
      }

      if (typeof onProgress === "function") {
        onProgress({
          state: pollRes.state || "streaming",
          status: lastStatus,
          audioInfo: lastAudioInfo,
        });
      }

      const chunks = Array.isArray(pollRes.chunks) ? pollRes.chunks : [];
      let hadNewData = false;
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        if (typeof chunk === "string" && chunk.length > 0) {
          hadNewData = true;
          feedChunk(chunk);
        }
      }

      if (pollRes.state === "cancelled") {
        throw createLlmError({
          status: lastStatus,
          errorCode: pollRes.errorCode || "CANCELLED",
          message: pollRes.error || "请求已取消",
          isCancelled: true,
        });
      }

      if (pollRes.state === "error") {
        const errCode = pollRes.errorCode || "HTTP_ERROR";
        const errMsg = pollRes.error || extractErrorMessage(rawBody, "网络请求失败");
        throw createLlmError({
          status: lastStatus,
          errorCode: errCode,
          bodyText: rawBody,
          message: errMsg,
          audioUnsupported: isAudioUnsupportedError(lastStatus, rawBody || errMsg),
        });
      }

      if (pollRes.state === "done") {
        flushSseTail();

        if (lastStatus >= 400) {
          const errMsg = extractErrorMessage(rawBody, `HTTP ${lastStatus}`);
          throw createLlmError({
            status: lastStatus,
            errorCode: `HTTP_${lastStatus}`,
            bodyText: rawBody,
            message: errMsg,
            audioUnsupported: isAudioUnsupportedError(lastStatus, rawBody),
          });
        }

        if (streamErrorMsg) {
          const effectiveStatus = lastStatus || 400;
          throw createLlmError({
            status: effectiveStatus,
            errorCode: "STREAM_ERROR",
            bodyText: rawBody,
            message: streamErrorMsg,
            audioUnsupported: isAudioUnsupportedError(effectiveStatus, `${streamErrorMsg}\n${rawBody}`),
          });
        }

        // 非流式 JSON 响应兜底
        if (!sawSseData && rawBody.trim().length > 0) {
          let nonStreamJson = null;
          try {
            nonStreamJson = JSON.parse(rawBody.trim());
          } catch {
            nonStreamJson = null;
          }
          if (nonStreamJson !== null && typeof protocol.parseNonStreamResponse === "function") {
            const parsed = protocol.parseNonStreamResponse(nonStreamJson);
            if (parsed && parsed.error) {
              const effectiveStatus = lastStatus || 400;
              throw createLlmError({
                status: effectiveStatus,
                errorCode: "NON_STREAM_ERROR",
                bodyText: rawBody,
                message: parsed.error,
                audioUnsupported: isAudioUnsupportedError(effectiveStatus, `${parsed.error}\n${rawBody}`),
              });
            }
            if (parsed && typeof parsed.text === "string" && parsed.text.length > 0) {
              totalEmittedText += parsed.text;
              if (typeof onTextDelta === "function") {
                onTextDelta(parsed.text);
              }
            }
          }
        }

        return {
          text: totalEmittedText,
          status: lastStatus || 200,
          audioInfo: lastAudioInfo,
          sseStreamDone,
        };
      }

      if (hadNewData) {
        pollDelay = Math.max(10, minPollMs);
      } else {
        pollDelay = Math.min(pollMax, pollDelay + 7);
      }

      await sleepWithSignal(pollDelay, signal);
    }
  } finally {
    if (signal) {
      signal.removeEventListener("abort", triggerCancel);
    }
  }
}

/**
 * 发起标准化 LLM 流式请求（自动完成协议构建、代理装配与 WinHTTP 轮询）
 * @param {object} options
 * @returns {Promise<{ text: string, status: number, audioInfo: object|null }>}
 */
export async function streamLlmRequest({
  endpoint,
  systemPrompt = "",
  userPrompt = "",
  withAudio = false,
  audioSource = null,
  proxy = { mode: "system", url: "" },
  timeoutMs = { connect: 15000, send: 30000, receive: 120000 },
  maxTokens = 0,
  signal,
  nativeBridge,
  transport,
  onTextDelta,
  onProgress,
  minPollMs = 25,
  maxPollMs = 60,
}) {
  if (!endpoint || !endpoint.baseUrl || !endpoint.model) {
    throw createLlmError({
      errorCode: "ENDPOINT_NOT_READY",
      message: "LLM 端点配置不完整（缺少 Base URL 或模型名）",
    });
  }

  const protocol = getProtocol(endpoint.protocol || "openai-chat");
  const normalizedThinking = String(endpoint.thinkingLevel || "off").trim().toLowerCase();

  const buildPayload = (omitThinking) => {
    const built = protocol.buildRequest({
      endpoint,
      systemPrompt,
      userPrompt,
      withAudio: Boolean(withAudio),
      stream: true,
      maxTokens,
      omitThinking,
    });

    if (!built || !built.url) {
      throw createLlmError({
        errorCode: "INVALID_URL",
        message: "无法构造有效的 LLM 请求 URL",
      });
    }

    return {
      method: built.method || "POST",
      url: built.url,
      headers: built.headers || {},
      body: built.body || "",
      proxy: proxy && typeof proxy === "object"
        ? { mode: proxy.mode || "system", url: proxy.url || "" }
        : { mode: "system", url: "" },
      timeoutMs: timeoutMs && typeof timeoutMs === "object"
        ? {
            connect: typeof timeoutMs.connect === "number" ? timeoutMs.connect : 15000,
            send: typeof timeoutMs.send === "number" ? timeoutMs.send : 30000,
            receive: typeof timeoutMs.receive === "number" ? timeoutMs.receive : 120000,
          }
        : { connect: 15000, send: 30000, receive: 120000 },
      audioSource: withAudio && audioSource ? audioSource : null,
    };
  };

  try {
    return await streamHttpRequest({
      reqPayload: buildPayload(false),
      protocol,
      signal,
      nativeBridge,
      transport,
      onTextDelta,
      onProgress,
      minPollMs,
      maxPollMs,
    });
  } catch (err) {
    // 默认「关闭」档位会显式传递关闭思考参数；若旧模型或严格网关拒绝该字段，自动回退为不传参数重试一次
    if (
      normalizedThinking === "off" &&
      err &&
      !err.isCancelled &&
      !err.audioUnsupported &&
      isThinkingUnsupportedError(err.status, `${err.message || ""}\n${err.bodyText || ""}`)
    ) {
      return streamHttpRequest({
        reqPayload: buildPayload(true),
        protocol,
        signal,
        nativeBridge,
        transport,
        onTextDelta,
        onProgress,
        minPollMs,
        maxPollMs,
      });
    }
    throw err;
  }
}
