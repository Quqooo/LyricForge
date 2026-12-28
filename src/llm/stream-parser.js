// [行号|T] / [行号|R] 流式解析器 -> StreamDelta

const CODE_FENCE_RE = /^\s*```.*$/;
// 未换行时仅当 ] 后已出现空白分隔或非空白内容字符才锁定标签，防止把分隔空格误当首字符
const LOCKABLE_TAG_RE = /^\s*\[(\d+)\s*\|\s*(T|R)\](?:\s+([\s\S]*)|([^\s][\s\S]*))$/i;
// 整行结束时兜底匹配（允许 [行号|T] 后无额外内容）
const FULL_LINE_TAG_RE = /^\s*\[(\d+)\s*\|\s*(T|R)\]\s*(.*)$/i;

/**
 * 创建面向单次翻译/音译请求的流式行/字解析器
 * @param {object} options
 * @param {string} options.songId
 * @param {number} [options.totalLines]
 * @param {(delta: object) => void} options.onDelta
 */
export function createTaggedStreamParser({ songId, totalLines = 0, onDelta }) {
  let pendingLine = "";
  let trailingCr = false;
  let activeTag = null; // { lineIndex, field, text }
  let finished = false;
  let lineCount = 0;

  const emit = (delta) => {
    if (typeof onDelta === "function") {
      onDelta(delta);
    }
  };

  const isValidIndex = (idx) => {
    if (!Number.isInteger(idx) || idx < 0) return false;
    if (typeof totalLines === "number" && totalLines > 0 && idx >= totalLines) return false;
    return true;
  };

  const tagToField = (tagChar) => {
    return String(tagChar).toUpperCase() === "R" ? "romanLyric" : "translatedLyric";
  };

  const emitLineComplete = (lineIndex, field, rawText) => {
    const cleanText = String(rawText || "").replace(/\s+$/, "");
    lineCount += 1;
    emit({
      kind: "line",
      songId,
      lineIndex,
      field,
      text: cleanText,
    });
  };

  const flushActiveTagOnNewline = () => {
    if (!activeTag) return;
    const { lineIndex, field, text } = activeTag;
    activeTag = null;
    pendingLine = "";
    emitLineComplete(lineIndex, field, text);
  };

  const processCompletedPendingLine = () => {
    const line = pendingLine;
    pendingLine = "";

    if (!line || !line.trim() || CODE_FENCE_RE.test(line)) {
      return;
    }

    const match = FULL_LINE_TAG_RE.exec(line);
    if (!match) {
      return;
    }

    const lineIndex = parseInt(match[1], 10);
    if (!isValidIndex(lineIndex)) {
      return;
    }

    const field = tagToField(match[2]);
    const text = String(match[3] || "").replace(/\s+$/, "");
    if (text.length > 0) {
      emit({
        kind: "char",
        songId,
        lineIndex,
        field,
        append: text,
        fullText: text,
      });
    }
    emitLineComplete(lineIndex, field, text);
  };

  const tryLockActiveTag = () => {
    if (activeTag || !pendingLine) return;
    if (/^\s*```/.test(pendingLine)) return;

    const match = LOCKABLE_TAG_RE.exec(pendingLine);
    if (!match) return;

    const lineIndex = parseInt(match[1], 10);
    if (!isValidIndex(lineIndex)) return;

    const field = tagToField(match[2]);
    const initialText = typeof match[3] === "string"
      ? match[3]
      : (typeof match[4] === "string" ? match[4] : "");

    activeTag = {
      lineIndex,
      field,
      text: initialText,
    };
    pendingLine = "";

    if (initialText.length > 0) {
      emit({
        kind: "char",
        songId,
        lineIndex,
        field,
        append: initialText,
        fullText: initialText,
      });
    }
  };

  const appendSegment = (segment, hasNewlineAfter) => {
    if (activeTag) {
      if (segment.length > 0) {
        activeTag.text += segment;
        emit({
          kind: "char",
          songId,
          lineIndex: activeTag.lineIndex,
          field: activeTag.field,
          append: segment,
          fullText: activeTag.text,
        });
      }
      if (hasNewlineAfter) {
        flushActiveTagOnNewline();
      }
      return;
    }

    pendingLine += segment;
    if (hasNewlineAfter) {
      processCompletedPendingLine();
    } else {
      tryLockActiveTag();
    }
  };

  /**
   * 喂入一段来自 SSE 的增量文本
   * @param {string} chunk
   */
  function push(chunk) {
    if (finished || typeof chunk !== "string" || chunk.length === 0) return;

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
    const parts = normalized.split("\n");
    for (let i = 0; i < parts.length; i++) {
      const hasNewlineAfter = i < parts.length - 1;
      appendSegment(parts[i], hasNewlineAfter);
    }
  }

  /**
   * 结束流式解析并刷出最后一行与 done 事件
   * @returns {{ emittedLines: number }}
   */
  function finish() {
    if (finished) return { emittedLines: lineCount };
    finished = true;

    if (trailingCr) {
      trailingCr = false;
      appendSegment("", true);
    }

    if (activeTag) {
      flushActiveTagOnNewline();
    } else if (pendingLine.length > 0) {
      processCompletedPendingLine();
    }

    emit({
      kind: "done",
      songId,
      totalLines: typeof totalLines === "number" && totalLines > 0 ? totalLines : lineCount,
    });

    return { emittedLines: lineCount };
  }

  /**
   * 中止流式解析并发送 error 事件
   * @param {string} message
   */
  function fail(message) {
    if (finished) return;
    finished = true;
    emit({
      kind: "error",
      songId,
      message: String(message || "流式解析失败"),
    });
  }

  return {
    push,
    finish,
    fail,
    getEmittedLineCount: () => lineCount,
  };
}
