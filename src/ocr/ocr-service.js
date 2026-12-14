const { spawn } = require("child_process");
const path = require("path");

class OcrService {
  constructor(options = {}) {
    this.pythonPath = options.pythonPath || "python3";
    this.workerPath =
      options.workerPath || path.join(__dirname, "paddleocr_worker.py");
    this.timeoutMs = Number(options.timeoutMs || 45000);
    this.maxRetries = Number(options.maxRetries || 1);
  }

  async recognizeImages(images, progressCallback, signal) {
    const results = [];
    const failureCounts = new Map();

    for (const image of images || []) {
      if (signal && signal.aborted) {
        break;
      }

      console.log(`[OCR] Start image ${image.index + 1}`);

      if (typeof progressCallback === "function") {
        progressCallback({
          image,
          phase: "start"
        });
      }

      let result = null;

      for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
        result = await this.recognizeOne(image, signal);

        if (result.success) {
          break;
        }
      }

      const nextImage = {
        ...image,
        ocrText: result.text || "",
        ocrStatus: result.success ? "completed" : "failed",
        error: result.success ? null : result.error,
        ocr: {
          imageIndex: image.index + 1,
          source: image.resolvedSrc || image.src || image.materializedPath || "",
          text: result.text || "",
          success: result.success,
          error: result.success ? null : result.error,
          confidence: result.confidence ?? null,
          durationMs: result.durationMs ?? null,
          engine: result.engine || "paddleocr-worker"
        }
      };

      if (!result.success) {
        const message = result.error || "Unknown error";
        failureCounts.set(message, (failureCounts.get(message) || 0) + 1);
        console.warn(`[OCR] Failed image ${image.index + 1}: ${message}`);
      } else {
        console.log(
          `[OCR] Success image ${image.index + 1}; text length ${result.text.length}`
        );
      }

      results.push(nextImage);

      if (typeof progressCallback === "function") {
        progressCallback({
          image: nextImage,
          phase: "done"
        });
      }
    }

    return {
      images: results,
      warnings: Array.from(failureCounts.entries()).map(([message, count]) => {
        return `OCR failed for ${count} image${count === 1 ? "" : "s"}: ${message}`;
      })
    };
  }

  recognizeOne(image, signal) {
    if (!image.materializedPath) {
      return Promise.resolve({
        success: false,
        text: "",
        error: "Image was not materialized for OCR."
      });
    }

    return new Promise((resolve) => {
      const startedAt = Date.now();
      const child = spawn(this.pythonPath, [
        this.workerPath,
        "--image",
        image.materializedPath,
        "--index",
        String(image.index + 1)
      ], {
        stdio: ["ignore", "pipe", "pipe"]
      });
      let stdout = "";
      let stderr = "";
      let settled = false;

      const finish = (payload) => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(timeout);
        resolve({
          durationMs: Date.now() - startedAt,
          ...payload
        });
      };

      const timeout = setTimeout(() => {
        child.kill("SIGTERM");
        finish({
          success: false,
          text: "",
          error: "OCR timed out."
        });
      }, this.timeoutMs);

      if (signal) {
        signal.addEventListener(
          "abort",
          () => {
            child.kill("SIGTERM");
            finish({
              success: false,
              text: "",
              error: "OCR cancelled."
            });
          },
          { once: true }
        );
      }

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
      });

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });

      child.on("error", (error) => {
        finish({
          success: false,
          text: "",
          error: error.message || "Failed to start OCR worker."
        });
      });

      child.on("close", (code) => {
        if (settled) {
          return;
        }

        try {
          const parsed = JSON.parse(stdout || "{}");

          finish({
            success: Boolean(parsed.success),
            text: parsed.text || "",
            error: parsed.error || (code === 0 ? null : stderr.trim()),
            confidence: parsed.confidence ?? null,
            engine: parsed.engine || "paddleocr"
          });
        } catch (error) {
          finish({
            success: false,
            text: "",
            error:
              stderr.trim() ||
              error.message ||
              "OCR worker returned invalid JSON."
          });
        }
      });
    });
  }
}

module.exports = {
  OcrService
};
