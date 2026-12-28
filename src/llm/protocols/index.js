// 4 大 LLM 协议注册与统一分发入口

import openaiChat from "./openai-chat.js";
import openaiResponses from "./openai-responses.js";
import gemini from "./gemini.js";
import anthropic from "./anthropic.js";

export const PROTOCOLS = {
  "openai-chat": openaiChat,
  "openai-responses": openaiResponses,
  gemini,
  anthropic,
};

/**
 * 根据协议 ID 获取协议适配器
 * @param {string} protocolId
 */
export function getProtocol(protocolId) {
  const key = String(protocolId || "").trim().toLowerCase();
  const adapter = Object.prototype.hasOwnProperty.call(PROTOCOLS, key) ? PROTOCOLS[key] : null;
  if (!adapter) {
    throw new Error(`不支持的 LLM 协议类型: ${protocolId}`);
  }
  return adapter;
}

/**
 * 列出所有支持的协议元信息（供 UI 选项使用）
 * @returns {Array<{ id: string, label: string }>}
 */
export function listProtocols() {
  return [
    { id: openaiChat.id, label: openaiChat.label },
    { id: openaiResponses.id, label: openaiResponses.label },
    { id: gemini.id, label: gemini.label },
    { id: anthropic.id, label: anthropic.label },
  ];
}

export { openaiChat, openaiResponses, gemini, anthropic };
