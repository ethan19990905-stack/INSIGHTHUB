const fs = require("fs");
const path = require("path");

const DEFAULT_MAX_HISTORY_ITEMS = 500;
const GENERIC_XIAOHONGSHU_TITLES = new Set([
  "小红书",
  "小红书 - 你的生活兴趣社区",
  "小红书 - 你的生活兴趣社区 - xiaohongshu"
]);

class BrowsingHistoryStore {
  constructor(options = {}) {
    const filePath =
      options.filePath || path.join(getUserDataPath(), "browsing-history.json");

    this.filePath = filePath;
    this.maxItems = Number(options.maxItems || DEFAULT_MAX_HISTORY_ITEMS);
  }

  addVisit(visit) {
    const normalized = normalizeVisit(visit);

    if (!normalized) {
      return this.list();
    }

    const history = this.readRaw();
    const existingIndex = history.findIndex((item) => {
      return createHistoryKey(item.url) === createHistoryKey(normalized.url);
    });

    if (existingIndex >= 0) {
      const existing = history.splice(existingIndex, 1)[0];
      history.unshift(mergeHistoryVisit(existing, normalized));
    } else {
      history.unshift({
        id: createHistoryId(normalized),
        ...normalized
      });
    }

    this.atomicWrite(history.slice(0, this.maxItems));
    return this.list();
  }

  list(options = {}) {
    const date = normalizeDate(options.date);
    const items = this.readRaw();
    const filteredItems = date
      ? items.filter((item) => item.date === date)
      : items;
    const dates = Array.from(
      new Set(items.map((item) => item.date).filter(Boolean))
    );

    return {
      items: filteredItems,
      dates
    };
  }

  clearByDate(date) {
    const normalizedDate = normalizeDate(date);

    if (!normalizedDate) {
      return {
        clearedCount: 0,
        ...this.list()
      };
    }

    const items = this.readRaw();
    const nextItems = items.filter((item) => item.date !== normalizedDate);
    const clearedCount = items.length - nextItems.length;

    this.atomicWrite(nextItems);

    return {
      clearedCount,
      ...this.list()
    };
  }

  clearAll() {
    const items = this.readRaw();

    this.atomicWrite([]);

    return {
      clearedCount: items.length,
      ...this.list()
    };
  }

  readRaw() {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }

    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      return normalizeHistoryItems(raw);
    } catch (error) {
      console.warn("[History] Failed to read browsing history:", error);
      return [];
    }
  }

  atomicWrite(payload) {
    fs.mkdirSync(path.dirname(this.filePath), {
      recursive: true
    });

    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2));
    fs.renameSync(tempPath, this.filePath);
  }
}

function getUserDataPath() {
  const { app } = require("electron");
  return app.getPath("userData");
}

function normalizeHistoryItems(value) {
  const items = (Array.isArray(value) ? value : [])
    .map(normalizeVisit)
    .filter(Boolean)
    .sort((a, b) => {
      return new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime();
    });
  const seen = new Map();

  for (const item of items) {
    const key = createHistoryKey(item.url);
    const existing = seen.get(key);

    seen.set(key, existing ? mergeHistoryVisit(existing, item) : {
      id: createHistoryId(item),
      ...item
    });
  }

  return Array.from(seen.values()).sort((a, b) => {
    return new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime();
  });
}

function normalizeVisit(visit) {
  if (!visit || typeof visit !== "object") {
    return null;
  }

  const url = normalizeUrl(visit.url);

  if (!url || isIgnoredHistoryUrl(url)) {
    return null;
  }

  const visitedAt = normalizeVisitedAt(visit.visitedAt);

  return {
    url,
    title: String(visit.title || "").trim(),
    visitedAt,
    date: normalizeDate(visit.date) || getLocalDateKey(visitedAt)
  };
}

function normalizeUrl(value) {
  const text = String(value || "").trim();

  if (!text) {
    return "";
  }

  try {
    const url = new URL(text);

    if (!["http:", "https:"].includes(url.protocol)) {
      return "";
    }

    url.hash = "";
    if (url.pathname.length > 1) {
      url.pathname = url.pathname.replace(/\/+$/g, "");
    }

    return url.toString();
  } catch {
    return "";
  }
}

function isIgnoredHistoryUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = url.pathname.replace(/\/+$/g, "") || "/";

    if (host !== "xiaohongshu.com") {
      return false;
    }

    return pathname === "/" || pathname === "/explore";
  } catch {
    return true;
  }
}

function normalizeVisitedAt(value) {
  const date = value ? new Date(value) : new Date();

  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }

  return date.toISOString();
}

function normalizeDate(value) {
  const text = String(value || "").trim();

  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function getLocalDateKey(value) {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function createHistoryId(visit) {
  return Buffer.from(`${visit.visitedAt}|${visit.url}`)
    .toString("base64")
    .replace(/=+$/g, "");
}

function createHistoryKey(value) {
  try {
    const url = new URL(value);
    url.hash = "";

    if (url.pathname.length > 1) {
      url.pathname = url.pathname.replace(/\/+$/g, "");
    }

    return url.toString();
  } catch {
    return String(value || "");
  }
}

function mergeHistoryVisit(existing, incoming) {
  const latest = isIncomingNewer(existing, incoming) ? incoming : existing;
  const earlier = latest === incoming ? existing : incoming;
  const title = chooseHistoryTitle(earlier.title, latest.title);

  return {
    ...earlier,
    ...latest,
    id: createHistoryId(latest),
    title
  };
}

function isIncomingNewer(existing, incoming) {
  const existingTime = new Date(existing.visitedAt).getTime();
  const incomingTime = new Date(incoming.visitedAt).getTime();

  return incomingTime >= existingTime;
}

function chooseHistoryTitle(previousTitle, nextTitle) {
  const previous = String(previousTitle || "").trim();
  const next = String(nextTitle || "").trim();

  if (isSpecificHistoryTitle(next)) {
    return next;
  }

  if (isSpecificHistoryTitle(previous)) {
    return previous;
  }

  return next || previous;
}

function isSpecificHistoryTitle(value) {
  const title = String(value || "").trim();

  return Boolean(title && !GENERIC_XIAOHONGSHU_TITLES.has(title));
}

module.exports = {
  BrowsingHistoryStore,
  getLocalDateKey
};
