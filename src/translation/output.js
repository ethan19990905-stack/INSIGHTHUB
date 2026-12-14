const fs = require("fs");
const path = require("path");
const {
  TRANSLATION_ERROR_CODES,
  TranslationError
} = require("./errors");

function readUtf8TextFile(filePath) {
  const resolved = path.resolve(filePath);

  if (!fs.existsSync(resolved)) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.SOURCE_NOT_FOUND,
      `Source TXT file does not exist: ${resolved}`
    );
  }

  let buffer;

  try {
    buffer = fs.readFileSync(resolved);
  } catch (error) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.SOURCE_READ_FAILED,
      `Source TXT file cannot be read: ${error.message}`,
      { source_file: resolved }
    );
  }

  let text;

  try {
    text = new TextDecoder("utf-8", { fatal: true })
      .decode(buffer)
      .replace(/^\uFEFF/, "");
  } catch (error) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.SOURCE_ENCODING,
      "Source TXT file is not valid UTF-8.",
      { source_file: resolved }
    );
  }

  if (!text.trim()) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.SOURCE_EMPTY,
      "Source TXT file is empty.",
      { source_file: resolved }
    );
  }

  return {
    path: resolved,
    buffer,
    text
  };
}

function deriveChineseOutputPath(sourceFile) {
  const parsed = path.parse(path.resolve(sourceFile));
  return path.join(parsed.dir, `${parsed.name}_zh${parsed.ext || ".txt"}`);
}

function writeUtf8TextFile(outputPath, text, options = {}) {
  const resolvedOutput = path.resolve(outputPath);
  const resolvedSource = options.sourceFile
    ? path.resolve(options.sourceFile)
    : null;

  if (resolvedSource && resolvedSource === resolvedOutput) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.OUTPUT_WRITE_FAILED,
      "Translation output must not overwrite the source TXT file."
    );
  }

  if (fs.existsSync(resolvedOutput) && !options.overwrite) {
    throw new TranslationError(
      TRANSLATION_ERROR_CODES.OUTPUT_EXISTS,
      `Output file already exists: ${resolvedOutput}`
    );
  }

  const temporaryPath = `${resolvedOutput}.${process.pid}.tmp`;

  try {
    fs.mkdirSync(path.dirname(resolvedOutput), { recursive: true });
    fs.writeFileSync(temporaryPath, String(text || ""), "utf8");
    fs.renameSync(temporaryPath, resolvedOutput);
  } catch (error) {
    try {
      if (fs.existsSync(temporaryPath)) {
        fs.unlinkSync(temporaryPath);
      }
    } catch (_cleanupError) {
      // Preserve the original write error.
    }

    throw new TranslationError(
      TRANSLATION_ERROR_CODES.OUTPUT_WRITE_FAILED,
      `Translation output cannot be written: ${error.message}`,
      { output_file: resolvedOutput }
    );
  }

  return resolvedOutput;
}

module.exports = {
  deriveChineseOutputPath,
  readUtf8TextFile,
  writeUtf8TextFile
};
