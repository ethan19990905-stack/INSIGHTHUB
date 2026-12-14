const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const {
  TRANSLATION_ERROR_CODES,
  TranslationError
} = require("../errors");
const {
  TranslatorProvider,
  validateUnifiedRequest
} = require("./base");

const DEFAULT_LOCAL_MODEL = "Qwen/Qwen3-8B-MLX-4bit";

class LocalQwenTranslationProvider extends TranslatorProvider {
  constructor(options = {}) {
    super({
      provider: options.provider || "local_qwen",
      model: options.model || DEFAULT_LOCAL_MODEL,
      kind: "local"
    });
    this.pythonPath = path.resolve(
      options.pythonPath || path.join(process.cwd(), ".venv-translation", "bin", "python")
    );
    this.workerPath = path.resolve(
      options.workerPath || path.join(__dirname, "..", "local_qwen_worker.py")
    );
    this.cacheDir = path.resolve(options.cacheDir || getDefaultModelCacheDir());
    this.loadTimeoutMs = normalizePositiveInteger(
      options.loadTimeoutMs,
      30 * 60 * 1000
    );
    this.inferenceTimeoutMs = normalizePositiveInteger(
      options.inferenceTimeoutMs,
      15 * 60 * 1000
    );
    this.child = null;
    this.readyInfo = null;
    this.readyPromise = null;
    this.pending = new Map();
    this.nextRequestId = 1;
    this.stdoutBuffer = "";
    this.stderrLines = [];
    this.progressCallback = null;
    this.shuttingDown = false;
  }

  async initialize(runtime = {}) {
    if (this.readyInfo) {
      return this.readyInfo;
    }

    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.validateRuntime();
    this.progressCallback = runtime.onProgress || null;
    emitProgress(this.progressCallback, {
      stage: "loading_model",
      message: "正在加载 Qwen3-8B MLX 4-bit 模型..."
    });

    this.readyPromise = this.startWorker(runtime.signal);

    try {
      return await this.readyPromise;
    } catch (error) {
      this.readyPromise = null;
      throw error;
    }
  }

  async translate(request, runtime = {}) {
    validateUnifiedRequest(request);

    if (!this.readyInfo) {
      await this.initialize(runtime);
    }

    if (this.pending.size > 0) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.LOCAL_BUSY,
        "Local Qwen provider accepts only one serial inference request at a time."
      );
    }

    const response = await this.sendRequest(
      {
        type: "translate",
        messages: request.messages,
        options: request.options || {}
      },
      runtime
    );

    return this.createResult({
      translated_text: response.translated_text,
      input_tokens: response.input_tokens,
      output_tokens: response.output_tokens,
      total_tokens: response.total_tokens,
      estimated_cost: null,
      elapsed_time: response.elapsed_time,
      metadata: {
        finish_reason: response.finish_reason || null,
        peak_memory_gb: nullableNumber(response.peak_memory_gb),
        memory: response.memory || null
      }
    });
  }

  async testConnection(runtime = {}) {
    const info = await this.initialize(runtime);

    return {
      success: true,
      message: "本地模型加载成功",
      provider: this.provider,
      model: this.model,
      model_load_time: info.model_load_time,
      model_cached: info.model_cached,
      memory: info.memory || null
    };
  }

  async release() {
    if (!this.child) {
      this.readyInfo = null;
      this.readyPromise = null;
      return;
    }

    this.shuttingDown = true;
    const child = this.child;
    const closed = new Promise((resolve) => child.once("close", resolve));

    try {
      if (child.stdin && !child.stdin.destroyed) {
        child.stdin.write(`${JSON.stringify({ type: "shutdown" })}\n`);
      }

      await Promise.race([
        closed,
        new Promise((resolve) => {
          const timeout = setTimeout(resolve, 5000);
          timeout.unref?.();
        })
      ]);
    } finally {
      if (child.exitCode === null && !child.killed) {
        child.kill("SIGTERM");
      }

      this.resetWorkerState();
    }
  }

  validateRuntime() {
    if (!fs.existsSync(this.pythonPath)) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.LOCAL_DEPENDENCY_MISSING,
        `Translation Python environment was not found at ${this.pythonPath}. Run scripts/setup-translation-mlx.sh.`
      );
    }

    if (!fs.existsSync(this.workerPath)) {
      throw new TranslationError(
        TRANSLATION_ERROR_CODES.LOCAL_DEPENDENCY_MISSING,
        `Local Qwen worker was not found at ${this.workerPath}.`
      );
    }
  }

  startWorker(signal) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let aborted = false;
      const child = spawn(
        this.pythonPath,
        [
          this.workerPath,
          "--model",
          this.model,
          "--cache-dir",
          this.cacheDir
        ],
        {
          stdio: ["pipe", "pipe", "pipe"],
          env: {
            ...process.env,
            HF_HOME: this.cacheDir,
            HF_HUB_CACHE: path.join(this.cacheDir, "hub"),
            PYTHONUNBUFFERED: "1",
            TOKENIZERS_PARALLELISM: "false"
          }
        }
      );
      this.child = child;

      const loadTimeout = setTimeout(() => {
        const error = new TranslationError(
          TRANSLATION_ERROR_CODES.LOCAL_MODEL_LOAD_FAILED,
          `Local Qwen model did not load within ${this.loadTimeoutMs} ms.`
        );
        rejectReady(error);
        child.kill("SIGTERM");
      }, this.loadTimeoutMs);
      loadTimeout.unref?.();

      const abortListener = () => {
        aborted = true;
        rejectReady(cancelledError());
        child.kill("SIGTERM");
      };

      if (signal) {
        signal.addEventListener("abort", abortListener, { once: true });
      }

      const cleanupReady = () => {
        clearTimeout(loadTimeout);

        if (signal) {
          signal.removeEventListener("abort", abortListener);
        }
      };

      const resolveReady = (info) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanupReady();
        this.readyInfo = {
          provider: this.provider,
          model: this.model,
          model_load_time: nullableNumber(info.model_load_time),
          model_cached: Boolean(info.model_cached),
          memory: info.memory || null
        };
        emitProgress(this.progressCallback, {
          stage: "model_loaded",
          message: "模型加载完成",
          metadata: this.readyInfo
        });
        resolve(this.readyInfo);
      };

      const rejectReady = (error) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanupReady();
        reject(error);
      };

      child.stdout.on("data", (chunk) => {
        this.stdoutBuffer += chunk.toString();
        const lines = this.stdoutBuffer.split(/\r?\n/);
        this.stdoutBuffer = lines.pop() || "";

        for (const line of lines) {
          this.handleWorkerLine(line, resolveReady, rejectReady);
        }
      });

      child.stderr.on("data", (chunk) => {
        const lines = chunk
          .toString()
          .split(/\r?\n/)
          .map((line) => sanitizeWorkerLogLine(line.trim()))
          .filter(Boolean);

        this.stderrLines.push(...lines);
        this.stderrLines = this.stderrLines.slice(-40);

        if (lines.length) {
          emitProgress(this.progressCallback, {
            stage: "model_download_or_load",
            message: lines[lines.length - 1].slice(0, 500)
          });
        }
      });

      child.on("error", (error) => {
        rejectReady(
          new TranslationError(
            TRANSLATION_ERROR_CODES.LOCAL_WORKER_CRASHED,
            `Unable to start local Qwen worker: ${error.message}`
          )
        );
      });

      child.on("close", (code, closeSignal) => {
        const wasShuttingDown = this.shuttingDown;
        const message = this.stderrLines.slice(-8).join("\n");
        const error = aborted
          ? cancelledError()
          : new TranslationError(
              TRANSLATION_ERROR_CODES.LOCAL_WORKER_CRASHED,
              `Local Qwen worker exited unexpectedly (code ${code}, signal ${
                closeSignal || "none"
              }).${message ? ` ${message}` : ""}`
            );

        if (!settled && !wasShuttingDown) {
          rejectReady(error);
        }

        if (!wasShuttingDown) {
          this.rejectPending(error);
        }

        this.resetWorkerState();
      });
    });
  }

  handleWorkerLine(line, resolveReady, rejectReady) {
    if (!line.trim()) {
      return;
    }

    let event;

    try {
      event = JSON.parse(line);
    } catch (_error) {
      this.stderrLines.push(`Invalid worker output: ${line.slice(0, 300)}`);
      this.stderrLines = this.stderrLines.slice(-40);
      return;
    }

    if (event.type === "model_status") {
      emitProgress(this.progressCallback, {
        stage: event.cached ? "loading_model" : "downloading_model",
        message: event.cached
          ? "已找到模型缓存，正在加载..."
          : "未找到模型缓存，正在下载 Qwen3-8B MLX 4-bit...",
        metadata: {
          model_cached: Boolean(event.cached),
          cache_dir: this.cacheDir
        }
      });
      return;
    }

    if (event.type === "ready") {
      resolveReady(event);
      return;
    }

    if (event.type === "fatal") {
      rejectReady(workerErrorFromEvent(event));
      return;
    }

    if (event.type === "result" || event.type === "error") {
      const pending = this.pending.get(event.id);

      if (!pending) {
        return;
      }

      this.pending.delete(event.id);
      pending.cleanup();

      if (event.type === "error") {
        pending.reject(workerErrorFromEvent(event));
      } else {
        pending.resolve(event.result || {});
      }
    }
  }

  sendRequest(payload, runtime) {
    return new Promise((resolve, reject) => {
      if (!this.child || !this.child.stdin || this.child.stdin.destroyed) {
        reject(
          new TranslationError(
            TRANSLATION_ERROR_CODES.LOCAL_WORKER_CRASHED,
            "Local Qwen worker is not running."
          )
        );
        return;
      }

      if (runtime.signal && runtime.signal.aborted) {
        reject(cancelledError());
        return;
      }

      const id = this.nextRequestId;
      this.nextRequestId += 1;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        cleanup();
        reject(
          new TranslationError(
            TRANSLATION_ERROR_CODES.LOCAL_INFERENCE_FAILED,
            `Local Qwen chunk inference timed out after ${this.inferenceTimeoutMs} ms.`
          )
        );
        this.child?.kill("SIGTERM");
      }, this.inferenceTimeoutMs);
      timeout.unref?.();

      const abortListener = () => {
        this.pending.delete(id);
        cleanup();
        reject(cancelledError());
        this.child?.kill("SIGTERM");
      };
      const cleanup = () => {
        clearTimeout(timeout);

        if (runtime.signal) {
          runtime.signal.removeEventListener("abort", abortListener);
        }
      };

      if (runtime.signal) {
        runtime.signal.addEventListener("abort", abortListener, { once: true });
      }

      this.pending.set(id, { resolve, reject, cleanup });
      this.child.stdin.write(`${JSON.stringify({ ...payload, id })}\n`, (error) => {
        if (error && this.pending.has(id)) {
          this.pending.delete(id);
          cleanup();
          reject(
            new TranslationError(
              TRANSLATION_ERROR_CODES.LOCAL_WORKER_CRASHED,
              `Unable to send work to local Qwen worker: ${error.message}`
            )
          );
        }
      });
    });
  }

  rejectPending(error) {
    for (const pending of this.pending.values()) {
      pending.cleanup();
      pending.reject(error);
    }

    this.pending.clear();
  }

  resetWorkerState() {
    this.child = null;
    this.readyInfo = null;
    this.readyPromise = null;
    this.stdoutBuffer = "";
    this.shuttingDown = false;
  }
}

function getDefaultModelCacheDir() {
  return path.join(os.homedir(), "Library", "Caches", "InsightHub", "huggingface");
}

function workerErrorFromEvent(event) {
  const allowedCodes = new Set(Object.values(TRANSLATION_ERROR_CODES));
  const code = allowedCodes.has(event.code)
    ? event.code
    : TRANSLATION_ERROR_CODES.LOCAL_INFERENCE_FAILED;

  return new TranslationError(
    code,
    sanitizeWorkerLogLine(
      String(event.message || "Local Qwen worker failed.")
    ).slice(0, 2000),
    event.details && typeof event.details === "object" ? event.details : null
  );
}

function sanitizeWorkerLogLine(value) {
  return String(value || "")
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+/gi, "Bearer [REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(/https?:\/\/[^\s"']+/gi, (url) => {
      const queryIndex = url.indexOf("?");
      return queryIndex >= 0 ? `${url.slice(0, queryIndex)}?[REDACTED]` : url;
    });
}

function cancelledError() {
  return new TranslationError(
    TRANSLATION_ERROR_CODES.CANCELLED,
    "Translation was cancelled."
  );
}

function emitProgress(callback, progress) {
  if (typeof callback === "function") {
    callback(progress);
  }
}

function normalizePositiveInteger(value, fallback) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function nullableNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

module.exports = {
  DEFAULT_LOCAL_MODEL,
  LocalQwenTranslationProvider,
  getDefaultModelCacheDir,
  sanitizeWorkerLogLine,
  workerErrorFromEvent
};
