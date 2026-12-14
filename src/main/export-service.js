const fs = require("fs");
const path = require("path");
const { dialog } = require("electron");
const { createTranscriptDocxBuffer } = require("./docx-builder");
const {
  looksLikeStructuredReportJson,
  renderInvalidStructuredReportMarkdown,
  renderStructuredReportMarkdown,
  tryParseStructuredReport
} = require("../ai/report-parser");

async function exportFullReport(window, session) {
  const fullReport = createFullReportText(session);

  const result = await dialog.showSaveDialog(window, {
    title: "Export Full Report",
    defaultPath: "insighthub-full-report.txt",
    filters: [
      {
        name: "Text",
        extensions: ["txt"]
      }
    ]
  });

  if (result.canceled || !result.filePath) {
    return {
      success: false,
      canceled: true
    };
  }

  fs.writeFileSync(result.filePath, fullReport, "utf8");

  return {
    success: true,
    filePath: result.filePath
  };
}

async function exportManualAiText(window, session) {
  if (!session || !session.report) {
    throw new Error("No analysis session is available to export.");
  }

  const result = await dialog.showSaveDialog(window, {
    title: "Export Manual AI Text",
    defaultPath: "insighthub-manual-ai-text.txt",
    filters: [
      {
        name: "Text",
        extensions: ["txt"]
      }
    ]
  });

  if (result.canceled || !result.filePath) {
    return {
      success: false,
      canceled: true
    };
  }

  fs.writeFileSync(
    result.filePath,
    session.report.manualText || session.report.markdown || "",
    "utf8"
  );

  return {
    success: true,
    filePath: result.filePath
  };
}

function exportBilibiliTranscriptWord(
  session,
  transcript,
  exportDirectory,
  exportedAt = new Date()
) {
  if (!session || !session.source || session.source.platform !== "bilibili") {
    throw new Error("A Bilibili analysis is required to export a transcript.");
  }

  const fullText = String(transcript || "").trim();

  if (!fullText || fullText === "No video transcript yet.") {
    throw new Error("No Bilibili transcript is available to export.");
  }

  const directory = String(exportDirectory || "").trim();

  if (!directory) {
    throw new Error(
      "Choose a Word export folder in Transcription Settings, then save the settings."
    );
  }

  if (!path.isAbsolute(directory)) {
    throw new Error("The configured Word export folder must be an absolute path.");
  }

  let directoryStat;

  try {
    directoryStat = fs.statSync(directory);
  } catch (_error) {
    throw new Error(
      "The configured Word export folder is unavailable. Choose it again in Transcription Settings."
    );
  }

  if (!directoryStat.isDirectory()) {
    throw new Error("The configured Word export location is not a folder.");
  }

  const sourceTitle = String(session.source.title || "").trim();
  const baseName = createTranscriptFileBaseName(sourceTitle);
  const document = createTranscriptDocxBuffer({
    title: sourceTitle,
    sourceUrl: session.source.url || "",
    exportedAt,
    transcript: fullText
  });
  const filePath = writeUniqueFile(directory, baseName, document);

  return {
    success: true,
    filePath
  };
}

function createTranscriptFileBaseName(value) {
  const title = String(value || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim();
  const truncatedTitle = Array.from(title).slice(0, 96).join("");

  return `${truncatedTitle || "bilibili-video"}-transcript`;
}

function writeUniqueFile(directory, baseName, contents) {
  for (let index = 1; index <= 9999; index += 1) {
    const suffix = index === 1 ? "" : ` (${index})`;
    const filePath = path.join(directory, `${baseName}${suffix}.docx`);

    try {
      fs.writeFileSync(filePath, contents, { flag: "wx" });
      return filePath;
    } catch (error) {
      if (error && error.code === "EEXIST") {
        continue;
      }

      throw error;
    }
  }

  throw new Error("Could not create a unique Word transcript filename.");
}

function createFullReportText(session) {
  if (!session || !session.report) {
    throw new Error("No analysis session is available to export.");
  }

  const finalReport = createFinalReportPlainText(session.report);

  return [
    "InsightHub Full Report",
    "======================",
    "",
    "Final AI Report",
    "---------------",
    "",
    finalReport || "No final AI report available.",
    ""
  ].join("\n");
}

function createFinalReportPlainText(report) {
  if (!report) {
    return "";
  }

  if (report.structured) {
    return markdownToPlainText(renderStructuredReportMarkdown(report.structured));
  }

  for (const candidate of [report.markdown, report.rawResponse]) {
    if (
      !looksLikeJsonReport(candidate) &&
      !looksLikeStructuredReportJson(candidate)
    ) {
      continue;
    }

    const parsed = tryParseStructuredReport(candidate);

    if (parsed.structured) {
      return markdownToPlainText(parsed.markdown);
    }

    if (looksLikeStructuredReportJson(candidate)) {
      return markdownToPlainText(renderInvalidStructuredReportMarkdown());
    }
  }

  return markdownToPlainText(report.markdown || report.rawResponse || "");
}

function looksLikeJsonReport(value) {
  const text = String(value || "").trim();

  return (
    /^\{[\s\S]*\}$/.test(text) ||
    /^```json\s*[\s\S]*\}\s*```$/i.test(text)
  );
}

function markdownToPlainText(value) {
  const lines = String(value || "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const output = [];
  let inFence = false;
  let skipFenceContent = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      if (inFence) {
        inFence = false;
        skipFenceContent = false;
      } else {
        inFence = true;
        skipFenceContent = /^```json\b/i.test(trimmed);
      }
      continue;
    }

    if (skipFenceContent) {
      continue;
    }

    if (!inFence && /^#{1,6}\s+/.test(trimmed)) {
      const title = cleanInlineMarkdown(trimmed.replace(/^#{1,6}\s+/, ""));
      const underline = trimmed.startsWith("# ") ? "=" : "-";

      pushBlankOnce(output);
      output.push(title);
      output.push(underline.repeat(Math.max(6, title.length)));
      pushBlankOnce(output);
      continue;
    }

    if (!inFence && /^\s*[-*+]\s+/.test(rawLine)) {
      output.push(
        rawLine.replace(/^(\s*)[-*+]\s+/, (_match, indent) => {
          return `${indent}- `;
        }).replace(/(.+)/, (_match, line) => cleanInlineMarkdown(line))
      );
      continue;
    }

    if (!inFence && /^\s*\d+[.)]\s+/.test(rawLine)) {
      output.push(cleanInlineMarkdown(rawLine));
      continue;
    }

    if (!inFence && /^\s*\|.*\|\s*$/.test(rawLine)) {
      const tableText = rawLine
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((cell) => cleanInlineMarkdown(cell.trim()))
        .join("    ");

      if (!/^-+$/.test(tableText.replace(/\s+/g, ""))) {
        output.push(tableText);
      }
      continue;
    }

    output.push(cleanInlineMarkdown(rawLine));
  }

  return output
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanInlineMarkdown(value) {
  return String(value || "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/^\s{0,3}>\s?/, "")
    .trimEnd();
}

function pushBlankOnce(lines) {
  if (lines.length && lines[lines.length - 1] !== "") {
    lines.push("");
  }
}

module.exports = {
  createFinalReportPlainText,
  createFullReportText,
  createTranscriptFileBaseName,
  exportBilibiliTranscriptWord,
  exportFullReport,
  exportManualAiText,
  markdownToPlainText
};
