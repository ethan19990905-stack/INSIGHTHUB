const { DEFAULT_AI_SETTINGS } = require("../shared/constants");
const {
  OpenAICompatibleProvider
} = require("./openai-compatible-provider");

class DeepSeekProvider extends OpenAICompatibleProvider {
  constructor(settings = {}) {
    super({
      ...DEFAULT_AI_SETTINGS,
      baseUrl: "https://api.deepseek.com",
      ...settings,
      provider: "deepseek"
    });
  }
}

module.exports = {
  DeepSeekProvider
};
