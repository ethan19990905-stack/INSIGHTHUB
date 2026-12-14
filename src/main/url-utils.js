const TRAILING_SHARE_PUNCTUATION = /[)\]}>，。！？、；：]+$/u;

function extractUrlCandidate(input) {
  const value = String(input || "").trim();

  if (!value) {
    return "";
  }

  const embeddedUrl = value.match(/https?:\/\/[^\s]+/i);

  return (embeddedUrl ? embeddedUrl[0] : value)
    .replace(TRAILING_SHARE_PUNCTUATION, "")
    .trim();
}

function normalizeHttpUrl(input) {
  const value = extractUrlCandidate(input);

  if (!value) {
    throw new Error("请输入网页地址");
  }

  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(value);
  const url = new URL(hasScheme ? value : `https://${value}`);

  if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
    throw new Error("仅支持 HTTP 或 HTTPS 网页地址");
  }

  return url.toString();
}

function isSafeHttpUrl(input) {
  try {
    normalizeHttpUrl(input);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  extractUrlCandidate,
  isSafeHttpUrl,
  normalizeHttpUrl
};
