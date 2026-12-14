const { createStableKey, normalizeEvidenceText } = require("./text-normalizer");

function deduplicateComments(comments) {
  const seen = new Set();
  const result = [];

  for (const comment of comments || []) {
    const sourceKey =
      comment.sourceKey ||
      createStableKey([
        comment.id,
        comment.author,
        comment.text,
        comment.parentId,
        comment.extractionOrder
      ]);

    if (!sourceKey || seen.has(sourceKey)) {
      continue;
    }

    seen.add(sourceKey);
    result.push({
      ...comment,
      text: normalizeEvidenceText(comment.text),
      sourceKey
    });
  }

  return result;
}

function deduplicateImages(images) {
  const seen = new Set();
  const result = [];

  for (const image of images || []) {
    const sourceKey = createStableKey([
      image.hash,
      image.resolvedSrc || image.src,
      image.index
    ]);

    if (!sourceKey || seen.has(sourceKey)) {
      continue;
    }

    seen.add(sourceKey);
    result.push(image);
  }

  return result;
}

function deduplicateEvidence(evidence) {
  const seen = new Set();
  const result = [];

  for (const item of evidence || []) {
    const sourceKey = createStableKey([
      item.type,
      item.sourceId,
      item.text
    ]);

    if (!sourceKey || seen.has(sourceKey)) {
      continue;
    }

    seen.add(sourceKey);
    result.push(item);
  }

  return result;
}

module.exports = {
  deduplicateComments,
  deduplicateEvidence,
  deduplicateImages
};
