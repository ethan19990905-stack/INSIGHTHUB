function getAnalysisStatusPresentation(session) {
  const progress = session && session.progress ? session.progress : {};
  const status = String(progress.status || "");
  const platform = session && session.source
    ? String(session.source.platform || "")
    : "";
  const currentStep = String(progress.currentStep || "");
  const step = progress.steps && progress.steps[currentStep]
    ? progress.steps[currentStep]
    : {};

  switch (status) {
    case "extracting_author":
      return loading("正在读取笔记内容……");
    case "discovering_media":
      return loading(
        platform === "bilibili"
          ? "正在检测 Bilibili 音频资源……"
          : "正在检测页面音频资源……"
      );
    case "awaiting_media_selection":
      return loading("请选择要下载并转写的音轨");
    case "downloading_audio":
      return loading(
        platform === "bilibili"
          ? "正在下载 Bilibili 音频……"
          : "正在下载页面音频……"
      );
    case "transcribing_video":
      return loading(formatTranscriptionStatus(session, step));
    case "translating_video":
      return loading(formatTranslationStatus(step));
    case "collecting_images":
      return loading("正在收集图片……");
    case "running_ocr":
      return loading("正在识别图片内容……");
    case "collecting_comments":
      return loading("正在收集评论……");
    case "preparing_evidence":
      return loading("正在整理分析材料……");
    case "calling_ai":
      return loading("正在生成内容分析……");
    case "rendering_report":
      return loading("正在生成分析报告……");
    default:
      return null;
  }
}

function loading(message) {
  return { state: "loading", message };
}

function formatTranscriptionStatus(session, step) {
  const engine = getTranscriptionEngineLabel(session, step);
  const percent = getStepPercent(step);
  const prefix = engine
    ? `正在使用 ${engine} 转写音频……`
    : "正在转写音频……";

  return percent === null ? prefix : `${prefix} ${percent}%`;
}

function formatTranslationStatus(step) {
  const current = Number(step && step.current);
  const total = Number(step && step.total);

  if (
    Number.isFinite(current) &&
    Number.isFinite(total) &&
    current > 0 &&
    total > 0
  ) {
    return `正在翻译转写内容…… ${Math.min(current, total)}/${total}`;
  }

  return "正在翻译转写内容……";
}

function getTranscriptionEngineLabel(session, step) {
  const video = session && Array.isArray(session.videos)
    ? session.videos[0]
    : null;
  const engine = video
    ? String(video.transcriptionEngine || "").toLowerCase()
    : "";
  const detail = String(step && step.detail || "");

  if (engine === "whisper" || /whisper/i.test(detail)) {
    return "Whisper MLX";
  }

  if (engine === "sensevoice" || /sensevoice/i.test(detail)) {
    return "SenseVoice";
  }

  return "";
}

function getStepPercent(step) {
  const detail = String(step && step.detail || "");
  const detailMatch = detail.match(/(\d{1,3})\s*%/);

  if (detailMatch) {
    return Math.max(0, Math.min(100, Number(detailMatch[1])));
  }

  const current = Number(step && step.current);
  const total = Number(step && step.total);

  if (
    Number.isFinite(current) &&
    Number.isFinite(total) &&
    current > 0 &&
    total > 0
  ) {
    return Math.max(0, Math.min(100, Math.round((current / total) * 100)));
  }

  return null;
}

const analysisStatusApi = {
  formatTranscriptionStatus,
  getAnalysisStatusPresentation
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = analysisStatusApi;
}

if (typeof window !== "undefined") {
  window.InsightHubAnalysisStatus = analysisStatusApi;
}
