const { LocalQwenTranslationProvider } = require("./local-qwen");
const {
  OpenAICompatibleTranslationProvider
} = require("./openai-compatible");

const providerFactories = new Map([
  ["local_qwen", (options) => new LocalQwenTranslationProvider(options)],
  [
    "openai_compatible",
    (options) => new OpenAICompatibleTranslationProvider(options)
  ]
]);

function createTranslationProvider(type, options = {}) {
  const factory = providerFactories.get(type);

  if (!factory) {
    throw new Error(`Unknown translation provider: ${type}`);
  }

  return factory(options);
}

function registerTranslationProvider(type, factory) {
  if (!type || typeof factory !== "function") {
    throw new Error("Translation provider registration requires a type and factory.");
  }

  providerFactories.set(type, factory);
}

module.exports = {
  createTranslationProvider,
  registerTranslationProvider
};
