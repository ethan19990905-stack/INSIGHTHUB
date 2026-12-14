const {
  BROWSER_AGENT_LIMITS
} = require("../shared/constants");
const {
  isBlockedBilibiliResourceUrl
} = require("../extraction/bilibili-media-parser");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Readable, Transform } = require("stream");
const { pipeline } = require("stream/promises");
const { getBundledExecutable } = require("../shared/app-paths");

class BrowserAgent {
  constructor(getWebContents) {
    this.getWebContents = getWebContents;
  }

  get webContents() {
    const webContents = this.getWebContents();

    if (!webContents || webContents.isDestroyed()) {
      throw new Error("Browser view is not available.");
    }

    return webContents;
  }

  async execute(script) {
    return this.webContents.executeJavaScript(script);
  }

  async scrollCommentsOnce(options = {}) {
    const shouldStop = typeof options.shouldStop === "function"
      ? options.shouldStop
      : () => false;

    if (shouldStop()) {
      const snapshot = await this.getCommentScrollSnapshot();

      return createCommentScrollResult(snapshot, snapshot, {
        domScroll: true,
        stopped: true
      });
    }

    return {
      ...(await this.execute(createCommentScrollScript({
        stepPx: options.stepPx
      }))),
      domScroll: true
    };
  }

  async focusCommentScrollContainer() {
    return this.execute(createCommentFocusScript());
  }

  async restoreCommentScrollTop(options = {}) {
    const shouldStop = typeof options.shouldStop === "function"
      ? options.shouldStop
      : () => false;

    if (shouldStop()) {
      const snapshot = await this.getCommentScrollSnapshot();

      return createCommentScrollResult(snapshot, snapshot, {
        domScroll: true,
        stopped: true
      });
    }

    return {
      ...(await this.execute(createCommentReturnToTopScript())),
      domScroll: true
    };
  }

  async getCommentScrollSnapshot() {
    return this.execute(createCommentScrollSnapshotScript());
  }

  async clickCommentScrollContainer() {
    const snapshot = await this.getCommentScrollSnapshot();
    const rect = snapshot && snapshot.rect;

    if (!snapshot || !snapshot.containerFound || !rect || !rect.width || !rect.height) {
      return {
        clicked: false,
        containerFound: Boolean(snapshot && snapshot.containerFound)
      };
    }

    const x = Math.max(1, Math.round(Number(rect.x || 0) + Number(rect.width || 0) / 2));
    const y = Math.max(1, Math.round(Number(rect.y || 0) + Number(rect.height || 0) / 2));

    this.webContents.sendInputEvent({
      type: "mouseDown",
      x,
      y,
      button: "left",
      clickCount: 1
    });
    this.webContents.sendInputEvent({
      type: "mouseUp",
      x,
      y,
      button: "left",
      clickCount: 1
    });

    await this.focusCommentScrollContainer();

    return {
      clicked: true,
      containerFound: true,
      x,
      y,
      descriptor: snapshot.descriptor
    };
  }

  async waitForCommentScrollProgress(previousSnapshot, options = {}) {
    const timeoutMs = Number(options.timeoutMs || 4200);
    const loadingTimeoutMs = Number(options.loadingTimeoutMs || 12000);
    const intervalMs = Number(options.intervalMs || 300);
    const shouldStop = typeof options.shouldStop === "function"
      ? options.shouldStop
      : () => false;
    const startedAt = Date.now();
    let latest = null;

    while (
      Date.now() - startedAt < timeoutMs ||
      (latest && latest.isLoading && Date.now() - startedAt < loadingTimeoutMs)
    ) {
      if (shouldStop()) {
        return {
          changed: false,
          stopped: true,
          snapshot: latest || (await this.getCommentScrollSnapshot())
        };
      }

      latest = await this.getCommentScrollSnapshot();

      if (hasCommentScrollProgress(previousSnapshot, latest)) {
        const elapsedMs = Date.now() - startedAt;

        if (
          !latest.isLoading &&
          (hasCommentContentProgress(previousSnapshot, latest) || elapsedMs >= timeoutMs)
        ) {
          return {
            changed: true,
            snapshot: latest
          };
        }
      }

      await this.waitForDom(intervalMs);
    }

    return {
      changed: hasCommentScrollProgress(previousSnapshot, latest),
      snapshot: latest || (await this.getCommentScrollSnapshot())
    };
  }

  async clickExpandableCommentControls(limit = 12) {
    return this.execute(`
      (() => {
        const limit = ${JSON.stringify(limit)};
        const labels = [
          "展开",
          "展开更多",
          "展开全文",
          "查看全文",
          "展开全部",
          "展开回复",
          "展开更多回复",
          "展开更多评论",
          "查看更多回复",
          "查看更多评论",
          "查看全部回复",
          "查看全部评论",
          "更多回复"
        ];
        const expandablePatterns = [
          /^展开\\s*\\d+\\s*条?(回复|评论)?$/,
          /^展开(剩余|更多|全部)?\\s*\\d*\\s*条?(回复|评论)$/,
          /^查看(剩余|更多|全部)?\\s*\\d*\\s*条?(回复|评论)$/,
          /^(展开|查看)(全文|更多|剩余内容)$/,
          /^(查看|查看更多|查看全部|展开|展开更多).{0,16}(回复|评论)$/
        ];

        function cleanText(value) {
          return String(value || "").replace(/\\s+/g, " ").trim();
        }

        function isVisible(element) {
          if (!element || element.nodeType !== 1) {
            return false;
          }

          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element);

          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden"
          );
        }

        function getControlText(element) {
          return cleanText(
            element.innerText ||
              element.textContent ||
              element.getAttribute("aria-label") ||
              element.getAttribute("title")
          );
        }

        function isExpandableControl(element) {
          if (!isVisible(element)) {
            return false;
          }

          const text = getControlText(element);

          if (!text || text.length > 80) {
            return false;
          }

          if (/(关注|点赞|分享|收藏|举报|收起|已展开)/.test(text)) {
            return false;
          }

          return (
            labels.some((label) => text.includes(label)) ||
            expandablePatterns.some((pattern) => pattern.test(text))
          );
        }

        const containers = Array.from(document.querySelectorAll(
          "[class*='comment' i], [aria-label*='评论'], aside, main"
        ));
        const container = containers.find((element) => {
          const text = cleanText(element.innerText || element.textContent);
          return text.includes("评论") && text.length > 20;
        });

        if (!container) {
          return {
            clicked: 0,
            containerFound: false
          };
        }

        const seen = new Set();
        const controls = Array.from(
          container.querySelectorAll("button, a, [role='button'], span, div")
        )
          .filter(isExpandableControl)
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const key = [
              getControlText(element),
              Math.round(rect.left),
              Math.round(rect.top),
              Math.round(rect.width),
              Math.round(rect.height)
            ].join("|");

            if (seen.has(key)) {
              return false;
            }

            seen.add(key);
            return true;
          })
          .slice(0, limit);

        let clicked = 0;

        for (const control of controls) {
          try {
            control.click();
            clicked += 1;
          } catch {
            // Continue with other visible controls.
          }
        }

        return {
          clicked,
          containerFound: true
        };
      })();
    `);
  }

  async clickCommentLoadMoreControls(limit = 3) {
    return this.execute(`
      (() => {
        ${createCommentScrollDomHelpers()}

        const limit = ${JSON.stringify(limit)};
        const container = findBestCommentScrollContainer();

        if (!container) {
          return {
            clicked: 0,
            containerFound: false,
            labels: []
          };
        }

        const loadMorePatterns = [
          /^(加载更多|点击加载更多|查看更多评论|展开更多评论|继续查看|重试)$/,
          /^(查看更多|展开更多).{0,12}评论$/,
          /^(加载|查看|展开).{0,12}(更多|剩余).{0,12}(评论|回复)?$/,
          /^(retry|load more|show more|view more)$/i
        ];
        const ignoredPattern = /(关注|点赞|分享|收藏|举报|收起|已展开)/;
        const seen = new Set();
        const controls = Array.from(
          container.querySelectorAll("button, a, [role='button'], span, div")
        )
          .filter((element) => {
            if (!isVisible(element)) {
              return false;
            }

            const text = cleanText(
              element.innerText ||
                element.textContent ||
                element.getAttribute("aria-label") ||
                element.getAttribute("title")
            );

            if (!text || text.length > 60 || ignoredPattern.test(text)) {
              return false;
            }

            return loadMorePatterns.some((pattern) => pattern.test(text));
          })
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const text = cleanText(element.innerText || element.textContent);
            const key = [
              text,
              Math.round(rect.left),
              Math.round(rect.top),
              Math.round(rect.width),
              Math.round(rect.height)
            ].join("|");

            if (seen.has(key)) {
              return false;
            }

            seen.add(key);
            return true;
          })
          .slice(0, limit);

        const labels = [];
        let clicked = 0;

        for (const control of controls) {
          const text = cleanText(control.innerText || control.textContent);

          try {
            control.click();
            clicked += 1;
            labels.push(text);
          } catch {
            // Continue with other visible controls.
          }
        }

        return {
          clicked,
          containerFound: true,
          labels
        };
      })();
    `);
  }

  async jitterCommentScroll(options = {}) {
    const shouldStop = typeof options.shouldStop === "function"
      ? options.shouldStop
      : () => false;

    if (shouldStop()) {
      const snapshot = await this.getCommentScrollSnapshot();

      return createCommentScrollResult(snapshot, snapshot, {
        domScroll: true,
        jittered: false,
        stopped: true
      });
    }

    return {
      ...(await this.execute(createCommentJitterScrollScript())),
      domScroll: true,
      jittered: true
    };
  }

  async waitForDom(ms = BROWSER_AGENT_LIMITS.domWaitMs) {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  async waitForSnapshotChange(snapshotScript, previousSignature, options = {}) {
    const timeoutMs = Number(options.timeoutMs || 5000);
    const intervalMs = Number(options.intervalMs || 250);
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
      const snapshot = await this.execute(snapshotScript);

      if (
        snapshot &&
        snapshot.imageFound &&
        snapshot.imageLoaded !== false &&
        snapshot.signature &&
        snapshot.signature !== previousSignature
      ) {
        return {
          changed: true,
          snapshot
        };
      }

      await this.waitForDom(intervalMs);
    }

    return {
      changed: false,
      snapshot: await this.execute(snapshotScript)
    };
  }

  async waitForSnapshotLoad(snapshotScript, signature, options = {}) {
    const timeoutMs = Number(options.timeoutMs || 5000);
    const intervalMs = Number(options.intervalMs || 250);
    const renderSettleMs = Number(options.renderSettleMs || 450);
    const startedAt = Date.now();
    let latest = null;

    while (Date.now() - startedAt < timeoutMs) {
      latest = await this.execute(snapshotScript);

      if (
        latest &&
        latest.imageFound &&
        latest.imageLoaded !== false &&
        (!signature || latest.signature === signature)
      ) {
        await this.waitForDom(renderSettleMs);

        const settled = await this.execute(snapshotScript);

        if (
          settled &&
          settled.imageFound &&
          settled.imageLoaded !== false &&
          (!signature || settled.signature === signature)
        ) {
          return {
            ...settled,
            renderSettled: true
          };
        }

        return {
          ...latest,
          renderSettled: true
        };
      }

      await this.waitForDom(intervalMs);
    }

    return latest || (await this.execute(snapshotScript));
  }

  async openImageViewer(snapshotScript) {
    const before = await this.execute(snapshotScript);

    if (!before || !before.imageFound || !before.rect) {
      return {
        opened: false,
        snapshot: before,
        reason: "image-not-found"
      };
    }

    this.webContents.focus();
    await this.clickRectCenter(before.rect);
    await this.waitForDom(900);

    const changed = await this.waitForSnapshotChange(
      snapshotScript,
      before.signature,
      {
        timeoutMs: 2600,
        intervalMs: 200
      }
    );

    const snapshot = changed.snapshot || (await this.execute(snapshotScript));
    const viewerOpened = isLikelyImageViewerTransition(before, snapshot, changed.changed);

    return {
      opened: Boolean(snapshot && snapshot.imageFound),
      viewerOpened,
      snapshot,
      reason: viewerOpened
        ? "opened-image-viewer"
        : changed.changed
          ? "image-click-did-not-open-viewer"
          : "image-clicked"
    };
  }

  async advanceCarousel(snapshot = {}, snapshotScript = "") {
    this.webContents.focus();

    let currentSnapshot = snapshot;

    if (snapshotScript && currentSnapshot.signature && currentSnapshot.imageLoaded === false) {
      currentSnapshot = await this.waitForSnapshotLoad(
        snapshotScript,
        currentSnapshot.signature,
        {
          timeoutMs: 8000,
          intervalMs: 200
        }
      );

      if (!currentSnapshot || currentSnapshot.imageLoaded === false) {
        return {
          clicked: false,
          changed: false,
          reason: "current-image-not-loaded",
          snapshot: currentSnapshot || snapshot
        };
      }
    }

    await this.pressRightArrow();

    if (!snapshotScript || !currentSnapshot.signature) {
      return {
        clicked: true,
        changed: false,
        reason: "keyboard-arrow-right"
      };
    }

    const changed = await this.waitForSnapshotChange(
      snapshotScript,
      currentSnapshot.signature,
      {
        timeoutMs: 4000,
        intervalMs: 200
      }
    );

    if (changed.changed) {
      const loadedSnapshot = await this.waitForSnapshotLoad(
        snapshotScript,
        changed.snapshot && changed.snapshot.signature,
        {
          timeoutMs: 6000,
          intervalMs: 200
        }
      );

      return {
        clicked: true,
        changed: true,
        reason: "keyboard-arrow-right",
        snapshot: loadedSnapshot || changed.snapshot
      };
    }

    return {
      clicked: true,
      changed: false,
      reason: "keyboard-arrow-right",
      snapshot: changed.snapshot
    };
  }

  async closeImageViewer(snapshot = {}, snapshotScript = "", options = {}) {
    if (options.viewerOpened === false) {
      return {
        closed: false,
        reason: "viewer-was-not-opened"
      };
    }

    const wasViewer =
      snapshot &&
      snapshot.debug &&
      snapshot.debug.isViewerRoot;

    if (!wasViewer) {
      return {
        closed: false,
        reason: "viewer-not-detected"
      };
    }

    this.webContents.focus();

    await this.pressEscape();
    await this.waitForDom(500);

    if (snapshotScript) {
      const afterEscape = await this.execute(snapshotScript);
      const stillViewer =
        afterEscape &&
        afterEscape.debug &&
        afterEscape.debug.isViewerRoot;

      if (!stillViewer) {
        return {
          closed: true,
          reason: "pressed-escape"
        };
      }

      return {
        closed: false,
        reason: "escape-viewer-still-detected"
      };
    }

    return {
      closed: true,
      reason: "pressed-escape"
    };
  }

  async clickRectCenter(rect) {
    return this.clickRectPoint(rect, 0.5, 0.5);
  }

  async clickRectPoint(rect, xRatio, yRatio) {
    const x = Math.round(rect.x + rect.width * xRatio);
    const y = Math.round(rect.y + rect.height * yRatio);

    this.webContents.sendInputEvent({
      type: "mouseMove",
      x,
      y
    });
    await this.waitForDom(40);
    this.webContents.sendInputEvent({
      type: "mouseDown",
      x,
      y,
      button: "left",
      clickCount: 1
    });
    await this.waitForDom(70);
    this.webContents.sendInputEvent({
      type: "mouseUp",
      x,
      y,
      button: "left",
      clickCount: 1
    });
  }

  async pressRightArrow() {
    this.webContents.sendInputEvent({
      type: "keyDown",
      keyCode: "Right"
    });
    await this.waitForDom(60);
    this.webContents.sendInputEvent({
      type: "keyUp",
      keyCode: "Right"
    });
  }

  async pressEscape() {
    this.webContents.sendInputEvent({
      type: "keyDown",
      keyCode: "Escape"
    });
    await this.waitForDom(60);
    this.webContents.sendInputEvent({
      type: "keyUp",
      keyCode: "Escape"
    });
  }

  async dragLeft(rect) {
    const y = Math.round(rect.y + rect.height / 2);
    const startX = Math.round(rect.x + rect.width * 0.82);
    const endX = Math.round(rect.x + rect.width * 0.18);
    const steps = 10;

    this.webContents.sendInputEvent({
      type: "mouseMove",
      x: startX,
      y
    });
    await this.waitForDom(40);
    this.webContents.sendInputEvent({
      type: "mouseDown",
      x: startX,
      y,
      button: "left",
      clickCount: 1
    });

    for (let step = 1; step <= steps; step += 1) {
      const x = Math.round(startX + ((endX - startX) * step) / steps);

      await this.waitForDom(28);
      this.webContents.sendInputEvent({
        type: "mouseMove",
        x,
        y,
        button: "left"
      });
    }

    this.webContents.sendInputEvent({
      type: "mouseUp",
      x: endX,
      y,
      button: "left",
      clickCount: 1
    });
  }

  async wheelHorizontal(rect) {
    const x = Math.round(rect.x + rect.width / 2);
    const y = Math.round(rect.y + rect.height / 2);

    this.webContents.sendInputEvent({
      type: "mouseWheel",
      x,
      y,
      deltaX: 900,
      deltaY: 0,
      canScroll: true
    });
    await this.waitForDom(120);
  }

  async materializeImage(image) {
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "insighthub-image-")
    );
    const basePath = path.join(tempDir, `image-${image.index + 1}`);

    if (image.resolvedSrc && /^https?:\/\//i.test(image.resolvedSrc)) {
      try {
        const response = await this.webContents.session.fetch(image.resolvedSrc, {
          headers: {
            referer: this.webContents.getURL(),
            "user-agent": this.webContents.getUserAgent()
          }
        });

        if (!response.ok) {
          throw new Error(`Image download returned HTTP ${response.status}.`);
        }

        const contentType = response.headers.get("content-type") || "";

        if (!contentType.startsWith("image/")) {
          throw new Error(`Downloaded resource was not an image: ${contentType}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        const extension = extensionFromContentType(contentType);
        const filePath = `${basePath}.${extension}`;
        fs.writeFileSync(filePath, Buffer.from(arrayBuffer));

        return {
          success: true,
          filePath,
          cleanupPath: tempDir,
          method: "session-fetch",
          error: null
        };
      } catch (error) {
        console.warn(
          `[Images] Direct download failed for image ${image.index + 1}: ${error.message}`
        );
      }
    }

    if (image.rect) {
      try {
        const filePath = `${basePath}.png`;
        await this.waitForDom(450);
        const png = await this.captureRect(image.rect);
        fs.writeFileSync(filePath, png);

        return {
          success: true,
          filePath,
          cleanupPath: tempDir,
          method: "visible-region-screenshot",
          error: null
        };
      } catch (error) {
        return {
          success: false,
          filePath: "",
          cleanupPath: tempDir,
          method: "failed",
          error: error.message || "Image screenshot fallback failed."
        };
      }
    }

    return {
      success: false,
      filePath: "",
      cleanupPath: tempDir,
      method: "failed",
      error: "Image has no downloadable URL or visible rectangle."
    };
  }

  async materializeVideo(video, options = {}) {
    const signal = options.signal || null;
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "insighthub-video-")
    );
    const filePath = path.join(tempDir, `video-${video.index + 1}.mp4`);
    const candidateItems = normalizeVideoCandidates(video);
    const directCandidate = selectBestVideoCandidate(candidateItems);
    const directUrl = directCandidate ? directCandidate.url : "";

    if (signal && signal.aborted) {
      return createCancelledVideoMaterialization(tempDir);
    }

    if (!directUrl) {
      return {
        success: false,
        filePath: "",
        cleanupPath: tempDir,
        method: "failed",
        error:
          candidateItems.length > 0
            ? `Video only exposed non-downloadable URLs: ${candidateItems.map((item) => item.url).slice(0, 3).join(", ")}`
            : "Video has no downloadable HTTP(S) source URL."
      };
    }

    if (/\.m3u8(?:$|\?)/i.test(directUrl)) {
      return this.materializeVideoWithFfmpeg(
        directCandidate,
        filePath,
        tempDir,
        {
          signal
        }
      );
    }

    try {
      const response = await this.webContents.session.fetch(directUrl, {
        signal,
        headers: this.createVideoRequestHeaders(directCandidate)
      });

      if (signal && signal.aborted) {
        return createCancelledVideoMaterialization(tempDir);
      }

      if (!response.ok) {
        throw new Error(`Video download returned HTTP ${response.status}.`);
      }

      const contentType = response.headers.get("content-type") || "";

      if (
        contentType &&
        !contentType.startsWith("video/") &&
        !contentType.includes("octet-stream") &&
        !/mpegurl|application\/vnd\.apple/i.test(contentType)
      ) {
        throw new Error(`Downloaded resource was not a video: ${contentType}`);
      }

      if (/mpegurl|application\/vnd\.apple/i.test(contentType)) {
        return this.materializeVideoWithFfmpeg(
          directCandidate,
          filePath,
          tempDir,
          {
            signal
          }
        );
      }

      const arrayBuffer = await response.arrayBuffer();
      if (signal && signal.aborted) {
        return createCancelledVideoMaterialization(tempDir);
      }

      fs.writeFileSync(filePath, Buffer.from(arrayBuffer));

      return {
        success: true,
        filePath,
        cleanupPath: tempDir,
        method: "session-fetch",
        sourceUrl: directUrl,
        source: directCandidate.source || "browser",
        error: null
      };
    } catch (error) {
      if (signal && signal.aborted) {
        return createCancelledVideoMaterialization(tempDir);
      }

      return {
        ...(await this.materializeVideoWithFfmpeg(
          directCandidate,
          filePath,
          tempDir,
          {
            signal
          }
        )),
        fetchError: error.message || "Video download failed."
      };
    }
  }

  async materializeAudio(video, options = {}) {
    const signal = options.signal || null;
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "insighthub-audio-")
    );
    const filePath = path.join(tempDir, `audio-${video.index + 1}.wav`);
    const candidateItems = normalizeVideoCandidates(video);
    const candidate = selectBestVideoCandidate(candidateItems);

    if (signal && signal.aborted) {
      return createCancelledVideoMaterialization(tempDir);
    }

    if (!candidate || !candidate.url) {
      return {
        success: false,
        filePath: "",
        cleanupPath: tempDir,
        method: "failed",
        sourceUrl: "",
        error: candidateItems.length > 0
          ? "The page exposed media URLs, but none can be used to prepare audio."
          : "The video has no downloadable HTTP(S) source URL."
      };
    }

    return this.materializeAudioWithFfmpeg(
      candidate,
      filePath,
      tempDir,
      { signal }
    );
  }

  async materializeBilibiliSelection(selection, options = {}) {
    const signal = options.signal || null;
    const onProgress = typeof options.onProgress === "function"
      ? options.onProgress
      : () => {};
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "insighthub-bilibili-")
    );
    const candidate = selection && selection.candidate;

    if (signal && signal.aborted) {
      return createCancelledVideoMaterialization(tempDir);
    }

    if (candidate && candidate.kind === "video") {
      const audioCandidate = selection && selection.companionAudio;

      if (!audioCandidate) {
        return {
          success: false,
          filePath: "",
          cleanupPath: tempDir,
          method: "failed",
          sourceUrl: candidate.url || "",
          error: "The selected video resource requires a companion audio track."
        };
      }

      const videoPath = path.join(tempDir, "video.mp4");
      const audioPath = path.join(tempDir, "audio.m4a");
      const outputPath = path.join(tempDir, "media.mp4");
      safelyReportMediaProgress(onProgress, { stage: "downloading" });
      const [videoResult, audioResult] = await Promise.all([
        this.downloadMediaCandidate(candidate, videoPath, {
          signal,
          onProgress
        }).then(
          (result) => {
            if (result.success) {
              safelyReportMediaProgress(onProgress, {
                stage: "video_downloaded"
              });
            }
            return result;
          }
        ),
        this.downloadMediaCandidate(audioCandidate, audioPath, {
          signal,
          onProgress
        }).then(
          (result) => {
            if (result.success) {
              safelyReportMediaProgress(onProgress, {
                stage: "audio_downloaded"
              });
            }
            return result;
          }
        )
      ]);

      if (!videoResult.success || !audioResult.success) {
        return {
          success: false,
          filePath: "",
          cleanupPath: tempDir,
          method: "failed",
          sourceUrl: candidate.url || "",
          error: [
            videoResult.success ? "" : videoResult.error,
            audioResult.success ? "" : audioResult.error
          ].filter(Boolean).join(" | ") || "Selected media download failed."
        };
      }

      safelyReportMediaProgress(onProgress, { stage: "merging" });
      const muxed = await muxMediaFiles(videoPath, audioPath, outputPath, {
        signal
      });

      return {
        ...muxed,
        cleanupPath: tempDir,
        sourceUrl: candidate.url || "",
        mediaKind: "video_with_audio"
      };
    }

    if (candidate && ["audio", "muxed"].includes(candidate.kind)) {
      const fallbackExtension = candidate.kind === "audio" ? "m4a" : "mp4";
      const extension = getMaterializedExtension(candidate, fallbackExtension);
      const filePath = path.join(tempDir, `media.${extension}`);
      safelyReportMediaProgress(onProgress, { stage: "muxed_downloading" });
      const result = await this.downloadMediaCandidate(candidate, filePath, {
        signal,
        onProgress
      });

      return {
        ...result,
        cleanupPath: tempDir,
        sourceUrl: candidate.url || "",
        mediaKind: candidate.kind
      };
    }

    return {
      success: false,
      filePath: "",
      cleanupPath: tempDir,
      method: "failed",
      sourceUrl: "",
      error: "No supported Bilibili media selection was provided."
    };
  }

  async probeBilibiliMediaCandidates(candidates, options = {}) {
    const input = Array.isArray(candidates) ? candidates : [];
    const results = new Array(input.length);
    const concurrency = Math.min(5, Math.max(1, input.length));
    let nextIndex = 0;

    const worker = async () => {
      while (nextIndex < input.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await this.probeBilibiliMediaCandidate(
          input[index],
          options
        );
      }
    };

    await Promise.all(Array.from({ length: concurrency }, worker));

    return results.filter(Boolean);
  }

  async probeBilibiliMediaCandidate(candidate, options = {}) {
    const signal = options.signal || null;
    const timeoutMs = Number(options.timeoutMs || 5000);
    const urls = Array.from(new Set([
      candidate && candidate.url,
      ...((candidate && candidate.backupUrls) || [])
    ].filter((url) =>
      /^https?:\/\//i.test(url) && !isBlockedBilibiliResourceUrl(url)
    )));

    for (const url of urls) {
      if (signal && signal.aborted) {
        return null;
      }

      const controller = new AbortController();
      const abortListener = () => controller.abort();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      if (signal) {
        signal.addEventListener("abort", abortListener, { once: true });
      }

      try {
        const headers = {
          ...this.createVideoRequestHeaders(candidate),
          range: "bytes=0-0"
        };
        const response = await this.webContents.session.fetch(url, {
          signal: controller.signal,
          headers
        });

        if (!response.ok) {
          if (response.body && typeof response.body.cancel === "function") {
            await response.body.cancel().catch(() => {});
          }

          continue;
        }

        const metadata = parseMediaProbeHeaders(
          response.headers,
          response.status
        );

        if (response.body && typeof response.body.cancel === "function") {
          await response.body.cancel().catch(() => {});
        }

        const mimeType = metadata.mimeType || candidate.mimeType || "";
        const kind = inferMediaKind(candidate.kind, mimeType);
        const exactSize = metadata.size || candidate.size || 0;
        const estimatedSize = exactSize || estimateMediaCandidateSize(candidate);

        return {
          ...candidate,
          url,
          kind,
          mimeType,
          ext: candidate.ext || extensionFromMediaType(mimeType),
          size: estimatedSize,
          sizeEstimated: !exactSize && estimatedSize > 0
        };
      } catch (_error) {
        // Try the next backup URL.
      } finally {
        clearTimeout(timeout);

        if (signal) {
          signal.removeEventListener("abort", abortListener);
        }
      }
    }

    if (signal && signal.aborted) {
      return null;
    }

    const exactSize = Number(candidate && candidate.size || 0);
    const estimatedSize = exactSize || estimateMediaCandidateSize(candidate);

    return {
      ...candidate,
      size: estimatedSize,
      sizeEstimated: !exactSize && estimatedSize > 0,
      sizeProbeFailed: true
    };
  }

  async downloadMediaCandidate(candidate, filePath, options = {}) {
    const signal = options.signal || null;
    const onProgress = typeof options.onProgress === "function"
      ? options.onProgress
      : () => {};
    const urls = Array.from(new Set([
      candidate && candidate.url,
      ...((candidate && candidate.backupUrls) || [])
    ].filter((url) =>
      /^https?:\/\//i.test(url) && !isBlockedBilibiliResourceUrl(url)
    )));
    const url = urls[0] || "";

    if (!url) {
      return {
        success: false,
        filePath: "",
        method: "failed",
        sourceUrl: url,
        error: "Selected media does not have a downloadable HTTP(S) URL."
      };
    }

    const fetchErrors = [];

    for (const candidateUrl of urls) {
      try {
        await this.downloadCompleteMediaUrl(
          candidate,
          candidateUrl,
          filePath,
          { signal, onProgress }
        );
        const durationCheck = await verifyDownloadedMediaDuration(
          candidate,
          filePath,
          { signal }
        );

        if (!durationCheck.complete) {
          throw new Error(
            `Downloaded media is incomplete: received ${formatDurationSeconds(durationCheck.actualMs)} ` +
            `of ${formatDurationSeconds(durationCheck.expectedMs)}.`
          );
        }

        return {
          success: true,
          filePath,
          method: "session-fetch",
          sourceUrl: candidateUrl,
          source: candidate.source || "bilibili",
          error: null
        };
      } catch (error) {
        if (signal && signal.aborted) {
          return createCancelledVideoMaterialization(
            path.dirname(filePath),
            candidateUrl
          );
        }

        fetchErrors.push(error.message || "Media download failed.");
      }
    }

    for (const candidateUrl of urls) {
      const fallbackCandidate = {
        ...candidate,
        url: candidateUrl
      };
      let fallback;

      try {
        fallback = await this.materializeVideoWithFfmpeg(
          fallbackCandidate,
          filePath,
          path.dirname(filePath),
          { signal }
        );
      } catch (error) {
        fetchErrors.push(error.message || "ffmpeg media download failed.");
        continue;
      }

      if (signal && signal.aborted) {
        return createCancelledVideoMaterialization(
          path.dirname(filePath),
          candidateUrl
        );
      }

      if (!fallback.success) {
        fetchErrors.push(fallback.error || "ffmpeg media download failed.");
        continue;
      }

      const durationCheck = await verifyDownloadedMediaDuration(
        candidate,
        filePath,
        { signal }
      );

      if (durationCheck.complete) {
        return {
          ...fallback,
          sourceUrl: candidateUrl,
          fetchError: sanitizeMediaToolError(fetchErrors.join(" | "))
        };
      }

      fetchErrors.push(
        `Downloaded media is incomplete: received ${formatDurationSeconds(durationCheck.actualMs)} ` +
        `of ${formatDurationSeconds(durationCheck.expectedMs)}.`
      );
    }

    return {
      success: false,
      filePath: "",
      method: "failed",
      sourceUrl: url,
      error: sanitizeMediaToolError(
        fetchErrors.join(" | ") || "Media download failed."
      )
    };
  }

  async downloadCompleteMediaUrl(candidate, url, filePath, options = {}) {
    const signal = options.signal || null;
    const onProgress = typeof options.onProgress === "function"
      ? options.onProgress
      : () => {};
    const baseHeaders = this.createVideoRequestHeaders(candidate);
    const candidateSize = Number(candidate && candidate.size || 0);
    const exactCandidateSize =
      candidate && !candidate.sizeEstimated && !candidate.sizeProbeFailed
        ? candidateSize
        : 0;
    let offset = 0;
    let totalSize = exactCandidateSize;
    let lastReportedPercent = -1;
    let lastReportedBytes = -1;
    const emitDownloadProgress = (currentBytes, totalBytes) => {
      const current = Math.max(0, Number(currentBytes) || 0);
      const total = Math.max(0, Number(totalBytes) || 0);

      if (total > 0) {
        const percent = Math.max(
          0,
          Math.min(100, Math.round((current / total) * 100))
        );

        if (percent === lastReportedPercent) {
          return;
        }

        lastReportedPercent = percent;
      } else if (
        lastReportedBytes >= 0 &&
        current - lastReportedBytes < 256 * 1024
      ) {
        return;
      }

      lastReportedBytes = current;
      reportDownloadProgress(onProgress, current, total);
    };

    for (let requestCount = 0; requestCount < 1024; requestCount += 1) {
      const response = await this.webContents.session.fetch(url, {
        signal,
        headers: {
          ...baseHeaders,
          range: `bytes=${offset}-`
        }
      });

      if (!response.ok) {
        await cancelMediaResponse(response);
        throw new Error(`Media download returned HTTP ${response.status}.`);
      }

      const contentType = String(
        response.headers.get("content-type") ||
          candidate.mimeType ||
          candidate.type ||
          ""
      ).toLowerCase();

      if (!isSupportedMediaContentType(contentType)) {
        await cancelMediaResponse(response);
        throw new Error(`The selected URL returned non-media content: ${contentType}`);
      }

      const contentRange = parseMediaContentRange(
        response.headers.get("content-range") || ""
      );
      const isPartialResponse = Number(response.status) === 206;

      if (isPartialResponse && !contentRange) {
        await cancelMediaResponse(response);
        throw new Error("Partial media response did not include a valid Content-Range.");
      }

      if (contentRange && contentRange.start !== offset) {
        await cancelMediaResponse(response);
        throw new Error(
          `Media continuation started at byte ${contentRange.start}, expected ${offset}.`
        );
      }

      if (!isPartialResponse && offset > 0) {
        await cancelMediaResponse(response);
        throw new Error("Media server ignored the continuation byte range.");
      }

      if (contentRange && contentRange.total > 0) {
        totalSize = contentRange.total;
      }

      if (isPartialResponse && totalSize <= 0) {
        await cancelMediaResponse(response);
        throw new Error("Partial media response did not report the full resource size.");
      }

      const previousSize = offset;
      const responseLength = Number(
        response.headers.get("content-length") || 0
      );

      if (!isPartialResponse && totalSize <= 0 && responseLength > 0) {
        totalSize = previousSize + responseLength;
      }

      const progressTotalSize = totalSize || candidateSize;
      emitDownloadProgress(previousSize, progressTotalSize);
      await writeMediaResponseToFile(response, filePath, {
        signal,
        append: offset > 0,
        onProgress: (bytesWritten) => {
          emitDownloadProgress(
            previousSize + bytesWritten,
            progressTotalSize
          );
        }
      });
      const writtenSize = fs.statSync(filePath).size;
      emitDownloadProgress(
        writtenSize,
        totalSize || progressTotalSize
      );

      if (writtenSize <= previousSize) {
        throw new Error("Media continuation returned no additional bytes.");
      }

      if (
        responseLength > 0 &&
        writtenSize - previousSize !== responseLength
      ) {
        throw new Error(
          `Media response wrote ${writtenSize - previousSize} bytes, expected ${responseLength}.`
        );
      }

      if (contentRange && writtenSize !== contentRange.end + 1) {
        throw new Error(
          `Media response ended at byte ${writtenSize - 1}, expected ${contentRange.end}.`
        );
      }

      if (totalSize > 0 && writtenSize < totalSize) {
        offset = writtenSize;
        continue;
      }

      if (totalSize > 0 && writtenSize !== totalSize) {
        throw new Error(
          `Downloaded ${writtenSize} bytes, expected ${totalSize} bytes.`
        );
      }

      return {
        sizeBytes: writtenSize,
        totalSize
      };
    }

    throw new Error("Media download exceeded the continuation request limit.");
  }

  createVideoRequestHeaders(candidate) {
    const headers = {
      referer: this.webContents.getURL(),
      "user-agent": this.webContents.getUserAgent()
    };
    const requestHeaders = candidate && candidate.requestHeaders
      ? candidate.requestHeaders
      : {};

    for (const [name, value] of Object.entries(requestHeaders)) {
      if (!value) {
        continue;
      }

      if (
        [
          "range",
          "if-range",
          "content-length",
          "host",
          "connection",
          "accept-encoding"
        ].includes(name.toLowerCase())
      ) {
        continue;
      }

      headers[name.toLowerCase()] = String(value);
    }

    if (candidate && candidate.cookie) {
      headers.cookie = candidate.cookie;
    }

    return headers;
  }

  async materializeVideoWithFfmpeg(candidate, filePath, cleanupPath, options = {}) {
    const signal = options.signal || null;
    const url = typeof candidate === "string" ? candidate : candidate.url;
    const candidateHeaders = typeof candidate === "string"
      ? {}
      : this.createVideoRequestHeaders(candidate);
    const cookies = await this.webContents.session.cookies.get({ url });
    const cookieHeader = cookies
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join("; ");
    const mergedCookie = candidateHeaders.cookie || cookieHeader;
    const headers = [
      `Referer: ${candidateHeaders.referer || this.webContents.getURL()}`,
      `User-Agent: ${candidateHeaders["user-agent"] || this.webContents.getUserAgent()}`,
      mergedCookie ? `Cookie: ${mergedCookie}` : ""
    ]
      .filter(Boolean)
      .join("\r\n");
    const args = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-headers",
      `${headers}\r\n`,
      "-i",
      url,
      "-c",
      "copy",
      filePath
    ];

    return new Promise((resolve) => {
      if (signal && signal.aborted) {
        resolve(createCancelledVideoMaterialization(cleanupPath, url));
        return;
      }

      const child = spawn(getFfmpegExecutable(), args, {
        stdio: ["ignore", "ignore", "pipe"]
      });
      let stderr = "";
      let finished = false;

      const abortListener = () => {
        child.kill("SIGTERM");
        resolveOnce(createCancelledVideoMaterialization(cleanupPath, url));
      };

      function resolveOnce(result) {
        if (finished) {
          return;
        }

        finished = true;

        if (signal) {
          signal.removeEventListener("abort", abortListener);
        }

        resolve(result);
      }

      if (signal) {
        signal.addEventListener("abort", abortListener, { once: true });
      }

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.on("error", (error) => {
        resolveOnce({
          success: false,
          filePath: "",
          cleanupPath,
          method: "failed",
          sourceUrl: url,
          error: `ffmpeg failed to start: ${error.message}`
        });
      });
      child.on("close", (code) => {
        if (finished) {
          return;
        }

        if (code === 0 && fs.existsSync(filePath)) {
          resolveOnce({
            success: true,
            filePath,
            cleanupPath,
            method: "ffmpeg",
            sourceUrl: url,
            source:
              typeof candidate === "string"
                ? "browser"
                : candidate.source || "browser",
            error: null
          });
          return;
        }

        resolveOnce({
          success: false,
          filePath: "",
          cleanupPath,
          method: "failed",
          sourceUrl: url,
          error: `ffmpeg video download failed with exit code ${code}: ${sanitizeMediaToolError(stderr)}`
        });
      });
    });
  }

  async materializeAudioWithFfmpeg(candidate, filePath, cleanupPath, options = {}) {
    const signal = options.signal || null;
    const url = typeof candidate === "string" ? candidate : candidate.url;
    const candidateHeaders = typeof candidate === "string"
      ? {}
      : this.createVideoRequestHeaders(candidate);
    const cookies = await this.webContents.session.cookies.get({ url });
    const cookieHeader = cookies
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join("; ");
    const mergedCookie = candidateHeaders.cookie || cookieHeader;
    const headers = [
      `Referer: ${candidateHeaders.referer || this.webContents.getURL()}`,
      `User-Agent: ${candidateHeaders["user-agent"] || this.webContents.getUserAgent()}`,
      mergedCookie ? `Cookie: ${mergedCookie}` : ""
    ]
      .filter(Boolean)
      .join("\r\n");
    const args = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-headers",
      `${headers}\r\n`,
      "-i",
      url,
      "-map",
      "0:a:0",
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      filePath
    ];

    return new Promise((resolve) => {
      if (signal && signal.aborted) {
        resolve(createCancelledVideoMaterialization(cleanupPath, url));
        return;
      }

      const child = spawn(getFfmpegExecutable(), args, {
        stdio: ["ignore", "ignore", "pipe"]
      });
      let stderr = "";
      let finished = false;

      const finish = (result) => {
        if (finished) {
          return;
        }

        finished = true;

        if (signal) {
          signal.removeEventListener("abort", abortListener);
        }

        resolve(result);
      };
      const abortListener = () => {
        child.kill("SIGTERM");
        finish(createCancelledVideoMaterialization(cleanupPath, url));
      };

      if (signal) {
        signal.addEventListener("abort", abortListener, { once: true });
      }

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.on("error", (error) => {
        finish({
          success: false,
          filePath: "",
          cleanupPath,
          method: "failed",
          sourceUrl: url,
          error: `ffmpeg failed to start: ${error.message}`
        });
      });
      child.on("close", (code) => {
        if (finished) {
          return;
        }

        if (code === 0 && fs.existsSync(filePath)) {
          finish({
            success: true,
            filePath,
            cleanupPath,
            method: "ffmpeg-audio",
            sourceUrl: url,
            source:
              typeof candidate === "string"
                ? "browser"
                : candidate.source || "browser",
            error: null
          });
          return;
        }

        finish({
          success: false,
          filePath: "",
          cleanupPath,
          method: "failed",
          sourceUrl: url,
          error: `ffmpeg audio preparation failed with exit code ${code}: ${sanitizeMediaToolError(stderr)}`
        });
      });
    });
  }

  async captureRect(rect) {
    const image = await this.webContents.capturePage({
      x: Math.max(0, Number(rect.x || 0)),
      y: Math.max(0, Number(rect.y || 0)),
      width: Math.max(1, Number(rect.width || 1)),
      height: Math.max(1, Number(rect.height || 1))
    });

    return image.toPNG();
  }
}

function createCancelledVideoMaterialization(cleanupPath, sourceUrl = "") {
  return {
    success: false,
    filePath: "",
    cleanupPath,
    method: "cancelled",
    sourceUrl,
    error: "Video materialization was cancelled."
  };
}

function getMaterializedExtension(candidate, fallback) {
  const value = String(candidate && candidate.ext || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  if (value === "m4s") {
    return fallback;
  }

  return ["mp4", "m4a", "aac", "mp3", "webm", "opus"].includes(value)
    ? value
    : fallback;
}

function parseMediaProbeHeaders(headers, status = 200) {
  const read = (name) => {
    if (headers && typeof headers.get === "function") {
      return headers.get(name) || "";
    }

    const entry = Object.entries(headers || {}).find(
      ([key]) => key.toLowerCase() === name.toLowerCase()
    );
    return entry ? String(entry[1] || "") : "";
  };
  const contentRange = read("content-range");
  const parsedRange = parseMediaContentRange(contentRange);
  const contentLength = Number(read("content-length") || 0);
  const rangeSize = parsedRange ? parsedRange.total : 0;
  const mimeType = read("content-type").split(";", 1)[0].trim().toLowerCase();

  return {
    size: rangeSize || (Number(status) === 206 ? 0 : contentLength) || 0,
    mimeType
  };
}

function parseMediaContentRange(value) {
  const match = String(value || "").match(
    /^bytes\s+(\d+)-(\d+)\/(\d+|\*)\s*$/i
  );

  if (!match) {
    return null;
  }

  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = match[3] === "*" ? 0 : Number(match[3]);

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    end < start ||
    (total > 0 && total <= end)
  ) {
    return null;
  }

  return { start, end, total };
}

function isSupportedMediaContentType(value) {
  const contentType = String(value || "").toLowerCase();

  return !contentType ||
    contentType.startsWith("video/") ||
    contentType.startsWith("audio/") ||
    contentType.includes("octet-stream") ||
    contentType.includes("application/m4s");
}

async function cancelMediaResponse(response) {
  if (response && response.body && typeof response.body.cancel === "function") {
    await response.body.cancel().catch(() => {});
  }
}

function inferMediaKind(currentKind, mimeType) {
  if (["audio", "video", "muxed"].includes(currentKind)) {
    return currentKind;
  }

  if (String(mimeType).startsWith("audio/")) {
    return "audio";
  }

  if (String(mimeType).startsWith("video/")) {
    return "video";
  }

  return currentKind;
}

function extensionFromMediaType(mimeType) {
  const value = String(mimeType || "").toLowerCase();

  if (value === "audio/mp4") {
    return "m4a";
  }

  if (value === "video/mp4") {
    return "mp4";
  }

  if (value.startsWith("audio/") || value.startsWith("video/")) {
    return value.split("/", 2)[1].replace(/[^a-z0-9]/g, "");
  }

  return "";
}

function estimateMediaCandidateSize(candidate) {
  const bandwidth = Number(candidate && candidate.bandwidth || 0);
  const durationMs = Number(candidate && candidate.durationMs || 0);

  return bandwidth > 0 && durationMs > 0
    ? Math.round((bandwidth * durationMs) / 8000)
    : 0;
}

function sanitizeMediaToolError(value) {
  const text = String(value || "")
    .replace(/https?:\/\/[^\s]+/gi, "[media URL]")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) {
    return "Unknown media processing error.";
  }

  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}

async function writeMediaResponseToFile(response, filePath, options = {}) {
  const signal = options.signal || null;
  const append = Boolean(options.append);
  const onProgress = typeof options.onProgress === "function"
    ? options.onProgress
    : () => {};

  if (!response.body) {
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    fs.writeFileSync(filePath, buffer, {
      flag: append ? "a" : "w"
    });
    safelyReportMediaProgress(onProgress, buffer.length);
    return;
  }

  const source = typeof response.body.getReader === "function"
    ? Readable.fromWeb(response.body)
    : response.body;
  const destination = fs.createWriteStream(filePath, {
    flags: append ? "a" : "w"
  });
  let bytesWritten = 0;
  const progressStream = new Transform({
    transform(chunk, _encoding, callback) {
      bytesWritten += Buffer.isBuffer(chunk)
        ? chunk.length
        : Buffer.byteLength(chunk);
      safelyReportMediaProgress(onProgress, bytesWritten);
      callback(null, chunk);
    }
  });

  if (signal) {
    await pipeline(source, progressStream, destination, { signal });
    return;
  }

  await pipeline(source, progressStream, destination);
}

function reportDownloadProgress(callback, currentBytes, totalBytes) {
  const current = Math.max(0, Number(currentBytes) || 0);
  const total = Math.max(0, Number(totalBytes) || 0);

  safelyReportMediaProgress(callback, {
    stage: "downloading",
    current,
    total,
    currentBytes: current,
    totalBytes: total
  });
}

async function verifyDownloadedMediaDuration(candidate, filePath, options = {}) {
  const expectedMs = Number(candidate && candidate.durationMs || 0);

  if (!candidate || candidate.kind !== "audio" || expectedMs <= 0) {
    return { complete: true, expectedMs, actualMs: 0 };
  }

  const actualMs = await readMediaDurationMs(filePath, options);

  if (!actualMs) {
    return { complete: true, expectedMs, actualMs: 0 };
  }

  const toleranceMs = Math.max(5000, expectedMs * 0.02);

  return {
    complete: actualMs + toleranceMs >= expectedMs,
    expectedMs,
    actualMs
  };
}

function readMediaDurationMs(filePath, options = {}) {
  const signal = options.signal || null;
  const timeoutMs = Number(options.timeoutMs || 5000);

  return new Promise((resolve) => {
    if (signal && signal.aborted) {
      resolve(0);
      return;
    }

    const child = spawn(getFfmpegExecutable(), [
      "-hide_banner",
      "-i",
      filePath
    ], {
      stdio: ["ignore", "ignore", "pipe"]
    });
    let stderr = "";
    let finished = false;
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      finish(0);
    }, timeoutMs);
    const abortListener = () => {
      child.kill("SIGTERM");
      finish(0);
    };

    function finish(durationMs) {
      if (finished) {
        return;
      }

      finished = true;
      clearTimeout(timeout);

      if (signal) {
        signal.removeEventListener("abort", abortListener);
      }

      resolve(durationMs);
    }

    if (signal) {
      signal.addEventListener("abort", abortListener, { once: true });
    }

    child.stderr.on("data", (chunk) => {
      if (stderr.length < 65536) {
        stderr += chunk.toString();
      }
    });
    child.on("error", () => finish(0));
    child.on("close", () => finish(parseFfmpegDurationMs(stderr)));
  });
}

function parseFfmpegDurationMs(value) {
  const match = String(value || "").match(
    /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i
  );

  if (!match) {
    return 0;
  }

  return Math.round(
    (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000
  );
}

function formatDurationSeconds(value) {
  return `${(Number(value || 0) / 1000).toFixed(1)}s`;
}

function muxMediaFiles(videoPath, audioPath, outputPath, options = {}) {
  const signal = options.signal || null;

  return new Promise((resolve) => {
    if (signal && signal.aborted) {
      resolve(createCancelledVideoMaterialization(path.dirname(outputPath)));
      return;
    }

    const child = spawn(getFfmpegExecutable(), [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      videoPath,
      "-i",
      audioPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c",
      "copy",
      "-shortest",
      outputPath
    ], {
      stdio: ["ignore", "ignore", "pipe"]
    });
    let stderr = "";
    let finished = false;

    const finish = (result) => {
      if (finished) {
        return;
      }

      finished = true;

      if (signal) {
        signal.removeEventListener("abort", abortListener);
      }

      resolve(result);
    };
    const abortListener = () => {
      child.kill("SIGTERM");
      finish(createCancelledVideoMaterialization(path.dirname(outputPath)));
    };

    if (signal) {
      signal.addEventListener("abort", abortListener, { once: true });
    }

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      finish({
        success: false,
        filePath: "",
        method: "failed",
        error: `ffmpeg failed to start: ${error.message}`
      });
    });
    child.on("close", (code) => {
      if (finished) {
        return;
      }

      if (code === 0 && fs.existsSync(outputPath)) {
        finish({
          success: true,
          filePath: outputPath,
          method: "ffmpeg-mux",
          error: null
        });
        return;
      }

      finish({
        success: false,
        filePath: "",
        method: "failed",
        error: `ffmpeg media merge failed with exit code ${code}: ${stderr.trim()}`
      });
    });
  });
}

function getFfmpegExecutable() {
  const candidates = [
    getBundledExecutable("vendor", "bin", "ffmpeg"),
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg"
  ];

  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) ||
    "ffmpeg";
}

function safelyReportMediaProgress(callback, progress) {
  try {
    callback(progress);
  } catch (error) {
    console.warn("[Media] Progress callback failed:", error.message);
  }
}

function isLikelyImageViewerTransition(before = {}, after = {}, changed = false) {
  if (!changed || !after || !after.imageFound) {
    return false;
  }

  const afterViewer =
    after.debug &&
    after.debug.isViewerRoot;

  if (!afterViewer) {
    return false;
  }

  const beforeViewer =
    before &&
    before.debug &&
    before.debug.isViewerRoot;

  if (!beforeViewer) {
    return true;
  }

  const beforeArea = rectArea(before.rect);
  const afterArea = rectArea(after.rect);
  const rootChanged =
    before.debug &&
    after.debug &&
    before.debug.rootSelector !== after.debug.rootSelector;

  return Boolean(rootChanged || (beforeArea > 0 && afterArea > beforeArea * 1.25));
}

function rectArea(rect = null) {
  if (!rect) {
    return 0;
  }

  return Math.max(0, Number(rect.width || 0)) * Math.max(0, Number(rect.height || 0));
}

function hasCommentScrollProgress(previous = null, latest = null) {
  if (!previous || !latest || !previous.containerFound || !latest.containerFound) {
    return false;
  }

  return Boolean(
    Math.abs(Number(latest.scrollTop || 0) - Number(previous.scrollTop || 0)) > 2 ||
      Math.abs(Number(latest.scrollHeight || 0) - Number(previous.scrollHeight || 0)) > 2 ||
      Number(latest.commentNodeCount || 0) !== Number(previous.commentNodeCount || 0) ||
      Math.abs(Number(latest.textLength || 0) - Number(previous.textLength || 0)) > 20 ||
      String(latest.descriptor || "") !== String(previous.descriptor || "")
  );
}

function hasCommentContentProgress(previous = null, latest = null) {
  if (!previous || !latest || !previous.containerFound || !latest.containerFound) {
    return false;
  }

  return Boolean(
    Math.abs(Number(latest.scrollHeight || 0) - Number(previous.scrollHeight || 0)) > 2 ||
      Number(latest.commentNodeCount || 0) !== Number(previous.commentNodeCount || 0) ||
      Math.abs(Number(latest.textLength || 0) - Number(previous.textLength || 0)) > 20 ||
      String(latest.descriptor || "") !== String(previous.descriptor || "")
  );
}

function createCommentScrollResult(before, after, extra = {}) {
  return {
    before,
    after,
    moved: Math.abs(Number(after.scrollTop || 0) - Number(before.scrollTop || 0)) > 2,
    heightChanged:
      Math.abs(Number(after.scrollHeight || 0) - Number(before.scrollHeight || 0)) > 2,
    commentNodeChanged:
      Number(after.commentNodeCount || 0) !== Number(before.commentNodeCount || 0),
    canScrollDown: after.canScrollDown,
    containerFound: after.containerFound,
    descriptor: after.descriptor,
    ...extra
  };
}

function createCommentScrollScript(options = {}) {
  const stepPx = Number(options.stepPx || 0);

  return `
    (() => {
      ${createCommentScrollDomHelpers()}

      const container = findBestCommentScrollContainer();
      const before = createCommentScrollSnapshot(container);
      const viewportHeight = container.clientHeight || window.innerHeight || 600;
      const configuredStep = ${JSON.stringify(Number.isFinite(stepPx) ? stepPx : 0)};
      const step = configuredStep > 0
        ? configuredStep
        : Math.min(Math.max(viewportHeight * 1.05, 520), 1200);
      const nextTop = Math.min(
        Math.max(0, container.scrollHeight - viewportHeight),
        container.scrollTop + step
      );

      try {
        container.scrollBy({
          top: step,
          left: 0,
          behavior: "instant"
        });
      } catch {
        container.scrollTop = nextTop;
      }

      if (container.scrollTop < nextTop - 2) {
        container.scrollTop = nextTop;
      }

      if (container === document.scrollingElement || container === document.documentElement) {
        window.scrollBy(0, step);
      }

      try {
        container.dispatchEvent(new WheelEvent("wheel", {
          deltaY: step,
          bubbles: true,
          cancelable: true
        }));
      } catch {
        // Some embedded pages restrict synthetic wheel events.
      }

      const after = createCommentScrollSnapshot(container);

      return {
        before,
        after,
        moved: Math.abs(after.scrollTop - before.scrollTop) > 2,
        heightChanged: Math.abs(after.scrollHeight - before.scrollHeight) > 2,
        commentNodeChanged: after.commentNodeCount !== before.commentNodeCount,
        canScrollDown: after.canScrollDown,
        containerFound: after.containerFound,
        descriptor: after.descriptor
      };
    })();
  `;
}

function createCommentJitterScrollScript() {
  return `
    (() => {
      ${createCommentScrollDomHelpers()}

      const container = findBestCommentScrollContainer();
      const before = createCommentScrollSnapshot(container);
      const viewportHeight = container.clientHeight || window.innerHeight || 600;
      const upStep = Math.min(360, Math.max(200, viewportHeight * 0.35));
      const downStep = Math.min(900, Math.max(520, viewportHeight * 0.9));

      try {
        container.scrollBy({
          top: -upStep,
          left: 0,
          behavior: "instant"
        });
      } catch {
        container.scrollTop = Math.max(0, container.scrollTop - upStep);
      }

      try {
        container.dispatchEvent(new WheelEvent("wheel", {
          deltaY: -upStep,
          bubbles: true,
          cancelable: true
        }));
      } catch {
        // Some embedded pages restrict synthetic wheel events.
      }

      try {
        container.scrollBy({
          top: downStep,
          left: 0,
          behavior: "instant"
        });
      } catch {
        container.scrollTop = Math.min(
          Math.max(0, container.scrollHeight - viewportHeight),
          container.scrollTop + downStep
        );
      }

      if (container === document.scrollingElement || container === document.documentElement) {
        window.scrollBy(0, downStep);
      }

      try {
        container.dispatchEvent(new WheelEvent("wheel", {
          deltaY: downStep,
          bubbles: true,
          cancelable: true
        }));
      } catch {
        // Some embedded pages restrict synthetic wheel events.
      }

      const after = createCommentScrollSnapshot(container);

      return {
        before,
        after,
        moved: Math.abs(after.scrollTop - before.scrollTop) > 2,
        heightChanged: Math.abs(after.scrollHeight - before.scrollHeight) > 2,
        commentNodeChanged: after.commentNodeCount !== before.commentNodeCount,
        canScrollDown: after.canScrollDown,
        containerFound: after.containerFound,
        descriptor: after.descriptor
      };
    })();
  `;
}

function createCommentScrollSnapshotScript() {
  return `
    (() => {
      ${createCommentScrollDomHelpers()}

      return createCommentScrollSnapshot(findBestCommentScrollContainer());
    })();
  `;
}

function createCommentReturnToTopScript() {
  return `
    (() => {
      ${createCommentScrollDomHelpers()}

      const container = findBestCommentScrollContainer();
      const before = createCommentScrollSnapshot(container);

      try {
        container.scrollTo({
          top: 0,
          left: 0,
          behavior: "instant"
        });
      } catch {
        container.scrollTop = 0;
      }

      if (container === document.scrollingElement || container === document.documentElement) {
        window.scrollTo(0, 0);
      }

      if (container.scrollTop > 2) {
        container.scrollTop = 0;
      }

      const after = createCommentScrollSnapshot(container);

      return {
        before,
        after,
        moved: Math.abs(after.scrollTop - before.scrollTop) > 2,
        containerFound: after.containerFound,
        descriptor: after.descriptor
      };
    })();
  `;
}

function createCommentFocusScript() {
  return `
    (() => {
      ${createCommentScrollDomHelpers()}

      const container = findBestCommentScrollContainer();

      if (!container) {
        return {
          focused: false,
          containerFound: false
        };
      }

      if (!container.hasAttribute("tabindex")) {
        container.setAttribute("tabindex", "-1");
      }

      try {
        container.focus({
          preventScroll: true
        });
      } catch {
        container.focus && container.focus();
      }

      const snapshot = createCommentScrollSnapshot(container);

      return {
        focused: document.activeElement === container,
        containerFound: snapshot.containerFound,
        descriptor: snapshot.descriptor
      };
    })();
  `;
}

function createCommentScrollDomHelpers() {
  return `
    function cleanText(value) {
      return String(value || "")
        .replace(/[\\u200b-\\u200f\\u202a-\\u202e\\ufeff]/g, "")
        .replace(/\\s+/g, " ")
        .trim();
    }

    function isVisible(element) {
      if (!element || element.nodeType !== 1) {
        return false;
      }

      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);

      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden"
      );
    }

    function isScrollable(element) {
      if (!element) {
        return false;
      }

      const style = window.getComputedStyle(element);
      const overflowY = String(style.overflowY || "").toLowerCase();

      return (
        element.scrollHeight > element.clientHeight + 24 &&
        /(auto|scroll|overlay)/.test(overflowY)
      );
    }

    function commentNodeCount(root) {
      const selectors = [
        "[class*='comment-item' i]",
        "[class*='commentItem' i]",
        "[class*='parent-comment' i]",
        "[class*='comment-inner' i]",
        "[data-testid*='comment' i]",
        "[role='listitem']",
        "li"
      ];
      const nodes = new Set();

      for (const selector of selectors) {
        for (const node of root.querySelectorAll(selector)) {
          const text = cleanText(node.innerText || node.textContent);

          if (text.length >= 2 && !/^(点赞|回复|分享|收藏|关注)$/.test(text)) {
            nodes.add(node);
          }
        }
      }

      return nodes.size;
    }

    function getCommentLoadingState(root) {
      const target = root || document.body;
      const selectors = [
        "[class*='loading' i]",
        "[class*='spinner' i]",
        "[class*='load' i]",
        "[role='status']",
        "[aria-live]",
        "button",
        "span",
        "div",
        "p"
      ];
      const loadingPattern = /^(加载中|正在加载|努力加载|评论加载中|加载评论中|loading|loading comments|loading more)/i;
      const loadingAnywherePattern = /(加载中|正在加载|努力加载|评论加载中|加载评论中|loading\\.\\.\\.)/i;
      const finishedPattern = /(没有更多|暂无更多|已加载全部|到底了|the end|no more)/i;

      for (const selector of selectors) {
        for (const element of target.querySelectorAll(selector)) {
          if (!isVisible(element)) {
            continue;
          }

          const text = cleanText(
            element.innerText ||
              element.textContent ||
              element.getAttribute("aria-label") ||
              element.getAttribute("title")
          );
          const identity = cleanText([
            element.className,
            element.getAttribute("role"),
            element.getAttribute("aria-live")
          ].join(" "));

          if (!text || text.length > 60) {
            continue;
          }

          if (finishedPattern.test(text)) {
            return {
              isLoading: false,
              loadingText: "",
              endReached: true,
              endText: text
            };
          }

          if (
            loadingPattern.test(text) ||
            loadingAnywherePattern.test(text) ||
            /loading|spinner/i.test(identity)
          ) {
            return {
              isLoading: true,
              loadingText: text || identity,
              endReached: false,
              endText: ""
            };
          }
        }
      }

      return {
        isLoading: false,
        loadingText: "",
        endReached: false,
        endText: ""
      };
    }

    function getElementRect(element) {
      const rect = element.getBoundingClientRect();

      return {
        x: Math.max(0, Math.round(rect.x)),
        y: Math.max(0, Math.round(rect.y)),
        width: Math.max(0, Math.round(rect.width)),
        height: Math.max(0, Math.round(rect.height))
      };
    }

    function describeElement(element) {
      if (!element) {
        return "";
      }

      const id = element.id ? "#" + element.id : "";
      const className = cleanText(element.className).split(" ").slice(0, 3).join(".");
      const classes = className ? "." + className : "";

      return element.tagName.toLowerCase() + id + classes;
    }

    function scoreCommentContainer(element) {
      const text = cleanText(element.innerText || element.textContent);
      const identity = cleanText([
        element.id,
        element.className,
        element.getAttribute("aria-label"),
        element.getAttribute("role"),
        element.getAttribute("data-testid")
      ].join(" "));
      const rect = element.getBoundingClientRect();
      const nodes = commentNodeCount(element);
      let score = 0;

      if (isScrollable(element)) {
        score += 45;
      }

      if (/comment|评论/i.test(identity)) {
        score += 60;
      }

      if (text.includes("评论")) {
        score += 45;
      }

      if (nodes > 0) {
        score += Math.min(80, nodes * 8);
      }

      if (/回复|展开|查看更多/.test(text)) {
        score += 12;
      }

      if (rect.height >= 180) {
        score += 8;
      }

      if (rect.left > window.innerWidth * 0.32) {
        score += 5;
      }

      if (element === document.body || element === document.documentElement) {
        score -= 15;
      }

      return score;
    }

    function findBestCommentScrollContainer() {
      const semanticSelectors = [
        "body",
        "main",
        "aside",
        "section",
        "ul",
        "[role='dialog']",
        "[role='list']",
        "[class*='comment' i]",
        "[data-testid*='comment' i]",
        "[aria-label*='评论']"
      ];
      const semanticCandidates = semanticSelectors.flatMap((selector) => {
        return Array.from(document.querySelectorAll(selector));
      });
      const semanticSet = new Set(
        semanticCandidates.filter((element) => {
          const text = cleanText(element.innerText || element.textContent);
          return (
            commentNodeCount(element) > 0 ||
            text.includes("评论") ||
            /comment|评论/i.test(cleanText([
              element.id,
              element.className,
              element.getAttribute("aria-label"),
              element.getAttribute("data-testid")
            ].join(" ")))
          );
        })
      );
      const scrollableCandidates = Array.from(
        document.querySelectorAll("body, main, aside, section, ul, div, [role='dialog'], [role='list']")
      ).filter((element) => {
        return isVisible(element) && isScrollable(element);
      });
      const pageScroller = document.scrollingElement || document.documentElement;
      const candidates = Array.from(new Set([
        ...scrollableCandidates,
        pageScroller
      ])).filter((element) => {
        return element && (element === pageScroller || isVisible(element));
      });

      const best = candidates
        .map((element) => ({
          element,
          score:
            scoreCommentContainer(element) +
            (Array.from(semanticSet).some((semantic) => {
              return element === semantic || element.contains(semantic) || semantic.contains(element);
            }) ? 35 : 0)
        }))
        .filter((item) => {
          return item.score > 0 && (
            item.element === pageScroller ||
            item.element.scrollHeight > item.element.clientHeight + 24
          );
        })
        .sort((a, b) => b.score - a.score)[0];

      if (!best) {
        return pageScroller;
      }

      if (best.element === document.body || best.element === document.documentElement) {
        return pageScroller;
      }

      return best.element;
    }

    function createCommentScrollSnapshot(container) {
      const target = container || document.scrollingElement || document.documentElement;
      const text = cleanText(target.innerText || target.textContent);
      const scrollTop = Number(target.scrollTop || 0);
      const scrollHeight = Number(target.scrollHeight || 0);
      const clientHeight = Number(target.clientHeight || 0);
      const loadingState = getCommentLoadingState(target);

      return {
        containerFound: Boolean(target),
        descriptor: describeElement(target),
        scrollTop,
        scrollHeight,
        clientHeight,
        canScrollDown: scrollTop + clientHeight < scrollHeight - 8,
        isLoading: loadingState.isLoading,
        loadingText: loadingState.loadingText,
        endReached: loadingState.endReached,
        endText: loadingState.endText,
        commentNodeCount: commentNodeCount(target),
        textLength: text.length,
        rect: getElementRect(target),
        debug: {
          isPageScroller: target === document.scrollingElement || target === document.documentElement,
          scrollable: target.scrollHeight > target.clientHeight + 24,
          overflowY: target === document.scrollingElement || target === document.documentElement
            ? "page"
            : String(window.getComputedStyle(target).overflowY || "")
        }
      };
    }
  `;
}

function extensionFromContentType(contentType) {
  if (contentType.includes("png")) {
    return "png";
  }

  if (contentType.includes("webp")) {
    return "webp";
  }

  if (contentType.includes("gif")) {
    return "gif";
  }

  return "jpg";
}

function selectBestVideoUrl(urls) {
  const candidate = selectBestVideoCandidate(
    (urls || []).map((url) => ({ url, source: "browser" }))
  );

  return candidate ? candidate.url : "";
}

function normalizeVideoCandidates(video) {
  const candidates = [
    {
      url: video.src,
      source: "video-element"
    },
    {
      url: video.currentSrc,
      source: "video-element"
    },
    ...(video.sourceList || []).map((url) => ({
      url,
      source: "dom-candidate"
    })),
    ...(video.catCatchCandidates || []).map((item) => ({
      ...item,
      source: "cat-catch"
    }))
  ];

  return dedupeVideoCandidates(candidates);
}

function dedupeVideoCandidates(candidates) {
  const seen = new Set();
  const result = [];

  for (const candidate of candidates || []) {
    const url = candidate && candidate.url ? String(candidate.url) : "";

    if (!url || seen.has(url)) {
      continue;
    }

    seen.add(url);
    result.push({
      ...candidate,
      url
    });
  }

  return result;
}

function selectBestVideoCandidate(candidates) {
  return dedupeVideoCandidates(candidates)
    .filter((candidate) => /^https?:\/\//i.test(candidate.url))
    .filter((candidate) => {
      return !/\.(jpg|jpeg|png|webp|gif|svg|css|js)(?:$|[?#])/i.test(
        candidate.url
      );
    })
    .sort((a, b) => videoUrlScore(b) - videoUrlScore(a))[0] || null;
}

function videoUrlScore(value) {
  const item = typeof value === "string" ? { url: value } : value || {};
  const url = String(item.url || "").toLowerCase();
  const type = String(item.type || "").toLowerCase();
  const ext = String(item.ext || "").toLowerCase();
  let score = 0;

  if (item.source === "cat-catch") {
    score += 50;
  }

  if (type.startsWith("video/") || type.includes("mpegurl")) {
    score += 80;
  }

  if (["mp4", "m3u8", "mov", "m4v", "m4s", "ts"].includes(ext)) {
    score += 70;
  }

  if (/\.mp4(?:$|[?#])/.test(url)) {
    score += 80;
  }

  if (/\.m3u8(?:$|[?#])/.test(url)) {
    score += 70;
  }

  if (/xhscdn|sns-video|video|stream|play/.test(url)) {
    score += 40;
  }

  if (/snapshot|cover|poster|image|avatar|comment/.test(url)) {
    score -= 70;
  }

  return score;
}

module.exports = {
  BrowserAgent,
  createCommentJitterScrollScript,
  createCommentReturnToTopScript,
  createCommentScrollScript,
  createCommentScrollSnapshotScript,
  hasCommentScrollProgress,
  isLikelyImageViewerTransition,
  getMaterializedExtension,
  normalizeVideoCandidates,
  parseMediaProbeHeaders,
  sanitizeMediaToolError,
  selectBestVideoCandidate,
  selectBestVideoUrl
};
