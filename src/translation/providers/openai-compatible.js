const {
  TRANSLATION_ERROR_CODES,
  TranslationError
} = require("../errors");
const { redactSecrets } = require("../credentials");
const {
  TranslatorProvider,
  validateUnifiedRequest
} = require("./base");

class OpenAICompatibleTranslationProvider extends TranslatorProvider {
  constructor(options = {}) {
    super({
      provider: options.provider || "openai_compatible",
      model: options.model || "",
      kind: "api"
    });
    this.baseUrl = normalizeBaseUrl(options.baseUrl || "");
    this.apiKey = String(options.apiKey || "");
    this.timeoutMs = normalizePositiveInteger(options.timeoutMs, 60000);
    this.maxRetries = normalizeNonNegativeInteger(options.maxRetries, 3);
    this.maxTokensField = normalizeMaxTokensField(options.maxTokensField);
    this.reasoningEffort = normalizeOptionalString(options.reasoningEffort);
    this.fetchImpl = options.fetchImpl || global.fetch;
    this.sleepImpl = options.sleepImpl || abortableDelay;
    this.randomImpl = options.randomImpl || Math.random;
  }

  async initialize() {
    this.requireConfigured();

    return {
      provider: this.provider,
      model: this.model,
      model_load_time: null,
      metadata: null
    };
  }

  async translate(request, runtime = {}) {
    validateUnifiedRequest(request);
    this.requireConfigured();
    const startedAt = performance.now();
    const response = await this.requestChatCompletion(
      request.messages,
      request.options || {},
      runtime
    );
    const content = extractTextContent(response.data);
    const usage = normalizeUsage(response.data && response.data.usage);

    return this.createResult({
      translated_text: content,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      total_tokens: usage.total_tokens,
      estimated_cost: null,
      elapsed_time: (performance.now() - startedAt) / 1000,
      metadata: {
        api_calls: response.retryCount + 1,
        retry_count: response.retryCount,
        finish_reason:
          response.data && response.data.choices && response.data.choices[0]
            ? response.data.choices[0].finish_reason || null
            : null
      }
    });
  }

  async testConnection(runtime = {}) {
    this.requireConfigured();
    const response = await this.requestChatCompletion(
      [
        {
          role: "system",
          content: "This is a connection test. Follow the user instruction exactly."
        },
        {
          role: "user",
          content: "Reply with OK only."
        }
      ],
      {
        temperature: 0,
        top_p: 1,
        max_output_tokens: 4
      },
      runtime
    );

    extractTextContent(response.data);

    return {
      success: true,
      message: "连接成功",
      provider: this.provider,
      model: this.model,
      retry_count: response.retryCount
    };
  }

  requireConfigured() {
    if (!this.baseUrl) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
        "OpenAI-compatible translation Base URL is not configured."
      );
    }

    if (!this.apiKey) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
        "OpenAI-compatible translation API Key is not configured."
      );
    }

    if (!this.model) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
        "OpenAI-compatible translation model is not configured."
      );
    }

    if (typeof this.fetchImpl !== "function") {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
        "This runtime does not provide fetch for API translation."
      );
    }
  }

  async requestChatCompletion(messages, options, runtime) {
    const body = {
      model: this.model,
      messages: messages.map((message) => ({
        role: message.role,
        content: message.content
      })),
      temperature: normalizeFiniteNumber(options.temperature, 0),
      top_p: normalizeFiniteNumber(options.top_p, 1),
      stream: false
    };
    body[this.maxTokensField] = normalizePositiveInteger(
      options.max_output_tokens,
      1800
    );

    if (this.reasoningEffort) {
      body.reasoning_effort = this.reasoningEffort;
    }

    let lastError = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      if (runtime.signal && runtime.signal.aborted) {
        throw cancelledError();
      }

      try {
        const data = await this.executeRequest(body, runtime.signal);
        return {
          data,
          retryCount: attempt
        };
      } catch (error) {
        const normalized = normalizeApiError(error, this.apiKey);
        lastError = normalized;

        if (!normalized.retryable || attempt >= this.maxRetries) {
          throw normalized;
        }

        const delayMs = calculateBackoffMs(attempt, this.randomImpl);

        if (typeof runtime.onRetry === "function") {
          runtime.onRetry({
            attempt: attempt + 1,
            max_retries: this.maxRetries,
            delay_ms: delayMs,
            code: normalized.code
          });
        }

        await this.sleepImpl(delayMs, runtime.signal);
      }
    }

    throw lastError;
  }

  async executeRequest(body, externalSignal) {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const abortListener = () => controller.abort();

    if (externalSignal) {
      externalSignal.addEventListener("abort", abortListener, { once: true });
    }

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      const responseText = await response.text();
      const data = safeParseJson(responseText);

      if (!response.ok) {
        throw createHttpError(response.status, data, responseText, this.apiKey);
      }

      if (!data || typeof data !== "object") {
        throw new TranslationError(
          TRANSLATION_ERROR_CODES.API_RESPONSE_INVALID,
          "Translation API returned a non-JSON response."
        );
      }

      return data;
    } catch (error) {
      if (externalSignal && externalSignal.aborted) {
        throw cancelledError();
      }

      if (timedOut) {
        throw new TranslationError(
          TRANSLATION_ERROR_CODES.API_TIMEOUT,
          `Translation API request timed out after ${this.timeoutMs} ms.`,
          null,
          { retryable: true, cause: error }
        );
      }

      if (error instanceof TranslationError) {
        throw error;
      }

      throw new TranslationError(
        TRANSLATION_ERROR_CODES.API_CONNECTION_FAILED,
        `Unable to connect to the translation API: ${redactSecrets(
          error.message,
          [this.apiKey]
        )}`,
        null,
        { retryable: true, cause: error }
      );
    } finally {
      clearTimeout(timeout);

      if (externalSignal) {
        externalSignal.removeEventListener("abort", abortListener);
      }
    }
  }
}

function createHttpError(status, data, responseText, apiKey) {
  const apiMessage = redactSecrets(
    extractApiErrorMessage(data) || responseText || `HTTP ${status}`,
    [apiKey]
  ).slice(0, 1000);
  const lowerMessage = apiMessage.toLowerCase();
  const apiCode = String(
    (data && data.error && (data.error.code || data.error.type)) || ""
  ).toLowerCase();

  if (status === 401 || status === 403) {
    return new TranslationError(
      TRANSLATION_ERROR_CODES.API_AUTH_FAILED,
      `Translation API Key is invalid or unauthorized: ${apiMessage}`
    );
  }

  if (
    status === 404 ||
    apiCode.includes("model_not_found") ||
    lowerMessage.includes("model not found") ||
    lowerMessage.includes("does not exist")
  ) {
    return new TranslationError(
      TRANSLATION_ERROR_CODES.API_MODEL_NOT_FOUND,
      `Translation API model or endpoint was not found: ${apiMessage}`
    );
  }

  if (
    (status === 429 || status === 402) &&
    (apiCode.includes("quota") ||
      apiCode.includes("billing") ||
      lowerMessage.includes("quota") ||
      lowerMessage.includes("balance") ||
      lowerMessage.includes("billing") ||
      lowerMessage.includes("credit"))
  ) {
    return new TranslationError(
      TRANSLATION_ERROR_CODES.API_QUOTA_EXCEEDED,
      `Translation API quota or balance is unavailable: ${apiMessage}`
    );
  }

  if (status === 429) {
    return new TranslationError(
      TRANSLATION_ERROR_CODES.API_RATE_LIMITED,
      `Translation API rate limit was reached: ${apiMessage}`,
      null,
      { retryable: true }
    );
  }

  if (status === 408) {
    return new TranslationError(
      TRANSLATION_ERROR_CODES.API_TIMEOUT,
      `Translation API request timed out: ${apiMessage}`,
      null,
      { retryable: true }
    );
  }

  if (status >= 500) {
    return new TranslationError(
      TRANSLATION_ERROR_CODES.API_SERVER_ERROR,
      `Translation API server error (${status}): ${apiMessage}`,
      null,
      { retryable: true }
    );
  }

  if (status >= 400) {
    return new TranslationError(
      TRANSLATION_ERROR_CODES.API_BAD_REQUEST,
      `Translation API rejected the request (${status}): ${apiMessage}`
    );
  }

  return new TranslationError(
    TRANSLATION_ERROR_CODES.API_RESPONSE_INVALID,
    `Unexpected translation API response (${status}): ${apiMessage}`
  );
}

function normalizeApiError(error, apiKey) {
  if (error instanceof TranslationError) {
    error.message = redactSecrets(error.message, [apiKey]);
    return error;
  }

  return new TranslationError(
    TRANSLATION_ERROR_CODES.API_CONNECTION_FAILED,
    redactSecrets(error && error.message ? error.message : String(error), [
      apiKey
    ]),
    null,
    { retryable: true, cause: error }
  );
}

function extractTextContent(data) {
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const content = choice && choice.message ? choice.message.content : null;

  if (typeof content === "string" && content.trim()) {
    return content.trim();
  }

  if (Array.isArray(content)) {
    const text = content
      .map((part) =>
        part && (part.type === "text" || part.type === "output_text")
          ? part.text || ""
          : ""
      )
      .join("")
      .trim();

    if (text) {
      return text;
    }
  }

  throw new TranslationError(
    TRANSLATION_ERROR_CODES.API_RESPONSE_INVALID,
    "Translation API response did not contain translated text."
  );
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== "object") {
    return {
      input_tokens: null,
      output_tokens: null,
      total_tokens: null
    };
  }

  return {
    input_tokens: nullableNumber(usage.prompt_tokens ?? usage.input_tokens),
    output_tokens: nullableNumber(
      usage.completion_tokens ?? usage.output_tokens
    ),
    total_tokens: nullableNumber(usage.total_tokens)
  };
}

function extractApiErrorMessage(data) {
  if (!data || typeof data !== "object") {
    return "";
  }

  if (data.error && typeof data.error.message === "string") {
    return data.error.message;
  }

  return typeof data.message === "string" ? data.message : "";
}

function safeParseJson(value) {
  try {
    return JSON.parse(value);
  } catch (_error) {
    return null;
  }
}

function normalizeBaseUrl(value) {
  const text = String(value || "").trim().replace(/\/+$/, "");

  if (!text) {
    return "";
  }

  let parsed;

  try {
    parsed = new URL(text);
  } catch (_error) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
      "OpenAI-compatible translation Base URL is invalid."
    );
  }

  if (!/^https?:$/.test(parsed.protocol)) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
      "OpenAI-compatible translation Base URL must use HTTP or HTTPS."
    );
  }

  return text;
}

function normalizeMaxTokensField(value) {
  const field = String(value || "max_tokens");

  if (!["max_tokens", "max_completion_tokens"].includes(field)) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.PROVIDER_NOT_CONFIGURED,
      "maxTokensField must be max_tokens or max_completion_tokens."
    );
  }

  return field;
}

function normalizeOptionalString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function normalizePositiveInteger(value, fallback) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function normalizeNonNegativeInteger(value, fallback) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function normalizeFiniteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function nullableNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function calculateBackoffMs(attempt, random = Math.random) {
  const exponential = Math.min(1000 * 2 ** attempt, 15000);
  return Math.round(exponential * (0.8 + random() * 0.4));
}

function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      reject(cancelledError());
      return;
    }

    const timeout = setTimeout(() => {
      if (signal) {
        signal.removeEventListener("abort", abortListener);
      }
      resolve();
    }, ms);
    const abortListener = () => {
      clearTimeout(timeout);
      reject(cancelledError());
    };

    if (signal) {
      signal.addEventListener("abort", abortListener, { once: true });
    }

    timeout.unref?.();
  });
}

function cancelledError() {
  return new TranslationError(
    TRANSLATION_ERROR_CODES.CANCELLED,
    "Translation was cancelled."
  );
}

module.exports = {
  OpenAICompatibleTranslationProvider,
  calculateBackoffMs,
  createHttpError,
  extractTextContent,
  normalizeBaseUrl,
  normalizeUsage
};
