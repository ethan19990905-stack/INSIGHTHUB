const { BROWSER_AGENT_LIMITS } = require("../shared/constants");
const { createStableKey, normalizeEvidenceText } = require("./text-normalizer");

function createVisibleCommentScanScript(options = {}) {
  const maxComments = Number(
    options.maxComments || BROWSER_AGENT_LIMITS.maxComments
  );

  return `
    (() => {
      const maxComments = ${JSON.stringify(maxComments)};
      const warnings = [];

      function cleanText(value) {
        return String(value || "")
          .replace(/[\\u200b-\\u200f\\u202a-\\u202e\\ufeff]/g, "")
          .replace(/\\s+/g, " ")
          .trim();
      }

      function findCommentContainer() {
        const selectors = [
          "[class*='comment' i]",
          "[data-testid*='comment' i]",
          "[aria-label*='评论']",
          "aside",
          "main"
        ];

        for (const selector of selectors) {
          const elements = Array.from(document.querySelectorAll(selector));
          const candidate = elements.find((element) => {
            const text = cleanText(element.innerText || element.textContent);
            return text.includes("评论") && text.length > 20;
          });

          if (candidate) {
            return candidate;
          }
        }

        return null;
      }

      function extractFromElement(element, index) {
        const text = cleanText(element.innerText || element.textContent);

        if (!text || text.length < 2) {
          return null;
        }

        if (/^(点赞|回复|分享|收藏|关注)$/.test(text)) {
          return null;
        }

        const author = cleanText(
          element.querySelector(
            "[class*='name' i], [class*='author' i], [class*='nickname' i], [class*='user' i]"
          )?.innerText || ""
        );

        return {
          id: element.getAttribute("data-id") || element.id || \`comment-\${index + 1}\`,
          author,
          text,
          parentId: null,
          depth: 0,
          location: null,
          likes: null,
          isReply: false,
          sourceKey: "",
          extractionOrder: index
        };
      }

      const container = findCommentContainer();

      if (!container) {
        return {
          comments: [],
          warnings: ["Comment container was not found."],
          containerFound: false
        };
      }

      const selectors = [
        "[class*='comment-item' i]",
        "[class*='commentItem' i]",
        "[class*='parent-comment' i]",
        "[class*='comment-inner' i]",
        "[class*='reply-item' i]",
        "[data-testid*='comment' i]",
        "li",
        "[role='listitem']"
      ];
      const raw = [];

      for (const selector of selectors) {
        for (const element of container.querySelectorAll(selector)) {
          const comment = extractFromElement(element, raw.length);

          if (comment) {
            raw.push(comment);
          }

          if (raw.length >= maxComments) {
            warnings.push("Visible comment scan reached the configured limit.");
            break;
          }
        }

        if (raw.length > 0 || raw.length >= maxComments) {
          break;
        }
      }

      return {
        comments: raw,
        warnings,
        containerFound: true
      };
    })();
  `;
}

function normalizeComments(comments) {
  return (comments || []).map((comment, index) => {
    const text = normalizeEvidenceText(comment.text);
    const stableId =
      comment.id && !/^comment-\d+$/i.test(String(comment.id))
        ? comment.id
        : "";
    const sourceKey =
      comment.sourceKey ||
      createStableKey([
        stableId,
        comment.author,
        text,
        comment.parentId,
        comment.isReply
      ]);

    return {
      id: comment.id || `comment-${index + 1}`,
      author: comment.author || "",
      text,
      parentId: comment.parentId || null,
      depth: Number(comment.depth || 0),
      location: comment.location || null,
      likes: comment.likes ?? null,
      isReply: Boolean(comment.isReply),
      sourceKey,
      extractionOrder: Number(comment.extractionOrder ?? index)
    };
  });
}

function shouldStopCommentLoop(state) {
  if (state.cancelled) {
    return {
      stop: true,
      reason: "cancelled"
    };
  }

  if (state.stopRequested) {
    return {
      stop: true,
      reason: "user-stopped"
    };
  }

  if (state.elapsedMs >= state.maxRuntimeMs) {
    return {
      stop: true,
      reason: "timeout"
    };
  }

  if (state.scrollCycles >= state.maxScrollCycles) {
    return {
      stop: true,
      reason: "max-scroll-cycles"
    };
  }

  if (state.commentCount >= state.maxComments) {
    return {
      stop: true,
      reason: "max-comments"
    };
  }

  if (state.isLoading) {
    return {
      stop: false,
      reason: "loading"
    };
  }

  if (state.endReached) {
    return {
      stop: true,
      reason: "end-of-comments"
    };
  }

  if (state.noProgressCycles >= state.noProgressThreshold) {
    return {
      stop: true,
      reason: "no-progress"
    };
  }

  return {
    stop: false,
    reason: ""
  };
}

module.exports = {
  createVisibleCommentScanScript,
  normalizeComments,
  shouldStopCommentLoop
};
