const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const {
  createBundledPathEnv,
  getAppResourcePath
} = require("../shared/app-paths");

class WhisperMlxService {
  constructor(settings = {}) {
    this.settings = settings;
    this.pythonPath =
      settings.whisperPythonPath ||
      getAppResourcePath(".venv-whisper", "bin", "python");
    const bundledWhisperModelPath = getBundledWhisperModelPath();
    this.modelPath =
      settings.whisperModelPath &&
      settings.whisperModelPath !== "mlx-community/whisper-medium-mlx"
        ? settings.whisperModelPath
        : bundledWhisperModelPath || "mlx-community/whisper-medium-mlx";
    this.language = settings.whisperLanguage || "";
    this.timeoutMs = Number(settings.whisperTimeoutMs || 10 * 60 * 1000);
    this.maxRetries = Number(settings.whisperMaxRetries ?? 1);
  }

  async transcribe(video, signal, progressCallback = null) {
    if (!video.localPath) {
      throw new Error("Video file is not available for transcription.");
    }

    let lastError = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        if (attempt > 0) {
          emitProgress(progressCallback, {
            stage: "retrying",
            message: `Retrying Whisper MLX transcription (${attempt + 1} / ${
              this.maxRetries + 1
            })`,
            current: 0,
            total: 1
          });
        }

        return await this.runWorker(video.localPath, signal, progressCallback);
      } catch (error) {
        lastError = error;

        if (signal && signal.aborted) {
          throw error;
        }

        if (attempt >= this.maxRetries) {
          break;
        }

        await delay(Math.min(1000 * 2 ** attempt, 5000), signal);
      }
    }

    throw lastError;
  }

  runWorker(filePath, signal, progressCallback = null) {
    return new Promise((resolve, reject) => {
      const args = [
        path.join(__dirname, "whisper_mlx_worker.py"),
        "--audio",
        filePath,
        "--model",
        this.modelPath
      ];

      if (this.language) {
        args.push("--language", this.language);
      }

      const child = spawn(this.pythonPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          HF_HOME: getAppResourcePath("models", "huggingface"),
          HF_HUB_CACHE: getAppResourcePath("models", "huggingface", "hub"),
          PATH: createBundledPathEnv([
            getAppResourcePath("vendor", "bin"),
            path.dirname(this.pythonPath)
          ]),
          PYTHONUNBUFFERED: "1"
        }
      });
      let stdout = "";
      let stderr = "";
      let stderrLineBuffer = "";
      let finished = false;

      const timeout = setTimeout(() => {
        child.kill("SIGTERM");
        rejectOnce(new Error("Whisper MLX transcription timed out."));
      }, this.timeoutMs);

      const abortListener = () => {
        child.kill("SIGTERM");
        rejectOnce(new Error("Whisper MLX transcription was cancelled."));
      };

      function rejectOnce(error) {
        if (finished) {
          return;
        }

        finished = true;
        clearTimeout(timeout);

        if (signal) {
          signal.removeEventListener("abort", abortListener);
        }

        reject(error);
      }

      function resolveOnce(value) {
        if (finished) {
          return;
        }

        finished = true;
        clearTimeout(timeout);

        if (signal) {
          signal.removeEventListener("abort", abortListener);
        }

        resolve(value);
      }

      if (signal) {
        signal.addEventListener("abort", abortListener, { once: true });
      }

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk) => {
        const data = chunk.toString();
        stderrLineBuffer += data;

        const lines = stderrLineBuffer.split(/\r?\n/);
        stderrLineBuffer = lines.pop() || "";

        for (const line of lines) {
          const progress = parseWhisperProgressLine(line);

          if (progress) {
            emitProgress(progressCallback, progress);
          } else if (line.trim()) {
            stderr += `${line}\n`;
          }
        }
      });
      child.on("error", (error) => {
        rejectOnce(
          new Error(
            `Unable to start Whisper MLX worker at ${this.pythonPath}: ${error.message}`
          )
        );
      });
      child.on("close", (code) => {
        if (finished) {
          return;
        }

        if (stderrLineBuffer.trim()) {
          const progress = parseWhisperProgressLine(stderrLineBuffer);

          if (progress) {
            emitProgress(progressCallback, progress);
          } else {
            stderr += stderrLineBuffer;
          }
        }

        if (code !== 0) {
          rejectOnce(
            new Error(
              `Whisper MLX worker failed with exit code ${code}: ${stderr.trim() || stdout.trim()}`
            )
          );
          return;
        }

        try {
          resolveOnce(normalizeTranscription(JSON.parse(stdout)));
        } catch (error) {
          rejectOnce(
            new Error(
              `Whisper MLX worker returned invalid JSON: ${error.message}. ${stderr.trim()}`
            )
          );
        }
      });
    });
  }
}

function getBundledWhisperModelPath() {
  const snapshotsDir = getAppResourcePath(
    "models",
    "huggingface",
    "hub",
    "models--mlx-community--whisper-medium-mlx",
    "snapshots"
  );

  if (!fs.existsSync(snapshotsDir)) {
    return "";
  }

  const snapshots = fs
    .readdirSync(snapshotsDir, {
      withFileTypes: true
    })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(snapshotsDir, entry.name))
    .sort();

  return snapshots[0] || "";
}

function parseWhisperProgressLine(line) {
  const prefix = "INSIGHTHUB_PROGRESS ";
  const text = String(line || "").trim();

  if (!text.startsWith(prefix)) {
    return null;
  }

  try {
    return normalizeProgress(JSON.parse(text.slice(prefix.length)));
  } catch (_error) {
    return null;
  }
}

function normalizeProgress(value) {
  const data = value && typeof value === "object" ? value : {};
  const current = normalizeProgressNumber(data.current);
  const total = normalizeProgressNumber(data.total);

  return {
    stage: typeof data.stage === "string" ? data.stage : "transcribing",
    message:
      typeof data.message === "string" && data.message.trim()
        ? data.message.trim()
        : "Transcribing video audio",
    current,
    total,
    unit: typeof data.unit === "string" ? data.unit : ""
  };
}

function normalizeProgressNumber(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return null;
  }

  return Math.max(0, number);
}

function emitProgress(progressCallback, progress) {
  if (typeof progressCallback !== "function") {
    return;
  }

  progressCallback(progress);
}

function normalizeTranscription(value) {
  const data = value && typeof value === "object" ? value : {};
  const segments = Array.isArray(data.segments)
    ? data.segments.map((segment, index) => ({
        id: segment.id ?? index,
        start: Number(segment.start || 0),
        end: Number(segment.end || 0),
        text: String(segment.text || "").trim()
      }))
    : [];

  return {
    text: String(data.text || "").trim(),
    language: data.language || "",
    segments,
    duration: data.duration || null
  };
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(resolve, ms);

    if (signal) {
      const abortListener = () => {
        clearTimeout(timeout);
        reject(new Error("Whisper MLX retry was cancelled."));
      };
      signal.addEventListener("abort", abortListener, { once: true });
    }
  });
}

module.exports = {
  WhisperMlxService,
  normalizeTranscription,
  parseWhisperProgressLine
};
