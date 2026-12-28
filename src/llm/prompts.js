// 默认提示词模板、只读输出格式约束及双段拼接工具

/**
 * 用户可自由编辑的默认提示词模板（供设置页占位回退及恢复默认使用）
 */
export const DEFAULT_PROMPTS = {
  translate:
    "你是一名专业歌词翻译助手。请将用户提供的每句歌词自然、准确且富有韵律地翻译为简体中文。若原句已主要是中文则保持自然原样或略作润色；保留歌名、专有名词及合理情感语气，不要擅自合并或拆分句子。",
  romanize:
    "你是一名专业多语种歌词注音助手。请为每句歌词生成准确、易读的拉丁化音译/罗马音（如日语罗马音、韩语修订罗马字、中文汉语拼音、俄语拉丁转写等），按自然词组断词并保持与原句一一对应。",
  combined:
    "你是一名专业歌词翻译与注音助手。请同时为每句歌词提供自然流畅的简体中文翻译与准确易读的拉丁化音译/罗马音，保持每句原意、情感与节奏感，不要合并或遗漏任何一句。",
  generate:
    "你是一名专业音乐听写与歌词转写助手。请仔细聆听音频中的人声演唱内容，完整准确地听写识别歌词正文（包含外语、方言、叠词与重复副歌），不要脑补未唱出的段落，也不要输出歌曲介绍或无关说明。",
  polish:
    "你是一名专业歌词校对与排版编辑。下面提供的是本地语音识别（ASR）生成的歌词草稿，可能存在同音错别字、方言误识以及分句过长或断句不自然的问题。请结合上下文、韵脚与语种（普通话/粤语/英语/日语/韩语等），修正明显识别错字，并按自然演唱节奏重新断行（单行尽量控制在 6–20 个中文字符或 4–12 个英文词以内，去掉行尾句号和多余逗号，保留问号和感叹号）。严禁翻译成其他语言、改写原意、删减重复副歌或凭空补写未唱出的段落。",
};

/**
 * 不可编辑的锁定输出格式约束（UI 仅只读展示，运行期自动拼接到系统提示词末尾）
 */
export const FORMAT_CONSTRAINTS = {
  translate:
    "每行严格按 [行号|T] 译文 格式逐行输出，行号从 0 开始与输入一一对应，不要输出额外解释、标题或代码块。",
  romanize:
    "每行严格按 [行号|R] 音译 格式逐行输出，行号从 0 开始与输入一一对应，不要输出额外解释、标题或代码块。",
  combined:
    "每句依次输出两行，严格按：\n[行号|T] 译文\n[行号|R] 音译\n格式逐句输出，行号与输入一一对应，不要输出额外解释、标题或代码块。",
  generate:
    "请直接逐行输出歌词文本；如果能够确认时间，每行可使用 [mm:ss.xx] 歌词 格式；否则每行输出一句纯文本歌词即可。不要输出评论、标题、解释或代码块。",
  polish:
    "请直接逐行输出整理后的纯文本歌词，每行一句；不要添加时间戳、行号、段落标记（如 [Verse]/[Chorus]）、解释说明或 Markdown 代码块。",
};

/**
 * 获取当前有效可编辑提示词（空字符串回退默认模板）
 * @param {"translate"|"romanize"|"combined"|"generate"} kind
 * @param {string} [customPrompt]
 * @returns {string}
 */
export function getEffectivePrompt(kind, customPrompt) {
  const custom = typeof customPrompt === "string" ? customPrompt.trim() : "";
  if (custom) return custom;
  return Object.prototype.hasOwnProperty.call(DEFAULT_PROMPTS, kind) ? DEFAULT_PROMPTS[kind] : "";
}

/**
 * 获取只读输出格式约束
 * @param {"translate"|"romanize"|"combined"|"generate"} kind
 * @returns {string}
 */
export function getFormatConstraint(kind) {
  return Object.prototype.hasOwnProperty.call(FORMAT_CONSTRAINTS, kind) ? FORMAT_CONSTRAINTS[kind] : "";
}

/**
 * 双段拼接完整系统提示词（用户可编辑部分 + 末尾只读格式约束）
 * @param {"translate"|"romanize"|"combined"|"generate"} kind
 * @param {string} [customPrompt]
 * @returns {string}
 */
export function buildSystemPrompt(kind, customPrompt) {
  const editable = getEffectivePrompt(kind, customPrompt);
  const constraint = getFormatConstraint(kind);
  if (!constraint) return editable;
  if (!editable) return constraint;
  return `${editable}\n\n【输出格式约束（必须严格遵守）】\n${constraint}`;
}

/**
 * 构造发送给翻译/音译 LLM 的带行号输入文本
 * @param {Array<{ promptIndex: number, text: string }>} indexedLines
 * @param {{ title?: string, artist?: string }} [songMeta]
 * @returns {string}
 */
export function formatIndexedLyricsInput(indexedLines, songMeta = {}) {
  const headerParts = [];
  if (songMeta && songMeta.title) headerParts.push(`歌曲：${songMeta.title}`);
  if (songMeta && songMeta.artist) headerParts.push(`歌手：${songMeta.artist}`);

  const linesText = indexedLines
    .map((item) => `[${item.promptIndex}] ${item.text}`)
    .join("\n");

  if (headerParts.length > 0) {
    return `${headerParts.join(" | ")}\n\n请处理以下共 ${indexedLines.length} 句歌词：\n${linesText}`;
  }
  return `请处理以下共 ${indexedLines.length} 句歌词：\n${linesText}`;
}

/**
 * 构造歌词生成请求的用户提示词
 * @param {{ title?: string, artist?: string, album?: string }} [songMeta]
 * @returns {string}
 */
export function buildGenerateUserPrompt(songMeta = {}) {
  const parts = [];
  if (songMeta && songMeta.title) parts.push(`歌名：${songMeta.title}`);
  if (songMeta && songMeta.artist) parts.push(`歌手：${songMeta.artist}`);
  if (songMeta && songMeta.album) parts.push(`专辑：${songMeta.album}`);
  const metaLine = parts.length > 0 ? `参考曲目信息（${parts.join("，")}）。\n` : "";
  return `${metaLine}请根据附带的完整音频，准确听写并输出完整歌词。`;
}

/**
 * 构造本地 ASR 文本润色分行请求的用户提示词
 * @param {string[]} plainLines
 * @param {{ title?: string, artist?: string, album?: string }} [songMeta]
 * @returns {string}
 */
export function buildPolishUserPrompt(plainLines, songMeta = {}) {
  const parts = [];
  if (songMeta && songMeta.title) parts.push(`歌名：${songMeta.title}`);
  if (songMeta && songMeta.artist) parts.push(`歌手：${songMeta.artist}`);
  if (songMeta && songMeta.album) parts.push(`专辑：${songMeta.album}`);
  const metaLine = parts.length > 0 ? `参考曲目信息（${parts.join("，")}）。\n\n` : "";
  const body = Array.isArray(plainLines) ? plainLines.join("\n") : String(plainLines || "");
  return `${metaLine}以下是本地 ASR 识别出的原始歌词草稿，请按演唱节奏整理分行并修正明显同音错字：\n${body}`;
}
