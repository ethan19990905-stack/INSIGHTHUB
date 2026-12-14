const { ERROR_CODES, InsightHubError } = require("../shared/errors");
const { DEFAULT_AI_SETTINGS } = require("../shared/constants");

class GeminiProvider {
  constructor(settings = {}) {
    this.settings = settings;
  }

  get baseUrl() {
    return String(
      this.settings.baseUrl || "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/+$/, "");
  }

  get apiKey() {
    return this.settings.apiKey || "";
  }

  get model() {
    return this.settings.model || "";
  }

  requireConfigured() {
    if (!this.apiKey || !this.model) {
      throw new InsightHubError(
        ERROR_CODES.AI_PROVIDER_NOT_CONFIGURED,
        "Gemini provider is not configured. Save an API key and model first."
      );
    }
  }

  async request(pathname, options = {}) {
    if (!this.apiKey) {
      throw new InsightHubError(
        ERROR_CODES.AI_PROVIDER_NOT_CONFIGURED,
        "Gemini API key is missing."
      );
    }

    const controller = new AbortController();
    const externalSignal = options.signal || null;
    let timeoutExpired = false;
    const timeout = setTimeout(
      () => {
        timeoutExpired = true;
        controller.abort();
      },
      Number(this.settings.requestTimeoutMs || 60000)
    );
    const abortListener = () => {
      controller.abort();
    };

    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", abortListener, { once: true });
      }
    }

    try {
      const { signal: _signal, ...fetchOptions } = options;
      const response = await fetch(`${this.baseUrl}${pathname}`, {
        ...fetchOptions,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
          ...(options.headers || {})
        }
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;

      if (!response.ok) {
        const message =
          (data && data.error && data.error.message) ||
          `Gemini request failed with status ${response.status}.`;
        throw new InsightHubError(mapStatusToErrorCode(response.status), message, {
          status: response.status
        });
      }

      return data;
    } catch (error) {
      if (error.name === "AbortError") {
        if (externalSignal && externalSignal.aborted && !timeoutExpired) {
          throw new InsightHubError(
            ERROR_CODES.CANCELLED,
            "Gemini request was cancelled."
          );
        }

        throw new InsightHubError(
          ERROR_CODES.AI_CONTEXT_TOO_LONG,
          "Gemini request timed out."
        );
      }

      if (error instanceof InsightHubError) {
        throw error;
      }

      throw new InsightHubError(
        ERROR_CODES.AI_RESPONSE_INVALID,
        error.message || "Gemini response was invalid."
      );
    } finally {
      clearTimeout(timeout);

      if (externalSignal) {
        externalSignal.removeEventListener("abort", abortListener);
      }
    }
  }

  async listModels() {
    const data = await this.request("/models", {
      method: "GET"
    });

    return Array.isArray(data && data.models)
      ? data.models.map((model) => ({
          id: String(model.name || "").replace(/^models\//, ""),
          ...model
        }))
      : [];
  }

  async testConnection() {
    const models = await this.listModels();

    return {
      success: true,
      models
    };
  }

  async createChatCompletion(messages, options = {}) {
    this.requireConfigured();

    const systemMessage = messages.find((message) => message.role === "system");
    const conversation = messages.filter((message) => message.role !== "system");
    const data = await this.request(
      `/models/${encodeURIComponent(normalizeModelName(this.model))}:generateContent`,
      {
        method: "POST",
        signal: options.signal,
        body: JSON.stringify({
          systemInstruction: systemMessage
            ? {
                parts: [{ text: systemMessage.content }]
              }
            : undefined,
          contents: conversation.map((message) => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{ text: message.content }]
          })),
          generationConfig: {
            temperature: Number(this.settings.temperature ?? 0.2),
            maxOutputTokens: Number(
              this.settings.maxOutputTokens ||
                DEFAULT_AI_SETTINGS.maxOutputTokens
            ),
            responseMimeType: "application/json"
          }
        })
      }
    );
    const content = extractText(data);

    return {
      raw: data,
      content,
      provider: "gemini",
      model: this.model,
      usage: data.usageMetadata || null,
      latencyMs: null,
      retryCount: 0
    };
  }
}

function normalizeModelName(model) {
  return String(model || "").replace(/^models\//, "");
}

function extractText(data) {
  const candidate = data && data.candidates && data.candidates[0];
  const parts = candidate && candidate.content ? candidate.content.parts || [] : [];
  const text = parts.map((part) => part.text || "").filter(Boolean).join("\n");

  if (!text) {
    throw new InsightHubError(
      ERROR_CODES.AI_RESPONSE_INVALID,
      "Gemini response did not include text content."
    );
  }

  return text;
}

function mapStatusToErrorCode(status) {
  if (status === 401 || status === 403) {
    return ERROR_CODES.AI_AUTH_FAILED;
  }

  if (status === 404) {
    return ERROR_CODES.AI_MODEL_NOT_FOUND;
  }

  if (status === 429) {
    return ERROR_CODES.AI_RATE_LIMITED;
  }

  return ERROR_CODES.AI_RESPONSE_INVALID;
}

module.exports = {
  GeminiProvider
};
