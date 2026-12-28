// MSP 风格毛玻璃公共 UI 组件（兼容 CEF 91 / Chromium 91，禁用原生 <select>）

export const PROTOCOL_OPTIONS = [
  { value: "openai-chat", label: "OpenAI Chat (/chat/completions)" },
  { value: "openai-responses", label: "OpenAI Responses (/responses)" },
  { value: "gemini", label: "Google Gemini (streamGenerateContent)" },
  { value: "anthropic", label: "Anthropic Messages (/v1/messages)" },
];

export const PROTOCOL_DEFAULTS = {
  "openai-chat": {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    hint: "兼容 OpenAI、DeepSeek、Ollama、vLLM 及各类中转网关",
  },
  "openai-responses": {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    hint: "适配 OpenAI 新版 Responses API 与兼容服务",
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com",
    model: "gemini-2.5-flash",
    hint: "原生音频理解推荐，自动拼接 /v1beta/models/{model}:streamGenerateContent?alt=sse",
  },
  anthropic: {
    baseUrl: "https://api.anthropic.com",
    model: "claude-3-5-sonnet-latest",
    hint: "自动适配 /v1/messages（支持音频能力取决于上游接口）",
  },
};

export function createBadge(text = "", variant = "") {
  const el = document.createElement("span");
  function set(nextText, nextVariant = "") {
    el.className = "lf-badge" + (nextVariant ? ` lf-${nextVariant}` : "");
    el.textContent = String(nextText ?? "");
  }
  set(text, variant);
  return { el, set };
}

export function createCard(title = "", headerRightEl = null) {
  const el = document.createElement("div");
  el.className = "lf-card";

  let titleEl = null;
  if (title || headerRightEl) {
    const headerEl = document.createElement("div");
    headerEl.className = "lf-card-header";
    titleEl = document.createElement("div");
    titleEl.className = "lf-card-title";
    titleEl.textContent = title;
    headerEl.appendChild(titleEl);
    if (headerRightEl) headerEl.appendChild(headerRightEl);
    el.appendChild(headerEl);
  }

  return {
    el,
    setTitle(nextTitle) {
      if (titleEl) titleEl.textContent = String(nextTitle ?? "");
    },
  };
}

export function createRow(title, desc = "", controlEl = null, { stack = false, badgeEl = null } = {}) {
  const el = document.createElement("div");
  el.className = "lf-row" + (stack ? " lf-row-stack" : "");

  const labelEl = document.createElement("div");
  labelEl.className = "lf-label";

  const titleWrap = document.createElement("div");
  titleWrap.className = badgeEl ? "lf-label-inline" : "";
  const strong = document.createElement("strong");
  strong.textContent = String(title ?? "");
  titleWrap.appendChild(strong);
  if (badgeEl) titleWrap.appendChild(badgeEl);
  labelEl.appendChild(titleWrap);

  const small = document.createElement("small");
  small.textContent = String(desc ?? "");
  if (!desc) small.style.display = "none";
  labelEl.appendChild(small);

  el.appendChild(labelEl);
  if (controlEl) el.appendChild(controlEl);

  return {
    el,
    labelEl,
    setTitle(nextTitle) {
      strong.textContent = String(nextTitle ?? "");
    },
    setDesc(nextDesc) {
      const s = String(nextDesc ?? "");
      small.textContent = s;
      small.style.display = s ? "" : "none";
    },
  };
}

export function createSwitch(checked, onChange, { disabled = false } = {}) {
  const el = document.createElement("label");
  el.className = "lf-switch" + (disabled ? " is-disabled" : "");

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = Boolean(checked);
  input.disabled = Boolean(disabled);

  const slider = document.createElement("span");
  slider.className = "lf-switch-slider";

  input.addEventListener("change", function () {
    if (disabled) return;
    if (typeof onChange === "function") onChange(input.checked);
  });

  el.appendChild(input);
  el.appendChild(slider);

  return {
    el,
    input,
    setChecked(v) {
      input.checked = Boolean(v);
    },
    setDisabled(d) {
      input.disabled = Boolean(d);
      el.classList.toggle("is-disabled", Boolean(d));
    },
  };
}

export function createButton(text, onClick, { variant = "", small = false, disabled = false } = {}) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className =
    "lf-btn" +
    (variant ? ` lf-btn-${variant}` : "") +
    (small ? " lf-btn-sm" : "");
  btn.textContent = String(text ?? "");
  btn.disabled = Boolean(disabled);
  if (typeof onClick === "function") {
    btn.addEventListener("click", onClick);
  }
  return btn;
}

/**
 * MSP 自定义毛玻璃下拉菜单（规避 CEF 91 原生 <select> 弹出位置偏移）
 */
const selectCloseHandlers = new Set();
let boundSelectDoc = null;

function ensureSelectDocClickHandler() {
  if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
  if (boundSelectDoc === document) return;
  boundSelectDoc = document;
  document.addEventListener("click", function (e) {
    const handlers = Array.from(selectCloseHandlers);
    for (let i = 0; i < handlers.length; i++) {
      handlers[i](e);
    }
  });
}

export function createGlassSelect(initialOptions, initialValue, onChange, { width = "" } = {}) {
  const selWrap = document.createElement("div");
  selWrap.className = "lf-select";
  if (width) selWrap.style.minWidth = width;

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "lf-select-trigger";

  const textEl = document.createElement("span");
  textEl.className = "lf-select-text";

  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  arrow.setAttribute("class", "lf-select-arrow");
  arrow.setAttribute("viewBox", "0 0 12 12");
  arrow.setAttribute("fill", "none");
  arrow.setAttribute("stroke", "currentColor");
  arrow.setAttribute("stroke-width", "1.8");
  arrow.setAttribute("stroke-linecap", "round");
  arrow.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M2.5 4.5L6 8l3.5-3.5");
  arrow.appendChild(path);

  trigger.appendChild(textEl);
  trigger.appendChild(arrow);

  const menu = document.createElement("div");
  menu.className = "lf-select-menu";

  selWrap.appendChild(trigger);
  selWrap.appendChild(menu);

  let options = Array.isArray(initialOptions) ? initialOptions.slice() : [];
  let selectedVal = String(initialValue ?? "");

  function render() {
    const cur = options.find((o) => String(o.value) === selectedVal) || options[0];
    if (cur) {
      selectedVal = String(cur.value);
      textEl.textContent = cur.label;
    } else {
      textEl.textContent = "";
    }
    menu.textContent = "";
    for (let i = 0; i < options.length; i++) {
      const opt = options[i];
      const isActive = String(opt.value) === selectedVal;
      const item = document.createElement("div");
      item.className = "lf-select-option" + (isActive ? " active" : "");

      const labelSpan = document.createElement("span");
      labelSpan.textContent = opt.label;
      item.appendChild(labelSpan);

      if (isActive) {
        const tick = document.createElement("span");
        tick.textContent = "✓";
        item.appendChild(tick);
      }

      item.addEventListener("click", function (e) {
        e.stopPropagation();
        const nextVal = String(opt.value);
        selWrap.classList.remove("open");
        if (nextVal !== selectedVal) {
          selectedVal = nextVal;
          render();
          if (typeof onChange === "function") onChange(selectedVal);
        }
      });
      menu.appendChild(item);
    }
  }

  trigger.addEventListener("click", function (e) {
    e.stopPropagation();
    if (trigger.disabled) return;
    const willOpen = !selWrap.classList.contains("open");
    const openMenus = document.querySelectorAll(".lf-settings .lf-select.open");
    for (let i = 0; i < openMenus.length; i++) {
      openMenus[i].classList.remove("open");
    }
    if (willOpen) {
      const rect = selWrap.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      selWrap.classList.toggle("open-up", spaceBelow < 180 && rect.top > spaceBelow);
      selWrap.classList.add("open");
    }
  });

  let everConnected = Boolean(selWrap.isConnected);
  function onDocClick(e) {
    if (selWrap.isConnected) {
      everConnected = true;
    } else if (everConnected) {
      selectCloseHandlers.delete(onDocClick);
      return;
    }
    if (!selWrap.contains(e.target)) {
      selWrap.classList.remove("open");
    }
  }
  ensureSelectDocClickHandler();
  selectCloseHandlers.add(onDocClick);

  render();
  return {
    el: selWrap,
    getValue: () => selectedVal,
    setValue(v) {
      selectedVal = String(v ?? "");
      render();
    },
    setOptions(newOptions, newValue) {
      options = Array.isArray(newOptions) ? newOptions.slice() : [];
      if (newValue !== undefined) selectedVal = String(newValue);
      render();
    },
    setDisabled(d) {
      trigger.disabled = Boolean(d);
      selWrap.classList.toggle("is-disabled", Boolean(d));
      if (d) selWrap.classList.remove("open");
    },
  };
}

export function createRange(min, max, step, initialVal, formatLabel, onCommit) {
  const box = document.createElement("div");
  box.className = "lf-range-wrap";

  const range = document.createElement("input");
  range.type = "range";
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  const clamped = Math.min(max, Math.max(min, Number(initialVal) || min));
  range.value = String(clamped);

  const valEl = document.createElement("span");
  valEl.className = "lf-range-val";

  function syncVisual() {
    const v = Number(range.value);
    const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    range.style.setProperty("--lf-pct", `${pct}%`);
    valEl.textContent = formatLabel(v);
  }

  range.addEventListener("input", syncVisual);
  range.addEventListener("change", function () {
    syncVisual();
    if (typeof onCommit === "function") onCommit(Number(range.value));
  });

  syncVisual();
  box.appendChild(range);
  box.appendChild(valEl);
  return {
    el: box,
    input: range,
    setValue(v) {
      const next = Math.min(max, Math.max(min, Number(v) || min));
      range.value = String(next);
      syncVisual();
    },
  };
}

export function createTextInput({ value = "", placeholder = "", type = "text", onCommit, width = "" } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "lf-input-group";
  if (width) wrap.style.width = width;

  const input = document.createElement("input");
  input.type = type;
  input.className = "lf-input";
  input.value = String(value ?? "");
  input.placeholder = String(placeholder ?? "");
  input.spellcheck = false;

  let timer = 0;
  function commit() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (typeof onCommit === "function") onCommit(input.value);
  }

  input.addEventListener("input", function () {
    if (timer) clearTimeout(timer);
    timer = setTimeout(commit, 320);
  });
  input.addEventListener("change", commit);
  input.addEventListener("blur", commit);

  wrap.appendChild(input);
  return {
    el: wrap,
    input,
    getValue: () => input.value,
    setValue(v) {
      input.value = String(v ?? "");
    },
  };
}

export function createSecretInput({ value = "", placeholder = "sk-...", onCommit, width = "" } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "lf-input-group";
  if (width) wrap.style.width = width;

  const input = document.createElement("input");
  input.type = "password";
  input.className = "lf-input";
  input.value = String(value ?? "");
  input.placeholder = String(placeholder ?? "");
  input.spellcheck = false;
  input.autocomplete = "off";

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "lf-eye-btn";
  toggleBtn.textContent = "显示";

  toggleBtn.addEventListener("click", function () {
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    toggleBtn.textContent = showing ? "显示" : "隐藏";
  });

  let timer = 0;
  function commit() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (typeof onCommit === "function") onCommit(input.value);
  }

  input.addEventListener("input", function () {
    if (timer) clearTimeout(timer);
    timer = setTimeout(commit, 320);
  });
  input.addEventListener("change", commit);
  input.addEventListener("blur", commit);

  wrap.appendChild(input);
  wrap.appendChild(toggleBtn);

  return {
    el: wrap,
    input,
    getValue: () => input.value,
    setValue(v) {
      input.value = String(v ?? "");
    },
  };
}

export const THINKING_LEVEL_OPTIONS = [
  { value: "off", label: "关闭（推荐 · 显式关闭思考）" },
  { value: "low", label: "低（轻度思考）" },
  { value: "medium", label: "中（均衡思考）" },
  { value: "high", label: "高（深度思考）" },
  { value: "auto", label: "跟随模型默认（不传思考参数）" },
];

/**
 * 方案 A 独立端点表单（协议 / Base URL / API Key 显隐切换 / 模型名 / 思考等级）
 */
export function createEndpointForm({ endpoint = {}, onChange }) {
  const container = document.createElement("div");

  function getCur() {
    return Object.assign(
      {
        protocol: "openai-chat",
        baseUrl: "",
        apiKey: "",
        model: "",
        thinkingLevel: "off",
      },
      endpoint || {}
    );
  }

  function emitPatch(patch) {
    endpoint = Object.assign(getCur(), patch);
    if (typeof onChange === "function") onChange(Object.assign({}, endpoint));
  }

  const cur = getCur();
  const protoMeta = PROTOCOL_DEFAULTS[cur.protocol] || PROTOCOL_DEFAULTS["openai-chat"];

  const protoSelect = createGlassSelect(
    PROTOCOL_OPTIONS,
    cur.protocol,
    function (val) {
      const prevMeta = PROTOCOL_DEFAULTS[endpoint.protocol] || {};
      const nextMeta = PROTOCOL_DEFAULTS[val] || PROTOCOL_DEFAULTS["openai-chat"];
      const nextPatch = { protocol: val };
      // 若当前 baseUrl/model 为空或仍为旧协议默认值，则自动切为新协议默认占位值
      if (!endpoint.baseUrl || endpoint.baseUrl === prevMeta.baseUrl) {
        nextPatch.baseUrl = nextMeta.baseUrl;
        baseUrlInput.setValue(nextMeta.baseUrl);
      }
      if (!endpoint.model || endpoint.model === prevMeta.model) {
        nextPatch.model = nextMeta.model;
        modelInput.setValue(nextMeta.model);
      }
      baseUrlRow.setDesc(nextMeta.hint);
      baseUrlInput.input.placeholder = nextMeta.baseUrl;
      modelInput.input.placeholder = nextMeta.model;
      emitPatch(nextPatch);
    },
    { width: "260px" }
  );
  const protoRow = createRow("接口协议", "统一通过 Native WinHTTP 流式通道请求，绕过 CORS 并兼容系统/自定义代理", protoSelect.el);

  const baseUrlInput = createTextInput({
    value: cur.baseUrl,
    placeholder: protoMeta.baseUrl,
    onCommit: (val) => emitPatch({ baseUrl: val.trim() }),
  });
  const baseUrlRow = createRow("Base URL", protoMeta.hint, baseUrlInput.el);

  const apiKeyInput = createSecretInput({
    value: cur.apiKey,
    placeholder: "填写 API Key（本机服务端可留空）",
    onCommit: (val) => emitPatch({ apiKey: val.trim() }),
  });
  const apiKeyRow = createRow("API Key", "仅保存在本地配置目录与 localStorage，不会上传至第三方", apiKeyInput.el);

  const modelInput = createTextInput({
    value: cur.model,
    placeholder: protoMeta.model,
    onCommit: (val) => emitPatch({ model: val.trim() }),
  });
  const modelRow = createRow("模型名称", "不做前端白名单限制，直接发送对应协议请求", modelInput.el);

  const thinkingSelect = createGlassSelect(
    THINKING_LEVEL_OPTIONS,
    cur.thinkingLevel || "off",
    function (val) {
      emitPatch({ thinkingLevel: val });
    },
    { width: "260px" }
  );
  const thinkingRow = createRow(
    "思考等级",
    "默认为「关闭」并显式传递关闭参数（避免默认开启思考的模型浪费耗时）；若接口不支持该参数，关闭档会自动回退不传",
    thinkingSelect.el
  );

  container.appendChild(protoRow.el);
  container.appendChild(baseUrlRow.el);
  container.appendChild(apiKeyRow.el);
  container.appendChild(modelRow.el);
  container.appendChild(thinkingRow.el);

  return {
    el: container,
    update(nextEndpoint) {
      endpoint = Object.assign(
        { protocol: "openai-chat", baseUrl: "", apiKey: "", model: "", thinkingLevel: "off" },
        nextEndpoint || {}
      );
      const m = PROTOCOL_DEFAULTS[endpoint.protocol] || PROTOCOL_DEFAULTS["openai-chat"];
      protoSelect.setValue(endpoint.protocol);
      baseUrlInput.setValue(endpoint.baseUrl || "");
      baseUrlInput.input.placeholder = m.baseUrl;
      baseUrlRow.setDesc(m.hint);
      apiKeyInput.setValue(endpoint.apiKey || "");
      modelInput.setValue(endpoint.model || "");
      modelInput.input.placeholder = m.model;
      thinkingSelect.setValue(endpoint.thinkingLevel || "off");
    },
  };
}

/**
 * 可编辑提示词 + 只读输出格式约束预览 + 恢复默认按钮
 */
export function createPromptEditor({
  label = "提示词模板",
  desc = "",
  value = "",
  defaultText = "",
  readonlyConstraint = "",
  onSave,
  onReset,
}) {
  const wrap = document.createElement("div");

  const headerEl = document.createElement("div");
  headerEl.className = "lf-label";
  const strong = document.createElement("strong");
  strong.textContent = label;
  const small = document.createElement("small");
  small.textContent = desc;
  if (!desc) small.style.display = "none";
  headerEl.appendChild(strong);
  headerEl.appendChild(small);

  const textarea = document.createElement("textarea");
  textarea.className = "lf-textarea";
  textarea.spellcheck = false;

  const footer = document.createElement("div");
  footer.className = "lf-prompt-footer";
  const tip = document.createElement("small");
  tip.style.opacity = "0.66";
  tip.textContent = "失去焦点或停止输入后自动保存；留空或恢复默认将使用内置模板";
  const resetBtn = createButton("恢复默认", function () {
    curValue = "";
    textarea.value = curDefault;
    if (typeof onReset === "function") onReset();
    else if (typeof onSave === "function") onSave("");
  }, { small: true });
  footer.appendChild(tip);
  footer.appendChild(resetBtn);

  const readonlyBox = document.createElement("div");
  readonlyBox.className = "lf-readonly-box";
  const readonlyTitle = document.createElement("div");
  readonlyTitle.className = "lf-readonly-title";
  readonlyTitle.textContent = "只读输出格式约束（运行时自动拼接在系统提示词末尾，不可编辑）";
  const readonlyPre = document.createElement("pre");
  readonlyPre.className = "lf-readonly-text";
  readonlyBox.appendChild(readonlyTitle);
  readonlyBox.appendChild(readonlyPre);

  let curValue = String(value ?? "");
  let curDefault = String(defaultText ?? "");

  function syncDisplay() {
    textarea.value = curValue ? curValue : curDefault;
    readonlyPre.textContent = String(readonlyConstraint ?? "");
    readonlyBox.style.display = readonlyConstraint ? "" : "none";
  }

  let saveTimer = 0;
  function commit() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = 0;
    }
    const raw = textarea.value;
    const nextStored = !raw.trim() || raw.trim() === curDefault.trim() ? "" : raw;
    curValue = nextStored;
    if (typeof onSave === "function") onSave(nextStored);
  }

  textarea.addEventListener("input", function () {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(commit, 350);
  });
  textarea.addEventListener("blur", commit);

  wrap.appendChild(headerEl);
  wrap.appendChild(textarea);
  wrap.appendChild(footer);
  wrap.appendChild(readonlyBox);

  syncDisplay();

  return {
    el: wrap,
    setContent({ label: l, desc: d, value: v, defaultText: def, readonlyConstraint: ro }) {
      if (l !== undefined) strong.textContent = String(l);
      if (d !== undefined) {
        small.textContent = String(d);
        small.style.display = d ? "" : "none";
      }
      if (def !== undefined) curDefault = String(def ?? "");
      if (v !== undefined) curValue = String(v ?? "");
      if (ro !== undefined) readonlyConstraint = String(ro ?? "");
      syncDisplay();
    },
  };
}
