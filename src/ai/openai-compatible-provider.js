const { ERROR_CODES, InsightHubError } = require("../shared/errors");
const { DEFAULT_AI_SETTINGS } = require("../shared/constants");

class OpenAICompatibleProvider {
  constructor(settings) {
    this.settings = settings || {};
  }

  get baseUrl() {
    return String(this.settings.baseUrl || "").replace(/\/+$/, "");
  }

  get apiKey() {
    return this.settings.apiKey || "";
  }

  requireConfigured() {
    if (!this.baseUrl || !this.apiKey || !this.settings.model) {
      throw new InsightHubError(
        ERROR_CODES.AI_PROVIDER_NOT_CONFIGURED,
        "AI provider is not configured. Save a base URL, API key, and model first."
      );
    }
  }

  async request(pathname, options = {}) {
    if (!this.baseUrl || !this.apiKey) {
      throw new InsightHubError(
        ERROR_CODES.AI_PROVIDER_NOT_CONFIGURED,
        "AI provider base URL or API key is missing."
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
          Authorization: `Bearer ${this.apiKey}`,
          ...(options.headers || {})
        }
      });

      const text = await response.text();
      const data = text ? JSON.parse(text) : null;

      if (!response.ok) {
        const message =
          (data && data.error && data.error.message) ||
          `AI request failed with status ${response.status}.`;
        const code = mapStatusToErrorCode(response.status, message);

        throw new InsightHubError(code, message, {
          status: response.status
        });
      }

      return data;
    } catch (error) {
      if (error.name === "AbortError") {
        if (externalSignal && externalSignal.aborted && !timeoutExpired) {
          throw new InsightHubError(
            ERROR_CODES.CANCELLED,
            "AI request was cancelled."
          );
        }

        throw new InsightHubError(
          ERROR_CODES.AI_CONTEXT_TOO_LONG,
          "AI request timed out."
        );
      }

      if (error instanceof InsightHubError) {
        throw error;
      }

      throw new InsightHubError(
        ERROR_CODES.AI_RESPONSE_INVALID,
        error.message || "AI response was invalid."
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

    return Array.isArray(data && data.data) ? data.data : [];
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

    const data = await this.request("/chat/completions", {
      method: "POST",
      signal: options.signal,
      body: JSON.stringify({
        model: this.settings.model,
        messages,
        temperature: Number(this.settings.temperature ?? 0.2),
        max_tokens: Number(
          this.settings.maxOutputTokens || DEFAULT_AI_SETTINGS.maxOutputTokens
        ),
        stream: false
      })
    });

    const content =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content;

    if (!content) {
      throw new InsightHubError(
        ERROR_CODES.AI_RESPONSE_INVALID,
        "AI response did not include message content."
      );
    }

    return {
      raw: data,
      content
    };
  }
}

function mapStatusToErrorCode(status, message) {
  if (status === 401 || status === 403) {
    return ERROR_CODES.AI_AUTH_FAILED;
  }

  if (status === 404 && /model/i.test(message)) {
    return ERROR_CODES.AI_MODEL_NOT_FOUND;
  }

  if (status === 429) {
    return ERROR_CODES.AI_RATE_LIMITED;
  }

  return ERROR_CODES.AI_RESPONSE_INVALID;
}

module.exports = {
  OpenAICompatibleProvider
};
