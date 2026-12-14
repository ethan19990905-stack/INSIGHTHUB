const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const {
  createBundledPathEnv,
  getAppResourcePath,
  getBundledExecutable
} = require("../shared/app-paths");
const {
  normalizeTranscription,
  parseWhisperProgressLine
} = require("./whisper-mlx-service");

class SenseVoiceService {
  constructor(settings = {}) {
    this.settings = settings;
    this.pythonPath =
      settings.senseVoicePythonPath ||
      getAppResourcePath(".venv-sensevoice", "bin", "python");
    const bundledSenseVoiceModelPath = getBundledModelPath(
      "models",
      "modelscope",
      "models",
      "iic--SenseVoiceSmall",
      "snapshots",
      "master"
    );
    this.modelPath =
      settings.senseVoiceModelPath &&
      settings.senseVoiceModelPath !== "iic/SenseVoiceSmall"
        ? settings.senseVoiceModelPath
        : bundledSenseVoiceModelPath || "iic/SenseVoiceSmall";
    this.vadModelPath =
      getBundledModelPath(
        "models",
        "modelscope",
        "models",
        "iic--speech_fsmn_vad_zh-cn-16k-common-pytorch",
        "snapshots",
        "master"
      ) || "fsmn-vad";
    this.language = settings.senseVoiceLanguage || "";
    this.device = settings.senseVoiceDevice || "cpu";
    this.timeoutMs = Number(settings.senseVoiceTimeoutMs || 10 * 60 * 1000);
    this.maxRetries = Number(settings.senseVoiceMaxRetries ?? 1);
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
            message: `Retrying SenseVoice transcription (${attempt + 1} / ${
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
      if (!fs.existsSync(this.pythonPath)) {
        reject(
          new Error(
            `SenseVoice Python was not found at ${this.pythonPath}. Run scripts/setup-sensevoice.sh, then save that path in InsightHub.`
          )
        );
        return;
      }

      const args = [
        path.join(__dirname, "sensevoice_worker.py"),
        "--audio",
        filePath,
        "--model",
        this.modelPath,
        "--vad-model",
        this.vadModelPath,
        "--device",
        this.device
      ];

      if (this.language) {
        args.push("--language", this.language);
      }

      const bundledBinDir = getAppResourcePath("vendor", "bin");
      const bundledFfmpeg = getBundledExecutable("vendor", "bin", "ffmpeg");
      const child = spawn(this.pythonPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          HF_HOME: getAppResourcePath("models", "huggingface"),
          HF_HUB_CACHE: getAppResourcePath("models", "huggingface", "hub"),
          INSIGHTHUB_FFMPEG_PATH: bundledFfmpeg || process.env.INSIGHTHUB_FFMPEG_PATH || "",
          MODELSCOPE_CACHE: getAppResourcePath("models", "modelscope"),
          PATH: createBundledPathEnv([
            bundledBinDir,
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
        rejectOnce(new Error("SenseVoice transcription timed out."));
      }, this.timeoutMs);

      const abortListener = () => {
        child.kill("SIGTERM");
        rejectOnce(new Error("SenseVoice transcription was cancelled."));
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
            `Unable to start SenseVoice worker at ${this.pythonPath}: ${error.message}`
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
              `SenseVoice worker failed with exit code ${code}: ${stderr.trim() || stdout.trim()}`
            )
          );
          return;
        }

        try {
          resolveOnce(normalizeTranscription(JSON.parse(stdout)));
        } catch (error) {
          rejectOnce(
            new Error(
              `SenseVoice worker returned invalid JSON: ${error.message}. ${stderr.trim()}`
            )
          );
        }
      });
    });
  }
}

function getBundledModelPath(...segments) {
  const modelPath = getAppResourcePath(...segments);
  return fs.existsSync(modelPath) ? modelPath : "";
}

function emitProgress(progressCallback, progress) {
  if (typeof progressCallback !== "function") {
    return;
  }

  progressCallback(progress);
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(resolve, ms);

    if (signal) {
      const abortListener = () => {
        clearTimeout(timeout);
        reject(new Error("SenseVoice retry was cancelled."));
      };
      signal.addEventListener("abort", abortListener, { once: true });
    }
  });
}

module.exports = {
  SenseVoiceService
};
