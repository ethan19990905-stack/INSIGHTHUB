const crypto = require("crypto");

const DEFAULT_CHUNK_OPTIONS = Object.freeze({
  max_chunk_tokens: 1100,
  context_tokens: 180,
  context_window_tokens: 8192,
  reserved_prompt_tokens: 900,
  reserved_output_tokens: 2200
});

function chunkText(text, options = {}) {
  const config = normalizeChunkOptions(options);
  const paragraphs = splitParagraphs(text);
  const units = [];

  paragraphs.forEach((paragraph, paragraphIndex) => {
    const sentences = splitSentences(paragraph);

    sentences.forEach((sentence, sentenceIndex) => {
      splitOversizedUnit(sentence, config.max_chunk_tokens).forEach(
        (piece, pieceIndex, pieces) => {
          units.push({
            text: piece,
            paragraph_index: paragraphIndex,
            starts_paragraph: sentenceIndex === 0 && pieceIndex === 0,
            ends_paragraph:
              sentenceIndex === sentences.length - 1 &&
              pieceIndex === pieces.length - 1
          });
        }
      );
    });
  });

  const chunks = [];
  let current = null;

  for (const unit of units) {
    if (!current) {
      current = createPendingChunk(unit);
      continue;
    }

    const separator =
      current.last_paragraph_index === unit.paragraph_index ? " " : "\n\n";
    const candidate = `${current.text}${separator}${unit.text}`;

    if (estimateTokens(candidate) <= config.max_chunk_tokens) {
      current.text = candidate;
      current.last_paragraph_index = unit.paragraph_index;
      current.ends_paragraph = unit.ends_paragraph;
      continue;
    }

    chunks.push(finalizeChunk(current, chunks.length));
    current = createPendingChunk(unit);
  }

  if (current) {
    chunks.push(finalizeChunk(current, chunks.length));
  }

  return chunks;
}

function normalizeChunkOptions(options = {}) {
  const config = {
    ...DEFAULT_CHUNK_OPTIONS,
    ...options
  };
  const safeInputBudget =
    Number(config.context_window_tokens) -
    Number(config.reserved_prompt_tokens) -
    Number(config.reserved_output_tokens) -
    Number(config.context_tokens);

  config.max_chunk_tokens = Math.max(
    64,
    Math.min(Number(config.max_chunk_tokens) || 1100, safeInputBudget)
  );
  config.context_tokens = Math.max(0, Number(config.context_tokens) || 0);

  if (safeInputBudget < 64) {
    throw new Error(
      "Translation token budget is invalid: the reserved prompt, context, and output leave no safe input space."
    );
  }

  return config;
}

function splitParagraphs(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[\t ]*\n+/)
    .map((paragraph) => paragraph.replace(/[\t ]*\n[\t ]*/g, " ").trim())
    .filter(Boolean);
}

function splitSentences(paragraph) {
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
    const sentences = Array.from(segmenter.segment(paragraph), (part) =>
      part.segment.trim()
    ).filter(Boolean);

    if (sentences.length) {
      return sentences;
    }
  }

  return (
    paragraph.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [paragraph]
  )
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function splitOversizedUnit(text, maxTokens) {
  if (estimateTokens(text) <= maxTokens) {
    return [text];
  }

  const words = text.match(/\S+/g) || [];
  const pieces = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (current && estimateTokens(candidate) > maxTokens) {
      pieces.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) {
    pieces.push(current);
  }

  return pieces.length ? pieces : [text];
}

function estimateTokens(text) {
  const parts = String(text || "").match(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*|[^\s]/gu
  );

  if (!parts) {
    return 0;
  }

  return parts.reduce((count, part) => {
    if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(part)) {
      return count + 1;
    }

    if (/^[\p{L}\p{N}]/u.test(part)) {
      return count + Math.max(1, Math.ceil(part.length / 4));
    }

    return count + 1;
  }, 0);
}

function buildRecentContext(chunks, currentIndex, maxTokens) {
  if (currentIndex <= 0 || maxTokens <= 0) {
    return "";
  }

  const recentText = chunks
    .slice(Math.max(0, currentIndex - 2), currentIndex)
    .map((chunk) => chunk.text)
    .join("\n\n");

  return takeTailByTokens(recentText, maxTokens);
}

function takeTailByTokens(text, maxTokens) {
  const words = String(text || "").match(/\S+/g) || [];
  const selected = [];
  let count = 0;

  for (let index = words.length - 1; index >= 0; index -= 1) {
    const wordTokens = estimateTokens(words[index]);

    if (selected.length && count + wordTokens > maxTokens) {
      break;
    }

    selected.unshift(words[index]);
    count += wordTokens;
  }

  return selected.join(" ");
}

function removeRepeatedPrefix(previousTranslation, currentTranslation) {
  const previous = String(previousTranslation || "").trim();
  let current = String(currentTranslation || "").trim();

  if (!previous || !current) {
    return current;
  }

  const candidates = buildDeduplicationCandidates(previous);

  for (const candidate of candidates) {
    if (current.startsWith(candidate)) {
      current = current.slice(candidate.length).replace(/^[\s，。；：、,.!?;:]+/, "");
      return current.trim();
    }
  }

  const maxOverlap = Math.min(previous.length, current.length, 500);

  for (let size = maxOverlap; size >= 12; size -= 1) {
    const suffix = previous.slice(-size).trim();

    if (suffix.length >= 12 && current.startsWith(suffix)) {
      return current.slice(suffix.length).replace(/^\s+/, "").trim();
    }
  }

  return current;
}

function buildDeduplicationCandidates(previous) {
  const candidates = new Set();
  const paragraphs = previous.split(/\n\s*\n/).filter(Boolean);
  const sentences = previous
    .split(/(?<=[。！？.!?])\s*/u)
    .map((item) => item.trim())
    .filter(Boolean);

  if (paragraphs.length) {
    candidates.add(paragraphs[paragraphs.length - 1].trim());
  }

  if (sentences.length) {
    candidates.add(sentences[sentences.length - 1]);
  }

  return Array.from(candidates)
    .filter((item) => item.length >= 8)
    .sort((left, right) => right.length - left.length);
}

function createPendingChunk(unit) {
  return {
    text: unit.text,
    first_paragraph_index: unit.paragraph_index,
    last_paragraph_index: unit.paragraph_index,
    starts_paragraph: unit.starts_paragraph,
    ends_paragraph: unit.ends_paragraph
  };
}

function finalizeChunk(chunk, index) {
  return {
    index,
    text: chunk.text,
    estimated_tokens: estimateTokens(chunk.text),
    starts_paragraph: chunk.starts_paragraph,
    ends_paragraph: chunk.ends_paragraph,
    source_hash: crypto.createHash("sha256").update(chunk.text).digest("hex")
  };
}

module.exports = {
  DEFAULT_CHUNK_OPTIONS,
  buildRecentContext,
  chunkText,
  estimateTokens,
  normalizeChunkOptions,
  removeRepeatedPrefix,
  splitParagraphs,
  splitSentences,
  takeTailByTokens
};
