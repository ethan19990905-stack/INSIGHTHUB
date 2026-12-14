const { createAiProvider } = require("./ai-provider");
const { createReportUserPrompt, createSystemPrompt } = require("./prompts");
const { tryParseStructuredReport } = require("./report-parser");
const {
  formatTimestampRange,
  normalizeVideoSegments
} = require("../extraction/evidence-builder");
const fs = require("fs");
const path = require("path");

function createEvidencePackage(session) {
  return {
    author: {
      title: session.source.title,
      body: session.source.authorText,
      images: (session.images || []).map((image) => ({
        index: image.index + 1,
        ocrText: image.ocrText || "",
        ocrStatus: image.ocrStatus,
        error: image.error || null
      })),
      videos: (session.videos || []).map((video) => ({
        index: video.index + 1,
        transcriptionText: video.transcriptionText || "",
        transcriptionStatus: video.transcriptionStatus,
        translatedText:
          video.translation && video.translation.status === "completed"
            ? video.translation.text || ""
            : "",
        language:
          video.transcription && video.transcription.language
            ? video.transcription.language
            : "",
        segments: normalizeVideoSegments(video).map((segment, index) => ({
          evidenceId: `VIDEO-${Number(video.index || 0) + 1}-SEGMENT-${String(index + 1).padStart(3, "0")}`,
          start: segment.start,
          end: segment.end,
          timestamp: formatTimestampRange(segment.start, segment.end),
          text: segment.text
        })),
        duration: video.duration,
        error: video.error || null
      }))
    },
    source: {
      url: session.source.url,
      title: session.source.title,
      author: session.source.author,
      authorText: session.source.authorText
    },
    imageEvidence: (session.evidence || [])
      .filter((item) => item.type === "image_text")
      .map((item) => ({
        imageIndex: item.ordinal,
        evidenceId: item.id,
        text: item.text
      })),
    videoEvidence: (session.evidence || [])
      .filter((item) => String(item.type || "").startsWith("video_transcript"))
      .map((item) => ({
        videoIndex: item.ordinal,
        evidenceId: item.id,
        text: item.text,
        timestamp: item.timestamp || "",
        start: item.start ?? null,
        end: item.end ?? null
      })),
    commentEvidence: (session.comments || []).map((comment, index) => ({
      commentId: comment.id || `comment-${index + 1}`,
      parentId: comment.parentId || null,
      author: comment.author || "",
      text: comment.text || "",
      location: comment.location || null
    })),
    evidence: session.evidence || []
  };
}

function createBilibiliEvidencePackage(session) {
  return {
    source: {
      platform: "bilibili",
      url: session.source && session.source.url || "",
      title: session.source && session.source.title || "",
      author: session.source && session.source.author || "",
      description: session.source && session.source.authorText || ""
    },
    videos: (session.videos || []).map((video, videoIndex) => {
      const segments = normalizeVideoSegments(video);
      const translatedText = String(
        video.translation && video.translation.status === "completed"
          ? video.translation.text || ""
          : ""
      ).trim();

      return {
        index: videoIndex + 1,
        transcriptionStatus: video.transcriptionStatus || "",
        language:
          video.transcription && video.transcription.language
            ? video.transcription.language
            : "",
        duration:
          video.duration ||
          (video.transcription && video.transcription.duration) ||
          null,
        preferredChineseText: translatedText,
        transcriptionText: segments.length
          ? ""
          : String(video.transcriptionText || ""),
        segments: segments.map((segment, segmentIndex) => ({
          evidenceId: `VIDEO-${videoIndex + 1}-SEGMENT-${String(segmentIndex + 1).padStart(3, "0")}`,
          timestamp: formatTimestampRange(segment.start, segment.end),
          start: segment.start,
          end: segment.end,
          text: segment.text
        })),
        error: video.error || null
      };
    }),
    warnings: Array.isArray(session.warnings) ? session.warnings : []
  };
}

async function generateReport(session, settings, options = {}) {
  const provider = createAiProvider(settings);
  const platform = normalizeReportPlatform(
    session && session.source && session.source.platform
  );
  const evidencePackage = platform === "bilibili"
    ? createBilibiliEvidencePackage(session)
    : createEvidencePackage(session);
  const promptSettings =
    settings.prompts && settings.prompts[platform]
      ? settings.prompts[platform]
      : settings.prompt || {};
  if (platform === "bilibili") {
    console.log(
      `[AI] Bilibili payload includes ${evidencePackage.videos.length} video transcript entries.`
    );
  } else {
    console.log(
      `[AI] Payload includes author body length ${evidencePackage.author.body.length}, ${evidencePackage.author.images.length} image OCR entries, and ${evidencePackage.author.videos.length} video transcript entries.`
    );
  }

  if (settings.debugPayloadPath) {
    saveDebugPayload(settings.debugPayloadPath, evidencePackage);
  }

  const messages = [
    {
      role: "system",
      content: createSystemPrompt(promptSettings, platform)
    },
    {
      role: "user",
      content: createReportUserPrompt(
        evidencePackage,
        promptSettings,
        platform
      )
    }
  ];
  const response = await provider.createChatCompletion(messages, {
    signal: options.signal
  });
  const parsed = tryParseStructuredReport(response.content, { platform });

  return {
    provider: settings.provider || "custom",
    model: settings.model || "",
    markdown: parsed.markdown,
    structured: parsed.structured,
    rawResponse: response.content,
    warning: parsed.warning
  };
}

function saveDebugPayload(filePath, evidencePackage) {
  fs.mkdirSync(path.dirname(filePath), {
    recursive: true
  });
  fs.writeFileSync(filePath, JSON.stringify(evidencePackage, null, 2), "utf8");
}

function createOfflineMarkdown(session) {
  return createManualAiText(session);
}

function createManualAiText(session) {
  if (normalizeReportPlatform(session && session.source && session.source.platform) === "bilibili") {
    return createBilibiliManualAiText(session);
  }

  const lines = [];
  lines.push("# InsightHub 手动 AI 输入文本");
  lines.push("");
  lines.push("以下内容是 InsightHub 已从当前小红书笔记中采集到的原始信息，已按来源分类整理。");
  lines.push("你可以把这段文本粘贴到任意 AI 对话框里，再配合 Prompt 标签页中的分析要求生成报告。");
  lines.push("请只基于这里提供的信息分析，不要编造原文没有出现的事实。");
  lines.push("");
  lines.push("## 笔记元信息");
  lines.push("");
  lines.push(`- Source URL: ${session.source.url || ""}`);
  lines.push(`- Title: ${session.source.title || ""}`);
  lines.push(`- Author: ${session.source.author || ""}`);
  lines.push(`- Generated: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## 作者正文");
  lines.push("");
  lines.push(session.source.authorText || "Unavailable");
  lines.push("");
  lines.push("## 图片 OCR");
  lines.push("");

  if (session.images && session.images.length) {
    for (const image of session.images || []) {
      lines.push(`### IMAGE-${Number(image.index || 0) + 1}`);
      lines.push("");
      lines.push(`- Status: ${image.ocrStatus || image.analysisStatus || "unknown"}`);
      if (image.sourceUrl) {
        lines.push(`- Source URL: ${image.sourceUrl}`);
      }
      if (image.error) {
        lines.push(`- Error: ${image.error}`);
      }
      lines.push("");
      lines.push(image.ocrText || image.analysisText || "No image text extracted.");
      lines.push("");
    }
  } else {
    lines.push("No article images extracted.");
  }

  lines.push("");
  lines.push("## 视频转写");
  lines.push("");

  if (session.videos && session.videos.length) {
    for (const video of session.videos || []) {
      lines.push(`### VIDEO-${Number(video.index || 0) + 1}`);
      lines.push("");
      lines.push(`- Status: ${video.transcriptionStatus || "unknown"}`);
      if (video.sourceUrl) {
        lines.push(`- Source URL: ${video.sourceUrl}`);
      }
      if (video.duration) {
        lines.push(`- Duration: ${video.duration}`);
      }
      if (video.error) {
        lines.push(`- Error: ${video.error}`);
      }
      lines.push("");
      lines.push(video.transcriptionText || "No transcript extracted.");
      lines.push("");
    }
  } else {
    lines.push("No video transcript extracted.");
  }

  lines.push("");
  lines.push("## 评论");
  lines.push("");

  if (session.comments && session.comments.length) {
    for (const comment of session.comments || []) {
      const prefix = comment.isReply ? "REPLY" : "COMMENT";
      lines.push(`### ${prefix}-${comment.id || ""}`);
      lines.push("");
      lines.push(`- Author: ${comment.author || "Unknown"}`);
      if (comment.parentId) {
        lines.push(`- Responds to: ${comment.parentId}`);
      }
      if (comment.location) {
        lines.push(`- Location: ${comment.location}`);
      }
      lines.push("");
      lines.push(comment.text || "");
      lines.push("");
    }
  } else {
    lines.push("No comments extracted.");
  }

  lines.push("");
  lines.push("## 证据索引");
  lines.push("");

  if (session.evidence && session.evidence.length) {
    for (const item of session.evidence || []) {
      lines.push(`### ${item.id} [${item.type}]`);
      lines.push("");
      lines.push(item.text || "");
      lines.push("");
    }
  } else {
    lines.push("No normalized evidence built.");
  }

  lines.push("");
  lines.push("## 采集状态说明");
  lines.push("");
  lines.push("- 如果图片识别开关关闭，图片文字不会出现在上方图片 OCR 部分。");
  lines.push("- 如果视频转写开关关闭，视频语音不会出现在上方视频转写部分。");
  lines.push("- 如果评论提取开关关闭，评论不会出现在上方评论部分。");
  lines.push("- 未执行外部事实核查。");

  return lines.join("\n");
}

function createBilibiliManualAiText(session) {
  const lines = [];
  lines.push("# InsightHub Bilibili 手动 AI 输入文本");
  lines.push("");
  lines.push("以下内容来自当前 Bilibili 视频的页面元信息与语音转写。");
  lines.push("请配合 Bilibili Prompt，将内容整理为文字版思维导图和可直接执行的操作流程。");
  lines.push("只使用输入中明确提供的信息；缺失内容必须标记，不要自行补充。");
  lines.push("");
  lines.push("## 视频元信息");
  lines.push("");
  lines.push(`- Source URL: ${session.source && session.source.url || ""}`);
  lines.push(`- Title: ${session.source && session.source.title || ""}`);
  lines.push(`- Author: ${session.source && session.source.author || ""}`);
  lines.push(`- Generated: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## 视频转写");
  lines.push("");

  const videos = session.videos || [];

  if (!videos.length) {
    lines.push("No video transcript extracted.");
  }

  for (const [videoIndex, video] of videos.entries()) {
    const segments = normalizeVideoSegments(video);
    lines.push(`### VIDEO-${videoIndex + 1}`);
    lines.push("");
    lines.push(`- Status: ${video.transcriptionStatus || "unknown"}`);

    if (video.duration) {
      lines.push(`- Duration: ${video.duration}`);
    }

    if (video.error) {
      lines.push(`- Error: ${video.error}`);
    }

    lines.push("");

    if (segments.length) {
      for (const [segmentIndex, segment] of segments.entries()) {
        const evidenceId = `VIDEO-${videoIndex + 1}-SEGMENT-${String(segmentIndex + 1).padStart(3, "0")}`;
        const timestamp = formatTimestampRange(segment.start, segment.end);
        lines.push(`[${timestamp}] ${segment.text} (${evidenceId})`);
      }
    } else {
      lines.push(video.transcriptionText || "No transcript extracted.");
    }

    const translatedText = String(
      video.translation && video.translation.status === "completed"
        ? video.translation.text || ""
        : ""
    ).trim();

    if (translatedText) {
      lines.push("");
      lines.push(`### VIDEO-${videoIndex + 1} 中文翻译`);
      lines.push("");
      lines.push(translatedText);
    }

    lines.push("");
  }

  lines.push("## 使用限制");
  lines.push("");
  lines.push("- 转写内容可能包含同音字、断句或专有名词识别错误。");
  lines.push("- 未执行视频之外的事实核查。");

  return lines.join("\n");
}

function normalizeReportPlatform(platform) {
  return String(platform || "").toLowerCase() === "bilibili"
    ? "bilibili"
    : "xiaohongshu";
}

module.exports = {
  createBilibiliEvidencePackage,
  createEvidencePackage,
  createBilibiliManualAiText,
  createManualAiText,
  createOfflineMarkdown,
  generateReport,
  saveDebugPayload
};
