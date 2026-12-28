// OpenAI Chat Completions 协议适配器（/chat/completions）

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
  return json.message || json.detail || "";
}

/**
 * 规范化 OpenAI Chat Completions 请求 URL
 * @param {string} baseUrl
 * @returns {string}
 */
export function normalizeUrl(baseUrl) {
  const trimmed = trimTrailingSlash(baseUrl);
  if (!trimmed) return "";
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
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
 * 构造 OpenAI Chat Completions 请求体与请求头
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

  const messages = [];
  if (systemPrompt) {
    messages.push({ role: "system", content: String(systemPrompt) });
  }

  if (withAudio) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: String(userPrompt) },
        {
          type: "input_audio",
          input_audio: {
            data: "{{AUDIO_BASE64}}",
            format: "mp3",
          },
        },
      ],
    });
  } else {
    messages.push({
      role: "user",
      content: String(userPrompt),
    });
  }

  const payload = {
    model: endpoint && endpoint.model ? String(endpoint.model).trim() : "",
    messages,
    stream: Boolean(stream),
  };
  if (typeof maxTokens === "number" && maxTokens > 0) {
    payload.max_tokens = maxTokens;
  }

  const thinkingLevel = resolveThinkingLevel(endpoint, omitThinking);
  if (thinkingLevel === "off") {
    payload.reasoning_effort = "none";
  } else if (thinkingLevel === "low" || thinkingLevel === "medium" || thinkingLevel === "high") {
    payload.reasoning_effort = thinkingLevel;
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
    return { text: "", done: true, error: extractJsonError(json) || "OpenAI Chat 流式返回错误" };
  }

  const choices = Array.isArray(json && json.choices) ? json.choices : [];
  if (choices.length === 0) {
    return { text: "", done: false };
  }

  const delta = choices[0] && choices[0].delta;
  let text = "";
  if (delta && typeof delta.content === "string") {
    text = delta.content;
  } else if (delta && Array.isArray(delta.content)) {
    for (let i = 0; i < delta.content.length; i++) {
      const part = delta.content[i];
      if (part && typeof part.text === "string") {
        text += part.text;
      }
    }
  }
  return { text, done: false };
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
    return { text: "", error: extractJsonError(json) || "OpenAI Chat 接口返回错误" };
  }
  const choices = Array.isArray(json.choices) ? json.choices : [];
  if (choices.length === 0) {
    return { text: "" };
  }
  const msg = choices[0] && choices[0].message;
  if (!msg) return { text: "" };

  if (typeof msg.content === "string") {
    return { text: msg.content };
  }
  if (Array.isArray(msg.content)) {
    let text = "";
    for (let i = 0; i < msg.content.length; i++) {
      const part = msg.content[i];
      if (part && typeof part.text === "string") {
        text += part.text;
      }
    }
    return { text };
  }
  return { text: "" };
}

export default {
  id: "openai-chat",
  label: "OpenAI Chat",
  normalizeUrl,
  buildRequest,
  parseSseEvent,
  parseNonStreamResponse,
};
