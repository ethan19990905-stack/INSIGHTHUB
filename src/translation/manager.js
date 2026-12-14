const fs = require("fs");
const path = require("path");
const {
  buildRecentContext,
  chunkText,
  normalizeChunkOptions,
  removeRepeatedPrefix
} = require("./chunker");
const {
  TranslationCheckpoint,
  createSourceFingerprint,
  getDefaultCheckpointPath
} = require("./checkpoint");
const {
  TRANSLATION_ERROR_CODES,
  TranslationError,
  toTranslationError
} = require("./errors");
const {
  deriveChineseOutputPath,
  readUtf8TextFile,
  writeUtf8TextFile
} = require("./output");
const {
  createUnifiedTranslationRequest,
  sanitizeTranslatedText
} = require("./prompts");
const { aggregateUsage, createTranslationResult } = require("./result");

class TranslationManager {
  constructor({ provider, progressCallback = null, logger = null } = {}) {
    if (!provider || typeof provider.translate !== "function") {
      throw new Error("TranslationManager requires a TranslatorProvider.");
    }

    this.provider = provider;
    this.progressCallback = progressCallback;
    this.logger = logger;
    this.abortController = null;
    this.state = "idle";
    this.lastProgress = null;
  }

  getStatus() {
    return {
      state: this.state,
      progress: this.lastProgress
    };
  }

  cancel() {
    if (this.abortController && !this.abortController.signal.aborted) {
      this.abortController.abort();
      return true;
    }

    return false;
  }

  async release() {
    await this.provider.release();
  }

  async translateFile(sourceFile, options = {}) {
    const source = readUtf8TextFile(sourceFile);
    const outputFile = path.resolve(
      options.output_file || deriveChineseOutputPath(source.path)
    );

    if (source.path === outputFile) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.OUTPUT_WRITE_FAILED,
        "Translation output must not overwrite the source TXT file."
      );
    }

    if (fs.existsSync(outputFile) && !options.overwrite) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.OUTPUT_EXISTS,
        `Output file already exists: ${outputFile}`
      );
    }

    const sourceFingerprint = createSourceFingerprint(source.buffer);
    const result = await this.translateText(source.text, {
      ...options,
      source_file: source.path,
      source_fingerprint: sourceFingerprint,
      checkpoint_file:
        options.checkpoint_file ||
        getDefaultCheckpointPath(source.path, sourceFingerprint)
    });

    this.emitProgress({
      stage: "writing_output",
      message: "正在写入中文 TXT...",
      current: result.chunks,
      total: result.chunks
    });
    const writtenPath = writeUtf8TextFile(outputFile, result.translated_text, {
      sourceFile: source.path,
      overwrite: options.overwrite
    });

    return {
      ...result,
      source_file: source.path,
      output_file: writtenPath
    };
  }

  async translateText(text, options = {}) {
    if (this.abortController) {
      throw new Error("A translation is already running.");
    }

    const sourceText = String(text || "");

    if (!sourceText.trim()) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.SOURCE_EMPTY,
        "Translation source text is empty."
      );
    }

    this.abortController = new AbortController();
    const externalSignal = options.signal || null;
    const externalAbortListener = () => this.abortController?.abort();

    if (externalSignal) {
      if (externalSignal.aborted) {
        this.abortController.abort();
      } else {
        externalSignal.addEventListener("abort", externalAbortListener, {
          once: true
        });
      }
    }

    const signal = this.abortController.signal;
    const startedAt = performance.now();
    const chunkOptions = normalizeChunkOptions(options.chunk_options || {});
    const sourceFingerprint =
      options.source_fingerprint ||
      createSourceFingerprint(Buffer.from(sourceText, "utf8"));
    const sourceFile = options.source_file
      ? path.resolve(options.source_file)
      : null;
    const checkpointPath = path.resolve(
      options.checkpoint_file ||
        getDefaultCheckpointPath(
          sourceFile || path.join(process.cwd(), "memory.txt"),
          sourceFingerprint
        )
    );
    const checkpointStore = new TranslationCheckpoint(checkpointPath);
    let checkpoint = null;
    let providerInfo = null;
    let latestProviderMemory = null;
    let completedNormally = false;

    try {
      this.setState("analyzing");
      this.emitProgress({
        stage: "analyzing_text",
        message: "正在分析文本...",
        current: 0,
        total: null
      });
      const chunks = chunkText(sourceText, chunkOptions);

      if (!chunks.length) {
        throw new TranslationError(
          TRANSLATION_ERROR_CODES.SOURCE_EMPTY,
          "Translation source text does not contain translatable content."
        );
      }

      this.safeLog(
        `[Translation] Source: ${sourceFile ? path.basename(sourceFile) : "in-memory text"}`
      );
      this.safeLog(`[Translation] Provider: ${this.provider.provider}`);
      this.safeLog(`[Translation] Model: ${this.provider.model}`);
      this.safeLog(`[Translation] Characters: ${sourceText.length}`);
      this.safeLog(`[Translation] Chunks: ${chunks.length}`);
      this.emitProgress({
        stage: "text_analyzed",
        message: `共 ${chunks.length} 个 chunks`,
        current: 0,
        total: chunks.length
      });

      if (options.resume && checkpointStore.exists()) {
        checkpoint = checkpointStore.validateForResume(checkpointStore.load(), {
          sourceFingerprint,
          provider: this.provider.provider,
          model: this.provider.model,
          chunks
        });
      } else {
        checkpoint = checkpointStore.create({
          sourceFile,
          sourceFingerprint,
          provider: this.provider.provider,
          model: this.provider.model,
          chunks
        });
      }

      throwIfCancelled(signal);
      this.setState("loading_provider");
      providerInfo = await this.provider.initialize({
        signal,
        onProgress: (progress) => this.emitProgress(progress)
      });
      throwIfCancelled(signal);

      const translatedByIndex = new Map(
        checkpoint.translated_chunks.map((item) => [item.index, item])
      );
      const completedBeforeResume = translatedByIndex.size;

      if (completedBeforeResume) {
        this.emitProgress({
          stage: "resuming",
          message: `正在从 checkpoint 恢复，将从 ${completedBeforeResume + 1} / ${
            chunks.length
          } 继续`,
          current: completedBeforeResume,
          total: chunks.length
        });
      }

      this.setState("translating");

      for (const chunk of chunks) {
        throwIfCancelled(signal);

        if (translatedByIndex.has(chunk.index)) {
          continue;
        }

        const current = chunk.index + 1;
        this.safeLog(
          `[Translation] Chunk ${current}/${chunks.length} started`
        );
        this.emitProgress({
          stage: "translating",
          message: `正在翻译 ${current} / ${chunks.length}`,
          current,
          total: chunks.length
        });
        const context = buildRecentContext(
          chunks,
          chunk.index,
          chunkOptions.context_tokens
        );
        const request = createUnifiedTranslationRequest({
          text: chunk.text,
          context,
          profile: options.prompt_profile || "asr",
          options: options.translation_options || {}
        });
        const providerResult = await this.provider.translate(request, {
          signal,
          onRetry: (retry) => {
            this.emitProgress({
              stage: "retrying",
              message: `请求失败，${retry.delay_ms} ms 后重试（${retry.attempt} / ${retry.max_retries}）`,
              current,
              total: chunks.length,
              metadata: retry
            });
          }
        });
        latestProviderMemory =
          (providerResult.metadata && providerResult.metadata.memory) ||
          latestProviderMemory;
        let translatedText = sanitizeTranslatedText(
          providerResult.translated_text
        );
        const previousTranslation = [chunk.index - 2, chunk.index - 1]
          .filter((index) => translatedByIndex.has(index))
          .map((index) => translatedByIndex.get(index).translated_text)
          .join("\n\n");
        translatedText = removeRepeatedPrefix(
          previousTranslation,
          translatedText
        );

        if (!translatedText) {
          throw new TranslationError(
            TRANSLATION_ERROR_CODES.EMPTY_RESULT,
            `Provider returned no usable translation for chunk ${current}.`
          );
        }

        const normalizedResult = createTranslationResult({
          ...providerResult,
          translated_text: translatedText
        });
        checkpoint = checkpointStore.saveChunk(
          checkpoint,
          chunk,
          normalizedResult
        );
        translatedByIndex.set(
          chunk.index,
          checkpoint.translated_chunks.find((item) => item.index === chunk.index)
        );
        this.safeLog(
          `[Translation] Chunk ${current}/${chunks.length} completed`
        );
        this.emitProgress({
          stage: "chunk_completed",
          message: `已完成 ${current} / ${chunks.length}`,
          current,
          total: chunks.length
        });
      }

      throwIfCancelled(signal);
      this.setState("merging");
      this.emitProgress({
        stage: "merging",
        message: "正在合并译文...",
        current: chunks.length,
        total: chunks.length
      });
      const orderedResults = chunks.map((chunk) => translatedByIndex.get(chunk.index));

      if (orderedResults.some((result) => !result)) {
        throw new TranslationError(
          TRANSLATION_ERROR_CODES.CHECKPOINT_INVALID,
          "Translation finished with missing chunk results."
        );
      }

      const translatedText = mergeChunkTranslations(chunks, orderedResults);
      const usage = aggregateUsage(orderedResults);
      const elapsedTime = (performance.now() - startedAt) / 1000;
      const chunkTimes = orderedResults
        .map((result) => result.elapsed_time)
        .filter((value) => Number.isFinite(value));
      const averageChunkTime = chunkTimes.length
        ? chunkTimes.reduce((sum, value) => sum + value, 0) / chunkTimes.length
        : null;
      const apiCalls =
        this.provider.kind === "api"
          ? orderedResults.reduce(
              (sum, result) => sum + (Number(result.api_calls) || 1),
              0
            )
          : null;
      const stats = {
        characters: sourceText.length,
        chunks: chunks.length,
        elapsed_time: elapsedTime,
        average_chunk_time: averageChunkTime,
        model_load_time:
          providerInfo && Number.isFinite(providerInfo.model_load_time)
            ? providerInfo.model_load_time
            : null,
        api_calls: apiCalls
      };
      checkpoint = checkpointStore.markStatus(checkpoint, "completed", {
        stats,
        clearError: true
      });
      completedNormally = true;
      this.setState("completed");
      this.safeLog("[Translation] Translation completed");
      this.safeLog(`[Translation] Time: ${elapsedTime.toFixed(2)} seconds`);
      this.emitProgress({
        stage: "completed",
        message: "翻译完成",
        current: chunks.length,
        total: chunks.length,
        metadata: stats
      });

      return {
        translated_text: translatedText,
        provider: this.provider.provider,
        model: this.provider.model,
        input_tokens: usage.input_tokens,
        output_tokens: usage.output_tokens,
        total_tokens: usage.total_tokens,
        estimated_cost: usage.estimated_cost,
        elapsed_time: elapsedTime,
        characters: sourceText.length,
        chunks: chunks.length,
        average_chunk_time: averageChunkTime,
        model_load_time: stats.model_load_time,
        api_calls: apiCalls,
        checkpoint_file: checkpointPath,
        resumed_chunks: completedBeforeResume,
        memory:
          latestProviderMemory ||
          (providerInfo && providerInfo.memory) ||
          findLatestMemory(orderedResults) ||
          null,
        status: "completed"
      };
    } catch (error) {
      const normalized = signal.aborted
        ? new TranslationError(
            TRANSLATION_ERROR_CODES.CANCELLED,
            "Translation was cancelled."
          )
        : toTranslationError(error);
      const status =
        normalized.code === TRANSLATION_ERROR_CODES.CANCELLED
          ? "cancelled"
          : "failed";
      this.setState(status);

      if (checkpoint) {
        try {
          checkpointStore.markStatus(checkpoint, status, { error: normalized });
        } catch (_checkpointError) {
          // Preserve the original translation failure.
        }
      }

      this.emitProgress({
        stage: status,
        message: normalized.message,
        current: checkpoint ? checkpoint.completed_chunks : 0,
        total: checkpoint ? checkpoint.total_chunks : null,
        error: {
          code: normalized.code,
          retryable: normalized.retryable
        }
      });
      throw normalized;
    } finally {
      if (options.auto_release !== false) {
        try {
          if (!completedNormally) {
            this.emitProgress({
              stage: "releasing_provider",
              message: "正在释放翻译模型资源..."
            });
          }
          await this.provider.release();
        } catch (_releaseError) {
          // A release failure must not replace the translation result/error.
        }
      }

      if (externalSignal) {
        externalSignal.removeEventListener("abort", externalAbortListener);
      }

      this.abortController = null;
    }
  }

  setState(state) {
    this.state = state;
  }

  emitProgress(progress) {
    this.lastProgress = {
      timestamp: new Date().toISOString(),
      ...progress
    };

    if (typeof this.progressCallback === "function") {
      this.progressCallback(this.lastProgress);
    }
  }

  safeLog(message) {
    if (typeof this.logger === "function") {
      this.logger(String(message));
    }
  }
}

function mergeChunkTranslations(chunks, results) {
  let output = "";

  results.forEach((result, index) => {
    const text = String(result.translated_text || "").trim();

    if (!text) {
      return;
    }

    if (!output) {
      output = text;
      return;
    }

    output += chunks[index].starts_paragraph ? `\n\n${text}` : `\n${text}`;
  });

  return `${output.trim()}\n`;
}

function findLatestMemory(results) {
  for (let index = results.length - 1; index >= 0; index -= 1) {
    const metadata = results[index] && results[index].metadata;

    if (metadata && metadata.memory) {
      return metadata.memory;
    }
  }

  return null;
}

function throwIfCancelled(signal) {
  if (signal.aborted) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.CANCELLED,
      "Translation was cancelled."
    );
  }
}

module.exports = {
  TranslationManager,
  mergeChunkTranslations
};
