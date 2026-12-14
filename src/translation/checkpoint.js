const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  TRANSLATION_ERROR_CODES,
  TranslationError,
  serializeTranslationError
} = require("./errors");

const CHECKPOINT_VERSION = 1;

class TranslationCheckpoint {
  constructor(filePath) {
    this.filePath = path.resolve(filePath);
  }

  exists() {
    return fs.existsSync(this.filePath);
  }

  load() {
    if (!this.exists()) {
      return null;
    }

    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      validateCheckpointShape(data);
      return data;
    } catch (error) {
      if (error instanceof TranslationError) {
        throw error;
      }

      throw new TranslationError(
        TRANSLATION_ERROR_CODES.CHECKPOINT_INVALID,
        `Checkpoint cannot be read: ${error.message}`,
        { checkpoint_file: this.filePath }
      );
    }
  }

  create({ sourceFile, sourceFingerprint, provider, model, chunks }) {
    const now = new Date().toISOString();
    const data = {
      version: CHECKPOINT_VERSION,
      source_file: sourceFile || null,
      source_fingerprint: sourceFingerprint,
      provider,
      model,
      total_chunks: chunks.length,
      chunk_hashes: chunks.map((chunk) => chunk.source_hash),
      completed_chunks: 0,
      translated_chunks: [],
      status: "in_progress",
      created_time: now,
      updated_time: now,
      stats: null,
      last_error: null
    };

    this.write(data);
    return data;
  }

  validateForResume(data, expected) {
    const mismatches = [];

    if (data.source_fingerprint !== expected.sourceFingerprint) {
      mismatches.push("source fingerprint");
    }

    if (data.provider !== expected.provider) {
      mismatches.push("provider");
    }

    if (data.model !== expected.model) {
      mismatches.push("model");
    }

    if (data.total_chunks !== expected.chunks.length) {
      mismatches.push("chunk count");
    }

    const expectedHashes = expected.chunks.map((chunk) => chunk.source_hash);

    if (
      !Array.isArray(data.chunk_hashes) ||
      data.chunk_hashes.length !== expectedHashes.length ||
      data.chunk_hashes.some((hash, index) => hash !== expectedHashes[index]) ||
      data.translated_chunks.some(
        (item) =>
          item.index < 0 ||
          item.index >= expectedHashes.length ||
          item.source_hash !== expectedHashes[item.index]
      )
    ) {
      mismatches.push("chunk boundaries");
    }

    const completedIndexes = data.translated_chunks
      .map((item) => item.index)
      .sort((left, right) => left - right);

    if (
      completedIndexes.some((index, position) => index !== position) ||
      new Set(completedIndexes).size !== completedIndexes.length
    ) {
      mismatches.push("completed chunk sequence");
    }

    if (mismatches.length) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.CHECKPOINT_MISMATCH,
        `Checkpoint does not match the current translation: ${mismatches.join(
          ", "
        )}.`,
        { checkpoint_file: this.filePath, mismatches }
      );
    }

    return data;
  }

  saveChunk(data, chunk, result) {
    const translatedChunks = data.translated_chunks.filter(
      (item) => item.index !== chunk.index
    );

    translatedChunks.push({
      index: chunk.index,
      source_hash: chunk.source_hash,
      translated_text: String(result.translated_text || ""),
      provider: String(result.provider || data.provider),
      model: String(result.model || data.model),
      input_tokens: nullableNumber(result.input_tokens),
      output_tokens: nullableNumber(result.output_tokens),
      total_tokens: nullableNumber(result.total_tokens),
      estimated_cost: nullableNumber(result.estimated_cost),
      elapsed_time: nullableNumber(result.elapsed_time),
      api_calls: nullableNumber(
        result.metadata && result.metadata.api_calls
      )
    });
    translatedChunks.sort((left, right) => left.index - right.index);

    const next = {
      ...data,
      completed_chunks: translatedChunks.length,
      translated_chunks: translatedChunks,
      status: "in_progress",
      updated_time: new Date().toISOString(),
      last_error: null
    };

    this.write(next);
    return next;
  }

  markStatus(data, status, values = {}) {
    const next = {
      ...data,
      status,
      updated_time: new Date().toISOString(),
      stats: values.stats || data.stats || null,
      last_error: values.error
        ? serializeTranslationError(values.error)
        : values.clearError
          ? null
          : data.last_error
    };

    this.write(next);
    return next;
  }

  write(data) {
    const directory = path.dirname(this.filePath);
    const temporaryPath = `${this.filePath}.${process.pid}.tmp`;

    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600
    });
    fs.renameSync(temporaryPath, this.filePath);
  }
}

function createSourceFingerprint(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function getDefaultCheckpointPath(sourceFile, sourceFingerprint) {
  const resolved = path.resolve(sourceFile);
  const parsed = path.parse(resolved);

  return path.join(
    parsed.dir,
    ".translation-checkpoints",
    `${parsed.name}.${sourceFingerprint.slice(0, 12)}.json`
  );
}

function validateCheckpointShape(data) {
  if (
    !data ||
    data.version !== CHECKPOINT_VERSION ||
    typeof data.source_fingerprint !== "string" ||
    typeof data.provider !== "string" ||
    typeof data.model !== "string" ||
    !Number.isInteger(data.total_chunks) ||
    !Array.isArray(data.translated_chunks)
  ) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.CHECKPOINT_INVALID,
      "Checkpoint has an unsupported or invalid structure."
    );
  }

  if (
    data.translated_chunks.some(
      (item) =>
        !Number.isInteger(item.index) ||
        typeof item.source_hash !== "string" ||
        typeof item.translated_text !== "string"
    )
  ) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.CHECKPOINT_INVALID,
      "Checkpoint contains an invalid translated chunk."
    );
  }
}

function nullableNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

module.exports = {
  CHECKPOINT_VERSION,
  TranslationCheckpoint,
  createSourceFingerprint,
  getDefaultCheckpointPath,
  validateCheckpointShape
};
