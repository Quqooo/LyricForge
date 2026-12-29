// 手动歌词编辑浮层（MSP 毛玻璃风格 + 实时语法高亮 + 保存后联动触发选项，兼容 Chrome 91）

import { createBadge, createButton } from "./components.js";
import {
  parseEditedLyrics,
  tokenizeDocumentForHighlight,
} from "../core/lyric-editor-codec.js";

function appendTextNodeSafe(parent, text) {
  if (!text) return;
  if (typeof document !== "undefined" && typeof document.createTextNode === "function") {
    parent.appendChild(document.createTextNode(text));
  } else {
    const span = document.createElement("span");
    span.textContent = text;
    parent.appendChild(span);
  }
}

function renderHighlightedCode(codeEl, rawText) {
  codeEl.textContent = "";
  const text = String(rawText ?? "");
  const docTokens = tokenizeDocumentForHighlight(text);
  const frag =
    typeof document !== "undefined" && typeof document.createDocumentFragment === "function"
      ? document.createDocumentFragment()
      : codeEl;

  for (let i = 0; i < docTokens.length; i++) {
    const tokens = docTokens[i];
    for (let j = 0; j < tokens.length; j++) {
      const tok = tokens[j];
      if (!tok.text) continue;
      if (tok.type === "text") {
        appendTextNodeSafe(frag, tok.text);
      } else {
        const span = document.createElement("span");
        span.className = `lf-tok-${tok.type}`;
        span.textContent = tok.text;
        frag.appendChild(span);
      }
    }
    if (i < docTokens.length - 1) {
      appendTextNodeSafe(frag, "\n");
    }
  }

  // 仅当末尾以换行结尾时补一个空格，使空尾行高度与 textarea 严格一致且不额外多出一行
  if (text.endsWith("\n")) {
    appendTextNodeSafe(frag, " ");
  }

  if (frag !== codeEl) {
    codeEl.appendChild(frag);
  }
}

function createCheckOption(labelText, defaultChecked) {
  const label = document.createElement("label");
  label.className = "lf-check";

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = Boolean(defaultChecked);

  const box = document.createElement("span");
  box.className = "lf-check-box";

  if (typeof document.createElementNS === "function") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "lf-check-icon");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M2.2 6.2L4.9 8.9L9.8 3.2");
    svg.appendChild(path);
    box.appendChild(svg);
  }

  const text = document.createElement("span");
  text.className = "lf-check-label";
  text.textContent = labelText;

  label.appendChild(input);
  label.appendChild(box);
  label.appendChild(text);

  return {
    el: label,
    input,
    isChecked: () => Boolean(input.checked),
  };
}

let activeModalClose = null;

export function openLyricEditorModal({
  title = "",
  artist = "",
  songId = "",
  initialText = "",
  onSave,
  onClose,
} = {}) {
  if (typeof document === "undefined") return null;

  if (typeof activeModalClose === "function") {
    try {
      activeModalClose();
    } catch {}
    activeModalClose = null;
  }

  const backdrop = document.createElement("div");
  backdrop.className = "lf-modal-backdrop";

  const dialog = document.createElement("div");
  dialog.className = "lf-modal lf-lyric-editor-modal";

  // ── 顶部标题区 ──────────────────────────────────────────────────────────────
  const head = document.createElement("div");
  head.className = "lf-modal-head";

  const headInfo = document.createElement("div");
  headInfo.className = "lf-modal-title-wrap";

  const titleRow = document.createElement("div");
  titleRow.className = "lf-modal-title-row";
  const h3 = document.createElement("h3");
  h3.className = "lf-modal-title";
  h3.textContent = "编辑歌词";
  const modeBadge = createBadge("逐句时间轴", "ok");
  titleRow.appendChild(h3);
  titleRow.appendChild(modeBadge.el);

  const sub = document.createElement("div");
  sub.className = "lf-modal-sub";
  const songLabel = title || (songId ? `歌曲 #${songId}` : "当前歌曲");
  sub.textContent = artist ? `${songLabel} · ${artist}` : songLabel;

  headInfo.appendChild(titleRow);
  headInfo.appendChild(sub);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "lf-modal-close";
  closeBtn.textContent = "×";
  closeBtn.setAttribute("aria-label", "关闭");

  head.appendChild(headInfo);
  head.appendChild(closeBtn);

  // ── 统计与语法提示栏 ────────────────────────────────────────────────────────
  const metaBar = document.createElement("div");
  metaBar.className = "lf-editor-meta";

  const statsEl = document.createElement("div");
  statsEl.className = "lf-editor-stats";

  const legendEl = document.createElement("div");
  legendEl.className = "lf-editor-legend";
  legendEl.textContent = "语法：[mm:ss.xxx] 原文，同时间戳第二行自动识别为译文";

  metaBar.appendChild(statsEl);
  metaBar.appendChild(legendEl);

  // ── 语法高亮双层编辑区（高亮 pre + 透明 textarea 叠层）───────────────────────
  const stage = document.createElement("div");
  stage.className = "lf-editor-stage";

  const highlightPre = document.createElement("pre");
  highlightPre.className = "lf-editor-highlight";
  highlightPre.setAttribute("aria-hidden", "true");

  const highlightCode = document.createElement("code");
  highlightCode.className = "lf-editor-code";
  highlightPre.appendChild(highlightCode);

  const textarea = document.createElement("textarea");
  textarea.className = "lf-editor-input";
  textarea.spellcheck = false;
  textarea.autocomplete = "off";
  textarea.placeholder = "[00:00.000]在此输入或修改歌词…";
  textarea.value = String(initialText ?? "");

  stage.appendChild(highlightPre);
  stage.appendChild(textarea);

  // 通过内联 !important 锁定 pre/code/textarea 完全一致的字体与行高，防止主题全局字体规则覆盖导致选区与文字错位
  const lockedEditorFont = '"Microsoft YaHei UI", "Segoe UI", sans-serif';
  const lockedNodes = [highlightPre, highlightCode, textarea];
  for (let i = 0; i < lockedNodes.length; i++) {
    const st = lockedNodes[i].style;
    if (st && typeof st.setProperty === "function") {
      st.setProperty("font-family", lockedEditorFont, "important");
      st.setProperty("font-size", "13px", "important");
      st.setProperty("font-weight", "400", "important");
      st.setProperty("font-style", "normal", "important");
      st.setProperty("line-height", "24px", "important");
      st.setProperty("font-variant-numeric", "tabular-nums", "important");
      st.setProperty("letter-spacing", "0", "important");
    }
  }

  // ── 告警 / 错误提示栏 ───────────────────────────────────────────────────────
  const errorEl = document.createElement("div");
  errorEl.className = "lf-editor-error";
  errorEl.style.display = "none";

  // ── 底部操作栏（三项保存触发开关 + 取消/保存）────────────────────────────────
  const footer = document.createElement("div");
  footer.className = "lf-modal-footer";

  const triggersWrap = document.createElement("div");
  triggersWrap.className = "lf-editor-triggers";

  const triggersLabel = document.createElement("span");
  triggersLabel.className = "lf-editor-triggers-label";
  triggersLabel.textContent = "保存后触发";

  const chkTranslate = createCheckOption("翻译", false);
  const chkRomanize = createCheckOption("音译", false);
  const chkAlign = createCheckOption("对齐", true);

  triggersWrap.appendChild(triggersLabel);
  triggersWrap.appendChild(chkTranslate.el);
  triggersWrap.appendChild(chkRomanize.el);
  triggersWrap.appendChild(chkAlign.el);

  const btnGroup = document.createElement("div");
  btnGroup.className = "lf-modal-actions";

  let closed = false;
  let saving = false;
  const origSnapshot = String(initialText ?? "");

  function showError(msg) {
    const s = String(msg || "");
    errorEl.textContent = s;
    errorEl.style.display = s ? "" : "none";
  }

  function syncHighlightAndStats() {
    const val = textarea.value;
    renderHighlightedCode(highlightCode, val);
    const parsed = parseEditedLyrics(val);
    const st = parsed.stats;
    modeBadge.set(st.unsynced ? "无时间轴" : "逐句时间轴", st.unsynced ? "muted" : "ok");

    const parts = [`原词 ${st.originalCount} 句`];
    if (st.blankCount > 0) parts.push(`空行 ${st.blankCount} 处`);
    if (st.translatedCount > 0) parts.push(`译文 ${st.translatedCount} 句`);
    if (st.warningCount > 0) {
      parts.push(`格式提示 ${st.warningCount} 处`);
      statsEl.className = "lf-editor-stats has-warn";
    } else {
      statsEl.className = "lf-editor-stats";
    }
    statsEl.textContent = parts.join(" · ");

    if (parsed.warnings.length > 0) {
      showError(parsed.warnings[0].message);
      errorEl.className = "lf-editor-error is-warn";
    } else {
      showError("");
      errorEl.className = "lf-editor-error";
    }
  }

  function syncScroll() {
    highlightPre.scrollTop = textarea.scrollTop;
    highlightPre.scrollLeft = textarea.scrollLeft;
  }

  function close() {
    if (closed) return;
    closed = true;
    if (activeModalClose === close) activeModalClose = null;
    if (typeof document.removeEventListener === "function") {
      document.removeEventListener("keydown", onKeyDown, true);
    }
    backdrop.remove();
    if (typeof onClose === "function") {
      try {
        onClose();
      } catch {}
    }
  }

  async function handleSave() {
    if (saving || closed) return;
    const raw = textarea.value;
    const parsed = parseEditedLyrics(raw);
    if (!parsed.lines || parsed.stats.originalCount === 0) {
      errorEl.className = "lf-editor-error";
      showError("歌词内容不能为空，请至少保留一行有效原词");
      return;
    }

    saving = true;
    saveBtn.disabled = true;
    cancelBtn.disabled = true;
    saveBtn.textContent = "保存中…";
    showError("");

    try {
      const options = {
        triggerTranslate: chkTranslate.isChecked(),
        triggerRomanize: chkRomanize.isChecked(),
        triggerAlign: chkAlign.isChecked(),
      };
      const res = typeof onSave === "function" ? await onSave(raw, options, parsed) : { ok: true };
      if (res && res.ok === false) {
        errorEl.className = "lf-editor-error";
        showError(res.error || "保存歌词失败");
        saving = false;
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        saveBtn.textContent = "保存";
        return;
      }
      close();
    } catch (err) {
      errorEl.className = "lf-editor-error";
      showError(err?.message || String(err || "保存歌词失败"));
      saving = false;
      saveBtn.disabled = false;
      cancelBtn.disabled = false;
      saveBtn.textContent = "保存";
    }
  }

  const cancelBtn = createButton("取消", close);
  const saveBtn = createButton("保存", handleSave, { variant: "primary" });

  btnGroup.appendChild(cancelBtn);
  btnGroup.appendChild(saveBtn);

  footer.appendChild(triggersWrap);
  footer.appendChild(btnGroup);

  dialog.appendChild(head);
  dialog.appendChild(metaBar);
  dialog.appendChild(stage);
  dialog.appendChild(errorEl);
  dialog.appendChild(footer);
  backdrop.appendChild(dialog);

  textarea.addEventListener("input", () => {
    syncHighlightAndStats();
    syncScroll();
  });
  textarea.addEventListener("scroll", syncScroll);

  closeBtn.addEventListener("click", close);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop && !saving && textarea.value === origSnapshot) {
      close();
    }
  });

  function onKeyDown(e) {
    if (closed) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (!saving) close();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && String(e.key || "").toLowerCase() === "s") {
      e.preventDefault();
      e.stopPropagation();
      handleSave();
    }
  }
  if (typeof document.addEventListener === "function") {
    document.addEventListener("keydown", onKeyDown, true);
  }

  const mountTarget = document.body || document.documentElement;
  if (mountTarget && typeof mountTarget.appendChild === "function") {
    mountTarget.appendChild(backdrop);
  }

  syncHighlightAndStats();
  activeModalClose = close;

  if (typeof textarea.focus === "function") {
    try {
      textarea.focus();
    } catch {}
  }

  return {
    el: backdrop,
    dialog,
    textarea,
    highlightCode,
    chkTranslate,
    chkRomanize,
    chkAlign,
    saveBtn,
    cancelBtn,
    close,
  };
}
