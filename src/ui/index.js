// UI 模块入口：样式表注入与设置面板构造

import { createSettingsPanel } from "./settings-panel.js";

const STYLE_ID = "lyricforge-style";

/**
 * 从 <pluginPath>/style.css 读取样式并注入 <style id="lyricforge-style">
 */
export async function injectStyleSheet(pluginPath) {
  if (typeof document === "undefined") return false;
  if (document.getElementById(STYLE_ID)) return true;

  const base = String(pluginPath || globalThis.plugin?.pluginPath || "").replace(/[\\/]+$/, "");
  if (!base) return false;
  const stylePath = `${base}/style.css`;

  let css = "";
  try {
    if (typeof betterncm_native !== "undefined" && betterncm_native.fs?.readFileText) {
      css = betterncm_native.fs.readFileText(stylePath) || "";
    }
  } catch {}

  if (!css && typeof betterncm !== "undefined" && betterncm.fs?.readFileText) {
    try {
      css = (await betterncm.fs.readFileText(stylePath)) || "";
    } catch {}
  }

  if (!css) return false;
  if (document.getElementById(STYLE_ID)) return true;

  const el = document.createElement("style");
  el.id = STYLE_ID;
  el.textContent = css;
  (document.head || document.documentElement).appendChild(el);
  return true;
}

/**
 * BetterNCM onConfig 设置界面构造入口（导出签名严格匹配 SPEC §4.9）
 */
export function buildConfigUI({
  getConfig,
  updateConfig,
  saveConfig,
  models,
  cache,
  nativeBridge,
  publicApi,
  getPublicApi,
  events,
}) {
  return createSettingsPanel({
    getConfig,
    updateConfig,
    saveConfig,
    models,
    cache,
    nativeBridge,
    publicApi,
    getPublicApi,
    events,
  });
}
