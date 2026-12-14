const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  buildRecentContext,
  chunkText,
  estimateTokens,
  removeRepeatedPrefix
} = require("../src/translation/chunker");
const {
  TranslationCheckpoint,
  createSourceFingerprint
} = require("../src/translation/checkpoint");
const {
  TRANSLATION_ERROR_CODES,
  TranslationError
} = require("../src/translation/errors");
const { TranslationManager } = require("../src/translation/manager");
const {
  createUnifiedTranslationRequest,
  sanitizeTranslatedText
} = require("../src/translation/prompts");
const { TranslatorProvider } = require("../src/translation/providers/base");
const {
  getDefaultModelCacheDir
} = require("../src/translation/providers/local-qwen");
const {
  OpenAICompatibleTranslationProvider,
  createHttpError
} = require("../src/translation/providers/openai-compatible");
const {
  deriveChineseOutputPath,
  readUtf8TextFile
} = require("../src/translation/output");
const { redactSecrets } = require("../src/translation/credentials");
const {
  createConfiguredTranslationProvider
} = require("../src/translation/provider-config");
const {
  AnalysisController
} = require("../src/main/analysis-controller");
const { createAnalysisSession } = require("../src/shared/schemas");

class FakeProvider extends TranslatorProvider {
  constructor(options = {}) {
    super({ provider: options.provider || "fake", model: "fake-model", kind: "local" });
    this.calls = [];
    this.failOnCall = options.failOnCall || null;
    this.responses = options.responses || null;
    this.released = false;
  }

  async initialize() {
    return {
      provider: this.provider,
      model: this.model,
      model_load_time: 0.01,
      memory: null
    };
  }

  async translate(request, runtime = {}) {
    if (runtime.signal && runtime.signal.aborted) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.CANCELLED,
        "Translation was cancelled."
      );
    }

    const callIndex = this.calls.length;
    this.calls.push(request);

    if (this.failOnCall === callIndex + 1) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.LOCAL_INFERENCE_FAILED,
        "Synthetic inference failure."
      );
    }

    const translatedText = this.responses
      ? this.responses[callIndex]
      : `第 ${callIndex + 1} 块的完整中文译文，保留全部原意：${request.text.slice(
          0,
          30
        )}`;

    return this.createResult({
      translated_text: translatedText,
      input_tokens: 10,
      output_tokens: 8,
      total_tokens: 18,
      estimated_cost: null,
      elapsed_time: 0.02
    });
  }

  async release() {
    this.released = true;
  }
}

function testTokenAwareChunking() {
  const firstParagraph = Array.from(
    { length: 30 },
    (_, index) => `Sentence ${index + 1} remains complete.`
  ).join(" ");
  const secondParagraph =
    "Diffusion tensor imaging provides information about white matter tract integrity.";
  const text = `${firstParagraph}\n\n${secondParagraph}`;
  const chunks = chunkText(text, { max_chunk_tokens: 70 });

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.estimated_tokens <= 70));
  assert.strictEqual(chunks.map((chunk) => chunk.text).join(" ").includes("Sent ence"), false);
  assert.ok(estimateTokens(text) > chunks[0].estimated_tokens);
  assert.ok(chunks.some((chunk) => chunk.text.includes("Diffusion tensor imaging")));
}

function testBoundedRecentContext() {
  const chunks = chunkText(
    `${"alpha beta gamma ".repeat(30)}\n\n${"delta epsilon ".repeat(30)}`,
    { max_chunk_tokens: 64 }
  );
  const context = buildRecentContext(chunks, chunks.length - 1, 12);

  assert.ok(estimateTokens(context) <= 12);
  assert.ok(context.length > 0);
}

function testUnifiedPromptAndSanitization() {
  const request = createUnifiedTranslationRequest({
    context: "The patient underwent surgery.",
    text: "He subsequently recovered."
  });

  assert.strictEqual(request.messages.length, 2);
  assert.ok(request.messages[0].content.includes("不总结"));
  assert.ok(request.messages[1].content.includes("不要翻译"));
  assert.ok(request.messages[1].content.includes("He subsequently recovered."));
  const genericTraumaRequest = createUnifiedTranslationRequest({
    text: "Peripheral nerve regeneration after traumatic injury."
  });
  const brainTraumaRequest = createUnifiedTranslationRequest({
    text: "The patient had a traumatic brain injury."
  });
  assert.strictEqual(
    genericTraumaRequest.messages[0].content.includes("traumatic brain injury："),
    false
  );
  assert.ok(
    brainTraumaRequest.messages[0].content.includes("traumatic brain injury：创伤性脑损伤")
  );
  assert.strictEqual(
    sanitizeTranslatedText("<think>hidden reasoning</think>\n译文：他随后康复了。"),
    "他随后康复了。"
  );
}

function testRepeatedContextRemoval() {
  const previous = "这是上一段已经完成的中文翻译内容。";
  const current = "这是上一段已经完成的中文翻译内容。这里才是新一段内容。";

  assert.strictEqual(removeRepeatedPrefix(previous, current), "这里才是新一段内容。");
}

async function testCheckpointResume() {
  await withTemporaryDirectory(async (directory) => {
    const checkpointFile = path.join(directory, "resume.json");
    const source = makeMultiChunkSource();
    const firstProvider = new FakeProvider({ failOnCall: 2 });
    const firstManager = new TranslationManager({ provider: firstProvider });

    await assert.rejects(
      firstManager.translateText(source, {
        checkpoint_file: checkpointFile,
        chunk_options: { max_chunk_tokens: 64 },
        auto_release: true
      }),
      (error) => error.code === TRANSLATION_ERROR_CODES.LOCAL_INFERENCE_FAILED
    );

    const failedCheckpoint = JSON.parse(fs.readFileSync(checkpointFile, "utf8"));
    assert.strictEqual(failedCheckpoint.completed_chunks, 1);
    assert.strictEqual(failedCheckpoint.status, "failed");
    assert.strictEqual(JSON.stringify(failedCheckpoint).includes("apiKey"), false);

    const secondProvider = new FakeProvider();
    const secondManager = new TranslationManager({ provider: secondProvider });
    const result = await secondManager.translateText(source, {
      checkpoint_file: checkpointFile,
      chunk_options: { max_chunk_tokens: 64 },
      resume: true,
      auto_release: true
    });

    assert.strictEqual(result.status, "completed");
    assert.strictEqual(result.resumed_chunks, 1);
    assert.strictEqual(secondProvider.calls.length, result.chunks - 1);
    assert.ok(result.translated_text.includes("第 1 块的完整中文译文"));
    assert.strictEqual(secondProvider.released, true);
  });
}

async function testManagerPassesContextAndDeduplicates() {
  await withTemporaryDirectory(async (directory) => {
    const repeated = "这是上一段已经完成的中文翻译内容。";
    const provider = new FakeProvider({
      responses: [repeated, `${repeated}这里才是新一段的中文翻译内容。`]
    });
    const manager = new TranslationManager({ provider });
    const source = `${"First paragraph remains meaningful. ".repeat(4)}\n\n${
      "Second paragraph refers to the patient. ".repeat(4)
    }`;
    const result = await manager.translateText(source, {
      checkpoint_file: path.join(directory, "context.json"),
      chunk_options: { max_chunk_tokens: 64, context_tokens: 20 }
    });

    assert.strictEqual(result.chunks, 2);
    assert.ok(provider.calls[1].context.length > 0);
    assert.strictEqual(countOccurrences(result.translated_text, repeated), 1);
    assert.ok(result.translated_text.includes("这里才是新一段"));
  });
}

async function testCancellationCreatesResumableCheckpoint() {
  await withTemporaryDirectory(async (directory) => {
    const checkpointFile = path.join(directory, "cancel.json");
    const provider = new FakeProvider();
    let manager;
    manager = new TranslationManager({
      provider,
      progressCallback: (progress) => {
        if (progress.stage === "translating") {
          manager.cancel();
        }
      }
    });

    await assert.rejects(
      manager.translateText(makeMultiChunkSource(), {
        checkpoint_file: checkpointFile,
        chunk_options: { max_chunk_tokens: 64 }
      }),
      (error) => error.code === TRANSLATION_ERROR_CODES.CANCELLED
    );

    const checkpoint = JSON.parse(fs.readFileSync(checkpointFile, "utf8"));
    assert.strictEqual(checkpoint.status, "cancelled");
    assert.strictEqual(provider.released, true);
  });
}

async function testUtf8FileOutputPreservesSource() {
  await withTemporaryDirectory(async (directory) => {
    const sourceFile = path.join(directory, "lecture.txt");
    const sourceText = "The patient recovered after surgery.";
    fs.writeFileSync(sourceFile, sourceText, "utf8");
    const provider = new FakeProvider({ responses: ["患者术后康复。"] });
    const manager = new TranslationManager({ provider });
    const result = await manager.translateFile(sourceFile);

    assert.strictEqual(result.output_file, deriveChineseOutputPath(sourceFile));
    assert.strictEqual(fs.readFileSync(sourceFile, "utf8"), sourceText);
    assert.strictEqual(fs.readFileSync(result.output_file, "utf8"), "患者术后康复。\n");
    assert.strictEqual(readUtf8TextFile(result.output_file).text, "患者术后康复。\n");
  });
}

async function testInputFileErrors() {
  await withTemporaryDirectory(async (directory) => {
    const emptyFile = path.join(directory, "empty.txt");
    const invalidFile = path.join(directory, "invalid.txt");
    fs.writeFileSync(emptyFile, "   \n", "utf8");
    fs.writeFileSync(invalidFile, Buffer.from([0xff, 0xfe, 0xfd]));

    assert.throws(
      () => readUtf8TextFile(path.join(directory, "missing.txt")),
      (error) => error.code === TRANSLATION_ERROR_CODES.SOURCE_NOT_FOUND
    );
    assert.throws(
      () => readUtf8TextFile(emptyFile),
      (error) => error.code === TRANSLATION_ERROR_CODES.SOURCE_EMPTY
    );
    assert.throws(
      () => readUtf8TextFile(invalidFile),
      (error) => error.code === TRANSLATION_ERROR_CODES.SOURCE_ENCODING
    );
  });
}

async function testApiRetryAndUsage() {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;

    if (calls === 1) {
      return mockResponse(500, {
        error: { message: "temporary server error" }
      });
    }

    return mockResponse(200, {
      choices: [
        {
          message: { content: "患者随后康复。" },
          finish_reason: "stop"
        }
      ],
      usage: {
        prompt_tokens: 21,
        completion_tokens: 8,
        total_tokens: 29
      }
    });
  };
  const provider = new OpenAICompatibleTranslationProvider({
    baseUrl: "https://translation.example/v1",
    apiKey: "unit-test-secret-value",
    model: "test-model",
    maxRetries: 1,
    fetchImpl,
    sleepImpl: async () => {},
    randomImpl: () => 0.5
  });
  const result = await provider.translate(
    createUnifiedTranslationRequest({ text: "The patient subsequently recovered." })
  );

  assert.strictEqual(calls, 2);
  assert.strictEqual(result.translated_text, "患者随后康复。");
  assert.strictEqual(result.input_tokens, 21);
  assert.strictEqual(result.total_tokens, 29);
  assert.strictEqual(result.metadata.api_calls, 2);
}

async function testApiConnectionAndErrors() {
  const provider = new OpenAICompatibleTranslationProvider({
    baseUrl: "https://translation.example/v1/",
    apiKey: "unit-test-secret-value",
    model: "test-model",
    maxRetries: 0,
    fetchImpl: async () =>
      mockResponse(200, {
        choices: [{ message: { content: "OK" } }]
      })
  });
  const result = await provider.testConnection();

  assert.strictEqual(result.success, true);
  assert.strictEqual(result.message, "连接成功");

  const authError = createHttpError(
    401,
    { error: { message: "invalid unit-test-secret-value" } },
    "",
    "unit-test-secret-value"
  );
  assert.strictEqual(authError.code, TRANSLATION_ERROR_CODES.API_AUTH_FAILED);
  assert.strictEqual(authError.message.includes("unit-test-secret-value"), false);
  assert.strictEqual(
    createHttpError(404, { error: { message: "model not found" } }, "", "key")
      .code,
    TRANSLATION_ERROR_CODES.API_MODEL_NOT_FOUND
  );
  assert.strictEqual(
    createHttpError(429, { error: { message: "rate limit" } }, "", "key")
      .code,
    TRANSLATION_ERROR_CODES.API_RATE_LIMITED
  );
  assert.strictEqual(
    createHttpError(429, { error: { message: "insufficient quota" } }, "", "key")
      .code,
    TRANSLATION_ERROR_CODES.API_QUOTA_EXCEEDED
  );
}

async function testApiTimeoutNetworkAndNonRetryableAuth() {
  const timeoutProvider = new OpenAICompatibleTranslationProvider({
    baseUrl: "https://translation.example/v1",
    apiKey: "unit-test-secret-value",
    model: "test-model",
    timeoutMs: 5,
    maxRetries: 0,
    fetchImpl: (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
          { once: true }
        );
      })
  });
  await assert.rejects(
    timeoutProvider.translate(
      createUnifiedTranslationRequest({ text: "Timeout test." })
    ),
    (error) => error.code === TRANSLATION_ERROR_CODES.API_TIMEOUT
  );

  const networkProvider = new OpenAICompatibleTranslationProvider({
    baseUrl: "https://translation.example/v1",
    apiKey: "unit-test-secret-value",
    model: "test-model",
    maxRetries: 0,
    fetchImpl: async () => {
      throw new Error("DNS lookup failed");
    }
  });
  await assert.rejects(
    networkProvider.translate(
      createUnifiedTranslationRequest({ text: "Network test." })
    ),
    (error) => error.code === TRANSLATION_ERROR_CODES.API_CONNECTION_FAILED
  );

  let authCalls = 0;
  const authProvider = new OpenAICompatibleTranslationProvider({
    baseUrl: "https://translation.example/v1",
    apiKey: "unit-test-secret-value",
    model: "test-model",
    maxRetries: 3,
    sleepImpl: async () => {},
    fetchImpl: async () => {
      authCalls += 1;
      return mockResponse(401, {
        error: { message: "invalid unit-test-secret-value" }
      });
    }
  });
  await assert.rejects(
    authProvider.translate(
      createUnifiedTranslationRequest({ text: "Authentication test." })
    ),
    (error) =>
      error.code === TRANSLATION_ERROR_CODES.API_AUTH_FAILED &&
      !error.message.includes("unit-test-secret-value")
  );
  assert.strictEqual(authCalls, 1);
}

async function testMissingLocalRuntimeIsClear() {
  const { LocalQwenTranslationProvider } = require("../src/translation/providers/local-qwen");
  const provider = new LocalQwenTranslationProvider({
    pythonPath: path.join(os.tmpdir(), "missing-insighthub-python")
  });

  await assert.rejects(
    provider.initialize(),
    (error) => error.code === TRANSLATION_ERROR_CODES.LOCAL_DEPENDENCY_MISSING
  );
}

function testCredentialRedactionAndModelCache() {
  const key = "unit-test-super-secret-value";
  assert.strictEqual(redactSecrets(`Authorization: Bearer ${key}`, [key]), "Authorization: Bearer [REDACTED]");
  assert.strictEqual(getDefaultModelCacheDir().startsWith(process.cwd()), false);
  assert.ok(getDefaultModelCacheDir().includes("Library/Caches/InsightHub"));
}

function testCheckpointFingerprintValidation() {
  const source = Buffer.from("source", "utf8");
  assert.strictEqual(createSourceFingerprint(source).length, 64);
  assert.strictEqual(typeof TranslationCheckpoint, "function");
}

function testConfiguredProviderFactory() {
  const local = createConfiguredTranslationProvider({
    translationProvider: "local_qwen"
  });
  assert.strictEqual(local.provider, "local_qwen");
  assert.strictEqual(local.model, "Qwen/Qwen3-8B-MLX-4bit");

  const api = createConfiguredTranslationProvider({
    translationProvider: "openai_compatible",
    translationApiProvider: "deepseek",
    translationApiBaseUrl: "https://translation.example/v1",
    translationApiKey: "unit-test-key",
    translationApiModel: "translation-model",
    translationRequestTimeoutMs: 45000,
    translationMaxRetries: 2
  });
  assert.strictEqual(api.provider, "deepseek");
  assert.strictEqual(api.model, "translation-model");
  assert.strictEqual(api.baseUrl, "https://translation.example/v1");
  assert.strictEqual(api.timeoutMs, 45000);
  assert.strictEqual(api.maxRetries, 2);

  const legacyApi = createConfiguredTranslationProvider({
    translationProvider: "openai_compatible",
    translationApiBaseUrl: "https://legacy.example/v1",
    translationApiKey: "legacy-key",
    translationApiModel: "legacy-model"
  });
  assert.strictEqual(legacyApi.provider, "custom");
}

async function testAnalysisTranslationIntegration() {
  await withTemporaryDirectory(async (directory) => {
    const provider = new FakeProvider({ responses: ["这是完整的中文转录文本。"] });
    const controller = Object.create(AnalysisController.prototype);
    controller.currentSession = createAnalysisSession("bilibili");
    controller.currentSession.videos = [];
    controller.abortController = new AbortController();
    controller.translationCheckpointRoot = directory;
    controller.translationProviderFactory = () => provider;
    controller.sendUpdate = () => {};
    controller.cancelRequest = null;
    const video = {
      id: "video-1",
      transcriptionText: "The patient recovered after surgery."
    };

    const unchanged = await controller.translateCompletedVideo(video, {
      translationEnabled: false
    });
    assert.strictEqual(unchanged, video);
    assert.strictEqual(provider.calls.length, 0);
    assert.strictEqual(
      controller.currentSession.progress.steps.translation.state,
      "skipped"
    );

    const translated = await controller.translateCompletedVideo(video, {
      translationEnabled: true,
      translationMaxOutputTokens: 2200
    });
    assert.strictEqual(translated.transcriptionText, video.transcriptionText);
    assert.strictEqual(translated.translation.status, "completed");
    assert.strictEqual(translated.translation.text, "这是完整的中文转录文本。\n");
    assert.strictEqual(translated.translation.provider, "fake");
    assert.strictEqual(
      controller.currentSession.progress.steps.video.state,
      "pending"
    );
    assert.strictEqual(
      controller.currentSession.progress.steps.translation.state,
      "completed"
    );
    assert.strictEqual(provider.released, true);
    assert.ok(fs.readdirSync(directory).some((name) => name.endsWith(".json")));
  });
}

async function testAnalysisTranslationFailurePreservesEnglish() {
  await withTemporaryDirectory(async (directory) => {
    const provider = new FakeProvider({ failOnCall: 1 });
    const controller = Object.create(AnalysisController.prototype);
    controller.currentSession = createAnalysisSession("bilibili");
    controller.abortController = new AbortController();
    controller.translationCheckpointRoot = directory;
    controller.translationProviderFactory = () => provider;
    controller.sendUpdate = () => {};
    controller.cancelRequest = null;
    const video = {
      id: "video-1",
      transcriptionText: "English transcript remains available."
    };

    const result = await controller.translateCompletedVideo(video, {
      translationEnabled: true
    });
    assert.strictEqual(result.transcriptionText, video.transcriptionText);
    assert.strictEqual(result.translation.status, "failed");
    assert.strictEqual(
      controller.currentSession.progress.steps.translation.state,
      "warning"
    );
    assert.ok(result.translation.error.includes("Synthetic inference failure"));
    assert.ok(controller.currentSession.warnings.some((warning) => {
      return warning.includes("Transcript translation failed");
    }));
  });
}

function makeMultiChunkSource() {
  return Array.from({ length: 8 }, (_, paragraph) =>
    Array.from(
      { length: 8 },
      (_, sentence) =>
        `Paragraph ${paragraph + 1} sentence ${sentence + 1} preserves every important clinical detail.`
    ).join(" ")
  ).join("\n\n");
}

function mockResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body)
  };
}

function countOccurrences(text, value) {
  return text.split(value).length - 1;
}

async function withTemporaryDirectory(callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "insighthub-translation-"));

  try {
    await callback(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

async function main() {
  testTokenAwareChunking();
  testBoundedRecentContext();
  testUnifiedPromptAndSanitization();
  testRepeatedContextRemoval();
  testCredentialRedactionAndModelCache();
  testCheckpointFingerprintValidation();
  testConfiguredProviderFactory();
  await testCheckpointResume();
  await testManagerPassesContextAndDeduplicates();
  await testCancellationCreatesResumableCheckpoint();
  await testUtf8FileOutputPreservesSource();
  await testInputFileErrors();
  await testApiRetryAndUsage();
  await testApiConnectionAndErrors();
  await testApiTimeoutNetworkAndNonRetryableAuth();
  await testMissingLocalRuntimeIsClear();
  await testAnalysisTranslationIntegration();
  await testAnalysisTranslationFailurePreservesEnglish();
  console.log("All translation tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
