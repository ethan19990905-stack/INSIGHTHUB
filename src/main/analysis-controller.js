const { BrowserAgent } = require("./browser-agent");
const { app } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { SettingsStore } = require("./settings-store");
const { SessionStore } = require("./session-store");
const {
  ANALYSIS_STATES,
  BROWSER_AGENT_LIMITS,
  COMMENT_COLLECTION_SPEED_PROFILES,
  STEP_LABELS,
  STEP_STATES
} = require("../shared/constants");
const { ERROR_CODES, InsightHubError, serializeError } = require("../shared/errors");
const { cloneSerializable, createAnalysisSession } = require("../shared/schemas");
const {
  createAuthorExtractionScript
} = require("../extraction/xiaohongshu-note-parser");
const {
  createCarouselSnapshotScript,
  normalizeCarouselImage
} = require("../extraction/image-collector");
const {
  createVideoSnapshotScript,
  normalizeVideoSnapshot
} = require("../extraction/video-collector");
const {
  createBilibiliMediaSnapshotScript,
  normalizeBilibiliMediaCandidates
} = require("../extraction/bilibili-media-parser");
const {
  createVisibleCommentScanScript,
  normalizeComments,
  shouldStopCommentLoop
} = require("../extraction/comment-collector");
const {
  deduplicateComments,
  deduplicateImages
} = require("../extraction/deduplicator");
const { buildEvidence } = require("../extraction/evidence-builder");
const { ImageRecognitionService } = require("../ai/image-recognition-service");
const { SenseVoiceService } = require("../video/sensevoice-service");
const { WhisperMlxService } = require("../video/whisper-mlx-service");
const {
  createManualAiText,
  generateReport
} = require("../ai/report-generator");
const { getAppResourcePath } = require("../shared/app-paths");
const { TranslationManager } = require("../translation/manager");
const {
  createSourceFingerprint
} = require("../translation/checkpoint");
const {
  createConfiguredTranslationProvider
} = require("../translation/provider-config");

class AnalysisController {
  constructor({
    getBrowserWebContents,
    sendUpdate,
    catCatchBridge = null,
    translationProviderFactory = createConfiguredTranslationProvider,
    translationCheckpointRoot = null
  }) {
    cleanupStaleAudioCacheDirectories();
    this.browserAgent = new BrowserAgent(getBrowserWebContents);
    this.sendUpdate = sendUpdate;
    this.catCatchBridge = catCatchBridge;
    this.settingsStore = new SettingsStore();
    this.sessionStore = new SessionStore();
    this.currentSession = null;
    this.abortController = null;
    this.cancelRequest = null;
    this.commentStopRequested = false;
    this.pendingMediaSelection = null;
    this.mediaRefreshRunning = false;
    this.bilibiliMediaCandidates = [];
    this.audioCache = null;
    this.running = false;
    this.translationProviderFactory = translationProviderFactory;
    this.translationCheckpointRoot = translationCheckpointRoot;
  }

  getCurrentSession() {
    return this.currentSession ? cloneSerializable(this.currentSession) : null;
  }

  resetCurrentSession() {
    if (this.running) {
      throw new InsightHubError(
        "ANALYSIS_ALREADY_RUNNING",
        "An analysis is already running."
      );
    }

    this.cleanupCurrentSessionMaterial();
    this.releaseAudioCache("analysis-reset");
    this.currentSession = null;
    this.abortController = null;
    this.cancelRequest = null;
    this.commentStopRequested = false;
    this.bilibiliMediaCandidates = [];

    if (typeof this.sendUpdate === "function") {
      this.sendUpdate(null);
    }

    return null;
  }

  async start(options = {}) {
    if (this.running) {
      throw new InsightHubError(
        "ANALYSIS_ALREADY_RUNNING",
        "An analysis is already running."
      );
    }

    this.running = true;
    this.abortController = new AbortController();
    this.cancelRequest = null;
    this.commentStopRequested = false;
    this.pendingMediaSelection = null;
    this.bilibiliMediaCandidates = [];
    const platform = normalizeAnalysisPlatform(options.platform);
    this.currentSession = createAnalysisSession(platform);
    this.currentSession.progress.startedAt = new Date().toISOString();
    this.log("Analysis", "Analysis started", { platform });
    this.emit();

    try {
      const settings = this.settingsStore.readWithSecret().ai;

      if (platform === "bilibili") {
        this.skipNonBilibiliSteps();
        await this.runPipelineStep("audio", () =>
          this.runCurrentPlatformAudioStep()
        );

        if (this.hasReusableAudioCache()) {
          await this.runPipelineStep("video", () =>
            this.runVideoStep(settings)
          );
        } else {
          this.skipSpeechRecognition("No cached audio available");
        }
        await this.runEvidenceStep();
        await this.runPipelineStep("ai", () => this.runAiAndReportStep());
      } else {
        await this.runPipelineStep("author", () => this.runAuthorStep());

        if (settings.videoTranscriptionEnabled) {
          await this.runPipelineStep("audio", () =>
            this.runCurrentPlatformAudioStep()
          );

          if (this.hasReusableAudioCache()) {
            await this.runPipelineStep("video", () => this.runVideoStep(settings));
          } else {
            this.skipSpeechRecognition("No cached audio available");
          }
        } else {
          this.skipVideoTranscription();
        }

        if (settings.imageRecognitionEnabled) {
          await this.runPipelineStep("images", () => this.runImageStep());
          await this.runPipelineStep("ocr", () => this.runImageRecognitionStep(settings));
        } else {
          this.skipImageRecognition();
        }

        if (settings.commentCollectionEnabled !== false) {
          await this.runPipelineStep("comments", () => this.runCommentStep(settings));
        } else {
          this.skipCommentCollection();
        }

        await this.runEvidenceStep();
        await this.runPipelineStep("ai", () => this.runAiAndReportStep());
      }

      this.currentSession.progress.status = this.hasPartialResult()
        ? ANALYSIS_STATES.PARTIAL
        : ANALYSIS_STATES.COMPLETED;
      this.currentSession.progress.currentStep = "";
      this.currentSession.progress.finishedAt = new Date().toISOString();
      this.log("Analysis", "Analysis completed");
      this.sessionStore.save(this.currentSession);
      this.emit();

      return cloneSerializable(this.currentSession);
    } catch (error) {
      if (error.code === ERROR_CODES.CANCELLED) {
        this.currentSession.progress.status = ANALYSIS_STATES.CANCELLED;
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.markStep(this.currentSession.progress.currentStep, STEP_STATES.CANCELLED, "Cancelled");
        this.log("Analysis", "Analysis cancelled");
      } else {
        this.currentSession.progress.status = ANALYSIS_STATES.FAILED;
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.currentSession.errors.push(serializeError(error));
        this.log("Analysis", `Analysis failed: ${error.message}`);
      }

      this.sessionStore.save(this.currentSession);
      this.emit();

      throw error;
    } finally {
      this.pendingMediaSelection = null;
      this.bilibiliMediaCandidates = [];
      this.running = false;
      this.abortController = null;
      this.cancelRequest = null;
    }
  }

  cancel() {
    if (this.abortController) {
      this.cancelRequest = {
        scope: "analysis",
        step: this.currentSession && this.currentSession.progress
          ? this.currentSession.progress.currentStep
          : ""
      };
      this.abortController.abort();
      this.log("Analysis", "Cancellation requested");
      this.emit();
    }
  }

  cancelStep(step) {
    const stepName = String(step || "");
    const currentStep =
      this.currentSession &&
      this.currentSession.progress &&
      this.currentSession.progress.currentStep;
    const stepState =
      this.currentSession &&
      this.currentSession.progress &&
      this.currentSession.progress.steps &&
      this.currentSession.progress.steps[stepName]
        ? this.currentSession.progress.steps[stepName].state
        : "";

    if (
      !this.running ||
      !this.abortController ||
      !stepName ||
      currentStep !== stepName ||
      stepState !== STEP_STATES.RUNNING
    ) {
      return false;
    }

    this.cancelRequest = {
      scope: "step",
      step: stepName
    };
    this.markStep(stepName, STEP_STATES.RUNNING, "Cancelling...");
    this.abortController.abort();
    this.log("Analysis", `Step cancellation requested: ${stepName}`);
    this.emit();

    return true;
  }

  async stopCommentCollection() {
    if (
      this.running &&
      this.currentSession &&
      this.currentSession.progress.currentStep === "comments"
    ) {
      this.commentStopRequested = true;
      this.markStep(
        "comments",
        STEP_STATES.RUNNING,
        "Stopping after current batch",
        (this.currentSession.comments || []).length,
        null
      );
      this.log("Comments", "Manual stop requested");
      this.emit();
    }
  }

  async makeUpSkippedStep(step) {
    const stepName = String(step || "");

    if (this.running) {
      throw new InsightHubError(
        "ANALYSIS_ALREADY_RUNNING",
        "An analysis is already running."
      );
    }

    if (!this.currentSession) {
      throw new InsightHubError(
        "NO_ANALYSIS_SESSION",
        "No analysis session is available."
      );
    }

    const supportedSteps = new Set([
      "author",
      "audio",
      "video",
      "images",
      "ocr",
      "comments",
      "ai"
    ]);

    if (!supportedSteps.has(stepName)) {
      throw new InsightHubError(
        "STEP_RERUN_UNSUPPORTED",
        "This step cannot be rerun."
      );
    }

    this.running = true;
    this.abortController = new AbortController();
    this.cancelRequest = null;
    this.commentStopRequested = false;
    this.currentSession.progress.finishedAt = null;
    this.setState(ANALYSIS_STATES.PREPARING_EVIDENCE, stepName);
    this.markStep(stepName, STEP_STATES.RUNNING, "Running");
    this.clearMakeUpArtifacts(stepName);
    this.log("Analysis", `Rerunning step: ${stepName}`);
    this.emit();

    try {
      const settings = this.settingsStore.readWithSecret().ai;

      if (stepName === "author") {
        await this.runAuthorStep();
        await this.refreshEvidenceAndReport();
      } else if (stepName === "audio") {
        this.releaseAudioCache("audio-redownload");
        await this.runCurrentPlatformAudioStep();
        await this.refreshEvidenceAndManualReport();
      } else if (stepName === "video") {
        this.requireReusableAudioCache();
        await this.runVideoStep(settings);
        await this.refreshEvidenceAndReport();
      } else if (stepName === "images" || stepName === "ocr") {
        if (this.hasReusableImageText()) {
          this.markStep("images", STEP_STATES.COMPLETED, "Existing images reused");
          this.markStep("ocr", STEP_STATES.COMPLETED, "Existing image text reused");
          this.emit();
        } else {
          await this.runImageStep();
          await this.runImageRecognitionStep(settings);
        }
        await this.refreshEvidenceAndReport();
      } else if (stepName === "comments") {
        await this.runCommentStep(settings);
        await this.refreshEvidenceAndReport();
      } else if (stepName === "ai") {
        await this.runAiAndReportStep({
          forceFinalAiAnalysis: true,
          refreshManualText: false
        });
      } else {
        throw new InsightHubError(
          "STEP_RERUN_UNSUPPORTED",
          "This step cannot be rerun."
        );
      }

      this.currentSession.progress.status = this.hasPartialResult()
        ? ANALYSIS_STATES.PARTIAL
        : ANALYSIS_STATES.COMPLETED;
      this.currentSession.progress.currentStep = "";
      this.currentSession.progress.finishedAt = new Date().toISOString();
      this.log("Analysis", `Step rerun completed: ${stepName}`);
      this.sessionStore.save(this.currentSession);
      this.emit();

      return cloneSerializable(this.currentSession);
    } catch (error) {
      const cancelledStep = this.getStepCancellationStep(error);
      const stepCancelled = Boolean(cancelledStep);

      if (stepCancelled) {
        this.markStep(cancelledStep, STEP_STATES.CANCELLED, "Cancelled");
        this.currentSession.progress.status = this.hasPartialResult()
          ? ANALYSIS_STATES.PARTIAL
          : ANALYSIS_STATES.COMPLETED;
        this.currentSession.progress.currentStep = "";
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.log("Analysis", `Rerun step cancelled: ${cancelledStep}`);
        this.cancelRequest = null;
      } else if (error.code === ERROR_CODES.CANCELLED) {
        this.currentSession.progress.status = ANALYSIS_STATES.CANCELLED;
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.markStep(this.currentSession.progress.currentStep, STEP_STATES.CANCELLED, "Cancelled");
        this.log("Analysis", "Rerun cancelled");
      } else {
        this.currentSession.progress.status = ANALYSIS_STATES.FAILED;
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.currentSession.errors.push(serializeError(error));
        this.markStep(stepName, STEP_STATES.FAILED, error.message || "Failed");
        this.log("Analysis", `Rerun failed: ${error.message}`);
      }

      this.sessionStore.save(this.currentSession);
      this.emit();

      if (stepCancelled) {
        return cloneSerializable(this.currentSession);
      }

      throw error;
    } finally {
      this.running = false;
      this.abortController = null;
      this.cancelRequest = null;
    }
  }

  async runStep(step, options = {}) {
    const stepName = String(step || "");

    if (this.running) {
      throw new InsightHubError(
        "ANALYSIS_ALREADY_RUNNING",
        "An analysis is already running."
      );
    }

    const supportedSteps = new Set([
      "author",
      "audio",
      "video",
      "images",
      "ocr",
      "comments",
      "ai"
    ]);

    if (!supportedSteps.has(stepName)) {
      throw new InsightHubError(
        "STEP_RUN_UNSUPPORTED",
        "This step cannot be run manually."
      );
    }

    if (!this.currentSession) {
      this.currentSession = createAnalysisSession(
        normalizeAnalysisPlatform(options.platform)
      );
      this.currentSession.progress.startedAt = new Date().toISOString();
    }

    if (stepName === "ocr" && !(this.currentSession.images || []).length) {
      throw new InsightHubError(
        "STEP_RUN_PREREQUISITE_MISSING",
        "Run Images before OCR."
      );
    }

    if (stepName === "video") {
      this.requireReusableAudioCache();
    }

    if (
      stepName === "ai" &&
      !["video", "comments", "ocr"].some((name) => this.hasFinishedStep(name))
    ) {
      throw new InsightHubError(
        "STEP_RUN_PREREQUISITE_MISSING",
        "Run Video, Comments, or OCR before AI analysis."
      );
    }

    this.running = true;
    this.abortController = new AbortController();
    this.cancelRequest = null;
    this.commentStopRequested = false;
    this.currentSession.progress.finishedAt = null;
    this.clearManualRunArtifacts(stepName);
    this.markStep(stepName, STEP_STATES.RUNNING, "Running");
    this.log("Analysis", `Running manual step: ${stepName}`);
    this.emit();

    try {
      const settings = this.settingsStore.readWithSecret().ai;

      if (stepName === "author") {
        await this.runAuthorStep();
        await this.refreshEvidenceAndManualReport();
      } else if (stepName === "audio") {
        this.releaseAudioCache("audio-redownload");
        await this.runCurrentPlatformAudioStep();
        await this.refreshEvidenceAndManualReport();
      } else if (stepName === "video") {
        await this.runVideoStep(settings);
        await this.refreshEvidenceAndManualReport();
      } else if (stepName === "images") {
        await this.runImageStep();
        await this.refreshEvidenceAndManualReport();
      } else if (stepName === "ocr") {
        await this.runImageRecognitionStep(settings);
        await this.refreshEvidenceAndManualReport();
      } else if (stepName === "comments") {
        await this.runCommentStep(settings);
        await this.refreshEvidenceAndManualReport();
      } else if (stepName === "ai") {
        await this.runEvidenceStep();
        await this.runAiAndReportStep({
          forceFinalAiAnalysis: true
        });
      }

      this.currentSession.progress.status = this.hasPartialResult()
        ? ANALYSIS_STATES.PARTIAL
        : ANALYSIS_STATES.COMPLETED;
      this.currentSession.progress.currentStep = "";
      this.currentSession.progress.finishedAt = new Date().toISOString();
      this.log("Analysis", `Manual step completed: ${stepName}`);
      this.sessionStore.save(this.currentSession);
      this.emit();

      return cloneSerializable(this.currentSession);
    } catch (error) {
      const cancelledStep = this.getStepCancellationStep(error);
      const stepCancelled = Boolean(cancelledStep);

      if (stepCancelled) {
        this.markStep(cancelledStep, STEP_STATES.CANCELLED, "Cancelled");
        this.currentSession.progress.status = this.hasPartialResult()
          ? ANALYSIS_STATES.PARTIAL
          : ANALYSIS_STATES.COMPLETED;
        this.currentSession.progress.currentStep = "";
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.log("Analysis", `Manual step cancelled: ${cancelledStep}`);
        this.cancelRequest = null;
      } else if (error.code === ERROR_CODES.CANCELLED) {
        this.currentSession.progress.status = ANALYSIS_STATES.CANCELLED;
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.markStep(this.currentSession.progress.currentStep, STEP_STATES.CANCELLED, "Cancelled");
        this.log("Analysis", "Manual step cancelled");
      } else {
        this.currentSession.progress.status = ANALYSIS_STATES.FAILED;
        this.currentSession.progress.finishedAt = new Date().toISOString();
        this.currentSession.errors.push(serializeError(error));
        this.markStep(stepName, STEP_STATES.FAILED, error.message || "Failed");
        this.log("Analysis", `Manual step failed: ${error.message}`);
      }

      this.sessionStore.save(this.currentSession);
      this.emit();

      if (stepCancelled) {
        return cloneSerializable(this.currentSession);
      }

      throw error;
    } finally {
      this.running = false;
      this.abortController = null;
      this.cancelRequest = null;
    }
  }

  checkCancelled() {
    if (this.abortController && this.abortController.signal.aborted) {
      throw this.createCancellationError();
    }
  }

  async runCurrentPlatformVideoStep(settings) {
    return this.runVideoStep(settings);
  }

  async runCurrentPlatformAudioStep() {
    if (
      this.currentSession &&
      this.currentSession.source &&
      this.currentSession.source.platform === "bilibili"
    ) {
      return this.runBilibiliAudioStep();
    }

    return this.runAudioStep();
  }

  isCancellationRequested() {
    return Boolean(this.abortController && this.abortController.signal.aborted);
  }

  createCancellationError() {
    const request = this.cancelRequest || {
      scope: "analysis",
      step: this.currentSession && this.currentSession.progress
        ? this.currentSession.progress.currentStep
        : ""
    };

    return new InsightHubError(
      ERROR_CODES.CANCELLED,
      request.scope === "step"
        ? `${STEP_LABELS[request.step] || request.step} step was cancelled.`
        : "Analysis was cancelled.",
      request
    );
  }

  isStepCancellation(error, stepName) {
    return this.getStepCancellationStep(error) === stepName;
  }

  getStepCancellationStep(error) {
    if (
      !error ||
      error.code !== ERROR_CODES.CANCELLED ||
      !this.cancelRequest ||
      this.cancelRequest.scope !== "step"
    ) {
      return "";
    }

    return this.cancelRequest.step || "";
  }

  async runPipelineStep(stepName, task) {
    try {
      await task();
      return true;
    } catch (error) {
      const cancelledStep = this.getStepCancellationStep(error);
      const cancelledWithinVideo =
        stepName === "video" && cancelledStep === "translation";

      if (cancelledStep !== stepName && !cancelledWithinVideo) {
        throw error;
      }

      this.markStep(cancelledStep, STEP_STATES.CANCELLED, "Cancelled");
      this.log("Analysis", `Step cancelled: ${cancelledStep}`);
      this.abortController = new AbortController();
      this.cancelRequest = null;
      this.commentStopRequested = false;
      this.emit();

      return false;
    }
  }

  async runAuthorStep() {
    this.setState(ANALYSIS_STATES.EXTRACTING_AUTHOR, "author");
    this.markStep("author", STEP_STATES.RUNNING, "Reading author content");
    this.log("Author", "Extracting author/title/body");

    const source = await this.browserAgent.execute(createAuthorExtractionScript());
    this.checkCancelled();

    this.currentSession.source = {
      platform: "xiaohongshu",
      url: source.url || "",
      title: source.title || "",
      author: source.author || "",
      authorText: source.authorText || ""
    };
    this.addWarnings(source.warnings);

    const hasRequired = Boolean(source.title || source.authorText);
    this.markStep(
      "author",
      hasRequired ? STEP_STATES.COMPLETED : STEP_STATES.WARNING,
      hasRequired ? "Completed" : "Completed with missing fields"
    );
    this.emit();
  }

  async runImageStep() {
    this.setState(ANALYSIS_STATES.COLLECTING_IMAGES, "images");
    this.markStep("images", STEP_STATES.RUNNING, "Starting carousel traversal");
    this.log("Images", "Collecting author images from main carousel");

    const snapshotScript = createCarouselSnapshotScript();
    const startedAt = Date.now();
    const seenSignatures = new Set();
    const images = [];
    let total = null;
    let retries = 0;
    let snapshot = null;
    let viewerOpened = false;

    const opened = await this.browserAgent.openImageViewer(snapshotScript);
    viewerOpened = Boolean(opened.viewerOpened);

    if (!opened.opened) {
      this.addWarnings([
        `Image viewer could not be opened: ${opened.reason}`
      ]);
    } else {
      this.log("Images", "Image viewer opened", {
        reason: opened.reason,
        rootFound: opened.snapshot && opened.snapshot.rootFound,
        imageFound: opened.snapshot && opened.snapshot.imageFound,
        viewerOpened,
        rootSelector:
          opened.snapshot &&
          opened.snapshot.debug &&
          opened.snapshot.debug.rootSelector
      });
    }

    while (images.length < BROWSER_AGENT_LIMITS.maxImages) {
      this.checkCancelled();

      if (Date.now() - startedAt > BROWSER_AGENT_LIMITS.maxImageTraversalMs) {
        this.addWarnings(["Image carousel traversal reached timeout."]);
        break;
      }

      snapshot =
        snapshot || opened.snapshot || (await this.browserAgent.execute(snapshotScript));
      this.log("Images", "Carousel candidate", {
        index: images.length + 1,
        rootFound: snapshot.rootFound,
        imageFound: snapshot.imageFound,
        sourceType: snapshot.sourceType,
        width: snapshot.width,
        height: snapshot.height,
        currentSrc: snapshot.src,
        counter: snapshot.counter,
        carouselMembership: snapshot.rootFound,
        visible: snapshot.debug && snapshot.debug.visible,
        duplicate: seenSignatures.has(snapshot.signature)
      });

      if (!snapshot.rootFound || !snapshot.imageFound) {
        this.addWarnings(["Main note carousel image was not found."]);
        break;
      }

      if (!snapshot.renderSettled) {
        snapshot = await this.browserAgent.waitForSnapshotLoad(
          snapshotScript,
          snapshot.signature,
          {
            timeoutMs: 6000
          }
        ) || snapshot;
      }

      total = snapshot.counter && snapshot.counter.total
        ? snapshot.counter.total
        : total;

      if (!seenSignatures.has(snapshot.signature)) {
        seenSignatures.add(snapshot.signature);
        const image = normalizeCarouselImage(snapshot, images.length);
        const materialized = await this.browserAgent.materializeImage(image);
        const nextImage = {
          ...image,
          materializedPath: materialized.filePath || "",
          cleanupPath: materialized.cleanupPath || "",
          materializedMethod: materialized.method,
          materializedError: materialized.error
        };

        if (!materialized.success) {
          nextImage.ocrStatus = "failed";
          nextImage.error = materialized.error;
          this.addWarnings([
            `Image ${image.index + 1} could not be prepared for image recognition: ${materialized.error}`
          ]);
        }

        images.push(nextImage);
        this.currentSession.images = images;
        this.markStep(
          "images",
          STEP_STATES.RUNNING,
          total ? `${images.length} / ${total} collected` : `${images.length} collected`,
          images.length,
          total
        );
        this.emit();
      } else {
        this.log("Images", "Skipping duplicate carousel image", {
          signature: snapshot.signature
        });
      }

      const current = snapshot.counter && snapshot.counter.current;

      if (total && current && current >= total) {
        break;
      }

      if (retries >= BROWSER_AGENT_LIMITS.maxImageRetries) {
        this.addWarnings(["Image carousel repeated without progress."]);
        break;
      }

      const click = await this.browserAgent.advanceCarousel(
        snapshot,
        snapshotScript
      );

      if (!click.clicked) {
        this.addWarnings([`Image carousel did not receive next input: ${click.reason}`]);
        break;
      }

      if (!click.changed) {
        retries += 1;
        snapshot = await this.browserAgent.execute(snapshotScript);
        this.addWarnings([
          `Image carousel did not confirm a slide change (${retries}/${BROWSER_AGENT_LIMITS.maxImageRetries}).`
        ]);
      } else {
        retries = 0;
        snapshot = click.snapshot || null;
      }
    }

    this.checkCancelled();

    if (snapshot) {
      const closed = await this.browserAgent.closeImageViewer(
        snapshot,
        snapshotScript,
        {
          viewerOpened
        }
      );

      this.log("Images", "Image viewer close attempted", closed);
    }

    this.currentSession.images = deduplicateImages(images);
    const collected = this.currentSession.images.length;
    const complete = total ? collected >= total : collected > 0;
    const state = complete ? STEP_STATES.COMPLETED : STEP_STATES.PARTIAL;
    this.markStep(
      "images",
      state,
      total ? `${collected} / ${total} collected` : `${collected} collected`,
      collected,
      total
    );
    this.emit();
  }

  skipImageRecognition() {
    this.currentSession.images = [];
    this.markStep("images", STEP_STATES.SKIPPED, "Skipped");
    this.markStep("ocr", STEP_STATES.SKIPPED, "Skipped");
    this.log("Images", "Image recognition disabled; skipping article image browsing.");
    this.emit();
  }

  skipVideoTranscription() {
    this.currentSession.videos = [];
    this.currentSession.audio = {
      status: "skipped",
      cacheAvailable: false,
      sizeBytes: 0,
      format: "",
      sourceKind: "",
      error: null
    };
    this.markStep("audio", STEP_STATES.SKIPPED, "Skipped");
    this.markStep("video", STEP_STATES.SKIPPED, "Skipped");
    this.markStep(
      "translation",
      STEP_STATES.SKIPPED,
      "Speech recognition skipped"
    );
    this.log("Audio", "Speech recognition disabled; skipping article audio.");
    this.emit();
  }

  skipSpeechRecognition(detail = "No cached audio available") {
    this.currentSession.videos = [];
    this.markStep("video", STEP_STATES.SKIPPED, detail);
    this.markStep(
      "translation",
      STEP_STATES.SKIPPED,
      "No transcript available"
    );
    this.emit();
  }

  skipNonBilibiliSteps() {
    for (const stepName of ["author", "images", "ocr", "comments"]) {
      this.markStep(
        stepName,
        STEP_STATES.SKIPPED,
        "Not used for Bilibili"
      );
    }

    this.emit();
  }

  async runBilibiliAudioStep() {
    this.setState(ANALYSIS_STATES.DISCOVERING_MEDIA, "audio");
    this.markStep("audio", STEP_STATES.RUNNING, "Detecting Bilibili audio", 0, 1);
    this.log("Audio", "Detecting Bilibili audio candidates");

    const initialSnapshot = await this.browserAgent.execute(
      createBilibiliMediaSnapshotScript()
    );
    this.checkCancelled();
    this.currentSession.source = {
      platform: "bilibili",
      url: initialSnapshot.url || "",
      title: initialSnapshot.title || "",
      author: "",
      authorText: ""
    };

    if (!isBilibiliUrl(this.currentSession.source.url)) {
      throw new InsightHubError(
        "UNSUPPORTED_BILIBILI_PAGE",
        "The current page is not a recognized Bilibili page."
      );
    }

    if (this.restoreReusableAudioCache(this.currentSession.source.url)) {
      return;
    }

    const candidates = await this.collectBilibiliMediaCandidates(
      initialSnapshot
    );
    const audioCandidates = candidates.filter(
      (candidate) => candidate.kind === "audio"
    );
    this.bilibiliMediaCandidates = audioCandidates;
    this.currentSession.mediaSelection = {
      status: audioCandidates.length > 0 ? "waiting" : "failed",
      candidates: createPublicMediaCandidates(audioCandidates),
      selectedCandidateId: "",
      retainMediaFile: false,
      retainedPath: "",
      error: audioCandidates.length > 0
        ? null
        : "未发现可用于转写的独立音频轨。请先播放视频后重试。"
    };

    if (audioCandidates.length === 0) {
      this.currentSession.audio = createAudioState({
        status: "failed",
        error: this.currentSession.mediaSelection.error
      });
      this.markStep(
        "audio",
        STEP_STATES.WARNING,
        "No independent audio track found",
        0,
        1
      );
      this.addWarnings([this.currentSession.mediaSelection.error]);
      this.emit();
      return;
    }

    const selectionPromise = this.waitForBilibiliMediaSelection();
    this.setState(ANALYSIS_STATES.AWAITING_MEDIA_SELECTION, "audio");
    this.markStep(
      "audio",
      STEP_STATES.RUNNING,
      `Waiting for audio selection (${audioCandidates.length})`,
      0,
      1
    );
    this.log("Audio", "Waiting for the user to select a Bilibili audio track", {
      candidateCount: audioCandidates.length
    });
    this.emit();

    const selection = await selectionPromise;
    this.checkCancelled();
    const selectedCandidate = selection.candidate;
    this.currentSession.mediaSelection = {
      ...this.currentSession.mediaSelection,
      status: "downloading",
      selectedCandidateId: selectedCandidate.id,
      retainMediaFile: selection.retainMediaFile,
      retainedPath: "",
      error: null
    };
    this.setState(ANALYSIS_STATES.DOWNLOADING_AUDIO, "audio");
    this.markStep("audio", STEP_STATES.RUNNING, "Downloading audio", 0, 1);
    this.log("Audio", "Downloading user-selected Bilibili audio track", {
      candidateId: selectedCandidate.id,
      bandwidth: selectedCandidate.bandwidth,
      size: selectedCandidate.size
    });
    this.emit();

    const materialized = await this.browserAgent.materializeBilibiliSelection(
      {
        candidate: selectedCandidate,
        companionAudio: null
      },
      {
        signal: this.abortController && this.abortController.signal,
        onProgress: (progress) => this.handleAudioDownloadProgress(progress)
      }
    );

    if (this.isCancellationRequested()) {
      this.cleanupVideoMaterial(materialized);
    }
    this.checkCancelled();

    const videoMetadata = {
      id: "video-1",
      index: 0,
      src: "",
      currentSrc: "",
      rawSrc: "",
      sourceList: [],
      duration: selectedCandidate.durationMs
        ? selectedCandidate.durationMs / 1000
        : null,
      rect: null,
      hash: selectedCandidate.id,
      selectionMode: "manual_audio",
      selectedCandidateId: selectedCandidate.id,
      selectedMediaKind: "audio",
      transcriptionText: "",
      transcriptionStatus: "pending",
      materializedMethod: materialized.method,
      retainedPath: "",
      error: materialized.error
    };

    if (!materialized.success) {
      this.currentSession.mediaSelection.status = "failed";
      this.currentSession.mediaSelection.error = materialized.error;
      this.currentSession.audio = createAudioState({
        status: "failed",
        error: materialized.error
      });
      this.cleanupVideoMaterial(materialized);
      this.log("Audio", "Bilibili audio could not be downloaded", {
        error: materialized.error
      });
      this.addWarnings([
        `Bilibili audio could not be downloaded: ${materialized.error}`
      ]);
      this.markStep(
        "audio",
        STEP_STATES.WARNING,
        "Audio download failed",
        0,
        1
      );
      this.emit();
      return;
    }

    if (selection.retainMediaFile) {
      try {
        await fs.promises.copyFile(materialized.filePath, selection.savePath);
        this.currentSession.mediaSelection.retainedPath = selection.savePath;
      } catch (error) {
        this.cleanupVideoMaterial(materialized);
        throw new InsightHubError(
          "MEDIA_SAVE_FAILED",
          `所选音频无法保存到指定位置：${error.message || error}`
        );
      }
    }

    this.storeAudioCache(materialized, this.currentSession.source.url, {
      sourceKind: "bilibili-audio",
      video: videoMetadata
    });
    this.currentSession.mediaSelection.status = "downloaded";
    this.markStep(
      "audio",
      STEP_STATES.COMPLETED,
      `Cached ${formatBytes(this.audioCache.sizeBytes)}`,
      1,
      1
    );
    this.log("Audio", "Bilibili audio cached for transcription", {
      sizeBytes: this.audioCache.sizeBytes,
      format: this.audioCache.format
    });
    this.emit();
  }

  handleAudioDownloadProgress(progress = {}) {
    if (
      !this.currentSession ||
      !this.currentSession.progress ||
      this.currentSession.progress.currentStep !== "audio"
    ) {
      return;
    }

    const current = Math.max(
      0,
      Number(progress.currentBytes ?? progress.current) || 0
    );
    const total = Math.max(
      0,
      Number(progress.totalBytes ?? progress.total) || 0
    );

    if (total <= 0) {
      return;
    }

    const nextPercent = Math.max(
      0,
      Math.min(100, Math.round((current / total) * 100))
    );
    const previous = this.currentSession.progress.steps.audio || {};
    const previousCurrent = Number(previous.current);
    const previousTotal = Number(previous.total);
    const previousPercent = previousTotal > 0
      ? Math.max(
        0,
        Math.min(100, Math.round((previousCurrent / previousTotal) * 100))
      )
      : -1;

    if (nextPercent === previousPercent) {
      return;
    }

    this.markStep(
      "audio",
      STEP_STATES.RUNNING,
      "Downloading audio",
      current,
      total
    );
    this.emit();
  }

  async collectBilibiliMediaCandidates(initialSnapshot = null) {
    const pageUrl = this.currentSession.source.url;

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
    this.checkCancelled();

    const snapshot = await this.browserAgent.execute(
      createBilibiliMediaSnapshotScript()
    );
    const catCatchCandidates = this.catCatchBridge
      ? this.catCatchBridge.getCandidatesForPage(pageUrl)
      : [];
    const normalizedCandidates = normalizeBilibiliMediaCandidates(
      [
        ...((initialSnapshot && initialSnapshot.candidates) || []),
        ...((snapshot && snapshot.candidates) || [])
      ],
      catCatchCandidates
    );
    const probedCandidates = await this.browserAgent.probeBilibiliMediaCandidates(
      normalizedCandidates,
      {
        signal: this.abortController && this.abortController.signal
      }
    );
    this.checkCancelled();
    const candidates = probedCandidates.filter((item) =>
      ["audio", "video", "muxed"].includes(item.kind)
    );

    this.log("Video", "Bilibili media candidates collected", {
      playInfoFound: Boolean(
        (initialSnapshot && initialSnapshot.debug && initialSnapshot.debug.playInfoFound) ||
          (snapshot && snapshot.debug && snapshot.debug.playInfoFound)
      ),
      catCatchCandidateCount: catCatchCandidates.length,
      normalizedCandidateCount: normalizedCandidates.length,
      candidateCount: candidates.length,
      kinds: candidates.reduce((counts, item) => {
        counts[item.kind] = (counts[item.kind] || 0) + 1;
        return counts;
      }, {})
    });

    return candidates;
  }

  async refreshBilibiliMediaCandidates() {
    if (
      !this.running ||
      !this.currentSession ||
      this.currentSession.source.platform !== "bilibili" ||
      !this.pendingMediaSelection
    ) {
      throw new InsightHubError(
        "MEDIA_SELECTION_NOT_PENDING",
        "Bilibili media selection is not currently waiting."
      );
    }

    if (this.mediaRefreshRunning) {
      return this.getCurrentSession();
    }

    this.mediaRefreshRunning = true;
    if (this.catCatchBridge) {
      this.catCatchBridge.clearForPage(this.currentSession.source.url);
    }
    this.currentSession.mediaSelection.status = "refreshing";
    this.currentSession.mediaSelection.error = null;
    this.markStep("audio", STEP_STATES.RUNNING, "Refreshing audio candidates", 0, 1);
    this.emit();

    try {
      const candidates = (await this.collectBilibiliMediaCandidates()).filter(
        (candidate) => candidate.kind === "audio"
      );
      this.bilibiliMediaCandidates = candidates;
      this.currentSession.mediaSelection = {
        ...this.currentSession.mediaSelection,
        status: "waiting",
        candidates: createPublicMediaCandidates(candidates),
        error: candidates.length > 0
          ? null
          : "未发现音频资源。请继续播放视频后再次刷新。"
      };
      this.markStep(
        "audio",
        STEP_STATES.RUNNING,
        candidates.length > 0
          ? `Waiting for audio selection (${candidates.length})`
          : "No audio found; waiting for refresh",
        0,
        1
      );
      this.emit();
      return this.getCurrentSession();
    } finally {
      this.mediaRefreshRunning = false;
    }
  }

  selectBilibiliMedia(payload = {}) {
    if (!this.pendingMediaSelection || !this.currentSession) {
      throw new InsightHubError(
        "MEDIA_SELECTION_NOT_PENDING",
        "Bilibili media selection is not currently waiting."
      );
    }

    const candidates = this.bilibiliMediaCandidates || [];
    const candidate = candidates.find((item) =>
      item.id === String(payload.candidateId || "") &&
      item.kind === "audio"
    );
    const selection = {
      candidate: candidate || null,
      companionAudio: null,
      retainMediaFile: Boolean(payload.retainMediaFile),
      savePath: String(payload.savePath || "")
    };

    if (!selection.candidate) {
      throw new InsightHubError(
        "INVALID_MEDIA_SELECTION",
        "Choose one available Bilibili audio track before continuing."
      );
    }

    if (
      selection.retainMediaFile &&
      (!selection.savePath || !path.isAbsolute(selection.savePath))
    ) {
      throw new InsightHubError(
        "MEDIA_SAVE_PATH_REQUIRED",
        "Choose where to save the retained media file."
      );
    }

    const pending = this.pendingMediaSelection;
    this.pendingMediaSelection = null;
    pending.resolve(selection);

    return this.getCurrentSession();
  }

  waitForBilibiliMediaSelection() {
    return new Promise((resolve, reject) => {
      const signal = this.abortController && this.abortController.signal;
      const cleanup = () => {
        if (signal) {
          signal.removeEventListener("abort", abortListener);
        }
      };
      const abortListener = () => {
        cleanup();
        this.pendingMediaSelection = null;
        reject(this.createCancellationError());
      };

      this.pendingMediaSelection = {
        resolve: (selection) => {
          cleanup();
          resolve(selection);
        },
        reject: (error) => {
          cleanup();
          reject(error);
        }
      };

      if (signal && signal.aborted) {
        abortListener();
        return;
      }

      if (signal) {
        signal.addEventListener("abort", abortListener, { once: true });
      }
    });
  }

  async transcribePreparedVideo(nextVideo, settings) {
    try {
      const transcriptionEngine = getVideoTranscriptionEngine(settings);
      const service =
        transcriptionEngine === "whisper"
          ? new WhisperMlxService(settings)
          : new SenseVoiceService(settings);
      const engineLabel =
        transcriptionEngine === "whisper" ? "Whisper MLX" : "SenseVoice";

      if (this.currentSession.source.platform === "bilibili") {
        this.currentSession.mediaSelection.status = "transcribing";
      }
      this.markStep("video", STEP_STATES.RUNNING, `Running local ${engineLabel}`, 0, 1);
      this.log("Video", `Running local ${engineLabel} transcription`, {
        ...getVideoTranscriptionLogSettings(settings, transcriptionEngine)
      });
      this.emit();

      const transcription = await service.transcribe(
        nextVideo,
        this.abortController && this.abortController.signal,
        (progress) => {
          this.markStep(
            "video",
            STEP_STATES.RUNNING,
            formatVideoTranscriptionProgress(progress),
            progress.current,
            progress.total
          );
          this.emit();
        }
      );
      this.checkCancelled();

      const completedVideo = {
        ...nextVideo,
        transcription,
        transcriptionText: transcription.text || "",
        transcriptionStatus: transcription.text ? "completed" : "warning",
        localPath: "",
        cleanupPath: "",
        error: transcription.text ? null : `${engineLabel} returned empty transcript.`
      };

      this.currentSession.videos = [completedVideo];
      this.markVideoCompleted(completedVideo);
      this.emit();
      const translatedVideo = await this.translateCompletedVideo(
        completedVideo,
        settings
      );
      this.currentSession.videos = [translatedVideo];

      if (this.currentSession.source.platform === "bilibili") {
        this.currentSession.mediaSelection.status = getVideoResultState(
          translatedVideo
        );
        this.currentSession.mediaSelection.error =
          translatedVideo.error ||
          (translatedVideo.translation && translatedVideo.translation.error) ||
          null;
      }
      this.emit();
    } catch (error) {
      if (this.isCancellationRequested()) {
        throw this.createCancellationError();
      }

      const failedVideo = {
        ...nextVideo,
        transcription: null,
        transcriptionText: "",
        transcriptionStatus: "failed",
        localPath: "",
        cleanupPath: "",
        error: error.message || "Speech recognition failed."
      };

      this.currentSession.videos = [failedVideo];

      if (this.currentSession.source.platform === "bilibili") {
        this.currentSession.mediaSelection.status = "failed";
        this.currentSession.mediaSelection.error = failedVideo.error;
      }
      this.addWarnings([`Speech recognition failed: ${failedVideo.error}`]);
      this.markStep("video", STEP_STATES.WARNING, "Speech recognition failed", 1, 1);
      this.markStep(
        "translation",
        STEP_STATES.SKIPPED,
        "No transcript available"
      );
      this.log("Video", "Speech recognition failed; cached audio retained", {
        error: failedVideo.error
      });
      this.emit();
    }
  }

  async translateCompletedVideo(video, settings) {
    const sourceText = String(video && video.transcriptionText || "").trim();

    if (!settings.translationEnabled) {
      this.markStep("translation", STEP_STATES.SKIPPED, "Disabled", 0, 0);
      this.emit();
      return video;
    }

    if (!sourceText) {
      this.markStep(
        "translation",
        STEP_STATES.SKIPPED,
        "No transcript available",
        0,
        0
      );
      this.emit();
      return video;
    }

    let provider;

    try {
      provider = this.translationProviderFactory(settings);
    } catch (error) {
      const errorMessage = error.message || "Translation provider is not configured.";
      const failedVideo = {
        ...video,
        translation: {
          status: "failed",
          text: "",
          provider:
            settings.translationProvider === "openai_compatible"
              ? settings.translationApiProvider || "custom"
              : settings.translationProvider || "",
          model:
            settings.translationProvider === "openai_compatible"
              ? settings.translationApiModel || ""
              : settings.translationLocalModel || "",
          inputTokens: null,
          outputTokens: null,
          totalTokens: null,
          estimatedCost: null,
          elapsedTime: null,
          characters: sourceText.length,
          chunks: null,
          averageChunkTime: null,
          modelLoadTime: null,
          apiCalls: null,
          memory: null,
          error: errorMessage
        }
      };
      this.currentSession.videos = [failedVideo];
      this.addWarnings([`Transcript translation failed: ${errorMessage}`]);
      this.markStep(
        "translation",
        STEP_STATES.WARNING,
        "Translation setup failed",
        0,
        1
      );
      this.log("Translation", "Translation provider setup failed", {
        code: error.code || "TRANSLATION_PROVIDER_NOT_CONFIGURED",
        error: errorMessage
      });
      this.emit();
      return failedVideo;
    }
    const runningVideo = {
      ...video,
      translation: {
        status: "running",
        text: "",
        provider: provider.provider,
        model: provider.model,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        estimatedCost: null,
        elapsedTime: null,
        characters: sourceText.length,
        chunks: null,
        averageChunkTime: null,
        modelLoadTime: null,
        apiCalls: null,
        memory: null,
        error: null
      }
    };
    this.currentSession.videos = [runningVideo];
    this.setState(ANALYSIS_STATES.TRANSLATING_VIDEO, "translation");
    this.markStep(
      "translation",
      STEP_STATES.RUNNING,
      "Preparing translation",
      0,
      null
    );
    this.log("Translation", "Translation started", {
      provider: provider.provider,
      model: provider.model,
      characters: sourceText.length
    });
    this.emit();

    const manager = new TranslationManager({
      provider,
      progressCallback: (progress) => {
        this.markStep(
          "translation",
          STEP_STATES.RUNNING,
          formatTranslationProgress(progress),
          normalizeProgressNumber(progress && progress.current),
          normalizeProgressNumber(progress && progress.total)
        );
        this.emit();
      },
      logger: (message) => {
        this.log(
          "Translation",
          String(message || "").replace(/^\[Translation\]\s*/, "")
        );
      }
    });

    try {
      const sourceFingerprint = createSourceFingerprint(
        Buffer.from(sourceText, "utf8")
      );
      const providerFingerprint = createSourceFingerprint(
        Buffer.from(`${provider.provider}:${provider.model}`, "utf8")
      );
      const checkpointFile = path.join(
        this.getTranslationCheckpointRoot(),
        `${sourceFingerprint.slice(0, 24)}-${providerFingerprint.slice(0, 12)}.json`
      );
      const result = await manager.translateText(sourceText, {
        signal: this.abortController && this.abortController.signal,
        resume: true,
        auto_release: true,
        checkpoint_file: checkpointFile,
        translation_options: {
          temperature: 0,
          top_p: 1,
          max_output_tokens: normalizeTranslationMaxOutputTokens(
            settings.translationMaxOutputTokens
          )
        }
      });
      this.checkCancelled();

      const translatedVideo = {
        ...video,
        translation: {
          status: "completed",
          text: result.translated_text,
          provider: result.provider,
          model: result.model,
          inputTokens: result.input_tokens,
          outputTokens: result.output_tokens,
          totalTokens: result.total_tokens,
          estimatedCost: result.estimated_cost,
          elapsedTime: result.elapsed_time,
          characters: result.characters,
          chunks: result.chunks,
          averageChunkTime: result.average_chunk_time,
          modelLoadTime: result.model_load_time,
          apiCalls: result.api_calls,
          memory: result.memory || null,
          error: null
        }
      };
      this.currentSession.videos = [translatedVideo];
      this.markStep(
        "translation",
        STEP_STATES.COMPLETED,
        result.chunks ? `${result.chunks} chunks translated` : "Translated",
        result.chunks || 1,
        result.chunks || 1
      );
      this.log("Translation", "Translation completed", {
        provider: result.provider,
        model: result.model,
        characters: result.characters,
        chunks: result.chunks,
        elapsedTime: result.elapsed_time
      });
      this.emit();
      return translatedVideo;
    } catch (error) {
      if (this.isCancellationRequested()) {
        const cancelledVideo = {
          ...video,
          translation: {
            ...runningVideo.translation,
            status: "cancelled",
            error: "Translation was cancelled."
          }
        };
        this.currentSession.videos = [cancelledVideo];
        this.markStep(
          "translation",
          STEP_STATES.CANCELLED,
          "Cancelled"
        );
        this.emit();
        throw this.createCancellationError();
      }

      const errorMessage = error.message || "Transcript translation failed.";
      const failedVideo = {
        ...video,
        translation: {
          ...runningVideo.translation,
          status: "failed",
          error: errorMessage
        }
      };
      this.currentSession.videos = [failedVideo];
      this.addWarnings([`Transcript translation failed: ${errorMessage}`]);
      this.markStep(
        "translation",
        STEP_STATES.WARNING,
        "Translation failed",
        0,
        1
      );
      this.log("Translation", "Translation failed", {
        provider: provider.provider,
        model: provider.model,
        code: error.code || "TRANSLATION_UNKNOWN",
        error: errorMessage
      });
      this.emit();
      return failedVideo;
    }
  }

  getTranslationCheckpointRoot() {
    if (this.translationCheckpointRoot) {
      return this.translationCheckpointRoot;
    }

    if (app && typeof app.getPath === "function") {
      return path.join(app.getPath("userData"), "translation-checkpoints");
    }

    return path.join(os.tmpdir(), "insighthub-translation-checkpoints");
  }

  markVideoCompleted(video) {
    const hasTranscript = Boolean(
      String(video && video.transcriptionText || "").trim()
    );

    if (!hasTranscript) {
      this.markStep("video", STEP_STATES.WARNING, "Empty transcript", 1, 1);
      return;
    }

    this.markStep(
      "video",
      STEP_STATES.COMPLETED,
      "Transcribed",
      1,
      1
    );
  }

  markTranslationFromVideo(video, settings = {}) {
    const translation = video && video.translation;

    if (!settings.translationEnabled) {
      this.markStep("translation", STEP_STATES.SKIPPED, "Disabled", 0, 0);
      return;
    }

    if (translation && translation.status === "completed") {
      const chunks = Number(translation.chunks) || 1;
      this.markStep(
        "translation",
        STEP_STATES.COMPLETED,
        translation.chunks
          ? `${translation.chunks} chunks translated`
          : "Translated",
        chunks,
        chunks
      );
      return;
    }

    if (translation && translation.status === "failed") {
      this.markStep(
        "translation",
        STEP_STATES.WARNING,
        "Translation failed",
        0,
        1
      );
      return;
    }

    this.markStep("translation", STEP_STATES.PENDING, "Pending", 0, null);
  }

  async runAudioStep() {
    this.setState(ANALYSIS_STATES.DOWNLOADING_AUDIO, "audio");
    this.markStep("audio", STEP_STATES.RUNNING, "Looking for article audio", 0, 1);
    this.log("Audio", "Looking for visible article video audio");

    const snapshot = await this.browserAgent.execute(createVideoSnapshotScript());
    this.checkCancelled();

    if (!this.currentSession.source.url) {
      this.currentSession.source.url = this.browserAgent.webContents.getURL();
    }

    if (!snapshot.videoFound) {
      this.currentSession.audio = createAudioState({ status: "empty" });
      this.markStep("audio", STEP_STATES.COMPLETED, "No article video found", 0, 0);
      this.log("Audio", "No visible article video found", snapshot.debug || null);
      this.emit();
      return;
    }

    if (this.restoreReusableAudioCache(this.currentSession.source.url)) {
      return;
    }

    const video = normalizeVideoSnapshot(snapshot, 0);
    const catCatchCandidates = await this.waitForCatCatchCandidates(
      this.currentSession.source.url
    );
    const videoWithCatCatch = {
      ...video,
      sourceList: [
        ...(video.sourceList || []),
        ...catCatchCandidates.map((item) => item.url)
      ],
      catCatchCandidates
    };
    this.markStep("audio", STEP_STATES.RUNNING, "Downloading and extracting audio", 0, 1);
    this.log("Audio", "Article video detected; preparing audio", {
      src: videoWithCatCatch.src,
      duration: videoWithCatCatch.duration,
      catCatchCandidateCount: catCatchCandidates.length,
      catCatchTopCandidate: catCatchCandidates[0]
        ? {
            url: catCatchCandidates[0].url,
            ext: catCatchCandidates[0].ext,
            type: catCatchCandidates[0].type,
            source: catCatchCandidates[0].source
          }
        : null,
      debug: videoWithCatCatch.debug
    });
    this.emit();

    const materialized = await this.browserAgent.materializeAudio(
      videoWithCatCatch,
      {
        signal: this.abortController && this.abortController.signal
      }
    );

    if (this.isCancellationRequested()) {
      this.cleanupVideoMaterial(materialized);
    }
    this.checkCancelled();

    const videoMetadata = {
      ...video,
      src: "",
      currentSrc: "",
      rawSrc: "",
      sourceList: [],
      materializedMethod: materialized.method,
      error: materialized.error
    };

    if (!materialized.success) {
      this.currentSession.audio = createAudioState({
        status: "failed",
        error: materialized.error
      });
      this.cleanupVideoMaterial(materialized);
      this.addWarnings([
        `Audio could not be prepared for transcription: ${materialized.error}`
      ]);
      this.markStep(
        "audio",
        STEP_STATES.WARNING,
        materialized.error || "Audio download failed",
        0,
        1
      );
      this.emit();
      return;
    }

    this.storeAudioCache(materialized, this.currentSession.source.url, {
      sourceKind: "extracted-audio",
      video: videoMetadata
    });
    this.markStep(
      "audio",
      STEP_STATES.COMPLETED,
      `Cached ${formatBytes(this.audioCache.sizeBytes)}`,
      1,
      1
    );
    this.log("Audio", "Article audio cached for transcription", {
      sizeBytes: this.audioCache.sizeBytes,
      format: this.audioCache.format
    });
    this.emit();
  }

  async runVideoStep(settings) {
    const cache = this.requireReusableAudioCache();
    const nextVideo = {
      ...(cache.video || {}),
      id: cache.video && cache.video.id ? cache.video.id : "video-1",
      index: cache.video && Number.isFinite(cache.video.index)
        ? cache.video.index
        : 0,
      transcription: null,
      transcriptionText: "",
      transcriptionStatus: "pending",
      transcriptionEngine: getVideoTranscriptionEngine(settings),
      transcriptionModel: getVideoTranscriptionModel(settings),
      localPath: cache.filePath,
      cleanupPath: "",
      error: null
    };

    this.setState(ANALYSIS_STATES.TRANSCRIBING_VIDEO, "video");
    this.currentSession.videos = [stripPrivateMediaPaths(nextVideo)];
    this.markStep("video", STEP_STATES.RUNNING, "Preparing speech recognition", 0, 1);
    this.emit();
    await this.transcribePreparedVideo(nextVideo, settings);
  }

  hasReusableAudioCache(pageUrl = "") {
    const cache = this.audioCache;

    if (!cache || !cache.filePath || !fs.existsSync(cache.filePath)) {
      if (cache) {
        this.releaseAudioCache("missing-cache-file");
      }
      return false;
    }

    const sourceUrl = pageUrl || (
      this.currentSession &&
      this.currentSession.source &&
      this.currentSession.source.url
    ) || "";
    const pageKey = createMediaPageKey(sourceUrl);

    return Boolean(pageKey && pageKey === cache.pageKey);
  }

  requireReusableAudioCache() {
    if (this.hasReusableAudioCache()) {
      return this.audioCache;
    }

    throw new InsightHubError(
      "AUDIO_CACHE_REQUIRED",
      "Download the page audio before running speech recognition."
    );
  }

  restoreReusableAudioCache(pageUrl) {
    if (
      this.audioCache &&
      createMediaPageKey(pageUrl) !== this.audioCache.pageKey
    ) {
      this.releaseAudioCache("source-page-changed");
    }

    if (!this.hasReusableAudioCache(pageUrl)) {
      return false;
    }

    this.currentSession.audio = createAudioState({
      status: "cached",
      cacheAvailable: true,
      sizeBytes: this.audioCache.sizeBytes,
      format: this.audioCache.format,
      sourceKind: this.audioCache.sourceKind
    });
    this.markStep(
      "audio",
      STEP_STATES.COMPLETED,
      `Cached ${formatBytes(this.audioCache.sizeBytes)}`,
      1,
      1
    );
    this.log("Audio", "Reusing audio cached for the current page", {
      sizeBytes: this.audioCache.sizeBytes,
      format: this.audioCache.format
    });
    this.emit();
    return true;
  }

  storeAudioCache(materialized, pageUrl, metadata = {}) {
    this.releaseAudioCache("audio-replaced");
    const filePath = String(materialized && materialized.filePath || "");
    const cleanupPath = String(materialized && materialized.cleanupPath || "");
    let sizeBytes = 0;

    try {
      sizeBytes = fs.statSync(filePath).size;
    } catch {
      sizeBytes = 0;
    }

    this.audioCache = {
      pageKey: createMediaPageKey(pageUrl),
      pageUrl: String(pageUrl || ""),
      filePath,
      cleanupPath,
      sizeBytes,
      format: path.extname(filePath).slice(1).toLowerCase(),
      sourceKind: String(metadata.sourceKind || "audio"),
      video: cloneSerializable(metadata.video || {})
    };
    this.currentSession.audio = createAudioState({
      status: "cached",
      cacheAvailable: true,
      sizeBytes,
      format: this.audioCache.format,
      sourceKind: this.audioCache.sourceKind
    });
  }

  releaseAudioCache(reason = "released") {
    const cache = this.audioCache;

    if (!cache) {
      return false;
    }

    this.audioCache = null;
    this.cleanupVideoMaterial({ cleanupPath: cache.cleanupPath });

    if (this.currentSession) {
      this.currentSession.audio = createAudioState({
        status: "released",
        cacheAvailable: false
      });
      this.log("Audio", "Cached audio released", { reason });
    }

    return true;
  }

  handleBrowserNavigation(url) {
    if (!this.audioCache) {
      return false;
    }

    const nextPageKey = createMediaPageKey(url);

    if (nextPageKey && nextPageKey === this.audioCache.pageKey) {
      return false;
    }

    if (this.running) {
      this.cancel();
    }

    const released = this.releaseAudioCache("page-navigation");

    if (released) {
      this.emit();
    }

    return released;
  }

  dispose() {
    if (this.running) {
      this.cancel();
    }

    this.releaseAudioCache("application-exit");
  }

  cleanupVideoMaterial(video) {
    const cleanupPath = video && video.cleanupPath;

    if (!cleanupPath || !isSafeVideoTempPath(cleanupPath)) {
      return;
    }

    try {
      fs.rmSync(cleanupPath, {
        recursive: true,
        force: true
      });
      this.log("Media", "Temporary media files deleted", {
        cleanupPath
      });
    } catch (error) {
      this.addWarnings([
        `Temporary media files could not be deleted: ${error.message || error}`
      ]);
    }
  }

  cleanupImageMaterial(image) {
    const cleanupPath = image && image.cleanupPath;

    if (!cleanupPath || !isSafeImageTempPath(cleanupPath)) {
      return;
    }

    try {
      fs.rmSync(cleanupPath, {
        recursive: true,
        force: true
      });
      this.log("Images", "Temporary image file deleted", {
        cleanupPath
      });
    } catch (error) {
      this.addWarnings([
        `Temporary image file could not be deleted: ${error.message || error}`
      ]);
    }
  }

  async waitForCatCatchCandidates(pageUrl) {
    if (!this.catCatchBridge) {
      return [];
    }

    const startedAt = Date.now();

    while (Date.now() - startedAt < 5000) {
      this.checkCancelled();
      const candidates = this.catCatchBridge.getCandidatesForPage(pageUrl);

      if (candidates.length > 0) {
        this.log("Video", "Cat Catch media candidates received", {
          count: candidates.length,
          top: candidates.slice(0, 5).map((item) => ({
            url: item.url,
            ext: item.ext,
            type: item.type,
            size: item.size
          }))
        });
        return candidates;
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
      this.checkCancelled();
      await this.browserAgent.waitForDom(500);
      this.checkCancelled();
    }

    this.log("Video", "Cat Catch did not report media candidates before fallback download.");
    return [];
  }

  async runImageRecognitionStep(settings) {
    this.setState(ANALYSIS_STATES.RUNNING_OCR, "ocr");
    this.markStep(
      "ocr",
      STEP_STATES.RUNNING,
      "Image AI recognition starting",
      0,
      this.currentSession.images.length
    );
    this.log("Images", "Running image recognition AI");

    let processed = 0;
    let recognized = 0;
    const imageRecognizer = new ImageRecognitionService(settings);
    let result = null;

    try {
      result = await imageRecognizer.recognizeImages(
        this.currentSession.images,
        ({ image, phase }) => {
          if (phase === "done") {
            processed += 1;

            if (image && image.ocrStatus === "completed") {
              recognized += 1;
            }
          }

          this.markStep(
            "ocr",
            STEP_STATES.RUNNING,
            `${recognized} / ${this.currentSession.images.length} recognized`,
            processed,
            this.currentSession.images.length
          );
          this.emit();
        },
        this.abortController && this.abortController.signal
      );
    } catch (error) {
      if (this.isCancellationRequested()) {
        throw this.createCancellationError();
      }

      throw error;
    } finally {
      this.currentSession.images = this.currentSession.images.map((image) => {
        this.cleanupImageMaterial(image);

        return {
          ...image,
          materializedPath: "",
          cleanupPath: ""
        };
      });
    }
    this.checkCancelled();

    this.currentSession.images = result.images.map((image) => ({
      ...image,
      materializedPath: "",
      cleanupPath: ""
    }));
    this.addWarnings(result.warnings);
    recognized = this.currentSession.images.filter(
      (image) => image.ocrStatus === "completed"
    ).length;
    const failed = this.currentSession.images.length - recognized;
    this.markStep(
      "ocr",
      failed > 0 ? STEP_STATES.PARTIAL : STEP_STATES.COMPLETED,
      `${recognized} / ${this.currentSession.images.length} recognized`,
      processed,
      this.currentSession.images.length
    );
    this.emit();
  }

  hasPartialResult() {
    const steps = this.currentSession.progress.steps || {};

    return Object.values(steps).some((step) => {
      return [
        STEP_STATES.PARTIAL,
        STEP_STATES.WARNING,
        STEP_STATES.CANCELLED
      ].includes(step.state);
    });
  }

  async runCommentStep(settings = {}) {
    this.commentStopRequested = false;
    this.setState(ANALYSIS_STATES.COLLECTING_COMMENTS, "comments");
    this.markStep("comments", STEP_STATES.RUNNING, "Scanning visible comments");
    const commentTiming = getCommentCollectionTiming(settings);
    this.log("Comments", "Starting bounded comment scan", {
      speed: commentTiming.label,
      scrollStepPx: commentTiming.scrollStepPx,
      waitIntervalMs: commentTiming.waitIntervalMs,
      idleWaitMs: commentTiming.idleWaitMs
    });

    const startedAt = Date.now();
    let comments = [];
    let noProgressCycles = 0;
    let hasJittered = false;
    let finalStopReason = "";

    for (let cycle = 0; cycle < BROWSER_AGENT_LIMITS.maxScrollCycles; cycle += 1) {
      this.checkCancelled();
      const round = cycle + 1;
      const roundStartedCount = comments.length;
      let clickedLoadMore = false;
      let executedJitter = false;
      let latestCommentSnapshot = await this.browserAgent.getCommentScrollSnapshot();
      const safetyStop = shouldStopCommentLoop({
        cancelled: false,
        elapsedMs: Date.now() - startedAt,
        stopRequested: this.commentStopRequested,
        maxRuntimeMs: BROWSER_AGENT_LIMITS.maxRuntimeMs,
        scrollCycles: round,
        maxScrollCycles: BROWSER_AGENT_LIMITS.maxScrollCycles,
        commentCount: comments.length,
        maxComments: BROWSER_AGENT_LIMITS.maxComments,
        isLoading: Boolean(latestCommentSnapshot && latestCommentSnapshot.isLoading),
        endReached: false,
        noProgressCycles: 0,
        noProgressThreshold: BROWSER_AGENT_LIMITS.noProgressThreshold,
        requireSettledBottom: false
      });

      if (safetyStop.stop) {
        finalStopReason = safetyStop.reason;
        this.log("Comments", `Stopping comment scan: ${safetyStop.reason}`);
        break;
      }

      await this.expandVisibleCommentControls();
      comments = await this.scanVisibleComments(comments);

      const scrollBefore = latestCommentSnapshot || (await this.browserAgent.getCommentScrollSnapshot());
      if (this.commentStopRequested) {
        finalStopReason = "user-stopped";
        this.log("Comments", "Stopping comment scan: user-stopped");
        break;
      }

      const scroll = await this.browserAgent.scrollCommentsOnce({
        stepPx: commentTiming.scrollStepPx,
        shouldStop: () => this.commentStopRequested || this.isCancellationRequested()
      });
      this.checkCancelled();
      if (this.commentStopRequested) {
        finalStopReason = "user-stopped";
        this.log("Comments", "Stopping comment scan: user-stopped");
        break;
      }

      const scrollWait = await this.browserAgent.waitForCommentScrollProgress(
        scrollBefore,
        {
          timeoutMs: commentTiming.progressWaitMs,
          loadingTimeoutMs: commentTiming.loadingWaitMs,
          intervalMs: commentTiming.waitIntervalMs,
          shouldStop: () => this.commentStopRequested || this.isCancellationRequested()
        }
      );
      this.checkCancelled();
      if (this.commentStopRequested) {
        finalStopReason = "user-stopped";
        this.log("Comments", "Stopping comment scan: user-stopped");
        break;
      }

      let lastScrollProgress = {
        changed: Boolean(
          (scroll && (scroll.moved || scroll.heightChanged || scroll.commentNodeChanged)) ||
            scrollWait.changed
        ),
        snapshot: scrollWait.snapshot || (scroll && scroll.after) || null
      };
      await this.waitForCommentIdle(
        lastScrollProgress.snapshot && lastScrollProgress.snapshot.isLoading
          ? commentTiming.loadingWaitMs
          : commentTiming.idleWaitMs
      );

      const loadMore = await this.browserAgent.clickCommentLoadMoreControls(3);
      clickedLoadMore = Number(loadMore && loadMore.clicked ? loadMore.clicked : 0) > 0;

      if (clickedLoadMore) {
        await this.browserAgent.waitForCommentScrollProgress(
          lastScrollProgress.snapshot,
          {
            timeoutMs: commentTiming.loadMoreWaitMs,
            loadingTimeoutMs: commentTiming.loadingWaitMs,
            intervalMs: commentTiming.waitIntervalMs,
            shouldStop: () => this.commentStopRequested || this.isCancellationRequested()
          }
        );
        this.checkCancelled();
      }

      if (
        !clickedLoadMore &&
        !hasJittered &&
        lastScrollProgress.snapshot &&
        !lastScrollProgress.snapshot.isLoading &&
        !lastScrollProgress.changed &&
        !lastScrollProgress.snapshot.canScrollDown
      ) {
        const jitter = await this.browserAgent.jitterCommentScroll({
          shouldStop: () => this.commentStopRequested || this.isCancellationRequested()
        });
        this.checkCancelled();
        executedJitter = Boolean(jitter && jitter.jittered);
        hasJittered = hasJittered || executedJitter;

        const jitterWait = await this.browserAgent.waitForCommentScrollProgress(
          jitter && jitter.before ? jitter.before : lastScrollProgress.snapshot,
          {
            timeoutMs: commentTiming.loadMoreWaitMs,
            loadingTimeoutMs: commentTiming.loadingWaitMs,
            intervalMs: commentTiming.waitIntervalMs,
            shouldStop: () => this.commentStopRequested || this.isCancellationRequested()
          }
        );
        this.checkCancelled();

        lastScrollProgress = {
          changed: Boolean(
            (jitter && (jitter.moved || jitter.heightChanged || jitter.commentNodeChanged)) ||
              jitterWait.changed
          ),
          snapshot: jitterWait.snapshot || (jitter && jitter.after) || lastScrollProgress.snapshot
        };
      }

      await this.expandVisibleCommentControls();
      comments = await this.scanVisibleComments(comments);

      latestCommentSnapshot =
        lastScrollProgress.snapshot || (await this.browserAgent.getCommentScrollSnapshot());
      const isCommentLoading = Boolean(latestCommentSnapshot && latestCommentSnapshot.isLoading);
      const hasReachedCommentEnd = Boolean(latestCommentSnapshot && latestCommentSnapshot.endReached);
      const addedThisRound = comments.length - roundStartedCount;

      if (addedThisRound > 0) {
        noProgressCycles = 0;
      } else if (!isCommentLoading && !clickedLoadMore && !lastScrollProgress.changed) {
        noProgressCycles += 1;
      }

      const commentStepDetail = isCommentLoading
        ? `${comments.length} collected, loading comments...`
        : hasReachedCommentEnd
          ? `${comments.length} collected, reached end`
          : `${comments.length} collected`;

      this.currentSession.comments = comments;
      this.markStep(
        "comments",
        STEP_STATES.RUNNING,
        commentStepDetail,
        comments.length,
        null
      );
      this.emit();

      this.log("Comments", `Scroll round ${round}`, {
        container: latestCommentSnapshot && latestCommentSnapshot.descriptor,
        beforeScrollTop: scrollBefore && scrollBefore.scrollTop,
        afterScrollTop: latestCommentSnapshot && latestCommentSnapshot.scrollTop,
        beforeScrollHeight: scrollBefore && scrollBefore.scrollHeight,
        afterScrollHeight: latestCommentSnapshot && latestCommentSnapshot.scrollHeight,
        clientHeight: latestCommentSnapshot && latestCommentSnapshot.clientHeight,
        domCommentCount: latestCommentSnapshot && latestCommentSnapshot.commentNodeCount,
        totalUniqueComments: comments.length,
        addedThisRound,
        loading: isCommentLoading,
        clickedLoadMore,
        executedJitter,
        noProgressCycles
      });

      const stop = shouldStopCommentLoop({
        cancelled: false,
        elapsedMs: Date.now() - startedAt,
        stopRequested: this.commentStopRequested,
        maxRuntimeMs: BROWSER_AGENT_LIMITS.maxRuntimeMs,
        scrollCycles: round,
        maxScrollCycles: BROWSER_AGENT_LIMITS.maxScrollCycles,
        commentCount: comments.length,
        maxComments: BROWSER_AGENT_LIMITS.maxComments,
        canScrollDown: latestCommentSnapshot
          ? latestCommentSnapshot.canScrollDown
          : true,
        isLoading: isCommentLoading,
        endReached: hasReachedCommentEnd,
        noProgressCycles,
        noProgressThreshold: BROWSER_AGENT_LIMITS.noProgressThreshold,
        hasJittered
      });

      if (stop.stop) {
        finalStopReason = stop.reason;
        this.log("Comments", `Stopping comment scan: ${stop.reason}`);
        break;
      }
    }

    if (!finalStopReason) {
      finalStopReason = this.commentStopRequested ? "user-stopped" : "loop-finished";
    }

    this.currentSession.comments = comments;
    this.markStep(
      "comments",
      comments.length > 0 ? STEP_STATES.COMPLETED : STEP_STATES.WARNING,
      finalStopReason === "end-of-comments"
        ? `${comments.length} collected, reached end`
        : this.commentStopRequested
          ? `${comments.length} collected, stopped`
          : `${comments.length} collected`,
      comments.length,
      null
    );
    this.commentStopRequested = false;
    this.log("Comments", "Comment scan finished", {
      reason: finalStopReason,
      totalUniqueComments: comments.length,
      noProgressCycles
    });
    this.emit();
  }

  async scanVisibleComments(existingComments = []) {
    const scan = await this.browserAgent.execute(
      createVisibleCommentScanScript({
        maxComments: BROWSER_AGENT_LIMITS.maxComments
      })
    );
    const comments = deduplicateComments([
      ...existingComments,
      ...normalizeComments(scan.comments || [])
    ]);

    this.addWarnings(scan.warnings);

    return comments;
  }

  async waitForCommentIdle(ms) {
    const startedAt = Date.now();
    const intervalMs = 250;

    while (Date.now() - startedAt < ms) {
      if (this.commentStopRequested || this.isCancellationRequested()) {
        return;
      }

      await this.browserAgent.waitForDom(
        Math.min(intervalMs, Math.max(0, ms - (Date.now() - startedAt)))
      );
    }
  }

  async expandVisibleCommentControls() {
    const maxRounds = 5;

    for (let round = 0; round < maxRounds; round += 1) {
      if (this.commentStopRequested || this.isCancellationRequested()) {
        return;
      }

      const result = await this.browserAgent.clickExpandableCommentControls(50);
      const clicked = Number(result && result.clicked ? result.clicked : 0);

      await this.browserAgent.waitForDom(clicked > 0 ? 350 : 150);

      if (clicked <= 0) {
        return;
      }
    }
  }

  skipCommentCollection() {
    this.currentSession.comments = [];
    this.markStep("comments", STEP_STATES.SKIPPED, "Skipped", 0, 0);
    this.log("Comments", "Comment text extraction skipped by user setting");
    this.emit();
  }

  async refreshEvidenceAndReport() {
    await this.runEvidenceStep();
    await this.runAiAndReportStep();
  }

  async refreshEvidenceAndManualReport() {
    await this.runEvidenceStep();
    this.renderManualReport();
  }

  async runEvidenceStep() {
    this.setState(ANALYSIS_STATES.PREPARING_EVIDENCE, "report");
    this.log("Report", "Building normalized evidence package");
    this.currentSession.evidence = buildEvidence(this.currentSession);
    this.emit();
  }

  async runAiAndReportStep(options = {}) {
    this.setState(ANALYSIS_STATES.CALLING_AI, "ai");
    this.markStep("ai", STEP_STATES.RUNNING, "Checking provider settings");
    this.log("AI", "Checking provider settings");
    const forceFinalAiAnalysis = Boolean(options.forceFinalAiAnalysis);
    const manualText = createManualAiText(this.currentSession);
    this.prepareReportForAiRun(manualText, {
      refreshManualText: options.refreshManualText !== false
    });
    this.emit();

    if (
      this.currentSession.source.platform === "bilibili" &&
      !this.hasReusableVideoText()
    ) {
      const message = "No video transcript is available for AI analysis.";
      this.addWarnings([message]);
      this.markStep("ai", STEP_STATES.WARNING, "No transcript available");
      this.setState(ANALYSIS_STATES.RENDERING_REPORT, "report");
      this.currentSession.report = {
        status: "warning",
        provider: "",
        model: "",
        markdown: manualText,
        manualText,
        structured: null,
        rawResponse: "",
        error: message
      };
      this.markStep("report", STEP_STATES.WARNING, "Transcript unavailable");
      this.emit();
      return;
    }

    const settings = this.settingsStore.readWithSecret().ai;
    const aiSettings = {
      ...settings,
      debugPayloadPath:
        process.env.INSIGHTHUB_SAVE_AI_PAYLOAD === "1"
          ? path.join(app.getPath("userData"), "debug", "last-ai-payload.json")
          : ""
    };

    if (!forceFinalAiAnalysis && aiSettings.finalAiAnalysisEnabled === false) {
      this.log("AI", "Final AI analysis skipped by user setting");
      this.markStep("ai", STEP_STATES.SKIPPED, "Skipped");
      this.setState(ANALYSIS_STATES.RENDERING_REPORT, "report");
      this.currentSession.report = {
        status: "manual",
        provider: "",
        model: "",
        markdown: manualText,
        manualText,
        structured: null,
        rawResponse: "",
        error: null
      };
      this.markStep("report", STEP_STATES.COMPLETED, "Manual text generated");
      this.emit();
      return;
    }

    if (!aiSettings.apiKey || !aiSettings.model) {
      this.addWarnings([
        "AI provider is not configured. Generated an offline evidence draft instead."
      ]);
      this.markStep("ai", STEP_STATES.WARNING, "Provider not configured");
      this.setState(ANALYSIS_STATES.RENDERING_REPORT, "report");
      this.currentSession.report = {
        status: "warning",
        provider: aiSettings.provider || "",
        model: aiSettings.model || "",
        markdown: manualText,
        manualText,
        structured: null,
        rawResponse: "",
        error: "AI provider not configured."
      };
      this.markStep("report", STEP_STATES.WARNING, "Offline draft generated");
      this.emit();
      return;
    }

    try {
      const report = await generateReport(this.currentSession, aiSettings, {
        signal: this.abortController && this.abortController.signal
      });
      this.checkCancelled();
      this.currentSession.report = {
        status: report.warning ? "warning" : "completed",
        provider: report.provider,
        model: report.model,
        markdown: report.markdown,
        manualText,
        structured: report.structured,
        rawResponse: report.rawResponse,
        error: null
      };

      if (report.warning) {
        this.addWarnings([report.warning]);
      }

      this.markStep("ai", STEP_STATES.COMPLETED, "Completed");
      this.markStep("report", STEP_STATES.COMPLETED, "Generated");
    } catch (error) {
      if (error.code === ERROR_CODES.CANCELLED || this.isCancellationRequested()) {
        throw this.createCancellationError();
      }

      this.currentSession.report = {
        ...this.currentSession.report,
        status: "failed",
        error: error.message || "AI report failed."
      };
      this.currentSession.errors.push(serializeError(error));
      this.markStep("ai", STEP_STATES.FAILED, error.message || "Failed");
      this.markStep("report", STEP_STATES.WARNING, "Evidence preserved");
    }

    this.emit();
  }

  setState(state, currentStep) {
    this.currentSession.progress.status = state;
    this.currentSession.progress.currentStep = currentStep;
    this.emit();
  }

  markStep(step, state, detail, current = null, total = null) {
    if (
      !step ||
      !this.currentSession ||
      !this.currentSession.progress ||
      !this.currentSession.progress.steps ||
      !STEP_LABELS[step]
    ) {
      return;
    }

    this.currentSession.progress.steps[step] = {
      state,
      detail,
      current,
      total,
      error: state === STEP_STATES.FAILED ? detail : null,
      label: STEP_LABELS[step] || step
    };
  }

  prepareReportForAiRun(manualText, options = {}) {
    const previousReport = this.currentSession.report || {};
    const refreshManualText = options.refreshManualText !== false;

    this.currentSession.report = {
      status: "running",
      provider: previousReport.provider || "",
      model: previousReport.model || "",
      markdown: previousReport.markdown || "",
      manualText: refreshManualText
        ? manualText
        : previousReport.manualText || manualText,
      structured: previousReport.structured || null,
      rawResponse: previousReport.rawResponse || "",
      error: null
    };
  }

  renderManualReport() {
    const previousReport = this.currentSession.report || {};
    const manualText = createManualAiText(this.currentSession);

    this.setState(ANALYSIS_STATES.RENDERING_REPORT, "report");
    this.currentSession.report = {
      status: "manual",
      provider: previousReport.provider || "",
      model: previousReport.model || "",
      markdown: manualText,
      manualText,
      structured: null,
      rawResponse: "",
      error: null
    };
    this.markStep("report", STEP_STATES.COMPLETED, "Manual text generated");
    this.emit();
  }

  clearMakeUpArtifacts(stepName) {
    if (stepName === "audio" || stepName === "video") {
      this.currentSession.videos = [];
      this.markStep("translation", STEP_STATES.PENDING, "Pending", 0, null);
    } else if (
      (stepName === "images" || stepName === "ocr") &&
      !this.hasReusableImageText()
    ) {
      this.currentSession.images = [];
    } else if (stepName === "comments") {
      this.currentSession.comments = [];
    }

    if (
      stepName !== "ai" &&
      !((stepName === "images" || stepName === "ocr") && this.hasReusableImageText())
    ) {
      this.currentSession.evidence = [];
    }
  }

  clearManualRunArtifacts(stepName) {
    if (stepName === "audio" || stepName === "video") {
      this.currentSession.videos = [];
      this.markStep("translation", STEP_STATES.PENDING, "Pending", 0, null);
    } else if (stepName === "images") {
      this.currentSession.images = [];
      this.markStep("ocr", STEP_STATES.PENDING, "Pending", 0, null);
    } else if (stepName === "ocr") {
      this.currentSession.images = (this.currentSession.images || []).map((image) => ({
        ...image,
        ocrStatus: "pending",
        ocrText: "",
        analysisStatus: "pending",
        analysisText: "",
        imageAnalysis: null,
        error: null
      }));
    } else if (stepName === "comments") {
      this.currentSession.comments = [];
    }

    if (stepName !== "ai") {
      this.currentSession.evidence = [];
    }
  }

  cleanupCurrentSessionMaterial() {
    if (!this.currentSession) {
      return;
    }

    for (const video of this.currentSession.videos || []) {
      this.cleanupVideoMaterial(video);
    }

    for (const image of this.currentSession.images || []) {
      this.cleanupImageMaterial(image);
    }
  }

  hasFinishedStep(stepName) {
    const step =
      this.currentSession &&
      this.currentSession.progress &&
      this.currentSession.progress.steps
        ? this.currentSession.progress.steps[stepName]
        : null;

    return Boolean(
      step &&
        [
          STEP_STATES.COMPLETED,
          STEP_STATES.PARTIAL,
          STEP_STATES.WARNING,
          STEP_STATES.FAILED,
          STEP_STATES.CANCELLED
        ].includes(step.state)
    );
  }

  hasReusableVideoText() {
    return (this.currentSession.videos || []).some((video) => {
      return String(video.transcriptionText || "").trim();
    });
  }

  hasReusableImageText() {
    return (this.currentSession.images || []).some((image) => {
      const analysis = image.imageAnalysis || {};

      return String(
        image.ocrText ||
          image.analysisText ||
          analysis.ocrText ||
          analysis.visualDescription ||
          ""
      ).trim();
    });
  }

  addWarnings(warnings) {
    for (const warning of warnings || []) {
      if (warning && !this.currentSession.warnings.includes(warning)) {
        this.currentSession.warnings.push(warning);
      }
    }
  }

  log(category, message, data = null) {
    if (!this.currentSession) {
      return;
    }

    this.currentSession.logs.push({
      at: new Date().toISOString(),
      category: `[${category}]`,
      message,
      data
    });
    console.log(`[${category}] ${message}`);
  }

  emit() {
    if (typeof this.sendUpdate === "function" && this.currentSession) {
      this.sendUpdate(cloneSerializable(this.currentSession));
    }
  }
}

function isSafeVideoTempPath(value) {
  return (
    isSafeTempPath(value, "insighthub-audio-") ||
    isSafeTempPath(value, "insighthub-video-") ||
    isSafeTempPath(value, "insighthub-bilibili-")
  );
}

function createAudioState(overrides = {}) {
  return {
    status: "idle",
    cacheAvailable: false,
    sizeBytes: 0,
    format: "",
    sourceKind: "",
    error: null,
    ...overrides
  };
}

function stripPrivateMediaPaths(video = {}) {
  return {
    ...video,
    localPath: "",
    cleanupPath: "",
    sourceUrl: ""
  };
}

function createMediaPageKey(value) {
  const text = String(value || "").trim();

  if (!text || text === "about:blank") {
    return "";
  }

  try {
    const url = new URL(text);
    const hostname = url.hostname.toLowerCase();
    const bilibiliVideo = url.pathname.match(/\/video\/(BV[\w]+|av\d+)/i);

    if (/(^|\.)bilibili\.com$/.test(hostname) && bilibiliVideo) {
      return `bilibili:${bilibiliVideo[1].toLowerCase()}:p=${url.searchParams.get("p") || "1"}`;
    }

    const bilibiliEpisode = url.pathname.match(/\/bangumi\/play\/(ep\d+|ss\d+)/i);

    if (/(^|\.)bilibili\.com$/.test(hostname) && bilibiliEpisode) {
      return `bilibili:${bilibiliEpisode[1].toLowerCase()}`;
    }

    const xiaohongshuNote = url.pathname.match(
      /\/(?:explore|discovery\/item)\/([a-z\d]+)/i
    );

    if (/(^|\.)xiaohongshu\.com$/.test(hostname) && xiaohongshuNote) {
      return `xiaohongshu:${xiaohongshuNote[1].toLowerCase()}`;
    }

    url.hash = "";
    for (const name of [
      "spm_id_from",
      "vd_source",
      "share_source",
      "share_medium",
      "share_plat",
      "share_session_id",
      "xsec_source",
      "xsec_token"
    ]) {
      url.searchParams.delete(name);
    }
    url.searchParams.sort();
    return url.toString();
  } catch {
    return text.split("#", 1)[0];
  }
}

function formatBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function cleanupStaleAudioCacheDirectories(options = {}) {
  const tempRoot = path.resolve(options.tempRoot || os.tmpdir());
  const maxAgeMs = Number.isFinite(options.maxAgeMs)
    ? Math.max(0, options.maxAgeMs)
    : 24 * 60 * 60 * 1000;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const prefixes = ["insighthub-audio-", "insighthub-bilibili-"];
  const removed = [];

  let entries = [];

  try {
    entries = fs.readdirSync(tempRoot, { withFileTypes: true });
  } catch {
    return removed;
  }

  for (const entry of entries) {
    if (
      !entry.isDirectory() ||
      !prefixes.some((prefix) => entry.name.startsWith(prefix))
    ) {
      continue;
    }

    const entryPath = path.join(tempRoot, entry.name);
    let modifiedAt = now;

    try {
      modifiedAt = fs.statSync(entryPath).mtimeMs;
    } catch {
      continue;
    }

    if (now - modifiedAt < maxAgeMs) {
      continue;
    }

    try {
      fs.rmSync(entryPath, { recursive: true, force: true });
      removed.push(entryPath);
    } catch {
      // A live process may still own the directory; leave it for a later launch.
    }
  }

  return removed;
}

function isSafeImageTempPath(value) {
  return isSafeTempPath(value, "insighthub-image-");
}

function formatVideoTranscriptionProgress(progress) {
  const data = progress && typeof progress === "object" ? progress : {};
  const current = Number(data.current);
  const total = Number(data.total);

  if (
    data.stage === "transcribing" &&
    Number.isFinite(current) &&
    Number.isFinite(total) &&
    total > 0
  ) {
    const percent = Math.max(0, Math.min(100, Math.round((current / total) * 100)));
    return `Transcribing video audio ${percent}%`;
  }

  return data.message || "Running local speech recognition";
}

function formatTranslationProgress(progress) {
  const data = progress && typeof progress === "object" ? progress : {};
  const current = Number(data.current);
  const total = Number(data.total);

  if (
    Number.isFinite(current) &&
    Number.isFinite(total) &&
    total > 0 &&
    ["translating", "chunk_completed", "retrying"].includes(data.stage)
  ) {
    return `Translating transcript ${Math.min(current, total)} / ${total}`;
  }

  const messages = {
    analyzing_text: "Analyzing transcript for translation",
    text_analyzed: Number.isFinite(total) && total > 0
      ? `Transcript split into ${total} chunks`
      : "Transcript chunking completed",
    loading_model: "Loading local translation model",
    model_loaded: "Translation model loaded",
    resuming: "Resuming transcript translation",
    merging: "Merging Chinese transcript",
    completed: "Transcript translation completed",
    releasing_provider: "Releasing translation model"
  };

  return messages[data.stage] || data.message || "Translating transcript";
}

function getVideoResultState(video) {
  const hasTranscript = Boolean(
    String(video && video.transcriptionText || "").trim()
  );
  const translation = video && video.translation;

  if (!hasTranscript || (translation && translation.status === "failed")) {
    return "warning";
  }

  return "completed";
}

function normalizeProgressNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeTranslationMaxOutputTokens(value) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : 2200;
}

function getCommentCollectionTiming(settings = {}) {
  const speedKey =
    Object.prototype.hasOwnProperty.call(
      COMMENT_COLLECTION_SPEED_PROFILES,
      settings.commentCollectionSpeed
    )
      ? settings.commentCollectionSpeed
      : "fast";
  const profile = COMMENT_COLLECTION_SPEED_PROFILES[speedKey];
  const idleWaitMs = Math.max(160, getRangeMin(profile.roundPauseMs, 300));
  const waitIntervalMs = Math.max(100, getRangeMin(profile.waitIntervalMs, 180));
  const loadMoreWaitMs = Math.max(1400, getRangeMin(profile.burstPauseMs, 1800));

  return {
    label: profile.label || speedKey,
    scrollStepPx: Math.max(520, getRangeMax(profile.scrollStepPx, 1200)),
    progressWaitMs: Math.max(600, getRangeMax(profile.roundPauseMs, 700)),
    idleWaitMs,
    waitIntervalMs,
    loadMoreWaitMs,
    loadingWaitMs: Math.min(
      BROWSER_AGENT_LIMITS.commentLoadingWaitMs,
      Math.max(4500, loadMoreWaitMs)
    )
  };
}

function getRangeMin(range, fallback) {
  if (!Array.isArray(range) || range.length === 0) {
    return fallback;
  }

  const values = range.map(Number).filter(Number.isFinite);

  return values.length ? Math.min(...values) : fallback;
}

function getRangeMax(range, fallback) {
  if (!Array.isArray(range) || range.length === 0) {
    return fallback;
  }

  const values = range.map(Number).filter(Number.isFinite);

  return values.length ? Math.max(...values) : fallback;
}

function getVideoTranscriptionEngine(settings = {}) {
  return settings.videoTranscriptionEngine === "whisper" ? "whisper" : "sensevoice";
}

function getVideoTranscriptionModel(settings = {}) {
  return getVideoTranscriptionEngine(settings) === "whisper"
    ? settings.whisperModelPath || "mlx-community/whisper-medium-mlx"
    : settings.senseVoiceModelPath || "iic/SenseVoiceSmall";
}

function normalizeAnalysisPlatform(value) {
  return String(value || "").toLowerCase() === "bilibili"
    ? "bilibili"
    : "xiaohongshu";
}

function createPublicMediaCandidates(candidates) {
  return (candidates || []).map((item) => ({
    id: item.id,
    kind: item.kind,
    qualityId: item.qualityId,
    width: item.width,
    height: item.height,
    bandwidth: item.bandwidth,
    codecs: item.codecs,
    mimeType: item.mimeType,
    ext: item.ext,
    frameRate: item.frameRate,
    size: item.size,
    sizeEstimated: Boolean(item.sizeEstimated),
    sizeProbeFailed: Boolean(item.sizeProbeFailed),
    durationMs: item.durationMs,
    source: item.source
  }));
}

function isBilibiliUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return /(^|\.)bilibili\.com$|(^|\.)b23\.tv$/.test(hostname);
  } catch {
    return false;
  }
}

function getVideoTranscriptionLogSettings(settings = {}, engine) {
  if (engine === "whisper") {
    return {
      engine,
      pythonPath:
        settings.whisperPythonPath ||
        getAppResourcePath(".venv-whisper", "bin", "python"),
      modelPath: settings.whisperModelPath || "mlx-community/whisper-medium-mlx",
      language: settings.whisperLanguage || "auto"
    };
  }

  return {
    engine,
    pythonPath:
      settings.senseVoicePythonPath ||
      getAppResourcePath(".venv-sensevoice", "bin", "python"),
    modelPath: settings.senseVoiceModelPath || "iic/SenseVoiceSmall",
    language: settings.senseVoiceLanguage || "auto",
    device: settings.senseVoiceDevice || "cpu"
  };
}

function isSafeTempPath(value, prefix) {
  const tempRoot = fs.realpathSync(os.tmpdir());
  const target = path.resolve(String(value || ""));
  let parent = "";

  try {
    parent = fs.realpathSync(path.dirname(target));
  } catch {
    parent = path.dirname(target);
  }

  return (
    path.basename(target).startsWith(prefix) &&
    parent === tempRoot
  );
}

module.exports = {
  AnalysisController,
  cleanupStaleAudioCacheDirectories,
  createAudioState,
  createMediaPageKey,
  createPublicMediaCandidates,
  formatVideoTranscriptionProgress,
  isBilibiliUrl,
  isSafeImageTempPath,
  isSafeVideoTempPath,
  normalizeAnalysisPlatform
};
