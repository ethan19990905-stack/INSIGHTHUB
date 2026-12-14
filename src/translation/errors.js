const TRANSLATION_ERROR_CODES = Object.freeze({
  CANCELLED: "TRANSLATION_CANCELLED",
  SOURCE_NOT_FOUND: "TRANSLATION_SOURCE_NOT_FOUND",
  SOURCE_EMPTY: "TRANSLATION_SOURCE_EMPTY",
  SOURCE_ENCODING: "TRANSLATION_SOURCE_ENCODING",
  SOURCE_READ_FAILED: "TRANSLATION_SOURCE_READ_FAILED",
  OUTPUT_EXISTS: "TRANSLATION_OUTPUT_EXISTS",
  OUTPUT_WRITE_FAILED: "TRANSLATION_OUTPUT_WRITE_FAILED",
  CHECKPOINT_INVALID: "TRANSLATION_CHECKPOINT_INVALID",
  CHECKPOINT_MISMATCH: "TRANSLATION_CHECKPOINT_MISMATCH",
  PROVIDER_NOT_CONFIGURED: "TRANSLATION_PROVIDER_NOT_CONFIGURED",
  API_AUTH_FAILED: "TRANSLATION_API_AUTH_FAILED",
  API_MODEL_NOT_FOUND: "TRANSLATION_API_MODEL_NOT_FOUND",
  API_CONNECTION_FAILED: "TRANSLATION_API_CONNECTION_FAILED",
  API_TIMEOUT: "TRANSLATION_API_TIMEOUT",
  API_RATE_LIMITED: "TRANSLATION_API_RATE_LIMITED",
  API_QUOTA_EXCEEDED: "TRANSLATION_API_QUOTA_EXCEEDED",
  API_BAD_REQUEST: "TRANSLATION_API_BAD_REQUEST",
  API_SERVER_ERROR: "TRANSLATION_API_SERVER_ERROR",
  API_RESPONSE_INVALID: "TRANSLATION_API_RESPONSE_INVALID",
  LOCAL_DEPENDENCY_MISSING: "TRANSLATION_LOCAL_DEPENDENCY_MISSING",
  LOCAL_MODEL_DOWNLOAD_FAILED: "TRANSLATION_LOCAL_MODEL_DOWNLOAD_FAILED",
  LOCAL_MODEL_LOAD_FAILED: "TRANSLATION_LOCAL_MODEL_LOAD_FAILED",
  LOCAL_OOM: "TRANSLATION_LOCAL_OOM",
  LOCAL_WORKER_CRASHED: "TRANSLATION_LOCAL_WORKER_CRASHED",
  LOCAL_INFERENCE_FAILED: "TRANSLATION_LOCAL_INFERENCE_FAILED",
  LOCAL_BUSY: "TRANSLATION_LOCAL_BUSY",
  EMPTY_RESULT: "TRANSLATION_EMPTY_RESULT",
  UNKNOWN: "TRANSLATION_UNKNOWN"
});

class TranslationError extends Error {
  constructor(code, message, details = null, options = {}) {
    super(message, options);
    this.name = "TranslationError";
    this.code = code || TRANSLATION_ERROR_CODES.UNKNOWN;
    this.details = details;
    this.retryable = Boolean(options.retryable);
  }
}

function toTranslationError(error, fallbackCode, fallbackMessage) {
  if (error instanceof TranslationError) {
    return error;
  }

  return new TranslationError(
    fallbackCode || TRANSLATION_ERROR_CODES.UNKNOWN,
    (error && error.message) || fallbackMessage || "Translation failed.",
    null,
    { cause: error }
  );
}

function serializeTranslationError(error) {
  const normalized = toTranslationError(error);

  return {
    code: normalized.code,
    message: normalized.message,
    details: normalized.details || null,
    retryable: Boolean(normalized.retryable)
  };
}

module.exports = {
  TRANSLATION_ERROR_CODES,
  TranslationError,
  serializeTranslationError,
  toTranslationError
};
