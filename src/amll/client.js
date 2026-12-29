// AMLL TTML 逐字歌词库客户端（原生 WinHTTP 通道 + 多镜像回退 + 404 短期负缓存 + 切歌取消）

import { createNativeTransport } from "../llm/client.js";

export const AMLL_MIRRORS = {
  dimeta: {
    id: "dimeta",
    label: "Dimeta 镜像（推荐）",
    template: "https://amll.mirror.dimeta.top/api/db/ncm-lyrics/{id}.ttml",
  },
  bikonoo: {
    id: "bikonoo",
    label: "Bikonoo 镜像",
    template: "https://amlldb.bikonoo.com/ncm-lyrics/{id}.ttml",
  },
  gbclstudio: {
    id: "gbclstudio",
    label: "Gbclstudio 镜像",
    template: "https://amll-ttml-db.gbclstudio.cn/ncm-lyrics/{id}.ttml",
  },
  github: {
    id: "github",
    label: "GitHub 官方源",
    template: "https://raw.githubusercontent.com/amll-dev/amll-ttml-db/main/ncm-lyrics/{id}.ttml",
  },
  custom: {
    id: "custom",
    label: "自定义 URL 模板",
    template: "",
  },
};

export const AMLL_MIRROR_OPTIONS = [
  { value: "dimeta", label: AMLL_MIRRORS.dimeta.label },
  { value: "bikonoo", label: AMLL_MIRRORS.bikonoo.label },
  { value: "gbclstudio", label: AMLL_MIRRORS.gbclstudio.label },
  { value: "github", label: AMLL_MIRRORS.github.label },
  { value: "custom", label: AMLL_MIRRORS.custom.label },
];

const NOT_FOUND_TTL_MS = 10 * 60 * 1000; // 404 负缓存 10 分钟，避免切歌反复冲击公益镜像
const MAX_NOT_FOUND_ENTRIES = 500;
const REQUEST_TIMEOUT_MS = 6000;

export function isValidNcmNumericSongId(songId) {
  const s = String(songId || "").trim();
  return /^\d+$/.test(s) && s !== "0";
}

export function buildAmllUrl(songId, mirrorId = "dimeta", customTemplate = "") {
  const sid = String(songId || "").trim();
  if (!isValidNcmNumericSongId(sid)) return "";
  if (mirrorId === "custom") {
    const tpl = String(customTemplate || "").trim();
    if (!tpl) return "";
    if (tpl.indexOf("{id}") >= 0) return tpl.replace(/\{id\}/g, encodeURIComponent(sid));
    if (tpl.indexOf("[NCM_ID]") >= 0) return tpl.replace(/\[NCM_ID\]/g, encodeURIComponent(sid));
    return tpl.endsWith("/") ? `${tpl}${sid}.ttml` : `${tpl}/${sid}.ttml`;
  }
  const spec = AMLL_MIRRORS[mirrorId] || AMLL_MIRRORS.dimeta;
  return spec.template.replace(/\{id\}/g, encodeURIComponent(sid));
}

function getCandidateMirrors(amllCfg = {}) {
  const primary = String(amllCfg.mirror || "dimeta").trim();
  if (primary === "custom") {
    return ["custom"];
  }
  const order = [];
  if (AMLL_MIRRORS[primary] && primary !== "custom") order.push(primary);
  const fallbacks = ["dimeta", "bikonoo", "gbclstudio", "github"];
  for (let i = 0; i < fallbacks.length; i++) {
    if (!order.includes(fallbacks[i])) order.push(fallbacks[i]);
  }
  // 最多尝试首选源 + 1 个备用镜像，避免网络故障时长时间阻塞切歌
  return order.slice(0, 2);
}

function sleepSignal(ms, signal) {
  if (signal && signal.aborted) return Promise.reject(new Error("ABORTED"));
  return new Promise((resolve, reject) => {
    let timer = 0;
    const onAbort = () => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(new Error("ABORTED"));
    };
    timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function nativeHttpGetText({ url, proxy, signal, nativeBridge, transport, timeoutMs = REQUEST_TIMEOUT_MS }) {
  const activeTransport = transport || createNativeTransport(nativeBridge);
  if (signal && signal.aborted) {
    return { ok: false, cancelled: true, status: 0, text: "" };
  }

  const reqPayload = {
    method: "GET",
    url,
    headers: {
      Accept: "application/ttml+xml, application/xml, text/xml, text/plain, */*",
    },
    body: "",
    timeoutMs,
  };
  if (proxy && typeof proxy === "object") {
    reqPayload.proxy = {
      mode: proxy.mode || "system",
      url: proxy.url || "",
    };
  }

  const startRes = await activeTransport.httpStart(reqPayload);
  if (!startRes || !startRes.ok || !(startRes.reqId > 0)) {
    return {
      ok: false,
      status: 0,
      text: "",
      error: (startRes && startRes.error) || "启动原生 HTTP GET 失败",
    };
  }

  const reqId = startRes.reqId;
  let cancelled = false;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    try {
      Promise.resolve(activeTransport.httpCancel(reqId)).catch(() => {});
    } catch {}
  };

  if (signal) {
    if (signal.aborted) {
      triggerCancel();
      return { ok: false, cancelled: true, status: 0, text: "" };
    }
    signal.addEventListener("abort", triggerCancel, { once: true });
  }

  let body = "";
  let status = 0;

  try {
    while (true) {
      if (cancelled || (signal && signal.aborted)) {
        triggerCancel();
        return { ok: false, cancelled: true, status, text: "" };
      }

      const poll = await activeTransport.httpPoll(reqId);
      if (!poll || !poll.ok) {
        return { ok: false, status, text: "", error: (poll && poll.error) || "HTTP 轮询失败" };
      }
      if (typeof poll.status === "number" && poll.status > 0) {
        status = poll.status;
      }
      if (Array.isArray(poll.chunks)) {
        for (let i = 0; i < poll.chunks.length; i++) {
          if (typeof poll.chunks[i] === "string") body += poll.chunks[i];
        }
      }

      const st = poll.state || "";
      if (st === "done") {
        return {
          ok: status >= 200 && status < 300,
          status,
          text: body,
        };
      }
      if (st === "cancelled") {
        return { ok: false, cancelled: true, status, text: "" };
      }
      if (st === "error") {
        return {
          ok: false,
          status,
          text: body,
          error: poll.error || "网络请求失败",
        };
      }

      try {
        await sleepSignal(25, signal);
      } catch {
        triggerCancel();
        return { ok: false, cancelled: true, status, text: "" };
      }
    }
  } finally {
    if (signal) {
      signal.removeEventListener("abort", triggerCancel);
    }
  }
}

export function createAmllClient({ getConfig, nativeBridge, transport } = {}) {
  const notFoundCache = new Map(); // songId -> expiresAt
  const activeControllers = new Map(); // songId -> AbortController
  const inFlight = new Map(); // songId -> Promise

  function markNotFound(songId) {
    const key = String(songId || "");
    if (!key) return;
    if (notFoundCache.size >= MAX_NOT_FOUND_ENTRIES && !notFoundCache.has(key)) {
      const oldest = notFoundCache.keys().next().value;
      if (oldest !== undefined) notFoundCache.delete(oldest);
    }
    notFoundCache.set(key, Date.now() + NOT_FOUND_TTL_MS);
  }

  function isMarkedNotFound(songId) {
    const key = String(songId || "");
    const exp = notFoundCache.get(key);
    if (!exp) return false;
    if (Date.now() > exp) {
      notFoundCache.delete(key);
      return false;
    }
    return true;
  }

  function clearNegativeCache(songId = "") {
    if (songId) notFoundCache.delete(String(songId));
    else notFoundCache.clear();
  }

  function cancelSong(songId) {
    const key = String(songId || "");
    const ctrl = activeControllers.get(key);
    if (ctrl) {
      activeControllers.delete(key);
      try {
        ctrl.abort();
      } catch {}
    }
    inFlight.delete(key);
  }

  function cancelAll() {
    const ctrls = Array.from(activeControllers.values());
    activeControllers.clear();
    inFlight.clear();
    for (let i = 0; i < ctrls.length; i++) {
      try {
        ctrls[i].abort();
      } catch {}
    }
  }

  async function fetchTrackTtml(songId, { force = false } = {}) {
    const sid = String(songId || "").trim();
    if (!isValidNcmNumericSongId(sid)) {
      return { ok: false, notFound: true, reason: "non_numeric_song_id" };
    }
    if (!force && isMarkedNotFound(sid)) {
      return { ok: false, notFound: true, cachedNotFound: true };
    }
    if (inFlight.has(sid)) {
      return inFlight.get(sid);
    }

    const cfg = (typeof getConfig === "function" ? getConfig() : null) || {};
    const amllCfg = cfg.amll || {};
    const candidates = getCandidateMirrors(amllCfg);

    const ctrl = new AbortController();
    activeControllers.set(sid, ctrl);

    const task = (async () => {
      try {
        if (!transport && (!nativeBridge || !nativeBridge.checkNativeAvailable?.())) {
          return { ok: false, reason: "native_unavailable" };
        }

        let lastErr = "";
        for (let i = 0; i < candidates.length; i++) {
          const mirrorId = candidates[i];
          const url = buildAmllUrl(sid, mirrorId, amllCfg.customUrlTemplate);
          if (!url) continue;

          const res = await nativeHttpGetText({
            url,
            proxy: cfg.proxy,
            signal: ctrl.signal,
            nativeBridge,
            transport,
          });

          if (res.cancelled) {
            return { ok: false, cancelled: true };
          }
          if (res.ok && res.text && res.text.indexOf("<tt") >= 0) {
            return {
              ok: true,
              songId: sid,
              mirror: mirrorId,
              ttml: res.text,
            };
          }
          if (res.status === 404) {
            // 明确 404 表示该网易云 ID 尚未收录于 AMLL 词库，直接负缓存并停止后续镜像回退
            markNotFound(sid);
            return { ok: false, notFound: true, status: 404, mirror: mirrorId };
          }
          lastErr = res.error || (res.status ? `HTTP ${res.status}` : "请求失败");
        }
        return { ok: false, reason: "fetch_failed", error: lastErr };
      } finally {
        if (activeControllers.get(sid) === ctrl) {
          activeControllers.delete(sid);
        }
        if (inFlight.get(sid) === task) {
          inFlight.delete(sid);
        }
      }
    })();

    inFlight.set(sid, task);
    return task;
  }

  return {
    fetchTrackTtml,
    clearNegativeCache,
    cancelSong,
    cancelAll,
  };
}
