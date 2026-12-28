// 本地 ASR 歌词后处理分句器
// 1. 按强句末标点（。！？!?；; 及非小数/缩写的 .）拆分独立歌词行
// 2. 超长句优先在最接近视觉中点的次级标点（，,、：:——……）处均衡切分，避免单字/过短孤儿行
// 3. 无标点超长句按英文空格或常见中文连接词/中点兜底切分，杜绝整段堆砌成 3-5 行文字墙

const CJK_CHAR_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/;
const WORD_CHAR_RE = /[A-Za-z0-9\u0400-\u04FF'-]/;
const CLOSING_BRACKET_RE = /^["'”’」』】）)》〉]+/;
const LEADING_TRIM_PUNCT_RE = /^[\s，,。、；;：:·•\-—]+/;
const TRAILING_SOFT_PUNCT_RE = /[\s，,。、；;：:]+$/;
const STRONG_TERMINATORS = new Set(["。", "！", "？", "；", "!", "?", ";"]);
const SECONDARY_BREAK_RE = /(——|……|…|[，,、：:])/g;

// 常见中文/粤语分句起首连接词（用于无标点超长说唱兜底切分）
const CJK_CLAUSE_STARTERS = [
  "但是",
  "但系",
  "所以",
  "因为",
  "如果",
  "就算",
  "然后",
  "而且",
  "不过",
  "其实",
  "或者",
  "无论",
  "每当",
  "于是",
  "只是",
  "不如",
  "哪怕",
  "即使",
  "起码",
  "既然",
  "原来",
  "可是",
  "却",
  "而",
];

/**
 * 估算歌词视觉/音节长度单位：
 * - 1 个中日韩字符 = 1 单位
 * - 1 个拉丁/西里尔/数字单词 ≈ 1.8 单位（11 个英文词 ≈ 20 单位，与 20 字中文接近）
 * - 标点与空白不计入长度
 * @param {string} text
 * @returns {number}
 */
export function measureLyricUnits(text) {
  const s = String(text || "");
  let units = 0;
  let inWord = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (CJK_CHAR_RE.test(ch)) {
      units += 1;
      inWord = false;
    } else if (WORD_CHAR_RE.test(ch)) {
      if (!inWord) {
        units += 1.8;
        inWord = true;
      }
    } else {
      inWord = false;
    }
  }
  return units;
}

/**
 * 清理单行首尾不适合出现在歌词行尾的软标点（保留 ？/！/?/! 等语气标点）
 * @param {string} text
 * @returns {string}
 */
export function cleanLyricLine(text) {
  let s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.replace(LEADING_TRIM_PUNCT_RE, "").trim();
  // 去掉行尾的句号/逗号/顿号/分号/冒号（但保留英文省略号 ... 或缩写末尾以外的单句点）
  s = s.replace(TRAILING_SOFT_PUNCT_RE, "").trim();
  if (s.endsWith(".") && !s.endsWith("...") && !/(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs)\.$/i.test(s)) {
    s = s.slice(0, -1).trim();
  }
  return s;
}

function isDecimalOrAbbrevDot(str, idx) {
  const prev = idx > 0 ? str[idx - 1] : "";
  const next = idx + 1 < str.length ? str[idx + 1] : "";
  // 小数点 3.14 或 域名/版本号
  if (/[0-9]/.test(prev) && /[0-9]/.test(next)) return true;
  // 省略号 ...
  if (prev === "." || next === ".") return true;
  // 常见英文称谓/缩写（Mr. / Dr. / U.S.）
  const before = str.slice(Math.max(0, idx - 4), idx);
  if (/(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|[A-Z])$/i.test(before)) return true;
  // 紧跟字母（如 example.com）
  if (/[A-Za-z]/.test(next)) return true;
  return false;
}

/**
 * 第一阶段：按强句末标点拆分成基础句子列表
 * @param {string} raw
 * @returns {string[]}
 */
function splitByStrongPunctuation(raw) {
  const s = String(raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!s) return [];

  const parts = [];
  let start = 0;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\n") {
      const piece = s.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
      continue;
    }

    const isStrong =
      STRONG_TERMINATORS.has(ch) || (ch === "." && !isDecimalOrAbbrevDot(s, i));
    if (!isStrong) continue;

    // 吸收连续强标点（如 "？！" / "!!"）以及紧随其后的右引号/右括号
    let end = i + 1;
    while (end < s.length && (STRONG_TERMINATORS.has(s[end]) || s[end] === ".")) {
      end++;
    }
    const rest = s.slice(end);
    const closeMatch = rest.match(CLOSING_BRACKET_RE);
    if (closeMatch) {
      end += closeMatch[0].length;
    }

    const piece = s.slice(start, end).trim();
    if (piece) parts.push(piece);
    i = end - 1;
    start = end;
  }

  if (start < s.length) {
    const tail = s.slice(start).trim();
    if (tail) parts.push(tail);
  }

  // 合并纯标点或极短（<= 1 单位）的残片回前一句，防止出现孤立“。”或单字碎片
  const merged = [];
  for (let i = 0; i < parts.length; i++) {
    const cleaned = cleanLyricLine(parts[i]);
    if (!cleaned) continue;
    if (merged.length > 0 && measureLyricUnits(cleaned) <= 1) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${cleaned}`;
    } else {
      merged.push(cleaned);
    }
  }
  return merged;
}

/**
 * 在次级标点（逗号、顿号、冒号、破折号、省略号）处寻找最接近中点的均衡切分
 * @param {string} piece
 * @param {number} minUnits
 * @returns {[string, string] | null}
 */
function findBalancedSecondarySplit(piece, minUnits) {
  const totalUnits = measureLyricUnits(piece);
  const candidates = [];
  SECONDARY_BREAK_RE.lastIndex = 0;
  let m;
  while ((m = SECONDARY_BREAK_RE.exec(piece)) !== null) {
    const cutStart = m.index;
    const cutEnd = m.index + m[0].length;
    const left = cleanLyricLine(piece.slice(0, cutStart));
    const right = cleanLyricLine(piece.slice(cutEnd));
    if (!left || !right) continue;
    const lu = measureLyricUnits(left);
    const ru = measureLyricUnits(right);
    if (lu < minUnits || ru < minUnits) continue;
    const balance = Math.abs(lu - totalUnits / 2);
    candidates.push({ left, right, balance });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.balance - b.balance);
  return [candidates[0].left, candidates[0].right];
}

/**
 * 无标点超长句兜底切分：
 * - 含空格的多词句（英文等）：在最接近中点的空格处切分
 * - 连续中日韩长句：优先在中间 [25%, 75%] 内的分句连接词前切分，其次按视觉中点切分
 * @param {string} piece
 * @param {number} minUnits
 * @returns {[string, string] | null}
 */
function findUnpunctuatedFallbackSplit(piece, minUnits) {
  const totalUnits = measureLyricUnits(piece);

  // 1. 空格切分（面向英文/韩文等空格分词语言）
  const spaceIndices = [];
  for (let i = 1; i < piece.length - 1; i++) {
    if (piece[i] === " ") spaceIndices.push(i);
  }
  if (spaceIndices.length >= 3) {
    let best = null;
    for (let i = 0; i < spaceIndices.length; i++) {
      const idx = spaceIndices[i];
      const left = cleanLyricLine(piece.slice(0, idx));
      const right = cleanLyricLine(piece.slice(idx + 1));
      if (!left || !right) continue;
      const lu = measureLyricUnits(left);
      const ru = measureLyricUnits(right);
      if (lu < minUnits || ru < minUnits) continue;
      const balance = Math.abs(lu - totalUnits / 2);
      if (!best || balance < best.balance) {
        best = { left, right, balance };
      }
    }
    if (best) return [best.left, best.right];
  }

  // 2. 中日韩连续文本：优先在常见分句连接词前切分
  const minCharPos = Math.max(4, Math.floor(piece.length * 0.25));
  const maxCharPos = Math.min(piece.length - 4, Math.ceil(piece.length * 0.75));
  if (minCharPos < maxCharPos) {
    let bestMarker = null;
    for (let k = 0; k < CJK_CLAUSE_STARTERS.length; k++) {
      const marker = CJK_CLAUSE_STARTERS[k];
      let from = minCharPos;
      while (from < maxCharPos) {
        const pos = piece.indexOf(marker, from);
        if (pos < 0 || pos > maxCharPos) break;
        const left = cleanLyricLine(piece.slice(0, pos));
        const right = cleanLyricLine(piece.slice(pos));
        const lu = measureLyricUnits(left);
        const ru = measureLyricUnits(right);
        if (lu >= minUnits && ru >= minUnits) {
          // 双字连接词优先级略高于单字（"但是"/"所以" 优于 "而"/"却"）
          const bonus = marker.length >= 2 ? -2.0 : 0;
          const score = Math.abs(lu - totalUnits / 2) + bonus;
          if (!bestMarker || score < bestMarker.score) {
            bestMarker = { left, right, score };
          }
        }
        from = pos + 1;
      }
    }
    if (bestMarker) return [bestMarker.left, bestMarker.right];
  }

  // 3. 最终兜底：在中点位置切分（避免截断英文单词）
  const mid = Math.floor(piece.length / 2);
  let cut = mid;
  while (cut < piece.length - 2 && WORD_CHAR_RE.test(piece[cut]) && WORD_CHAR_RE.test(piece[cut - 1])) {
    cut++;
  }
  const left = cleanLyricLine(piece.slice(0, cut));
  const right = cleanLyricLine(piece.slice(cut));
  if (left && right && measureLyricUnits(left) >= minUnits && measureLyricUnits(right) >= minUnits) {
    return [left, right];
  }
  return null;
}

function splitLongPieceRecursive(piece, opts, depth = 0) {
  const cleaned = cleanLyricLine(piece);
  if (!cleaned) return [];
  if (depth >= 5) return [cleaned];

  const units = measureLyricUnits(cleaned);
  if (units <= opts.maxUnits) return [cleaned];

  const secSplit = findBalancedSecondarySplit(cleaned, opts.minUnits);
  if (secSplit) {
    return [
      ...splitLongPieceRecursive(secSplit[0], opts, depth + 1),
      ...splitLongPieceRecursive(secSplit[1], opts, depth + 1),
    ];
  }

  if (units > opts.hardMaxUnits) {
    const fbSplit = findUnpunctuatedFallbackSplit(cleaned, opts.minUnits);
    if (fbSplit) {
      return [
        ...splitLongPieceRecursive(fbSplit[0], opts, depth + 1),
        ...splitLongPieceRecursive(fbSplit[1], opts, depth + 1),
      ];
    }
  }

  return [cleaned];
}

/**
 * 将一段 ASR 文本拆分为适合歌词逐行展示的短句列表
 * @param {string} text
 * @param {{ maxUnits?: number, hardMaxUnits?: number, minUnits?: number }} [options]
 * @returns {string[]}
 */
export function splitSentenceText(text, options = {}) {
  const opts = {
    maxUnits: Number(options.maxUnits) > 0 ? Number(options.maxUnits) : 18,
    hardMaxUnits: Number(options.hardMaxUnits) > 0 ? Number(options.hardMaxUnits) : 24,
    minUnits: Number(options.minUnits) > 0 ? Number(options.minUnits) : 5,
  };

  const strongPieces = splitByStrongPunctuation(text);
  const out = [];
  for (let i = 0; i < strongPieces.length; i++) {
    const sub = splitLongPieceRecursive(strongPieces[i], opts, 0);
    for (let j = 0; j < sub.length; j++) {
      if (sub[j]) out.push(sub[j]);
    }
  }
  return out;
}

/**
 * 将单条带粗起止时间的 ASR 句段拆分为多条子歌词行，并按视觉长度比例线性插值粗时间戳
 * @param {{ startMs?: number, endMs?: number, text?: string }} lineObj
 * @param {{ maxUnits?: number, hardMaxUnits?: number, minUnits?: number }} [options]
 * @returns {Array<{ startMs: number, endMs: number, text: string }>}
 */
export function splitAsrLine(lineObj, options = {}) {
  if (!lineObj || typeof lineObj !== "object") return [];
  const rawText = String(lineObj.text || "").trim();
  if (!rawText) return [];

  const startMs = Math.max(0, Math.round(Number(lineObj.startMs) || 0));
  const endMs = Math.max(startMs, Math.round(Number(lineObj.endMs) || startMs));
  const pieces = splitSentenceText(rawText, options);
  if (pieces.length === 0) return [];
  if (pieces.length === 1) {
    return [{ startMs, endMs, text: pieces[0] }];
  }

  const weights = pieces.map((p) => Math.max(1, measureLyricUnits(p)));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  const span = endMs - startMs;

  const result = [];
  let accWeight = 0;
  for (let i = 0; i < pieces.length; i++) {
    const subStart =
      i === 0 ? startMs : startMs + Math.round((span * accWeight) / totalWeight);
    accWeight += weights[i];
    const subEnd =
      i === pieces.length - 1
        ? endMs
        : Math.max(subStart, startMs + Math.round((span * accWeight) / totalWeight));
    result.push({
      startMs: subStart,
      endMs: subEnd,
      text: pieces[i],
    });
  }
  return result;
}

/**
 * 批量拆分并重新编号 ASR 句段列表
 * @param {Array<{ startMs?: number, endMs?: number, text?: string }>} rawLines
 * @param {{ maxUnits?: number, hardMaxUnits?: number, minUnits?: number }} [options]
 * @returns {Array<{ index: number, startMs: number, endMs: number, text: string }>}
 */
export function splitAsrLines(rawLines, options = {}) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return [];
  const out = [];
  for (let i = 0; i < rawLines.length; i++) {
    const subs = splitAsrLine(rawLines[i], options);
    for (let j = 0; j < subs.length; j++) {
      out.push({
        index: out.length,
        startMs: subs[j].startMs,
        endMs: subs[j].endMs,
        text: subs[j].text,
      });
    }
  }
  return out;
}
