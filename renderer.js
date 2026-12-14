const startPage = document.getElementById("startPage");
const startForm = document.getElementById("startForm");
const startAddressInput = document.getElementById("startAddressInput");
const startSubmitButton = document.getElementById("startSubmitButton");
const startMessage = document.getElementById("startMessage");
const resumeLastPageButton = document.getElementById("resumeLastPageButton");
const resumeLastPageIntroButton = document.getElementById(
  "resumeLastPageIntroButton"
);
const resumeLastPageButtons = [
  resumeLastPageButton,
  resumeLastPageIntroButton
];
const homeButton = document.getElementById("homeButton");
const backButton = document.getElementById("backButton");
const forwardButton = document.getElementById("forwardButton");
const reloadButton = document.getElementById("reloadButton");
const addressForm = document.getElementById("addressForm");
const addressInput = document.getElementById("addressInput");
const openButton = document.getElementById("openButton");
const historyButton = document.getElementById("historyButton");
const historyMenu = document.getElementById("historyMenu");
const historyCloseButton = document.getElementById("historyCloseButton");
const historyDateInput = document.getElementById("historyDateInput");
const clearHistoryDateButton = document.getElementById(
  "clearHistoryDateButton"
);
const clearAllHistoryButton = document.getElementById("clearAllHistoryButton");
const historyStatus = document.getElementById("historyStatus");
const historyList = document.getElementById("historyList");
const browserArea = document.getElementById("browserArea");
const statusText = document.getElementById("statusText");
const statusDot = document.querySelector(".status-dot");

const analyzeButton = document.getElementById("analyzeButton");
const cancelButton = document.getElementById("cancelButton");
const analysisPanel = document.getElementById("analysisPanel");
const analysisPanelToggle = document.getElementById("analysisPanelToggle");
const analysisPanelContent = document.getElementById("analysisPanelContent");
const analysisStateText = document.getElementById("analysisStateText");
const progressSection = document.getElementById("progressSection");
const progressToggle = document.getElementById("progressToggle");
const progressToggleSummary = document.getElementById(
  "progressToggleSummary"
);
const progressList = document.getElementById("progressList");
const progressRows = Array.from(
  document.querySelectorAll(".progress-row")
);
const translationProgressRow = progressRows.find(
  (row) => row.dataset.step === "translation"
);
const platformButtons = Array.from(
  document.querySelectorAll(".platform-option")
);
const platformDetection = document.getElementById("platformDetection");
const mediaSelectionPanel = document.getElementById("mediaSelectionPanel");
const mediaSelectionStatus = document.getElementById("mediaSelectionStatus");
const mediaCandidateList = document.getElementById("mediaCandidateList");
const retainMediaFileInput = document.getElementById("retainMediaFileInput");
const mediaSelectionError = document.getElementById("mediaSelectionError");
const refreshMediaButton = document.getElementById("refreshMediaButton");
const confirmMediaButton = document.getElementById("confirmMediaButton");
const bilibiliDownloadPanel = document.getElementById("bilibiliDownloadPanel");
const bilibiliDownloadStatus = document.getElementById(
  "bilibiliDownloadStatus"
);
const scanBilibiliMediaButton = document.getElementById(
  "scanBilibiliMediaButton"
);
const bilibiliDownloadChoices = document.getElementById(
  "bilibiliDownloadChoices"
);
const bilibiliVideoCandidateList = document.getElementById(
  "bilibiliVideoCandidateList"
);
const bilibiliAudioCandidateList = document.getElementById(
  "bilibiliAudioCandidateList"
);
const bilibiliAudioHint = document.getElementById("bilibiliAudioHint");
const bilibiliDownloadSummary = document.getElementById(
  "bilibiliDownloadSummary"
);
const bilibiliDownloadProgress = document.getElementById(
  "bilibiliDownloadProgress"
);
const bilibiliDownloadError = document.getElementById(
  "bilibiliDownloadError"
);
const startBilibiliDownloadButton = document.getElementById(
  "startBilibiliDownloadButton"
);
const cancelBilibiliDownloadButton = document.getElementById(
  "cancelBilibiliDownloadButton"
);
const bilibiliAnalysisHeading = document.getElementById(
  "bilibiliAnalysisHeading"
);

const providerInput = document.getElementById("providerInput");
const baseUrlInput = document.getElementById("baseUrlInput");
const apiKeyInput = document.getElementById("apiKeyInput");
const modelInput = document.getElementById("modelInput");
const modelOptions = document.getElementById("modelOptions");
const temperatureInput = document.getElementById("temperatureInput");
const maxTokensInput = document.getElementById("maxTokensInput");
const finalAiAnalysisEnabledInput = document.getElementById(
  "finalAiAnalysisEnabledInput"
);
const commentCollectionEnabledInput = document.getElementById(
  "commentCollectionEnabledInput"
);
const imageRecognitionEnabledInput = document.getElementById(
  "imageRecognitionEnabledInput"
);
const imageAiSettings = document.getElementById("imageAiSettings");
const imageProviderInput = document.getElementById("imageProviderInput");
const imageBaseUrlInput = document.getElementById("imageBaseUrlInput");
const imageApiKeyInput = document.getElementById("imageApiKeyInput");
const imageModelInput = document.getElementById("imageModelInput");
const imageModelOptions = document.getElementById("imageModelOptions");
const videoTranscriptionEnabledInput = document.getElementById(
  "videoTranscriptionEnabledInput"
);
const videoTranscriptionEnabledLabel = document.getElementById(
  "videoTranscriptionEnabledLabel"
);
const analysisSettingsSummary = document.getElementById(
  "analysisSettingsSummary"
);
const videoTranscriptionSettings = document.getElementById(
  "videoTranscriptionSettings"
);
const videoTranscriptionEngineInput = document.getElementById(
  "videoTranscriptionEngineInput"
);
const senseVoiceSettings = document.getElementById("senseVoiceSettings");
const senseVoicePythonPathInput = document.getElementById(
  "senseVoicePythonPathInput"
);
const senseVoiceModelPathInput = document.getElementById(
  "senseVoiceModelPathInput"
);
const senseVoiceCustomModelPathLabel = document.getElementById(
  "senseVoiceCustomModelPathLabel"
);
const senseVoiceCustomModelPathInput = document.getElementById(
  "senseVoiceCustomModelPathInput"
);
const senseVoiceDeviceInput = document.getElementById("senseVoiceDeviceInput");
const senseVoiceCustomDeviceLabel = document.getElementById(
  "senseVoiceCustomDeviceLabel"
);
const senseVoiceCustomDeviceInput = document.getElementById(
  "senseVoiceCustomDeviceInput"
);
const whisperSettings = document.getElementById("whisperSettings");
const whisperPythonPathInput = document.getElementById("whisperPythonPathInput");
const whisperModelPathInput = document.getElementById("whisperModelPathInput");
const whisperCustomModelPathLabel = document.getElementById(
  "whisperCustomModelPathLabel"
);
const whisperCustomModelPathInput = document.getElementById(
  "whisperCustomModelPathInput"
);
const whisperLanguageInput = document.getElementById("whisperLanguageInput");
const bilibiliTranscriptExportDirectoryInput = document.getElementById(
  "bilibiliTranscriptExportDirectoryInput"
);
const chooseBilibiliTranscriptExportDirectoryButton = document.getElementById(
  "chooseBilibiliTranscriptExportDirectoryButton"
);
const translationEnabledInput = document.getElementById(
  "translationEnabledInput"
);
const translationSettings = document.getElementById("translationSettings");
const translationProviderInputs = Array.from(
  document.querySelectorAll('input[name="translationProvider"]')
);
const localTranslationSettings = document.getElementById(
  "localTranslationSettings"
);
const apiTranslationSettings = document.getElementById(
  "apiTranslationSettings"
);
const translationPythonPathInput = document.getElementById(
  "translationPythonPathInput"
);
const translationLocalModelInput = document.getElementById(
  "translationLocalModelInput"
);
const translationApiProviderInput = document.getElementById(
  "translationApiProviderInput"
);
const translationProviderHint = document.getElementById(
  "translationProviderHint"
);
const translationApiBaseUrlInput = document.getElementById(
  "translationApiBaseUrlInput"
);
const translationApiKeyInput = document.getElementById(
  "translationApiKeyInput"
);
const translationApiModelInput = document.getElementById(
  "translationApiModelInput"
);
const translationApiModelOptions = document.getElementById(
  "translationApiModelOptions"
);
const translationRequestTimeoutInput = document.getElementById(
  "translationRequestTimeoutInput"
);
const translationMaxRetriesInput = document.getElementById(
  "translationMaxRetriesInput"
);
const testTranslationConnectionButton = document.getElementById(
  "testTranslationConnectionButton"
);
const translationConnectionStatus = document.getElementById(
  "translationConnectionStatus"
);
const testConnectionButton =
  document.getElementById("testConnectionButton");
const testImageConnectionButton = document.getElementById(
  "testImageConnectionButton"
);
const saveSettingsButton = document.getElementById("saveSettingsButton");
const settingsStatus = document.getElementById("settingsStatus");

const tabButtons = Array.from(document.querySelectorAll(".tab-button"));
const summaryTabButton = document.getElementById("summaryTabButton");
const evidenceTabButton = document.getElementById("evidenceTabButton");
const imageInfoTabButton = document.getElementById("imageInfoTabButton");
const commentsTabButton = document.getElementById("commentsTabButton");
const reportTabButton = document.getElementById("reportTabButton");
const summaryTitle = document.getElementById("summaryTitle");
const summaryAuthor = document.getElementById("summaryAuthor");
const summaryAuthorText = document.getElementById("summaryAuthorText");
const summaryWarnings = document.getElementById("summaryWarnings");
const xiaohongshuOnlySummaryFields = Array.from(
  document.querySelectorAll("[data-xiaohongshu-summary-only]")
);
const evidenceList = document.getElementById("evidenceList");
const imageInfoOutput = document.getElementById("imageInfoOutput");
const videoTranscriptOutput = document.getElementById(
  "videoTranscriptOutput"
);
const chineseTranscriptTabButton = document.getElementById(
  "chineseTranscriptTabButton"
);
const chineseTranscriptTab = document.getElementById("chineseTranscriptTab");
const chineseTranscriptOutput = document.getElementById(
  "chineseTranscriptOutput"
);
const commentsList = document.getElementById("commentsList");
const reportOutput = document.getElementById("reportOutput");
const rawOutput = document.getElementById("rawOutput");
const manualAiTextOutput = document.getElementById("manualAiTextOutput");
const systemPromptInput = document.getElementById("systemPromptInput");
const reportInstructionsInput = document.getElementById(
  "reportInstructionsInput"
);
const savePromptButton = document.getElementById("savePromptButton");
const resetPromptButton = document.getElementById("resetPromptButton");
const promptStatus = document.getElementById("promptStatus");
const systemPromptLabel = document.getElementById("systemPromptLabel");
const reportInstructionsLabel = document.getElementById(
  "reportInstructionsLabel"
);
const copyBilibiliFullTextButton = document.getElementById(
  "copyBilibiliFullTextButton"
);
const exportBilibiliTranscriptWordButton = document.getElementById(
  "exportBilibiliTranscriptWordButton"
);
const copyFullReportButton = document.getElementById("copyFullReportButton");
const copyManualAiTextButton = document.getElementById(
  "copyManualAiTextButton"
);
const exportManualAiTextButton = document.getElementById(
  "exportManualAiTextButton"
);
const exportFullReportButton = document.getElementById(
  "exportFullReportButton"
);
const retryButton = document.getElementById("retryButton");
const clearCacheButton = document.getElementById("clearCacheButton");
const cacheUsageText = document.getElementById("cacheUsageText");
const standardReportActionButtons = [
  copyFullReportButton,
  copyManualAiTextButton,
  exportManualAiTextButton,
  exportFullReportButton,
  retryButton
];

let currentSession = null;
let mediaSelectionSessionId = "";
let bilibiliDownloadState = null;
let lastBrowserUrl = "";
let currentPlatform = "xiaohongshu";
let currentTextProvider = "";
let currentImageProvider = "";
let currentTranslationApiProvider = "";
let textProviderProfiles = {};
let imageProviderProfiles = {};
let translationApiProviderProfiles = {};
let promptProfiles = {};
let lastAutoOpenedReportSessionId = "";
let browsingHistory = {
  items: [],
  dates: []
};
let lastOpenedUrl = "";
let appMode = "home";
let homeIntroHasPlayed = false;
let homeIntroTimer = null;

const ANALYSIS_PANEL_COLLAPSED_STORAGE_KEY =
  "insightHub.analysisPanelCollapsed";
const PROGRESS_COLLAPSED_STORAGE_KEY = "insightHub.progressCollapsed";
const PLATFORM_HOME_URLS = Object.freeze({
  bilibili: "https://www.bilibili.com/",
  xiaohongshu: "https://www.xiaohongshu.com/explore"
});

const PROGRESS_SUMMARY_STATES = [
  ["running", "running"],
  ["failed", "failed"],
  ["warning", "warning"],
  ["partial", "partial"],
  ["completed", "done"],
  ["skipped", "skipped"],
  ["cancelled", "cancelled"],
  ["pending", "pending"]
];

function normalizeHttpUrlInput(input) {
  const value = String(input || "").trim();

  if (!value) {
    return "";
  }

  const embeddedUrl = value.match(/https?:\/\/[^\s]+/i);
  const candidate = (embeddedUrl ? embeddedUrl[0] : value)
    .replace(/[)\]}>，。！？、；：]+$/u, "")
    .trim();

  try {
    const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(candidate);
    const url = new URL(hasScheme ? candidate : `https://${candidate}`);

    if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
      return "";
    }

    return url.toString();
  } catch {
    return "";
  }
}

function syncStartSubmitButton() {
  const hasValue = Boolean(startAddressInput.value.trim());

  startForm.classList.toggle("has-value", hasValue);
  startSubmitButton.disabled = !hasValue || startAddressInput.disabled;
  startSubmitButton.setAttribute("aria-hidden", String(!hasValue));
}

function setStartFeedback(state, message) {
  const loading = state === "loading";

  startForm.classList.toggle("loading", loading);
  startAddressInput.disabled = loading;
  syncStartSubmitButton();
  syncResumeLastPageButton();
  startMessage.hidden = !message;
  startMessage.textContent = message || "";
  startMessage.classList.toggle("error", state === "error");
}

function finishHomeIntro(options = {}) {
  if (homeIntroTimer) {
    window.clearTimeout(homeIntroTimer);
    homeIntroTimer = null;
  }

  document.body.classList.remove("intro-running");

  if (
    options.focus !== false &&
    appMode === "home" &&
    !startAddressInput.disabled
  ) {
    requestAnimationFrame(() => {
      startAddressInput.focus();
      startAddressInput.select();
    });
  }
}

function playHomeIntro() {
  if (homeIntroHasPlayed) {
    return false;
  }

  homeIntroHasPlayed = true;

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }

  document.body.classList.add("intro-running");
  homeIntroTimer = window.setTimeout(() => {
    finishHomeIntro();
  }, 1900);

  return true;
}

function showHomeMode(options = {}) {
  appMode = "home";
  document.body.classList.add("home-mode");
  document.body.classList.remove("browser-mode");
  browserArea.style.visibility = "visible";
  lastBrowserUrl = "";

  if (options.address !== undefined) {
    startAddressInput.value = options.address;
  }

  setStartFeedback(options.state || "ready", options.message || "");
  const introStarted = options.playIntro ? playHomeIntro() : false;
  const introRunning = document.body.classList.contains("intro-running");

  if (
    !introStarted &&
    !introRunning &&
    options.focus !== false &&
    options.state !== "loading"
  ) {
    requestAnimationFrame(() => {
      startAddressInput.focus();
      startAddressInput.select();
    });
  }
}

function showBrowserMode() {
  finishHomeIntro({ focus: false });
  appMode = "browser";
  document.body.classList.remove("home-mode");
  document.body.classList.add("browser-mode");
  setStartFeedback("ready", "");
}

async function navigateFromInput(input, options = {}) {
  finishHomeIntro({ focus: false });
  const normalizedUrl = normalizeHttpUrlInput(input);

  if (!normalizedUrl) {
    showHomeMode({
      address: String(input || "").trim(),
      state: "error",
      message: "请输入有效的 HTTP 或 HTTPS 网页地址"
    });
    return false;
  }

  startAddressInput.value = normalizedUrl;
  addressInput.value = normalizedUrl;
  setStartFeedback("loading", `正在打开 ${new URL(normalizedUrl).hostname}…`);

  if (options.fromToolbar) {
    openButton.disabled = true;
    setStatus("loading", "正在打开网页……");
  }

  try {
    await window.insightHub.navigate(normalizedUrl);
    return true;
  } catch (error) {
    console.error("[Browser] Navigation failed:", error);
    showHomeMode({
      address: normalizedUrl,
      state: "error",
      message: "页面无法访问，请检查网址后重试"
    });
    return false;
  } finally {
    openButton.disabled = false;
  }
}

function applyBrowserNavigationState(state = {}) {
  backButton.disabled = !state.canGoBack;
  forwardButton.disabled = !state.canGoForward;
  reloadButton.disabled = !state.canReload;
}

function flashBrowserNavigationButton(action) {
  const button = {
    back: backButton,
    forward: forwardButton,
    reload: reloadButton
  }[action];

  if (!button) {
    return;
  }

  button.classList.remove("is-triggered");
  void button.offsetWidth;
  button.classList.add("is-triggered");
}

async function runBrowserControl(action) {
  try {
    const result = await window.insightHub.controlBrowser(action);

    if (result && result.state) {
      applyBrowserNavigationState(result.state);
    }
  } catch (error) {
    console.error(`[Browser] ${action} failed:`, error);
    setStatus("error", "浏览器导航操作失败");
  }
}

const PROVIDER_DEFAULTS = {
  deepseek: {
    baseUrl: "https://api.deepseek.com",
    model: ""
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: ""
  },
  qwen: {
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus"
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: ""
  },
  custom: {
    baseUrl: "",
    model: ""
  }
};

const IMAGE_PROVIDER_DEFAULTS = {
  qwen: {
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-vl-plus"
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-1.5-flash"
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini"
  },
  custom: {
    baseUrl: "",
    model: ""
  }
};
const DEFAULT_MAX_OUTPUT_TOKENS = 12000;
const DEFAULT_TRANSLATION_MODEL = "Qwen/Qwen3-8B-MLX-4bit";

function detectPlatformFromUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();

    if (/(^|\.)bilibili\.com$|(^|\.)b23\.tv$/.test(hostname)) {
      return "bilibili";
    }

    if (/(^|\.)xiaohongshu\.com$|(^|\.)xhslink\.com$/.test(hostname)) {
      return "xiaohongshu";
    }
  } catch {
    return "";
  }

  return "";
}

function setCurrentPlatform(platform, options = {}) {
  const previousPlatform = currentPlatform;
  if (options.detected && currentPlatform === "local") return;
  currentPlatform = ["bilibili", "local"].includes(platform) ? platform : "xiaohongshu";
  document.getElementById("analysisPanelContent").classList.toggle("local-media-mode", currentPlatform === "local");
  document.getElementById("localMediaPanel").hidden = currentPlatform !== "local";
  homeButton.disabled = currentPlatform === "local";

  for (const button of platformButtons) {
    const active = button.dataset.platform === currentPlatform;
    button.classList.toggle("active", active);
    button.setAttribute("aria-checked", active ? "true" : "false");
  }

  const label = currentPlatform === "local" ? "本地音视频" : currentPlatform === "bilibili" ? "Bilibili" : "小红书";
  const homeButtonLabel = `前往${label}主页`;
  homeButton.setAttribute("aria-label", homeButtonLabel);
  homeButton.title = homeButtonLabel;
  platformDetection.textContent = options.detected === false
    ? `手动选择：${label}`
    : `已识别：${label}`;
  analyzeButton.textContent = currentPlatform === "bilibili"
    ? "Transcribe & Summarize"
    : "Analyze Note";
  analysisSettingsSummary.textContent = currentPlatform === "local"
    ? "识别模型设置（修改后请保存）"
    : currentPlatform === "bilibili"
    ? "AI & Transcription Settings"
    : "AI Provider";
  bilibiliDownloadPanel.hidden = currentPlatform !== "bilibili";
  bilibiliAnalysisHeading.hidden = currentPlatform !== "bilibili";
  videoTranscriptionEnabledLabel.style.display = currentPlatform !== "xiaohongshu"
    ? "none"
    : "flex";
  const xiaohongshuOnlySettings = [
    commentCollectionEnabledInput.closest("label"),
    imageRecognitionEnabledInput.closest("label"),
    imageAiSettings,
    testImageConnectionButton
  ];

  for (const element of xiaohongshuOnlySettings) {
    if (element) {
      element.style.display = currentPlatform !== "xiaohongshu" ? "none" : "";
    }
  }

  for (const element of xiaohongshuOnlySummaryFields) {
    element.hidden = currentPlatform === "bilibili";
  }

  for (const row of progressRows) {
    row.hidden = currentPlatform === "bilibili" &&
      !["audio", "video", "translation", "ai", "report"].includes(
        row.dataset.step
      );
  }

  summaryTabButton.textContent = currentPlatform === "bilibili"
    ? "视频信息"
    : "Summary";
  reportTabButton.textContent = currentPlatform === "bilibili"
    ? "AI Summary"
    : "Full Report";
  evidenceTabButton.hidden = currentPlatform === "bilibili";
  imageInfoTabButton.hidden = currentPlatform === "bilibili";
  commentsTabButton.hidden = currentPlatform === "bilibili";
  syncChineseTranscriptTab(currentSession && currentSession.videos);
  systemPromptLabel.textContent = currentPlatform === "bilibili"
    ? "Bilibili System Prompt"
    : "小红书 System Prompt";
  reportInstructionsLabel.textContent = currentPlatform === "bilibili"
    ? "Bilibili Analysis Instructions"
    : "小红书 Analysis Instructions";
  syncReportActions();

  if (
    previousPlatform !== currentPlatform &&
    tabButtons.some((button) => button.hidden && button.classList.contains("active"))
  ) {
    activateTab("summary");
  }

  if (previousPlatform !== currentPlatform) {
    renderPromptForCurrentPlatform();
  }

  syncImageSettingsVisibility();
  syncVideoSettingsVisibility();

  if (currentPlatform !== "bilibili") {
    mediaSelectionPanel.hidden = true;
  }

  renderBilibiliDownloadState(bilibiliDownloadState);
}

const WHISPER_MODEL_VALUES = new Set([
  "mlx-community/whisper-tiny-mlx",
  "mlx-community/whisper-base-mlx",
  "mlx-community/whisper-small-mlx",
  "mlx-community/whisper-medium-mlx",
  "mlx-community/whisper-large-v3-mlx"
]);

const SENSEVOICE_MODEL_VALUES = new Set(["iic/SenseVoiceSmall"]);
const SENSEVOICE_DEVICE_VALUES = new Set(["cpu", "mps", "cuda:0", "cuda"]);
const VIDEO_TRANSCRIPTION_ENGINES = new Set(["sensevoice", "whisper"]);
const SENSEVOICE_LANGUAGE_VALUES = new Set([
  "",
  "zh",
  "yue",
  "en",
  "yue",
  "ja",
  "ko",
  "nospeech"
]);

function cloneProviderProfiles(profiles) {
  return Object.entries(profiles || {}).reduce(
    (nextProfiles, [provider, profile]) => {
      nextProfiles[provider] = {
        baseUrl: String((profile && profile.baseUrl) || ""),
        model: String((profile && profile.model) || ""),
        models: normalizeModelOptions(profile && profile.models),
        apiKeyConfigured: Boolean(profile && profile.apiKeyConfigured)
      };

      return nextProfiles;
    },
    {}
  );
}

function getTranslationProviderValue() {
  const selected = translationProviderInputs.find((input) => input.checked);
  return selected ? selected.value : "local_qwen";
}

function setTranslationProviderValue(value) {
  const normalized = value === "openai_compatible"
    ? "openai_compatible"
    : "local_qwen";

  for (const input of translationProviderInputs) {
    input.checked = input.value === normalized;
  }
}

function getProviderLabel(selectElement, provider) {
  const option = Array.from(selectElement.options).find(
    (item) => item.value === provider
  );

  return option ? option.textContent : provider;
}

function getTextProviderProfile(provider) {
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.custom;
  const profile = textProviderProfiles[provider] || {};

  return {
    baseUrl: profile.baseUrl || defaults.baseUrl,
    model: profile.model || defaults.model || "",
    models: normalizeModelOptions(profile.models),
    apiKey: profile.apiKey || "",
    apiKeyConfigured: Boolean(profile.apiKeyConfigured)
  };
}

function getImageProviderProfile(provider) {
  const defaults =
    IMAGE_PROVIDER_DEFAULTS[provider] || IMAGE_PROVIDER_DEFAULTS.custom;
  const profile = imageProviderProfiles[provider] || {};

  return {
    baseUrl: profile.baseUrl || defaults.baseUrl,
    model: profile.model || defaults.model || "",
    models: normalizeModelOptions(profile.models),
    apiKey: profile.apiKey || "",
    apiKeyConfigured: Boolean(profile.apiKeyConfigured)
  };
}

function getTranslationApiProfile(provider) {
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.custom;
  const translationProfile = translationApiProviderProfiles[provider] || {};
  const connectionProfile = provider === "custom"
    ? translationProfile
    : textProviderProfiles[provider] || {};

  return {
    baseUrl: connectionProfile.baseUrl || defaults.baseUrl || "",
    model: translationProfile.model || "",
    models: normalizeModelOptions([
      ...normalizeModelOptions(translationProfile.models),
      ...normalizeModelOptions(connectionProfile.models)
    ]),
    apiKey: connectionProfile.apiKey || "",
    apiKeyConfigured: Boolean(connectionProfile.apiKeyConfigured)
  };
}

function getModelId(model) {
  if (!model) {
    return "";
  }

  if (typeof model === "string") {
    return model.replace(/^models\//, "");
  }

  return String(model.id || model.name || model.model || "").replace(
    /^models\//,
    ""
  );
}

function normalizeModelOptions(models) {
  const seen = new Set();

  return (Array.isArray(models) ? models : []).reduce((options, model) => {
    const id = getModelId(model).trim();

    if (!id || seen.has(id)) {
      return options;
    }

    seen.add(id);
    options.push(id);

    return options;
  }, []);
}

function renderModelOptions(datalist, models) {
  datalist.replaceChildren(
    ...normalizeModelOptions(models).map((model) => {
      const option = document.createElement("option");
      option.value = model;
      return option;
    })
  );
}

function serializeProviderProfiles(profiles) {
  return Object.entries(profiles || {}).reduce(
    (payload, [provider, profile]) => {
      payload[provider] = {
        baseUrl: String((profile && profile.baseUrl) || ""),
        model: String((profile && profile.model) || ""),
        models: normalizeModelOptions(profile && profile.models)
      };

      if (profile && profile.apiKey) {
        payload[provider].apiKey = profile.apiKey;
      }

      return payload;
    },
    {}
  );
}

function rememberTextProviderForm(provider = currentTextProvider) {
  if (!provider) {
    return;
  }

  const previous = textProviderProfiles[provider] || {};
  textProviderProfiles[provider] = {
    ...previous,
    baseUrl: baseUrlInput.value.trim(),
    model: modelInput.value.trim(),
    models: normalizeModelOptions(previous.models),
    apiKey: apiKeyInput.value,
    apiKeyConfigured: Boolean(previous.apiKeyConfigured || apiKeyInput.value)
  };
}

function rememberImageProviderForm(provider = currentImageProvider) {
  if (!provider) {
    return;
  }

  const previous = imageProviderProfiles[provider] || {};
  imageProviderProfiles[provider] = {
    ...previous,
    baseUrl: imageBaseUrlInput.value.trim(),
    model: imageModelInput.value.trim(),
    models: normalizeModelOptions(previous.models),
    apiKey: imageApiKeyInput.value,
    apiKeyConfigured: Boolean(
      previous.apiKeyConfigured || imageApiKeyInput.value
    )
  };
}

function renderTextProviderForm(provider) {
  const profile = getTextProviderProfile(provider);
  const providerLabel = getProviderLabel(providerInput, provider);

  baseUrlInput.value = profile.baseUrl;
  modelInput.value = profile.model;
  renderModelOptions(modelOptions, profile.models);
  apiKeyInput.value = profile.apiKey || "";
  apiKeyInput.placeholder = profile.apiKeyConfigured
    ? `Saved ${providerLabel} key is configured; leave blank to keep it`
    : `Enter ${providerLabel} API key`;
}

function renderImageProviderForm(provider) {
  const profile = getImageProviderProfile(provider);
  const providerLabel = getProviderLabel(imageProviderInput, provider);

  imageBaseUrlInput.value = profile.baseUrl;
  imageModelInput.value = profile.model;
  renderModelOptions(imageModelOptions, profile.models);
  imageApiKeyInput.value = profile.apiKey || "";
  imageApiKeyInput.placeholder = profile.apiKeyConfigured
    ? `Saved ${providerLabel} image key is configured; leave blank to keep it`
    : `Enter ${providerLabel} image API key`;
}

function rememberTranslationApiForm(
  provider = currentTranslationApiProvider
) {
  if (!provider) {
    return;
  }

  const previousTranslation = translationApiProviderProfiles[provider] || {};
  const modelOptions = normalizeModelOptions([
    ...normalizeModelOptions(previousTranslation.models),
    translationApiModelInput.value.trim()
  ]);
  translationApiProviderProfiles[provider] = {
    ...previousTranslation,
    model: translationApiModelInput.value.trim(),
    models: modelOptions
  };

  if (provider === "custom") {
    translationApiProviderProfiles[provider] = {
      ...translationApiProviderProfiles[provider],
      baseUrl: translationApiBaseUrlInput.value.trim(),
      apiKey: translationApiKeyInput.value,
      apiKeyConfigured: Boolean(
        previousTranslation.apiKeyConfigured || translationApiKeyInput.value
      )
    };
    return;
  }

  const previousConnection = textProviderProfiles[provider] || {};
  textProviderProfiles[provider] = {
    ...previousConnection,
    baseUrl: translationApiBaseUrlInput.value.trim(),
    apiKey: translationApiKeyInput.value,
    apiKeyConfigured: Boolean(
      previousConnection.apiKeyConfigured || translationApiKeyInput.value
    )
  };
}

function renderTranslationApiForm(provider) {
  const profile = getTranslationApiProfile(provider);
  const providerLabel = getProviderLabel(translationApiProviderInput, provider);

  translationApiBaseUrlInput.value = profile.baseUrl;
  translationApiModelInput.value = profile.model;
  renderModelOptions(translationApiModelOptions, profile.models);
  translationApiKeyInput.value = profile.apiKey || "";
  translationApiKeyInput.placeholder = profile.apiKeyConfigured
    ? `Saved ${providerLabel} key is configured; leave blank to keep it`
    : `Enter ${providerLabel} API key`;
  translationProviderHint.textContent = provider === "custom"
    ? "This custom endpoint is stored separately from the main AI provider."
    : "Base URL and API key are shared with this provider's AI settings.";
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  if (unitIndex === 0) {
    return `${size} ${units[unitIndex]}`;
  }

  return `${size.toFixed(size >= 10 ? 1 : 2)} ${units[unitIndex]}`;
}

function normalizeHistoryPayload(history) {
  const value = history || {};

  return {
    items: Array.isArray(value.items) ? value.items : [],
    dates: Array.isArray(value.dates) ? value.dates : []
  };
}

function formatHistoryDateLabel(date) {
  if (!date) {
    return "";
  }

  const parsed = new Date(`${date}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) {
    return date;
  }

  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function formatHistoryTime(value) {
  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  return parsed.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getHistoryTitle(item) {
  const title = String((item && item.title) || "").trim();

  if (title) {
    return title;
  }

  try {
    const url = new URL(item.url);
    return url.hostname || item.url;
  } catch {
    return item && item.url ? item.url : "Untitled page";
  }
}

function getHistoryUrlLabel(item) {
  try {
    const url = new URL(item.url);
    return `${url.hostname}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return item && item.url ? item.url : "";
  }
}

function syncResumeLastPageButton() {
  const latestItem = browsingHistory.items.find((item) => {
    return Boolean(normalizeHttpUrlInput(item && item.url));
  });
  const normalizedUrl = latestItem
    ? normalizeHttpUrlInput(latestItem.url)
    : "";

  lastOpenedUrl = normalizedUrl;
  const disabled =
    !lastOpenedUrl || startForm.classList.contains("loading");

  if (!lastOpenedUrl) {
    for (const button of resumeLastPageButtons) {
      button.disabled = true;
      button.setAttribute("aria-label", "暂无上一次打开的网页");
      button.title = "暂无上一次打开的网页";
    }
    return;
  }

  const pageLabel = getHistoryTitle(latestItem);
  const actionLabel = `返回上次打开的网页：${pageLabel}`;

  for (const button of resumeLastPageButtons) {
    button.disabled = disabled;
    button.setAttribute("aria-label", actionLabel);
    button.title = actionLabel;
  }
}

function setHistoryStatus(message) {
  historyStatus.textContent = message || "";
}

function syncHistoryMenuBrowserBounds() {
  if (historyMenu.hidden) {
    return;
  }

  requestAnimationFrame(() => {
    if (historyMenu.hidden) {
      return;
    }

    const rect = historyMenu.getBoundingClientRect();

    window.insightHub
      .setHistoryMenuOpen(true, rect.bottom)
      .catch((error) => {
        console.error("[History] Browser bounds sync failed:", error);
      });
  });
}

function setHistoryMenuOpen(isOpen) {
  historyMenu.hidden = !isOpen;
  historyButton.setAttribute("aria-expanded", String(isOpen));

  if (isOpen) {
    syncHistoryMenuBrowserBounds();
    refreshBrowsingHistory().catch((error) => {
      console.error("[History] Refresh failed:", error);
      setHistoryStatus("History unavailable.");
    });
  } else {
    window.insightHub.setHistoryMenuOpen(false, 0).catch((error) => {
      console.error("[History] Browser bounds sync failed:", error);
    });
  }
}

function renderBrowsingHistory(history) {
  browsingHistory = normalizeHistoryPayload(history);
  syncResumeLastPageButton();

  const selectedDate = historyDateInput.value;
  const items = selectedDate
    ? browsingHistory.items.filter((item) => item.date === selectedDate)
    : browsingHistory.items;

  if (!items.length) {
    historyList.replaceChildren(createHistoryEmptyState(selectedDate));
    setHistoryStatus(
      selectedDate
        ? `No visits on ${formatHistoryDateLabel(selectedDate)}.`
        : "No browsing history yet."
    );
    syncHistoryMenuBrowserBounds();
    return;
  }

  const fragment = document.createDocumentFragment();
  let previousDate = "";

  for (const item of items) {
    if (item.date !== previousDate) {
      previousDate = item.date;
      const group = document.createElement("div");
      group.className = "history-date-heading";
      group.textContent = formatHistoryDateLabel(item.date);
      fragment.appendChild(group);
    }

    fragment.appendChild(createHistoryItem(item));
  }

  historyList.replaceChildren(fragment);
  setHistoryStatus(
    selectedDate
      ? `${items.length} visit${items.length === 1 ? "" : "s"} on ${formatHistoryDateLabel(selectedDate)}.`
      : `${browsingHistory.items.length} visit${browsingHistory.items.length === 1 ? "" : "s"} saved.`
  );
  syncHistoryMenuBrowserBounds();
}

function createHistoryEmptyState(date) {
  const empty = document.createElement("div");
  empty.className = "history-empty";
  empty.textContent = date
    ? "No pages were visited on this date."
    : "Visited pages will appear here.";

  return empty;
}

function createHistoryItem(item) {
  const button = document.createElement("button");
  button.className = "history-item";
  button.type = "button";
  button.dataset.url = item.url;

  const title = document.createElement("span");
  title.className = "history-item-title";
  title.textContent = getHistoryTitle(item);

  const meta = document.createElement("span");
  meta.className = "history-item-meta";
  meta.textContent = [
    formatHistoryTime(item.visitedAt),
    getHistoryUrlLabel(item)
  ].filter(Boolean).join(" · ");

  button.append(title, meta);
  return button;
}

async function refreshBrowsingHistory() {
  const result = await window.insightHub.getBrowsingHistory();

  if (result.success) {
    renderBrowsingHistory(result.history);
    return;
  }

  setHistoryStatus(
    result.error && result.error.message
      ? result.error.message
      : "History unavailable."
  );
}

function readProgressCollapsedPreference() {
  try {
    return localStorage.getItem(PROGRESS_COLLAPSED_STORAGE_KEY) === "true";
  } catch (error) {
    return false;
  }
}

function writeProgressCollapsedPreference(collapsed) {
  try {
    localStorage.setItem(PROGRESS_COLLAPSED_STORAGE_KEY, String(collapsed));
  } catch (error) {
    console.warn("[UI] Progress collapse preference was not saved:", error);
  }
}

function readAnalysisPanelCollapsedPreference() {
  try {
    return (
      localStorage.getItem(ANALYSIS_PANEL_COLLAPSED_STORAGE_KEY) === "true"
    );
  } catch (error) {
    return false;
  }
}

function writeAnalysisPanelCollapsedPreference(collapsed) {
  try {
    localStorage.setItem(
      ANALYSIS_PANEL_COLLAPSED_STORAGE_KEY,
      String(collapsed)
    );
  } catch (error) {
    console.warn("[UI] Analysis panel collapse preference was not saved:", error);
  }
}

function setAnalysisPanelCollapsed(collapsed) {
  analysisPanel.classList.toggle("collapsed", collapsed);
  analysisPanelToggle.setAttribute("aria-expanded", String(!collapsed));
  analysisPanelToggle.setAttribute(
    "aria-label",
    collapsed ? "Expand analysis panel" : "Collapse analysis panel"
  );
  analysisPanelToggle.title = collapsed
    ? "Expand analysis panel"
    : "Collapse analysis panel";
  analysisPanelContent.setAttribute("aria-hidden", String(collapsed));

  window.insightHub.setAnalysisPanelOpen(!collapsed).catch((error) => {
    console.error("[UI] Analysis panel bounds sync failed:", error);
  });
}

function setProgressCollapsed(collapsed) {
  progressSection.classList.toggle("collapsed", collapsed);
  progressToggle.setAttribute("aria-expanded", String(!collapsed));
  progressToggle.title = collapsed
    ? "Show analysis steps"
    : "Hide analysis steps";
  progressList.hidden = collapsed;
}

function getProgressSummary(progress) {
  const steps = (progress && progress.steps) || {};
  const counts = {};

  for (const row of progressRows) {
    if (row.hidden) {
      continue;
    }

    const step = steps[row.dataset.step];
    const state = step && step.state ? step.state : "pending";
    counts[state] = (counts[state] || 0) + 1;
  }

  const parts = PROGRESS_SUMMARY_STATES
    .filter(([state]) => counts[state])
    .map(([state, label]) => `${counts[state]} ${label}`);

  const visibleStepCount = progressRows.filter((row) => !row.hidden).length;

  return parts.length ? parts.join(", ") : `${visibleStepCount} pending`;
}

function renderProgressSummary(progress) {
  progressToggleSummary.textContent = getProgressSummary(progress);
}

function renderCacheUsage(cache) {
  const totalBytes = cache && Number.isFinite(cache.totalBytes)
    ? cache.totalBytes
    : 0;

  cacheUsageText.textContent = `Cache used: ${formatBytes(totalBytes)}`;

  if (cache) {
    cacheUsageText.title =
      `Browser cache: ${formatBytes(cache.browserCacheBytes)}\n` +
      `Analysis history: ${formatBytes(cache.analysisSessionBytes)}`;
  }
}

async function refreshCacheUsage() {
  const result = await window.insightHub.getCacheInfo();

  if (result.success) {
    renderCacheUsage(result.cache);
    return;
  }

  cacheUsageText.textContent = "Cache used: unavailable";
}

const WHISPER_MODEL_ALIASES = {
  "mlx-community/whisper-tiny": "mlx-community/whisper-tiny-mlx",
  "mlx-community/whisper-base": "mlx-community/whisper-base-mlx",
  "mlx-community/whisper-small": "mlx-community/whisper-small-mlx",
  "mlx-community/whisper-medium": "mlx-community/whisper-medium-mlx",
  "mlx-community/whisper-large-v3": "mlx-community/whisper-large-v3-mlx"
};

const WHISPER_LANGUAGE_VALUES = new Set([
  "",
  "zh",
  "en",
  "ja",
  "ko",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ru",
  "ar",
  "hi",
  "bn",
  "id",
  "vi",
  "th",
  "tr",
  "nl",
  "pl",
  "uk",
  "sv",
  "da",
  "no",
  "fi",
  "el",
  "he",
  "fa",
  "ur",
  "ms"
]);

function setStatus(state, message) {
  statusText.textContent = message;

  if (state === "loading") {
    statusDot.style.background = "#ff9f0a";
  } else if (state === "error") {
    statusDot.style.background = "#ff3b30";
  } else {
    statusDot.style.background = "#34c759";
  }
}

function syncAnalysisStatus(session) {
  const presenter = window.InsightHubAnalysisStatus;

  if (!presenter) {
    return;
  }

  const status = presenter.getAnalysisStatusPresentation(session);

  if (status) {
    setStatus(status.state, status.message);
  }
}

function displayText(value) {
  return value ? String(value) : "Unavailable";
}

function normalizeBrowserUrlForReset(value) {
  const text = String(value || "").trim();

  if (!text) {
    return "";
  }

  try {
    const url = new URL(text);
    const hostname = url.hostname.toLowerCase();
    const bilibiliVideo = url.pathname.match(/\/video\/(BV[\w]+|av\d+)/i);

    if (/(^|\.)bilibili\.com$/.test(hostname) && bilibiliVideo) {
      return `bilibili:${bilibiliVideo[1].toLowerCase()}:p=${url.searchParams.get("p") || "1"}`;
    }

    const bilibiliEpisode = url.pathname.match(/\/bangumi\/play\/(ep\d+|ss\d+)/i);

    if (/(^|\.)bilibili\.com$/.test(hostname) && bilibiliEpisode) {
      return `bilibili:${bilibiliEpisode[1].toLowerCase()}`;
    }

    const xiaohongshuNote = url.pathname.match(
      /\/(?:explore|discovery\/item)\/([a-z\d]+)/i
    );

    if (/(^|\.)xiaohongshu\.com$/.test(hostname) && xiaohongshuNote) {
      return `xiaohongshu:${xiaohongshuNote[1].toLowerCase()}`;
    }

    url.hash = "";
    for (const name of [
      "spm_id_from",
      "vd_source",
      "share_source",
      "share_medium",
      "share_plat",
      "share_session_id",
      "xsec_source",
      "xsec_token"
    ]) {
      url.searchParams.delete(name);
    }
    url.searchParams.sort();
    return url.toString();
  } catch {
    return text.split("#")[0];
  }
}

function didBrowserUrlChange(url) {
  const normalized = normalizeBrowserUrlForReset(url);

  if (!normalized) {
    return false;
  }

  if (!lastBrowserUrl) {
    lastBrowserUrl = normalized;
    return false;
  }

  if (lastBrowserUrl === normalized) {
    return false;
  }

  lastBrowserUrl = normalized;
  return true;
}

function appendImageInfoList(lines, label, items) {
  if (!Array.isArray(items) || !items.length) {
    return;
  }

  lines.push(`${label}:`);
  for (const item of items) {
    const text = String(item || "").trim();
    if (text) {
      lines.push(`- ${text}`);
    }
  }
  lines.push("");
}

function formatImageInfo(images) {
  if (!images || !images.length) {
    return "No image info yet.";
  }

  const lines = [];

  for (const image of images) {
    const imageNumber = Number.isFinite(Number(image.index))
      ? Number(image.index) + 1
      : lines.filter((line) => line.startsWith("IMAGE-")).length + 1;
    const analysis = image.imageAnalysis || {};
    const source = image.sourceUrl || image.resolvedSrc || image.src || "";

    lines.push(`IMAGE-${imageNumber}`);
    lines.push(`Status: ${image.ocrStatus || image.analysisStatus || "unknown"}`);

    if (analysis.imageType) {
      lines.push(`Image type: ${analysis.imageType}`);
    }

    if (typeof analysis.hasUsefulInformation === "boolean") {
      lines.push(
        `Useful information: ${analysis.hasUsefulInformation ? "yes" : "no"}`
      );
    }

    if (source) {
      lines.push(`Source: ${source}`);
    }

    if (image.error) {
      lines.push(`Error: ${image.error}`);
    }

    if (analysis.ocrText || image.ocrText) {
      lines.push("");
      lines.push("OCR text:");
      lines.push(analysis.ocrText || image.ocrText);
    }

    if (analysis.visualDescription) {
      lines.push("");
      lines.push("Visual description:");
      lines.push(analysis.visualDescription);
    }

    lines.push("");
    appendImageInfoList(lines, "Facts", analysis.facts);
    appendImageInfoList(lines, "Methods or steps", analysis.methodsOrSteps);
    appendImageInfoList(lines, "Recommendations", analysis.recommendations);
    appendImageInfoList(lines, "Warnings", analysis.warnings);
    appendImageInfoList(lines, "Uncertain content", analysis.uncertainContent);

    if (!analysis.ocrText && !image.ocrText && !analysis.visualDescription) {
      lines.push("No extracted image text or visual description.");
      lines.push("");
    }

    lines.push("");
  }

  return lines.join("\n").trim();
}

function formatVideoTranscript(videos) {
  const transcripts = (videos || [])
    .map((video) => {
      const segments = video && video.transcription &&
        Array.isArray(video.transcription.segments)
        ? video.transcription.segments
        : [];

      if (segments.some((segment) => String(segment && segment.text || "").trim())) {
        return segments
          .map((segment) => {
            const text = String(segment && segment.text || "").trim();

            if (!text) {
              return "";
            }

            return `[${formatTranscriptTimestampRange(segment.start, segment.end)}] ${text}`;
          })
          .filter(Boolean)
          .join("\n");
      }

      return String(video.transcriptionText || "").trim();
    })
    .filter(Boolean);

  return transcripts.length
    ? transcripts.join("\n\n")
    : "No video transcript yet.";
}

function syncReportActions() {
  const isBilibili = currentPlatform === "bilibili";
  const hasBilibiliSession = Boolean(
    currentSession &&
    currentSession.source &&
    currentSession.source.platform === "bilibili"
  );
  const fullText = String(videoTranscriptOutput.textContent || "").trim();

  copyBilibiliFullTextButton.hidden = !isBilibili;
  copyBilibiliFullTextButton.disabled =
    !isBilibili ||
    !hasBilibiliSession ||
    !fullText ||
    fullText === "No video transcript yet.";
  exportBilibiliTranscriptWordButton.hidden = !isBilibili;
  exportBilibiliTranscriptWordButton.disabled =
    !isBilibili ||
    !hasBilibiliSession ||
    !fullText ||
    fullText === "No video transcript yet.";

  for (const button of standardReportActionButtons) {
    button.hidden = isBilibili;
  }
}

function formatTranscriptTimestampRange(start, end) {
  const startNumber = Math.max(0, Number(start) || 0);
  const endNumber = Math.max(0, Number(end) || 0);
  const startText = formatTranscriptTimestamp(startNumber);
  const endText = formatTranscriptTimestamp(endNumber);

  return endNumber > startNumber ? `${startText}-${endText}` : startText;
}

function formatTranscriptTimestamp(value) {
  const seconds = Math.floor(Math.max(0, Number(value) || 0));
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

function formatChineseTranscript(videos) {
  const translated = (videos || [])
    .map((video, index) => ({
      index,
      text: String(video.translation && video.translation.text || "").trim()
    }))
    .filter((item) => item.text);

  if (!translated.length) {
    return "No Chinese transcript yet.";
  }

  if (translated.length === 1) {
    return translated[0].text;
  }

  return translated
    .map((item) => `Video ${item.index + 1}\n${item.text}`)
    .join("\n\n");
}

function activateTab(tabName) {
  for (const button of tabButtons) {
    button.classList.toggle("active", button.dataset.tab === tabName);
  }

  for (const panel of document.querySelectorAll(".tab-panel")) {
    panel.classList.toggle("active", panel.id === `${tabName}Tab`);
  }
}

function syncChineseTranscriptTab(videos) {
  const hasChineseTranscript = (videos || []).some((video) => {
    return String(video.translation && video.translation.text || "").trim();
  });
  const shouldHide = currentPlatform === "bilibili" || !hasChineseTranscript;

  chineseTranscriptTabButton.hidden = shouldHide;
  chineseTranscriptTab.hidden = shouldHide;

  if (shouldHide && chineseTranscriptTabButton.classList.contains("active")) {
    activateTab("summary");
  }
}

function cleanLabeledInputValue(value) {
  const text = String(value || "").trim();
  const match = text.match(/^[A-Za-z ]+:\s*(.+)$/);

  return match ? match[1].trim() : text;
}

function normalizeWhisperLanguageValue(value) {
  const language = cleanLabeledInputValue(value).toLowerCase();

  if (language === "auto") {
    return "";
  }

  return WHISPER_LANGUAGE_VALUES.has(language) ? language : "zh";
}

function normalizeVideoTranscriptionEngineValue(value) {
  const engine = cleanLabeledInputValue(value).toLowerCase();

  return VIDEO_TRANSCRIPTION_ENGINES.has(engine) ? engine : "sensevoice";
}

function normalizeSenseVoiceLanguageValue(value) {
  const language = cleanLabeledInputValue(value).toLowerCase();

  if (language === "auto") {
    return "";
  }

  return SENSEVOICE_LANGUAGE_VALUES.has(language) ? language : "zh";
}

function getWhisperModelPathFromForm() {
  if (whisperModelPathInput.value === "__custom__") {
    return cleanLabeledInputValue(whisperCustomModelPathInput.value);
  }

  return whisperModelPathInput.value || "mlx-community/whisper-medium-mlx";
}

function getSenseVoiceModelPathFromForm() {
  if (senseVoiceModelPathInput.value === "__custom__") {
    return cleanLabeledInputValue(senseVoiceCustomModelPathInput.value);
  }

  return senseVoiceModelPathInput.value || "iic/SenseVoiceSmall";
}

function getSenseVoiceDeviceFromForm() {
  if (senseVoiceDeviceInput.value === "__custom__") {
    return cleanLabeledInputValue(senseVoiceCustomDeviceInput.value);
  }

  return senseVoiceDeviceInput.value || "cpu";
}

function renderWhisperModelPath(value) {
  const rawModelPath = cleanLabeledInputValue(
    value || "mlx-community/whisper-medium-mlx"
  );
  const modelPath = WHISPER_MODEL_ALIASES[rawModelPath] || rawModelPath;

  if (WHISPER_MODEL_VALUES.has(modelPath)) {
    whisperModelPathInput.value = modelPath;
    whisperCustomModelPathInput.value = "";
  } else {
    whisperModelPathInput.value = "__custom__";
    whisperCustomModelPathInput.value = modelPath;
  }

  syncWhisperModelSettingsVisibility();
}

function renderSenseVoiceModelPath(value) {
  const modelPath = cleanLabeledInputValue(value || "iic/SenseVoiceSmall");

  if (SENSEVOICE_MODEL_VALUES.has(modelPath)) {
    senseVoiceModelPathInput.value = modelPath;
    senseVoiceCustomModelPathInput.value = "";
  } else {
    senseVoiceModelPathInput.value = "__custom__";
    senseVoiceCustomModelPathInput.value = modelPath;
  }

  syncSenseVoiceModelSettingsVisibility();
}

function renderSenseVoiceDevice(value) {
  const device = cleanLabeledInputValue(value || "cpu").toLowerCase();

  if (SENSEVOICE_DEVICE_VALUES.has(device)) {
    senseVoiceDeviceInput.value = device;
    senseVoiceCustomDeviceInput.value = "";
  } else {
    senseVoiceDeviceInput.value = "__custom__";
    senseVoiceCustomDeviceInput.value = device;
  }

  syncSenseVoiceDeviceSettingsVisibility();
}

function collectSettingsFromForm() {
  rememberTextProviderForm(providerInput.value);
  rememberImageProviderForm(imageProviderInput.value);
  rememberTranslationApiForm(translationApiProviderInput.value);

  return {
    provider: providerInput.value,
    baseUrl: baseUrlInput.value.trim(),
    apiKey: apiKeyInput.value,
    model: modelInput.value.trim(),
    providerSettings: serializeProviderProfiles(textProviderProfiles),
    finalAiAnalysisEnabled: finalAiAnalysisEnabledInput.checked,
    commentCollectionEnabled: commentCollectionEnabledInput.checked,
    imageRecognitionEnabled: imageRecognitionEnabledInput.checked,
    imageProvider: imageProviderInput.value,
    imageBaseUrl: imageBaseUrlInput.value.trim(),
    imageApiKey: imageApiKeyInput.value,
    imageModel: imageModelInput.value.trim(),
    imageProviderSettings: serializeProviderProfiles(imageProviderProfiles),
    videoTranscriptionEnabled: videoTranscriptionEnabledInput.checked,
    videoTranscriptionEngine: normalizeVideoTranscriptionEngineValue(
      videoTranscriptionEngineInput.value
    ),
    bilibiliTranscriptExportDirectory:
      bilibiliTranscriptExportDirectoryInput.value.trim(),
    senseVoicePythonPath: cleanLabeledInputValue(senseVoicePythonPathInput.value),
    senseVoiceModelPath: getSenseVoiceModelPathFromForm(),
    senseVoiceLanguage: normalizeSenseVoiceLanguageValue(whisperLanguageInput.value),
    senseVoiceDevice: getSenseVoiceDeviceFromForm(),
    whisperPythonPath: cleanLabeledInputValue(whisperPythonPathInput.value),
    whisperModelPath: getWhisperModelPathFromForm(),
    whisperLanguage: normalizeWhisperLanguageValue(whisperLanguageInput.value),
    translationEnabled: translationEnabledInput.checked,
    translationProvider: getTranslationProviderValue(),
    translationPythonPath: cleanLabeledInputValue(
      translationPythonPathInput.value
    ),
    translationLocalModel:
      translationLocalModelInput.value.trim() || DEFAULT_TRANSLATION_MODEL,
    translationApiProvider: translationApiProviderInput.value,
    translationApiProviderSettings: serializeProviderProfiles(
      translationApiProviderProfiles
    ),
    translationApiBaseUrl: translationApiBaseUrlInput.value.trim(),
    translationApiKey: translationApiKeyInput.value,
    translationApiModel: translationApiModelInput.value.trim(),
    translationRequestTimeoutMs: Number(
      translationRequestTimeoutInput.value || 60000
    ),
    translationMaxRetries: Number(translationMaxRetriesInput.value || 0),
    temperature: Number(temperatureInput.value || 0.2),
    maxOutputTokens: Number(maxTokensInput.value || DEFAULT_MAX_OUTPUT_TOKENS)
  };
}

function renderSettings(settings) {
  const ai = (settings && settings.ai) || {};
  promptProfiles = settings && settings.prompts
    ? { ...settings.prompts }
    : promptProfiles;
  textProviderProfiles = cloneProviderProfiles(ai.providerSettings);
  imageProviderProfiles = cloneProviderProfiles(ai.imageProviderSettings);
  translationApiProviderProfiles = cloneProviderProfiles(
    ai.translationApiProviderSettings
  );
  providerInput.value = ai.provider || "deepseek";
  textProviderProfiles[providerInput.value] = {
    ...(textProviderProfiles[providerInput.value] || {}),
    baseUrl: ai.baseUrl || "",
    model: ai.model || "",
    models: normalizeModelOptions(
      textProviderProfiles[providerInput.value] &&
        textProviderProfiles[providerInput.value].models
    ),
    apiKeyConfigured: Boolean(ai.apiKeyConfigured)
  };
  currentTextProvider = providerInput.value;
  renderTextProviderForm(currentTextProvider);
  temperatureInput.value = ai.temperature ?? 0.2;
  maxTokensInput.value = ai.maxOutputTokens || DEFAULT_MAX_OUTPUT_TOKENS;
  finalAiAnalysisEnabledInput.checked = ai.finalAiAnalysisEnabled !== false;
  commentCollectionEnabledInput.checked =
    ai.commentCollectionEnabled !== false;
  imageRecognitionEnabledInput.checked = Boolean(ai.imageRecognitionEnabled);
  imageProviderInput.value = ai.imageProvider || "qwen";
  imageProviderProfiles[imageProviderInput.value] = {
    ...(imageProviderProfiles[imageProviderInput.value] || {}),
    baseUrl: ai.imageBaseUrl || "",
    model: ai.imageModel || "",
    models: normalizeModelOptions(
      imageProviderProfiles[imageProviderInput.value] &&
        imageProviderProfiles[imageProviderInput.value].models
    ),
    apiKeyConfigured: Boolean(ai.imageApiKeyConfigured)
  };
  currentImageProvider = imageProviderInput.value;
  renderImageProviderForm(currentImageProvider);
  videoTranscriptionEnabledInput.checked = Boolean(
    ai.videoTranscriptionEnabled
  );
  videoTranscriptionEngineInput.value = normalizeVideoTranscriptionEngineValue(
    ai.videoTranscriptionEngine || "sensevoice"
  );
  bilibiliTranscriptExportDirectoryInput.value = String(
    ai.bilibiliTranscriptExportDirectory || ""
  );
  senseVoicePythonPathInput.value = cleanLabeledInputValue(
    ai.senseVoicePythonPath || ""
  );
  renderSenseVoiceModelPath(ai.senseVoiceModelPath || "iic/SenseVoiceSmall");
  renderSenseVoiceDevice(ai.senseVoiceDevice || "cpu");
  whisperPythonPathInput.value = cleanLabeledInputValue(ai.whisperPythonPath || "");
  renderWhisperModelPath(ai.whisperModelPath || "mlx-community/whisper-medium-mlx");
  whisperLanguageInput.value =
    videoTranscriptionEngineInput.value === "sensevoice"
      ? normalizeSenseVoiceLanguageValue(ai.senseVoiceLanguage ?? "zh")
      : normalizeWhisperLanguageValue(ai.whisperLanguage ?? "zh");
  translationEnabledInput.checked = Boolean(ai.translationEnabled);
  setTranslationProviderValue(ai.translationProvider);
  translationPythonPathInput.value = cleanLabeledInputValue(
    ai.translationPythonPath || ""
  );
  translationLocalModelInput.value =
    ai.translationLocalModel || DEFAULT_TRANSLATION_MODEL;
  translationApiProviderInput.value = ["deepseek", "qwen", "openai", "custom"]
    .includes(ai.translationApiProvider)
    ? ai.translationApiProvider
    : "deepseek";
  const selectedTranslationProfile =
    translationApiProviderProfiles[translationApiProviderInput.value] || {};
  translationApiProviderProfiles[translationApiProviderInput.value] = {
    ...selectedTranslationProfile,
    baseUrl:
      selectedTranslationProfile.baseUrl || ai.translationApiBaseUrl || "",
    model: selectedTranslationProfile.model || ai.translationApiModel || "",
    apiKeyConfigured: Boolean(
      selectedTranslationProfile.apiKeyConfigured ||
        ai.translationApiKeyConfigured
    )
  };
  currentTranslationApiProvider = translationApiProviderInput.value;
  renderTranslationApiForm(currentTranslationApiProvider);
  translationRequestTimeoutInput.value =
    ai.translationRequestTimeoutMs || 60000;
  translationMaxRetriesInput.value = ai.translationMaxRetries ?? 3;
  syncImageSettingsVisibility();
  syncVideoSettingsVisibility();
  renderPromptForCurrentPlatform();
}

function applyProviderDefaults(provider, force = false) {
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.custom;

  if (force || !baseUrlInput.value.trim()) {
    baseUrlInput.value = defaults.baseUrl;
  }

  if ((force || !modelInput.value.trim()) && defaults.model) {
    modelInput.value = defaults.model;
  }
}

function applyImageProviderDefaults(provider, force = false) {
  const defaults =
    IMAGE_PROVIDER_DEFAULTS[provider] || IMAGE_PROVIDER_DEFAULTS.custom;

  if (force || !imageBaseUrlInput.value.trim()) {
    imageBaseUrlInput.value = defaults.baseUrl;
  }

  if ((force || !imageModelInput.value.trim()) && defaults.model) {
    imageModelInput.value = defaults.model;
  }
}

function syncImageSettingsVisibility() {
  imageAiSettings.style.display =
    currentPlatform === "xiaohongshu" && imageRecognitionEnabledInput.checked
    ? "grid"
    : "none";
}

function syncVideoSettingsVisibility() {
  videoTranscriptionSettings.style.display =
    videoTranscriptionEnabledInput.checked || ["bilibili", "local"].includes(currentPlatform)
      ? "grid"
      : "none";
  syncTranscriptionEngineSettingsVisibility();
  syncTranslationSettingsVisibility();
}

function syncTranslationSettingsVisibility() {
  const enabled = translationEnabledInput.checked;
  const isApi = getTranslationProviderValue() === "openai_compatible";

  translationSettings.style.display = enabled ? "grid" : "none";
  localTranslationSettings.style.display = enabled && !isApi ? "grid" : "none";
  apiTranslationSettings.style.display = enabled && isApi ? "grid" : "none";
  testTranslationConnectionButton.textContent = isApi
    ? "Test API"
    : "Test Local Model";
  syncTranslationProgressVisibility();
}

function syncTranslationProgressVisibility() {
  if (!translationProgressRow) {
    return;
  }

  translationProgressRow.hidden = !translationEnabledInput.checked;
  renderProgressSummary(currentSession && currentSession.progress);
}

function syncTranscriptionEngineSettingsVisibility() {
  const isWhisper = videoTranscriptionEngineInput.value === "whisper";

  senseVoiceSettings.style.display = isWhisper ? "none" : "grid";
  whisperSettings.style.display = isWhisper ? "grid" : "none";
}

function syncSenseVoiceModelSettingsVisibility() {
  senseVoiceCustomModelPathLabel.style.display =
    senseVoiceModelPathInput.value === "__custom__" ? "grid" : "none";
}

function syncSenseVoiceDeviceSettingsVisibility() {
  senseVoiceCustomDeviceLabel.style.display =
    senseVoiceDeviceInput.value === "__custom__" ? "grid" : "none";
}

function syncWhisperModelSettingsVisibility() {
  whisperCustomModelPathLabel.style.display =
    whisperModelPathInput.value === "__custom__" ? "grid" : "none";
}

function renderPrompt(prompt) {
  const value = prompt || {};

  systemPromptInput.value = value.systemPrompt || "";
  reportInstructionsInput.value = value.reportInstructions || "";
  const label = currentPlatform === "bilibili" ? "Bilibili" : "小红书";
  promptStatus.textContent = value.isDefault
    ? `${label} · Using default prompt.`
    : `${label} · Using custom prompt.`;
}

function renderPromptForCurrentPlatform() {
  const prompt = promptProfiles[currentPlatform];

  if (prompt) {
    renderPrompt(prompt);
  }
}

function renderMediaSelection(session) {
  const media = session && session.mediaSelection;
  const sessionId = String(session && session.sessionId || "");

  if (sessionId !== mediaSelectionSessionId) {
    mediaSelectionSessionId = sessionId;
    mediaCandidateList.replaceChildren();
    retainMediaFileInput.checked = false;
  }

  const shouldShow = Boolean(
    session &&
      session.source &&
      session.source.platform === "bilibili" &&
      media &&
      session.progress &&
      session.progress.status === "awaiting_media_selection" &&
      ["waiting", "refreshing"].includes(media.status)
  );

  mediaSelectionPanel.hidden = !shouldShow;

  if (!shouldShow) {
    return;
  }

  const previous = {
    candidateId: getCheckedCandidateId("bilibili-media"),
    retain: retainMediaFileInput.checked
  };
  const candidates = Array.isArray(media.candidates) ? media.candidates : [];

  renderMediaCandidateList(mediaCandidateList, candidates, "bilibili-media");
  restoreCheckedCandidate("bilibili-media", previous.candidateId);
  retainMediaFileInput.checked = previous.retain;
  mediaSelectionStatus.textContent = media.status === "refreshing"
    ? "正在刷新候选音轨……"
    : candidates.length > 0
      ? `已验证 ${candidates.length} 条可下载音轨，请自主选择。`
      : "暂未发现可下载音轨。请先播放视频，然后点击刷新。";
  mediaSelectionError.textContent = media.error || "";
  refreshMediaButton.disabled = media.status === "refreshing";
  syncMediaSelection();
}

function renderMediaCandidateList(container, candidates, inputName, options = {}) {
  container.replaceChildren();

  if (!candidates.length) {
    const empty = document.createElement("p");
    empty.className = "media-candidate-empty";
    empty.textContent = "没有可用选项";
    container.appendChild(empty);
    return;
  }

  for (const candidate of candidates) {
    const label = document.createElement("label");
    label.className = "media-candidate-card";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = inputName;
    input.value = candidate.id;
    input.disabled = Boolean(
      typeof options.isDisabled === "function" && options.isDisabled(candidate)
    );
    label.classList.toggle("disabled", input.disabled);
    const description = document.createElement("span");
    description.className = "media-candidate-description";
    const title = document.createElement("strong");
    const detail = document.createElement("span");
    const metadata = document.createElement("span");
    const source = document.createElement("span");
    title.textContent = getMediaCandidateTitle(candidate);
    detail.textContent = getMediaCandidateDetail(candidate);
    metadata.textContent = getMediaCandidateMetadata(candidate);
    source.textContent = candidate.source === "bilibili-playinfo"
      ? "Bilibili 播放信息"
      : "Cat Catch 捕获";
    description.append(title, detail);

    if (metadata.textContent) {
      description.append(metadata);
    }

    description.append(source);

    if (input.disabled && options.disabledText) {
      const disabledReason = document.createElement("span");
      disabledReason.textContent = options.disabledText;
      description.append(disabledReason);
    }

    label.append(input, description);
    container.appendChild(label);
  }
}

function getMediaCandidateTitle(candidate) {
  if (candidate.kind === "audio") {
    const bitrate = candidate.bandwidth
      ? `${Math.round(candidate.bandwidth / 1000)} kbps`
      : "码率未知";
    return `音频资源 · ${bitrate}`;
  }

  if (candidate.kind === "video") {
    const resolution = candidate.height
      ? `${candidate.height}P${candidate.frameRate ? ` · ${candidate.frameRate}` : ""}`
      : "分辨率待识别";
    return `视频资源 · ${resolution}（自动补音轨）`;
  }

  return candidate.height
    ? `音视频资源 · ${candidate.height}P`
    : "音视频资源";
}

function getMediaCandidateDetail(candidate) {
  const extension = String(candidate.ext || "").toUpperCase();
  const mimeType = String(candidate.mimeType || "").toLowerCase();
  const fileType = extension && mimeType
    ? `${extension}（${mimeType}）`
    : extension || mimeType || "未知";
  const size = candidate.size
    ? `${candidate.sizeEstimated ? "约 " : ""}${formatBytes(candidate.size)}`
    : candidate.sizeProbeFailed
      ? "暂无法获取"
      : "未知";

  return `文件类型：${fileType} · 大小：${size}`;
}

function getMediaCandidateMetadata(candidate) {
  return [
    candidate.codecs ? `编码：${candidate.codecs}` : "",
    candidate.frameRate ? `帧率：${candidate.frameRate}` : ""
  ].filter(Boolean).join(" · ");
}

function getCheckedCandidateId(name) {
  const input = document.querySelector(`input[name="${name}"]:checked`);
  return input ? input.value : "";
}

function restoreCheckedCandidate(name, id) {
  if (!id) {
    return;
  }

  const input = Array.from(
    document.querySelectorAll(`input[name="${name}"]`)
  ).find((item) => item.value === id);

  if (input) {
    input.checked = true;
  }
}

function syncMediaSelection() {
  confirmMediaButton.disabled = !isMediaSelectionComplete();
}

function isMediaSelectionComplete() {
  return Boolean(getCheckedCandidateId("bilibili-media"));
}

function getMediaSelectionPayload() {
  return {
    candidateId: getCheckedCandidateId("bilibili-media"),
    retainMediaFile: retainMediaFileInput.checked,
    savePath: ""
  };
}

function createSuggestedMediaName(session, candidate) {
  const rawTitle = session && session.source && session.source.title
    ? session.source.title
    : "bilibili-media";
  const title = rawTitle
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100) || "bilibili-media";
  const extension = candidate && candidate.kind === "audio"
    ? "m4a"
    : candidate && candidate.kind === "video"
      ? "mp4"
      : String(candidate && candidate.ext || "").toLowerCase() || "mp4";

  return {
    defaultName: `${title}.${extension}`,
    extension
  };
}

function renderBilibiliDownloadState(state) {
  const value = state || {
    status: "idle",
    videoCandidates: [],
    audioCandidates: [],
    selectedVideoId: "",
    selectedAudioId: "",
    message: "扫描当前页面后选择视频轨和音频轨。",
    error: null
  };
  const previousVideoId = getCheckedCandidateId("bilibili-download-video");
  const previousAudioId = getCheckedCandidateId("bilibili-download-audio");
  const videos = Array.isArray(value.videoCandidates)
    ? value.videoCandidates
    : [];
  const audios = Array.isArray(value.audioCandidates)
    ? value.audioCandidates
    : [];
  const busy = isBilibiliDownloadBusy(value.status);

  bilibiliDownloadState = value;
  bilibiliDownloadPanel.hidden = currentPlatform !== "bilibili";
  bilibiliDownloadStatus.textContent = value.message || "准备下载媒体。";
  bilibiliDownloadError.textContent = value.error || "";
  scanBilibiliMediaButton.disabled = busy || value.status === "scanning";
  cancelBilibiliDownloadButton.disabled = !["downloading", "merging"].includes(
    value.status
  );
  bilibiliDownloadChoices.hidden = videos.length === 0;

  renderMediaCandidateList(
    bilibiliVideoCandidateList,
    videos,
    "bilibili-download-video"
  );
  renderMediaCandidateList(
    bilibiliAudioCandidateList,
    audios,
    "bilibili-download-audio",
    {
      isDisabled: (candidate) => candidate.mp4Compatible === false,
      disabledText: "当前版本暂不支持无损封装到 MP4"
    }
  );
  restoreCheckedCandidate(
    "bilibili-download-video",
    value.selectedVideoId || previousVideoId
  );
  restoreCheckedCandidate(
    "bilibili-download-audio",
    value.selectedAudioId || previousAudioId
  );

  for (const input of bilibiliDownloadChoices.querySelectorAll("input")) {
    if (busy) {
      input.disabled = true;
      input.closest("label").classList.add("disabled");
    }
  }

  renderBilibiliDownloadProgress(value.status);
  syncBilibiliDownloadSelection();
}

function syncBilibiliDownloadSelection() {
  const videoId = getCheckedCandidateId("bilibili-download-video");
  const audioId = getCheckedCandidateId("bilibili-download-audio");
  const videos = bilibiliDownloadState &&
    Array.isArray(bilibiliDownloadState.videoCandidates)
    ? bilibiliDownloadState.videoCandidates
    : [];
  const audios = bilibiliDownloadState &&
    Array.isArray(bilibiliDownloadState.audioCandidates)
    ? bilibiliDownloadState.audioCandidates
    : [];
  const video = videos.find((candidate) => candidate.id === videoId) || null;
  const audio = audios.find((candidate) => candidate.id === audioId) || null;
  const busy = isBilibiliDownloadBusy(
    bilibiliDownloadState && bilibiliDownloadState.status
  );
  const includesAudio = Boolean(video && video.kind === "muxed");

  for (const input of bilibiliAudioCandidateList.querySelectorAll("input")) {
    const candidate = audios.find((item) => item.id === input.value);
    const incompatible = candidate && candidate.mp4Compatible === false;
    input.disabled = busy || includesAudio || incompatible;
    input.closest("label").classList.toggle("disabled", input.disabled);
  }

  bilibiliAudioHint.textContent = includesAudio
    ? "所选资源已包含音频，不需要额外选择音轨"
    : "选择要与视频无损合并的音轨";
  const selectionComplete = Boolean(
    video && (includesAudio || (audio && audio.mp4Compatible !== false))
  );
  startBilibiliDownloadButton.disabled = busy || !selectionComplete;

  if (!video) {
    bilibiliDownloadSummary.hidden = true;
    bilibiliDownloadSummary.textContent = "";
    return;
  }

  const videoLabel = getMediaCandidateTitle(video);
  const audioLabel = includesAudio
    ? "资源内置音频"
    : audio
      ? getMediaCandidateTitle(audio)
      : "尚未选择音频轨";
  const totalSize = Number(video.size || 0) + Number(audio && audio.size || 0);
  bilibiliDownloadSummary.hidden = false;
  bilibiliDownloadSummary.textContent = [
    `${videoLabel} + ${audioLabel}`,
    totalSize > 0 ? `预计总大小：${formatBytes(totalSize)}` : "",
    "输出：MP4（无损封装，不重新编码）"
  ].filter(Boolean).join("\n");
}

function renderBilibiliDownloadProgress(status) {
  const stages = Array.from(
    bilibiliDownloadProgress.querySelectorAll("[data-download-stage]")
  );
  const activeIndex = {
    downloading: 0,
    merging: 1,
    saving: 2,
    completed: 3
  }[status];
  const visible = Number.isInteger(activeIndex);

  bilibiliDownloadProgress.hidden = !visible;

  for (const [index, stage] of stages.entries()) {
    stage.classList.toggle("active", visible && index === activeIndex);
    stage.classList.toggle("done", visible && index < activeIndex);
  }
}

function isBilibiliDownloadBusy(status) {
  return ["downloading", "merging", "saving"].includes(status);
}

function getBilibiliDownloadSelection() {
  return {
    videoCandidateId: getCheckedCandidateId("bilibili-download-video"),
    audioCandidateId: getCheckedCandidateId("bilibili-download-audio"),
    savePath: ""
  };
}

function createBilibiliDownloadSuggestedName() {
  const state = bilibiliDownloadState || {};
  const videoId = getCheckedCandidateId("bilibili-download-video");
  const video = (state.videoCandidates || []).find(
    (candidate) => candidate.id === videoId
  );
  const rawTitle = state.source && state.source.title
    ? state.source.title
    : "bilibili-video";
  const title = String(rawTitle)
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90) || "bilibili-video";
  const quality = video && video.height ? `-${video.height}P` : "";

  return {
    title: "保存合并后的 Bilibili 视频",
    defaultName: `${title}${quality}.mp4`,
    extension: "mp4"
  };
}

function renderEmptyAnalysis() {
  currentSession = null;
  analysisStateText.textContent = "Ready";
  analyzeButton.disabled = false;
  cancelButton.disabled = true;
  mediaSelectionPanel.hidden = true;
  renderInitialProgressRows();

  summaryTitle.textContent = "Unavailable";
  summaryAuthor.textContent = "Unavailable";
  summaryAuthorText.textContent = "Unavailable";
  summaryWarnings.textContent = "None";
  evidenceList.textContent = "No evidence yet.";
  imageInfoOutput.textContent = "No image info yet.";
  videoTranscriptOutput.textContent = "No video transcript yet.";
  chineseTranscriptOutput.textContent = "No Chinese transcript yet.";
  syncChineseTranscriptTab([]);
  syncReportActions();
  commentsList.textContent = "No comments yet.";
  reportOutput.textContent = "No report yet.";
  manualAiTextOutput.textContent = "No manual AI text yet.";
  rawOutput.textContent = "{}";
}

function renderSession(session) {
  currentSession = session;

  if (!session) {
    renderEmptyAnalysis();
    return;
  }

  if (session.source && session.source.platform) {
    setCurrentPlatform(session.source.platform, { detected: true });
  }

  const progress = session.progress || {};
  analysisStateText.textContent = progress.status || "idle";
  renderProgressSummary(progress);
  syncAnalysisStatus(session);
  analyzeButton.disabled = isRunning(progress.status);
  cancelButton.disabled = !isRunning(progress.status);
  renderMediaSelection(session);

  for (const row of progressRows) {
    const stepName = row.dataset.step;
    const step =
      progress.steps && progress.steps[stepName]
        ? progress.steps[stepName]
        : null;
    const state = step ? step.state : "pending";
    const detail = step ? step.detail : "Pending";
    const progressPercent = getStepProgressPercent(step);
    const meter = ensureProgressMeter(row);
    const makeUpButton = ensureMakeUpButton(row);
    const runButton = ensureRunStepButton(row);
    const stopCommentButton = ensureStopCommentButton(row);
    const cancelStepButton = ensureCancelStepButton(row);
    const canRunStep = canShowRunStepButton(
      progress,
      stepName,
      state,
      session
    );
    const canMakeUp = canShowMakeUpButton(
      progress.status,
      stepName,
      state,
      session
    );
    const canStopComments = canShowStopCommentButton(
      progress,
      stepName,
      state,
      detail
    );
    const canCancelStep = canShowCancelStepButton(progress, stepName, state);

    row.className = `progress-row ${state}`;
    row.querySelector("strong").textContent = detail || state;
    makeUpButton.textContent = getMakeUpButtonLabel(state);
    runButton.setAttribute("aria-label", `Run ${getStepLabel(stepName)}`);
    runButton.title = `Run ${getStepLabel(stepName)}`;
    cancelStepButton.setAttribute(
      "aria-label",
      `Cancel ${getStepLabel(stepName)}`
    );
    cancelStepButton.title = `Cancel ${getStepLabel(stepName)}`;
    runButton.hidden = !canRunStep;
    runButton.disabled = !canRunStep;
    makeUpButton.hidden = canRunStep || !canMakeUp;
    makeUpButton.disabled = canRunStep || !canMakeUp;
    cancelStepButton.hidden = !canCancelStep;
    cancelStepButton.disabled = !canCancelStep || detail === "Cancelling...";

    if (stopCommentButton) {
      stopCommentButton.hidden = !canStopComments;
      stopCommentButton.disabled = !canStopComments;
    }

    if (progressPercent === null) {
      meter.hidden = true;
      meter.querySelector(".progress-meter-fill").style.width = "0%";
      meter.querySelector(".progress-meter-value").textContent = "";
      meter.removeAttribute("aria-valuenow");
      meter.removeAttribute("aria-label");
    } else {
      meter.hidden = false;
      meter.querySelector(
        ".progress-meter-fill"
      ).style.width = `${progressPercent}%`;
      meter.querySelector(
        ".progress-meter-value"
      ).textContent = `${progressPercent}%`;
      meter.setAttribute("aria-valuenow", String(progressPercent));
      meter.setAttribute(
        "aria-label",
        `${getStepLabel(stepName)} ${progressPercent}%`
      );
    }
  }

  summaryTitle.textContent = displayText(session.source && session.source.title);
  summaryAuthor.textContent = displayText(
    session.source && session.source.author
  );
  summaryAuthorText.textContent = displayText(
    session.source && session.source.authorText
  );
  summaryWarnings.textContent =
    session.warnings && session.warnings.length
      ? session.warnings.join("\n")
      : "None";

  evidenceList.textContent =
    session.evidence && session.evidence.length
      ? session.evidence
          .map((item) => {
            const timestamp = item.timestamp ? ` @ ${item.timestamp}` : "";
            return `${item.id} [${item.type}]${timestamp}\n${item.text}`;
          })
          .join("\n\n")
      : "No evidence yet.";

  imageInfoOutput.textContent = formatImageInfo(session.images);
  videoTranscriptOutput.textContent = formatVideoTranscript(session.videos);
  chineseTranscriptOutput.textContent = formatChineseTranscript(session.videos);
  syncChineseTranscriptTab(session.videos);
  syncReportActions();

  commentsList.textContent =
    session.comments && session.comments.length
      ? session.comments
          .map((comment) => {
            const prefix = comment.isReply ? "Reply" : "Comment";
            return `${prefix} ${comment.id}\n${comment.author || "Unknown"}: ${comment.text}`;
          })
          .join("\n\n")
      : "No comments yet.";

  reportOutput.textContent =
    session.report && session.report.markdown
      ? session.report.markdown
      : "No report yet.";
  manualAiTextOutput.textContent =
    session.report && session.report.manualText
      ? session.report.manualText
      : session.report && session.report.markdown
        ? session.report.markdown
      : "No manual AI text yet.";
  rawOutput.textContent = JSON.stringify(session, null, 2);

  if (
    session.source &&
    session.source.platform === "bilibili" &&
    session.sessionId &&
    session.sessionId !== lastAutoOpenedReportSessionId &&
    session.report &&
    ["completed", "warning", "manual"].includes(session.report.status) &&
    session.report.markdown
  ) {
    lastAutoOpenedReportSessionId = session.sessionId;
    activateTab("report");
  }
}

function isRunning(status) {
  return [
    "extracting_author",
    "discovering_media",
    "awaiting_media_selection",
    "downloading_audio",
    "transcribing_video",
    "translating_video",
    "collecting_images",
    "running_ocr",
    "collecting_comments",
    "preparing_evidence",
    "calling_ai",
    "rendering_report"
  ].includes(status);
}

function getRunningStatusForStep(stepName) {
  const statuses = {
    author: "extracting_author",
    audio: "downloading_audio",
    video: "transcribing_video",
    translation: "translating_video",
    images: "collecting_images",
    ocr: "running_ocr",
    comments: "collecting_comments",
    ai: "calling_ai",
    report: "rendering_report"
  };

  return statuses[stepName] || "preparing_evidence";
}

function hasReusableVideoText(session) {
  return ((session && session.videos) || []).some((video) => {
    return String(video.transcriptionText || "").trim();
  });
}

function hasReusableImageText(session) {
  return ((session && session.images) || []).some((image) => {
    const analysis = image.imageAnalysis || {};

    return String(
      image.ocrText ||
        image.analysisText ||
        analysis.ocrText ||
        analysis.visualDescription ||
        ""
    ).trim();
  });
}

function renderMakeUpRunningState(stepName) {
  if (!currentSession) {
    return;
  }

  const nextSession = JSON.parse(JSON.stringify(currentSession));
  const reuseVideoText = false;
  const reuseImageText =
    (stepName === "images" || stepName === "ocr") &&
    hasReusableImageText(nextSession);

  nextSession.progress = nextSession.progress || {};
  nextSession.progress.status = getRunningStatusForStep(stepName);
  nextSession.progress.currentStep = stepName;
  nextSession.progress.finishedAt = null;
  nextSession.progress.steps = nextSession.progress.steps || {};
  nextSession.progress.steps[stepName] = {
    ...(nextSession.progress.steps[stepName] || {}),
    state: "running",
    detail: "Running",
    current: 0,
    total: null,
    error: null
  };

  if (stepName === "audio") {
    nextSession.videos = [];
    nextSession.audio = {
      ...(nextSession.audio || {}),
      status: "downloading",
      cacheAvailable: false,
      error: null
    };
  } else if (stepName === "video") {
    nextSession.videos = [];
  } else if (
    (stepName === "images" || stepName === "ocr") &&
    !reuseImageText
  ) {
    nextSession.images = [];
  } else if (stepName === "comments") {
    nextSession.comments = [];
  }

  if (
    stepName !== "ai" &&
    !reuseVideoText &&
    !reuseImageText
  ) {
    nextSession.evidence = [];
  }

  const previousReport = nextSession.report || {};
  nextSession.report = {
    status: "running",
    provider: previousReport.provider || "",
    model: previousReport.model || "",
    markdown: previousReport.markdown || "",
    manualText: previousReport.manualText || "",
    structured: previousReport.structured || null,
    rawResponse: previousReport.rawResponse || "",
    error: null
  };

  renderSession(nextSession);
}

function renderRunStepStartingState(stepName) {
  if (currentSession) {
    renderMakeUpRunningState(stepName);
    return;
  }

  for (const row of progressRows) {
    if (row.dataset.step !== stepName) {
      continue;
    }

    row.className = "progress-row running";
    row.querySelector("strong").textContent = "Running";
    const runButton = ensureRunStepButton(row);
    runButton.hidden = true;
    runButton.disabled = true;
  }
}

function ensureProgressStatus(row) {
  let status = row.querySelector(".progress-row-status");

  if (!status) {
    const strong = row.querySelector("strong");
    status = document.createElement("div");
    status.className = "progress-row-status";
    row.insertBefore(status, strong);
    status.appendChild(strong);
  }

  return status;
}

function ensureMakeUpButton(row) {
  const status = ensureProgressStatus(row);
  let button = status.querySelector(".make-up-step-button");

  if (!button) {
    button = document.createElement("button");
    button.className = "make-up-step-button";
    button.type = "button";
    button.textContent = "Rerun";
    button.dataset.action = "make-up-step";
    button.dataset.step = row.dataset.step;
    button.hidden = true;
    status.appendChild(button);
  }

  return button;
}

function ensureRunStepButton(row) {
  const status = ensureProgressStatus(row);
  let button = status.querySelector(".run-step-button");

  if (!button) {
    button = document.createElement("button");
    button.className = "run-step-button";
    button.type = "button";
    button.dataset.action = "run-step";
    button.dataset.step = row.dataset.step;
    button.hidden = true;
    status.appendChild(button);
  }

  return button;
}

function ensureCancelStepButton(row) {
  const status = ensureProgressStatus(row);
  let button = status.querySelector(".cancel-step-button");

  if (!button) {
    button = document.createElement("button");
    button.className = "cancel-step-button";
    button.type = "button";
    button.textContent = "Cancel";
    button.dataset.action = "cancel-step";
    button.dataset.step = row.dataset.step;
    button.hidden = true;
    status.appendChild(button);
  }

  return button;
}

function ensureStopCommentButton(row) {
  if (row.dataset.step !== "comments") {
    return null;
  }

  const status = ensureProgressStatus(row);
  let button = status.querySelector(".stop-comment-button");

  if (!button) {
    button = document.createElement("button");
    button.className = "stop-comment-button";
    button.type = "button";
    button.textContent = "Stop";
    button.dataset.action = "stop-comment-collection";
    button.hidden = true;
    status.appendChild(button);
  }

  return button;
}

function getMakeUpButtonLabel(state) {
  return state === "skipped" ? "Run" : "Rerun";
}

function canShowMakeUpButton(progressStatus, stepName, stepState, session) {
  if (isRunning(progressStatus)) {
    return false;
  }

  if (
    !["author", "audio", "video", "images", "ocr", "comments", "ai"].includes(stepName)
  ) {
    return false;
  }

  if (
    stepName === "video" &&
    !(session && session.audio && session.audio.cacheAvailable)
  ) {
    return false;
  }

  return [
    "completed",
    "skipped",
    "partial",
    "warning",
    "failed",
    "cancelled"
  ].includes(stepState);
}

function canShowCancelStepButton(progress, stepName, stepState) {
  return Boolean(
    progress &&
      isRunning(progress.status) &&
      progress.currentStep === stepName &&
      stepState === "running"
  );
}

function getStepLabel(stepName) {
  const row = progressRows.find((item) => item.dataset.step === stepName);
  const label = row && row.querySelector("span");

  return label ? label.textContent.trim() : stepName;
}

function hasFinishedStep(progress, stepName) {
  const step =
    progress &&
    progress.steps &&
    progress.steps[stepName]
      ? progress.steps[stepName]
      : null;

  return Boolean(
    step &&
      [
        "completed",
        "partial",
        "warning",
        "failed",
        "cancelled"
      ].includes(step.state)
  );
}

function canShowRunStepButton(progress, stepName, stepState, session) {
  if (progress && isRunning(progress.status)) {
    return false;
  }

  if (stepState !== "pending") {
    return false;
  }

  if (["author", "audio", "images", "comments"].includes(stepName)) {
    return true;
  }

  if (stepName === "video") {
    return Boolean(
      session &&
        session.audio &&
        session.audio.cacheAvailable
    );
  }

  if (stepName === "ocr") {
    return Boolean(
      session &&
        hasFinishedStep(progress, "images") &&
        ((session.images || []).length > 0)
    );
  }

  if (stepName === "ai") {
    return ["video", "comments", "ocr"].some((name) => {
      return hasFinishedStep(progress, name);
    });
  }

  return false;
}

function renderInitialProgressRows() {
  renderProgressSummary(null);

  for (const row of progressRows) {
    const stepName = row.dataset.step;
    const runButton = ensureRunStepButton(row);
    const makeUpButton = ensureMakeUpButton(row);
    const cancelStepButton = ensureCancelStepButton(row);
    const stopCommentButton = ensureStopCommentButton(row);
    const meter = ensureProgressMeter(row);
    const canRunStep = canShowRunStepButton(null, stepName, "pending", null);

    row.className = "progress-row pending";
    row.querySelector("strong").textContent = "Pending";
    runButton.setAttribute("aria-label", `Run ${getStepLabel(stepName)}`);
    runButton.title = `Run ${getStepLabel(stepName)}`;
    runButton.hidden = !canRunStep;
    runButton.disabled = !canRunStep;
    makeUpButton.hidden = true;
    makeUpButton.disabled = true;
    cancelStepButton.hidden = true;
    cancelStepButton.disabled = true;
    meter.hidden = true;
    meter.querySelector(".progress-meter-fill").style.width = "0%";
    meter.querySelector(".progress-meter-value").textContent = "";
    meter.removeAttribute("aria-valuenow");
    meter.removeAttribute("aria-label");

    if (stopCommentButton) {
      stopCommentButton.hidden = true;
      stopCommentButton.disabled = true;
    }
  }
}

function canShowStopCommentButton(progress, stepName, stepState, detail) {
  return Boolean(
    progress &&
      progress.status === "collecting_comments" &&
      progress.currentStep === "comments" &&
      stepName === "comments" &&
      stepState === "running" &&
      detail !== "Stopping after current batch"
  );
}

function ensureProgressMeter(row) {
  let meter = row.querySelector(".progress-meter");

  if (!meter) {
    meter = document.createElement("div");
    meter.className = "progress-meter";
    meter.setAttribute("role", "progressbar");
    meter.setAttribute("aria-valuemin", "0");
    meter.setAttribute("aria-valuemax", "100");

    const track = document.createElement("div");
    track.className = "progress-meter-track";

    const fill = document.createElement("span");
    fill.className = "progress-meter-fill";
    track.appendChild(fill);

    const value = document.createElement("span");
    value.className = "progress-meter-value";
    value.setAttribute("aria-hidden", "true");

    meter.append(track, value);
    row.appendChild(meter);
  }

  return meter;
}

function getStepProgressPercent(step) {
  if (!step) {
    return null;
  }

  const current = Number(step.current);
  const total = Number(step.total);

  if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0) {
    return null;
  }

  return Math.max(0, Math.min(100, Math.round((current / total) * 100)));
}

function getSessionStepState(session, stepName) {
  const step =
    session &&
    session.progress &&
    session.progress.steps &&
    session.progress.steps[stepName]
      ? session.progress.steps[stepName]
      : null;

  return step ? step.state : "";
}

async function saveSettingsBeforeAnalysis() {
  const settingsResult = await window.insightHub.saveAiSettings(
    collectSettingsFromForm()
  );

  if (!settingsResult.success) {
    const error = settingsResult.error || {};
    throw new Error(error.message || "Settings save failed.");
  }

  renderSettings(settingsResult.settings);
}

async function resetAnalysisForNewBrowserUrl(url) {
  if (!currentSession) {
    return;
  }

  renderEmptyAnalysis();

  try {
    const result = await window.insightHub.resetAnalysis();

    if (result && result.success) {
      return;
    }

    if (result && result.session) {
      renderSession(result.session);
    }

    const error = result && result.error ? result.error : {};
    console.warn(
      "[Analysis] Reset on browser URL change failed:",
      error.message || "Unknown error",
      url
    );
  } catch (error) {
    console.warn("[Analysis] Reset on browser URL change failed:", error);

    const result = await window.insightHub.getCurrentAnalysis();
    if (result.success && result.session) {
      renderSession(result.session);
    }
  }
}

startForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await navigateFromInput(startAddressInput.value);
});

startAddressInput.addEventListener("input", syncStartSubmitButton);

async function resumeLastOpenedPage() {
  const url = lastOpenedUrl;

  if (!url) {
    return;
  }

  for (const button of resumeLastPageButtons) {
    button.setAttribute("aria-busy", "true");
  }

  try {
    await navigateFromInput(url);
  } finally {
    for (const button of resumeLastPageButtons) {
      button.removeAttribute("aria-busy");
    }
    syncResumeLastPageButton();
  }
}

for (const button of resumeLastPageButtons) {
  button.addEventListener("click", resumeLastOpenedPage);
}

backButton.addEventListener("click", () => {
  runBrowserControl("back");
});

forwardButton.addEventListener("click", () => {
  runBrowserControl("forward");
});

reloadButton.addEventListener("click", () => {
  runBrowserControl("reload");
});

for (const button of [backButton, forwardButton, reloadButton]) {
  button.addEventListener("animationend", () => {
    button.classList.remove("is-triggered");
  });
}

homeButton.addEventListener("click", async () => {
  setHistoryMenuOpen(false);
  setAnalysisPanelCollapsed(true);
  homeButton.disabled = true;

  try {
    await navigateFromInput(PLATFORM_HOME_URLS[currentPlatform], {
      fromToolbar: true
    });
  } finally {
    homeButton.disabled = false;
  }
});

addressForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const address = addressInput.value.trim();
  await navigateFromInput(address, { fromToolbar: true });
});

historyButton.addEventListener("click", () => {
  setHistoryMenuOpen(historyMenu.hidden);
});

historyCloseButton.addEventListener("click", () => {
  setHistoryMenuOpen(false);
});

historyDateInput.addEventListener("change", () => {
  renderBrowsingHistory(browsingHistory);
});

historyList.addEventListener("click", async (event) => {
  const item = event.target.closest(".history-item");

  if (!item || !item.dataset.url) {
    return;
  }

  setHistoryMenuOpen(false);
  addressInput.value = item.dataset.url;
  openButton.disabled = true;
  setStatus("loading", "正在打开历史记录……");

  try {
    await window.insightHub.navigate(item.dataset.url);
  } catch (error) {
    console.error("[History] Navigation failed:", error);
    setStatus("error", "无法打开历史记录");
  } finally {
    openButton.disabled = false;
  }
});

clearHistoryDateButton.addEventListener("click", async () => {
  const date = historyDateInput.value;

  if (!date) {
    setHistoryStatus("Choose a date to clear.");
    return;
  }

  clearHistoryDateButton.disabled = true;
  setHistoryStatus(`Clearing ${formatHistoryDateLabel(date)}...`);

  const result = await window.insightHub.clearBrowsingHistoryByDate(date);

  if (result.success) {
    renderBrowsingHistory(result.history);
    setStatus("ready", "History date cleared");
  } else {
    setHistoryStatus(
      result.error && result.error.message
        ? result.error.message
        : "Failed to clear history date."
    );
  }

  clearHistoryDateButton.disabled = false;
});

clearAllHistoryButton.addEventListener("click", async () => {
  if (
    browsingHistory.items.length > 0 &&
    !window.confirm("Clear all browsing history?")
  ) {
    return;
  }

  clearAllHistoryButton.disabled = true;
  setHistoryStatus("Clearing all history...");

  const result = await window.insightHub.clearAllBrowsingHistory();

  if (result.success) {
    historyDateInput.value = "";
    renderBrowsingHistory(result.history);
    setStatus("ready", "All history cleared");
  } else {
    setHistoryStatus(
      result.error && result.error.message
        ? result.error.message
        : "Failed to clear all history."
    );
  }

  clearAllHistoryButton.disabled = false;
});

document.addEventListener("click", (event) => {
  if (
    historyMenu.hidden ||
    historyMenu.contains(event.target) ||
    historyButton.contains(event.target)
  ) {
    return;
  }

  setHistoryMenuOpen(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !historyMenu.hidden) {
    setHistoryMenuOpen(false);
  }
});

window.addEventListener("resize", () => {
  syncHistoryMenuBrowserBounds();
});

setAnalysisPanelCollapsed(true);
setProgressCollapsed(readProgressCollapsedPreference());
renderInitialProgressRows();
setCurrentPlatform(
  detectPlatformFromUrl(addressInput.value) || "xiaohongshu",
  { detected: true }
);

for (const button of platformButtons) {
  button.addEventListener("click", () => {
    if (
      currentSession &&
      currentSession.progress &&
      isRunning(currentSession.progress.status)
    ) {
      return;
    }

    setCurrentPlatform(button.dataset.platform, { detected: false });
    renderInitialProgressRows();
  });
}

bilibiliVideoCandidateList.addEventListener("change", () => {
  bilibiliDownloadError.textContent = "";
  syncBilibiliDownloadSelection();
});

bilibiliAudioCandidateList.addEventListener("change", () => {
  bilibiliDownloadError.textContent = "";
  syncBilibiliDownloadSelection();
});

scanBilibiliMediaButton.addEventListener("click", async () => {
  scanBilibiliMediaButton.disabled = true;
  bilibiliDownloadError.textContent = "";
  bilibiliDownloadStatus.textContent = "正在检测当前 Bilibili 页面的媒体资源……";

  try {
    const result = await window.insightHub.scanBilibiliDownloadMedia();

    renderBilibiliDownloadState(result.state);

    if (!result.success) {
      const error = result.error || {};
      throw new Error(error.message || "媒体资源扫描失败");
    }
  } catch (error) {
    bilibiliDownloadError.textContent = error.message || "媒体资源扫描失败";
    scanBilibiliMediaButton.disabled = false;
  }
});

startBilibiliDownloadButton.addEventListener("click", async () => {
  const payload = getBilibiliDownloadSelection();

  if (!payload.videoCandidateId) {
    bilibiliDownloadError.textContent = "请先选择一条视频轨。";
    return;
  }

  const selectedVideo = (bilibiliDownloadState.videoCandidates || []).find(
    (candidate) => candidate.id === payload.videoCandidateId
  );

  if (
    selectedVideo &&
    selectedVideo.kind !== "muxed" &&
    !payload.audioCandidateId
  ) {
    bilibiliDownloadError.textContent = "请再选择一条要合并的音频轨。";
    return;
  }

  bilibiliDownloadError.textContent = "";

  try {
    const saveResult = await window.insightHub.chooseMediaSavePath(
      createBilibiliDownloadSuggestedName()
    );

    if (!saveResult.success || saveResult.canceled || !saveResult.filePath) {
      return;
    }

    payload.savePath = saveResult.filePath;
    startBilibiliDownloadButton.disabled = true;
    scanBilibiliMediaButton.disabled = true;
    const result = await window.insightHub.startBilibiliDownload(payload);

    renderBilibiliDownloadState(result.state);

    if (!result.success) {
      const error = result.error || {};
      throw new Error(error.message || "媒体下载或合并失败");
    }
  } catch (error) {
    bilibiliDownloadError.textContent = error.message || "媒体下载或合并失败";
    syncBilibiliDownloadSelection();
  }
});

cancelBilibiliDownloadButton.addEventListener("click", async () => {
  cancelBilibiliDownloadButton.disabled = true;
  bilibiliDownloadStatus.textContent = "正在取消媒体下载……";
  await window.insightHub.cancelBilibiliDownload();
});

mediaCandidateList.addEventListener("change", () => {
  mediaSelectionError.textContent = "";
  syncMediaSelection();
});

refreshMediaButton.addEventListener("click", async () => {
  refreshMediaButton.disabled = true;
  mediaSelectionError.textContent = "";
  mediaSelectionStatus.textContent = "正在刷新候选音轨……";

  try {
    const result = await window.insightHub.refreshBilibiliMedia();

    if (!result.success) {
      const error = result.error || {};
      throw new Error(error.message || "刷新媒体候选失败");
    }

    renderSession(result.session);
  } catch (error) {
    mediaSelectionError.textContent = error.message || "刷新媒体候选失败";
    refreshMediaButton.disabled = false;
  }
});

confirmMediaButton.addEventListener("click", async () => {
  if (!isMediaSelectionComplete()) {
    mediaSelectionError.textContent = "请先选择一条要下载并转写的音轨。";
    return;
  }

  confirmMediaButton.disabled = true;
  refreshMediaButton.disabled = true;
  mediaSelectionError.textContent = "";
  const payload = getMediaSelectionPayload();

  try {
    if (payload.retainMediaFile) {
      const selectedCandidate = currentSession.mediaSelection.candidates.find(
        (candidate) => candidate.id === payload.candidateId
      );
      const suggested = createSuggestedMediaName(currentSession, selectedCandidate);
      const saveResult = await window.insightHub.chooseMediaSavePath(suggested);

      if (!saveResult.success || saveResult.canceled || !saveResult.filePath) {
        confirmMediaButton.disabled = false;
        refreshMediaButton.disabled = false;
        return;
      }

      payload.savePath = saveResult.filePath;
    }

    mediaSelectionStatus.textContent = "正在下载所选音轨……";
    const result = await window.insightHub.selectBilibiliMedia(payload);

    if (!result.success) {
      const error = result.error || {};
      throw new Error(error.message || "媒体选择提交失败");
    }
  } catch (error) {
    mediaSelectionError.textContent = error.message || "媒体选择提交失败";
    confirmMediaButton.disabled = false;
    refreshMediaButton.disabled = false;
  }
});

analysisPanelToggle.addEventListener("click", () => {
  const collapsed =
    analysisPanelToggle.getAttribute("aria-expanded") === "true";

  setAnalysisPanelCollapsed(collapsed);
  writeAnalysisPanelCollapsedPreference(collapsed);
});

progressToggle.addEventListener("click", () => {
  const collapsed =
    progressToggle.getAttribute("aria-expanded") === "true";

  setProgressCollapsed(collapsed);
  writeProgressCollapsedPreference(collapsed);
});

progressList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");

  if (!button) {
    return;
  }

  if (button.dataset.action === "stop-comment-collection") {
    button.disabled = true;
    setStatus("loading", "Stopping comment collection...");

    try {
      await window.insightHub.stopCommentCollection();
    } catch (error) {
      console.error("[Analysis] Stop comments failed:", error);
      setStatus(
        "error",
        `Stop comments failed: ${error.message || "Unknown error"}`
      );
    }

    return;
  }

  if (button.dataset.action === "cancel-step") {
    button.disabled = true;
    const stepName = button.dataset.step;
    setStatus("loading", `Cancelling ${stepName}...`);

    try {
      const result = await window.insightHub.cancelAnalysisStep(stepName);

      if (result && result.session) {
        renderSession(result.session);
      }
    } catch (error) {
      console.error("[Analysis] Cancel step failed:", error);
      setStatus(
        "error",
        `Cancel step failed: ${error.message || "Unknown error"}`
      );
    }

    return;
  }

  if (button.dataset.action === "run-step") {
    button.disabled = true;
    const stepName = button.dataset.step;
    renderRunStepStartingState(stepName);
    setStatus("loading", `Running ${stepName}...`);

    try {
      await saveSettingsBeforeAnalysis();
      const result = await window.insightHub.runAnalysisStep(stepName, {
        platform: currentPlatform
      });

      if (!result.success) {
        renderSession(result.session);
        const error = result.error || {};
        throw new Error(error.message || "Run failed.");
      }

      renderSession(result.session);
      setStatus(
        "ready",
        getSessionStepState(result.session, stepName) === "cancelled"
          ? "Step cancelled"
          : "Step completed"
      );
    } catch (error) {
      console.error("[Analysis] Run step failed:", error);
      setStatus("error", `Run failed: ${error.message || "Unknown error"}`);
      if (currentSession) {
        renderSession(currentSession);
      } else {
        renderInitialProgressRows();
      }
    }

    return;
  }

  if (button.dataset.action !== "make-up-step") {
    return;
  }

  button.disabled = true;
  const stepName = button.dataset.step;
  renderMakeUpRunningState(stepName);
  setStatus("loading", `Rerunning ${stepName}...`);

  try {
    await saveSettingsBeforeAnalysis();
    const result = await window.insightHub.makeUpSkippedStep(
      stepName
    );

    if (!result.success) {
      renderSession(result.session);
      const error = result.error || {};
      throw new Error(error.message || "Rerun failed.");
    }

    renderSession(result.session);
    setStatus(
      "ready",
      getSessionStepState(result.session, stepName) === "cancelled"
        ? "Step cancelled"
        : "Rerun completed"
    );
  } catch (error) {
    console.error("[Analysis] Rerun step failed:", error);
    setStatus("error", `Rerun failed: ${error.message || "Unknown error"}`);
  }
});

analyzeButton.addEventListener("click", async () => {
  console.log("[Analysis] Analyze Note clicked");
  analyzeButton.disabled = true;
  cancelButton.disabled = false;
  setStatus(
    "loading",
    currentPlatform === "bilibili"
      ? "正在启动 Bilibili 分析……"
      : "正在分析笔记……"
  );

  try {
    await saveSettingsBeforeAnalysis();
    const result = await window.insightHub.startAnalysis({
      platform: currentPlatform
    });

    if (!result.success) {
      renderSession(result.session);
      const error = result.error || {};
      throw new Error(error.message || "Analysis failed.");
    }

    renderSession(result.session);
    setStatus("ready", "分析完成");
  } catch (error) {
    console.error("[Analysis] Analyze failed:", error);
    setStatus("error", `分析失败：${error.message || "未知错误"}`);
  } finally {
    analyzeButton.disabled = false;
    cancelButton.disabled = true;
  }
});

cancelButton.addEventListener("click", async () => {
  console.log("[Analysis] Cancel clicked");
  cancelButton.disabled = true;
  await window.insightHub.cancelAnalysis();
  setStatus("loading", "正在取消分析……");
});

retryButton.addEventListener("click", () => {
  analyzeButton.click();
});

saveSettingsButton.addEventListener("click", async () => {
  settingsStatus.textContent = "Saving...";

  const result = await window.insightHub.saveAiSettings(
    collectSettingsFromForm()
  );

  if (result.success) {
    renderSettings(result.settings);
    apiKeyInput.value = "";
    imageApiKeyInput.value = "";
    translationApiKeyInput.value = "";
    settingsStatus.textContent = "Settings saved.";
  } else {
    settingsStatus.textContent =
      result.error && result.error.message
        ? result.error.message
        : "Failed to save settings.";
  }
});

chooseBilibiliTranscriptExportDirectoryButton.addEventListener(
  "click",
  async () => {
    chooseBilibiliTranscriptExportDirectoryButton.disabled = true;
    settingsStatus.textContent = "Choosing Word export folder...";

    try {
      const result = await window.insightHub.chooseBilibiliTranscriptExportDirectory(
        bilibiliTranscriptExportDirectoryInput.value
      );

      if (!result.success) {
        throw new Error(
          result.error && result.error.message
            ? result.error.message
            : "Folder selection failed."
        );
      }

      if (!result.canceled && result.directory) {
        bilibiliTranscriptExportDirectoryInput.value = result.directory;
        settingsStatus.textContent = "Folder selected. Click Save to keep it.";
      } else {
        settingsStatus.textContent = "";
      }
    } catch (error) {
      settingsStatus.textContent = error.message || "Folder selection failed.";
    } finally {
      chooseBilibiliTranscriptExportDirectoryButton.disabled = false;
    }
  }
);

providerInput.addEventListener("change", () => {
  rememberTextProviderForm(currentTextProvider);
  rememberTranslationApiForm(currentTranslationApiProvider);
  currentTextProvider = providerInput.value;
  renderTextProviderForm(currentTextProvider);
});

modelInput.addEventListener("change", () => {
  rememberTextProviderForm(providerInput.value);
});

baseUrlInput.addEventListener("input", () => {
  if (
    currentTextProvider === currentTranslationApiProvider &&
    currentTextProvider !== "custom"
  ) {
    translationApiBaseUrlInput.value = baseUrlInput.value;
  }
});

apiKeyInput.addEventListener("input", () => {
  if (
    currentTextProvider === currentTranslationApiProvider &&
    currentTextProvider !== "custom"
  ) {
    translationApiKeyInput.value = apiKeyInput.value;
  }
});

translationApiBaseUrlInput.addEventListener("input", () => {
  if (
    currentTextProvider === currentTranslationApiProvider &&
    currentTranslationApiProvider !== "custom"
  ) {
    baseUrlInput.value = translationApiBaseUrlInput.value;
  }
});

translationApiKeyInput.addEventListener("input", () => {
  if (
    currentTextProvider === currentTranslationApiProvider &&
    currentTranslationApiProvider !== "custom"
  ) {
    apiKeyInput.value = translationApiKeyInput.value;
  }
});

imageRecognitionEnabledInput.addEventListener("change", () => {
  syncImageSettingsVisibility();
});

videoTranscriptionEnabledInput.addEventListener("change", () => {
  syncVideoSettingsVisibility();
});

videoTranscriptionEngineInput.addEventListener("change", () => {
  syncTranscriptionEngineSettingsVisibility();
});

translationEnabledInput.addEventListener("change", () => {
  syncTranslationSettingsVisibility();
});

for (const input of translationProviderInputs) {
  input.addEventListener("change", () => {
    if (!input.checked) {
      return;
    }

    translationConnectionStatus.textContent = "";
    syncTranslationSettingsVisibility();
  });
}

translationApiProviderInput.addEventListener("change", () => {
  rememberTranslationApiForm(currentTranslationApiProvider);
  rememberTextProviderForm(currentTextProvider);
  currentTranslationApiProvider = translationApiProviderInput.value;
  renderTranslationApiForm(currentTranslationApiProvider);
  translationConnectionStatus.textContent = "";
});

translationApiModelInput.addEventListener("change", () => {
  rememberTranslationApiForm(translationApiProviderInput.value);
});

senseVoiceModelPathInput.addEventListener("change", () => {
  syncSenseVoiceModelSettingsVisibility();
});

senseVoiceDeviceInput.addEventListener("change", () => {
  syncSenseVoiceDeviceSettingsVisibility();
});

whisperModelPathInput.addEventListener("change", () => {
  syncWhisperModelSettingsVisibility();
});

imageProviderInput.addEventListener("change", () => {
  rememberImageProviderForm(currentImageProvider);
  currentImageProvider = imageProviderInput.value;
  renderImageProviderForm(currentImageProvider);
});

imageModelInput.addEventListener("change", () => {
  rememberImageProviderForm(imageProviderInput.value);
});

testConnectionButton.addEventListener("click", async () => {
  settingsStatus.textContent = "Testing connection...";

  const result = await window.insightHub.testAiSettings(
    collectSettingsFromForm()
  );

  if (result.success) {
    const models = result.models || [];
    const modelIds = normalizeModelOptions(models);
    const provider = providerInput.value;
    const previousProfile = textProviderProfiles[provider] || {};
    const profileModels = modelIds.length
      ? modelIds
      : normalizeModelOptions(previousProfile.models);
    const warningSuffix =
      result.warnings && result.warnings.length > 0
        ? " Model list unavailable; tested with selected/default model."
        : "";
    const testedModel = result.model || result.recommendedModel;
    settingsStatus.textContent =
      `Connected. Model: ${testedModel}. ` +
      `${models.length} models available.${warningSuffix}`;

    if (result.recommendedModel && !modelInput.value.trim()) {
      modelInput.value = result.recommendedModel;
    }

    textProviderProfiles[provider] = {
      ...previousProfile,
      baseUrl: baseUrlInput.value.trim(),
      model: modelInput.value.trim(),
      models: profileModels,
      apiKey: apiKeyInput.value,
      apiKeyConfigured: Boolean(
        previousProfile.apiKeyConfigured || apiKeyInput.value
      )
    };
    renderModelOptions(modelOptions, profileModels);
  } else {
    settingsStatus.textContent =
      result.error && result.error.message
        ? result.error.message
        : "Connection test failed.";
  }
});

testImageConnectionButton.addEventListener("click", async () => {
  settingsStatus.textContent = "Testing image AI connection...";

  const result = await window.insightHub.testImageAiSettings(
    collectSettingsFromForm()
  );

  if (result.success) {
    const models = result.models || [];
    const modelIds = normalizeModelOptions(models);
    const provider = imageProviderInput.value;
    const previousProfile = imageProviderProfiles[provider] || {};
    const profileModels = modelIds.length
      ? modelIds
      : normalizeModelOptions(previousProfile.models);
    const warningSuffix =
      result.warnings && result.warnings.length > 0
        ? " Model list unavailable; tested with selected model."
        : "";
    settingsStatus.textContent =
      `Image AI connected. Model: ${result.model || result.recommendedModel}. ` +
      `${models.length} models available.${warningSuffix}`;

    if (result.recommendedModel && !imageModelInput.value.trim()) {
      imageModelInput.value = result.recommendedModel;
    }

    imageProviderProfiles[provider] = {
      ...previousProfile,
      baseUrl: imageBaseUrlInput.value.trim(),
      model: imageModelInput.value.trim(),
      models: profileModels,
      apiKey: imageApiKeyInput.value,
      apiKeyConfigured: Boolean(
        previousProfile.apiKeyConfigured || imageApiKeyInput.value
      )
    };
    renderModelOptions(imageModelOptions, profileModels);
  } else {
    settingsStatus.textContent =
      result.error && result.error.message
        ? result.error.message
        : "Image AI connection test failed.";
  }
});

testTranslationConnectionButton.addEventListener("click", async () => {
  testTranslationConnectionButton.disabled = true;
  translationConnectionStatus.textContent =
    getTranslationProviderValue() === "local_qwen"
      ? "Loading local model..."
      : "Testing API connection...";

  try {
    const result = await window.insightHub.testTranslationSettings(
      collectSettingsFromForm()
    );

    if (result.success) {
      const detail = result.model_load_time !== null &&
        result.model_load_time !== undefined
        ? ` Load time: ${Number(result.model_load_time).toFixed(1)}s.`
        : "";
      translationConnectionStatus.textContent =
        `Connected. Model: ${result.model}.${detail}`;
    } else {
      translationConnectionStatus.textContent =
        result.error && result.error.message
          ? result.error.message
          : "Translation connection test failed.";
    }
  } finally {
    testTranslationConnectionButton.disabled = false;
  }
});

savePromptButton.addEventListener("click", async () => {
  promptStatus.textContent = "Saving prompt...";
  const platform = currentPlatform;

  const result = await window.insightHub.savePromptSettings({
    platform,
    systemPrompt: systemPromptInput.value,
    reportInstructions: reportInstructionsInput.value
  });

  if (result.success) {
    promptProfiles[platform] = result.prompt;

    if (currentPlatform === platform) {
      renderPrompt(result.prompt);
      promptStatus.textContent = `${platform === "bilibili" ? "Bilibili" : "小红书"} prompt saved.`;
    }
  } else {
    promptStatus.textContent =
      result.error && result.error.message
        ? result.error.message
        : "Prompt save failed.";
  }
});

resetPromptButton.addEventListener("click", async () => {
  promptStatus.textContent = "Restoring default prompt...";
  const platform = currentPlatform;

  const result = await window.insightHub.resetPromptSettings(platform);

  if (result.success) {
    promptProfiles[platform] = result.prompt;

    if (currentPlatform === platform) {
      renderPrompt(result.prompt);
      promptStatus.textContent = `${platform === "bilibili" ? "Bilibili" : "小红书"} default prompt restored.`;
    }
  } else {
    promptStatus.textContent =
      result.error && result.error.message
        ? result.error.message
        : "Prompt reset failed.";
  }
});

copyBilibiliFullTextButton.addEventListener("click", async () => {
  const result = await window.insightHub.copyBilibiliFullText(
    videoTranscriptOutput.textContent
  );

  if (result.success) {
    setStatus("ready", "Full text copied");
  } else {
    setStatus(
      "error",
      result.error && result.error.message
        ? result.error.message
        : "Full text copy failed"
    );
  }
});

exportBilibiliTranscriptWordButton.addEventListener("click", async () => {
  exportBilibiliTranscriptWordButton.disabled = true;
  setStatus("loading", "Exporting transcript to Word...");

  try {
    const result = await window.insightHub.exportBilibiliTranscriptWord(
      videoTranscriptOutput.textContent
    );

    if (!result.success) {
      throw new Error(
        result.error && result.error.message
          ? result.error.message
          : "Word transcript export failed."
      );
    }

    setStatus("ready", `Word transcript saved: ${result.filePath}`);
  } catch (error) {
    setStatus("error", error.message || "Word transcript export failed.");
  } finally {
    syncReportActions();
  }
});

copyFullReportButton.addEventListener("click", async () => {
  const result = await window.insightHub.copyFullReport();

  if (result.success) {
    setStatus("ready", "Full report copied");
  } else {
    setStatus("error", "Full report copy failed");
  }
});

copyManualAiTextButton.addEventListener("click", async () => {
  const result = await window.insightHub.copyManualAiText();

  if (result.success) {
    setStatus("ready", "Manual AI text copied");
  } else {
    setStatus("error", "Manual AI text copy failed");
  }
});

exportManualAiTextButton.addEventListener("click", async () => {
  const result = await window.insightHub.exportManualAiText();

  if (result.success) {
    setStatus("ready", "Manual AI text exported");
  } else if (result.error) {
    setStatus("error", result.error.message || "Manual AI text export failed");
  }
});

exportFullReportButton.addEventListener("click", async () => {
  const result = await window.insightHub.exportFullReport();

  if (result.success) {
    setStatus("ready", "Full report exported");
  } else if (result.error) {
    setStatus("error", result.error.message || "Full report export failed");
  }
});

clearCacheButton.addEventListener("click", async () => {
  clearCacheButton.disabled = true;
  cacheUsageText.textContent = "Cache used: clearing...";

  const result = await window.insightHub.clearCache();

  if (result.success) {
    renderCacheUsage(result.cache);
    setStatus(
      result.warnings && result.warnings.length > 0 ? "error" : "ready",
      `Cache cleared: ${formatBytes(result.clearedBytes)} freed`
    );
  } else {
    await refreshCacheUsage();
    setStatus(
      "error",
      result.error && result.error.message
        ? result.error.message
        : "Cache cleanup failed"
    );
  }

  clearCacheButton.disabled = false;
});

for (const button of tabButtons) {
  button.addEventListener("click", () => {
    activateTab(button.dataset.tab);
  });
}

window.insightHub.onBrowserNavigationState((state) => {
  applyBrowserNavigationState(state);
});

window.insightHub.onBrowserNavigationAction((event) => {
  if (event && event.action) {
    flashBrowserNavigationButton(event.action);
  }
});

window.insightHub.onBrowserStatus((status) => {
  if (!status) {
    return;
  }

  if (status.state === "home") {
    addressInput.value = "";
    showHomeMode({ address: "" });
    setStatus("ready", status.message || "准备就绪");
    return;
  }

  if (status.url) {
    addressInput.value = status.url;
    const detectedPlatform = detectPlatformFromUrl(status.url);

    if (detectedPlatform) {
      setCurrentPlatform(detectedPlatform, { detected: true });
    }
  }

  setStatus(status.state, status.message);

  if (status.state === "loading") {
    browserArea.style.visibility = "visible";

    if (appMode === "home") {
      const normalizedUrl = normalizeHttpUrlInput(status.url);
      const host = normalizedUrl ? new URL(normalizedUrl).hostname : "网页";
      setStartFeedback("loading", `正在打开 ${host}…`);
    }

    return;
  }

  const browserUrlChanged = didBrowserUrlChange(status.url);

  if (browserUrlChanged) {
    resetAnalysisForNewBrowserUrl(status.url);
  }

  if (status.state === "ready") {
    showBrowserMode();
    browserArea.style.visibility = "hidden";
  } else if (status.state === "error") {
    showHomeMode({
      address: status.url || startAddressInput.value,
      state: "error",
      message: status.message || "页面无法访问，请检查网址后重试"
    });
  }
});

window.insightHub.onBrowsingHistoryUpdate((history) => {
  renderBrowsingHistory(history);
});

window.insightHub.onAnalysisUpdate((session) => {
  renderSession(session);
});

window.insightHub.onBilibiliDownloadUpdate((state) => {
  renderBilibiliDownloadState(state);
});

window.insightHub.onAnalysisSettings((settings) => {
  renderSettings(settings);
});

window.insightHub.getSettings().then((result) => {
  if (result.success) {
    renderSettings(result.settings);
  }
});

window.insightHub.getPromptSettings(currentPlatform).then((result) => {
  if (result.success) {
    const platform = result.prompt && result.prompt.platform
      ? result.prompt.platform
      : currentPlatform;
    promptProfiles[platform] = result.prompt;

    if (currentPlatform === platform) {
      renderPrompt(result.prompt);
    }
  }
});

window.insightHub.getCurrentAnalysis().then((result) => {
  if (result.success && result.session) {
    renderSession(result.session);
  }
});

window.insightHub.getBilibiliDownloadState().then((result) => {
  if (result.success) {
    renderBilibiliDownloadState(result.state);
  }
});

refreshCacheUsage();
refreshBrowsingHistory();
showHomeMode({ address: "", playIntro: true });
