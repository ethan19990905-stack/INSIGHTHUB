const PANEL_WIDTH = 440;
const TOOLBAR_HEIGHT = 116;
const STATUS_BAR_HEIGHT = 34;
const PAGE_MARGIN = 10;

const ANALYSIS_STEPS = [
  "author",
  "audio",
  "video",
  "translation",
  "images",
  "ocr",
  "comments",
  "ai",
  "report"
];

const STEP_LABELS = {
  author: "Author content",
  audio: "Audio download",
  video: "Speech recognition",
  translation: "Translation",
  images: "Images",
  ocr: "OCR",
  comments: "Comments",
  ai: "AI analysis",
  report: "Report"
};

const STEP_STATES = {
  PENDING: "pending",
  RUNNING: "running",
  COMPLETED: "completed",
  SKIPPED: "skipped",
  PARTIAL: "partial",
  WARNING: "warning",
  FAILED: "failed",
  CANCELLED: "cancelled"
};

const ANALYSIS_STATES = {
  IDLE: "idle",
  EXTRACTING_AUTHOR: "extracting_author",
  DISCOVERING_MEDIA: "discovering_media",
  AWAITING_MEDIA_SELECTION: "awaiting_media_selection",
  DOWNLOADING_AUDIO: "downloading_audio",
  TRANSCRIBING_VIDEO: "transcribing_video",
  TRANSLATING_VIDEO: "translating_video",
  COLLECTING_IMAGES: "collecting_images",
  RUNNING_OCR: "running_ocr",
  COLLECTING_COMMENTS: "collecting_comments",
  PREPARING_EVIDENCE: "preparing_evidence",
  CALLING_AI: "calling_ai",
  RENDERING_REPORT: "rendering_report",
  COMPLETED: "completed",
  PARTIAL: "partial",
  FAILED: "failed",
  CANCELLED: "cancelled"
};

const BROWSER_AGENT_LIMITS = {
  maxImages: 50,
  maxImageTraversalMs: 90000,
  maxImageRetries: 3,
  maxComments: 2000,
  maxRepliesPerRoot: 500,
  maxScrollCycles: 160,
  maxRuntimeMs: 5 * 60 * 1000,
  noProgressThreshold: 5,
  commentLoadingWaitMs: 12000,
  domWaitMs: 1200
};

const COMMENT_RATE_LIMIT_MESSAGE =
  "触发小红书访问频率限制，请稍后重试。";

const COMMENT_COLLECTION_SPEED_PROFILES = {
  fast: {
    label: "Fast",
    clickBeforeMs: [120, 280],
    clickAfterMs: [180, 420],
    scrollStepPx: [900, 1300],
    roundPauseMs: [180, 420],
    burstClickCount: [10, 16],
    burstPauseMs: [800, 1800],
    microScrollChance: 0.08,
    microScrollPx: [80, 180],
    waitIntervalMs: [120, 240]
  },
  balanced: {
    label: "Balanced",
    clickBeforeMs: [220, 520],
    clickAfterMs: [350, 820],
    scrollStepPx: [650, 1000],
    roundPauseMs: [300, 900],
    burstClickCount: [5, 10],
    burstPauseMs: [1400, 3200],
    microScrollChance: 0.18,
    microScrollPx: [80, 220],
    waitIntervalMs: [180, 420]
  },
  safe: {
    label: "Safe",
    clickBeforeMs: [800, 1800],
    clickAfterMs: [1200, 2600],
    scrollStepPx: [220, 520],
    roundPauseMs: [1500, 3500],
    burstClickCount: [3, 6],
    burstPauseMs: [5000, 10000],
    microScrollChance: 0.3,
    microScrollPx: [40, 160],
    waitIntervalMs: [500, 1200]
  }
};

const DEFAULT_AI_SETTINGS = {
  provider: "deepseek",
  baseUrl: "https://api.deepseek.com",
  model: "",
  finalAiAnalysisEnabled: true,
  commentCollectionEnabled: true,
  commentCollectionSpeed: "fast",
  imageRecognitionEnabled: false,
  imageProvider: "qwen",
  imageBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
  imageModel: "",
  temperature: 0.2,
  maxOutputTokens: 12000,
  requestTimeoutMs: 60000,
  imageRequestTimeoutMs: 120000,
  imageMaxRetries: 3,
  videoTranscriptionEnabled: false,
  videoTranscriptionEngine: "sensevoice",
  bilibiliTranscriptExportDirectory: "",
  senseVoicePythonPath: "",
  senseVoiceModelPath: "iic/SenseVoiceSmall",
  senseVoiceLanguage: "zh",
  senseVoiceDevice: "cpu",
  senseVoiceTimeoutMs: 10 * 60 * 1000,
  senseVoiceMaxRetries: 1,
  whisperPythonPath: "",
  whisperModelPath: "mlx-community/whisper-medium-mlx",
  whisperLanguage: "zh",
  whisperTimeoutMs: 10 * 60 * 1000,
  whisperMaxRetries: 1,
  translationEnabled: false,
  translationProvider: "local_qwen",
  translationPythonPath: "",
  translationLocalModel: "Qwen/Qwen3-8B-MLX-4bit",
  translationApiProvider: "deepseek",
  translationApiProviderSettings: {},
  translationApiBaseUrl: "",
  translationApiModel: "",
  translationRequestTimeoutMs: 60000,
  translationMaxRetries: 3,
  translationMaxOutputTokens: 2200
};

module.exports = {
  ANALYSIS_STATES,
  ANALYSIS_STEPS,
  BROWSER_AGENT_LIMITS,
  COMMENT_COLLECTION_SPEED_PROFILES,
  COMMENT_RATE_LIMIT_MESSAGE,
  DEFAULT_AI_SETTINGS,
  PAGE_MARGIN,
  PANEL_WIDTH,
  STATUS_BAR_HEIGHT,
  STEP_LABELS,
  STEP_STATES,
  TOOLBAR_HEIGHT
};
