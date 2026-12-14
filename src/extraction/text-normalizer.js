function normalizeWhitespace(text) {
  return String(text || "")
    .replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeInlineText(text) {
  return normalizeWhitespace(text).replace(/\s*\n\s*/g, " ");
}

function normalizeEvidenceText(text) {
  return normalizeWhitespace(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function isHashtagOnly(text) {
  const value = normalizeInlineText(text);

  if (!value) {
    return false;
  }

  return /^#\S+(?:\s+#\S+)*$/.test(value);
}

function createStableKey(parts) {
  return parts
    .map((part) => normalizeInlineText(part).toLowerCase())
    .filter(Boolean)
    .join("|");
}

module.exports = {
  createStableKey,
  isHashtagOnly,
  normalizeEvidenceText,
  normalizeInlineText,
  normalizeWhitespace
};
