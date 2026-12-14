const http = require("http");

const CAT_CATCH_BRIDGE_PORT = 51377;
const MAX_CAPTURED_ITEMS = 200;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

class CatCatchBridge {
  constructor({ port = CAT_CATCH_BRIDGE_PORT } = {}) {
    this.port = port;
    this.server = null;
    this.items = [];
    this.attachedSessions = new WeakSet();
    this.pageUrlGetters = new WeakMap();
    this.requestHeaders = new Map();
  }

  start() {
    if (this.server) {
      return;
    }

    this.server = http.createServer((request, response) => {
      this.handleRequest(request, response);
    });
    this.server.on("error", (error) => {
      console.error("[CatCatch] Bridge server error:", error.message);
    });
    this.server.listen(this.port, "127.0.0.1", () => {
      console.log(`[CatCatch] Bridge listening on 127.0.0.1:${this.port}`);
    });
  }

  stop() {
    if (!this.server) {
      return;
    }

    this.server.close();
    this.server = null;
  }

  attachToSession(electronSession, { getPageUrl } = {}) {
    if (!electronSession) {
      return;
    }

    if (typeof getPageUrl === "function") {
      this.pageUrlGetters.set(electronSession, getPageUrl);
    } else {
      this.pageUrlGetters.delete(electronSession);
    }

    if (this.attachedSessions.has(electronSession)) {
      return;
    }

    this.attachedSessions.add(electronSession);
    electronSession.webRequest.onSendHeaders(
      {
        urls: ["<all_urls>"]
      },
      (details) => {
        this.requestHeaders.set(
          details.id,
          normalizeHeaderMap(details.requestHeaders)
        );
      }
    );
    electronSession.webRequest.onResponseStarted(
      {
        urls: ["<all_urls>"]
      },
      (details) => {
        this.captureFromWebRequest(details, {
          getPageUrl: this.pageUrlGetters.get(electronSession)
        });
        this.requestHeaders.delete(details.id);
      }
    );
    electronSession.webRequest.onErrorOccurred(
      {
        urls: ["<all_urls>"]
      },
      (details) => {
        this.requestHeaders.delete(details.id);
      }
    );
    console.log("[CatCatch] Electron webRequest capture attached.");
  }

  captureFromWebRequest(details, { getPageUrl } = {}) {
    const requestHeaders = this.requestHeaders.get(details.id) || {};
    const responseHeaders = normalizeHeaderMap(details.responseHeaders);
    const type = responseHeaders["content-type"] || "";
    const size = Number(responseHeaders["content-length"] || 0);
    const ext = extensionFromUrlOrType(details.url, type);
    const pageUrl = safelyReadPageUrl(getPageUrl);
    const item = {
      source: "cat-catch-webrequest",
      capturedAt: Date.now(),
      url: details.url,
      name: fileNameFromUrl(details.url),
      ext,
      type,
      size,
      tabId: null,
      requestId: details.id || "",
      initiator: details.initiator || requestHeaders.referer || pageUrl,
      webUrl: pageUrl,
      title: "",
      requestHeaders,
      cookie: requestHeaders.cookie || ""
    };

    if (!isUsefulMedia(item)) {
      return;
    }

    this.items.push(item);
    this.items = dedupeItems(this.items).slice(-MAX_CAPTURED_ITEMS);
    console.log("[CatCatch] Captured media candidate", {
      ext: item.ext,
      type: item.type,
      url: item.url,
      webUrl: item.webUrl
    });
  }

  getCandidatesForPage(pageUrl) {
    const normalizedPageUrl = String(pageUrl || "");
    const candidates = this.items
      .filter((item) => {
        if (!normalizedPageUrl) {
          return true;
        }

        return mediaMatchesPage(item, normalizedPageUrl);
      })
      .sort((a, b) => videoCandidateScore(b) - videoCandidateScore(a));

    return candidates;
  }

  clearForPage(pageUrl) {
    const normalizedPageUrl = String(pageUrl || "");

    if (!normalizedPageUrl) {
      this.items = [];
      return;
    }

    this.items = this.items.filter((item) => {
      return !mediaMatchesPage(item, normalizedPageUrl);
    });
  }

  handleRequest(request, response) {
    setCorsHeaders(response);

    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }

    if (request.method !== "POST" || request.url !== "/cat-catch/media") {
      response.writeHead(404, {
        "Content-Type": "application/json"
      });
      response.end(JSON.stringify({ ok: false }));
      return;
    }

    let body = "";
    request.on("data", (chunk) => {
      body += chunk.toString();

      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        const item = normalizeCatCatchItem(payload);

        if (item && isUsefulMedia(item)) {
          this.items.push(item);
          this.items = dedupeItems(this.items).slice(-MAX_CAPTURED_ITEMS);
          console.log("[CatCatch] Captured media candidate", {
            ext: item.ext,
            type: item.type,
            url: item.url,
            webUrl: item.webUrl
          });
        }

        response.writeHead(200, {
          "Content-Type": "application/json"
        });
        response.end(JSON.stringify({ ok: true }));
      } catch (error) {
        response.writeHead(400, {
          "Content-Type": "application/json"
        });
        response.end(JSON.stringify({ ok: false, error: error.message }));
      }
    });
  }
}

function safelyReadPageUrl(getPageUrl) {
  if (typeof getPageUrl !== "function") {
    return "";
  }

  try {
    return String(getPageUrl() || "");
  } catch {
    return "";
  }
}

function normalizeCatCatchItem(payload) {
  const info = payload && payload.info ? payload.info : {};
  const url = String(info.url || "");

  if (!url) {
    return null;
  }

  return {
    source: "cat-catch",
    capturedAt: Number(payload.capturedAt || Date.now()),
    url,
    name: info.name || "",
    ext: String(info.ext || "").toLowerCase(),
    type: String(info.type || "").toLowerCase(),
    size: Number(info.size || 0),
    tabId: info.tabId || null,
    requestId: info.requestId || "",
    initiator: info.initiator || "",
    webUrl: info.webUrl || "",
    title: info.title || "",
    requestHeaders: normalizeHeaderMap(info.requestHeaders),
    cookie: info.cookie || ""
  };
}

function normalizeHeaderMap(value) {
  if (!value) {
    return {};
  }

  if (!Array.isArray(value)) {
    if (!value || typeof value !== "object") {
      return {};
    }

    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        String(key).toLowerCase(),
        String(item || "")
      ])
    );
  }

  const headers = {};

  for (const header of value) {
    if (!header || !header.name) {
      continue;
    }

    headers[String(header.name).toLowerCase()] = String(header.value || "");
  }

  return headers;
}

function isUsefulMedia(item) {
  const sourceText = [
    item.url,
    item.webUrl,
    item.initiator
  ].join(" ");

  if (
    !/xiaohongshu\.com|xhscdn|sns-video|xhs|bilibili\.com|b23\.tv|bilivideo\.(?:com|cn)/i.test(
      sourceText
    )
  ) {
    return false;
  }

  if (isDefinitelyNonMedia(item)) {
    return false;
  }

  return videoCandidateScore(item) >= 70;
}

function videoCandidateScore(item) {
  const url = String(item.url || "").toLowerCase();
  const urlPath = mediaUrlPath(url);
  const type = String(item.type || "").toLowerCase();
  const ext = String(item.ext || "").toLowerCase();
  let score = 0;

  if (type.startsWith("video/") || type.includes("mpegurl")) {
    score += 80;
  }

  if (type.startsWith("audio/")) {
    score += 80;
  }

  if (["mp4", "m3u8", "mov", "m4v", "m4s", "ts"].includes(ext)) {
    score += 70;
  }

  if (["m4a", "aac", "mp3", "opus", "weba"].includes(ext)) {
    score += 70;
  }

  if (/\.(mp4|m3u8|mov|m4v|m4s|ts|m4a|aac|mp3|opus|weba)$/i.test(urlPath)) {
    score += 70;
  }

  if (/sns-video|bilivideo|video|stream|media|play/i.test(urlPath)) {
    score += 40;
  }

  if (/snapshot|cover|poster|image|avatar|comment|png|jpg|jpeg|webp|gif/i.test(url)) {
    score -= 90;
  }

  if (item.size > 1024 * 1024) {
    score += 10;
  }

  return score;
}

function isDefinitelyNonMedia(item) {
  const url = String(item.url || "").toLowerCase();
  const urlPath = mediaUrlPath(url);
  const type = String(item.type || "").toLowerCase();
  const ext = String(item.ext || "").toLowerCase();

  try {
    const parsed = new URL(url);

    if (
      /(^|\.)data\.bilibili\.com$/.test(parsed.hostname) ||
      /(^|\.)cm\.bilibili\.com$/.test(parsed.hostname) ||
      /(^|\.)api\.bilibili\.com$/.test(parsed.hostname) ||
      /^\/log(?:\/|$)/i.test(parsed.pathname)
    ) {
      return true;
    }
  } catch {
    return true;
  }

  if (["js", "css", "json", "png", "jpg", "jpeg", "webp", "gif", "svg", "ico", "woff", "woff2"].includes(ext)) {
    return true;
  }

  if (
    type.includes("javascript") ||
    type.includes("text/css") ||
    type.includes("application/json") ||
    type.startsWith("image/") ||
    type.startsWith("font/")
  ) {
    return true;
  }

  return /\.(js|css|json|png|jpg|jpeg|webp|gif|svg|ico|woff2?)$/i.test(urlPath);
}

function mediaUrlPath(value) {
  try {
    const url = new URL(value);
    return `${url.hostname}${url.pathname}`.toLowerCase();
  } catch {
    return String(value || "").split(/[?#]/, 1)[0].toLowerCase();
  }
}

function extensionFromUrlOrType(url, type) {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]+)$/i);

    if (match) {
      return match[1].toLowerCase();
    }
  } catch {
    // Fall through to content type.
  }

  const normalizedType = String(type || "").toLowerCase();

  if (normalizedType.includes("mpegurl")) {
    return "m3u8";
  }

  if (normalizedType.startsWith("video/")) {
    return normalizedType.split("/")[1] || "";
  }

  if (normalizedType.startsWith("audio/")) {
    return normalizedType.split("/")[1] || "";
  }

  return "";
}

function fileNameFromUrl(url) {
  try {
    const pathname = new URL(url).pathname;
    const pieces = pathname.split("/").filter(Boolean);

    return pieces[pieces.length - 1] || "";
  } catch {
    return "";
  }
}

function dedupeItems(items) {
  const seen = new Set();
  const result = [];

  for (const item of items) {
    const key = item.url;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(item);
  }

  return result;
}

function sameSupportedPlatformHost(a, b) {
  try {
    const left = new URL(a);
    const right = new URL(b);
    const leftPlatform = platformForHostname(left.hostname);
    const rightPlatform = platformForHostname(right.hostname);

    return Boolean(leftPlatform && leftPlatform === rightPlatform);
  } catch {
    return false;
  }
}

function mediaMatchesPage(item, pageUrl) {
  const normalizedPage = normalizePageUrl(pageUrl);
  const normalizedWebUrl = normalizePageUrl(item && item.webUrl);
  const normalizedInitiator = normalizePageUrl(item && item.initiator);

  if (
    normalizedPage &&
    (normalizedWebUrl === normalizedPage || normalizedInitiator === normalizedPage)
  ) {
    return true;
  }

  const pagePlatform = platformForUrl(pageUrl);

  if (pagePlatform === "bilibili") {
    return Boolean(
      !normalizedWebUrl &&
        !normalizedInitiator &&
        sameSupportedPlatformHost(item && item.url, pageUrl)
    );
  }

  return (
    sameSupportedPlatformHost(item && item.webUrl, pageUrl) ||
    sameSupportedPlatformHost(item && item.initiator, pageUrl)
  );
}

function normalizePageUrl(value) {
  try {
    const url = new URL(value);
    url.hash = "";

    if (url.pathname.length > 1) {
      url.pathname = url.pathname.replace(/\/+$/g, "");
    }

    return url.toString();
  } catch {
    return "";
  }
}

function platformForUrl(value) {
  try {
    return platformForHostname(new URL(value).hostname);
  } catch {
    return "";
  }
}

function platformForHostname(hostname) {
  const value = String(hostname || "").toLowerCase();

  if (/xiaohongshu\.com$|xhscdn\.com$/.test(value)) {
    return "xiaohongshu";
  }

  if (/bilibili\.com$|b23\.tv$|bilivideo\.(?:com|cn)$/.test(value)) {
    return "bilibili";
  }

  return "";
}

const isUsefulXiaohongshuMedia = isUsefulMedia;

function setCorsHeaders(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

module.exports = {
  CAT_CATCH_BRIDGE_PORT,
  CatCatchBridge,
  extensionFromUrlOrType,
  isUsefulMedia,
  isUsefulXiaohongshuMedia,
  normalizeCatCatchItem,
  videoCandidateScore
};
