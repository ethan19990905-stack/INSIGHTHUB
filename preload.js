const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("insightHub", {
  localMediaPath: (file) => webUtils.getPathForFile(file),
  selectLocalMedia: (filePath) => ipcRenderer.invoke("local-media:select", filePath),
  getLocalMediaState: () => ipcRenderer.invoke("local-media:state"),
  startLocalMedia: () => ipcRenderer.invoke("local-media:start"),
  cancelLocalMedia: () => ipcRenderer.invoke("local-media:cancel"),
  exportLocalMedia: (format) => ipcRenderer.invoke("local-media:export", format),
  onLocalMediaUpdate: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("local-media:update", listener);
    return () => ipcRenderer.removeListener("local-media:update", listener);
  },
  navigate: (url) => {
    return ipcRenderer.invoke("browser:navigate", url);
  },

  controlBrowser: (action) => {
    return ipcRenderer.invoke("browser:control", action);
  },

  showHome: () => {
    return ipcRenderer.invoke("browser:show-home");
  },

  getBrowsingHistory: (options) => {
    return ipcRenderer.invoke("history:list", options || {});
  },

  clearBrowsingHistoryByDate: (date) => {
    return ipcRenderer.invoke("history:clear-date", date);
  },

  clearAllBrowsingHistory: () => {
    return ipcRenderer.invoke("history:clear-all");
  },

  setHistoryMenuOpen: (isOpen, bottom) => {
    return ipcRenderer.invoke("history:set-menu-open", {
      isOpen: Boolean(isOpen),
      bottom: Number(bottom || 0)
    });
  },

  inspectPage: () => {
    return ipcRenderer.invoke("browser:inspect-page");
  },

  startAnalysis: (options) => {
    return ipcRenderer.invoke("analysis:start", options || {});
  },

  selectBilibiliMedia: (selection) => {
    return ipcRenderer.invoke("analysis:select-bilibili-media", selection || {});
  },

  refreshBilibiliMedia: () => {
    return ipcRenderer.invoke("analysis:refresh-bilibili-media");
  },

  scanBilibiliDownloadMedia: () => {
    return ipcRenderer.invoke("bilibili-download:scan");
  },

  startBilibiliDownload: (options) => {
    return ipcRenderer.invoke("bilibili-download:start", options || {});
  },

  cancelBilibiliDownload: () => {
    return ipcRenderer.invoke("bilibili-download:cancel");
  },

  getBilibiliDownloadState: () => {
    return ipcRenderer.invoke("bilibili-download:get-state");
  },

  chooseMediaSavePath: (options) => {
    return ipcRenderer.invoke("media:choose-save-path", options || {});
  },

  cancelAnalysis: () => {
    return ipcRenderer.invoke("analysis:cancel");
  },

  cancelAnalysisStep: (step) => {
    return ipcRenderer.invoke("analysis:cancel-step", step);
  },

  stopCommentCollection: () => {
    return ipcRenderer.invoke("analysis:stop-comments");
  },

  makeUpSkippedStep: (step) => {
    return ipcRenderer.invoke("analysis:make-up-skipped-step", step);
  },

  runAnalysisStep: (step, options) => {
    return ipcRenderer.invoke("analysis:run-step", step, options || {});
  },

  getCurrentAnalysis: () => {
    return ipcRenderer.invoke("analysis:get-current");
  },

  resetAnalysis: () => {
    return ipcRenderer.invoke("analysis:reset");
  },

  setAnalysisPanelOpen: (isOpen) => {
    return ipcRenderer.invoke(
      "analysis:set-panel-open",
      Boolean(isOpen)
    );
  },

  getSettings: () => {
    return ipcRenderer.invoke("settings:get");
  },

  saveAiSettings: (settings) => {
    return ipcRenderer.invoke("settings:save-ai", settings);
  },

  chooseBilibiliTranscriptExportDirectory: (currentDirectory) => {
    return ipcRenderer.invoke(
      "settings:choose-bilibili-transcript-export-directory",
      currentDirectory || ""
    );
  },

  testAiSettings: (settings) => {
    return ipcRenderer.invoke("settings:test-ai", settings);
  },

  testImageAiSettings: (settings) => {
    return ipcRenderer.invoke("settings:test-image-ai", settings);
  },

  testTranslationSettings: (settings) => {
    return ipcRenderer.invoke("settings:test-translation", settings);
  },

  getPromptSettings: (platform) => {
    return ipcRenderer.invoke("prompt:get", platform);
  },

  savePromptSettings: (promptSettings) => {
    return ipcRenderer.invoke("prompt:save", promptSettings);
  },

  resetPromptSettings: (platform) => {
    return ipcRenderer.invoke("prompt:reset", platform);
  },

  copyFullReport: () => {
    return ipcRenderer.invoke("report:copy-full-report");
  },

  copyBilibiliFullText: (text) => {
    return ipcRenderer.invoke("report:copy-bilibili-full-text", text);
  },

  exportBilibiliTranscriptWord: (text) => {
    return ipcRenderer.invoke("report:export-bilibili-transcript-word", text);
  },

  copyManualAiText: () => {
    return ipcRenderer.invoke("report:copy-manual-ai-text");
  },

  exportManualAiText: () => {
    return ipcRenderer.invoke("report:export-manual-ai-text");
  },

  exportFullReport: () => {
    return ipcRenderer.invoke("report:export-full-report");
  },

  getCacheInfo: () => {
    return ipcRenderer.invoke("cache:get-info");
  },

  clearCache: () => {
    return ipcRenderer.invoke("cache:clear");
  },

  setInspectorOpen: (isOpen) => {
    return ipcRenderer.invoke(
      "browser:set-inspector-open",
      Boolean(isOpen)
    );
  },

  onBrowserStatus: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (_event, status) => {
      callback(status);
    };

    ipcRenderer.on("browser-status", listener);

    return () => {
      ipcRenderer.removeListener("browser-status", listener);
    };
  },

  onBrowserNavigationState: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (_event, state) => {
      callback(state);
    };

    ipcRenderer.on("browser-navigation-state", listener);

    return () => {
      ipcRenderer.removeListener("browser-navigation-state", listener);
    };
  },

  onBrowserNavigationAction: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (_event, action) => {
      callback(action);
    };

    ipcRenderer.on("browser-navigation-action", listener);

    return () => {
      ipcRenderer.removeListener("browser-navigation-action", listener);
    };
  },

  onBrowsingHistoryUpdate: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (_event, history) => {
      callback(history);
    };

    ipcRenderer.on("browsing-history-update", listener);

    return () => {
      ipcRenderer.removeListener("browsing-history-update", listener);
    };
  },

  onAnalysisUpdate: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (_event, session) => {
      callback(session);
    };

    ipcRenderer.on("analysis-update", listener);

    return () => {
      ipcRenderer.removeListener("analysis-update", listener);
    };
  },

  onBilibiliDownloadUpdate: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (_event, state) => {
      callback(state);
    };

    ipcRenderer.on("bilibili-download-update", listener);

    return () => {
      ipcRenderer.removeListener("bilibili-download-update", listener);
    };
  },

  onAnalysisSettings: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (_event, settings) => {
      callback(settings);
    };

    ipcRenderer.on("analysis-settings", listener);

    return () => {
      ipcRenderer.removeListener("analysis-settings", listener);
    };
  }
});
