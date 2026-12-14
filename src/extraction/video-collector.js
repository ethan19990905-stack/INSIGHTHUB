const crypto = require("crypto");

function createVideoSnapshotScript() {
  return `
    (() => {
      function cleanText(value) {
        return String(value || "").replace(/\\s+/g, " ").trim();
      }

      function isVisible(element) {
        if (!element) {
          return false;
        }

        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);

        return (
          rect.width > 120 &&
          rect.height > 120 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < window.innerHeight &&
          rect.left < window.innerWidth &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity || 1) > 0.05
        );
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

      function videoSource(video) {
        const sources = Array.from(video.querySelectorAll("source"))
          .map((source) => source.src || source.getAttribute("src"))
          .filter(Boolean);
        const src = video.currentSrc || video.src || video.getAttribute("src") || sources[0] || "";

        return {
          src: resolveUrl(src),
          currentSrc: resolveUrl(video.currentSrc || ""),
          rawSrc: video.getAttribute("src") || "",
          sourceList: sources.map(resolveUrl)
        };
      }

      function normalizeCandidateUrl(value) {
        let text = String(value || "")
          .replace(/\\\\u0026/g, "&")
          .replace(/\\\\u002F/g, "/")
          .replace(/\\u0026/g, "&")
          .replace(/\\u002F/g, "/")
          .replace(/&amp;/g, "&")
          .replace(/\\\\\\//g, "/")
          .trim();

        for (let index = 0; index < 2; index += 1) {
          try {
            const decoded = decodeURIComponent(text);

            if (decoded === text) {
              break;
            }

            text = decoded;
          } catch {
            break;
          }
        }

        return resolveUrl(text);
      }

      function looksLikeVideoUrl(value) {
        const text = String(value || "").toLowerCase();

        if (!/^https?:\\/\\//.test(text)) {
          return false;
        }

        if (/\\.(jpg|jpeg|png|webp|gif|svg|css|js)(?:$|[?#])/.test(text)) {
          return false;
        }

        return (
          /\\.(mp4|m3u8|mov|m4v|m4s|ts)(?:$|[?#])/.test(text) ||
          /video|stream|media|play|m3u8|mp4|xhscdn|xhs/.test(text)
        );
      }

      function pushCandidate(list, value, reason) {
        const url = normalizeCandidateUrl(value);

        if (!looksLikeVideoUrl(url)) {
          return;
        }

        if (list.some((item) => item.url === url)) {
          return;
        }

        list.push({ url, reason });
      }

      function collectVideoCandidates() {
        const candidates = [];

        for (const entry of performance.getEntriesByType("resource") || []) {
          const name = entry && entry.name ? entry.name : "";
          const initiator = entry && entry.initiatorType ? entry.initiatorType : "";

          if (
            initiator === "video" ||
            initiator === "media" ||
            looksLikeVideoUrl(name)
          ) {
            pushCandidate(candidates, name, "performance-resource");
          }
        }

        const storages = [];

        try {
          storages.push(window.localStorage);
        } catch {
          // Ignore inaccessible storage.
        }

        try {
          storages.push(window.sessionStorage);
        } catch {
          // Ignore inaccessible storage.
        }

        for (const storage of storages) {
          for (let index = 0; index < storage.length; index += 1) {
            const key = storage.key(index);
            pushUrlsFromText(candidates, storage.getItem(key), "browser-storage");
          }
        }

        for (const script of Array.from(document.scripts || [])) {
          pushUrlsFromText(candidates, script.textContent || "", "script-state");
        }

        pushUrlsFromText(
          candidates,
          document.documentElement ? document.documentElement.innerHTML : "",
          "document-html"
        );

        return candidates;
      }

      function pushUrlsFromText(candidates, text, reason) {
        const raw = String(text || "");

        if (!raw || !/http|video|stream|m3u8|mp4|xhscdn|xhs/i.test(raw)) {
          return;
        }

        const normalized = raw
          .replace(/\\\\u0026/g, "&")
          .replace(/\\\\u002F/g, "/")
          .replace(/\\u0026/g, "&")
          .replace(/\\u002F/g, "/")
          .replace(/&amp;/g, "&")
          .replace(/\\\\\\//g, "/");
        const directMatches = normalized.match(/https?:\\/\\/[^"'\\s<>\\\\]+/g) || [];
        const escapedMatches = normalized.match(/https?:\\\\\\/\\\\\\/[^"'\\s<>]+/g) || [];

        for (const match of directMatches) {
          pushCandidate(candidates, match, reason);
        }

        for (const match of escapedMatches) {
          pushCandidate(candidates, match.replace(/\\\\\\//g, "/"), reason);
        }
      }

      function rankCandidate(item) {
        const url = String(item.url || "").toLowerCase();
        let score = 0;

        if (/\\.mp4(?:$|[?#])/.test(url)) {
          score += 80;
        }

        if (/\\.m3u8(?:$|[?#])/.test(url)) {
          score += 70;
        }

        if (/xhscdn|sns-video|video/.test(url)) {
          score += 40;
        }

        if (/snapshot|cover|poster|image|avatar|comment/.test(url)) {
          score -= 60;
        }

        if (item.reason === "performance-resource") {
          score += 20;
        }

        return score;
      }

      function ancestorText(element) {
        const ancestors = [];
        let current = element;

        while (current && ancestors.length < 4) {
          ancestors.push([
            current.className,
            current.id,
            current.getAttribute && current.getAttribute("aria-label")
          ].join(" "));
          current = current.parentElement;
        }

        return ancestors.join(" ").toLowerCase();
      }

      function scoreVideo(video) {
        if (!isVisible(video)) {
          return -1;
        }

        const rect = video.getBoundingClientRect();
        const text = ancestorText(video);
        let score = rect.width * rect.height / 10000;

        if (/note|media|player|video|swiper|carousel/.test(text)) {
          score += 25;
        }

        if (/comment|评论|avatar|emoji|表情|recommend|推荐|sidebar|侧边/.test(text)) {
          score -= 60;
        }

        if (rect.left < window.innerWidth * 0.72) {
          score += 20;
        }

        return score;
      }

      function describeElement(element) {
        if (!element) {
          return "";
        }

        return [
          element.tagName ? element.tagName.toLowerCase() : "",
          element.id ? "#" + element.id : "",
          element.className ? "." + String(element.className).trim().replace(/\\s+/g, ".").slice(0, 140) : ""
        ].join("");
      }

      const videos = Array.from(document.querySelectorAll("video"))
        .map((video) => ({
          video,
          score: scoreVideo(video)
        }))
        .filter((item) => item.score >= 0)
        .sort((a, b) => b.score - a.score);
      const selected = videos[0] ? videos[0].video : null;
      const source = selected ? videoSource(selected) : {};
      const candidates = collectVideoCandidates()
        .sort((a, b) => rankCandidate(b) - rankCandidate(a));
      const sourceList = Array.from(new Set([
        ...(source.sourceList || []),
        ...candidates.map((item) => item.url)
      ]));
      const rect = selected ? selected.getBoundingClientRect() : null;
      const duration = selected && Number.isFinite(selected.duration)
        ? selected.duration
        : null;
      const signature = [
        source.src || "",
        duration || "",
        rect ? Math.round(rect.width) : "",
        rect ? Math.round(rect.height) : ""
      ].join("|");

      return {
        videoFound: Boolean(selected),
        src: source.src || "",
        currentSrc: source.currentSrc || "",
        rawSrc: source.rawSrc || "",
        sourceList,
        duration,
        paused: selected ? selected.paused : null,
        muted: selected ? selected.muted : null,
        rect: rect
          ? {
              x: Math.max(0, Math.round(rect.x)),
              y: Math.max(0, Math.round(rect.y)),
              width: Math.max(1, Math.round(rect.width)),
              height: Math.max(1, Math.round(rect.height))
            }
          : null,
        signature,
        debug: {
          videoCount: videos.length,
          selector: describeElement(selected),
          ancestorText: selected ? ancestorText(selected).slice(0, 300) : "",
          candidates: videos.slice(0, 5).map((item) => ({
            score: item.score,
            selector: describeElement(item.video),
            source: videoSource(item.video).src
          })),
          videoUrlCandidates: candidates.slice(0, 10)
        }
      };
    })();
  `;
}

function normalizeVideoSnapshot(snapshot, index = 0) {
  const src = snapshot && snapshot.src ? snapshot.src : "";
  const signature = snapshot && snapshot.signature ? snapshot.signature : src;
  const hash = crypto
    .createHash("sha256")
    .update([src, signature, index].join("|"))
    .digest("hex")
    .slice(0, 16);

  return {
    id: `video-${index + 1}`,
    index,
    src,
    currentSrc: snapshot.currentSrc || "",
    rawSrc: snapshot.rawSrc || "",
    sourceList: snapshot.sourceList || [],
    duration: snapshot.duration || null,
    rect: snapshot.rect || null,
    hash,
    transcriptionText: "",
    transcriptionStatus: "pending",
    localPath: "",
    materializedMethod: "",
    error: null,
    debug: snapshot.debug || {}
  };
}

module.exports = {
  createVideoSnapshotScript,
  normalizeVideoSnapshot
};
