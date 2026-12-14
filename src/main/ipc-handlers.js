const { ipcMain, clipboard, app, dialog } = require("electron");
const {
  createAiProvider,
  selectPreferredTextModel
} = require("../ai/ai-provider");
const {
  ImageRecognitionService,
  selectPreferredImageModel
} = require("../ai/image-recognition-service");
const { serializeError } = require("../shared/errors");
const {
  createConfiguredTranslationProvider
} = require("../translation/provider-config");
const {
  serializeTranslationError
} = require("../translation/errors");
const { clearAppCache, getCacheInfo } = require("./cache-service");
const {
  createFullReportText,
  exportBilibiliTranscriptWord,
  exportFullReport,
  exportManualAiText
} = require("./export-service");
const { getAnalysisSessionDirPath } = require("./session-store");

function registerIpcHandlers({
  mainWindow,
  analysisController,
  bilibiliDownloadController,
  settingsStore,
  browsingHistoryStore,
  getCurrentSession,
  getBrowserSessions,
  navigate,
  controlBrowser,
  showHome,
  inspectPage,
  setPanelOpen,
  setHistoryMenuOpen
}) {
  const { LocalMediaController, MEDIA_EXTENSIONS } = require("./local-media-controller");
  const { createTranscriptDocxBuffer } = require("./docx-builder");
  const fs = require("fs");
  const localMedia = new LocalMediaController((state) => {
    const win = mainWindow();
    if (win && !win.isDestroyed()) win.webContents.send("local-media:update", state);
  });
  app.on("before-quit", () => localMedia.cancel());
  const localHandler = (channel, handler) => ipcMain.handle(channel, async (...args) => {
    try { return { success: true, ...(await handler(...args)) }; }
    catch (error) { return { success: false, error: { message: error.message } }; }
  });
  localHandler("local-media:select", async (_event, filePath) => {
    if (!filePath) {
      const result = await dialog.showOpenDialog(mainWindow(), { properties: ["openFile"], filters: [{ name: "音视频", extensions: MEDIA_EXTENSIONS }] });
      if (result.canceled) return { cancelled: true };
      filePath = result.filePaths[0];
    }
    return { state: await localMedia.select(filePath) };
  });
  localHandler("local-media:state", () => ({ state: localMedia.state }));
  localHandler("local-media:start", () => {
    if (localMedia.abortController) throw new Error("已有转写任务正在运行。");
    if (!localMedia.filePath) throw new Error("请先选择文件。");
    void localMedia.start(settingsStore.read().ai);
    return { state: localMedia.state };
  });
  localHandler("local-media:cancel", () => { localMedia.cancel(); return {}; });
  localHandler("local-media:export", async (_event, format) => {
    if (!localMedia.state.text) throw new Error("没有可导出的文字。");
    if (format === "copy") { clipboard.writeText(localMedia.state.text); return {}; }
    if (!["txt", "docx"].includes(format)) throw new Error("导出格式无效。");
    const result = await dialog.showSaveDialog(mainWindow(), {
      defaultPath: `${localMedia.state.name || "本地音视频"}-转写.${format}`,
      filters: [{ name: format === "txt" ? "文本" : "Word", extensions: [format] }]
    });
    if (result.canceled) return { cancelled: true };
    const content = format === "txt" ? localMedia.state.text : createTranscriptDocxBuffer({ mediaLabel: "音视频", title: localMedia.state.name, sourceUrl: "", exportedAt: new Date(), transcript: localMedia.state.text });
    await fs.promises.writeFile(result.filePath, content);
    return { filePath: result.filePath };
  });

  function mergeSettingsWithSecrets(settings) {
    const saved = settingsStore.readWithSecretForProviders
      ? settingsStore.readWithSecretForProviders(settings || {}).ai
      : settingsStore.readWithSecret().ai;
    const next = {
      ...saved,
      ...(settings || {})
    };

    if (!next.apiKey) {
      next.apiKey = saved.apiKey || "";
    }

    if (!next.imageApiKey) {
      next.imageApiKey = saved.imageApiKey || "";
    }

    if (!next.translationApiKey) {
      next.translationApiKey = saved.translationApiKey || "";
    }

    return next;
  }

  ipcMain.handle("browser:navigate", async (_event, url) => {
    return navigate(url);
  });

  ipcMain.handle("browser:control", (_event, action) => {
    if (!["back", "forward", "reload"].includes(action)) {
      return {
        success: false,
        action: "",
        state: {
          canGoBack: false,
          canGoForward: false,
          canReload: false
        }
      };
    }

    return controlBrowser(action, "button");
  });

  ipcMain.handle("browser:show-home", async () => {
    return showHome();
  });

  ipcMain.handle("history:list", async (_event, options) => {
    try {
      return {
        success: true,
        history: browsingHistoryStore.list(options || {})
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("history:clear-date", async (_event, date) => {
    try {
      return {
        success: true,
        history: browsingHistoryStore.clearByDate(date)
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("history:clear-all", async () => {
    try {
      return {
        success: true,
        history: browsingHistoryStore.clearAll()
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("history:set-menu-open", (_event, options) => {
    return setHistoryMenuOpen(options || {});
  });

  ipcMain.handle("browser:inspect-page", async () => {
    try {
      const data = await inspectPage();

      return {
        success: true,
        data
      };
    } catch (error) {
      console.error("Page inspection failed:", error);

      return {
        success: false,
        error: error.message || "Page inspection failed."
      };
    }
  });

  ipcMain.handle("analysis:start", async (_event, options) => {
    try {
      const session = await analysisController.start(options || {});

      return {
        success: true,
        session
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        session: analysisController.getCurrentSession()
      };
    }
  });

  ipcMain.handle("analysis:select-bilibili-media", async (_event, selection) => {
    try {
      return {
        success: true,
        session: analysisController.selectBilibiliMedia(selection || {})
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        session: analysisController.getCurrentSession()
      };
    }
  });

  ipcMain.handle("analysis:refresh-bilibili-media", async () => {
    try {
      return {
        success: true,
        session: await analysisController.refreshBilibiliMediaCandidates()
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        session: analysisController.getCurrentSession()
      };
    }
  });

  ipcMain.handle("bilibili-download:scan", async () => {
    try {
      return {
        success: true,
        state: await bilibiliDownloadController.scan()
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        state: bilibiliDownloadController.getState()
      };
    }
  });

  ipcMain.handle("bilibili-download:start", async (_event, options) => {
    try {
      return {
        success: true,
        state: await bilibiliDownloadController.download(options || {})
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        state: bilibiliDownloadController.getState()
      };
    }
  });

  ipcMain.handle("bilibili-download:cancel", async () => {
    return {
      success: true,
      cancelled: bilibiliDownloadController.cancel(),
      state: bilibiliDownloadController.getState()
    };
  });

  ipcMain.handle("bilibili-download:get-state", async () => {
    return {
      success: true,
      state: bilibiliDownloadController.getState()
    };
  });

  ipcMain.handle("media:choose-save-path", async (_event, options) => {
    const requestedExtension = String(options && options.extension || "mp4")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const supportedExtensions = [
      "mp4",
      "m4a",
      "m4s",
      "aac",
      "mp3",
      "webm",
      "opus"
    ];
    const extension = supportedExtensions.includes(requestedExtension)
      ? requestedExtension
      : "mp4";
    const defaultName = String(options && options.defaultName || `bilibili-media.${extension}`)
      .replace(/[\\/:*?"<>|]/g, "-");
    const owner = typeof mainWindow === "function" ? mainWindow() : mainWindow;
    const result = await dialog.showSaveDialog(owner || undefined, {
      title: String(options && options.title || "保存媒体文件"),
      defaultPath: defaultName,
      filters: [
        {
          name: `${extension.toUpperCase()} Media`,
          extensions: [extension]
        }
      ]
    });

    return {
      success: true,
      canceled: result.canceled,
      filePath: result.filePath || ""
    };
  });

  ipcMain.handle("analysis:cancel", async () => {
    analysisController.cancel();

    return {
      success: true
    };
  });

  ipcMain.handle("analysis:cancel-step", async (_event, step) => {
    const cancelled = analysisController.cancelStep(step);

    return {
      success: true,
      cancelled,
      session: analysisController.getCurrentSession()
    };
  });

  ipcMain.handle("analysis:stop-comments", async () => {
    await analysisController.stopCommentCollection();

    return {
      success: true
    };
  });

  ipcMain.handle("analysis:make-up-skipped-step", async (_event, step) => {
    try {
      const session = await analysisController.makeUpSkippedStep(step);

      return {
        success: true,
        session
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        session: analysisController.getCurrentSession()
      };
    }
  });

  ipcMain.handle("analysis:run-step", async (_event, step, options) => {
    try {
      const session = await analysisController.runStep(step, options || {});

      return {
        success: true,
        session
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        session: analysisController.getCurrentSession()
      };
    }
  });

  ipcMain.handle("analysis:get-current", async () => {
    return {
      success: true,
      session: analysisController.getCurrentSession()
    };
  });

  ipcMain.handle("analysis:reset", async () => {
    try {
      return {
        success: true,
        session: analysisController.resetCurrentSession()
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error),
        session: analysisController.getCurrentSession()
      };
    }
  });

  ipcMain.handle("analysis:set-panel-open", (_event, isOpen) => {
    return setPanelOpen(Boolean(isOpen));
  });

  ipcMain.handle("settings:get", async () => {
    try {
      return {
        success: true,
        settings: settingsStore.read()
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("settings:save-ai", async (_event, settings) => {
    try {
      return {
        success: true,
        settings: settingsStore.saveAiSettings(settings || {})
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle(
    "settings:choose-bilibili-transcript-export-directory",
    async (_event, currentDirectory) => {
      try {
        const owner = typeof mainWindow === "function" ? mainWindow() : mainWindow;
        const result = await dialog.showOpenDialog(owner || undefined, {
          title: "Choose Word Transcript Export Folder",
          defaultPath:
            String(currentDirectory || "").trim() || app.getPath("documents"),
          properties: ["openDirectory", "createDirectory"]
        });

        return {
          success: true,
          canceled: result.canceled,
          directory: result.filePaths && result.filePaths[0] || ""
        };
      } catch (error) {
        return {
          success: false,
          error: serializeError(error)
        };
      }
    }
  );

  ipcMain.handle("settings:test-ai", async (_event, settings) => {
    try {
      const merged = mergeSettingsWithSecrets(settings);
      let models = [];
      let modelListWarning = "";

      try {
        const provider = createAiProvider(merged);
        const result = await provider.testConnection();
        models = result.models || [];
      } catch (error) {
        modelListWarning = error.message || "Model list unavailable.";
      }

      const recommendedFromModels = models.length
        ? selectPreferredTextModel(models, merged.provider)
        : "";
      const recommendedModel =
        merged.model ||
        recommendedFromModels ||
        selectPreferredTextModel([], merged.provider);
      const testProvider = createAiProvider({
        ...merged,
        model: recommendedModel
      });

      await testProvider.createChatCompletion([
        {
          role: "system",
          content: "You are testing API connectivity. Respond with JSON only."
        },
        {
          role: "user",
          content: "{\"ok\":true}"
        }
      ]);

      return {
        success: true,
        models,
        recommendedModel,
        model: recommendedModel,
        warnings: modelListWarning ? [modelListWarning] : []
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("settings:test-image-ai", async (_event, settings) => {
    try {
      const merged = mergeSettingsWithSecrets(settings);
      let models = [];
      let modelListWarning = "";
      const imageProvider = createAiProvider({
        provider: merged.imageProvider,
        baseUrl: merged.imageBaseUrl,
        apiKey: merged.imageApiKey,
        model: merged.imageModel,
        requestTimeoutMs: merged.imageRequestTimeoutMs
      });

      try {
        const result = await imageProvider.testConnection();
        models = result.models || [];
      } catch (error) {
        modelListWarning = error.message || "Model list unavailable.";
      }

      const recommendedModel =
        merged.imageModel ||
        selectPreferredImageModel(models, merged.imageProvider);
      const testResult = await new ImageRecognitionService({
        ...merged,
        imageModel: recommendedModel
      }).testConnection();

      return {
        success: true,
        models,
        recommendedModel,
        model: testResult.model,
        warnings: modelListWarning ? [modelListWarning] : []
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("settings:test-translation", async (_event, settings) => {
    let provider = null;

    try {
      const merged = mergeSettingsWithSecrets(settings);
      provider = createConfiguredTranslationProvider(merged);
      const result = await provider.testConnection();

      return {
        success: true,
        message: result.message || "连接成功",
        provider: result.provider || provider.provider,
        model: result.model || provider.model,
        model_load_time: result.model_load_time ?? null,
        memory: result.memory || null
      };
    } catch (error) {
      return {
        success: false,
        error: serializeTranslationError(error)
      };
    } finally {
      if (provider) {
        try {
          await provider.release();
        } catch (_error) {
          // A release error must not replace the connection-test result.
        }
      }
    }
  });

  ipcMain.handle("prompt:get", async (_event, platform) => {
    try {
      return {
        success: true,
        prompt: settingsStore.getPromptSettings(platform)
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("prompt:save", async (_event, promptSettings) => {
    try {
      const value = promptSettings || {};

      return {
        success: true,
        prompt: settingsStore.savePromptSettings(value, value.platform)
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("prompt:reset", async (_event, platform) => {
    try {
      return {
        success: true,
        prompt: settingsStore.resetPromptSettings(platform)
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("report:copy-manual-ai-text", async () => {
    const session = getCurrentSession();
    const manualText =
      session && session.report
        ? session.report.manualText || session.report.markdown
        : "";

    clipboard.writeText(manualText || "");

    return {
      success: true
    };
  });

  ipcMain.handle("report:copy-full-report", async () => {
    try {
      const session = getCurrentSession();
      const fullReport = createFullReportText(session);

      clipboard.writeText(fullReport);

      return {
        success: true
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("report:copy-bilibili-full-text", async (_event, text) => {
    try {
      const session = getCurrentSession();
      const fullText = String(text || "").trim();

      if (!session || !session.source || session.source.platform !== "bilibili") {
        throw new Error("Bilibili full text can only be copied from a Bilibili analysis.");
      }

      if (!fullText || fullText === "No video transcript yet.") {
        throw new Error("No Bilibili transcript is available to copy.");
      }

      clipboard.writeText(fullText);

      return {
        success: true
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("report:export-bilibili-transcript-word", async (_event, text) => {
    try {
      const session = getCurrentSession();
      const settings = settingsStore.read();
      const directory = settings && settings.ai
        ? settings.ai.bilibiliTranscriptExportDirectory
        : "";

      return exportBilibiliTranscriptWord(session, text, directory);
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("report:export-manual-ai-text", async () => {
    try {
      const session = getCurrentSession();

      return await exportManualAiText(mainWindow(), session);
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("report:export-full-report", async () => {
    try {
      const session = getCurrentSession();

      return await exportFullReport(mainWindow(), session);
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("cache:get-info", async () => {
    try {
      const info = await getCacheInfo({
        userDataPath: app.getPath("userData"),
        analysisSessionDirPath: getAnalysisSessionDirPath()
      });

      return {
        success: true,
        cache: info
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });

  ipcMain.handle("cache:clear", async () => {
    try {
      const session = getCurrentSession();
      const result = await clearAppCache({
        browserSessions:
          typeof getBrowserSessions === "function"
            ? getBrowserSessions()
            : [],
        userDataPath: app.getPath("userData"),
        analysisSessionDirPath: getAnalysisSessionDirPath(),
        keepSessionId: session ? session.sessionId : ""
      });

      return {
        success: true,
        cache: result.after,
        clearedBytes: result.clearedBytes,
        warnings: result.warnings
      };
    } catch (error) {
      return {
        success: false,
        error: serializeError(error)
      };
    }
  });
}

module.exports = {
  registerIpcHandlers
};
