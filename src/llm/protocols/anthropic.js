// Anthropic Messages API 协议适配器（/v1/messages）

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
    return json.error.message || json.error.type || JSON.stringify(json.error);
  }
  return json.message || "";
}

/**
 * 规范化 Anthropic Messages API 请求 URL
 * @param {string} baseUrl
 * @returns {string}
 */
export function normalizeUrl(baseUrl) {
  const trimmed = trimTrailingSlash(baseUrl);
  if (!trimmed) return "";
  if (/\/messages$/i.test(trimmed)) {
    return trimmed;
  }
  if (/\/v1$/i.test(trimmed)) {
    return `${trimmed}/messages`;
  }
  return `${trimmed}/v1/messages`;
}

/**
 * 构造 Anthropic Messages API 请求体与请求头
 * @param {object} params
 * @returns {{ method: string, url: string, headers: object, body: string }}
 */
export function buildRequest({
  endpoint,
  systemPrompt = "",
  userPrompt = "",
  withAudio = false,
  stream = true,
  maxTokens = 4096,
}) {
  const url = normalizeUrl(endpoint && endpoint.baseUrl);
  const headers = {
    "Content-Type": "application/json",
    "anthropic-version": "2023-06-01",
  };
  const apiKey = endpoint && endpoint.apiKey ? String(endpoint.apiKey).trim() : "";
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }

  let content;
  if (withAudio) {
    content = [
      { type: "text", text: String(userPrompt) },
      {
        type: "input_audio",
        source: {
          type: "base64",
          media_type: "audio/mp3",
          data: "{{AUDIO_BASE64}}",
        },
      },
    ];
  } else {
    content = String(userPrompt);
  }

  const payload = {
    model: endpoint && endpoint.model ? String(endpoint.model).trim() : "",
    max_tokens: typeof maxTokens === "number" && maxTokens > 0 ? maxTokens : 4096,
    messages: [
      { role: "user", content },
    ],
    stream: Boolean(stream),
  };

  if (systemPrompt) {
    payload.system = String(systemPrompt);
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
export function parseSseEvent({ event = "", data }) {
  const raw = typeof data === "string" ? data.trim() : "";
  if (!raw) return { text: "", done: false };
  if (raw === "[DONE]") return { text: "", done: true };

  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    return { text: "", done: false };
  }

  const evType = String(event || (json && json.type) || "");
  if (evType === "error" || (json && json.error)) {
    return {
      text: "",
      done: true,
      error: extractJsonError(json) || "Anthropic 流式返回错误",
    };
  }

  if (evType === "content_block_delta" && json && json.delta && json.delta.type === "text_delta") {
    const text = typeof json.delta.text === "string" ? json.delta.text : "";
    return { text, done: false };
  }

  if (evType === "message_stop") {
    return { text: "", done: true };
  }

  return { text: "", done: false };
}

/**
 * 非流式 JSON 响应兜底解析
 * @param {any} json
 * @returns {{ text: string, error?: string }}
 */
export function parseNonStreamResponse(json) {
  if (!json || typeof json !== "object") {
    return { text: "" };
  }
  if (json.error) {
    return { text: "", error: extractJsonError(json) || "Anthropic 接口返回错误" };
  }
  const content = Array.isArray(json.content) ? json.content : [];
  let text = "";
  for (let i = 0; i < content.length; i++) {
    const part = content[i];
    if (part && part.type === "text" && typeof part.text === "string") {
      text += part.text;
    }
  }
  return { text };
}

export default {
  id: "anthropic",
  label: "Anthropic",
  normalizeUrl,
  buildRequest,
  parseSseEvent,
  parseNonStreamResponse,
};
