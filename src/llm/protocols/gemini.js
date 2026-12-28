// Google Gemini streamGenerateContent 协议适配器

/**
 * 去除 URL 末尾多余斜杠
 * @param {string} url
 * @returns {string}
 */
function trimTrailingSlash(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

/**
 * 从响应 JSON 中提取错误信息
 * @param {any} json
 * @returns {string}
 */
function extractJsonError(json) {
  if (!json || typeof json !== "object") return "";
  if (typeof json.error === "string") return json.error;
  if (json.error && typeof json.error === "object") {
    return json.error.message || json.error.status || JSON.stringify(json.error);
  }
  return json.message || "";
}

/**
 * 从 Gemini candidates 提取非 thought 文本
 * @param {any} json
 * @returns {string}
 */
function extractGeminiCandidateText(json) {
  const candidates = Array.isArray(json && json.candidates) ? json.candidates : [];
  if (candidates.length === 0) return "";
  const content = candidates[0] && candidates[0].content;
  const parts = Array.isArray(content && content.parts) ? content.parts : [];
  let text = "";
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part || part.thought) continue;
    if (typeof part.text === "string") {
      text += part.text;
    }
  }
  return text;
}

/**
 * 规范化 Gemini streamGenerateContent URL
 * @param {string} baseUrl
 * @param {string} model
 * @returns {string}
 */
export function normalizeUrl(baseUrl, model) {
  const trimmed = trimTrailingSlash(baseUrl);
  if (!trimmed) return "";
  if (/:streamGenerateContent/i.test(trimmed)) {
    return trimmed.indexOf("alt=sse") >= 0
      ? trimmed
      : `${trimmed}${trimmed.indexOf("?") >= 0 ? "&" : "?"}alt=sse`;
  }
  const hasV1Beta = /\/v1beta(?:$|\/)/i.test(trimmed);
  const base = hasV1Beta ? trimmed : `${trimmed}/v1beta`;
  const encodedModel = encodeURIComponent(String(model || "").trim());
  return `${base}/models/${encodedModel}:streamGenerateContent?alt=sse`;
}

const VALID_THINKING_LEVELS = new Set(["off", "low", "medium", "high", "auto"]);

function resolveThinkingLevel(endpoint, omitThinking) {
  if (omitThinking) return "auto";
  const raw = String(endpoint && endpoint.thinkingLevel ? endpoint.thinkingLevel : "off")
    .trim()
    .toLowerCase();
  return VALID_THINKING_LEVELS.has(raw) ? raw : "off";
}

function buildGeminiThinkingConfig(model, thinkingLevel) {
  if (thinkingLevel === "auto") return null;
  if (/gemini-3/i.test(model)) {
    const levelMap = {
      off: "minimal",
      low: "low",
      medium: "medium",
      high: "high",
    };
    return { thinkingLevel: levelMap[thinkingLevel] || "minimal" };
  }
  const budgetMap = {
    off: 0,
    low: 1024,
    medium: 8192,
    high: 24576,
  };
  return { thinkingBudget: budgetMap[thinkingLevel] ?? 0 };
}

/**
 * 构造 Gemini 请求体与请求头
 * @param {object} params
 * @returns {{ method: string, url: string, headers: object, body: string }}
 */
export function buildRequest({
  endpoint,
  systemPrompt = "",
  userPrompt = "",
  withAudio = false,
  maxTokens = 0,
  omitThinking = false,
}) {
  const model = endpoint && endpoint.model ? String(endpoint.model).trim() : "";
  const url = normalizeUrl(endpoint && endpoint.baseUrl, model);
  const headers = {
    "Content-Type": "application/json",
  };
  const apiKey = endpoint && endpoint.apiKey ? String(endpoint.apiKey).trim() : "";
  if (apiKey) {
    headers["x-goog-api-key"] = apiKey;
  }

  const parts = [{ text: String(userPrompt) }];
  if (withAudio) {
    parts.push({
      inlineData: {
        mimeType: "audio/mp3",
        data: "{{AUDIO_BASE64}}",
      },
    });
  }

  const payload = {
    contents: [
      {
        role: "user",
        parts,
      },
    ],
  };

  if (systemPrompt) {
    payload.systemInstruction = {
      parts: [{ text: String(systemPrompt) }],
    };
  }

  const generationConfig = {};
  if (typeof maxTokens === "number" && maxTokens > 0) {
    generationConfig.maxOutputTokens = maxTokens;
  }

  const thinkingLevel = resolveThinkingLevel(endpoint, omitThinking);
  const thinkingConfig = buildGeminiThinkingConfig(model, thinkingLevel);
  if (thinkingConfig) {
    generationConfig.thinkingConfig = thinkingConfig;
  }

  if (Object.keys(generationConfig).length > 0) {
    payload.generationConfig = generationConfig;
  }

  return {
    method: "POST",
    url,
    headers,
    body: JSON.stringify(payload),
  };
}

/**
 * 解析单个 SSE 事件负载
 * @param {{ event?: string, data: string }} evt
 * @returns {{ text: string, done: boolean, error?: string }}
 */
export function parseSseEvent({ data }) {
  const raw = typeof data === "string" ? data.trim() : "";
  if (!raw) return { text: "", done: false };
  if (raw === "[DONE]") return { text: "", done: true };

  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    return { text: "", done: false };
  }

  if (json && json.error) {
    return {
      text: "",
      done: true,
      error: extractJsonError(json) || "Gemini 流式返回错误",
    };
  }

  if (json && json.promptFeedback && json.promptFeedback.blockReason && !json.candidates) {
    return {
      text: "",
      done: true,
      error: `Gemini 请求被拦截: ${json.promptFeedback.blockReason}`,
    };
  }

  return {
    text: extractGeminiCandidateText(json),
    done: false,
  };
}

/**
 * 非流式 JSON 响应兜底解析（兼容单对象或 JSON 数组）
 * @param {any} json
 * @returns {{ text: string, error?: string }}
 */
export function parseNonStreamResponse(json) {
  if (!json) return { text: "" };
  const list = Array.isArray(json) ? json : [json];
  let text = "";
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    if (item.error) {
      return { text: "", error: extractJsonError(item) || "Gemini 接口返回错误" };
    }
    text += extractGeminiCandidateText(item);
  }
  return { text };
}

export default {
  id: "gemini",
  label: "Google Gemini",
  normalizeUrl,
  buildRequest,
  parseSseEvent,
  parseNonStreamResponse,
};
