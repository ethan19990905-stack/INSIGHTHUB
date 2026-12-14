const { createTranslationResult } = require("../result");
const {
  TRANSLATION_ERROR_CODES,
  TranslationError
} = require("../errors");

class TranslatorProvider {
  constructor({ provider, model, kind = "unknown" }) {
    this.provider = provider;
    this.model = model;
    this.kind = kind;
  }

  async initialize() {
    return {
      provider: this.provider,
      model: this.model,
      model_load_time: null,
      metadata: null
    };
  }

  async translate(_request, _runtime = {}) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
      `${this.provider} does not implement translate().`
    );
  }

  async testConnection() {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
      `${this.provider} does not implement testConnection().`
    );
  }

  async release() {}

  createResult(values) {
    return createTranslationResult({
      ...values,
      provider: values.provider || this.provider,
      model: values.model || this.model
    });
  }
}

function validateUnifiedRequest(request) {
  if (
    !request ||
    typeof request.text !== "string" ||
    !request.text.trim() ||
    !Array.isArray(request.messages) ||
    !request.messages.length
  ) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
      "Translation request is empty or invalid."
    );
  }
}

module.exports = {
  TranslatorProvider,
  validateUnifiedRequest
};
