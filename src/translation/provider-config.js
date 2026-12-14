const { getAppResourcePath } = require("../shared/app-paths");
const {
  createTranslationProvider
} = require("./providers");
const {
  DEFAULT_LOCAL_MODEL
} = require("./providers/local-qwen");

const TRANSLATION_PROVIDERS = new Set([
  "local_qwen",
  "openai_compatible"
]);
const TRANSLATION_API_PROVIDERS = new Set([
  "deepseek",
  "qwen",
  "openai",
  "custom"
]);

function createConfiguredTranslationProvider(settings = {}) {
  const type = normalizeTranslationProvider(settings.translationProvider);

  if (type === "local_qwen") {
    return createTranslationProvider(type, {
      model: settings.translationLocalModel || DEFAULT_LOCAL_MODEL,
      pythonPath:
        settings.translationPythonPath ||
        getAppResourcePath(".venv-translation", "bin", "python"),
      workerPath: getAppResourcePath(
        "src",
        "translation",
        "local_qwen_worker.py"
      )
    });
  }

  return createTranslationProvider(type, {
    provider: normalizeTranslationApiProvider(
      settings.translationApiProvider
    ),
    baseUrl: settings.translationApiBaseUrl || "",
    apiKey: settings.translationApiKey || "",
    model: settings.translationApiModel || "",
    timeoutMs: normalizePositiveInteger(
      settings.translationRequestTimeoutMs,
      60000
    ),
    maxRetries: normalizeNonNegativeInteger(
      settings.translationMaxRetries,
      3
    )
  });
}

function normalizeTranslationProvider(value) {
  const provider = String(value || "").trim().toLowerCase();
  return TRANSLATION_PROVIDERS.has(provider) ? provider : "local_qwen";
}

function normalizeTranslationApiProvider(value) {
  const provider = String(value || "").trim().toLowerCase();
  return TRANSLATION_API_PROVIDERS.has(provider) ? provider : "custom";
}

function normalizePositiveInteger(value, fallback) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function normalizeNonNegativeInteger(value, fallback) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

module.exports = {
  createConfiguredTranslationProvider,
  normalizeTranslationApiProvider,
  normalizeTranslationProvider,
  normalizeNonNegativeInteger,
  normalizePositiveInteger
};
