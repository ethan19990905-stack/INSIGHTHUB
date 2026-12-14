const { normalizeEvidenceText } = require("./text-normalizer");

function buildEvidence(session) {
  const evidence = [];

  if (session.source.authorText) {
    evidence.push({
      id: "AUTHOR-1",
      type: "author_text",
      sourceId: "source.authorText",
      text: normalizeEvidenceText(session.source.authorText),
      ordinal: 1
    });
  }

  let imageOrdinal = 1;
  for (const image of session.images || []) {
    if (!image.ocrText) {
      continue;
    }

    evidence.push({
      id: `IMAGE-${imageOrdinal}`,
      type: "image_text",
      sourceId: image.id,
      text: normalizeEvidenceText(image.ocrText),
      ordinal: imageOrdinal
    });
    imageOrdinal += 1;
  }

  let videoOrdinal = 1;
  for (const video of session.videos || []) {
    if (!video.transcriptionText) {
      continue;
    }

    const segments = normalizeVideoSegments(video);

    if (segments.length) {
      for (const [segmentIndex, segment] of segments.entries()) {
        evidence.push({
          id: `VIDEO-${videoOrdinal}-SEGMENT-${String(segmentIndex + 1).padStart(3, "0")}`,
          type: "video_transcript_segment",
          sourceId: video.id,
          text: normalizeEvidenceText(segment.text),
          ordinal: videoOrdinal,
          segmentOrdinal: segmentIndex + 1,
          start: segment.start,
          end: segment.end,
          timestamp: formatTimestampRange(segment.start, segment.end)
        });
      }
    } else {
      evidence.push({
        id: `VIDEO-${videoOrdinal}`,
        type: "video_transcript",
        sourceId: video.id,
        text: normalizeEvidenceText(video.transcriptionText),
        ordinal: videoOrdinal
      });
    }

    videoOrdinal += 1;
  }

  let commentOrdinal = 1;
  let replyOrdinal = 1;
  for (const comment of session.comments || []) {
    if (!comment.text) {
      continue;
    }

    const isReply = Boolean(comment.isReply || comment.parentId);
    const id = isReply
      ? `REPLY-${replyOrdinal++}`
      : `COMMENT-${commentOrdinal++}`;

    evidence.push({
      id,
      type: "comment",
      sourceId: comment.id,
      text: normalizeEvidenceText(comment.text),
      ordinal: evidence.length + 1
    });
  }

  return evidence;
}

function normalizeVideoSegments(video) {
  const transcription = video && video.transcription;
  const segments = transcription && Array.isArray(transcription.segments)
    ? transcription.segments
    : [];

  return segments
    .map((segment) => ({
      start: normalizeTimestampNumber(segment && segment.start),
      end: normalizeTimestampNumber(segment && segment.end),
      text: String(segment && segment.text || "").trim()
    }))
    .filter((segment) => segment.text);
}

function normalizeTimestampNumber(value) {
  const number = Number(value);

  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function formatTimestampRange(start, end) {
  const startText = formatTimestamp(start);
  const endText = formatTimestamp(end);

  return end > start ? `${startText}-${endText}` : startText;
}

function formatTimestamp(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  const minuteText = hours > 0
    ? String(minutes).padStart(2, "0")
    : String(minutes);

  return [
    ...(hours > 0 ? [String(hours)] : []),
    minuteText,
    String(remainingSeconds).padStart(2, "0")
  ].join(":");
}

module.exports = {
  buildEvidence,
  formatTimestampRange,
  normalizeVideoSegments
};
