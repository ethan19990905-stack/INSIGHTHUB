#!/usr/bin/env node
const path = require("path");
const {
  DEFAULT_API_KEY_ENV,
  DEFAULT_KEYCHAIN_ACCOUNT,
  DEFAULT_KEYCHAIN_SERVICE,
  loadDotEnv,
  resolveApiKey
} = require("../src/translation/credentials");
const { TranslationManager } = require("../src/translation/manager");
const {
  DEFAULT_LOCAL_MODEL,
  LocalQwenTranslationProvider
} = require("../src/translation/providers/local-qwen");
const {
  OpenAICompatibleTranslationProvider
} = require("../src/translation/providers/openai-compatible");

async function main() {
  const args = parseArguments(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  loadDotEnv(args.envFile || path.join(process.cwd(), ".env"));
  const provider = createProvider(args);

  if (args.testConnection) {
    const result = await provider.testConnection({
      onProgress: printProgress
    });
    await provider.release();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  if (!args.input) {
    throw new Error("--input is required unless --test-connection is used.");
  }

  const manager = new TranslationManager({
    provider,
    progressCallback: printProgress,
    logger: (message) => process.stderr.write(`${message}\n`)
  });
  const interruptHandler = () => {
    process.stderr.write("\n[Translation] Cancellation requested...\n");
    manager.cancel();
  };
  process.once("SIGINT", interruptHandler);

  try {
    const result = await manager.translateFile(args.input, {
      output_file: args.output,
      checkpoint_file: args.checkpoint,
      resume: args.resume,
      overwrite: args.overwrite,
      auto_release: true,
      chunk_options: {
        max_chunk_tokens: args.chunkTokens,
        context_tokens: args.contextTokens,
        context_window_tokens: args.contextWindowTokens,
        reserved_prompt_tokens: args.reservedPromptTokens,
        reserved_output_tokens: args.maxOutputTokens
      },
      translation_options: {
        temperature: args.temperature,
        top_p: args.topP,
        max_output_tokens: args.maxOutputTokens
      }
    });
    const report = {
      status: result.status,
      source_file: result.source_file,
      output_file: result.output_file,
      checkpoint_file: result.checkpoint_file,
      provider: result.provider,
      model: result.model,
      characters: result.characters,
      chunks: result.chunks,
      resumed_chunks: result.resumed_chunks,
      model_load_time: result.model_load_time,
      translation_time: result.elapsed_time,
      average_chunk_time: result.average_chunk_time,
      input_tokens: result.input_tokens,
      output_tokens: result.output_tokens,
      total_tokens: result.total_tokens,
      estimated_cost: result.estimated_cost,
      api_calls: result.api_calls,
      memory: result.memory
    };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } finally {
    process.removeListener("SIGINT", interruptHandler);
  }
}

function createProvider(args) {
  if (args.provider === "local_qwen") {
    return new LocalQwenTranslationProvider({
      model: args.model || DEFAULT_LOCAL_MODEL,
      pythonPath:
        args.python ||
        path.join(process.cwd(), ".venv-translation", "bin", "python"),
      cacheDir: args.modelCache,
      loadTimeoutMs: args.loadTimeoutMs,
      inferenceTimeoutMs: args.timeoutMs
    });
  }

  const credential = resolveApiKey({
    envName: args.apiKeyEnv || DEFAULT_API_KEY_ENV,
    keychainService: args.keychainService || DEFAULT_KEYCHAIN_SERVICE,
    keychainAccount: args.keychainAccount || DEFAULT_KEYCHAIN_ACCOUNT
  });

  return new OpenAICompatibleTranslationProvider({
    baseUrl: args.baseUrl || process.env.INSIGHTHUB_TRANSLATION_BASE_URL,
    apiKey: credential.apiKey,
    model: args.model || process.env.INSIGHTHUB_TRANSLATION_MODEL,
    timeoutMs: args.timeoutMs,
    maxRetries: args.maxRetries,
    maxTokensField: args.maxTokensField,
    reasoningEffort: args.reasoningEffort
  });
}

function parseArguments(argv) {
  const values = {};
  const flags = new Set([
    "help",
    "resume",
    "overwrite",
    "test-connection"
  ]);

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];

    if (!raw.startsWith("--")) {
      throw new Error(`Unexpected argument: ${raw}`);
    }

    const key = raw.slice(2);

    if (flags.has(key)) {
      values[key] = true;
      continue;
    }

    if (index + 1 >= argv.length || argv[index + 1].startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }

    values[key] = argv[index + 1];
    index += 1;
  }

  const providerValue = values.provider || "local";
  const localProviderNames = ["local", "local-qwen", "local_qwen"];
  const apiProviderNames = [
    "api",
    "openai-compatible",
    "openai_compatible"
  ];
  let provider;

  if (localProviderNames.includes(providerValue)) {
    provider = "local_qwen";
  } else if (apiProviderNames.includes(providerValue)) {
    provider = "openai_compatible";
  } else {
    throw new Error(`Unknown translation provider: ${providerValue}`);
  }

  return {
    provider,
    input: values.input,
    output: values.output,
    checkpoint: values.checkpoint,
    envFile: values["env-file"],
    model: values.model,
    python: values.python,
    modelCache: values["model-cache"],
    baseUrl: values["base-url"],
    apiKeyEnv: values["api-key-env"],
    keychainService: values["keychain-service"],
    keychainAccount: values["keychain-account"],
    maxTokensField: values["max-tokens-field"],
    reasoningEffort: values["reasoning-effort"],
    timeoutMs: numberValue(values.timeout, 10 * 60 * 1000),
    loadTimeoutMs: numberValue(values["load-timeout"], 30 * 60 * 1000),
    maxRetries: numberValue(values["max-retries"], 3),
    chunkTokens: numberValue(values["chunk-tokens"], 1100),
    contextTokens: numberValue(values["context-tokens"], 180),
    contextWindowTokens: numberValue(values["context-window-tokens"], 8192),
    reservedPromptTokens: numberValue(values["reserved-prompt-tokens"], 900),
    maxOutputTokens: numberValue(values["max-output-tokens"], 2200),
    temperature: numberValue(values.temperature, 0),
    topP: numberValue(values["top-p"], 1),
    resume: Boolean(values.resume),
    overwrite: Boolean(values.overwrite),
    testConnection: Boolean(values["test-connection"]),
    help: Boolean(values.help)
  };
}

function printProgress(progress) {
  const counter =
    Number.isFinite(progress.current) && Number.isFinite(progress.total)
      ? ` (${progress.current}/${progress.total})`
      : "";
  process.stderr.write(`[Translation] ${progress.message}${counter}\n`);
}

function numberValue(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    throw new Error(`Expected a number, received: ${value}`);
  }

  return number;
}

function printHelp() {
  process.stdout.write(`InsightHub TXT translation\n\n`);
  process.stdout.write(`Local Qwen:\n`);
  process.stdout.write(
    `  node scripts/translate-txt.js --provider local --input lecture.txt\n\n`
  );
  process.stdout.write(`OpenAI-compatible API:\n`);
  process.stdout.write(
    `  node scripts/translate-txt.js --provider api --input lecture.txt --base-url https://host/v1 --model MODEL\n\n`
  );
  process.stdout.write(`API connection test:\n`);
  process.stdout.write(
    `  node scripts/translate-txt.js --provider api --test-connection --base-url https://host/v1 --model MODEL\n\n`
  );
  process.stdout.write(
    `API keys are read from ${DEFAULT_API_KEY_ENV}, .env, or macOS Keychain service ${DEFAULT_KEYCHAIN_SERVICE}.\n`
  );
  process.stdout.write(
    `Common options: --output PATH --resume --overwrite --checkpoint PATH --timeout MS --max-retries N\n`
  );
}

main().catch((error) => {
  const code = error && error.code ? error.code : "TRANSLATION_CLI_ERROR";
  process.stderr.write(`[Translation] ${code}: ${error.message || error}\n`);
  process.exitCode = 1;
});
