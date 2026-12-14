const ERROR_CODES = {
  LOGIN_REQUIRED: "LOGIN_REQUIRED",
  MANUAL_VERIFICATION_REQUIRED: "MANUAL_VERIFICATION_REQUIRED",
  NOTE_NOT_FOUND: "NOTE_NOT_FOUND",
  AUTHOR_EXTRACTION_FAILED: "AUTHOR_EXTRACTION_FAILED",
  IMAGE_COLLECTION_FAILED: "IMAGE_COLLECTION_FAILED",
  IMAGE_DOWNLOAD_FAILED: "IMAGE_DOWNLOAD_FAILED",
  OCR_FAILED: "OCR_FAILED",
  COMMENT_CONTAINER_NOT_FOUND: "COMMENT_CONTAINER_NOT_FOUND",
  COMMENT_COLLECTION_TIMEOUT: "COMMENT_COLLECTION_TIMEOUT",
  AI_PROVIDER_NOT_CONFIGURED: "AI_PROVIDER_NOT_CONFIGURED",
  AI_AUTH_FAILED: "AI_AUTH_FAILED",
  AI_MODEL_NOT_FOUND: "AI_MODEL_NOT_FOUND",
  AI_RATE_LIMITED: "AI_RATE_LIMITED",
  AI_CONTEXT_TOO_LONG: "AI_CONTEXT_TOO_LONG",
  AI_RESPONSE_INVALID: "AI_RESPONSE_INVALID",
  CANCELLED: "CANCELLED"
};

class InsightHubError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = "InsightHubError";
    this.code = code;
    this.details = details;
  }
}

function serializeError(error) {
  if (!error) {
    return {
      code: "UNKNOWN",
      message: "Unknown error",
      details: null
    };
  }

  return {
    code: error.code || "UNKNOWN",
    message: error.message || String(error),
    details: error.details || null
  };
}

module.exports = {
  ERROR_CODES,
  InsightHubError,
  serializeError
};
