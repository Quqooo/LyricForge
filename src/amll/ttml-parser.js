// AMLL TTML 逐字歌词解析器（纯 JS 零外部依赖，兼容 Chrome 91 与 Node.js）
// 支持主唱逐字 <span>、中文译文 x-translation、音译 x-roman 及背景人声 x-bg（忽略 / 行尾括号 / 拆为独立行）

const CJK_CHAR_RE = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u309F\u30A0-\u30FF]/;

function decodeXmlEntities(str) {
  if (!str || str.indexOf("&") < 0) return String(str || "");
  return String(str).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, code) => {
    if (code === "amp") return "&";
    if (code === "lt") return "<";
    if (code === "gt") return ">";
    if (code === "quot") return '"';
    if (code === "apos") return "'";
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const cp = parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    if (code.startsWith("#")) {
      const cp = parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return m;
  });
}

function parseXmlAttributes(attrStr) {
  const attrs = {};
  if (!attrStr) return attrs;
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    const key = m[1];
    const val = decodeXmlEntities(m[2] !== undefined ? m[2] : m[3] || "");
    attrs[key] = val;
    const colon = key.indexOf(":");
    if (colon >= 0) {
      const local = key.slice(colon + 1);
      if (attrs[local] === undefined) attrs[local] = val;
    }
  }
  return attrs;
}

/**
 * 轻量 XML 树解析器（完整保留 <span> 之间的文本空格节点，跨 Chrome 91 与 Node 行为一致）
 */
function parseSimpleXml(xml) {
  const raw = String(xml || "").replace(/^\uFEFF/, "");
  const root = { tag: "#root", localTag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const tokenRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;

  while ((m = tokenRe.exec(raw)) !== null) {
    const parent = stack[stack.length - 1];
    if (m[1] !== undefined) {
      parent.children.push({ type: "text", text: m[1] });
      continue;
    }
    if (m[2] !== undefined) {
      const closeName = m[2];
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === closeName || stack[i].localTag === closeName) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (m[3] !== undefined) {
      const tag = m[3];
      const colon = tag.indexOf(":");
      const localTag = (colon >= 0 ? tag.slice(colon + 1) : tag).toLowerCase();
      const node = {
        type: "element",
        tag,
        localTag,
        attrs: parseXmlAttributes(m[4] || ""),
        children: [],
      };
      parent.children.push(node);
      if (m[5] !== "/") {
        stack.push(node);
      }
      continue;
    }
    if (m[6] !== undefined) {
      parent.children.push({ type: "text", text: decodeXmlEntities(m[6]) });
    }
  }
  return root;
}

/**
 * 解析 TTML 时间戳为毫秒：
 * 支持 hh:mm:ss.fff / mm:ss.fff / mm:ss / ss.fff / 12.34s / 1234ms
 */
export function parseTtmlTimeMs(raw) {
  if (raw === null || raw === undefined) return -1;
  const s = String(raw).trim();
  if (!s) return -1;

  const msMatch = s.match(/^(\d+(?:\.\d+)?)ms$/i);
  if (msMatch) {
    const v = parseFloat(msMatch[1]);
    return Number.isFinite(v) ? Math.max(0, Math.round(v)) : -1;
  }
  const secUnitMatch = s.match(/^(\d+(?:\.\d+)?)s$/i);
  if (secUnitMatch) {
    const v = parseFloat(secUnitMatch[1]);
    return Number.isFinite(v) ? Math.max(0, Math.round(v * 1000)) : -1;
  }

  const parts = s.split(":");
  if (parts.length === 3) {
    const h = parseInt(parts[0], 10);
    const min = parseInt(parts[1], 10);
    const sec = parseFloat(parts[2]);
    if (Number.isFinite(h) && Number.isFinite(min) && Number.isFinite(sec)) {
      return Math.max(0, Math.round((h * 3600 + min * 60 + sec) * 1000));
    }
    return -1;
  }
  if (parts.length === 2) {
    const min = parseInt(parts[0], 10);
    const sec = parseFloat(parts[1]);
    if (Number.isFinite(min) && Number.isFinite(sec)) {
      return Math.max(0, Math.round((min * 60 + sec) * 1000));
    }
    return -1;
  }
  if (parts.length === 1) {
    const sec = parseFloat(parts[0]);
    if (Number.isFinite(sec)) {
      return Math.max(0, Math.round(sec * 1000));
    }
  }
  return -1;
}

function collectPlainText(node) {
  if (!node) return "";
  if (node.type === "text") return node.text || "";
  if (!Array.isArray(node.children)) return "";
  let out = "";
  for (let i = 0; i < node.children.length; i++) {
    out += collectPlainText(node.children[i]);
  }
  return out;
}

function makeWordItem(word, time, duration) {
  const item = {
    time: Math.max(0, Math.round(time)),
    duration: Math.max(0, Math.round(duration)),
    flag: 0,
    word,
  };
  if (CJK_CHAR_RE.test(word)) item.isCJK = true;
  if (/\s$/.test(word)) item.endsWithSpace = true;
  return item;
}

function hasWrappingParens(text) {
  const t = String(text || "").trim();
  return (t.startsWith("(") && t.endsWith(")")) || (t.startsWith("（") && t.endsWith("）"));
}

function ensureParens(text) {
  const t = String(text || "").trim();
  if (!t) return "";
  return hasWrappingParens(t) ? t : `(${t})`;
}

function isPreferredZhLang(lang) {
  const l = String(lang || "").trim().toLowerCase();
  return l === "zh-cn" || l === "zh-hans" || l === "zh" || l.startsWith("zh-hans");
}

function getRole(el) {
  return String(el?.attrs?.["ttm:role"] || el?.attrs?.role || "").trim().toLowerCase();
}

function getLang(el) {
  return String(el?.attrs?.["xml:lang"] || el?.attrs?.lang || "").trim();
}

function findElementsByLocalTag(root, targetLocalTag, out = []) {
  if (!root || !Array.isArray(root.children)) return out;
  for (let i = 0; i < root.children.length; i++) {
    const ch = root.children[i];
    if (ch.type !== "element") continue;
    if (ch.localTag === targetLocalTag) {
      out.push(ch);
    } else {
      findElementsByLocalTag(ch, targetLocalTag, out);
    }
  }
  return out;
}

/**
 * 解析容器（<p> 或 <span ttm:role="x-bg">）中的逐字词块、译文、音译与子背景人声
 */
function parseLyricContainer(el, { allowNestedBg = false } = {}) {
  const beginMs = parseTtmlTimeMs(el.attrs?.begin);
  const endMs = parseTtmlTimeMs(el.attrs?.end);

  const words = [];
  const plainParts = [];
  const translations = [];
  const romans = [];
  const bgEntries = [];

  let sawTimedWord = false;
  let pendingSpaceAfterWord = false;

  const children = Array.isArray(el.children) ? el.children : [];
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    if (ch.type === "text") {
      const rawText = ch.text || "";
      if (!rawText) continue;
      if (/^\s+$/.test(rawText)) {
        // 仅保留同行内的显式空格分隔（忽略 XML 缩进换行）
        if (sawTimedWord && rawText.indexOf("\n") < 0 && rawText.indexOf("\r") < 0) {
          pendingSpaceAfterWord = true;
        }
        continue;
      }
      const cleaned = rawText.replace(/[\r\n]+/g, " ");
      if (sawTimedWord && words.length > 0 && cleaned.trim()) {
        // 混合纯文本补入末词或作为 0ms 词块
        const prev = words[words.length - 1];
        const t = prev.time + prev.duration;
        if (pendingSpaceAfterWord && !/\s$/.test(prev.word) && !/^\s/.test(cleaned)) {
          prev.word += " ";
          prev.endsWithSpace = true;
        }
        pendingSpaceAfterWord = false;
        words.push(makeWordItem(cleaned, t, 0));
      } else {
        plainParts.push(cleaned);
      }
      continue;
    }

    if (ch.type !== "element") continue;
    if (ch.localTag !== "span") continue;

    const role = getRole(ch);
    if (role === "x-translation") {
      const tText = collectPlainText(ch).replace(/[\r\n]+/g, " ").trim();
      if (tText) {
        translations.push({ text: tText, lang: getLang(ch) });
      }
      continue;
    }
    if (role === "x-roman") {
      const rText = collectPlainText(ch).replace(/[\r\n]+/g, " ").trim();
      if (rText) {
        romans.push(rText);
      }
      continue;
    }
    if (role === "x-bg") {
      if (allowNestedBg) {
        bgEntries.push(parseLyricContainer(ch, { allowNestedBg: false }));
      }
      continue;
    }

    // 普通词级 <span>
    const wBegin = parseTtmlTimeMs(ch.attrs?.begin);
    const wEnd = parseTtmlTimeMs(ch.attrs?.end);
    const wText = collectPlainText(ch).replace(/[\r\n]+/g, " ");
    if (!wText) continue;

    if (wBegin >= 0) {
      if (pendingSpaceAfterWord && words.length > 0) {
        const prev = words[words.length - 1];
        if (!/\s$/.test(prev.word) && !/^\s/.test(wText)) {
          prev.word += " ";
          prev.endsWithSpace = true;
        }
      }
      pendingSpaceAfterWord = false;
      const dur = wEnd >= wBegin ? wEnd - wBegin : 0;
      words.push(makeWordItem(wText, wBegin, dur));
      sawTimedWord = true;
    } else {
      plainParts.push(wText);
    }
  }

  let translatedLyric = "";
  if (translations.length > 0) {
    const zh = translations.find((t) => isPreferredZhLang(t.lang));
    translatedLyric = (zh || translations[0]).text;
  }
  const romanLyric = romans.length > 0 ? romans[0] : "";

  let originalLyric = "";
  if (words.length > 0) {
    // 清理首词前导空白与尾词多余尾随空白
    words[0].word = words[0].word.replace(/^\s+/, "");
    words[words.length - 1].word = words[words.length - 1].word.replace(/\s+$/, "");
    words[words.length - 1].endsWithSpace = false;
    originalLyric = words.map((w) => w.word).join("").trim();
  } else {
    originalLyric = plainParts.join("").replace(/\s+/g, " ").trim();
  }

  let lineTime = beginMs;
  if (lineTime < 0 && words.length > 0) {
    lineTime = words[0].time;
  }
  let lineEnd = endMs;
  if (lineEnd < 0 && words.length > 0) {
    const last = words[words.length - 1];
    lineEnd = last.time + last.duration;
  }
  const duration = lineTime >= 0 && lineEnd >= lineTime ? lineEnd - lineTime : 0;

  return {
    time: lineTime >= 0 ? lineTime : 0,
    duration,
    originalLyric,
    dynamicLyric: words.length > 0 ? words : null,
    translatedLyric,
    romanLyric,
    bgEntries,
  };
}

function wrapWordsWithParensIfNeeded(words, fallbackTime) {
  if (!Array.isArray(words) || words.length === 0) return [];
  const joined = words.map((w) => w.word).join("").trim();
  const cloned = words.map((w) => Object.assign({}, w));
  if (hasWrappingParens(joined)) {
    return cloned;
  }
  const firstT = cloned[0].time;
  const last = cloned[cloned.length - 1];
  const endT = last.time + last.duration;
  return [
    makeWordItem("(", firstT >= 0 ? firstT : fallbackTime, 0),
    ...cloned,
    makeWordItem(")", endT >= 0 ? endT : fallbackTime, 0),
  ];
}

function formatLrcTsMs(ms) {
  const safe = Math.max(0, Math.round(Number(ms) || 0));
  const min = String(Math.floor(safe / 60000)).padStart(2, "0");
  const sec = String(Math.floor((safe % 60000) / 1000)).padStart(2, "0");
  const milli = String(safe % 1000).padStart(3, "0");
  return `[${min}:${sec}.${milli}]`;
}

export function serializeAmllLinesToLrc(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return "";
  return lines
    .map((l) => `${formatLrcTsMs(l.time)}${l.isInterlude ? "" : String(l.originalLyric || "")}`)
    .join("\n");
}

export function serializeAmllLinesToSecondaryLrc(lines, field) {
  if (!Array.isArray(lines) || lines.length === 0) return "";
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l || l.isInterlude) continue;
    const text = String(l[field] || "").trim();
    if (text) {
      out.push(`${formatLrcTsMs(l.time)}${text}`);
    }
  }
  return out.join("\n");
}

export function serializeAmllLinesToYrc(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return "";
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    const start = Math.max(0, Math.round(l.time || 0));
    const dur = Math.max(0, Math.round(l.duration || 0));
    if (l.isInterlude || !String(l.originalLyric || "").trim()) {
      out.push(`[${start},${dur}]`);
      continue;
    }
    if (Array.isArray(l.dynamicLyric) && l.dynamicLyric.length > 0) {
      const lineStart = Math.max(0, Math.round(l.dynamicLyric[0].time));
      let lineEnd = lineStart;
      const chunks = [];
      for (let k = 0; k < l.dynamicLyric.length; k++) {
        const w = l.dynamicLyric[k];
        const wt = Math.max(0, Math.round(w.time));
        const wd = Math.max(0, Math.round(w.duration));
        if (wt + wd > lineEnd) lineEnd = wt + wd;
        chunks.push(`(${wt},${wd},0)${w.word}`);
      }
      const lineDur = Math.max(1, lineEnd - lineStart);
      out.push(`[${lineStart},${lineDur}]${chunks.join("")}`);
    } else {
      const safeDur = Math.max(200, dur);
      out.push(`[${start},${safeDur}](${start},${safeDur},0)${l.originalLyric}`);
    }
  }
  return out.join("\n");
}

/**
 * 解析 AMLL TTML 文档为标准歌词数组及 LRC/YRC 文本
 * @param {string} xmlText
 * @param {{ bgVocalMode?: "ignore" | "inline" | "separate" }} [opts]
 */
export function parseAmllTtml(xmlText, { bgVocalMode = "ignore" } = {}) {
  const mode = ["ignore", "inline", "separate"].includes(bgVocalMode) ? bgVocalMode : "ignore";
  if (!xmlText || typeof xmlText !== "string" || !xmlText.includes("<")) {
    return {
      ok: false,
      lines: [],
      hasKaraoke: false,
      hasTranslation: false,
      hasRomanization: false,
      lrc: "",
      yrc: "",
      tlyric: "",
      romalrc: "",
    };
  }

  const root = parseSimpleXml(xmlText);
  const bodies = findElementsByLocalTag(root, "body");
  const pNodes = bodies.length > 0 ? findElementsByLocalTag(bodies[0], "p") : findElementsByLocalTag(root, "p");

  const collected = [];
  let order = 0;

  for (let i = 0; i < pNodes.length; i++) {
    const p = pNodes[i];
    const parsed = parseLyricContainer(p, { allowNestedBg: true });
    const hasMainText = Boolean(parsed.originalLyric);
    const hasBg = parsed.bgEntries.length > 0;
    if (!hasMainText && !hasBg) continue;

    if (hasMainText) {
      const row = {
        _order: order++,
        time: parsed.time,
        duration: parsed.duration,
        originalLyric: parsed.originalLyric,
      };
      if (parsed.dynamicLyric && parsed.dynamicLyric.length > 0) {
        row.dynamicLyric = parsed.dynamicLyric;
        row.dynamicLyricTime = parsed.dynamicLyric[0].time;
      }
      if (parsed.translatedLyric) row.translatedLyric = parsed.translatedLyric;
      if (parsed.romanLyric) row.romanLyric = parsed.romanLyric;

      if (hasBg && mode === "inline") {
        for (let b = 0; b < parsed.bgEntries.length; b++) {
          const bg = parsed.bgEntries[b];
          if (!bg.originalLyric) continue;
          const wrappedBg = ensureParens(bg.originalLyric);
          row.originalLyric = `${row.originalLyric} ${wrappedBg}`;

          if (row.dynamicLyric) {
            const bgWords = bg.dynamicLyric
              ? wrapWordsWithParensIfNeeded(bg.dynamicLyric, bg.time)
              : [makeWordItem(wrappedBg, bg.time || row.time + row.duration, bg.duration || 0)];
            if (bgWords.length > 0) {
              const lastMain = row.dynamicLyric[row.dynamicLyric.length - 1];
              if (lastMain && !/\s$/.test(lastMain.word)) {
                lastMain.word += " ";
                lastMain.endsWithSpace = true;
              }
              row.dynamicLyric = row.dynamicLyric.concat(bgWords);
              const lastAll = row.dynamicLyric[row.dynamicLyric.length - 1];
              const newEnd = lastAll.time + lastAll.duration;
              if (newEnd > row.time + row.duration) {
                row.duration = Math.max(row.duration, newEnd - row.time);
              }
            }
          }

          if (bg.translatedLyric) {
            const wrappedTr = ensureParens(bg.translatedLyric);
            row.translatedLyric = row.translatedLyric
              ? `${row.translatedLyric} ${wrappedTr}`
              : wrappedTr;
          }
          if (bg.romanLyric) {
            const wrappedRo = ensureParens(bg.romanLyric);
            row.romanLyric = row.romanLyric ? `${row.romanLyric} ${wrappedRo}` : wrappedRo;
          }
        }
      }

      collected.push(row);
    }

    if (hasBg && mode === "separate") {
      for (let b = 0; b < parsed.bgEntries.length; b++) {
        const bg = parsed.bgEntries[b];
        if (!bg.originalLyric) continue;
        const wrappedBg = ensureParens(bg.originalLyric);
        const bgRow = {
          _order: order++,
          time: bg.time || parsed.time,
          duration: bg.duration,
          originalLyric: wrappedBg,
        };
        if (bg.dynamicLyric && bg.dynamicLyric.length > 0) {
          const wrappedWords = wrapWordsWithParensIfNeeded(bg.dynamicLyric, bgRow.time);
          bgRow.dynamicLyric = wrappedWords;
          bgRow.dynamicLyricTime = wrappedWords[0].time;
        }
        if (bg.translatedLyric) bgRow.translatedLyric = ensureParens(bg.translatedLyric);
        if (bg.romanLyric) bgRow.romanLyric = ensureParens(bg.romanLyric);
        collected.push(bgRow);
      }
    }
  }

  if (collected.length === 0) {
    return {
      ok: false,
      lines: [],
      hasKaraoke: false,
      hasTranslation: false,
      hasRomanization: false,
      lrc: "",
      yrc: "",
      tlyric: "",
      romalrc: "",
    };
  }

  collected.sort((a, b) => (a.time !== b.time ? a.time - b.time : a._order - b._order));

  const lines = [];
  for (let i = 0; i < collected.length; i++) {
    const cur = collected[i];
    const next = collected[i + 1];
    let dur = cur.duration;
    if (!(dur > 0)) {
      dur = next ? Math.max(0, next.time - cur.time) : 5000;
    }
    const clean = {
      time: cur.time,
      duration: dur,
      originalLyric: cur.originalLyric,
    };
    if (Array.isArray(cur.dynamicLyric) && cur.dynamicLyric.length > 0) {
      clean.dynamicLyric = cur.dynamicLyric;
      clean.dynamicLyricTime = cur.dynamicLyric[0].time;
    }
    if (cur.translatedLyric) clean.translatedLyric = cur.translatedLyric;
    if (cur.romanLyric) clean.romanLyric = cur.romanLyric;
    lines.push(clean);
  }

  const hasKaraoke = lines.some((l) => Array.isArray(l.dynamicLyric) && l.dynamicLyric.length > 0);
  const hasTranslation = lines.some((l) => Boolean(l.translatedLyric));
  const hasRomanization = lines.some((l) => Boolean(l.romanLyric));

  return {
    ok: true,
    lines,
    hasKaraoke,
    hasTranslation,
    hasRomanization,
    lrc: serializeAmllLinesToLrc(lines),
    yrc: hasKaraoke ? serializeAmllLinesToYrc(lines) : "",
    tlyric: hasTranslation ? serializeAmllLinesToSecondaryLrc(lines, "translatedLyric") : "",
    romalrc: hasRomanization ? serializeAmllLinesToSecondaryLrc(lines, "romanLyric") : "",
  };
}
