function extractAuthorContent() {
  const warnings = [];

  function cleanText(value) {
    return String(value || "")
      .replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanTitle(value) {
    return cleanText(value)
      .replace(/\s*[-_|]+\s*小红书.*$/i, "")
      .trim();
  }

  function cleanAuthorName(value) {
    return cleanText(value)
      .replace(/^作者[:：]\s*/, "")
      .replace(/^@+/, "")
      .replace(/\s*(关注|已关注|发消息)\s*$/g, "")
      .trim();
  }

  function readMeta(selectors) {
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      const value = element
        ? element.getAttribute("content") || element.getAttribute("value")
        : "";

      if (cleanText(value)) {
        return cleanText(value);
      }
    }

    return "";
  }

  function firstText(selectors) {
    for (const selector of selectors) {
      for (const element of document.querySelectorAll(selector)) {
        if (!isVisibleElement(element)) {
          continue;
        }

        const text = cleanText(
          element.innerText ||
            element.textContent ||
            element.getAttribute("aria-label") ||
            element.getAttribute("title")
        );

        if (text) {
          return text;
        }
      }
    }

    return "";
  }

  function firstAuthorText(selectors) {
    for (const selector of selectors) {
      for (const element of document.querySelectorAll(selector)) {
        if (!isVisibleElement(element)) {
          continue;
        }

        const text = cleanAuthorName(
          element.innerText ||
            element.textContent ||
            element.getAttribute("aria-label") ||
            element.getAttribute("title")
        );

        if (isLikelyAuthorName(text)) {
          return text;
        }
      }
    }

    return "";
  }

  function isVisibleElement(element) {
    if (!element || typeof element.getBoundingClientRect !== "function") {
      return true;
    }

    const rect = element.getBoundingClientRect();

    if (rect && (rect.width <= 0 || rect.height <= 0)) {
      return false;
    }

    if (typeof window.getComputedStyle !== "function") {
      return true;
    }

    const style = window.getComputedStyle(element);

    return (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      style.opacity !== "0"
    );
  }

  function isLikelyAuthorName(value) {
    const text = cleanAuthorName(value);

    return (
      text.length > 0 &&
      text.length <= 40 &&
      !/[#\n\r]/.test(text) &&
      !/(评论|回复|点赞|收藏|分享|搜索|发布|登录|打开|小红书)/.test(text)
    );
  }

  function parseJson(value) {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  function collectStructuredData() {
    const roots = [];

    for (const script of document.querySelectorAll(
      'script[type="application/ld+json"]'
    )) {
      const parsed = parseJson(script.textContent || "");

      if (parsed) {
        roots.push(parsed);
      }
    }

    for (const name of [
      "__INITIAL_STATE__",
      "__INITIAL_SSR_STATE__",
      "__NEXT_DATA__",
      "__NUXT__"
    ]) {
      if (window[name]) {
        roots.push(window[name]);
      }
    }

    return roots;
  }

  function walk(value, visitor, seen, budget) {
    if (!value || typeof value !== "object") {
      return false;
    }

    if (budget.count > 12000) {
      budget.truncated = true;
      return false;
    }

    if (seen.has(value)) {
      return false;
    }

    seen.add(value);
    budget.count += 1;

    if (!Array.isArray(value)) {
      if (visitor(value)) {
        return true;
      }
    }

    for (const child of Object.values(value)) {
      if (walk(child, visitor, seen, budget)) {
        return true;
      }
    }

    return false;
  }

  function valueFromStructuredData(roots, keys) {
    let found = "";

    for (const root of roots) {
      const budget = { count: 0, truncated: false };

      walk(
        root,
        (object) => {
          if (found) {
            return;
          }

          for (const key of keys) {
            const value = object[key];

            if (typeof value === "string" && cleanText(value)) {
              found = cleanText(value);
              return true;
            }

            if (value && typeof value === "object") {
              const nested =
                value.name ||
                value.nickname ||
                value.nickName ||
                value.userName;

              if (typeof nested === "string" && cleanText(nested)) {
                found = cleanText(nested);
                return true;
              }
            }
          }

          return false;
        },
        new WeakSet(),
        budget
      );

      if (budget.truncated && !found) {
        warnings.push("Structured page state scan reached node limit.");
      }

      if (found) {
        return found;
      }
    }

    return "";
  }

  const structuredRoots = collectStructuredData();

  const title =
    cleanTitle(
      readMeta([
        'meta[property="og:title"]',
        'meta[name="twitter:title"]',
        'meta[name="title"]'
      ])
    ) ||
    cleanTitle(
      valueFromStructuredData(structuredRoots, [
        "title",
        "noteTitle",
        "displayTitle"
      ])
    ) ||
    cleanTitle(
      firstText([
        "[data-testid*='title' i]",
        "[data-test*='title' i]",
        "[aria-label*='标题']",
        "article h1",
        "main h1",
        "h1",
        ".title"
      ])
    ) ||
    cleanTitle(document.title);

  const visibleAuthor = firstAuthorText([
    ".author-wrapper .username",
    ".author-wrapper [class*='name' i]",
    "[class*='author-wrapper' i] [class*='username' i]",
    "[class*='author-wrapper' i] [class*='name' i]",
    ".note-detail .username",
    ".note-detail [class*='author' i] [class*='username' i]",
    ".note-detail [class*='author' i] [class*='name' i]",
    "article [class*='author' i] [class*='username' i]",
    "article [class*='author' i] [class*='name' i]"
  ]);

  const author =
    visibleAuthor ||
    cleanAuthorName(
      readMeta([
        'meta[name="author"]',
        'meta[property="article:author"]',
        'meta[name="twitter:creator"]'
      ])
    ) ||
    cleanAuthorName(
      valueFromStructuredData(structuredRoots, [
        "author",
        "nickname",
        "nickName",
        "userNickname",
        "userName"
      ])
    ) ||
    firstAuthorText([
      "[data-testid*='author' i]",
      "[data-test*='author' i]",
      "[aria-label*='作者']",
      "[class*='author' i] [class*='name' i]",
      "[class*='user' i] [class*='name' i]",
      ".author",
      ".nickname",
      ".username"
    ]);

  const authorText =
    readMeta([
      'meta[property="og:description"]',
      'meta[name="description"]',
      'meta[name="twitter:description"]'
    ]) ||
    valueFromStructuredData(structuredRoots, [
      "content",
      "desc",
      "description",
      "noteContent"
    ]) ||
    firstText([
      "[data-testid*='content' i]",
      "[data-test*='content' i]",
      "[aria-label*='正文']",
      "article [class*='content' i]",
      "article [class*='desc' i]",
      "main [class*='content' i]",
      "main [class*='desc' i]",
      ".content",
      ".desc"
    ]);

  if (!title) {
    warnings.push("Title was not found.");
  }

  if (!author) {
    warnings.push("Author was not found.");
  }

  if (!authorText) {
    warnings.push("Author body text was empty.");
  } else if (/^#\S+(?:\s+#\S+)*$/.test(authorText)) {
    warnings.push("Only hashtags were found for body text.");
  } else if (authorText.length < 20) {
    warnings.push("Author body text appears suspiciously short.");
  }

  return {
    url: window.location.href || "",
    title,
    author,
    authorText,
    warnings: Array.from(new Set(warnings))
  };
}

function createAuthorExtractionScript() {
  return `(${extractAuthorContent.toString()})()`;
}

module.exports = {
  createAuthorExtractionScript,
  extractAuthorContent
};
