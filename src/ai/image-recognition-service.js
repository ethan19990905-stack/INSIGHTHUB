const fs = require("fs");
const path = require("path");

const TEST_IMAGE_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAN0lEQVR4nO3OwQkAMAwDsUzi/bdsVyiBEgg68M8P1RmuAAAAAF5OSVoDAAAAAADYA/gZAAAAwAX0jev4rUTA2wAAAABJRU5ErkJggg==";

const PROVIDER_DEFAULTS = {
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini"
  },
  qwen: {
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-vl-plus"
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-1.5-flash"
  },
  custom: {
    baseUrl: "",
    model: ""
  }
};

class ImageRecognitionService {
  constructor(settings = {}) {
    this.settings = settings;
    this.provider = settings.imageProvider || "qwen";
    this.baseUrl = String(
      settings.imageBaseUrl ||
        (PROVIDER_DEFAULTS[this.provider] && PROVIDER_DEFAULTS[this.provider].baseUrl) ||
        ""
    ).replace(/\/+$/, "");
    this.apiKey = settings.imageApiKey || "";
    this.model =
      settings.imageModel ||
      (PROVIDER_DEFAULTS[this.provider] &&
        PROVIDER_DEFAULTS[this.provider].model) ||
      "";
    this.timeoutMs = Number(settings.imageRequestTimeoutMs || 120000);
    this.maxRetries = Number(settings.imageMaxRetries || 3);
  }

  isConfigured() {
    return Boolean(this.provider && this.baseUrl && this.apiKey && this.model);
  }

  async recognizeImages(images, progressCallback, signal) {
    const results = [];
    const warnings = [];

    for (const image of images || []) {
      if (signal && signal.aborted) {
        break;
      }

      if (typeof progressCallback === "function") {
        progressCallback({
          image,
          phase: "start"
        });
      }

      try {
        if (!this.isConfigured()) {
          throw new Error("Image recognition AI is not configured.");
        }

        const analysis = await this.recognizeOne(image, signal);
        const text = imageAnalysisToText(analysis);
        const nextImage = {
          ...image,
          imageRecognitionProvider: this.provider,
          imageRecognitionModel: this.model,
          imageAnalysis: analysis,
          ocrText: text,
          ocrStatus: "completed",
          error: null
        };

        results.push(nextImage);

        if (typeof progressCallback === "function") {
          progressCallback({
            image: nextImage,
            phase: "done"
          });
        }
      } catch (error) {
        const nextImage = {
          ...image,
          imageRecognitionProvider: this.provider,
          imageRecognitionModel: this.model,
          imageAnalysis: null,
          ocrText: "",
          ocrStatus: "failed",
          error: error.message || "Image recognition failed."
        };

        warnings.push(
          `Image ${image.index + 1} recognition failed: ${nextImage.error}`
        );
        results.push(nextImage);

        if (typeof progressCallback === "function") {
          progressCallback({
            image: nextImage,
            phase: "done"
          });
        }
      }
    }

    return {
      images: results,
      warnings
    };
  }

  async recognizeOne(image, signal) {
    const filePath = image.materializedPath || image.localPath;

    if (!filePath) {
      throw new Error("Image file is not available for recognition.");
    }

    const dataUrl = imageFileToDataUrl(filePath);

    if (this.provider === "gemini") {
      return this.recognizeWithGemini(dataUrl, signal);
    }

    return this.recognizeWithOpenAICompatible(dataUrl, signal);
  }

  async testConnection(signal) {
    if (!this.isConfigured()) {
      throw new Error("Image recognition AI is not configured.");
    }

    const analysis = this.provider === "gemini"
      ? await this.recognizeWithGemini(TEST_IMAGE_DATA_URL, signal)
      : await this.recognizeWithOpenAICompatible(TEST_IMAGE_DATA_URL, signal);

    return {
      success: true,
      model: this.model,
      analysis
    };
  }

  async recognizeWithOpenAICompatible(dataUrl, signal) {
    const payload = {
      model: this.model,
      messages: [
        {
          role: "system",
          content:
            "你是图片信息识别助手。只根据图片内容输出严格 JSON，不要编造。"
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: createImagePrompt()
            },
            {
              type: "image_url",
              image_url: {
                url: dataUrl
              }
            }
          ]
        }
      ],
      temperature: 0,
      response_format: {
        type: "json_object"
      }
    };
    const data = await this.requestJson(
      `${this.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`
        },
        body: JSON.stringify(payload)
      },
      signal
    );
    const content =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content;

    if (!content) {
      throw new Error("Image recognition response did not include content.");
    }

    return parseImageAnalysisContent(content);
  }

  async recognizeWithGemini(dataUrl, signal) {
    const inline = dataUrlToInlineData(dataUrl);
    const data = await this.requestJson(
      `${this.baseUrl}/models/${encodeURIComponent(normalizeGeminiModel(this.model))}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: createImagePrompt()
                },
                {
                  inlineData: inline
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json"
          }
        })
      },
      signal
    );
    const candidate = data && data.candidates && data.candidates[0];
    const parts = candidate && candidate.content ? candidate.content.parts || [] : [];
    const content = parts.map((part) => part.text || "").filter(Boolean).join("\n");

    if (!content) {
      throw new Error("Gemini image recognition response did not include content.");
    }

    return parseImageAnalysisContent(content);
  }

  async requestJson(url, options, signal) {
    let lastError = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        return await requestJsonWithTimeout(url, options, this.timeoutMs, signal);
      } catch (error) {
        lastError = error;

        if (attempt >= this.maxRetries) {
          break;
        }

        await delay(Math.min(800 * 2 ** attempt, 5000), signal);
      }
    }

    throw lastError;
  }
}

function getModelId(model) {
  if (!model) {
    return "";
  }

  if (typeof model === "string") {
    return model;
  }

  return String(model.id || model.name || model.model || "").replace(
    /^models\//,
    ""
  );
}

function getDefaultImageModel(provider) {
  return (
    (PROVIDER_DEFAULTS[provider] && PROVIDER_DEFAULTS[provider].model) ||
    PROVIDER_DEFAULTS.custom.model
  );
}

function scoreImageModel(modelId, provider) {
  const id = String(modelId || "").toLowerCase();

  if (!id) {
    return -Infinity;
  }

  let score = 0;

  if (/embedding|embed|audio|tts|whisper|moderation|rerank|text-embedding/.test(id)) {
    score -= 100;
  }

  if (/vision|visual|image|vl|omni|multimodal|qvq/.test(id)) {
    score += 40;
  }

  if (/gpt-4o|gpt-4\.1|qwen.*vl|qwen-vl|gemini/.test(id)) {
    score += 25;
  }

  if (/flash|mini|plus/.test(id)) {
    score += 8;
  }

  if (/max|pro/.test(id)) {
    score += 6;
  }

  if (/latest/.test(id)) {
    score += 4;
  }

  if (provider === "qwen" && /qwen.*vl|qwen-vl|qvq/.test(id)) {
    score += 35;
  }

  if (provider === "openai" && /gpt-4o|gpt-4\.1|omni|vision/.test(id)) {
    score += 35;
  }

  if (provider === "gemini" && /gemini/.test(id)) {
    score += 35;
  }

  if (/preview|experimental|exp/.test(id)) {
    score -= 5;
  }

  return score;
}

function selectPreferredImageModel(models, provider) {
  const ranked = (models || [])
    .map((model) => getModelId(model))
    .filter(Boolean)
    .map((id) => ({
      id,
      score: scoreImageModel(id, provider)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  return ranked[0] ? ranked[0].id : getDefaultImageModel(provider);
}

function createImagePrompt() {
  return [
    "请识别这张小红书作者正文图片中的文字和视觉信息。",
    "必须同时做 OCR 和图片内容理解。",
    "只输出严格 JSON，不要输出 Markdown。",
    "不要根据常识补充图片中没有的信息。",
    "看不清或无法确认的内容放入 uncertainContent。",
    "",
    "JSON 字段：",
    JSON.stringify(
      {
        imageType:
          "photo | text_image | screenshot | poster | infographic | map | menu | product | chat | other",
        hasUsefulInformation: true,
        ocrText: "图片中能辨认的全部文字，保持顺序和层级",
        visualDescription: "客观描述图片中的人物、地点、物品、环境、布局和重要视觉信息",
        facts: ["图片直接呈现的事实"],
        methodsOrSteps: ["图片中明确提供的方法、操作步骤或攻略"],
        recommendations: ["图片中明确表达的建议"],
        warnings: ["图片中明确表达的提醒、限制、风险或注意事项"],
        uncertainContent: ["无法确认、字迹模糊或可能识别错误的内容"]
      },
      null,
      2
    )
  ].join("\n");
}

function normalizeImageAnalysis(value) {
  const data = value && typeof value === "object" ? value : {};

  return {
    imageType: String(data.imageType || "other"),
    hasUsefulInformation: data.hasUsefulInformation !== false,
    ocrText: String(data.ocrText || ""),
    visualDescription: String(data.visualDescription || ""),
    facts: normalizeStringArray(data.facts),
    methodsOrSteps: normalizeStringArray(data.methodsOrSteps),
    recommendations: normalizeStringArray(data.recommendations),
    warnings: normalizeStringArray(data.warnings),
    uncertainContent: normalizeStringArray(data.uncertainContent)
  };
}

function parseImageAnalysisContent(content) {
  try {
    return normalizeImageAnalysis(parseJson(content));
  } catch (error) {
    return createFallbackImageAnalysis(content, error);
  }
}

function imageAnalysisToText(analysis) {
  const sections = [];

  if (analysis.ocrText) {
    sections.push(`图片文字：\n${analysis.ocrText}`);
  }

  if (analysis.visualDescription) {
    sections.push(`图片内容：\n${analysis.visualDescription}`);
  }

  appendList(sections, "图片事实", analysis.facts);
  appendList(sections, "方法步骤", analysis.methodsOrSteps);
  appendList(sections, "图片建议", analysis.recommendations);
  appendList(sections, "提醒限制", analysis.warnings);
  appendList(sections, "不确定内容", analysis.uncertainContent);

  return sections.join("\n\n");
}

function appendList(sections, title, items) {
  if (!Array.isArray(items) || !items.length) {
    return;
  }

  sections.push(`${title}：\n${items.map((item) => `- ${item}`).join("\n")}`);
}

function normalizeStringArray(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
}

function parseJson(text) {
  const value = String(text || "").trim();
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : extractJsonObject(value);
  const attempts = [
    candidate,
    escapeControlCharactersInJsonStrings(candidate),
    closeTruncatedJsonObject(escapeControlCharactersInJsonStrings(candidate))
  ];

  let lastError = null;

  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

function extractJsonObject(value) {
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");

  if (start >= 0 && end > start) {
    return value.slice(start, end + 1);
  }

  return value;
}

function escapeControlCharactersInJsonStrings(value) {
  let escaped = "";
  let inString = false;
  let escaping = false;

  for (const char of String(value || "")) {
    if (escaping) {
      escaped += char;
      escaping = false;
      continue;
    }

    if (char === "\\") {
      escaped += char;
      escaping = true;
      continue;
    }

    if (char === "\"") {
      escaped += char;
      inString = !inString;
      continue;
    }

    if (inString) {
      if (char === "\n") {
        escaped += "\\n";
        continue;
      }

      if (char === "\r") {
        escaped += "\\r";
        continue;
      }

      if (char === "\t") {
        escaped += "\\t";
        continue;
      }
    }

    escaped += char;
  }

  return escaped;
}

function closeTruncatedJsonObject(value) {
  const text = String(value || "").trim();

  if (!text.startsWith("{")) {
    return text;
  }

  let inString = false;
  let escaping = false;
  let objectDepth = 0;
  let arrayDepth = 0;
  let closed = "";

  for (const char of text) {
    if (escaping) {
      closed += char;
      escaping = false;
      continue;
    }

    if (char === "\\") {
      closed += char;
      escaping = true;
      continue;
    }

    if (char === "\"") {
      closed += char;
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === "{") {
        objectDepth += 1;
      } else if (char === "}") {
        objectDepth = Math.max(0, objectDepth - 1);
      } else if (char === "[") {
        arrayDepth += 1;
      } else if (char === "]") {
        arrayDepth = Math.max(0, arrayDepth - 1);
      }
    }

    closed += char;
  }

  if (inString) {
    closed += "\"";
  }

  while (arrayDepth > 0) {
    closed += "]";
    arrayDepth -= 1;
  }

  while (objectDepth > 0) {
    closed += "}";
    objectDepth -= 1;
  }

  return closed;
}

function createFallbackImageAnalysis(content, error) {
  const text = stripMarkdownFence(String(content || "")).trim();
  const reason = error && error.message ? error.message : "Invalid JSON";

  return normalizeImageAnalysis({
    imageType: "other",
    hasUsefulInformation: Boolean(text),
    ocrText: text,
    visualDescription: text
      ? "图片识别模型返回了非严格 JSON，以下保留原始识别内容。"
      : "",
    uncertainContent: [`Image analysis JSON parse failed: ${reason}`]
  });
}

function stripMarkdownFence(value) {
  const text = String(value || "").trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/i);

  return fenced ? fenced[1].trim() : text;
}

function imageFileToDataUrl(filePath) {
  const data = fs.readFileSync(filePath);

  return `data:${mimeTypeFromPath(filePath)};base64,${data.toString("base64")}`;
}

function mimeTypeFromPath(filePath) {
  const extension = path.extname(filePath || "").toLowerCase();

  if (extension === ".png") {
    return "image/png";
  }

  if (extension === ".webp") {
    return "image/webp";
  }

  return "image/jpeg";
}

function dataUrlToInlineData(dataUrl) {
  const match = String(dataUrl).match(/^data:(.+?);base64,(.+)$/);

  if (!match) {
    throw new Error("Image data URL was invalid.");
  }

  return {
    mimeType: match[1],
    data: match[2]
  };
}

function normalizeGeminiModel(model) {
  return String(model || "").replace(/^models\//, "");
}

async function requestJsonWithTimeout(url, options, timeoutMs, signal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortListener = () => controller.abort();

  if (signal) {
    signal.addEventListener("abort", abortListener, { once: true });
  }

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};

    if (!response.ok) {
      const message =
        (data && data.error && (data.error.message || data.error.code)) ||
        `Image recognition request failed with HTTP ${response.status}.`;

      throw new Error(message);
    }

    return data;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Image recognition request timed out.");
    }

    throw error;
  } finally {
    clearTimeout(timeout);

    if (signal) {
      signal.removeEventListener("abort", abortListener);
    }
  }
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(resolve, ms);

    if (signal) {
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timeout);
          reject(new Error("Image recognition cancelled."));
        },
        { once: true }
      );
    }
  });
}

module.exports = {
  getDefaultImageModel,
  ImageRecognitionService,
  imageAnalysisToText,
  normalizeImageAnalysis,
  parseImageAnalysisContent,
  parseJson,
  selectPreferredImageModel
};
