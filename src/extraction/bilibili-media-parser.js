const crypto = require("crypto");

function createBilibiliMediaSnapshotScript() {
  return `
    (() => {
      const candidates = [];
      const seen = new Set();

      function cleanText(value) {
        return String(value || "").replace(/\\s+/g, " ").trim();
      }

      function resolveUrl(value) {
        if (!value) {
          return "";
        }

        try {
          return new URL(value, window.location.href).toString();
        } catch {
          return String(value || "");
        }
      }

      function addCandidate(item) {
        const url = resolveUrl(
          item.url || item.baseUrl || item.base_url || item.backupUrl || ""
        );

        if (!/^https?:\\/\\//i.test(url) || seen.has(url)) {
          return;
        }

        seen.add(url);
        const rawBackupUrls =
          item.backupUrls || item.backup_url || item.backupUrl || [];
        const backupUrls = Array.isArray(rawBackupUrls)
          ? rawBackupUrls
          : [rawBackupUrls];

        candidates.push({
          kind: item.kind || "unknown",
          url,
          backupUrls: backupUrls
            .map(resolveUrl)
            .filter(Boolean),
          qualityId: item.qualityId || item.id || null,
          width: Number(item.width || 0) || null,
          height: Number(item.height || 0) || null,
          bandwidth: Number(item.bandwidth || 0) || null,
          codecs: item.codecs || "",
          mimeType: item.mimeType || item.mime_type || "",
          frameRate: item.frameRate || item.frame_rate || "",
          size: Number(item.size || 0) || 0,
          durationMs: Number(item.durationMs || item.length || 0) || null,
          source: item.source || "bilibili-playinfo"
        });
      }

      function addDashItems(items, kind, durationMs) {
        for (const item of Array.isArray(items) ? items : []) {
          addCandidate({ ...item, kind, durationMs: item.durationMs || durationMs });
        }
      }

      function readPlayInfo() {
        let playInfo = window.__playinfo__ || null;

        if (typeof playInfo === "string") {
          try {
            playInfo = JSON.parse(playInfo);
          } catch {
            playInfo = null;
          }
        }

        const payload = playInfo && (playInfo.data || playInfo.result || playInfo);
        const dash = payload && payload.dash;

        if (dash) {
          const durationMs = Number(payload.timelength || 0) ||
            Number(dash.duration || 0) * 1000 || null;
          addDashItems(dash.video, "video", durationMs);
          addDashItems(dash.audio, "audio", durationMs);

          if (dash.dolby && dash.dolby.audio) {
            addDashItems(
              Array.isArray(dash.dolby.audio)
                ? dash.dolby.audio
                : [dash.dolby.audio],
              "audio",
              durationMs
            );
          }

          if (dash.flac && dash.flac.audio) {
            addDashItems([dash.flac.audio], "audio", durationMs);
          }
        }

        for (const item of (payload && payload.durl) || []) {
          addCandidate({
            ...item,
            kind: "muxed",
            mimeType: "video/mp4",
            source: "bilibili-durl"
          });
        }

        return Boolean(playInfo);
      }

      function addObservedResources() {
        for (const entry of performance.getEntriesByType("resource") || []) {
          const url = entry && entry.name ? entry.name : "";
          let isMediaResource = false;

          try {
            const parsed = new URL(url);
            isMediaResource = /(^|\\.)bilivideo\\.(?:com|cn)$/i.test(parsed.hostname) ||
              /\\.(?:m4s|mp4|m4a|aac)$/i.test(parsed.pathname);
          } catch {
            isMediaResource = false;
          }

          if (!isMediaResource) {
            continue;
          }

          addCandidate({
            url,
            kind: "unknown",
            source: "performance-resource"
          });
        }
      }

      function addVideoElementSources() {
        for (const video of Array.from(document.querySelectorAll("video"))) {
          for (const value of [
            video.currentSrc,
            video.src,
            ...Array.from(video.querySelectorAll("source")).map(
              (source) => source.src || source.getAttribute("src")
            )
          ]) {
            if (value && !String(value).startsWith("blob:")) {
              addCandidate({
                url: value,
                kind: "unknown",
                source: "video-element"
              });
            }
          }
        }
      }

      const playInfoFound = readPlayInfo();
      addObservedResources();
      addVideoElementSources();

      const titleElement = document.querySelector(
        "h1.video-title, h1[title], .video-info-title, .media-title"
      );

      return {
        url: window.location.href || "",
        title: cleanText(
          (titleElement && (titleElement.getAttribute("title") || titleElement.textContent)) ||
            document.title ||
            ""
        ).replace(/_哔哩哔哩_bilibili\\s*$/i, ""),
        candidates,
        debug: {
          playInfoFound,
          candidateCount: candidates.length,
          videoElementCount: document.querySelectorAll("video").length
        }
      };
    })();
  `;
}

function normalizeBilibiliMediaCandidates(
  snapshotCandidates = [],
  catCatchCandidates = []
) {
  const merged = new Map();

  for (const raw of [...snapshotCandidates, ...catCatchCandidates]) {
    const item = normalizeCandidate(raw);

    if (!item.url || isBlockedBilibiliResourceUrl(item.url)) {
      continue;
    }

    const existing = merged.get(item.url);
    merged.set(item.url, existing ? mergeCandidate(existing, item) : item);
  }

  return Array.from(merged.values())
    .filter((item) => item.kind !== "unknown" || looksLikeBilibiliMedia(item))
    .map((item) => ({
      ...item,
      id: createCandidateId(item)
    }))
    .sort(compareCandidates);
}

function normalizeCandidate(raw = {}) {
  const url = String(raw.url || raw.baseUrl || raw.base_url || "");
  const mimeType = String(raw.mimeType || raw.mime_type || raw.type || "")
    .toLowerCase();
  const ext = normalizeExtension(raw.ext, url, mimeType);
  const kind = normalizeCandidateKind(raw.kind, mimeType, ext, raw.source);
  const bandwidth = normalizePositiveNumber(raw.bandwidth);
  const width = normalizePositiveNumber(raw.width);
  const height = normalizePositiveNumber(raw.height);
  const size = normalizePositiveNumber(raw.size) || 0;

  return {
    id: "",
    kind,
    url,
    backupUrls: Array.isArray(raw.backupUrls)
      ? raw.backupUrls.map(String).filter(Boolean)
      : [],
    qualityId: raw.qualityId || raw.id || null,
    width,
    height,
    bandwidth,
    codecs: String(raw.codecs || ""),
    mimeType,
    ext,
    frameRate: String(raw.frameRate || ""),
    size,
    durationMs: normalizePositiveNumber(raw.durationMs),
    source: String(raw.source || "cat-catch"),
    name: String(raw.name || ""),
    requestHeaders: normalizeHeaders(raw.requestHeaders),
    cookie: String(raw.cookie || "")
  };
}

function mergeCandidate(left, right) {
  const preferRightKind = left.kind === "unknown" && right.kind !== "unknown";

  return {
    ...left,
    ...right,
    kind: preferRightKind ? right.kind : left.kind,
    backupUrls: Array.from(
      new Set([...(left.backupUrls || []), ...(right.backupUrls || [])])
    ),
    qualityId: left.qualityId || right.qualityId,
    width: left.width || right.width,
    height: left.height || right.height,
    bandwidth: left.bandwidth || right.bandwidth,
    codecs: left.codecs || right.codecs,
    mimeType: left.mimeType || right.mimeType,
    ext: left.ext || right.ext,
    frameRate: left.frameRate || right.frameRate,
    size: left.size || right.size,
    durationMs: left.durationMs || right.durationMs,
    requestHeaders:
      Object.keys(right.requestHeaders || {}).length > 0
        ? right.requestHeaders
        : left.requestHeaders,
    cookie: right.cookie || left.cookie,
    source:
      right.source === "cat-catch" || right.source === "cat-catch-webrequest"
        ? right.source
        : left.source
  };
}

function normalizeCandidateKind(value, mimeType, ext, source) {
  const kind = String(value || "").toLowerCase();

  if (["video", "audio", "muxed"].includes(kind)) {
    return kind;
  }

  if (mimeType.startsWith("audio/") || ["m4a", "aac", "mp3", "opus", "weba"].includes(ext)) {
    return "audio";
  }

  if (mimeType.startsWith("video/")) {
    return /bilibili-durl/i.test(String(source || "")) ? "muxed" : "video";
  }

  return "unknown";
}

function normalizeExtension(value, url, mimeType) {
  const provided = String(value || "").toLowerCase().replace(/^\./, "");

  if (provided) {
    return provided;
  }

  try {
    const match = new URL(url).pathname.match(/\.([a-z0-9]+)$/i);

    if (match) {
      return match[1].toLowerCase();
    }
  } catch {
    // Fall through to MIME inference.
  }

  if (mimeType.includes("mp4")) {
    return mimeType.startsWith("audio/") ? "m4a" : "mp4";
  }

  return "";
}

function normalizeHeaders(value) {
  if (!value || typeof value !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([name, item]) => name && item !== undefined && item !== null)
      .map(([name, item]) => [String(name).toLowerCase(), String(item)])
  );
}

function normalizePositiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function looksLikeBilibiliMedia(item) {
  try {
    const url = new URL(item.url);

    return /(^|\.)bilivideo\.(?:com|cn)$/i.test(url.hostname) ||
      /\.(?:m4s|mp4|m4a|aac)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function isBlockedBilibiliResourceUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();

    return /(^|\.)data\.bilibili\.com$/.test(hostname) ||
      /(^|\.)cm\.bilibili\.com$/.test(hostname) ||
      /(^|\.)api\.bilibili\.com$/.test(hostname) ||
      /^\/log(?:\/|$)/i.test(url.pathname);
  } catch {
    return true;
  }
}

function createCandidateId(item) {
  return `media-${crypto
    .createHash("sha256")
    .update(`${item.kind}|${item.url}`)
    .digest("hex")
    .slice(0, 16)}`;
}

function compareCandidates(left, right) {
  const kindOrder = { audio: 0, video: 1, muxed: 2, unknown: 3 };
  const kindDifference =
    (kindOrder[left.kind] ?? 9) - (kindOrder[right.kind] ?? 9);

  if (kindDifference !== 0) {
    return kindDifference;
  }

  if (left.kind === "video" || left.kind === "muxed") {
    return (right.height || 0) - (left.height || 0) ||
      (right.bandwidth || 0) - (left.bandwidth || 0);
  }

  return (right.bandwidth || 0) - (left.bandwidth || 0) ||
    (right.size || 0) - (left.size || 0);
}

module.exports = {
  createBilibiliMediaSnapshotScript,
  isBlockedBilibiliResourceUrl,
  normalizeBilibiliMediaCandidates
};
