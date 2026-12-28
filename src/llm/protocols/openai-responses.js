// OpenAI Responses API 协议适配器（/responses）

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
    return json.error.message || json.error.detail || json.error.code || JSON.stringify(json.error);
  }
  if (json.response && json.response.error) {
    return json.response.error.message || json.response.error.code || JSON.stringify(json.response.error);
  }
  return json.message || json.detail || "";
}

/**
 * 规范化 OpenAI Responses API 请求 URL
 * @param {string} baseUrl
 * @returns {string}
 */
export function normalizeUrl(baseUrl) {
  const trimmed = trimTrailingSlash(baseUrl);
  if (!trimmed) return "";
  if (/\/responses$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/responses`;
}

const VALID_THINKING_LEVELS = new Set(["off", "low", "medium", "high", "auto"]);

function resolveThinkingLevel(endpoint, omitThinking) {
  if (omitThinking) return "auto";
  const raw = String(endpoint && endpoint.thinkingLevel ? endpoint.thinkingLevel : "off")
    .trim()
    .toLowerCase();
  return VALID_THINKING_LEVELS.has(raw) ? raw : "off";
}

/**
 * 构造 OpenAI Responses API 请求体与请求头
 * @param {object} params
 * @returns {{ method: string, url: string, headers: object, body: string }}
 */
export function buildRequest({
  endpoint,
  systemPrompt = "",
  userPrompt = "",
  withAudio = false,
  stream = true,
  maxTokens = 0,
  omitThinking = false,
}) {
  const url = normalizeUrl(endpoint && endpoint.baseUrl);
  const headers = {
    "Content-Type": "application/json",
  };
  const apiKey = endpoint && endpoint.apiKey ? String(endpoint.apiKey).trim() : "";
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const userContent = [
    { type: "input_text", text: String(userPrompt) },
  ];
  if (withAudio) {
    userContent.push({
      type: "input_audio",
      input_audio: {
        data: "{{AUDIO_BASE64}}",
        format: "mp3",
      },
    });
  }

  const payload = {
    model: endpoint && endpoint.model ? String(endpoint.model).trim() : "",
    input: [
      {
        role: "user",
        content: userContent,
      },
    ],
    stream: Boolean(stream),
  };

  if (systemPrompt) {
    payload.instructions = String(systemPrompt);
  }
  if (typeof maxTokens === "number" && maxTokens > 0) {
    payload.max_output_tokens = maxTokens;
  }

  const thinkingLevel = resolveThinkingLevel(endpoint, omitThinking);
  if (thinkingLevel === "off") {
    payload.reasoning = { effort: "none" };
  } else if (thinkingLevel === "low" || thinkingLevel === "medium" || thinkingLevel === "high") {
    payload.reasoning = { effort: thinkingLevel };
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
  if (evType === "error" || evType === "response.failed" || (json && json.error)) {
    return {
      text: "",
      done: true,
      error: extractJsonError(json) || "OpenAI Responses 流式返回错误",
    };
  }

  if (evType === "response.output_text.delta") {
    const delta = json && typeof json.delta === "string" ? json.delta : "";
    return { text: delta, done: false };
  }

  if (evType === "response.completed") {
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
    return { text: "", error: extractJsonError(json) || "OpenAI Responses 接口返回错误" };
  }
  if (typeof json.output_text === "string") {
    return { text: json.output_text };
  }

  const output = Array.isArray(json.output) ? json.output : [];
  let text = "";
  for (let i = 0; i < output.length; i++) {
    const item = output[i];
    const content = item && Array.isArray(item.content) ? item.content : [];
    for (let j = 0; j < content.length; j++) {
      const part = content[j];
      if (part && typeof part.text === "string") {
        text += part.text;
      }
    }
  }
  return { text };
}

export default {
  id: "openai-responses",
  label: "OpenAI Responses",
  normalizeUrl,
  buildRequest,
  parseSseEvent,
  parseNonStreamResponse,
};
