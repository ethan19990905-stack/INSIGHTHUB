const { DeepSeekProvider } = require("./deepseek-provider");
const { GeminiProvider } = require("./gemini-provider");
const {
  OpenAICompatibleProvider
} = require("./openai-compatible-provider");

const TEXT_MODEL_DEFAULTS = {
  deepseek: "deepseek-chat",
  openai: "gpt-4o-mini",
  qwen: "qwen-plus",
  gemini: "gemini-1.5-flash",
  custom: ""
};

function createAiProvider(settings) {
  if (!settings || settings.provider === "deepseek") {
    return new DeepSeekProvider(settings);
  }

  if (settings.provider === "gemini") {
    return new GeminiProvider(settings);
  }

  if (settings.provider === "openai") {
    return new OpenAICompatibleProvider({
      ...settings,
      baseUrl: settings.baseUrl || "https://api.openai.com/v1",
      provider: "openai"
    });
  }

  if (settings.provider === "qwen") {
    return new OpenAICompatibleProvider({
      ...settings,
      baseUrl:
        settings.baseUrl || "https://dashscope.aliyuncs.com/compatible-mode/v1",
      provider: "qwen"
    });
  }

  return new OpenAICompatibleProvider(settings);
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

function selectPreferredTextModel(models, provider) {
  const ranked = (models || [])
    .map((model, index) => ({
      id: getModelId(model),
      index
    }))
    .filter((model) => model.id)
    .map((model) => ({
      ...model,
      score: scoreTextModel(model.id, provider)
    }))
    .filter((model) => model.score >= 0)
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      return left.index - right.index;
    });

  if (ranked[0]) {
    return ranked[0].id;
  }

  return TEXT_MODEL_DEFAULTS[provider] || TEXT_MODEL_DEFAULTS.custom;
}

function scoreTextModel(modelId, provider) {
  const id = String(modelId || "").toLowerCase();
  let score = 0;

  if (!id) {
    return -100;
  }

  if (
    /embedding|embed|audio|tts|whisper|moderation|rerank|image|vision|visual|vl|qvq|ocr|dall-e|stable-diffusion/.test(
      id
    )
  ) {
    return -100;
  }

  if (
    /chat|instruct|turbo|plus|flash|mini|pro|max|reasoner|sonnet|haiku|opus/.test(
      id
    )
  ) {
    score += 20;
  }

  if (/latest/.test(id)) {
    score += 8;
  }

  if (/preview|experimental|exp/.test(id)) {
    score -= 8;
  }

  if (provider === "deepseek") {
    if (/^deepseek-chat$/.test(id)) {
      score += 90;
    } else if (/deepseek.*chat/.test(id)) {
      score += 80;
    } else if (/deepseek.*reasoner/.test(id)) {
      score += 60;
    }
  }

  if (provider === "qwen") {
    if (/^qwen-plus/.test(id)) {
      score += 90;
    } else if (/^qwen-turbo/.test(id)) {
      score += 80;
    } else if (/^qwen-max/.test(id)) {
      score += 75;
    } else if (/^qwen\d|^qwen-/.test(id)) {
      score += 65;
    }
  }

  if (provider === "openai") {
    if (/gpt-4o-mini|gpt-4\.1-mini|o4-mini|o3-mini/.test(id)) {
      score += 90;
    } else if (/gpt-5|gpt-4\.1|gpt-4o|o3|o4/.test(id)) {
      score += 80;
    }
  }

  if (provider === "gemini") {
    if (/gemini.*flash/.test(id)) {
      score += 90;
    } else if (/gemini.*pro/.test(id)) {
      score += 80;
    } else if (/gemini/.test(id)) {
      score += 60;
    }
  }

  if (/claude|sonnet|haiku|opus/.test(id)) {
    score += 70;
  }

  if (/llama|mistral|mixtral|moonshot|kimi|glm|ernie|yi-/.test(id)) {
    score += 40;
  }

  return score;
}

module.exports = {
  createAiProvider,
  selectPreferredTextModel
};
