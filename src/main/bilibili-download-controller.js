const fs = require("fs");
const os = require("os");
const path = require("path");
const { BrowserAgent } = require("./browser-agent");
const {
  createBilibiliMediaSnapshotScript,
  normalizeBilibiliMediaCandidates
} = require("../extraction/bilibili-media-parser");
const { InsightHubError } = require("../shared/errors");

class BilibiliDownloadController {
  constructor({ getBrowserWebContents, sendUpdate, catCatchBridge = null }) {
    this.browserAgent = new BrowserAgent(getBrowserWebContents);
    this.sendUpdate = sendUpdate;
    this.catCatchBridge = catCatchBridge;
    this.candidates = [];
    this.abortController = null;
    this.running = false;
    this.scanning = false;
    this.state = createDownloadState();
  }

  getState() {
    return cloneSerializable(this.state);
  }

  async scan() {
    if (this.running || this.scanning) {
      throw new InsightHubError(
        "BILIBILI_DOWNLOAD_RUNNING",
        "媒体下载正在进行，完成或取消后才能重新扫描。"
      );
    }

    this.state = {
      ...createDownloadState(),
      status: "scanning",
      message: "正在检测当前 Bilibili 页面的媒体资源……"
    };
    this.scanning = true;
    this.emit();

    try {
      const initialSnapshot = await this.browserAgent.execute(
        createBilibiliMediaSnapshotScript()
      );
      const source = normalizeSource(initialSnapshot);

      if (!isBilibiliUrl(source.url)) {
        throw new InsightHubError(
          "UNSUPPORTED_BILIBILI_PAGE",
          "当前页面不是可识别的 Bilibili 视频页面。"
        );
      }

      await this.browserAgent.execute(`
        (() => {
          for (const video of Array.from(document.querySelectorAll("video"))) {
            video.muted = true;
            video.play && video.play().catch(() => {});
          }
          return true;
        })();
      `);
      await this.browserAgent.waitForDom(1200);

      const snapshot = await this.browserAgent.execute(
        createBilibiliMediaSnapshotScript()
      );
      const catCatchCandidates = this.catCatchBridge
        ? this.catCatchBridge.getCandidatesForPage(source.url)
        : [];
      const normalized = normalizeBilibiliMediaCandidates(
        [
          ...((initialSnapshot && initialSnapshot.candidates) || []),
          ...((snapshot && snapshot.candidates) || [])
        ],
        catCatchCandidates
      );
      const candidates = await this.browserAgent.probeBilibiliMediaCandidates(
        normalized
      );

      this.candidates = candidates.filter((candidate) =>
        ["video", "audio", "muxed"].includes(candidate.kind)
      );
      const videoCandidates = this.candidates.filter((candidate) =>
        ["video", "muxed"].includes(candidate.kind)
      );
      const audioCandidates = this.candidates.filter(
        (candidate) => candidate.kind === "audio"
      );
      this.state = {
        ...createDownloadState(),
        status: videoCandidates.length > 0 ? "ready" : "empty",
        source,
        videoCandidates: createPublicCandidates(videoCandidates),
        audioCandidates: createPublicCandidates(audioCandidates),
        message: videoCandidates.length > 0
          ? `已找到 ${videoCandidates.length} 条视频资源和 ${audioCandidates.length} 条音频资源。`
          : "未发现可下载的视频资源，请先播放视频后重新扫描。"
      };
      this.emit();
      return this.getState();
    } catch (error) {
      this.candidates = [];
      this.state = {
        ...createDownloadState(),
        status: "failed",
        message: "媒体资源扫描失败。",
        error: error.message || String(error)
      };
      this.emit();
      throw error;
    } finally {
      this.scanning = false;
    }
  }

  async download(payload = {}) {
    if (this.running) {
      throw new InsightHubError(
        "BILIBILI_DOWNLOAD_RUNNING",
        "已有媒体下载任务正在进行。"
      );
    }

    const currentPageUrl = this.browserAgent.webContents.getURL();

    if (
      !this.state.source.url ||
      normalizePageUrl(currentPageUrl) !== normalizePageUrl(this.state.source.url)
    ) {
      throw new InsightHubError(
        "BILIBILI_PAGE_CHANGED",
        "当前页面已变化，请重新扫描媒体资源。"
      );
    }

    const selection = resolveDownloadSelection(this.candidates, payload);
    const savePath = String(payload.savePath || "");

    if (!savePath || !path.isAbsolute(savePath)) {
      throw new InsightHubError(
        "MEDIA_SAVE_PATH_REQUIRED",
        "请选择合并视频的本地保存位置。"
      );
    }

    this.running = true;
    this.abortController = new AbortController();
    this.state = {
      ...this.state,
      status: "downloading",
      selectedVideoId: selection.candidate.id,
      selectedAudioId: selection.companionAudio
        ? selection.companionAudio.id
        : "",
      savePath,
      retainedPath: "",
      message: selection.companionAudio
        ? "正在并行下载视频轨和音频轨……"
        : "正在下载音视频资源……",
      error: null
    };
    this.emit();

    let cleanupPath = "";

    try {
      const materialized = await this.browserAgent.materializeBilibiliSelection(
        selection,
        {
          signal: this.abortController.signal,
          onProgress: (progress) => this.handleMaterializationProgress(progress)
        }
      );
      cleanupPath = materialized.cleanupPath || "";

      if (!materialized.success) {
        if (materialized.method === "cancelled") {
          throw new InsightHubError(
            "CANCELLED",
            "媒体下载已取消。"
          );
        }

        throw new InsightHubError(
          "BILIBILI_MEDIA_PREPARE_FAILED",
          materialized.error || "媒体下载或合并失败。"
        );
      }

      this.state = {
        ...this.state,
        status: "saving",
        message: "正在保存合并后的视频……"
      };
      this.emit();
      await fs.promises.copyFile(materialized.filePath, savePath);
      this.state = {
        ...this.state,
        status: "completed",
        retainedPath: savePath,
        message: `视频与音频已合并并保存至：${savePath}`,
        error: null
      };
      this.emit();
      return this.getState();
    } catch (error) {
      const cancelled =
        (this.abortController && this.abortController.signal.aborted) ||
        error.code === "CANCELLED";
      this.state = {
        ...this.state,
        status: cancelled ? "cancelled" : "failed",
        message: cancelled ? "媒体下载已取消。" : "媒体下载或合并失败。",
        error: cancelled ? null : error.message || String(error)
      };
      this.emit();

      if (!cancelled) {
        throw error;
      }

      return this.getState();
    } finally {
      this.running = false;
      this.abortController = null;
      cleanupBilibiliTempPath(cleanupPath);
    }
  }

  cancel() {
    if (
      !this.running ||
      !this.abortController ||
      !["downloading", "merging"].includes(this.state.status)
    ) {
      return false;
    }

    this.abortController.abort();
    return true;
  }

  handleMaterializationProgress(progress = {}) {
    const messages = {
      downloading: "正在并行下载视频轨和音频轨……",
      video_downloaded: "视频轨已下载，正在等待音频轨……",
      audio_downloaded: "音频轨已下载，正在等待视频轨……",
      merging: "视频轨和音频轨下载完成，正在无损合并……",
      muxed_downloading: "正在下载音视频资源……"
    };

    if (!messages[progress.stage]) {
      return;
    }

    this.state = {
      ...this.state,
      status: progress.stage === "merging" ? "merging" : "downloading",
      message: messages[progress.stage]
    };
    this.emit();
  }

  emit() {
    if (typeof this.sendUpdate === "function") {
      this.sendUpdate(this.getState());
    }
  }
}

function createDownloadState() {
  return {
    status: "idle",
    source: {
      url: "",
      title: ""
    },
    videoCandidates: [],
    audioCandidates: [],
    selectedVideoId: "",
    selectedAudioId: "",
    savePath: "",
    retainedPath: "",
    message: "扫描当前页面后选择视频轨和音频轨。",
    error: null
  };
}

function resolveDownloadSelection(candidates = [], payload = {}) {
  const videoCandidate = candidates.find((candidate) =>
    candidate.id === String(payload.videoCandidateId || "") &&
    ["video", "muxed"].includes(candidate.kind)
  );

  if (!videoCandidate) {
    throw new InsightHubError(
      "BILIBILI_VIDEO_TRACK_REQUIRED",
      "请选择一条视频轨。"
    );
  }

  if (videoCandidate.kind === "muxed") {
    return {
      candidate: videoCandidate,
      companionAudio: null
    };
  }

  const audioCandidate = candidates.find((candidate) =>
    candidate.id === String(payload.audioCandidateId || "") &&
    candidate.kind === "audio"
  );

  if (!audioCandidate) {
    throw new InsightHubError(
      "BILIBILI_AUDIO_TRACK_REQUIRED",
      "请选择一条要与视频合并的音频轨。"
    );
  }

  if (!isMp4CompatibleAudioCandidate(audioCandidate)) {
    throw new InsightHubError(
      "BILIBILI_AUDIO_TRACK_UNSUPPORTED",
      "当前版本仅支持将 AAC/M4A 音轨无损合并到 MP4。"
    );
  }

  return {
    candidate: videoCandidate,
    companionAudio: audioCandidate
  };
}

function createPublicCandidates(candidates = []) {
  return candidates.map((candidate) => ({
    id: candidate.id,
    kind: candidate.kind,
    qualityId: candidate.qualityId,
    width: candidate.width,
    height: candidate.height,
    bandwidth: candidate.bandwidth,
    codecs: candidate.codecs,
    mimeType: candidate.mimeType,
    ext: candidate.ext,
    frameRate: candidate.frameRate,
    size: candidate.size,
    sizeEstimated: Boolean(candidate.sizeEstimated),
    sizeProbeFailed: Boolean(candidate.sizeProbeFailed),
    durationMs: candidate.durationMs,
    source: candidate.source,
    mp4Compatible: candidate.kind !== "audio" ||
      isMp4CompatibleAudioCandidate(candidate)
  }));
}

function isMp4CompatibleAudioCandidate(candidate = {}) {
  const codec = String(candidate.codecs || "").toLowerCase();
  const mimeType = String(candidate.mimeType || "").toLowerCase();
  const ext = String(candidate.ext || "").toLowerCase();

  if (/flac|opus|vorbis/.test(codec) || /flac|opus|webm/.test(mimeType)) {
    return false;
  }

  if (/mp4a|aac|ac-3|ec-3/.test(codec)) {
    return true;
  }

  return mimeType.includes("mp4") ||
    ["m4a", "m4s", "mp4", "aac"].includes(ext);
}

function normalizeSource(snapshot = {}) {
  return {
    url: String(snapshot.url || ""),
    title: String(snapshot.title || "Bilibili 视频").trim() || "Bilibili 视频"
  };
}

function isBilibiliUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return /(^|\.)bilibili\.com$|(^|\.)b23\.tv$/.test(hostname);
  } catch {
    return false;
  }
}

function normalizePageUrl(value) {
  try {
    const url = new URL(value);
    url.hash = "";
    return url.toString();
  } catch {
    return String(value || "");
  }
}

function cleanupBilibiliTempPath(value) {
  if (!isSafeBilibiliTempPath(value)) {
    return;
  }

  try {
    fs.rmSync(value, { recursive: true, force: true });
  } catch (error) {
    console.warn("[Bilibili Download] Failed to clean temporary files:", error.message);
  }
}

function isSafeBilibiliTempPath(value) {
  if (!value || !path.isAbsolute(value)) {
    return false;
  }

  const resolved = path.resolve(value);
  const tempRoot = path.resolve(os.tmpdir());

  return path.dirname(resolved) === tempRoot &&
    path.basename(resolved).startsWith("insighthub-bilibili-");
}

function cloneSerializable(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = {
  BilibiliDownloadController,
  createPublicCandidates,
  isMp4CompatibleAudioCandidate,
  isSafeBilibiliTempPath,
  resolveDownloadSelection
};
